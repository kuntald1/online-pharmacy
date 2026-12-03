from datetime import datetime

from sqlalchemy import String, DateTime, ForeignKey, Integer
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base


class StockTransfer(Base):
    """A batch moved from one stock location (rack/room/shelf) to another.
    Immutable history — moving it back is a new transfer."""
    __tablename__ = "stock_transfers"

    id: Mapped[int] = mapped_column(primary_key=True)
    batch_id: Mapped[int] = mapped_column(ForeignKey("stock_batches.id"), index=True)
    from_location: Mapped[str | None] = mapped_column(String(100), nullable=True)
    to_location: Mapped[str] = mapped_column(String(100))
    qty: Mapped[int] = mapped_column(Integer)  # on-hand qty at the time, for the record
    reason: Mapped[str | None] = mapped_column(String(300), nullable=True)
    transferred_by_id: Mapped[int] = mapped_column(ForeignKey("users.id"))
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)

    batch: Mapped["StockBatch"] = relationship()
    transferred_by: Mapped["User"] = relationship()
