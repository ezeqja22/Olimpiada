"""Historical learning events, private activity, and consent-based result emails."""
from datetime import datetime, timedelta, timezone
from unittest.mock import patch

import pytest
from fastapi.testclient import TestClient

from auth.utils import create_jwt
from database import SessionLocal, engine
from main import app
from models import (Base, Comment, CourseAttempt, CourseItem, ParentResultDelivery,
                    ParentStudentLink, Problem, User, WeeklyChallenge, WeeklySubmission)
from parent_results import send_pending_parent_results
from student_activity import activity_summary, local_day


@pytest.fixture
def setup():
    Base.metadata.create_all(engine)
    with SessionLocal() as db:
        def user(name, role="user"):
            u = User(username=f"activity_{name}", email=f"{name}@example.org", password_hash="unused",
                     is_verified=True, is_active=True, is_banned=False, role=role, created_at=datetime(2026, 1, 1))
            db.add(u)
            db.flush()
            return u
        student, admin, parent, stranger = user("student"), user("admin", "admin"), user("parent"), user("stranger")
        item = CourseItem(kind="homework", title="Polynomials", topic="Algebra", subject="Mathematics",
                          body="private", published_at=datetime(2026, 1, 1), created_by=admin.id)
        db.add(item)
        db.flush()
        attempt = CourseAttempt(item_id=item.id, student_id=student.id, submitted_at=datetime(2026, 12, 28, 23, 30),
                                answers="private answer")
        db.add(attempt)
        db.commit()
        headers = {u.id: {"Authorization": "Bearer " + create_jwt(u.id, db)} for u in (student, admin, parent, stranger)}
        yield db, student, admin, parent, stranger, attempt, headers


def test_activity_uses_local_day_and_deduplicates_accepted_solutions(setup):
    db, student, admin, _, _, _, _ = setup
    problem = Problem(title="Geometry", subject="Mathematics", author_id=admin.id, description="x")
    db.add(problem)
    db.flush()
    for minute in (0, 1):
        db.add(Comment(problem_id=problem.id, author_id=student.id, text="secret", is_solution=True,
                       created_at=datetime(2026, 12, 28, 10, minute)))
    week = WeeklyChallenge(week_date="2026-12-28", problem_id=problem.id, starts_at=datetime(2026, 12, 28),
                           closes_at=datetime(2027, 1, 3), created_by=admin.id, status="open")
    db.add(week)
    db.flush()
    db.add(WeeklySubmission(challenge_id=week.id, student_id=student.id, submitted_at=datetime(2026, 12, 29, 10),
                            score=9, status="approved"))
    db.commit()
    kwargs = dict(student=student, db=db, allowed=lambda _: True, role="self", now=datetime(2026, 12, 29, 12, tzinfo=timezone.utc))
    result = activity_summary(**kwargs)
    assert result["active_days"] == 2
    assert result["current_streak"] == result["longest_streak"] == 2
    assert [(d["date"], d["points"]) for d in result["days"]] == [("2026-12-28", 10), ("2026-12-29", 45)]
    assert "secret" not in str(result) and "score" not in str(result)
    assert activity_summary(**kwargs, topic="Algebra")["days"][0]["points"] == 15
    assert activity_summary(**kwargs, kind="weekly")["active_days"] == 1
    assert activity_summary(**kwargs, recent=True)["end"] >= "2026-12-29"
    assert local_day(datetime(2026, 7, 1, 22, 30)).isoformat() == "2026-07-02"


def test_activity_requires_verified_authorized_viewer(setup):
    db, student, admin, parent, stranger, _, headers = setup
    client = TestClient(app)
    path = f"/experience/activity/{student.id}"
    assert client.get(path, headers=headers[stranger.id]).status_code == 404
    assert client.get(path, headers=headers[parent.id]).status_code == 404
    db.add(ParentStudentLink(parent_id=parent.id, student_id=student.id, status="approved"))
    db.commit()
    assert client.get(path, headers=headers[parent.id]).status_code == 200
    assert client.get(path, headers=headers[admin.id]).status_code == 200
    assert client.get("/experience/activity", headers=headers[student.id]).status_code == 200
    assert client.get(path).status_code in (401, 403)


def test_grade_emails_approved_parents_only_and_retries_without_duplicate(setup):
    db, student, admin, parent, stranger, attempt, headers = setup
    db.add_all([ParentStudentLink(parent_id=parent.id, student_id=student.id, status="approved"),
                ParentStudentLink(parent_email="guardian@example.org", student_id=student.id, status="approved"),
                ParentStudentLink(parent_email="pending@example.org", student_id=student.id, status="pending"),
                ParentStudentLink(parent_id=stranger.id, student_id=student.id, status="declined")])
    db.commit()
    sent = []

    def mail(address, subject, html):
        sent.append((address, subject, html))
        return address != "guardian@example.org"  # temporary failure

    client = TestClient(app)
    path = f"/experience/teacher/submissions/{attempt.id}/grade"
    with patch("email_service.email_service._send_html", side_effect=mail):
        response = client.post(path, headers=headers[admin.id], json={"score": 82, "feedback": "Good"})
        assert response.status_code == 200, response.text
        db.expire_all()
        events = db.query(ParentResultDelivery).all()
        assert len(events) == 2
        assert sorted(event.status for event in events) == ["pending", "sent"]
        # Neither the pending nor the declined parent sees the result.
        assert {address for address, _, _ in sent} == {student.email, parent.email, "guardian@example.org"}
        assert any("82/100" in html for address, _, html in sent if address == parent.email)
        assert any("/parent-invitation#" in html for address, _, html in sent if address == "guardian@example.org")
        count = len(sent)
        assert client.post(path, headers=headers[admin.id], json={"score": 82, "feedback": "Good"}).status_code == 200
        assert len(sent) == count
    with patch("email_service.email_service._send_html", return_value=True) as deliver:
        future = datetime.utcnow() + timedelta(minutes=5)
        assert send_pending_parent_results(db, now=future) == 1
        assert send_pending_parent_results(db, now=future) == 0
        assert deliver.call_args.args[0] == "guardian@example.org"
        assert deliver.call_count == 1


def test_revocation_cancels_queued_grade_and_correction_creates_new_event(setup):
    db, student, admin, parent, _, attempt, headers = setup
    link = ParentStudentLink(parent_id=parent.id, student_id=student.id, status="approved")
    db.add(link)
    db.commit()
    client = TestClient(app)
    path = f"/experience/teacher/submissions/{attempt.id}/grade"
    with patch("email_service.email_service._send_html", return_value=False):
        assert client.post(path, headers=headers[admin.id], json={"score": 70}).status_code == 200
        assert client.post(path, headers=headers[admin.id], json={"score": 71}).status_code == 200
    db.expire_all()
    assert db.query(ParentResultDelivery).count() == 2
    link.status = "declined"
    db.commit()
    with patch("email_service.email_service._send_html", return_value=True) as deliver:
        assert send_pending_parent_results(db, now=datetime.utcnow() + timedelta(minutes=5)) == 0
        deliver.assert_not_called()
        assert {event.status for event in db.query(ParentResultDelivery)} == {"cancelled"}
