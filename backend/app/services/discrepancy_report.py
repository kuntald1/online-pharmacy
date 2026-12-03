"""Discrepancy report for a stock-verification scan session: builds the
list of problems (missing / short / excess / new / expired) from the same
compare_session() data the admin page shows, renders it as a PDF, and can
email it. Expiry parsing mirrors the admin page's popup."""
import calendar
from pathlib import Path
import re
import smtplib
from datetime import datetime
from email.message import EmailMessage
from io import BytesIO
from zoneinfo import ZoneInfo

from sqlalchemy.orm import Session

from app.core.config import settings
from app.models.invoice import Invoice
from app.models.stock_verification import ScanSession
from app.services.strip_scan import compare_session, StripScanError

_MONTHS = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"]


def _expiry_state(text: str | None) -> str | None:
    """'expired' / 'expiring' (within 3 months) / None. Expiry is good
    through the last day of the printed month."""
    if not text:
        return None
    t = text.strip().upper()
    m = y = None
    mt = re.match(r"^(\d{1,2})\s*[/\-.]\s*(\d{2,4})$", t)
    if mt:
        m, y = int(mt.group(1)), int(mt.group(2))
    else:
        mt = re.match(r"^([A-Z]{3})[A-Z]*\s*[/\-.\s]\s*(\d{2,4})$", t)
        if mt and mt.group(1) in _MONTHS:
            m, y = _MONTHS.index(mt.group(1)) + 1, int(mt.group(2))
    if not m or not 1 <= m <= 12 or y is None:
        return None
    if y < 100:
        y += 2000
    end = datetime(y, m, calendar.monthrange(y, m)[1], 23, 59, 59)
    now = datetime.now()
    if end < now:
        return "expired"
    mo = now.month + 3
    limit = datetime(now.year + (mo - 1) // 12, (mo - 1) % 12 + 1, 1)
    return "expiring" if end < limit else None


def build_report(db: Session, session_id: int) -> dict:
    session_row = db.query(ScanSession).filter(ScanSession.id == session_id).first()
    if not session_row:
        raise StripScanError("Scan session not found")
    invoice = db.query(Invoice).filter(Invoice.id == session_row.invoice_id).first()
    result = compare_session(db, session_id)

    missing, short, excess, expired, expiring = [], [], [], [], []
    for r in result["rows"]:
        base = {"product": r["product_name"], "batch": r["batch_no"], "expected": r["expected_qty"], "scanned": r["scanned_qty"]}
        item = next((i for i in invoice.line_items if i.batch_no == r["batch_no"] and i.product_name == r["product_name"]), None)
        base["exp"] = item.exp_date if item else None
        if r["status"] == "not_scanned":
            missing.append(base)
        elif r["status"] == "short":
            short.append({**base, "diff": r["expected_qty"] - r["scanned_qty"]})
        elif r["status"] == "excess":
            excess.append({**base, "diff": r["scanned_qty"] - r["expected_qty"]})
        state = _expiry_state(base["exp"])
        if state == "expired":
            expired.append(base)
        elif state == "expiring":
            expiring.append(base)
    manual = [
        {"product": li.product_name, "batch": li.batch_no, "qty": li.qty,
         "reason": li.added_reason or "—", "by": li.added_by_name or "—"}
        for li in invoice.line_items if li.added_manually
    ]
    unexpected = [
        {"product": u.get("medicine_name") or "— unassigned —", "batch": u.get("batch_no"), "exp": u.get("exp_date"), "scanned": u.get("qty")}
        for u in result["unexpected_scans"]
    ]
    return {
        "wholesaler": invoice.wholesaler_name or "Unknown wholesaler",
        "invoice_no": invoice.invoice_no or "—",
        "invoice_date": invoice.invoice_date or "—",
        "generated": datetime.now(ZoneInfo("Asia/Kolkata")).strftime("%d %b %Y, %I:%M %p IST"),
        "sections": [
            ("missing", "Not scanned / missing", missing, ["product", "batch", "exp", "expected"], ["Product", "Batch", "Exp", "Invoice qty"]),
            ("short", "Under-scanned (less than invoice)", short, ["product", "batch", "expected", "scanned", "diff"], ["Product", "Batch", "Invoice", "Scanned", "Short by"]),
            ("excess", "Over-scanned (more than invoice)", excess, ["product", "batch", "expected", "scanned", "diff"], ["Product", "Batch", "Invoice", "Scanned", "Extra"]),
            ("unexpected", "Not on this invoice (new items)", unexpected, ["product", "batch", "exp", "scanned"], ["Product", "Batch", "Exp", "Scanned"]),
            ("expired", "Expired", expired, ["product", "batch", "exp", "expected"], ["Product", "Batch", "Exp", "Invoice qty"]),
            ("expiring", "Expiring within 3 months", expiring, ["product", "batch", "exp", "expected"], ["Product", "Batch", "Exp", "Invoice qty"]),
            ("manual", "Added manually — not on the vendor's invoice", manual, ["product", "batch", "qty", "reason", "by"], ["Product", "Batch", "Qty", "Reason", "Added by"]),
        ],
    }


def filter_sections(report: dict, keys: list[str] | None) -> dict:
    """Keeps only the sections the admin ticked in the popup (None = all)."""
    if keys is None:
        return report
    # "manual" is information about the invoice itself, so it always stays in.
    return {**report, "sections": [sec for sec in report["sections"] if sec[0] in keys or sec[0] == "manual"]}


def render_pdf(report: dict) -> bytes:
    from reportlab.lib import colors
    from reportlab.lib.pagesizes import A4
    from reportlab.lib.styles import getSampleStyleSheet
    from reportlab.lib.units import mm
    from reportlab.platypus import SimpleDocTemplate, Paragraph, Spacer, Table, TableStyle

    styles = getSampleStyleSheet()
    cell = styles["BodyText"]
    cell.fontSize = 8
    cell.leading = 10
    buf = BytesIO()
    doc = SimpleDocTemplate(buf, pagesize=A4, leftMargin=14 * mm, rightMargin=14 * mm, topMargin=14 * mm, bottomMargin=14 * mm)
    total = sum(len(rows) for key, name, rows, _, _ in report["sections"] if key not in ("expiring", "manual"))
    story = []
    logo_path = Path(__file__).resolve().parent.parent / "assets" / "healthycian_logo_wide.png"
    if logo_path.exists():
        from reportlab.platypus import Image as RLImage
        w = 70 * mm
        logo = RLImage(str(logo_path), width=w, height=w * 221 / 880)
        logo.hAlign = "LEFT"
        story += [logo, Spacer(1, 4 * mm)]
    story += [
        Paragraph("Stock Verification — Discrepancy Report", styles["Title"]),
        Paragraph(f"{report['wholesaler']} · Invoice {report['invoice_no']} · {report['invoice_date']}", styles["Normal"]),
        Paragraph(f"Generated {report['generated']} · {total} issue(s)", styles["Normal"]),
        Spacer(1, 6 * mm),
    ]
    for _key, name, rows, keys, headers in report["sections"]:
        if _key == "manual" and not rows:
            continue
        story.append(Paragraph(f"{name} ({len(rows)})", styles["Heading3"]))
        if not rows:
            story.append(Paragraph("None.", styles["Normal"]))
        else:
            data = [headers] + [
                [Paragraph(str(r.get(k) if r.get(k) is not None else "—"), cell) for k in keys] for r in rows
            ]
            t = Table(data, repeatRows=1, colWidths=[None] + [22 * mm] * (len(headers) - 1))
            t.setStyle(TableStyle([
                ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#E4F5F2")),
                ("FONTSIZE", (0, 0), (-1, 0), 8),
                ("GRID", (0, 0), (-1, -1), 0.3, colors.HexColor("#C9D4D2")),
                ("VALIGN", (0, 0), (-1, -1), "TOP"),
            ]))
            story.append(t)
        story.append(Spacer(1, 4 * mm))
    doc.build(story)
    return buf.getvalue()


class EmailNotConfigured(Exception):
    pass


def send_report_email(to_email: str, pdf_bytes: bytes, report: dict) -> None:
    if not (settings.SMTP_HOST and settings.SMTP_USER and settings.SMTP_PASSWORD):
        raise EmailNotConfigured("Email is not set up on the server yet (SMTP_* settings missing).")
    msg = EmailMessage()
    msg["Subject"] = f"Stock discrepancy report — {report['wholesaler']} / {report['invoice_no']}"
    msg["From"] = settings.SMTP_FROM or settings.SMTP_USER
    msg["To"] = to_email
    msg.set_content(
        f"Discrepancy report for {report['wholesaler']}, invoice {report['invoice_no']} "
        f"(generated {report['generated']}) is attached."
    )
    msg.add_attachment(pdf_bytes, maintype="application", subtype="pdf", filename=f"discrepancy_{report['invoice_no']}.pdf")
    if settings.SMTP_PORT == 465:
        with smtplib.SMTP_SSL(settings.SMTP_HOST, settings.SMTP_PORT, timeout=30) as s:
            s.login(settings.SMTP_USER, settings.SMTP_PASSWORD)
            s.send_message(msg)
    else:
        with smtplib.SMTP(settings.SMTP_HOST, settings.SMTP_PORT, timeout=30) as s:
            s.starttls()
            s.login(settings.SMTP_USER, settings.SMTP_PASSWORD)
            s.send_message(msg)
