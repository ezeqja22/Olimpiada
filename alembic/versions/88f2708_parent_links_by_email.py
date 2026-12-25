"""Parent links that start from an email address, before the parent has an account."""
from alembic import op
import sqlalchemy as sa
revision = "88f2708"
down_revision = "88f2707"
branch_labels = None
depends_on = None


def upgrade():
    op.alter_column("parent_student_links", "parent_id", existing_type=sa.Integer(), nullable=True)
    op.add_column("parent_student_links", sa.Column("parent_email", sa.String(254), nullable=True))
    op.add_column("parent_student_links", sa.Column("email_sent_at", sa.DateTime(), nullable=True))
    op.create_unique_constraint("uq_parent_email_student", "parent_student_links", ["student_id", "parent_email"])
    op.create_check_constraint("ck_parent_link_parent", "parent_student_links",
                               "parent_id is not null or parent_email is not null")
    op.create_index("ix_parent_student_links_parent_email", "parent_student_links", ["parent_email"])


def downgrade():
    # The older schema has no place for a parent without an account.
    op.execute("delete from parent_student_links where parent_id is null")
    op.drop_index("ix_parent_student_links_parent_email", table_name="parent_student_links")
    op.drop_constraint("ck_parent_link_parent", "parent_student_links", type_="check")
    op.drop_constraint("uq_parent_email_student", "parent_student_links", type_="unique")
    op.drop_column("parent_student_links", "email_sent_at")
    op.drop_column("parent_student_links", "parent_email")
    op.alter_column("parent_student_links", "parent_id", existing_type=sa.Integer(), nullable=False)
