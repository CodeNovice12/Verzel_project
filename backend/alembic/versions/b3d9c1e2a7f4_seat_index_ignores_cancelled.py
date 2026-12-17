"""seat unique index ignores cancelled reservations

The original partial index (seat_id IS NOT NULL) also counted CANCELLED
reservations, so a seat released after a refused payment could never be
reserved again: the INSERT hit the index and the API answered 500.

Revision ID: b3d9c1e2a7f4
Revises: f6a5a215f89c
Create Date: 2026-12-17 14:00:00
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "b3d9c1e2a7f4"
down_revision: Union[str, Sequence[str], None] = "f6a5a215f89c"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.drop_index("uq_reservation_seat", table_name="reservations")
    op.create_index(
        "uq_reservation_seat_active",
        "reservations",
        ["seat_id"],
        unique=True,
        postgresql_where=sa.text("seat_id IS NOT NULL AND status <> 'CANCELLED'"),
    )


def downgrade() -> None:
    op.drop_index("uq_reservation_seat_active", table_name="reservations")
    op.create_index(
        "uq_reservation_seat",
        "reservations",
        ["seat_id"],
        unique=True,
        postgresql_where=sa.text("seat_id IS NOT NULL"),
    )
