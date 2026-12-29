"""Separate library subjects and seed official, linked study resources.

Existing protected PDFs are unchanged. Linked records point to the publisher;
they do not copy external material into storage.
"""
from datetime import datetime, timezone
from hashlib import sha256
import json
from pathlib import Path

from alembic import op
import sqlalchemy as sa

revision = "88f2715"
down_revision = "88f2714"
branch_labels = None
depends_on = None


def upgrade():
    with op.batch_alter_table("library_documents") as batch:
        batch.add_column(sa.Column("language", sa.String(5), nullable=False, server_default=""))
        batch.add_column(sa.Column("source_url", sa.String(1000), nullable=True))
        batch.alter_column("uploaded_by", existing_type=sa.Integer(), nullable=True)
        batch.create_check_constraint("ck_library_document_owner_or_source",
                                      "uploaded_by IS NOT NULL OR source_url IS NOT NULL")

    documents = sa.table(
        "library_documents", sa.column("title", sa.String), sa.column("category", sa.String),
        sa.column("subject", sa.String), sa.column("discipline", sa.String),
        sa.column("kind", sa.String), sa.column("level", sa.String), sa.column("author", sa.String),
        sa.column("description", sa.Text), sa.column("language", sa.String),
        sa.column("source_url", sa.String), sa.column("page_count", sa.Integer),
        sa.column("visible", sa.Boolean), sa.column("storage_key", sa.String),
        sa.column("uploaded_by", sa.Integer), sa.column("created_at", sa.DateTime),
    )
    sources = json.loads(Path(__file__).with_name("library_subject_sources.json").read_text(encoding="utf-8"))
    now = datetime.now(timezone.utc).replace(tzinfo=None)
    rows = [
        dict(item, category=item["kind"], visible=True, uploaded_by=None, created_at=now,
             storage_key="curated-source/" + sha256(item["source_url"].encode("utf-8")).hexdigest())
        for item in sources
    ]
    op.bulk_insert(documents, rows)


def downgrade():
    # Older versions cannot display or edit source-only entries. Remove those
    # rows only; every existing or subsequently uploaded PDF is preserved.
    op.execute("""DELETE FROM library_documents
        WHERE source_url IS NOT NULL AND NOT EXISTS
        (SELECT 1 FROM library_files WHERE library_files.document_id = library_documents.id)""")
    with op.batch_alter_table("library_documents") as batch:
        batch.drop_constraint("ck_library_document_owner_or_source", type_="check")
        batch.alter_column("uploaded_by", existing_type=sa.Integer(), nullable=False)
        batch.drop_column("source_url")
        batch.drop_column("language")
