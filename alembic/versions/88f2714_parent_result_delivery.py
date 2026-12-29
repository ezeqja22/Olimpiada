"""Durable result emails for authorized parents."""
from alembic import op
import sqlalchemy as sa

revision = "88f2714"
down_revision = "88f2713"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "parent_result_deliveries",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("parent_link_id", sa.Integer(), sa.ForeignKey("parent_student_links.id", ondelete="CASCADE"), nullable=False),
        sa.Column("link_created_at", sa.DateTime(), nullable=False),
        sa.Column("attempt_id", sa.Integer(), sa.ForeignKey("course_attempts.id", ondelete="CASCADE"), nullable=False),
        sa.Column("graded_at", sa.DateTime(), nullable=False),
        sa.Column("score", sa.Integer(), nullable=False),
        sa.Column("feedback", sa.Text(), nullable=False),
        sa.Column("status", sa.String(20), nullable=False),
        sa.Column("attempts", sa.Integer(), nullable=False),
        sa.Column("next_attempt_at", sa.DateTime(), nullable=False),
        sa.Column("sent_at", sa.DateTime()),
        sa.UniqueConstraint("parent_link_id", "attempt_id", "graded_at", name="uq_parent_result_revision"),
    )
    op.create_index("ix_parent_result_deliveries_next_attempt_at", "parent_result_deliveries", ["next_attempt_at"])
    if op.get_bind().dialect.name == "postgresql":
        # This is server-only private learning data, never expose it through the Data API.
        op.execute("ALTER TABLE parent_result_deliveries ENABLE ROW LEVEL SECURITY")


def downgrade():
    op.drop_index("ix_parent_result_deliveries_next_attempt_at", table_name="parent_result_deliveries")
    op.drop_table("parent_result_deliveries")
