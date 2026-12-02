"""Academic groups, planned lessons, and shared event overrides."""
from alembic import op
import sqlalchemy as sa

revision = "88f2705"
down_revision = "88f2704"
branch_labels = None
depends_on = None

def upgrade():
    op.create_table("learning_classrooms",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("teacher_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("title", sa.String(150), nullable=False),
        sa.Column("subject", sa.String(80), nullable=False),
        sa.Column("level", sa.String(80), nullable=False),
        sa.Column("description", sa.Text(), nullable=False))
    op.create_table("learning_enrollments",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("classroom_id", sa.Integer(), sa.ForeignKey("learning_classrooms.id", ondelete="CASCADE"), nullable=False),
        sa.Column("student_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.UniqueConstraint("classroom_id", "student_id"))
    op.create_table("learning_lessons",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("classroom_id", sa.Integer(), sa.ForeignKey("learning_classrooms.id", ondelete="CASCADE"), nullable=False),
        sa.Column("title", sa.String(150), nullable=False),
        sa.Column("starts_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("ends_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("objectives", sa.Text(), nullable=False),
        sa.Column("notes", sa.Text(), nullable=False),
        sa.Column("resource_url", sa.String(1500), nullable=False),
        sa.Column("meeting_url", sa.String(1500), nullable=False),
        sa.Column("published", sa.Boolean(), nullable=False, server_default=sa.false()))
    op.create_table("learning_calendar_events",
        sa.Column("id", sa.String(80), primary_key=True),
        sa.Column("title", sa.String(150), nullable=False),
        sa.Column("start_date", sa.Date(), nullable=False),
        sa.Column("end_date", sa.Date(), nullable=False),
        sa.Column("location", sa.String(150), nullable=False),
        sa.Column("source_url", sa.String(1500), nullable=False),
        sa.Column("status", sa.String(20), nullable=False))
    for table, column in (("learning_classrooms","teacher_id"),("learning_enrollments","classroom_id"),("learning_enrollments","student_id"),("learning_lessons","classroom_id"),("learning_lessons","starts_at")):
        op.create_index("ix_"+table+"_"+column,table,[column])
    if op.get_context().dialect.name == "postgresql":
        for table in ("learning_classrooms","learning_enrollments","learning_lessons","learning_calendar_events"):
            op.execute("ALTER TABLE "+table+" ENABLE ROW LEVEL SECURITY")

def downgrade():
    for table in ("learning_calendar_events","learning_lessons","learning_enrollments","learning_classrooms"):
        op.drop_table(table)
