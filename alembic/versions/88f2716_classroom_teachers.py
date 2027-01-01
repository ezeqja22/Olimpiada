"""Allow additional teachers without changing existing classroom owners."""
from alembic import op
import sqlalchemy as sa

revision = "88f2716"
down_revision = "88f2715"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "learning_classroom_teachers",
        sa.Column("classroom_id", sa.Integer(), sa.ForeignKey("learning_classrooms.id", ondelete="CASCADE"), primary_key=True),
        sa.Column("teacher_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="CASCADE"), primary_key=True),
    )
    op.create_index("ix_learning_classroom_teachers_teacher_id", "learning_classroom_teachers", ["teacher_id"])
    if op.get_context().dialect.name == "postgresql":
        op.execute("ALTER TABLE learning_classroom_teachers ENABLE ROW LEVEL SECURITY")


def downgrade():
    op.drop_index("ix_learning_classroom_teachers_teacher_id", table_name="learning_classroom_teachers")
    op.drop_table("learning_classroom_teachers")
