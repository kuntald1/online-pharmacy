from datetime import date, datetime

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy import func
from sqlalchemy.orm import Session, joinedload

from app.core.database import get_db
from app.models.user import User
from app.models.invoice import Invoice
from app.models.stock_management import Vendor
from app.models.vendor_ledger import VendorLedgerEntry
from app.api.deps import require_admin
from app.services.vendor_ledger import (
    generate_drafts, entry_out, wa_link, build_message, send_vendor_email, LABELS,
)
from app.services.grn import latest_session
from app.services.discrepancy_report import build_report, render_pdf, EmailNotConfigured

router = APIRouter(prefix="/api/stock-mgmt/vendor-ledger", tags=["vendor-ledger"])


class EntryIn(BaseModel):
    vendor_id: int
    entry_type: str            # payment | manual | price_adjustment
    amount: float              # always positive; direction below
    increases_payable: bool = False
    entry_date: date | None = None
    description: str | None = None
    invoice_id: int | None = None
    payment_mode: str | None = None
    reference: str | None = None


class EntryPatch(BaseModel):
    amount: float | None = None   # signed, as shown
    description: str | None = None


class EmailIn(BaseModel):
    to_email: str
    message: str | None = None


def _vendor(db, vid):
    v = db.get(Vendor, vid)
    if not v:
        raise HTTPException(status_code=404, detail="Vendor not found")
    return v


def _invoice(db, iid) -> Invoice:
    inv = db.query(Invoice).options(joinedload(Invoice.line_items), joinedload(Invoice.vendor)).filter(Invoice.id == iid).first()
    if not inv:
        raise HTTPException(status_code=404, detail="Invoice not found")
    return inv


@router.get("/summary")
def summary(db: Session = Depends(get_db), _a: User = Depends(require_admin)):
    bal = dict(
        db.query(VendorLedgerEntry.vendor_id, func.coalesce(func.sum(VendorLedgerEntry.amount), 0))
        .filter(VendorLedgerEntry.status == "posted").group_by(VendorLedgerEntry.vendor_id).all()
    )
    drafts = dict(
        db.query(VendorLedgerEntry.vendor_id, func.count(VendorLedgerEntry.id))
        .filter(VendorLedgerEntry.status == "draft").group_by(VendorLedgerEntry.vendor_id).all()
    )
    out = [
        {"vendor_id": v.id, "name": v.name, "phone": v.phone, "email": v.email, "is_active": v.is_active,
         "balance": float(bal.get(v.id, 0)), "drafts": int(drafts.get(v.id, 0))}
        for v in db.query(Vendor).order_by(Vendor.name).all()
    ]
    return out


@router.get("/vendors/{vendor_id}")
def vendor_ledger(vendor_id: int, db: Session = Depends(get_db), _a: User = Depends(require_admin)):
    v = _vendor(db, vendor_id)
    entries = (
        db.query(VendorLedgerEntry).options(joinedload(VendorLedgerEntry.created_by))
        .filter(VendorLedgerEntry.vendor_id == vendor_id)
        .order_by(VendorLedgerEntry.entry_date, VendorLedgerEntry.id).all()
    )
    running, posted, drafts = 0.0, [], []
    for e in entries:
        if e.status == "posted":
            running += float(e.amount)
            posted.append(entry_out(e, round(running, 2)))
        else:
            drafts.append(entry_out(e))
    invoices = {i.id: i.invoice_no for i in db.query(Invoice.id, Invoice.invoice_no).filter(
        Invoice.id.in_({e.invoice_id for e in entries if e.invoice_id})).all()} if entries else {}
    for row in posted + drafts:
        row["invoice_no"] = invoices.get(row["invoice_id"])
    return {
        "vendor": {"id": v.id, "name": v.name, "phone": v.phone, "email": v.email},
        "balance": round(running, 2), "entries": posted, "drafts": drafts,
        "labels": LABELS,
    }


@router.post("/entries")
def add_entry(body: EntryIn, db: Session = Depends(get_db), admin: User = Depends(require_admin)):
    _vendor(db, body.vendor_id)
    if body.entry_type not in ("payment", "manual", "price_adjustment"):
        raise HTTPException(status_code=400, detail="Invalid entry type")
    if body.amount <= 0:
        raise HTTPException(status_code=400, detail="Amount must be more than 0")
    if body.entry_type != "payment" and not (body.description or "").strip():
        raise HTTPException(status_code=400, detail="Add a short description")
    sign = 1 if (body.increases_payable and body.entry_type != "payment") else -1
    e = VendorLedgerEntry(
        vendor_id=body.vendor_id, entry_date=body.entry_date or date.today(), entry_type=body.entry_type,
        amount=round(sign * body.amount, 2), description=(body.description or "").strip() or None,
        status="posted", posted_at=datetime.utcnow(), invoice_id=body.invoice_id,
        payment_mode=(body.payment_mode or "").strip() or None, reference=(body.reference or "").strip() or None,
        created_by_id=admin.id,
    )
    db.add(e)
    db.commit()
    db.refresh(e)
    return entry_out(e)


