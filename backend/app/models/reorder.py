from datetime import datetime

from sqlalchemy import String, DateTime, ForeignKey, Integer, Text, Boolean
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base


class ReorderLink(Base):
    """A one-off web address that opens the purchase-request form without a
    login. Sent inside the reorder alert email, so whoever receives the
    alert can act on it from their phone."""
    __tablename__ = "reorder_links"

    id: Mapped[int] = mapped_column(primary_key=True)
    token: Mapped[str] = mapped_column(String(64), unique=True, index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)
    expires_at: Mapped[datetime] = mapped_column(DateTime)
    revoked: Mapped[bool] = mapped_column(Boolean, default=False)
    opened_count: Mapped[int] = mapped_column(Integer, default=0)
    last_used_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)


class ReorderRequest(Base):
    """What was actually asked of a vendor, kept as a record."""
    __tablename__ = "reorder_requests"

    id: Mapped[int] = mapped_column(primary_key=True)
    vendor_id: Mapped[int | None] = mapped_column(ForeignKey("vendors.id"), nullable=True)
    vendor_name: Mapped[str | None] = mapped_column(String(255), nullable=True)
    vendor_email: Mapped[str | None] = mapped_column(String(150), nullable=True)
    items_text: Mapped[str] = mapped_column(Text)        # one line per medicine
    note: Mapped[str | None] = mapped_column(String(500), nullable=True)
    requested_by: Mapped[str | None] = mapped_column(String(150), nullable=True)
    link_id: Mapped[int | None] = mapped_column(ForeignKey("reorder_links.id"), nullable=True)
    sent_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)
