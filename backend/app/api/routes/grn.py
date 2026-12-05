from datetime import date

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel
from sqlalchemy.orm import Session, joinedload

from app.core.database import get_db
from app.models.user import User
from app.models.invoice import Invoice
from app.models.grn import GRN, GRNItem
from app.api.deps import require_admin
from app.services.grn import build_preview, perform_merge, grn_out, MergeError

router = APIRouter(prefix="/api/stock-mgmt", tags=["stock-receiving"])


class MergeItemIn(BaseModel):
    line_item_id: int
    medicine_id: int | None = None
    create_new: bool = False


class MergeIn(BaseModel):
    items: list[MergeItemIn]
    challan_no: str | None = None
    remarks: str | None = None


def _invoice(db: Session, invoice_id: int) -> Invoice:
    inv = (
        db.query(Invoice).options(joinedload(Invoice.line_items), joinedload(Invoice.vendor))
        .filter(Invoice.id == invoice_id).first()
    )
    if not inv:
        raise HTTPException(status_code=404, detail="Invoice not found")
    return inv


@router.get("/merge-preview/{invoice_id}")
def merge_preview(invoice_id: int, db: Session = Depends(get_db), _admin: User = Depends(require_admin)):
    return build_preview(db, _invoice(db, invoice_id))


@router.post("/merge/{invoice_id}")
def merge_to_stock(invoice_id: int, body: MergeIn, db: Session = Depends(get_db), admin: User = Depends(require_admin)):
    inv = _invoice(db, invoice_id)
    try:
        grn = perform_merge(db, inv, [i.model_dump() for i in body.items], body.challan_no, body.remarks, admin.id)
    except MergeError as e:
        db.rollback()
        raise HTTPException(status_code=400, detail=str(e))
    return grn_out(grn)


@router.get("/grns")
def list_grns(
    q: str | None = Query(default=None),
    vendor_id: int | None = Query(default=None),
    invoice_id: int | None = Query(default=None),
    date_from: date | None = Query(default=None),
    date_to: date | None = Query(default=None),
    limit: int = Query(default=200, le=500),
    db: Session = Depends(get_db),
    _admin: User = Depends(require_admin),
):
    """GRNs newest first. `q` also matches a medicine or batch inside a GRN,
    so a receipt can be found without knowing its invoice."""
    query = db.query(GRN).options(joinedload(GRN.items), joinedload(GRN.created_by))
    if vendor_id:
        query = query.filter(GRN.vendor_id == vendor_id)
    if invoice_id:
        query = query.filter(GRN.invoice_id == invoice_id)
    if date_from:
        query = query.filter(GRN.received_date >= date_from)
    if date_to:
        query = query.filter(GRN.received_date <= date_to)
    if q:
        like = f"%{q.strip()}%"
        inner = db.query(GRNItem.grn_id).filter(GRNItem.product_name.ilike(like) | GRNItem.batch_no.ilike(like))
        query = query.filter(
            GRN.grn_no.ilike(like) | GRN.invoice_no.ilike(like) | GRN.supplier_name.ilike(like)
            | GRN.challan_no.ilike(like) | GRN.id.in_(inner)
        )
    return [grn_out(g) for g in query.order_by(GRN.id.desc()).limit(limit).all()]


@router.get("/grn-filters")
def grn_filters(vendor_id: int | None = Query(default=None), db: Session = Depends(get_db), _admin: User = Depends(require_admin)):
    """Vendors that have GRNs, and their invoices — so the invoice dropdown
    only ever offers invoices that actually have stock received against them."""
    vendors = (
        db.query(GRN.vendor_id, GRN.supplier_name).filter(GRN.vendor_id.isnot(None))
        .group_by(GRN.vendor_id, GRN.supplier_name).order_by(GRN.supplier_name).all()
    )
    iq = db.query(GRN.invoice_id, GRN.invoice_no).group_by(GRN.invoice_id, GRN.invoice_no)
    if vendor_id:
        iq = iq.filter(GRN.vendor_id == vendor_id)
    return {
        "vendors": [{"id": vid, "name": name} for vid, name in vendors],
        "invoices": [{"id": iid, "invoice_no": ino} for iid, ino in iq.order_by(GRN.invoice_id.desc()).all()],
    }
