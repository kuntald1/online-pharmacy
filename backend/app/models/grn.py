from datetime import datetime, date

from sqlalchemy import String, DateTime, Date, ForeignKey, Integer, Boolean, Numeric
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base


class GRN(Base):
    """Goods Received Note — one "Merge to stock" action on an invoice.
    An invoice can have several GRNs (partial merges while scanning is
    still going on). Rows are never edited: a mistake is corrected with a
    Stock Adjustment, so the receiving history stays trustworthy."""
    __tablename__ = "grns"

    id: Mapped[int] = mapped_column(primary_key=True)
    grn_no: Mapped[str | None] = mapped_column(String(30), unique=True, nullable=True)
    received_date: Mapped[date] = mapped_column(Date, default=date.today)
    invoice_id: Mapped[int] = mapped_column(ForeignKey("invoices.id"))
    invoice_no: Mapped[str | None] = mapped_column(String(100), nullable=True)
    vendor_id: Mapped[int | None] = mapped_column(ForeignKey("vendors.id"), nullable=True)
    supplier_name: Mapped[str | None] = mapped_column(String(255), nullable=True)
    challan_no: Mapped[str | None] = mapped_column(String(100), nullable=True)
    remarks: Mapped[str | None] = mapped_column(String(500), nullable=True)
    created_by_id: Mapped[int] = mapped_column(ForeignKey("users.id"))
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)

    items: Mapped[list["GRNItem"]] = relationship(back_populates="grn", order_by="GRNItem.id")
    created_by: Mapped["User"] = relationship()


class GRNItem(Base):
    __tablename__ = "grn_items"

    id: Mapped[int] = mapped_column(primary_key=True)
    grn_id: Mapped[int] = mapped_column(ForeignKey("grns.id"))
    line_item_id: Mapped[int | None] = mapped_column(ForeignKey("invoice_line_items.id"), nullable=True)
    medicine_id: Mapped[int] = mapped_column(ForeignKey("medicines.id"))
    batch_id: Mapped[int] = mapped_column(ForeignKey("stock_batches.id"))
    product_name: Mapped[str] = mapped_column(String(255))
    batch_no: Mapped[str] = mapped_column(String(100))
    mfg_date: Mapped[date | None] = mapped_column(Date, nullable=True)
    exp_date: Mapped[date | None] = mapped_column(Date, nullable=True)
    received_qty: Mapped[int] = mapped_column(Integer)
    free_qty: Mapped[int] = mapped_column(Integer, default=0)
    unit: Mapped[str | None] = mapped_column(String(30), nullable=True)
    purchase_rate: Mapped[float | None] = mapped_column(Numeric(12, 2), nullable=True)
    mrp: Mapped[float | None] = mapped_column(Numeric(12, 2), nullable=True)
    added_manually: Mapped[bool] = mapped_column(Boolean, default=False)  # snapshot: row was not on the vendor's invoice

    grn: Mapped["GRN"] = relationship(back_populates="items")
