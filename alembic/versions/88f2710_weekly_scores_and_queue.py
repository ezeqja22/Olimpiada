"""Weekly problem: scores from 0, problems loaded from a file, and stored pictures and answers."""
from alembic import op
import sqlalchemy as sa
revision = "88f2710"
down_revision = "88f2709"
branch_labels = None
depends_on = None

# The seeded answer stays hidden while it is word for word the original, which promised files before they worked.
QUESTION = "How can I submit a weekly solution?"
OLD_FAQ = ("Hyr në llogari, hap Problemen e Javës dhe dorëzo tekstin ose fotografinë/PDF-në.",
           "Sign in, open Problem of the Week, and send a text, photo or PDF solution.")
NEW_FAQ = ("Hyr në llogari dhe hap “Sfida e javës”. Shkruaj zgjidhjen ose shto deri në 5 foto a PDF të saj, "
           "10 MB secila. Çdo nxënës dërgon një zgjidhje në javë, deri të dielën në 20:00.",
           "Sign in and open “Weekly”. Write your solution or add up to 5 photos or PDFs of it, 10 MB each. "
           "Each student sends one solution a week, until Sunday at 20:00.")


def replace_faq(old, new):
    op.get_bind().execute(sa.text(
        "update faq_entries set answer_sq = :sq, answer_en = :en "
        "where question_en = :question and answer_sq = :old_sq and answer_en = :old_en"),
        {"sq": new[0], "en": new[1], "question": QUESTION, "old_sq": old[0], "old_en": old[1]})


def upgrade():
    replace_faq(OLD_FAQ, NEW_FAQ)
    op.drop_constraint("ck_weekly_submission_score", "weekly_submissions", type_="check")
    op.create_check_constraint("ck_weekly_submission_score", "weekly_submissions", "score BETWEEN 0 AND 10")
    op.add_column("weekly_challenges", sa.Column("from_file", sa.Boolean(), nullable=False, server_default=sa.false()))
    op.create_table(
        "weekly_files",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("challenge_id", sa.Integer(), sa.ForeignKey("weekly_challenges.id"), nullable=False),
        sa.Column("submission_id", sa.Integer(), sa.ForeignKey("weekly_submissions.id"), nullable=True),
        sa.Column("purpose", sa.String(20), nullable=False),
        sa.Column("uploaded_by", sa.Integer(), sa.ForeignKey("users.id"), nullable=False),
        sa.Column("filename", sa.String(180), nullable=False),
        sa.Column("content_type", sa.String(100), nullable=False),
        sa.Column("size", sa.Integer(), nullable=False),
        sa.Column("object_key", sa.String(250), nullable=False, unique=True),
        sa.Column("created_at", sa.DateTime(), nullable=False),
        sa.CheckConstraint("(purpose = 'answer') = (submission_id is not null)", name="ck_weekly_file_owner"),
    )
    for column in ("challenge_id", "submission_id", "uploaded_by"):
        op.create_index(f"ix_weekly_files_{column}", "weekly_files", [column])
    op.execute("alter table weekly_files enable row level security")


def downgrade():
    replace_faq(NEW_FAQ, OLD_FAQ)
    op.drop_table("weekly_files")
    op.drop_column("weekly_challenges", "from_file")
    op.drop_constraint("ck_weekly_submission_score", "weekly_submissions", type_="check")
    # The older schema has no 0: such an answer earned nothing, which it can only record as rejected.
    op.execute("update weekly_submissions set status = 'rejected', score = null where score = 0")
    op.create_check_constraint("ck_weekly_submission_score", "weekly_submissions", "score BETWEEN 1 AND 10")
