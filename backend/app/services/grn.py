"""Merge to stock: turns what was scanned against an invoice into stock
batches, recorded as a GRN (Goods Received Note).

Rules (agreed with the owner):
  * The quantity received is the SCANNED quantity, not the invoice quantity.
  * Merging can be done in parts while scanning is still going on. Each row
    remembers how much was already merged (merged_qty), so a later merge
    only adds the difference — the same strip can never be counted twice.
  * Scanned batches that are not on the invoice are never merged; they must
    first be added to the invoice (flagged Manual).
  * An invoice must be linked to a Vendor Master entry before merging.
"""
import calendar
import re
from datetime import date

from sqlalchemy import func
from sqlalchemy.orm import Session

from app.models.invoice import Invoice, InvoiceLineItem
from app.models.stock_verification import ScanSession
from app.models.stock_management import Medicine, StockBatch
from app.models.grn import GRN, GRNItem
from app.services.strip_scan import compare_session

_MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"]


class MergeError(Exception):
    pass


def _month_year(text: str | None) -> tuple[int, int] | None:
    """'4/29', '04/2029', 'Mar-27', 'MAR 2027', 'Jul 2025' -> (month, year)."""
    t = (text or "").strip().lower()
    if not t:
        return None
    m = y = None
    mt = re.match(r"^(\d{1,2})\s*[/\-.]\s*(\d{2}|\d{4})$", t)
    if mt:
        m, y = int(mt.group(1)), int(mt.group(2))
    else:
        mt = re.match(r"^([a-z]{3})[a-z]*\s*[/\-.\s]\s*(\d{2}|\d{4})$", t)
        if mt and mt.group(1) in _MONTHS:
            m, y = _MONTHS.index(mt.group(1)) + 1, int(mt.group(2))
    if not m or not 1 <= m <= 12 or y is None:
        return None
    return m, (y + 2000 if y < 100 else y)


def parse_exp(text: str | None) -> date | None:
    """Expiry is good through the last day of the printed month."""
    my = _month_year(text)
    return date(my[1], my[0], calendar.monthrange(my[1], my[0])[1]) if my else None


def parse_mfg(text: str | None) -> date | None:
    """A full DD/MM/YYYY keeps its day; a month-only value becomes the 1st."""
    t = (text or "").strip()
    m = re.match(r"^(\d{1,2})\s*[/\-.]\s*(\d{1,2})\s*[/\-.]\s*(\d{4})$", t)
    if m:
        day, month, year = int(m.group(1)), int(m.group(2)), int(m.group(3))
        try:
            return date(year, month, day)
        except ValueError:
            return None
    my = _month_year(t)
    return date(my[1], my[0], 1) if my else None


def _norm(text: str | None) -> str:
    return re.sub(r"[^a-z0-9]+", "", (text or "").lower())


def latest_session(db: Session, invoice_id: int) -> ScanSession | None:
    return (
        db.query(ScanSession).filter(ScanSession.invoice_id == invoice_id)
        .order_by(ScanSession.created_at.desc()).first()
    )


def _scanned_by_batch(db: Session, session: ScanSession | None):
    if not session:
        return {}, []
    result = compare_session(db, session.id)
    return {(r["batch_no"] or "").strip().lower(): r for r in result["rows"]}, result["unexpected_scans"]


def _suggest_medicine(item: InvoiceLineItem, medicines: list[Medicine]) -> Medicine | None:
    if item.medicine_id:
        return next((m for m in medicines if m.id == item.medicine_id), None)
    target = _norm(item.product_name)
    exact = [m for m in medicines if _norm(m.name) == target or _norm(f"{m.name} {m.strength or ''}") == target]
    return exact[0] if len(exact) == 1 else None


