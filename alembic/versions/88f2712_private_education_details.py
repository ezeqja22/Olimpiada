"""Optional private education details for new and existing accounts.

Revision ID: 88f2712
Revises: 88f2711
"""
from alembic import op
import sqlalchemy as sa

revision = "88f2712"
down_revision = "88f2711"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column("users", sa.Column("account_kind", sa.String(20), nullable=True))
    op.add_column("users", sa.Column("student_school", sa.String(160), nullable=True))
    op.add_column("users", sa.Column("student_grade", sa.Integer(), nullable=True))
    op.add_column("users", sa.Column("student_city", sa.String(100), nullable=True))


def downgrade():
    for column in ("student_city", "student_grade", "student_school", "account_kind"):
        op.drop_column("users", column)
