"""The statistics chart counts real rows, each in the part of the period it belongs to."""
from datetime import datetime, timedelta

from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

import learning_models  # noqa: F401  (the User model refers to its tables)
from admin_routes import activity_series
from models import Base, User


def test_rows_are_counted_in_their_own_part_of_the_period():
    engine = create_engine("sqlite://")
    Base.metadata.create_all(engine)
    now = datetime(2026, 12, 25, 12)
    with sessionmaker(bind=engine)() as db:
        for name, age in (("today", timedelta(0)), ("today2", timedelta(hours=3)),
                          ("week", timedelta(days=6, hours=20)), ("old", timedelta(days=8))):
            db.add(User(username=name, email=name + "@example.org", hashed_password="x", created_at=now - age))
        db.commit()
        series = activity_series("7d", now, db)
    assert [part["users"] for part in series] == [1, 0, 0, 0, 0, 0, 2]
    assert all(part["problems"] == part["comments"] == part["messages"] == 0 for part in series)
