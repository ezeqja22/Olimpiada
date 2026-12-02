"""Consent, classroom-scoped course content and shared write quotas."""
from alembic import op
import sqlalchemy as sa
revision = "88f2706"
down_revision = "88f2705"
branch_labels = None
depends_on = None

def upgrade():
    op.add_column("learning_classrooms", sa.Column("archived", sa.Boolean(), nullable=False, server_default=sa.false()))
    # Old direct enrollments must be accepted explicitly; fresh and existing default pending.
    op.add_column("learning_enrollments", sa.Column("status", sa.String(20), nullable=False, server_default="pending"))
    op.create_check_constraint("ck_learning_enrollment_status", "learning_enrollments", "status in ('pending','accepted','declined')")
    op.add_column("course_items", sa.Column("classroom_id", sa.Integer(), sa.ForeignKey("learning_classrooms.id"), nullable=True))
    op.add_column("course_items", sa.Column("lesson_id", sa.Integer(), sa.ForeignKey("learning_lessons.id", ondelete="SET NULL"), nullable=True))
    op.create_index("ix_course_items_classroom_id", "course_items", ["classroom_id"])
    op.create_table("learning_rate_buckets",
        sa.Column("user_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="CASCADE"), primary_key=True),
        sa.Column("action", sa.String(30), primary_key=True),
        sa.Column("window", sa.Integer(), nullable=False),
        sa.Column("count", sa.Integer(), nullable=False))
    if op.get_context().dialect.name == "postgresql":
        op.execute("ALTER TABLE learning_rate_buckets ENABLE ROW LEVEL SECURITY")

def downgrade():
    op.drop_table("learning_rate_buckets")
    op.drop_index("ix_course_items_classroom_id", table_name="course_items")
    op.drop_column("course_items", "lesson_id")
    op.drop_column("course_items", "classroom_id")
    op.drop_constraint("ck_learning_enrollment_status", "learning_enrollments", type_="check")
    op.drop_column("learning_enrollments", "status")
    op.drop_column("learning_classrooms", "archived")