def _draft(db, entry_id) -> VendorLedgerEntry:
    e = db.query(VendorLedgerEntry).filter(VendorLedgerEntry.id == entry_id).first()
    if not e:
        raise HTTPException(status_code=404, detail="Entry not found")
    if e.status != "draft":
        raise HTTPException(status_code=400, detail="Posted entries can't be changed. Add a new entry in the opposite direction to correct it.")
    return e


@router.patch("/entries/{entry_id}")
def edit_draft(entry_id: int, body: EntryPatch, db: Session = Depends(get_db), _a: User = Depends(require_admin)):
    e = _draft(db, entry_id)
    if body.amount is not None:
        if body.amount == 0:
            raise HTTPException(status_code=400, detail="Amount can't be 0")
        e.amount = round(body.amount, 2)
    if body.description is not None:
        e.description = body.description.strip()[:500] or None
    db.commit()
    return entry_out(e)


@router.delete("/entries/{entry_id}")
def delete_draft(entry_id: int, db: Session = Depends(get_db), _a: User = Depends(require_admin)):
    db.delete(_draft(db, entry_id))
    db.commit()
    return {"deleted": True}


@router.post("/entries/{entry_id}/post")
def post_one(entry_id: int, db: Session = Depends(get_db), _a: User = Depends(require_admin)):
    e = _draft(db, entry_id)
    e.status, e.posted_at = "posted", datetime.utcnow()
    db.commit()
    return entry_out(e)


@router.post("/invoice/{invoice_id}/generate")
def generate(invoice_id: int, db: Session = Depends(get_db), admin: User = Depends(require_admin)):
    inv = _invoice(db, invoice_id)
    try:
        generate_drafts(db, inv, admin.id)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    return invoice_entries(invoice_id, db, admin)


@router.post("/invoice/{invoice_id}/post-all")
def post_all(invoice_id: int, db: Session = Depends(get_db), admin: User = Depends(require_admin)):
    now = datetime.utcnow()
    db.query(VendorLedgerEntry).filter(
        VendorLedgerEntry.invoice_id == invoice_id, VendorLedgerEntry.status == "draft",
    ).update({"status": "posted", "posted_at": now}, synchronize_session=False)
    db.commit()
    return invoice_entries(invoice_id, db, admin)


@router.get("/invoice/{invoice_id}")
def invoice_entries(invoice_id: int, db: Session = Depends(get_db), _a: User = Depends(require_admin)):
    inv = _invoice(db, invoice_id)
    entries = (
        db.query(VendorLedgerEntry).options(joinedload(VendorLedgerEntry.created_by))
        .filter(VendorLedgerEntry.invoice_id == invoice_id).order_by(VendorLedgerEntry.id).all()
    )
    msg = build_message(inv, entries) if inv.vendor else ""
    return {
        "invoice_id": inv.id, "invoice_no": inv.invoice_no,
        "vendor": {"id": inv.vendor.id, "name": inv.vendor.name, "phone": inv.vendor.phone, "email": inv.vendor.email} if inv.vendor else None,
        "entries": [entry_out(e) for e in entries],
        "message": msg,
        "whatsapp_url": wa_link(inv.vendor.phone, msg) if inv.vendor else None,
    }


@router.post("/invoice/{invoice_id}/notify-email")
def notify_email(invoice_id: int, body: EmailIn, db: Session = Depends(get_db), _a: User = Depends(require_admin)):
    inv = _invoice(db, invoice_id)
    to = body.to_email.strip()
    if "@" not in to or " " in to:
        raise HTTPException(status_code=400, detail="Enter a valid email address")
    text = (body.message or "").strip()
    if not text:
        raise HTTPException(status_code=400, detail="Message is empty")
    pdf, name = None, "discrepancy.pdf"
    try:
        session = latest_session(db, inv.id)
        if session:
            report = build_report(db, session.id)
            pdf, name = render_pdf(report), f"discrepancy_{report['invoice_no']}.pdf"
        send_vendor_email(to, f"Invoice {inv.invoice_no or ''} — receiving note", text, pdf, name, inv.invoice_no or "")
    except EmailNotConfigured as e:
        raise HTTPException(status_code=503, detail=str(e))
    except Exception as e:
        raise HTTPException(status_code=502, detail=f"Could not send email: {e}")
    return {"sent_to": to}
