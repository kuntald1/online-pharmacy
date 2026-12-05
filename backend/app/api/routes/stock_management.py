from datetime import date, datetime, timedelta
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field
from sqlalchemy import func
from sqlalchemy.orm import Session, joinedload

from app.core.database import get_db
from app.models.user import User
from app.models.stock_management import Medicine, StockBatch, Vendor, StockAdjustment, Rack
from app.api.deps import require_admin

router = APIRouter(prefix="/api/stock-mgmt", tags=["stock-management"])

EXPIRING_DAYS = 90


def _clean(v: str | None) -> str | None:
    v = (v or "").strip()
    return v or None


def _batch_status(exp: date | None) -> str:
    if exp is None:
        return "no_expiry"
    today = date.today()
    if exp < today:
        return "expired"
    if exp <= today + timedelta(days=EXPIRING_DAYS):
        return "expiring"
    return "ok"


# ---------------------------------------------------------------- schemas

class MedicineIn(BaseModel):
    name: str = Field(min_length=1, max_length=255)
    generic_name: str | None = None
    brand_name: str | None = None
    category: str | None = None
    dosage_form: str | None = None
    strength: str | None = None
    manufacturer: str | None = None
    unit: str | None = None
    hsn_code: str | None = None
    reorder_level: int = 0
    reorder_qty: int = 0
    is_active: bool = True


class MedicineUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=255)
    generic_name: str | None = None
    brand_name: str | None = None
    category: str | None = None
    dosage_form: str | None = None
    strength: str | None = None
    manufacturer: str | None = None
    unit: str | None = None
    hsn_code: str | None = None
    reorder_level: int | None = None
    reorder_qty: int | None = None
    is_active: bool | None = None


class MedicineOut(BaseModel):
    id: int
    name: str
    generic_name: str | None = None
    brand_name: str | None = None
    category: str | None = None
    dosage_form: str | None = None
    strength: str | None = None
    manufacturer: str | None = None
    unit: str | None = None
    hsn_code: str | None = None
    reorder_level: int = 0
    reorder_qty: int = 0
    is_active: bool
    batch_count: int = 0

    class Config:
        from_attributes = True


class BatchIn(BaseModel):
    medicine_id: int
    batch_no: str = Field(min_length=1, max_length=100)
    mfg_date: date | None = None
    exp_date: date | None = None
    received_qty: int = Field(default=0, ge=0)
    current_qty: int | None = Field(default=None, ge=0)  # blank = same as received
    damaged_qty: int = Field(default=0, ge=0)
    vendor_id: int | None = None
    purchase_rate: float | None = Field(default=None, ge=0)
    mrp: float | None = Field(default=None, ge=0)
    location: str | None = None


class BatchUpdate(BaseModel):
    batch_no: str | None = Field(default=None, min_length=1, max_length=100)
    mfg_date: date | None = None
    exp_date: date | None = None
    received_qty: int | None = Field(default=None, ge=0)
    current_qty: int | None = Field(default=None, ge=0)
    damaged_qty: int | None = Field(default=None, ge=0)
    vendor_id: int | None = None
    purchase_rate: float | None = Field(default=None, ge=0)
    mrp: float | None = Field(default=None, ge=0)
    location: str | None = None


def _batch_out(b: StockBatch) -> dict:
    return {
        "id": b.id,
        "medicine_id": b.medicine_id,
        "medicine_name": b.medicine.name if b.medicine else None,
        "batch_no": b.batch_no,
        "mfg_date": b.mfg_date,
        "exp_date": b.exp_date,
        "received_qty": b.received_qty,
        "current_qty": b.current_qty,
        "damaged_qty": b.damaged_qty,
        "vendor_id": b.vendor_id,
        "supplier": b.vendor.name if b.vendor else b.supplier,
        "purchase_rate": float(b.purchase_rate) if b.purchase_rate is not None else None,
        "mrp": float(b.mrp) if b.mrp is not None else None,
        "location": b.location,
        "status": _batch_status(b.exp_date),
    }


# --------------------------------------------------------------- medicines

