"""Contact details, training and experience in a teacher application."""
from alembic import op
import sqlalchemy as sa
revision = "88f2711"
down_revision = "88f2710"
branch_labels = None
depends_on = None

# Applications sent before this step have no answers for these, so every column may be empty.
COLUMNS = (("phone", sa.String(30)), ("city", sa.String(90)), ("school", sa.String(160)),
           ("years_teaching", sa.Integer()), ("levels", sa.JSON()), ("qualifications", sa.Text()),
           ("olympiad_experience", sa.Text()), ("profile_link", sa.String(300)))


def upgrade():
    for name, kind in COLUMNS:
        op.add_column("teacher_applications", sa.Column(name, kind, nullable=True))


def downgrade():
    for name, _ in reversed(COLUMNS):
        op.drop_column("teacher_applications", name)
