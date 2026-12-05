from datetime import datetime, date

from sqlalchemy import String, DateTime, Date, ForeignKey, Integer, Boolean, Numeric, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base


class Medicine(Base):
    """Medicine Master — the stock system's own list of medicines.
    Deliberately separate from the storefront `products` table so editing
    stock data can never touch what customers see in the shop."""
    __tablename__ = "medicines"

    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(255), index=True)
    generic_name: Mapped[str | None] = mapped_column(String(255), nullable=True)
    brand_name: Mapped[str | None] = mapped_column(String(255), nullable=True)
    category: Mapped[str | None] = mapped_column(String(100), nullable=True)
    dosage_form: Mapped[str | None] = mapped_column(String(50), nullable=True)  # Tablet, Capsule, Syrup, Injection ...
    strength: Mapped[str | None] = mapped_column(String(50), nullable=True)
    manufacturer: Mapped[str | None] = mapped_column(String(255), nullable=True)
    unit: Mapped[str | None] = mapped_column(String(30), nullable=True)  # Strip, Box, Bottle, Piece
    hsn_code: Mapped[str | None] = mapped_column(String(20), nullable=True)
    # Reorder level: buy more once sellable stock falls to this number.
    # 0 means this medicine is not watched.
    reorder_level: Mapped[int] = mapped_column(Integer, default=0)
    reorder_qty: Mapped[int] = mapped_column(Integer, default=0)  # suggested order quantity
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)

    batches: Mapped[list["StockBatch"]] = relationship(back_populates="medicine")


class Vendor(Base):
    """Vendor Master — suppliers / wholesalers medicines are bought from."""
    __tablename__ = "vendors"

    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(255), index=True)
    contact_person: Mapped[str | None] = mapped_column(String(150), nullable=True)
    phone: Mapped[str | None] = mapped_column(String(30), nullable=True)
    email: Mapped[str | None] = mapped_column(String(150), nullable=True)
    gstin: Mapped[str | None] = mapped_column(String(20), nullable=True)
    address: Mapped[str | None] = mapped_column(String(500), nullable=True)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)

    batches: Mapped[list["StockBatch"]] = relationship(back_populates="vendor")


class StockBatch(Base):
    """One batch of one medicine currently held in stock.

    current_qty is good, sellable stock on hand. damaged_qty is counted
    separately and is NOT part of current_qty. Whether a batch counts as
    "expired" is derived from exp_date at read time, never stored."""
    __tablename__ = "stock_batches"
    __table_args__ = (UniqueConstraint("medicine_id", "batch_no", name="uq_stock_batch_medicine_batch"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    medicine_id: Mapped[int] = mapped_column(ForeignKey("medicines.id"))
    batch_no: Mapped[str] = mapped_column(String(100))
    mfg_date: Mapped[date | None] = mapped_column(Date, nullable=True)
    exp_date: Mapped[date | None] = mapped_column(Date, nullable=True)
    received_qty: Mapped[int] = mapped_column(Integer, default=0)
    current_qty: Mapped[int] = mapped_column(Integer, default=0)
    damaged_qty: Mapped[int] = mapped_column(Integer, default=0)
    supplier: Mapped[str | None] = mapped_column(String(255), nullable=True)  # name copy of the vendor, kept for reports
    vendor_id: Mapped[int | None] = mapped_column(ForeignKey("vendors.id"), nullable=True)
    purchase_rate: Mapped[float | None] = mapped_column(Numeric(12, 2), nullable=True)
    mrp: Mapped[float | None] = mapped_column(Numeric(12, 2), nullable=True)
    location: Mapped[str | None] = mapped_column(String(100), nullable=True)  # stock location / rack number
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

    medicine: Mapped["Medicine"] = relationship(back_populates="batches")
    vendor: Mapped["Vendor | None"] = relationship(back_populates="batches")


class StockAdjustment(Base):
    """Manual correction of one batch's on-hand quantity. Rows are never
    edited or deleted — a mistake is fixed with an opposite adjustment, so
    the history stays a trustworthy audit trail."""
    __tablename__ = "stock_adjustments"

    id: Mapped[int] = mapped_column(primary_key=True)
    batch_id: Mapped[int] = mapped_column(ForeignKey("stock_batches.id"))
    adjustment_type: Mapped[str] = mapped_column(String(20))  # increase | decrease | damaged | expired | missing
    quantity: Mapped[int] = mapped_column(Integer)
    qty_before: Mapped[int] = mapped_column(Integer)
    qty_after: Mapped[int] = mapped_column(Integer)
    reason: Mapped[str] = mapped_column(String(500))
    approved_by_id: Mapped[int] = mapped_column(ForeignKey("users.id"))
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)

    batch: Mapped["StockBatch"] = relationship()
    approved_by: Mapped["User"] = relationship()


class Rack(Base):
    """Rack Master — the places stock can sit (rack, shelf, cold room).
    StockBatch.location holds the rack's name, so older free-typed
    locations keep working."""
    __tablename__ = "racks"

    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(100), unique=True, index=True)
    description: Mapped[str | None] = mapped_column(String(300), nullable=True)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)