@router.get("/medicines", response_model=list[MedicineOut])
def list_medicines(
    q: str | None = Query(default=None),
    db: Session = Depends(get_db),
    _admin: User = Depends(require_admin),
):
    query = db.query(Medicine)
    if q:
        like = f"%{q.strip()}%"
        query = query.filter(
            Medicine.name.ilike(like) | Medicine.generic_name.ilike(like) | Medicine.brand_name.ilike(like)
        )
    meds = query.order_by(Medicine.name).all()
    counts = dict(
        db.query(StockBatch.medicine_id, func.count(StockBatch.id)).group_by(StockBatch.medicine_id).all()
    )
    out = []
    for m in meds:
        item = MedicineOut.model_validate(m)
        item.batch_count = counts.get(m.id, 0)
        out.append(item)
    return out


def _duplicate(db: Session, name: str, strength: str | None, form: str | None, exclude_id: int | None = None) -> bool:
    q = db.query(Medicine).filter(
        func.lower(Medicine.name) == name.lower(),
        func.coalesce(func.lower(Medicine.strength), "") == (strength or "").lower(),
        func.coalesce(func.lower(Medicine.dosage_form), "") == (form or "").lower(),
    )
    if exclude_id:
        q = q.filter(Medicine.id != exclude_id)
    return db.query(q.exists()).scalar()


@router.post("/medicines", response_model=MedicineOut)
def create_medicine(payload: MedicineIn, db: Session = Depends(get_db), _admin: User = Depends(require_admin)):
    data = payload.model_dump()
    data["name"] = payload.name.strip()
    for k in ("generic_name", "brand_name", "category", "dosage_form", "strength", "manufacturer", "unit", "hsn_code"):
        data[k] = _clean(data[k])
    if _duplicate(db, data["name"], data["strength"], data["dosage_form"]):
        raise HTTPException(status_code=400, detail="This medicine (same name, strength and form) already exists")
    med = Medicine(**data)
    db.add(med)
    db.commit()
    db.refresh(med)
    return MedicineOut.model_validate(med)


@router.patch("/medicines/{medicine_id}", response_model=MedicineOut)
def update_medicine(medicine_id: int, payload: MedicineUpdate, db: Session = Depends(get_db), _admin: User = Depends(require_admin)):
    med = db.get(Medicine, medicine_id)
    if not med:
        raise HTTPException(status_code=404, detail="Medicine not found")
    changes = payload.model_dump(exclude_unset=True)
    for k, v in changes.items():
        if k == "is_active":
            if v is not None:
                med.is_active = v
        elif k == "name":
            if v:
                med.name = v.strip()
        elif k in ("reorder_level", "reorder_qty"):
            setattr(med, k, max(0, v or 0))
        else:
            setattr(med, k, _clean(v))
    if _duplicate(db, med.name, med.strength, med.dosage_form, exclude_id=med.id):
        db.rollback()
        raise HTTPException(status_code=400, detail="This medicine (same name, strength and form) already exists")
    db.commit()
    db.refresh(med)
    item = MedicineOut.model_validate(med)
    item.batch_count = db.query(func.count(StockBatch.id)).filter(StockBatch.medicine_id == med.id).scalar() or 0
    return item


@router.delete("/medicines/{medicine_id}")
def delete_medicine(medicine_id: int, db: Session = Depends(get_db), _admin: User = Depends(require_admin)):
    med = db.get(Medicine, medicine_id)
    if not med:
        raise HTTPException(status_code=404, detail="Medicine not found")
    if db.query(StockBatch).filter(StockBatch.medicine_id == medicine_id).count():
        raise HTTPException(status_code=400, detail="This medicine has batches. Mark it inactive instead of deleting.")
    db.delete(med)
    db.commit()
    return {"status": "deleted"}


# ----------------------------------------------------------------- vendors

class VendorIn(BaseModel):
    name: str = Field(min_length=1, max_length=255)
    contact_person: str | None = None
    phone: str | None = None
    email: str | None = None
    gstin: str | None = None
    address: str | None = None
    is_active: bool = True


class VendorUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=255)
    contact_person: str | None = None
    phone: str | None = None
    email: str | None = None
    gstin: str | None = None
    address: str | None = None
    is_active: bool | None = None


class VendorOut(BaseModel):
    id: int
    name: str
    contact_person: str | None = None
    phone: str | None = None
    email: str | None = None
    gstin: str | None = None
    address: str | None = None
    is_active: bool
    batch_count: int = 0

    class Config:
        from_attributes = True


def _vendor_exists(db: Session, name: str, exclude_id: int | None = None) -> bool:
    q = db.query(Vendor).filter(func.lower(Vendor.name) == name.lower())
    if exclude_id:
        q = q.filter(Vendor.id != exclude_id)
    return db.query(q.exists()).scalar()


