from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field
from sqlalchemy import func
from sqlalchemy.orm import Session, joinedload

from app.core.database import get_db
from app.models.user import User
from app.models.stock_management import StockBatch, Rack
from app.models.stock_transfer import StockTransfer
from app.api.deps import require_admin

router = APIRouter(prefix="/api/stock-mgmt", tags=["stock-transfer"])


class TransferIn(BaseModel):
    batch_ids: list[int] = Field(min_length=1)
    to_location: str = Field(min_length=1, max_length=100)
    reason: str | None = None


def _out(t: StockTransfer) -> dict:
    b = t.batch
    return {
        "id": t.id, "created_at": t.created_at,
        "medicine_name": b.medicine.name if b and b.medicine else None,
        "batch_no": b.batch_no if b else None,
        "from_location": t.from_location, "to_location": t.to_location, "qty": t.qty,
        "reason": t.reason, "transferred_by": t.transferred_by.name if t.transferred_by else None,
    }


@router.get("/locations")
def locations(db: Session = Depends(get_db), _a: User = Depends(require_admin)):
    """Every rack in the Rack Master, plus any location typed in before the
    master existed, with what is sitting in it."""
    used = {
        (loc or "").strip().lower(): (loc, int(n), int(q))
        for loc, n, q in db.query(
            StockBatch.location, func.count(StockBatch.id), func.coalesce(func.sum(StockBatch.current_qty), 0)
        ).group_by(StockBatch.location).all()
        if loc and loc.strip()
    }
    out = []
    for r in db.query(Rack).filter(Rack.is_active.is_(True)).order_by(Rack.name).all():
        _n, batches, qty = used.pop(r.name.strip().lower(), (r.name, 0, 0))
        out.append({"location": r.name, "description": r.description, "batches": batches, "qty": qty, "in_master": True})
    for loc, batches, qty in used.values():  # legacy, not in the master
        out.append({"location": loc, "description": None, "batches": batches, "qty": qty, "in_master": False})
    return out


@router.post("/transfers")
def create_transfer(body: TransferIn, db: Session = Depends(get_db), admin: User = Depends(require_admin)):
    to = body.to_location.strip()
    if not to:
        raise HTTPException(status_code=400, detail="Enter the destination location")
    batches = (
        db.query(StockBatch).filter(StockBatch.id.in_(body.batch_ids)).with_for_update().all()
    )
    if len(batches) != len(set(body.batch_ids)):
        raise HTTPException(status_code=404, detail="A selected batch was not found")
    moved = []
    for b in batches:
        if (b.location or "").strip().lower() == to.lower():
            continue  # already there
        t = StockTransfer(
            batch_id=b.id, from_location=b.location, to_location=to, qty=b.current_qty,
            reason=(body.reason or "").strip() or None, transferred_by_id=admin.id,
        )
        db.add(t)
        b.location = to
        moved.append(t)
    if not moved:
        raise HTTPException(status_code=400, detail="All selected batches are already at that location")
    db.commit()
    for t in moved:
        db.refresh(t)
    return {"moved": len(moved), "transfers": [_out(t) for t in moved]}


@router.get("/transfers")
def list_transfers(limit: int = Query(default=200, le=500), db: Session = Depends(get_db), _a: User = Depends(require_admin)):
    rows = (
        db.query(StockTransfer).options(joinedload(StockTransfer.batch).joinedload(StockBatch.medicine), joinedload(StockTransfer.transferred_by))
        .order_by(StockTransfer.id.desc()).limit(limit).all()
    )
    return [_out(t) for t in rows]
