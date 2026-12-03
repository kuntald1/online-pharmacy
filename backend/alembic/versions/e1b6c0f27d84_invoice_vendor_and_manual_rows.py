"""invoice vendor link and manually added rows

Revision ID: e1b6c0f27d84
Revises: d4a7b2c91e35
Create Date: 2026-12-03 09:00:00

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = 'e1b6c0f27d84'
down_revision: Union[str, None] = 'd4a7b2c91e35'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column('invoices', sa.Column('vendor_id', sa.Integer(), nullable=True))
    op.create_foreign_key('fk_invoices_vendor', 'invoices', 'vendors', ['vendor_id'], ['id'])
    op.add_column('invoice_line_items', sa.Column('added_manually', sa.Boolean(), nullable=False, server_default=sa.false()))
    op.add_column('invoice_line_items', sa.Column('added_by_id', sa.Integer(), nullable=True))
    op.add_column('invoice_line_items', sa.Column('added_at', sa.DateTime(), nullable=True))
    op.add_column('invoice_line_items', sa.Column('added_reason', sa.String(length=500), nullable=True))
    op.create_foreign_key('fk_invoice_line_items_added_by', 'invoice_line_items', 'users', ['added_by_id'], ['id'])


def downgrade() -> None:
    op.drop_constraint('fk_invoice_line_items_added_by', 'invoice_line_items', type_='foreignkey')
    op.drop_column('invoice_line_items', 'added_reason')
    op.drop_column('invoice_line_items', 'added_at')
    op.drop_column('invoice_line_items', 'added_by_id')
    op.drop_column('invoice_line_items', 'added_manually')
    op.drop_constraint('fk_invoices_vendor', 'invoices', type_='foreignkey')
    op.drop_column('invoices', 'vendor_id')