@router.get("/vendors", response_model=list[VendorOut])
def list_vendors(q: str | None = None, db: Session = Depends(get_db), _admin: User = Depends(require_admin)):
    query = db.query(Vendor)
    if q:
        like = f"%{q.strip()}%"
        query = query.filter(Vendor.name.ilike(like) | Vendor.phone.ilike(like) | Vendor.gstin.ilike(like))
    counts = dict(db.query(StockBatch.vendor_id, func.count(StockBatch.id)).group_by(StockBatch.vendor_id).all())
    out = []
    for v in query.order_by(Vendor.name).all():
        item = VendorOut.model_validate(v)
        item.batch_count = counts.get(v.id, 0)
        out.append(item)
    return out


@router.post("/vendors", response_model=VendorOut)
def create_vendor(payload: VendorIn, db: Session = Depends(get_db), _admin: User = Depends(require_admin)):
    name = payload.name.strip()
    if _vendor_exists(db, name):
        raise HTTPException(status_code=400, detail="A vendor with this name already exists")
    v = Vendor(
        name=name, contact_person=_clean(payload.contact_person), phone=_clean(payload.phone),
        email=_clean(payload.email), gstin=_clean(payload.gstin), address=_clean(payload.address),
        is_active=payload.is_active,
    )
    db.add(v)
    db.commit()
    db.refresh(v)
    return VendorOut.model_validate(v)


@router.patch("/vendors/{vendor_id}", response_model=VendorOut)
def update_vendor(vendor_id: int, payload: VendorUpdate, db: Session = Depends(get_db), _admin: User = Depends(require_admin)):
    v = db.get(Vendor, vendor_id)
    if not v:
        raise HTTPException(status_code=404, detail="Vendor not found")
    changes = payload.model_dump(exclude_unset=True)
    if changes.get("name"):
        new_name = changes["name"].strip()
        if _vendor_exists(db, new_name, exclude_id=v.id):
            raise HTTPException(status_code=400, detail="A vendor with this name already exists")
        v.name = new_name
        # keep the name copy on this vendor's batches in step
        db.query(StockBatch).filter(StockBatch.vendor_id == v.id).update({"supplier": new_name})
    for k in ("contact_person", "phone", "email", "gstin", "address"):
        if k in changes:
            setattr(v, k, _clean(changes[k]))
    if changes.get("is_active") is not None:
        v.is_active = changes["is_active"]
    db.commit()
    db.refresh(v)
    item = VendorOut.model_validate(v)
    item.batch_count = db.query(func.count(StockBatch.id)).filter(StockBatch.vendor_id == v.id).scalar() or 0
    return item


@router.delete("/vendors/{vendor_id}")
def delete_vendor(vendor_id: int, db: Session = Depends(get_db), _admin: User = Depends(require_admin)):
    v = db.get(Vendor, vendor_id)
    if not v:
        raise HTTPException(status_code=404, detail="Vendor not found")
    if db.query(StockBatch).filter(StockBatch.vendor_id == vendor_id).count():
        raise HTTPException(status_code=400, detail="This vendor has batches. Mark it inactive instead of deleting.")
    from app.models.vendor_ledger import VendorLedgerEntry
    from app.models.grn import GRN
    if db.query(VendorLedgerEntry).filter(VendorLedgerEntry.vendor_id == vendor_id).count() or db.query(GRN).filter(GRN.vendor_id == vendor_id).count():
        raise HTTPException(status_code=400, detail="This vendor has ledger or GRN history. Mark it inactive instead of deleting.")
    db.delete(v)
    db.commit()
    return {"status": "deleted"}


# ----------------------------------------------------------------- batches

@router.get("/batches")
def list_batches(
    medicine_id: int | None = None,
    q: str | None = None,
    status: str | None = Query(default=None, description="ok | expiring | expired"),
    db: Session = Depends(get_db),
    _admin: User = Depends(require_admin),
):
    query = db.query(StockBatch).options(joinedload(StockBatch.medicine), joinedload(StockBatch.vendor))
    if medicine_id:
        query = query.filter(StockBatch.medicine_id == medicine_id)
    if q:
        like = f"%{q.strip()}%"
        query = query.join(Medicine).filter(Medicine.name.ilike(like) | StockBatch.batch_no.ilike(like))
    rows = [_batch_out(b) for b in query.order_by(StockBatch.exp_date.asc().nullslast(), StockBatch.id.desc()).all()]
    if status:
        rows = [r for r in rows if r["status"] == status]
    return rows


