"""Track unique, verified readers for the problem difficulty algorithm."""
from alembic import op
import sqlalchemy as sa

revision = "88f2716"
down_revision = "88f2715"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "problem_difficulty_views",
        sa.Column("problem_id", sa.Integer(), sa.ForeignKey("problems.id", ondelete="CASCADE"), nullable=False),
        sa.Column("user_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.PrimaryKeyConstraint("problem_id", "user_id"),
    )
    op.create_index("ix_problem_difficulty_views_user_id", "problem_difficulty_views", ["user_id"])
    # Server-only identity evidence; no Data API policies or public access.
    # The migration owner (the server DB role) can still read/write this table.
    if op.get_bind().dialect.name == "postgresql":
        op.execute("ALTER TABLE problem_difficulty_views ENABLE ROW LEVEL SECURITY")


def downgrade():
    op.drop_index("ix_problem_difficulty_views_user_id", table_name="problem_difficulty_views")
    op.drop_table("problem_difficulty_views")
