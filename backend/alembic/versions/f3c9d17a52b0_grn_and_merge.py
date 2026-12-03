"""GRN tables and merge tracking on invoice rows

Revision ID: f3c9d17a52b0
Revises: e1b6c0f27d84
Create Date: 2026-12-03 10:00:00

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = 'f3c9d17a52b0'
down_revision: Union[str, None] = 'e1b6c0f27d84'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column('invoice_line_items', sa.Column('merged_qty', sa.Integer(), nullable=False, server_default='0'))
    op.add_column('invoice_line_items', sa.Column('medicine_id', sa.Integer(), nullable=True))
    op.create_foreign_key('fk_invoice_line_items_medicine', 'invoice_line_items', 'medicines', ['medicine_id'], ['id'])

    op.create_table('grns',
    sa.Column('id', sa.Integer(), nullable=False),
    sa.Column('grn_no', sa.String(length=30), nullable=True),
    sa.Column('received_date', sa.Date(), nullable=False),
    sa.Column('invoice_id', sa.Integer(), nullable=False),
    sa.Column('invoice_no', sa.String(length=100), nullable=True),
    sa.Column('vendor_id', sa.Integer(), nullable=True),
    sa.Column('supplier_name', sa.String(length=255), nullable=True),
    sa.Column('challan_no', sa.String(length=100), nullable=True),
    sa.Column('remarks', sa.String(length=500), nullable=True),
    sa.Column('created_by_id', sa.Integer(), nullable=False),
    sa.Column('created_at', sa.DateTime(), nullable=False, server_default=sa.func.now()),
    sa.ForeignKeyConstraint(['invoice_id'], ['invoices.id'], ),
    sa.ForeignKeyConstraint(['vendor_id'], ['vendors.id'], ),
    sa.ForeignKeyConstraint(['created_by_id'], ['users.id'], ),
    sa.PrimaryKeyConstraint('id'),
    sa.UniqueConstraint('grn_no')
    )
    op.create_table('grn_items',
    sa.Column('id', sa.Integer(), nullable=False),
    sa.Column('grn_id', sa.Integer(), nullable=False),
    sa.Column('line_item_id', sa.Integer(), nullable=True),
    sa.Column('medicine_id', sa.Integer(), nullable=False),
    sa.Column('batch_id', sa.Integer(), nullable=False),
    sa.Column('product_name', sa.String(length=255), nullable=False),
    sa.Column('batch_no', sa.String(length=100), nullable=False),
    sa.Column('mfg_date', sa.Date(), nullable=True),
    sa.Column('exp_date', sa.Date(), nullable=True),
    sa.Column('received_qty', sa.Integer(), nullable=False),
    sa.Column('free_qty', sa.Integer(), nullable=False, server_default='0'),
    sa.Column('unit', sa.String(length=30), nullable=True),
    sa.Column('purchase_rate', sa.Numeric(precision=12, scale=2), nullable=True),
    sa.Column('mrp', sa.Numeric(precision=12, scale=2), nullable=True),
    sa.Column('added_manually', sa.Boolean(), nullable=False, server_default=sa.false()),
    sa.ForeignKeyConstraint(['grn_id'], ['grns.id'], ),
    sa.ForeignKeyConstraint(['line_item_id'], ['invoice_line_items.id'], ),
    sa.ForeignKeyConstraint(['medicine_id'], ['medicines.id'], ),
    sa.ForeignKeyConstraint(['batch_id'], ['stock_batches.id'], ),
    sa.PrimaryKeyConstraint('id')
    )


def downgrade() -> None:
    op.drop_table('grn_items')
    op.drop_table('grns')
    op.drop_constraint('fk_invoice_line_items_medicine', 'invoice_line_items', type_='foreignkey')
    op.drop_column('invoice_line_items', 'medicine_id')
    op.drop_column('invoice_line_items', 'merged_qty')