@router.post("/batches")
def create_batch(payload: BatchIn, db: Session = Depends(get_db), _admin: User = Depends(require_admin)):
    if not db.get(Medicine, payload.medicine_id):
        raise HTTPException(status_code=404, detail="Medicine not found")
    vendor = None
    if payload.vendor_id:
        vendor = db.get(Vendor, payload.vendor_id)
        if not vendor:
            raise HTTPException(status_code=404, detail="Vendor not found")
    batch_no = payload.batch_no.strip()
    if db.query(StockBatch).filter(
        StockBatch.medicine_id == payload.medicine_id, func.lower(StockBatch.batch_no) == batch_no.lower()
    ).first():
        raise HTTPException(status_code=400, detail="This batch number already exists for this medicine")
    if payload.mfg_date and payload.exp_date and payload.exp_date < payload.mfg_date:
        raise HTTPException(status_code=400, detail="Expiry date is before manufacturing date")
    b = StockBatch(
        medicine_id=payload.medicine_id,
        batch_no=batch_no,
        mfg_date=payload.mfg_date,
        exp_date=payload.exp_date,
        received_qty=payload.received_qty,
        current_qty=payload.received_qty if payload.current_qty is None else payload.current_qty,
        damaged_qty=payload.damaged_qty,
        vendor_id=vendor.id if vendor else None,
        supplier=vendor.name if vendor else None,
        purchase_rate=payload.purchase_rate,
        mrp=payload.mrp,
        location=_clean(payload.location),
    )
    db.add(b)
    db.commit()
    db.refresh(b)
    return _batch_out(b)


@router.patch("/batches/{batch_id}")
def update_batch(batch_id: int, payload: BatchUpdate, db: Session = Depends(get_db), _admin: User = Depends(require_admin)):
    b = db.get(StockBatch, batch_id)
    if not b:
        raise HTTPException(status_code=404, detail="Batch not found")
    changes = payload.model_dump(exclude_unset=True)
    if "batch_no" in changes and changes["batch_no"]:
        new_no = changes["batch_no"].strip()
        clash = db.query(StockBatch).filter(
            StockBatch.medicine_id == b.medicine_id, func.lower(StockBatch.batch_no) == new_no.lower(), StockBatch.id != b.id
        ).first()
        if clash:
            raise HTTPException(status_code=400, detail="This batch number already exists for this medicine")
        b.batch_no = new_no
    for k in ("mfg_date", "exp_date", "purchase_rate", "mrp"):
        if k in changes:
            setattr(b, k, changes[k])
    for k in ("received_qty", "current_qty", "damaged_qty"):
        if k in changes and changes[k] is not None:
            setattr(b, k, changes[k])
    if "location" in changes:
        b.location = _clean(changes["location"])
    if "vendor_id" in changes:
        if changes["vendor_id"]:
            vendor = db.get(Vendor, changes["vendor_id"])
            if not vendor:
                raise HTTPException(status_code=404, detail="Vendor not found")
            b.vendor_id, b.supplier = vendor.id, vendor.name
        else:
            b.vendor_id, b.supplier = None, None
    if b.mfg_date and b.exp_date and b.exp_date < b.mfg_date:
        db.rollback()
        raise HTTPException(status_code=400, detail="Expiry date is before manufacturing date")
    b.updated_at = datetime.utcnow()
    db.commit()
    db.refresh(b)
    return _batch_out(b)


@router.delete("/batches/{batch_id}")
def delete_batch(batch_id: int, db: Session = Depends(get_db), _admin: User = Depends(require_admin)):
    b = db.get(StockBatch, batch_id)
    if not b:
        raise HTTPException(status_code=404, detail="Batch not found")
    db.delete(b)
    db.commit()
    return {"status": "deleted"}


# ----------------------------------------------------------- current stock

