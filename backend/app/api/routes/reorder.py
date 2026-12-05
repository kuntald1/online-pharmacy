from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.models.user import User
from app.models.stock_management import Vendor
from app.models.reorder import ReorderRequest
from app.api.deps import require_admin
from app.services import reorder as svc

router = APIRouter(prefix="/api/stock-mgmt/reorder", tags=["reorder"])
# No login on this one — it is what the link inside the alert email opens.
public = APIRouter(prefix="/api/public/reorder", tags=["reorder-public"])


class SettingsIn(BaseModel):
    emails: list[str] = []
    enabled: bool = False
    hour: int = Field(default=9, ge=0, le=23)


class RequestItemIn(BaseModel):
    medicine_id: int
    qty: int = Field(ge=1)


class RequestIn(BaseModel):
    vendor_id: int
    items: list[RequestItemIn]
    note: str | None = None
    requested_by: str | None = None


def _items_for(db: Session, picked: list[RequestItemIn]) -> list[dict]:
    rows = {r["medicine_id"]: r for r in svc.reorder_rows(db, watched_only=False)}
    out = []
    for p in picked:
        r = rows.get(p.medicine_id)
        if not r:
            raise HTTPException(status_code=400, detail="One of the medicines no longer exists.")
        name = r["name"] + (f" {r['strength']}" if r["strength"] else "")
        out.append({"name": name, "qty": p.qty, "unit": r["unit"]})
    return out


# ------------------------------------------------------------------- admin
@router.get("")
def get_reorder(db: Session = Depends(get_db), _a: User = Depends(require_admin)):
    data = svc.summary(db)
    data["settings"] = svc.read_settings(db)
    data["link"] = svc.link_url(svc.active_link(db).token)
    data["vendors"] = [
        {"id": v.id, "name": v.name, "email": v.email}
        for v in db.query(Vendor).filter(Vendor.is_active.is_(True)).order_by(Vendor.name).all()
    ]
    return data


@router.put("/settings")
def put_settings(body: SettingsIn, db: Session = Depends(get_db), _a: User = Depends(require_admin)):
    bad = [e for e in body.emails if e.strip() and ("@" not in e or " " in e.strip())]
    if bad:
        raise HTTPException(status_code=400, detail=f"Not a valid email address: {bad[0]}")
    return svc.save_settings(db, body.emails, body.enabled, body.hour)


@router.post("/send-alert")
def send_alert_now(db: Session = Depends(get_db), _a: User = Depends(require_admin)):
    try:
        return svc.send_alert(db, force=True)
    except svc.EmailNotConfigured as e:
        raise HTTPException(status_code=503, detail=str(e))
    except Exception as e:
        raise HTTPException(status_code=502, detail=f"Could not send email: {e}")


@router.post("/request")
def send_request(body: RequestIn, db: Session = Depends(get_db), admin: User = Depends(require_admin)):
    vendor = db.get(Vendor, body.vendor_id)
    if not vendor:
        raise HTTPException(status_code=404, detail="Vendor not found")
    try:
        req = svc.send_vendor_request(db, vendor, _items_for(db, body.items), body.note, admin.name)
    except svc.EmailNotConfigured as e:
        raise HTTPException(status_code=503, detail=str(e))
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    except Exception as e:
        raise HTTPException(status_code=502, detail=f"Could not send email: {e}")
    return {"id": req.id, "vendor": req.vendor_name, "sent_at": req.sent_at}


@router.get("/requests")
def list_requests(db: Session = Depends(get_db), _a: User = Depends(require_admin)):
    rows = db.query(ReorderRequest).order_by(ReorderRequest.id.desc()).limit(100).all()
    return [
        {
            "id": r.id, "vendor_name": r.vendor_name, "vendor_email": r.vendor_email,
            "items": r.items_text.split("\n"), "note": r.note,
            "requested_by": r.requested_by or "Email link", "sent_at": r.sent_at,
        }
        for r in rows
    ]


# ------------------------------------------------------- public, no login
@public.get("/{token}")
def public_form(token: str, db: Session = Depends(get_db)):
    try:
        link = svc.resolve_link(db, token)
    except LookupError as e:
        raise HTTPException(status_code=404, detail=str(e))
    link.opened_count += 1
    db.commit()
    rows = [r for r in svc.reorder_rows(db) if r["status"] in ("out", "below", "near")]
    return {
        "rows": rows,
        "expires_at": link.expires_at,
        "vendors": [
            {"id": v.id, "name": v.name, "has_email": bool(v.email)}
            for v in db.query(Vendor).filter(Vendor.is_active.is_(True)).order_by(Vendor.name).all()
        ],
    }


@public.post("/{token}/send")
def public_send(token: str, body: RequestIn, db: Session = Depends(get_db)):
    try:
        link = svc.resolve_link(db, token)
    except LookupError as e:
        raise HTTPException(status_code=404, detail=str(e))
    vendor = db.get(Vendor, body.vendor_id)
    if not vendor or not vendor.is_active:
        raise HTTPException(status_code=404, detail="Vendor not found")
    try:
        req = svc.send_vendor_request(db, vendor, _items_for(db, body.items), body.note, body.requested_by, link)
    except svc.EmailNotConfigured as e:
        raise HTTPException(status_code=503, detail=str(e))
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    except Exception as e:
        raise HTTPException(status_code=502, detail=f"Could not send email: {e}")
    return {"sent_to": req.vendor_name, "items": len(body.items), "sent_at": req.sent_at}
