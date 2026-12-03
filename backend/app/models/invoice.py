from datetime import datetime

from sqlalchemy import String, DateTime, ForeignKey, Integer, Boolean, Numeric, Enum as SAEnum
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base
from app.models.enums import PackType


class Invoice(Base):
    """A wholesaler invoice, uploaded and parsed via Claude vision
    (see services/invoice_extraction.py). This is the "expected" side of
    stock receiving — line items here get reconciled against what
    employees actually scan strip-by-strip."""
    __tablename__ = "invoices"

    id: Mapped[int] = mapped_column(primary_key=True)
    uploaded_by_id: Mapped[int] = mapped_column(ForeignKey("users.id"))

    wholesaler_name: Mapped[str | None] = mapped_column(String(255), nullable=True)
    invoice_no: Mapped[str | None] = mapped_column(String(100), nullable=True)
    invoice_date: Mapped[str | None] = mapped_column(String(20), nullable=True)  # as printed, not normalized — source formats vary
    # Buyer + money totals as printed on the invoice (all optional — only
    # filled when the extraction could read them, and editable afterwards).
    buyer_name: Mapped[str | None] = mapped_column(String(255), nullable=True)
    buyer_gstin: Mapped[str | None] = mapped_column(String(30), nullable=True)
    buyer_address: Mapped[str | None] = mapped_column(String(500), nullable=True)
    buyer_phone: Mapped[str | None] = mapped_column(String(30), nullable=True)
    place_of_supply: Mapped[str | None] = mapped_column(String(100), nullable=True)
    taxable_total: Mapped[float | None] = mapped_column(Numeric(12, 2), nullable=True)
    gst_percent: Mapped[float | None] = mapped_column(Numeric(5, 2), nullable=True)
    gst_amount: Mapped[float | None] = mapped_column(Numeric(12, 2), nullable=True)
    total_amount: Mapped[float | None] = mapped_column(Numeric(12, 2), nullable=True)
    image_path: Mapped[str | None] = mapped_column(String(500), nullable=True)  # local staging path, nulled after processing — same pattern as strip scans

    # Vendor Master link. wholesaler_name stays as the name printed on the
    # invoice; vendor_id is the matched/chosen vendor in the master.
    vendor_id: Mapped[int | None] = mapped_column(ForeignKey("vendors.id"), nullable=True)

    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)

    uploaded_by: Mapped["User"] = relationship()
    vendor: Mapped["Vendor | None"] = relationship()

    @property
    def vendor_name(self) -> str | None:
        return self.vendor.name if self.vendor else None

    @property
    def merge_status(self) -> str:
        """not_merged / partly / merged — 'merged' once every row has been
        received into stock up to its invoice quantity."""
        items = self.line_items
        if not any((li.merged_qty or 0) > 0 for li in items):
            return "not_merged"
        return "merged" if all((li.merged_qty or 0) >= li.qty for li in items) else "partly"
    line_items: Mapped[list["InvoiceLineItem"]] = relationship(back_populates="invoice", order_by="InvoiceLineItem.id")


class InvoiceLineItem(Base):
    """One product/batch row from an invoice. pack_type decides whether
    this item goes through strip-level scan verification at all — only
    'strip' type items get a ScanSession; 'bottle'/'unit' items are just
    counted as whole pieces without per-unit OCR."""
    __tablename__ = "invoice_line_items"

    id: Mapped[int] = mapped_column(primary_key=True)
    invoice_id: Mapped[int] = mapped_column(ForeignKey("invoices.id"))

    product_name: Mapped[str] = mapped_column(String(255))
    batch_no: Mapped[str | None] = mapped_column(String(100), nullable=True)
    exp_date: Mapped[str | None] = mapped_column(String(20), nullable=True)  # as printed, e.g. "4/29" or "04/2029"

    mfg_date: Mapped[str | None] = mapped_column(String(20), nullable=True)
    hsn_code: Mapped[str | None] = mapped_column(String(20), nullable=True)
    mrp: Mapped[float | None] = mapped_column(Numeric(12, 2), nullable=True)
    rate: Mapped[float | None] = mapped_column(Numeric(12, 2), nullable=True)
    disc_percent: Mapped[float | None] = mapped_column(Numeric(5, 2), nullable=True)
    taxable_value: Mapped[float | None] = mapped_column(Numeric(12, 2), nullable=True)

    pack: Mapped[str] = mapped_column(String(50))  # raw string as printed, e.g. "10S", "100ML", "120"
    pack_type: Mapped[PackType] = mapped_column(SAEnum(PackType))
    tablets_per_strip: Mapped[int | None] = mapped_column(Integer, nullable=True)  # only set when pack_type == strip

    qty: Mapped[int] = mapped_column(Integer)  # quantity ordered, in units of `pack`
    is_verified: Mapped[bool] = mapped_column(Boolean, default=False)  # true once its ScanSession completes with no mismatch

    # Rows added by hand because the vendor left them off the printed
    # invoice. Always flagged, with who/when/why, so they stay visible.
    added_manually: Mapped[bool] = mapped_column(Boolean, default=False)
    added_by_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"), nullable=True)
    added_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    added_reason: Mapped[str | None] = mapped_column(String(500), nullable=True)

    # How much of the scanned quantity has already been merged into stock
    # (via GRNs), and which Medicine Master entry it was mapped to.
    merged_qty: Mapped[int] = mapped_column(Integer, default=0)
    medicine_id: Mapped[int | None] = mapped_column(ForeignKey("medicines.id"), nullable=True)

    invoice: Mapped["Invoice"] = relationship(back_populates="line_items")
    added_by: Mapped["User | None"] = relationship(foreign_keys=[added_by_id])

    @property
    def added_by_name(self) -> str | None:
        return self.added_by.name if self.added_by else None
