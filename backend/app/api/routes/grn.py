from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel
from sqlalchemy.orm import Session, joinedload

from app.core.database import get_db
from app.models.user import User
from app.models.invoice import Invoice
from app.models.grn import GRN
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
    limit: int = Query(default=100, le=300),
    db: Session = Depends(get_db),
    _admin: User = Depends(require_admin),
):
    query = db.query(GRN).options(joinedload(GRN.items), joinedload(GRN.created_by))
    if q:
        like = f"%{q.strip()}%"
        query = query.filter(GRN.grn_no.ilike(like) | GRN.invoice_no.ilike(like) | GRN.supplier_name.ilike(like))
    return [grn_out(g) for g in query.order_by(GRN.id.desc()).limit(limit).all()]