def build_preview(db: Session, invoice: Invoice) -> dict:
    session = latest_session(db, invoice.id)
    scanned, unexpected = _scanned_by_batch(db, session)
    medicines = db.query(Medicine).filter(Medicine.is_active.is_(True)).order_by(Medicine.name).all()
    batch_nos: dict[int, list[str]] = {}
    for mid, bno in db.query(StockBatch.medicine_id, StockBatch.batch_no).order_by(StockBatch.id).all():
        batch_nos.setdefault(mid, []).append(bno)

    rows = []
    for item in invoice.line_items:
        cr = scanned.get((item.batch_no or "").strip().lower())
        scanned_qty = cr["scanned_qty"] if cr else 0
        merged = item.merged_qty or 0
        med = _suggest_medicine(item, medicines)
        issue = None
        if scanned_qty and scanned_qty < item.qty:
            issue = "short"
        elif scanned_qty > item.qty:
            issue = "excess"
        rows.append({
            "line_item_id": item.id,
            "product_name": item.product_name,
            "batch_no": item.batch_no,
            "exp_date": item.exp_date,
            "invoice_qty": item.qty,
            "scanned_qty": scanned_qty,
            "merged_qty": merged,
            "to_merge": max(0, scanned_qty - merged),
            "added_manually": bool(item.added_manually),
            "suggested_medicine_id": med.id if med else None,
            "suggested_medicine_name": med.name if med else None,
            "issue": issue,
        })
    return {
        "invoice_id": invoice.id,
        "invoice_no": invoice.invoice_no,
        "wholesaler_name": invoice.wholesaler_name,
        "vendor_id": invoice.vendor_id,
        "vendor_name": invoice.vendor_name,
        "has_session": session is not None,
        "rows": rows,
        "unexpected": [
            {"medicine_name": u.get("medicine_name"), "batch_no": u.get("batch_no"), "qty": u.get("qty")}
            for u in unexpected
        ],
        "medicines": [
            {
                "id": m.id,
                "name": m.name,
                "strength": m.strength,
                "manufacturer": m.manufacturer,
                # Existing batch numbers, so two medicines with the same name
                # can be told apart in the dropdown.
                "batch_nos": batch_nos.get(m.id, []),
            }
            for m in medicines
        ],
    }


