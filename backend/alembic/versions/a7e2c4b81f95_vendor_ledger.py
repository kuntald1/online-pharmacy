"""vendor ledger entries

Revision ID: a7e2c4b81f95
Revises: f3c9d17a52b0
Create Date: 2026-12-03 12:00:00

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = 'a7e2c4b81f95'
down_revision: Union[str, None] = 'f3c9d17a52b0'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table('vendor_ledger_entries',
    sa.Column('id', sa.Integer(), nullable=False),
    sa.Column('vendor_id', sa.Integer(), nullable=False),
    sa.Column('entry_date', sa.Date(), nullable=False),
    sa.Column('entry_type', sa.String(length=30), nullable=False),
    sa.Column('amount', sa.Numeric(precision=14, scale=2), nullable=False),
    sa.Column('description', sa.String(length=500), nullable=True),
    sa.Column('status', sa.String(length=10), nullable=False, server_default='posted'),
    sa.Column('invoice_id', sa.Integer(), nullable=True),
    sa.Column('payment_mode', sa.String(length=40), nullable=True),
    sa.Column('reference', sa.String(length=120), nullable=True),
    sa.Column('auto_generated', sa.Boolean(), nullable=False, server_default=sa.false()),
    sa.Column('created_by_id', sa.Integer(), nullable=True),
    sa.Column('created_at', sa.DateTime(), nullable=False, server_default=sa.func.now()),
    sa.Column('posted_at', sa.DateTime(), nullable=True),
    sa.ForeignKeyConstraint(['vendor_id'], ['vendors.id'], ),
    sa.ForeignKeyConstraint(['invoice_id'], ['invoices.id'], ),
    sa.ForeignKeyConstraint(['created_by_id'], ['users.id'], ),
    sa.PrimaryKeyConstraint('id')
    )
    op.create_index('ix_vendor_ledger_entries_vendor_id', 'vendor_ledger_entries', ['vendor_id'])
    op.create_index('ix_vendor_ledger_entries_invoice_id', 'vendor_ledger_entries', ['invoice_id'])


def downgrade() -> None:
    op.drop_index('ix_vendor_ledger_entries_invoice_id', table_name='vendor_ledger_entries')
    op.drop_index('ix_vendor_ledger_entries_vendor_id', table_name='vendor_ledger_entries')
    op.drop_table('vendor_ledger_entries')
