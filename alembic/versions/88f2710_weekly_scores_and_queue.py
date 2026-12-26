"""Weekly answers can score 0, and a week remembers that its problem came from the prepared file."""
from alembic import op
import sqlalchemy as sa
revision = "88f2710"
down_revision = "88f2708"
branch_labels = None
depends_on = None


def upgrade():
    op.drop_constraint("ck_weekly_submission_score", "weekly_submissions", type_="check")
    op.create_check_constraint("ck_weekly_submission_score", "weekly_submissions", "score BETWEEN 0 AND 10")
    op.add_column("weekly_challenges", sa.Column("from_file", sa.Boolean(), nullable=False, server_default=sa.false()))


def downgrade():
    op.drop_column("weekly_challenges", "from_file")
    op.drop_constraint("ck_weekly_submission_score", "weekly_submissions", type_="check")
    # The older schema has no 0: such an answer earned nothing, which it can only record as rejected.
    op.execute("update weekly_submissions set status = 'rejected', score = null where score = 0")
    op.create_check_constraint("ck_weekly_submission_score", "weekly_submissions", "score BETWEEN 1 AND 10")