def perform_merge(
    db: Session, invoice: Invoice, items: list[dict], challan_no: str | None, remarks: str | None, user_id: int,
) -> GRN:
    """items: [{line_item_id, medicine_id | None, create_new: bool}]. The
    quantity to receive is always worked out here from the scans — the
    caller cannot choose it."""
    if not invoice.vendor_id or not invoice.vendor:
        raise MergeError("Link this invoice to a vendor first (Edit invoice details → Vendor).")
    session = latest_session(db, invoice.id)
    if not session:
        raise MergeError("Nothing has been scanned for this invoice yet.")
    if not items:
        raise MergeError("Select at least one row to merge.")

    scanned, _ = _scanned_by_batch(db, session)
    wanted = {int(i["line_item_id"]): i for i in items}
    # Row-lock the invoice rows so two simultaneous merges can't both
    # receive the same strips.
    line_items = (
        db.query(InvoiceLineItem)
        .filter(InvoiceLineItem.invoice_id == invoice.id, InvoiceLineItem.id.in_(wanted.keys()))
        .with_for_update().all()
    )
    if len(line_items) != len(wanted):
        raise MergeError("One of the selected rows is no longer on this invoice. Reload and try again.")

    grn = GRN(
        received_date=date.today(), invoice_id=invoice.id, invoice_no=invoice.invoice_no,
        vendor_id=invoice.vendor_id, supplier_name=invoice.vendor.name,
        challan_no=(challan_no or "").strip() or None, remarks=(remarks or "").strip() or None,
        created_by_id=user_id,
    )
    db.add(grn)
    db.flush()
    grn.grn_no = f"GRN-{grn.id:05d}"

    merged_any = False
    for item in line_items:
        cr = scanned.get((item.batch_no or "").strip().lower())
        delta = (cr["scanned_qty"] if cr else 0) - (item.merged_qty or 0)
        if delta <= 0:
            continue
        if not (item.batch_no or "").strip():
            raise MergeError(f'"{item.product_name}" has no batch number — fix the row first.')

        choice = wanted[item.id]
        if choice.get("create_new"):
            # Re-use a medicine of the same name instead of making a duplicate.
            wanted_name = item.product_name.strip()
            medicine = next((m for m in db.query(Medicine).all() if _norm(m.name) == _norm(wanted_name)), None)
            if medicine is None:
                medicine = Medicine(
                    name=wanted_name, hsn_code=item.hsn_code,
                    unit=(item.pack_type.value if hasattr(item.pack_type, "value") else str(item.pack_type)).capitalize(),
                )
                db.add(medicine)
                db.flush()
        else:
            medicine = db.get(Medicine, choice.get("medicine_id") or item.medicine_id or 0)
            if not medicine:
                raise MergeError(f'Choose a medicine for "{item.product_name}" (or create it).')

        batch_no = item.batch_no.strip()
        batch = (
            db.query(StockBatch)
            .filter(StockBatch.medicine_id == medicine.id, func.lower(StockBatch.batch_no) == batch_no.lower())
            .with_for_update().first()
        )
        exp, mfg = parse_exp(item.exp_date), parse_mfg(item.mfg_date)
        rate = float(item.rate) if item.rate is not None else None
        mrp = float(item.mrp) if item.mrp is not None else None
        if batch:
            batch.received_qty += delta
            batch.current_qty += delta
            if batch.vendor_id is None:
                batch.vendor_id, batch.supplier = invoice.vendor_id, invoice.vendor.name
            if batch.exp_date is None and exp:
                batch.exp_date = exp
            if batch.mfg_date is None and mfg:
                batch.mfg_date = mfg
            if rate is not None:
                batch.purchase_rate = rate
            if mrp is not None:
                batch.mrp = mrp
        else:
            batch = StockBatch(
                medicine_id=medicine.id, batch_no=batch_no, mfg_date=mfg, exp_date=exp,
                received_qty=delta, current_qty=delta, damaged_qty=0,
                vendor_id=invoice.vendor_id, supplier=invoice.vendor.name,
                purchase_rate=rate, mrp=mrp,
            )
            db.add(batch)
        db.flush()

        db.add(GRNItem(
            grn_id=grn.id, line_item_id=item.id, medicine_id=medicine.id, batch_id=batch.id,
            product_name=item.product_name, batch_no=batch_no, mfg_date=mfg, exp_date=exp,
            received_qty=delta, free_qty=0, unit=medicine.unit,
            purchase_rate=rate, mrp=mrp, added_manually=bool(item.added_manually),
        ))
        item.merged_qty = (item.merged_qty or 0) + delta
        item.medicine_id = medicine.id
        merged_any = True

    if not merged_any:
        db.rollback()
        raise MergeError("Nothing new to merge — the selected rows are already fully merged.")
    db.commit()
    db.refresh(grn)
    return grn


def grn_out(g: GRN) -> dict:
    return {
        "id": g.id,
        "grn_no": g.grn_no,
        "received_date": g.received_date,
        "created_at": g.created_at,
        "invoice_id": g.invoice_id,
        "invoice_no": g.invoice_no,
        "vendor_id": g.vendor_id,
        "supplier_name": g.supplier_name,
        "challan_no": g.challan_no,
        "remarks": g.remarks,
        "created_by": g.created_by.name if g.created_by else None,
        "total_qty": sum(i.received_qty for i in g.items),
        "manual_count": sum(1 for i in g.items if i.added_manually),
        "items": [
            {
                "id": i.id, "product_name": i.product_name, "batch_no": i.batch_no,
                "mfg_date": i.mfg_date, "exp_date": i.exp_date, "received_qty": i.received_qty,
                "free_qty": i.free_qty, "unit": i.unit,
                "purchase_rate": float(i.purchase_rate) if i.purchase_rate is not None else None,
                "mrp": float(i.mrp) if i.mrp is not None else None,
                "added_manually": i.added_manually,
            }
            for i in g.items
        ],
    }
