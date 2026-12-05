"""Reorder level (ROL).

A medicine with a reorder level is watched: once the sellable stock (what is
on hand and not expired) drops to that number, it needs buying again. The
admin gets one alert mail a day carrying a link that opens a purchase-request
form — no login — so a vendor can be picked and asked for the stock there and
then.
"""
import secrets
import smtplib
from datetime import date, datetime, timedelta
from email.message import EmailMessage

from sqlalchemy.orm import Session

from app.core.config import settings
from app.models.settings import AppSetting
from app.models.enums import SettingCategory
from app.models.stock_management import Medicine, StockBatch, Vendor
from app.models.reorder import ReorderLink, ReorderRequest

# Settings keys (stored in the generic app_settings table)
EMAILS_KEY = "reorder_alert_emails"
ENABLED_KEY = "reorder_alert_enabled"
HOUR_KEY = "reorder_alert_hour"          # hour of the day, India time
LAST_SENT_KEY = "reorder_alert_last_sent"

LINK_DAYS = 14          # how long a link in an email keeps working
NEAR_MARGIN = 0.25      # "near" = within 25% above the reorder level

STATUS_LABELS = {
    "out": "Out of stock",
    "below": "Below reorder level",
    "near": "Near reorder level",
    "ok": "Healthy",
}


class EmailNotConfigured(Exception):
    pass


# ----------------------------------------------------------------- settings
def get_setting(db: Session, key: str, default: str = "") -> str:
    row = db.get(AppSetting, key)
    return row.value if row else default


def set_setting(db: Session, key: str, value: str, label: str) -> None:
    row = db.get(AppSetting, key)
    if row:
        row.value = value
        row.updated_at = datetime.utcnow()
    else:
        db.add(AppSetting(key=key, value=value, category=SettingCategory.store, label=label))


def alert_emails(db: Session) -> list[str]:
    raw = get_setting(db, EMAILS_KEY, "")
    return [e.strip() for e in raw.replace(";", ",").split(",") if e.strip()]


def read_settings(db: Session) -> dict:
    return {
        "emails": alert_emails(db),
        "enabled": get_setting(db, ENABLED_KEY, "false") == "true",
        "hour": int(get_setting(db, HOUR_KEY, "9") or 9),
        "last_sent": get_setting(db, LAST_SENT_KEY, "") or None,
        "email_configured": bool(settings.SMTP_HOST and settings.SMTP_USER and settings.SMTP_PASSWORD),
    }


def save_settings(db: Session, emails: list[str], enabled: bool, hour: int) -> dict:
    set_setting(db, EMAILS_KEY, ", ".join(e.strip() for e in emails if e.strip()), "Reorder alert recipients")
    set_setting(db, ENABLED_KEY, "true" if enabled else "false", "Reorder alert enabled")
    set_setting(db, HOUR_KEY, str(max(0, min(23, hour))), "Reorder alert hour (IST)")
    db.commit()
    return read_settings(db)


# -------------------------------------------------------------- the numbers
def _status(sellable: int, level: int) -> str:
    if sellable <= 0:
        return "out"
    if sellable <= level:
        return "below"
    if sellable <= level * (1 + NEAR_MARGIN):
        return "near"
    return "ok"


def reorder_rows(db: Session, watched_only: bool = True) -> list[dict]:
    """One row per medicine that has a reorder level set."""
    today = date.today()
    meds = db.query(Medicine).filter(Medicine.is_active.is_(True)).order_by(Medicine.name).all()
    batches = db.query(StockBatch).all()

    on_hand: dict[int, int] = {}
    sellable: dict[int, int] = {}
    last_vendor: dict[int, tuple[int | None, str | None]] = {}
    for b in batches:
        on_hand[b.medicine_id] = on_hand.get(b.medicine_id, 0) + b.current_qty
        if b.exp_date is None or b.exp_date >= today:
            sellable[b.medicine_id] = sellable.get(b.medicine_id, 0) + b.current_qty
        if b.vendor_id or b.supplier:
            last_vendor[b.medicine_id] = (b.vendor_id, b.supplier)

    rows = []
    for m in meds:
        level = m.reorder_level or 0
        if watched_only and level <= 0:
            continue
        sell = sellable.get(m.id, 0)
        vid, vname = last_vendor.get(m.id, (None, None))
        rows.append({
            "medicine_id": m.id,
            "name": m.name,
            "strength": m.strength,
            "unit": m.unit,
            "reorder_level": level,
            "reorder_qty": m.reorder_qty or 0,
            "on_hand": on_hand.get(m.id, 0),
            "sellable": sell,
            "shortfall": max(0, level - sell),
            "suggested_qty": (m.reorder_qty or 0) or max(0, level - sell),
            "status": _status(sell, level),
            "last_vendor_id": vid,
            "last_vendor_name": vname,
        })
    # Worst first: out of stock, then furthest below the line.
    order = {"out": 0, "below": 1, "near": 2, "ok": 3}
    rows.sort(key=lambda r: (order[r["status"]], -r["shortfall"], r["name"]))
    return rows


def summary(db: Session) -> dict:
    rows = reorder_rows(db)
    counts = {k: 0 for k in STATUS_LABELS}
    for r in rows:
        counts[r["status"]] += 1
    unwatched = (
        db.query(Medicine).filter(Medicine.is_active.is_(True), Medicine.reorder_level <= 0).count()
    )
    return {
        "counts": counts,
        "labels": STATUS_LABELS,
        "watched": len(rows),
        "not_watched": unwatched,
        "needs_action": counts["out"] + counts["below"],
        "rows": rows,
    }