@router.get("/current-stock")
def current_stock(
    q: str | None = None,
    db: Session = Depends(get_db),
    _admin: User = Depends(require_admin),
):
    """One row per active medicine, rolled up from its batches.
    available = on-hand qty of batches that have not expired.
    expired   = on-hand qty of batches past their expiry date."""
    meds = db.query(Medicine).filter(Medicine.is_active.is_(True))
    if q:
        meds = meds.filter(Medicine.name.ilike(f"%{q.strip()}%"))
    meds = meds.order_by(Medicine.name).all()
    batches = db.query(StockBatch).all()
    by_med: dict[int, list[StockBatch]] = {}
    for b in batches:
        by_med.setdefault(b.medicine_id, []).append(b)

    rows = []
    for m in meds:
        bl = by_med.get(m.id, [])
        available = expired = 0
        nearest = None
        locations: list[str] = []
        for b in bl:
            st = _batch_status(b.exp_date)
            if st == "expired":
                expired += b.current_qty
            else:
                available += b.current_qty
                if b.exp_date and b.current_qty > 0 and (nearest is None or b.exp_date < nearest):
                    nearest = b.exp_date
            if b.location and b.location not in locations:
                locations.append(b.location)
        rows.append({
            "medicine_id": m.id,
            "name": m.name,
            "strength": m.strength,
            "dosage_form": m.dosage_form,
            "unit": m.unit,
            "total_received": sum(b.received_qty for b in bl),
            "available": available,
            "expired": expired,
            "damaged": sum(b.damaged_qty for b in bl),
            "batch_count": len(bl),
            "nearest_expiry": nearest,
            "locations": locations,
            "batches": [
                {"batch_no": b.batch_no, "exp_date": b.exp_date, "current_qty": b.current_qty, "status": _batch_status(b.exp_date)}
                for b in sorted(bl, key=lambda x: (x.exp_date is None, x.exp_date))
            ],
        })
    return rows


# ------------------------------------------------------------- adjustments

AdjustmentType = Literal["increase", "decrease", "damaged", "expired", "missing"]


class AdjustmentIn(BaseModel):
    batch_id: int
    adjustment_type: AdjustmentType
    quantity: int = Field(gt=0)
    reason: str = Field(min_length=1, max_length=500)


def _adjustment_out(a: StockAdjustment) -> dict:
    return {
        "id": a.id,
        "created_at": a.created_at,
        "medicine_name": a.batch.medicine.name if a.batch and a.batch.medicine else None,
        "batch_no": a.batch.batch_no if a.batch else None,
        "adjustment_type": a.adjustment_type,
        "quantity": a.quantity,
        "qty_before": a.qty_before,
        "qty_after": a.qty_after,
        "reason": a.reason,
        "approved_by": a.approved_by.name if a.approved_by else None,
    }


@router.get("/adjustments")
def list_adjustments(
    adjustment_type: str | None = None,
    q: str | None = None,
    limit: int = Query(default=200, le=500),
    db: Session = Depends(get_db),
    _admin: User = Depends(require_admin),
):
    query = (
        db.query(StockAdjustment)
        .options(joinedload(StockAdjustment.batch).joinedload(StockBatch.medicine), joinedload(StockAdjustment.approved_by))
    )
    if adjustment_type:
        query = query.filter(StockAdjustment.adjustment_type == adjustment_type)
    if q:
        like = f"%{q.strip()}%"
        query = query.join(StockBatch, StockAdjustment.batch_id == StockBatch.id).join(Medicine, StockBatch.medicine_id == Medicine.id).filter(
            Medicine.name.ilike(like) | StockBatch.batch_no.ilike(like)
        )
    return [_adjustment_out(a) for a in query.order_by(StockAdjustment.created_at.desc()).limit(limit).all()]


@router.post("/adjustments")
def create_adjustment(payload: AdjustmentIn, db: Session = Depends(get_db), admin: User = Depends(require_admin)):
    """Applies one correction to a batch's on-hand quantity.
      increase            current += qty
      decrease / missing  current -= qty
      damaged             current -= qty and damaged += qty
      expired             current -= qty (written off the shelf)
    The person logged in is recorded as the approver."""
    # Row lock on the batch only. No joinedload here: Postgres refuses
    # FOR UPDATE on the nullable side of the outer join it would add.
    batch = db.query(StockBatch).filter(StockBatch.id == payload.batch_id).with_for_update().first()
    if not batch:
        raise HTTPException(status_code=404, detail="Batch not found")
    before = batch.current_qty
    if payload.adjustment_type == "increase":
        batch.current_qty = before + payload.quantity
    else:
        if payload.quantity > before:
            raise HTTPException(status_code=400, detail=f"Only {before} in stock for this batch")
        batch.current_qty = before - payload.quantity
        if payload.adjustment_type == "damaged":
            batch.damaged_qty += payload.quantity
    batch.updated_at = datetime.utcnow()
    adj = StockAdjustment(
        batch_id=batch.id,
        adjustment_type=payload.adjustment_type,
        quantity=payload.quantity,
        qty_before=before,
        qty_after=batch.current_qty,
        reason=payload.reason.strip(),
        approved_by_id=admin.id,
    )
    db.add(adj)
    db.commit()
    db.refresh(adj)
    return _adjustment_out(adj)


