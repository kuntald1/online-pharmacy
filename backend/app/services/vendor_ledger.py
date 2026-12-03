"""Vendor ledger: what we owe each vendor.

Draft entries are generated from an invoice's scan result (extra received,
shortage, manual rows); the admin reviews and posts them. Only POSTED
entries count in the balance. Posted entries are never edited — a mistake is
fixed with a new manual entry in the opposite direction.
"""
import smtplib
import urllib.parse
from datetime import date, datetime
from email.message import EmailMessage

from sqlalchemy.orm import Session

from app.core.config import settings
from app.models.invoice import Invoice
from app.models.vendor_ledger import VendorLedgerEntry
from app.services.strip_scan import compare_session
from app.services.grn import latest_session
from app.services.discrepancy_report import EmailNotConfigured

LABELS = {
    "invoice_bill": "Invoice bill",
    "extra_received": "Extra received (not billed)",
    "shortage": "Shortage / short supply",
    "price_adjustment": "Price adjustment",
    "payment": "Payment made",
    "manual": "Manual entry",
}


def _rate_with_gst(item, invoice) -> float:
    rate = float(item.rate) if item.rate is not None else 0.0
    gst = float(invoice.gst_percent) if invoice.gst_percent is not None else 0.0
    return rate * (1 + gst / 100.0)


def generate_drafts(db: Session, invoice: Invoice, user_id: int) -> list[VendorLedgerEntry]:
    """Rebuilds the DRAFT entries of one invoice from its scans. Posted
    entries are untouched. An invoice bill is added once."""
    if not invoice.vendor_id:
        raise ValueError("Link this invoice to a vendor first.")
    db.query(VendorLedgerEntry).filter(
        VendorLedgerEntry.invoice_id == invoice.id, VendorLedgerEntry.status == "draft",
        VendorLedgerEntry.auto_generated.is_(True),
    ).delete(synchronize_session=False)

    inv_label = f"Invoice {invoice.invoice_no or invoice.id}"
    has_bill = db.query(VendorLedgerEntry).filter(
        VendorLedgerEntry.invoice_id == invoice.id, VendorLedgerEntry.entry_type == "invoice_bill",
    ).first()
    out: list[VendorLedgerEntry] = []

    def add(kind, amount, text):
        e = VendorLedgerEntry(
            vendor_id=invoice.vendor_id, entry_date=date.today(), entry_type=kind, amount=round(amount, 2),
            description=text[:500], status="draft", invoice_id=invoice.id, auto_generated=True, created_by_id=user_id,
        )
        db.add(e)
        out.append(e)

    if not has_bill and invoice.total_amount is not None:
        add("invoice_bill", float(invoice.total_amount), f"{inv_label} — bill amount")

    session = latest_session(db, invoice.id)
    scanned = {}
    if session:
        scanned = {(r["batch_no"] or "").strip().lower(): r for r in compare_session(db, session.id)["rows"]}

    for item in invoice.line_items:
        unit = _rate_with_gst(item, invoice)
        if item.added_manually:
            # Not on the vendor's invoice → we received it but were not billed.
            got = scanned.get((item.batch_no or "").strip().lower())
            qty = got["scanned_qty"] if got else 0
            if qty > 0 and unit > 0:
                add("extra_received", qty * unit,
                    f"{inv_label} — {item.product_name} (batch {item.batch_no}): {qty} received, not on invoice")
            continue
        if not session:
            continue
        got = scanned.get((item.batch_no or "").strip().lower())
        qty = got["scanned_qty"] if got else 0
        diff = qty - item.qty
        if diff > 0 and unit > 0:
            add("extra_received", diff * unit,
                f"{inv_label} — {item.product_name} (batch {item.batch_no}): {diff} extra received")
        elif diff < 0 and unit > 0:
            add("shortage", diff * unit,  # negative
                f"{inv_label} — {item.product_name} (batch {item.batch_no}): {-diff} short (billed {item.qty}, received {qty})")
    db.commit()
    return out


def entry_out(e: VendorLedgerEntry, balance: float | None = None) -> dict:
    return {
        "id": e.id, "vendor_id": e.vendor_id, "entry_date": e.entry_date, "entry_type": e.entry_type,
        "type_label": LABELS.get(e.entry_type, e.entry_type), "amount": float(e.amount),
        "description": e.description, "status": e.status, "invoice_id": e.invoice_id,
        "payment_mode": e.payment_mode, "reference": e.reference, "auto_generated": e.auto_generated,
        "created_by": e.created_by.name if e.created_by else None, "balance": balance,
    }


def wa_link(phone: str | None, text: str) -> str | None:
    digits = "".join(c for c in (phone or "") if c.isdigit())
    if not digits:
        return None
    if len(digits) == 10:
        digits = "91" + digits
    return f"https://wa.me/{digits}?text={urllib.parse.quote(text)}"


def build_message(invoice: Invoice, entries: list[VendorLedgerEntry]) -> str:
    lines = [
        f"Hello {invoice.vendor.name},",
        f"Regarding your invoice {invoice.invoice_no or '—'}, here is what we found on receiving the goods:",
        "",
    ]
    adj = [e for e in entries if e.entry_type in ("extra_received", "shortage", "price_adjustment", "manual")]
    if not adj:
        lines.append("Everything received matches the invoice.")
    for e in adj:
        sign = "Payable +" if float(e.amount) > 0 else "Payable −"
        lines.append(f"• {e.description or LABELS.get(e.entry_type)} ({sign}₹{abs(float(e.amount)):,.2f})")
    net = sum(float(e.amount) for e in adj)
    if adj:
        lines += ["", f"Net adjustment on this invoice: {'+' if net >= 0 else '−'}₹{abs(net):,.2f}"]
    lines += ["", "Please confirm or share the corrected bill / credit note. Thank you."]
    return "\n".join(lines)


def send_vendor_email(to_email: str, subject: str, body: str, pdf_bytes: bytes | None, pdf_name: str) -> None:
    if not (settings.SMTP_HOST and settings.SMTP_USER and settings.SMTP_PASSWORD):
        raise EmailNotConfigured("Email is not set up on the server yet (SMTP_* settings missing).")
    msg = EmailMessage()
    msg["Subject"] = subject
    msg["From"] = settings.SMTP_FROM or settings.SMTP_USER
    msg["To"] = to_email
    msg.set_content(body)
    if pdf_bytes:
        msg.add_attachment(pdf_bytes, maintype="application", subtype="pdf", filename=pdf_name)
    if settings.SMTP_PORT == 465:
        with smtplib.SMTP_SSL(settings.SMTP_HOST, settings.SMTP_PORT, timeout=30) as s:
            s.login(settings.SMTP_USER, settings.SMTP_PASSWORD)
            s.send_message(msg)
    else:
        with smtplib.SMTP(settings.SMTP_HOST, settings.SMTP_PORT, timeout=30) as s:
            s.starttls()
            s.login(settings.SMTP_USER, settings.SMTP_PASSWORD)
            s.send_message(msg)
