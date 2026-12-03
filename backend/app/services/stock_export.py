"""Excel export of one invoice's stock-verification state: every invoice
row with its scanned quantity, status and expiry flag, plus anything
scanned that is not on the invoice. Same data the admin page shows."""
from datetime import datetime
from io import BytesIO
from zoneinfo import ZoneInfo

from openpyxl import Workbook
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.utils import get_column_letter
from sqlalchemy.orm import Session

from app.models.invoice import Invoice
from app.models.stock_verification import ScanSession
from app.services.discrepancy_report import _expiry_state
from app.services.strip_scan import compare_session

_STATUS_LABEL = {"matched": "Matched", "short": "Under-scanned", "excess": "Over-scanned", "not_scanned": "Not scanned"}
# Same hues as the web page: red / amber / purple, light fills.
_FILL = {
    "short": PatternFill("solid", fgColor="FECACA"),
    "excess": PatternFill("solid", fgColor="FDE68A"),
    "new": PatternFill("solid", fgColor="DDD6FE"),
}


def _num(v):
    return float(v) if v is not None else None


def build_invoice_xlsx(db: Session, invoice: Invoice) -> bytes:
    session = (
        db.query(ScanSession)
        .filter(ScanSession.invoice_id == invoice.id)
        .order_by(ScanSession.created_at.desc())
        .first()
    )
    cmp_rows, unexpected = {}, []
    if session:
        result = compare_session(db, session.id)
        cmp_rows = {(r["batch_no"] or "").strip().lower(): r for r in result["rows"]}
        unexpected = result["unexpected_scans"]

    wb = Workbook()
    ws = wb.active
    ws.title = "Stock check"
    ws["A1"] = "Stock Verification"
    ws["A1"].font = Font(bold=True, size=14)
    ws["A2"] = f"{invoice.wholesaler_name or 'Unknown wholesaler'} · Invoice {invoice.invoice_no or '—'} · {invoice.invoice_date or '—'}"
    buyer_bits = [b for b in (invoice.buyer_name, invoice.buyer_gstin and f"GSTIN {invoice.buyer_gstin}", invoice.buyer_address, invoice.buyer_phone) if b]
    ws["A4"] = ("Buyer: " + " · ".join(buyer_bits)) if buyer_bits else ""
    ws["A4"].font = Font(size=9)
    ws["A3"] = "Exported " + datetime.now(ZoneInfo("Asia/Kolkata")).strftime("%d %b %Y, %I:%M %p IST")
    ws["A3"].font = Font(color="666666", size=9)

    headers = ["Product", "Batch", "MFG", "Exp", "HSN", "Pack type", "Pack", "Invoice qty", "Scan qty", "Difference",
               "MRP", "Rate", "Disc %", "Taxable value", "Scan status", "Expiry", "Scan attempt", "User", "Source"]
    hr = 5
    thin = Side(style="thin", color="C9D4D2")
    for c, h in enumerate(headers, 1):
        cell = ws.cell(row=hr, column=c, value=h)
        cell.font = Font(bold=True, color="FFFFFF")
        cell.fill = PatternFill("solid", fgColor="0F766E")
        cell.alignment = Alignment(vertical="center")

    r = hr + 1
    for item in invoice.line_items:
        cr = cmp_rows.get((item.batch_no or "").strip().lower())
        scanned = cr["scanned_qty"] if cr else 0
        status = cr["status"] if cr else "not_scanned"
        exp_state = _expiry_state(item.exp_date)
        values = [
            item.product_name, item.batch_no or "", item.mfg_date or "", item.exp_date or "", item.hsn_code or "",
            item.pack_type.value if hasattr(item.pack_type, "value") else str(item.pack_type), item.pack,
            item.qty, scanned, scanned - item.qty,
            _num(item.mrp), _num(item.rate), _num(item.disc_percent), _num(item.taxable_value),
            _STATUS_LABEL.get(status, status),
            {"expired": "Expired", "expiring": "Expiring soon"}.get(exp_state, ""),
            (cr or {}).get("attempts_taken") or "", (cr or {}).get("scanned_by_label") or "",
            (f"MANUAL — not on vendor invoice{(': ' + item.added_reason) if item.added_reason else ''}"
             f"{(' (by ' + item.added_by_name + ')') if item.added_by_name else ''}") if item.added_manually else "",
        ]
        for c, v in enumerate(values, 1):
            cell = ws.cell(row=r, column=c, value=v)
            cell.border = Border(bottom=thin)
            if status in ("short", "excess"):
                cell.fill = _FILL[status]
        r += 1

    if unexpected:
        r += 1
        ws.cell(row=r, column=1, value="Scanned but not on this invoice").font = Font(bold=True)
        r += 1
        for u in unexpected:
            values = [u.get("medicine_name") or "— unassigned —", u.get("batch_no") or "", "", u.get("exp_date") or "", "",
                      "", "", "", u.get("qty"), "", "", "", "", "", "New, not on invoice",
                      {"expired": "Expired", "expiring": "Expiring soon"}.get(_expiry_state(u.get("exp_date")), ""),
                      u.get("attempts_taken") or "", u.get("scanned_by_label") or ""]
            for c, v in enumerate(values, 1):
                cell = ws.cell(row=r, column=c, value=v)
                cell.fill = _FILL["new"]
                cell.border = Border(bottom=thin)
            r += 1

    # Totals as printed on the invoice.
    r += 1
    for label, val in (("Taxable total", invoice.taxable_total),
                       (f"GST ({_num(invoice.gst_percent):g}%)" if invoice.gst_percent is not None else "GST", invoice.gst_amount),
                       ("Invoice total", invoice.total_amount)):
        if val is None:
            continue
        ws.cell(row=r, column=13, value=label).font = Font(bold=True)
        ws.cell(row=r, column=14, value=_num(val)).font = Font(bold=True)
        r += 1

    for row in ws.iter_rows(min_row=hr + 1, min_col=11, max_col=14):
        for cell in row:
            if isinstance(cell.value, float):
                cell.number_format = "#,##0.00"

    widths = [30, 18, 10, 10, 11, 10, 8, 11, 9, 11, 10, 10, 8, 14, 16, 14, 12, 14, 38]
    for i, w in enumerate(widths, 1):
        ws.column_dimensions[get_column_letter(i)].width = w
    ws.freeze_panes = ws.cell(row=hr + 1, column=1)

    buf = BytesIO()
    wb.save(buf)
    return buf.getvalue()
