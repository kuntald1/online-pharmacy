from datetime import date, timedelta

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session, joinedload

from app.core.database import get_db
from app.models.user import User
from app.models.stock_management import Medicine, StockBatch
from app.models.grn import GRN, GRNItem
from app.api.deps import require_admin
from app.api.routes.stock_management import _batch_status

router = APIRouter(prefix="/api/stock-mgmt/reports", tags=["stock-reports"])

LOW_STOCK_RATIO = 0.2  # a medicine is "low" when on-hand falls under 20% of what was received


def _f(v) -> float:
    return float(v) if v is not None else 0.0


@router.get("")
def reports(db: Session = Depends(get_db), _a: User = Depends(require_admin)):
    batches = db.query(StockBatch).options(joinedload(StockBatch.medicine)).all()

    batch_rows, per_med = [], {}
    status_units = {"ok": 0, "expiring": 0, "expired": 0, "no_expiry": 0}
    for b in batches:
        st = _batch_status(b.exp_date)
        value = b.current_qty * _f(b.purchase_rate)
        status_units[st] += b.current_qty
        name = b.medicine.name if b.medicine else "—"
        batch_rows.append({
            "medicine": name, "batch_no": b.batch_no, "exp_date": b.exp_date, "status": st,
            "received": b.received_qty, "on_hand": b.current_qty, "damaged": b.damaged_qty,
            "rate": _f(b.purchase_rate) if b.purchase_rate is not None else None, "value": round(value, 2),
            "supplier": b.supplier, "location": b.location,
        })
        m = per_med.setdefault(b.medicine_id, {"medicine": name, "received": 0, "on_hand": 0, "sellable": 0, "damaged": 0, "value": 0.0})
        m["received"] += b.received_qty
        m["on_hand"] += b.current_qty
        m["damaged"] += b.damaged_qty
        if st != "expired":
            m["sellable"] += b.current_qty
        m["value"] += value

    meds = sorted(per_med.values(), key=lambda x: -x["on_hand"])
    for m in meds:
        m["value"] = round(m["value"], 2)

    # Receiving by supplier, from GRNs.
    sup: dict[str, dict] = {}
    for g in db.query(GRN).options(joinedload(GRN.items)).all():
        s = sup.setdefault(g.supplier_name or "—", {"supplier": g.supplier_name or "—", "grns": 0, "qty": 0, "value": 0.0})
        s["grns"] += 1
        for i in g.items:
            s["qty"] += i.received_qty
            s["value"] += i.received_qty * _f(i.purchase_rate)
    suppliers = sorted(({**s, "value": round(s["value"], 2)} for s in sup.values()), key=lambda x: -x["value"])

    soon = date.today() + timedelta(days=90)
    return {
        "totals": {
            "medicines": len(per_med), "batches": len(batches),
            "units_on_hand": sum(b["on_hand"] for b in batch_rows),
            "stock_value": round(sum(b["value"] for b in batch_rows), 2),
            "expired_value": round(sum(b["value"] for b in batch_rows if b["status"] == "expired"), 2),
            "damaged_units": sum(b["damaged"] for b in batch_rows),
            "low_stock_medicines": sum(1 for m in meds if m["received"] and m["sellable"] < LOW_STOCK_RATIO * m["received"]),
        },
        "low_ratio": LOW_STOCK_RATIO,
        "by_medicine": meds[:200],
        "expiry_units": status_units,
        "batches": sorted(batch_rows, key=lambda r: (r["exp_date"] is None, r["exp_date"] or date.max)),
        "suppliers": suppliers,
        "expiry_cutoff": soon,
    }
