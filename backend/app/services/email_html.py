"""One look for every email the stock system sends.

Each mail goes out as multipart: a plain-text version (for clients that do not
show HTML) and a styled HTML version built from the same facts. Layout uses
tables and inline CSS only, because mail clients ignore most modern CSS.
"""
import smtplib
from email.message import EmailMessage
from html import escape
from pathlib import Path

from app.core.config import settings

GREEN = "#2F6B52"
GREEN_SOFT = "#E8F1EC"
CREAM = "#FBF6EE"
INK = "#26332D"
MUTED = "#6B7A72"
LINE = "#E3DCCD"
CORAL = "#D9604A"
AMBER = "#C98A1B"

LOGO_PATH = Path(__file__).resolve().parent.parent / "assets" / "healthycian_logo_wide.png"
LOGO_CID = "healthycian-logo"


class EmailNotConfigured(Exception):
    pass


# ------------------------------------------------------------------ pieces
def e(v) -> str:
    return escape("" if v is None else str(v))


def p(text: str) -> str:
    return f'<p style="margin:0 0 14px;font-size:15px;line-height:1.6;color:{INK};">{e(text)}</p>'


def button(label: str, url: str) -> str:
    return (
        f'<table role="presentation" cellpadding="0" cellspacing="0" style="margin:22px 0 6px;"><tr>'
        f'<td style="background:{GREEN};border-radius:8px;">'
        f'<a href="{e(url)}" style="display:inline-block;padding:13px 26px;font-size:15px;'
        f'font-weight:600;color:#ffffff;text-decoration:none;">{e(label)}</a>'
        f'</td></tr></table>'
    )


def chip(label: str, color: str) -> str:
    return (
        f'<span style="display:inline-block;padding:2px 9px;border-radius:99px;font-size:12px;'
        f'font-weight:600;color:{color};background:{color}1A;">{e(label)}</span>'
    )


def table(headers: list[str], rows: list[list[str]], right_cols: tuple[int, ...] = ()) -> str:
    """rows hold ready HTML for each cell."""
    th = "".join(
        f'<th align="{"right" if i in right_cols else "left"}" style="padding:9px 12px;font-size:12px;'
        f'text-transform:uppercase;letter-spacing:.04em;color:{MUTED};background:{GREEN_SOFT};'
        f'border-bottom:1px solid {LINE};">{e(h)}</th>'
        for i, h in enumerate(headers)
    )
    body = ""
    for r in rows:
        tds = "".join(
            f'<td align="{"right" if i in right_cols else "left"}" style="padding:10px 12px;font-size:14px;'
            f'color:{INK};border-bottom:1px solid {LINE};">{c}</td>'
            for i, c in enumerate(r)
        )
        body += f"<tr>{tds}</tr>"
    return (
        f'<table role="presentation" width="100%" cellpadding="0" cellspacing="0" '
        f'style="border:1px solid {LINE};border-radius:8px;border-collapse:separate;overflow:hidden;margin:6px 0 18px;">'
        f"<tr>{th}</tr>{body}</table>"
    )


def callout(html_inner: str, color: str = GREEN) -> str:
    return (
        f'<div style="margin:6px 0 18px;padding:12px 14px;border-left:4px solid {color};'
        f'background:{color}12;border-radius:4px;font-size:14px;line-height:1.55;color:{INK};">{html_inner}</div>'
    )


def meta_row(pairs: list[tuple[str, str]]) -> str:
    cells = "".join(
        f'<td style="padding:0 22px 0 0;vertical-align:top;">'
        f'<div style="font-size:11px;text-transform:uppercase;letter-spacing:.05em;color:{MUTED};">{e(k)}</div>'
        f'<div style="font-size:15px;font-weight:600;color:{INK};padding-top:2px;">{e(v)}</div></td>'
        for k, v in pairs
    )
    return f'<table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 0 18px;"><tr>{cells}</tr></table>'


def layout(title: str, body_html: str, footer: str = "") -> str:
    logo = (
        f'<img src="cid:{LOGO_CID}" alt="Healthycian" height="34" style="display:block;height:34px;border:0;">'
        if LOGO_PATH.exists()
        else f'<span style="font-size:20px;font-weight:700;color:{GREEN};">Healthycian</span>'
    )
    foot = footer or "Sent automatically from Healthycian Stock Management."
    return f"""<!DOCTYPE html>
<html><body style="margin:0;padding:0;background:{CREAM};">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:{CREAM};padding:24px 12px;">
<tr><td align="center">
  <table role="presentation" width="600" cellpadding="0" cellspacing="0"
         style="width:100%;max-width:600px;background:#ffffff;border-radius:12px;overflow:hidden;
                border:1px solid {LINE};font-family:Segoe UI,Helvetica,Arial,sans-serif;">
    <tr><td style="padding:20px 28px;border-bottom:1px solid {LINE};">{logo}</td></tr>
    <tr><td style="background:{GREEN};padding:18px 28px;">
      <div style="font-size:20px;font-weight:700;color:#ffffff;line-height:1.3;">{e(title)}</div>
    </td></tr>
    <tr><td style="padding:26px 28px 8px;">{body_html}</td></tr>
    <tr><td style="padding:14px 28px 22px;border-top:1px solid {LINE};font-size:12px;color:{MUTED};line-height:1.5;">{e(foot)}</td></tr>
  </table>
</td></tr></table>
</body></html>"""