# ------------------------------------------------------------------- racks
class RackIn(BaseModel):
    name: str = Field(min_length=1, max_length=100)
    description: str | None = None
    is_active: bool = True


class RackUpdate(BaseModel):
    name: str | None = None
    description: str | None = None
    is_active: bool | None = None


class RackOut(BaseModel):
    id: int
    name: str
    description: str | None = None
    is_active: bool
    batch_count: int = 0
    unit_count: int = 0

    class Config:
        from_attributes = True


def _rack_exists(db: Session, name: str, exclude_id: int | None = None) -> bool:
    q = db.query(Rack).filter(func.lower(Rack.name) == name.lower())
    if exclude_id:
        q = q.filter(Rack.id != exclude_id)
    return db.query(q.exists()).scalar()


def _rack_usage(db: Session) -> dict[str, tuple[int, int]]:
    """Batches and units sitting in each location name (lower-cased)."""
    rows = (
        db.query(StockBatch.location, func.count(StockBatch.id), func.coalesce(func.sum(StockBatch.current_qty), 0))
        .group_by(StockBatch.location).all()
    )
    return {(loc or "").strip().lower(): (int(n), int(q)) for loc, n, q in rows if loc}


@router.get("/racks", response_model=list[RackOut])
def list_racks(q: str | None = None, db: Session = Depends(get_db), _admin: User = Depends(require_admin)):
    query = db.query(Rack)
    if q:
        like = f"%{q.strip()}%"
        query = query.filter(Rack.name.ilike(like) | Rack.description.ilike(like))
    usage = _rack_usage(db)
    out = []
    for r in query.order_by(Rack.name).all():
        item = RackOut.model_validate(r)
        item.batch_count, item.unit_count = usage.get(r.name.strip().lower(), (0, 0))
        out.append(item)
    return out


@router.post("/racks", response_model=RackOut)
def create_rack(payload: RackIn, db: Session = Depends(get_db), _admin: User = Depends(require_admin)):
    name = payload.name.strip()
    if _rack_exists(db, name):
        raise HTTPException(status_code=400, detail="A rack with this name already exists")
    r = Rack(name=name, description=_clean(payload.description), is_active=payload.is_active)
    db.add(r)
    db.commit()
    db.refresh(r)
    return RackOut.model_validate(r)


@router.patch("/racks/{rack_id}", response_model=RackOut)
def update_rack(rack_id: int, payload: RackUpdate, db: Session = Depends(get_db), _admin: User = Depends(require_admin)):
    r = db.get(Rack, rack_id)
    if not r:
        raise HTTPException(status_code=404, detail="Rack not found")
    changes = payload.model_dump(exclude_unset=True)
    old_name = r.name
    if changes.get("name"):
        new_name = changes["name"].strip()
        if _rack_exists(db, new_name, exclude_id=r.id):
            raise HTTPException(status_code=400, detail="A rack with this name already exists")
        r.name = new_name
    if "description" in changes:
        r.description = _clean(changes["description"])
    if "is_active" in changes:
        r.is_active = changes["is_active"]
    # Batches keep a copy of the name, so move them with the rack.
    if r.name != old_name:
        db.query(StockBatch).filter(func.lower(StockBatch.location) == old_name.strip().lower()).update(
            {"location": r.name}, synchronize_session=False
        )
    db.commit()
    db.refresh(r)
    out = RackOut.model_validate(r)
    out.batch_count, out.unit_count = _rack_usage(db).get(r.name.strip().lower(), (0, 0))
    return out


@router.delete("/racks/{rack_id}")
def delete_rack(rack_id: int, db: Session = Depends(get_db), _admin: User = Depends(require_admin)):
    r = db.get(Rack, rack_id)
    if not r:
        raise HTTPException(status_code=404, detail="Rack not found")
    batches, _units = _rack_usage(db).get(r.name.strip().lower(), (0, 0))
    if batches:
        raise HTTPException(status_code=400, detail=f"{batches} batch(es) are still in this rack. Move them first, or mark the rack inactive.")
    db.delete(r)
    db.commit()
    return {"status": "deleted"}
