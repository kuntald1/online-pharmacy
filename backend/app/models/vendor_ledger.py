from datetime import datetime, date

from sqlalchemy import String, DateTime, Date, ForeignKey, Numeric
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base

# amount is SIGNED from our side: + means we owe the vendor more,
# - means we owe less (payment, shortage / debit note, price decrease).
ENTRY_TYPES = ("invoice_bill", "extra_received", "shortage", "price_adjustment", "payment", "manual")


class VendorLedgerEntry(Base):
    __tablename__ = "vendor_ledger_entries"

    id: Mapped[int] = mapped_column(primary_key=True)
    vendor_id: Mapped[int] = mapped_column(ForeignKey("vendors.id"), index=True)
    entry_date: Mapped[date] = mapped_column(Date, default=date.today)
    entry_type: Mapped[str] = mapped_column(String(30))
    amount: Mapped[float] = mapped_column(Numeric(14, 2))
    description: Mapped[str | None] = mapped_column(String(500), nullable=True)
    status: Mapped[str] = mapped_column(String(10), default="posted")  # draft | posted
    invoice_id: Mapped[int | None] = mapped_column(ForeignKey("invoices.id"), nullable=True, index=True)
    payment_mode: Mapped[str | None] = mapped_column(String(40), nullable=True)
    reference: Mapped[str | None] = mapped_column(String(120), nullable=True)
    auto_generated: Mapped[bool] = mapped_column(default=False)
    created_by_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)
    posted_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)

    created_by: Mapped["User"] = relationship()
