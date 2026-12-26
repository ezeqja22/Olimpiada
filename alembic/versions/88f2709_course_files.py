"""Uploaded files for class materials, topics, and books kept outside the database."""
from alembic import op
import sqlalchemy as sa
revision = "88f2709"
down_revision = "88f2708"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column("course_items", sa.Column("topic", sa.String(120), nullable=False, server_default=""))
    op.add_column("course_items", sa.Column("archived", sa.Boolean(), nullable=False, server_default=sa.false()))
    op.create_table(
        "course_files",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("item_id", sa.Integer(), sa.ForeignKey("course_items.id", ondelete="SET NULL"), nullable=True),
        sa.Column("uploaded_by", sa.Integer(), sa.ForeignKey("users.id"), nullable=False),
        sa.Column("filename", sa.String(180), nullable=False),
        sa.Column("content_type", sa.String(100), nullable=False),
        sa.Column("size", sa.Integer(), nullable=False),
        sa.Column("object_key", sa.String(250), nullable=False, unique=True),
        sa.Column("created_at", sa.DateTime(), nullable=False),
    )
    op.create_index("ix_course_files_item_id", "course_files", ["item_id"])
    op.execute("alter table course_files enable row level security")
    op.add_column("library_files", sa.Column("object_key", sa.String(250), nullable=True))
    op.alter_column("library_files", "content", existing_type=sa.LargeBinary(), nullable=True)
    op.create_check_constraint("ck_library_file_source", "library_files",
                               "content is not null or object_key is not null")


def downgrade():
    # Books that live only in the file storage cannot be described by the older schema.
    op.execute("delete from library_files where content is null")
    op.drop_constraint("ck_library_file_source", "library_files", type_="check")
    op.alter_column("library_files", "content", existing_type=sa.LargeBinary(), nullable=False)
    op.drop_column("library_files", "object_key")
    op.drop_table("course_files")
    op.drop_column("course_items", "archived")
    op.drop_column("course_items", "topic")