# ------------------------------------------------------------------ sending
def send_message(
    to_list: list[str], subject: str, text: str, html: str,
    pdf_bytes: bytes | None = None, pdf_name: str = "report.pdf",
) -> None:
    if not (settings.SMTP_HOST and settings.SMTP_USER and settings.SMTP_PASSWORD):
        raise EmailNotConfigured("Email is not set up on the server yet (SMTP_* settings missing).")
    msg = EmailMessage()
    msg["Subject"] = subject
    msg["From"] = settings.SMTP_FROM or settings.SMTP_USER
    msg["To"] = ", ".join(to_list)
    msg.set_content(text)
    msg.add_alternative(html, subtype="html")
    if LOGO_PATH.exists() and f"cid:{LOGO_CID}" in html:
        msg.get_payload()[1].add_related(
            LOGO_PATH.read_bytes(), maintype="image", subtype="png", cid=f"<{LOGO_CID}>",
        )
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


# ------------------------------------------------------------------ the four mails
def reorder_alert(rows: list[dict], link_url: str, expires: str) -> str:
    trs = []
    for r in rows:
        unit = f" {r['unit']}" if r.get("unit") else ""
        name = f"<b>{e(r['name'])}</b>" + (f' <span style="color:{MUTED};">{e(r["strength"])}</span>' if r.get("strength") else "")
        status = chip("Out of stock", CORAL) if r["status"] == "out" else chip("Below level", AMBER)
        trs.append([
            f"{name}<br>{status}",
            f"{e(r['sellable'])}{e(unit)}",
            e(r["reorder_level"]),
            f"<b>{e(r['suggested_qty'])}</b>{e(unit)}",
        ])
    n = len(rows)
    inner = p(f"{n} medicine{'s are' if n != 1 else ' is'} at or below the reorder level and need buying.")
    if trs:
        inner += table(["Medicine", "In stock", "Reorder level", "Suggested order"], trs, right_cols=(1, 2, 3))
    inner += p("Open the form below to choose a vendor and send the purchase request. No login needed.")
    inner += button("Choose vendor & send request", link_url)
    inner += f'<p style="margin:12px 0 6px;font-size:13px;color:{MUTED};">This link works until {e(expires)}.</p>'
    return layout(f"Reorder alert — {n} medicine{'s' if n != 1 else ''} to buy", inner)


def purchase_request(vendor_name: str, items: list[dict], note: str | None) -> str:
    trs = [
        [f"<b>{e(i['name'])}</b>", f"<b>{e(i['qty'])}</b>{e(' ' + i['unit']) if i.get('unit') else ''}"]
        for i in items
    ]
    inner = p(f"Dear {vendor_name},")
    inner += p("Please supply the following items:")
    inner += table(["Medicine", "Quantity"], trs, right_cols=(1,))
    if note:
        inner += callout(f"<b>Note:</b> {e(note)}", AMBER)
    inner += p("Please confirm availability and the expected delivery date.")
    inner += p("Thank you.")
    return layout("Purchase request", inner)


def receiving_note(invoice_no: str, text: str, has_pdf: bool) -> str:
    """Turns the message the admin reviewed (plain text with • bullets) into a
    styled mail. Whatever they edited in the box is what the vendor sees."""
    blocks, bullets = "", []

    def flush():
        nonlocal blocks, bullets
        if bullets:
            blocks += table(["Finding"], [[e(b)] for b in bullets])
            bullets = []

    for raw in text.splitlines():
        line = raw.strip()
        if not line:
            flush()
            continue
        if line.startswith(("•", "-", "*")):
            bullets.append(line.lstrip("•-* ").strip())
            continue
        flush()
        if line.lower().startswith("net adjustment"):
            blocks += callout(f"<b>{e(line)}</b>")
        elif line.lower().startswith("everything received matches"):
            blocks += callout(f"<b>{e(line)}</b>")
        else:
            blocks += p(line)
    flush()
    inner = meta_row([("Invoice", invoice_no or "—")]) + blocks
    if has_pdf:
        inner += callout("The detailed discrepancy report is attached as a PDF.", GREEN)
    return layout(f"Invoice {invoice_no} — receiving note" if invoice_no else "Receiving note", inner)


def discrepancy_report(report: dict, total: int) -> str:
    rows = []
    for key, name, items, _k, _h in report["sections"]:
        if key == "manual" and not items:
            continue
        count = len(items)
        flag = chip(str(count), CORAL if count else "#5B8A72") if key not in ("manual",) else chip(str(count), AMBER)
        rows.append([e(name), flag])
    inner = meta_row([
        ("Wholesaler", report["wholesaler"]),
        ("Invoice", report["invoice_no"]),
        ("Invoice date", report["invoice_date"]),
    ])
    inner += p(f"{total} issue(s) were found while receiving this invoice. Summary:")
    inner += table(["Check", "Count"], rows, right_cols=(1,))
    inner += callout("The full line-by-line report is attached as a PDF.")
    inner += f'<p style="margin:6px 0;font-size:13px;color:{MUTED};">Generated {e(report["generated"])}</p>'
    return layout("Stock discrepancy report", inner)