# ------------------------------------------------------------------- links
def active_link(db: Session) -> ReorderLink:
    """The link that goes into emails. One live link at a time; a new one is
    minted when the old one is close to running out."""
    link = (
        db.query(ReorderLink)
        .filter(ReorderLink.revoked.is_(False), ReorderLink.expires_at > datetime.utcnow() + timedelta(days=1))
        .order_by(ReorderLink.id.desc()).first()
    )
    if link:
        return link
    link = ReorderLink(token=secrets.token_urlsafe(24), expires_at=datetime.utcnow() + timedelta(days=LINK_DAYS))
    db.add(link)
    db.commit()
    db.refresh(link)
    return link


def link_url(token: str) -> str:
    return f"{settings.APP_PUBLIC_URL.rstrip('/')}/admin/reorder/{token}"


def resolve_link(db: Session, token: str) -> ReorderLink:
    link = db.query(ReorderLink).filter(ReorderLink.token == token).first()
    if not link or link.revoked or link.expires_at < datetime.utcnow():
        raise LookupError("This link has expired. Ask the pharmacy for a fresh one.")
    return link


# ------------------------------------------------------------------ emails
def _send(to_list: list[str], subject: str, body: str) -> None:
    if not (settings.SMTP_HOST and settings.SMTP_USER and settings.SMTP_PASSWORD):
        raise EmailNotConfigured("Email is not set up on the server yet (SMTP_* settings missing).")
    msg = EmailMessage()
    msg["Subject"] = subject
    msg["From"] = settings.SMTP_FROM or settings.SMTP_USER
    msg["To"] = ", ".join(to_list)
    msg.set_content(body)
    if settings.SMTP_PORT == 465:
        with smtplib.SMTP_SSL(settings.SMTP_HOST, settings.SMTP_PORT, timeout=30) as s:
            s.login(settings.SMTP_USER, settings.SMTP_PASSWORD)
            s.send_message(msg)
    else:
        with smtplib.SMTP(settings.SMTP_HOST, settings.SMTP_PORT, timeout=30) as s:
            s.starttls()
            s.login(settings.SMTP_USER, settings.SMTP_PASSWORD)
            s.send_message(msg)


def send_alert(db: Session, force: bool = False) -> dict:
    """Send today's reorder alert. Returns what happened, never raises for an
    empty list — there is simply nothing to send."""
    rows = [r for r in reorder_rows(db) if r["status"] in ("out", "below")]
    to = alert_emails(db)
    if not to:
        return {"sent": False, "reason": "No recipient email addresses saved."}
    if not rows and not force:
        return {"sent": False, "reason": "Nothing is below its reorder level."}

    link = active_link(db)
    lines = [
        "These medicines are at or below their reorder level:",
        "",
    ]
    for r in rows:
        unit = f" {r['unit']}" if r["unit"] else ""
        lines.append(
            f"• {r['name']}{(' ' + r['strength']) if r['strength'] else ''} — "
            f"{r['sellable']}{unit} in stock, reorder level {r['reorder_level']}, "
            f"suggested order {r['suggested_qty']}"
        )
    if not rows:
        lines.append("(nothing below the line right now)")
    lines += [
        "",
        "Open this link to pick a vendor and send the purchase request. No login needed:",
        link_url(link.token),
        "",
        f"The link works until {link.expires_at.date().strftime('%d/%m/%Y')}.",
    ]
    _send(to, f"Reorder alert — {len(rows)} medicine(s) need buying", "\n".join(lines))
    set_setting(db, LAST_SENT_KEY, date.today().isoformat(), "Reorder alert last sent")
    db.commit()
    return {"sent": True, "recipients": to, "medicines": len(rows), "link": link_url(link.token)}


def send_vendor_request(
    db: Session, vendor: Vendor, items: list[dict], note: str | None, requested_by: str | None,
    link: ReorderLink | None = None,
) -> ReorderRequest:
    """Email a purchase request to one vendor and keep a record of it."""
    if not vendor.email:
        raise ValueError(f"{vendor.name} has no email address in Vendor Master.")
    if not items:
        raise ValueError("Pick at least one medicine.")

    lines = [f"Dear {vendor.name},", "", "Please supply the following:", ""]
    item_lines = []
    for i in items:
        text = f"{i['name']} — {i['qty']}{(' ' + i['unit']) if i.get('unit') else ''}"
        item_lines.append(text)
        lines.append(f"• {text}")
    if note:
        lines += ["", note]
    lines += ["", "Please confirm availability and expected delivery date.", "", "Thank you."]

    _send([vendor.email], "Purchase request", "\n".join(lines))
    req = ReorderRequest(
        vendor_id=vendor.id, vendor_name=vendor.name, vendor_email=vendor.email,
        items_text="\n".join(item_lines), note=(note or "").strip() or None,
        requested_by=(requested_by or "").strip() or None,
        link_id=link.id if link else None,
    )
    if link:
        link.last_used_at = datetime.utcnow()
    db.add(req)
    db.commit()
    db.refresh(req)
    return req


def due_now(db: Session) -> bool:
    """True when today's alert has not gone out yet and the hour has come."""
    cfg = read_settings(db)
    if not cfg["enabled"] or not cfg["emails"]:
        return False
    now_ist = datetime.utcnow() + timedelta(hours=5, minutes=30)
    if now_ist.hour < cfg["hour"]:
        return False
    return cfg["last_sent"] != now_ist.date().isoformat()
