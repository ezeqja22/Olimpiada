"""Optional editorial details for existing olympiad guides."""
import json
from alembic import op
import sqlalchemy as sa

revision = "88f2704"
down_revision = "88f2703"
branch_labels = None
depends_on = None

def upgrade():
    op.add_column("olympiad_guides", sa.Column("editorial", sa.JSON(), nullable=True))
    guides = sa.table("olympiad_guides", sa.column("slug", sa.String()), sa.column("editorial", sa.JSON()))
    defaults = json.loads("{\"okm\":{\"roadmap\":[[\"Faza I\",\"Fund tetori – fillim nëntori\",\"Niveli i shkollës\"],[\"Faza II\",\"Fillim dhjetori\",\"Sipas njoftimit të QSHA\"],[\"Faza III\",\"Shkurt\",\"Niveli kombëtar\"]],\"organizers\":[[\"QSHA\",\"https://qsha.gov.al/\"],[\"Ministria e Arsimit\",\"https://arsimi.gov.al/\"]],\"fact\":\"Edicioni 2026–27: 2 nëntor, 5 dhjetor dhe 20 shkurt 2027.\",\"fact_url\":\"https://www.ama.org.al/events/okm-2027-faza-II/\"},\"imo\":{\"roadmap\":[[\"Faza I\",\"Fund tetori – fillim nëntori\",\"Niveli i shkollës\"],[\"Faza II\",\"Fillim dhjetori\",\"Kualifikimi sipas njoftimit\"],[\"Faza III\",\"Shkurt\",\"Niveli kombëtar\"],[\"Seleksionimi\",\"Sipas thirrjes së AMA-së\",\"Kriteret dhe testet e ekipit shpallen veçmas\"],[\"IMO\",\"Korrik\",\"Gara ndërkombëtare\"]],\"organizers\":[[\"AMA\",\"https://www.ama.org.al/\"],[\"IMO\",\"https://www.imo-official.org/\"]],\"fact\":\"Në IMO 2026 Shqipëria fitoi dy medalje bronzi dhe një mirënjohje nderi, me 69 pikë.\",\"fact_url\":\"https://www.imo-official.org/results/team/country/ALB/\"},\"bmo\":{\"roadmap\":[[\"OKM\",\"Nëntor – shkurt\",\"Fazat kombëtare\"],[\"Seleksionimi\",\"Sipas thirrjes së AMA-së\",\"Kriteret e ekipit\"],[\"BMO\",\"Pranverë\",\"Gara ballkanike\"]],\"organizers\":[[\"AMA\",\"https://www.ama.org.al/\"],[\"MASSEE\",\"https://www.massee-org.eu/\"]],\"fact\":\"BMO 2027 zhvillohet në Korçë, 4–9 maj.\",\"fact_url\":\"https://www.ama.org.al/events/\"},\"jbmo\":{\"organizers\":[[\"AMA\",\"https://www.ama.org.al/\"],[\"MASSEE\",\"https://www.massee-org.eu/\"]]},\"egmo\":{\"organizers\":[[\"AMA\",\"https://www.ama.org.al/\"],[\"EGMO\",\"https://www.egmo.org/\"]]},\"emo\":{\"organizers\":[[\"AMA\",\"https://www.ama.org.al/\"]],\"fact\":\"EMO 2027 zhvillohet në Prishtinë, 23–29 prill.\",\"fact_url\":\"https://www.ama.org.al/events/\"},\"igo\":{\"organizers\":[[\"AMA\",\"https://www.ama.org.al/\"]]},\"ioi\":{\"organizers\":[[\"IOI\",\"https://ioinformatics.org/\"]]},\"boi\":{\"organizers\":[[\"BOI 2026\",\"https://boi2026.al/\"]]}}")
    for slug, value in defaults.items():
        op.execute(guides.update().where(guides.c.slug == slug).values(editorial=value))

def downgrade():
    op.drop_column("olympiad_guides", "editorial")
