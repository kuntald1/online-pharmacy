"""vendor master and stock_batches.vendor_id

Revision ID: c8d3e1f46a07
Revises: b5c1a7e94d20
Create Date: 2026-12-03 07:00:00

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = 'c8d3e1f46a07'
down_revision: Union[str, None] = 'b5c1a7e94d20'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table('vendors',
    sa.Column('id', sa.Integer(), nullable=False),
    sa.Column('name', sa.String(length=255), nullable=False),
    sa.Column('contact_person', sa.String(length=150), nullable=True),
    sa.Column('phone', sa.String(length=30), nullable=True),
    sa.Column('email', sa.String(length=150), nullable=True),
    sa.Column('gstin', sa.String(length=20), nullable=True),
    sa.Column('address', sa.String(length=500), nullable=True),
    sa.Column('is_active', sa.Boolean(), nullable=False, server_default=sa.true()),
    sa.Column('created_at', sa.DateTime(), nullable=False, server_default=sa.func.now()),
    sa.PrimaryKeyConstraint('id')
    )
    op.create_index(op.f('ix_vendors_name'), 'vendors', ['name'], unique=False)
    op.add_column('stock_batches', sa.Column('vendor_id', sa.Integer(), nullable=True))
    op.create_foreign_key('fk_stock_batches_vendor', 'stock_batches', 'vendors', ['vendor_id'], ['id'])

    # Batches entered before the vendor master existed carry a free-text
    # supplier name: turn each distinct name into a vendor and link it.
    op.execute("""
        INSERT INTO vendors (name, is_active, created_at)
        SELECT DISTINCT ON (lower(trim(supplier))) trim(supplier), true, now()
        FROM stock_batches
        WHERE supplier IS NOT NULL AND trim(supplier) <> ''
    """)
    op.execute("""
        UPDATE stock_batches b SET vendor_id = v.id
        FROM vendors v
        WHERE b.supplier IS NOT NULL AND lower(trim(b.supplier)) = lower(v.name)
    """)


def downgrade() -> None:
    op.drop_constraint('fk_stock_batches_vendor', 'stock_batches', type_='foreignkey')
    op.drop_column('stock_batches', 'vendor_id')
    op.drop_index(op.f('ix_vendors_name'), table_name='vendors')
    op.drop_table('vendors')
