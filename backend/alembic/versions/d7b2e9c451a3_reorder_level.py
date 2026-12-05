"""reorder level on medicines, reorder links and requests

Revision ID: d7b2e9c451a3
Revises: c4f8a1d37e62
Create Date: 2026-12-05 12:00:00

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = 'd7b2e9c451a3'
down_revision: Union[str, None] = 'c4f8a1d37e62'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column('medicines', sa.Column('reorder_level', sa.Integer(), nullable=False, server_default='0'))
    op.add_column('medicines', sa.Column('reorder_qty', sa.Integer(), nullable=False, server_default='0'))

    op.create_table('reorder_links',
    sa.Column('id', sa.Integer(), nullable=False),
    sa.Column('token', sa.String(length=64), nullable=False),
    sa.Column('created_at', sa.DateTime(), nullable=False, server_default=sa.func.now()),
    sa.Column('expires_at', sa.DateTime(), nullable=False),
    sa.Column('revoked', sa.Boolean(), nullable=False, server_default=sa.false()),
    sa.Column('opened_count', sa.Integer(), nullable=False, server_default='0'),
    sa.Column('last_used_at', sa.DateTime(), nullable=True),
    sa.PrimaryKeyConstraint('id'),
    sa.UniqueConstraint('token')
    )
    op.create_index('ix_reorder_links_token', 'reorder_links', ['token'])

    op.create_table('reorder_requests',
    sa.Column('id', sa.Integer(), nullable=False),
    sa.Column('vendor_id', sa.Integer(), nullable=True),
    sa.Column('vendor_name', sa.String(length=255), nullable=True),
    sa.Column('vendor_email', sa.String(length=150), nullable=True),
    sa.Column('items_text', sa.Text(), nullable=False),
    sa.Column('note', sa.String(length=500), nullable=True),
    sa.Column('requested_by', sa.String(length=150), nullable=True),
    sa.Column('link_id', sa.Integer(), nullable=True),
    sa.Column('sent_at', sa.DateTime(), nullable=False, server_default=sa.func.now()),
    sa.ForeignKeyConstraint(['vendor_id'], ['vendors.id'], ),
    sa.ForeignKeyConstraint(['link_id'], ['reorder_links.id'], ),
    sa.PrimaryKeyConstraint('id')
    )


def downgrade() -> None:
    op.drop_table('reorder_requests')
    op.drop_index('ix_reorder_links_token', table_name='reorder_links')
    op.drop_table('reorder_links')
    op.drop_column('medicines', 'reorder_qty')
    op.drop_column('medicines', 'reorder_level')
