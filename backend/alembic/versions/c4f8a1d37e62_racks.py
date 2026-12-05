"""rack master

Revision ID: c4f8a1d37e62
Revises: b9d3f6a24c18
Create Date: 2026-12-05 10:00:00

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = 'c4f8a1d37e62'
down_revision: Union[str, None] = 'b9d3f6a24c18'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table('racks',
    sa.Column('id', sa.Integer(), nullable=False),
    sa.Column('name', sa.String(length=100), nullable=False),
    sa.Column('description', sa.String(length=300), nullable=True),
    sa.Column('is_active', sa.Boolean(), nullable=False, server_default=sa.true()),
    sa.Column('created_at', sa.DateTime(), nullable=False, server_default=sa.func.now()),
    sa.PrimaryKeyConstraint('id'),
    sa.UniqueConstraint('name')
    )
    op.create_index('ix_racks_name', 'racks', ['name'])
    # Locations already typed by hand become racks, so nothing is lost.
    op.execute("""
        INSERT INTO racks (name, description, is_active, created_at)
        SELECT DISTINCT TRIM(location), 'Added from existing batches', true, NOW()
        FROM stock_batches
        WHERE location IS NOT NULL AND TRIM(location) <> ''
        ON CONFLICT (name) DO NOTHING
    """)


def downgrade() -> None:
    op.drop_index('ix_racks_name', table_name='racks')
    op.drop_table('racks')
