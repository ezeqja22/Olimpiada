"""Competition level as its own choice, next to the free-text level."""
from alembic import op
import sqlalchemy as sa
revision = "88f2707"
down_revision = "88f2706"
branch_labels = None
depends_on = None

LEVELS = "('school','regional','national','balkan_european','international')"

# Starting value for existing rows, read from the level their author typed. The first match wins.
# Phases 1, 2 and 3 of the national olympiad are held in school, by region and nationally.
# Anything unclear (a class alone, "Olympiad", empty) stays without a competition level.
STARTING_VALUE = """
    case
        when lower(level) like '%internat%' or lower(level) like '%nderkomb%' or lower(level) like '%ndërkomb%'
          or lower(level) = 'imo' or lower(level) like 'imo %' then 'international'
        when lower(level) like '%bmo%' or lower(level) like '%egmo%' or lower(level) like '%ballkan%'
          or lower(level) like '%balkan%' or lower(level) like '%europ%' then 'balkan_european'
        when lower(level) like '%faza 1%' then 'school'
        when lower(level) like '%faza 2/3%' then null
        when lower(level) like '%faza 2%' then 'regional'
        when lower(level) like '%faza 3%' then 'national'
        when lower(level) like '%national%' or lower(level) like '%kombetar%' or lower(level) like '%kombëtar%'
          or lower(level) like '%olimpiada irlandeze%' or lower(level) like '%olimpiada italiane%' then 'national'
    end
"""

def upgrade():
    for table in ("problems", "drafts"):
        op.add_column(table, sa.Column("competition_level", sa.String(20), nullable=True))
        op.create_check_constraint(f"ck_{table}_competition_level", table, f"competition_level in {LEVELS}")
        op.execute(f"update {table} set competition_level = {STARTING_VALUE}")
    op.create_index("ix_problems_competition_level", "problems", ["competition_level"])

def downgrade():
    op.drop_index("ix_problems_competition_level", table_name="problems")
    for table in ("drafts", "problems"):
        op.drop_constraint(f"ck_{table}_competition_level", table, type_="check")
        op.drop_column(table, "competition_level")
