"""Book-only difficulty and aggregate learner book opens.

Revision ID: 88f2713
Revises: 88f2712
"""
from alembic import op
import sqlalchemy as sa

revision = "88f2713"
down_revision = "88f2712"
branch_labels = None
depends_on = None

def upgrade():
    # Additive, safe when the production column was prepared before deployment.
    if "student_click_count" not in {column["name"] for column in sa.inspect(op.get_bind()).get_columns("library_documents")}:
        op.add_column("library_documents", sa.Column("student_click_count", sa.Integer(), nullable=False, server_default=sa.text("0")))
    op.execute("""UPDATE library_documents SET level = CASE
        WHEN kind <> 'book' THEN ''
        WHEN lower(trim(level)) IN ('beginner','begineer','fillestar') THEN 'Beginner'
        WHEN lower(trim(level)) IN ('intermediate','intemediate','i ndërmjetëm') THEN 'Intermediate'
        WHEN lower(trim(level)) IN ('advance','advanced','i avancuar','shumë i vështirë') THEN 'Advance'
        ELSE level END""")

def downgrade():
    op.drop_column("library_documents", "student_click_count")
