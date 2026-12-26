"""Membership-based forum access and timezone-correct weekly-challenge transitions."""
from datetime import datetime, time, timedelta, timezone
from zoneinfo import ZoneInfo
from fastapi import HTTPException
from sqlalchemy.exc import IntegrityError
from models import ForumMembership, WeeklyChallenge, WeeklySubmission
from phase1_service import is_staff

TIRANA = ZoneInfo("Europe/Tirane")

def is_teacher_or_staff(user):
    return user is not None and (user.role == "teacher" or is_staff(user))

def can_enter_forum(user, forum, db):
    if not user or not forum:
        return False
    denied = db.query(ForumMembership).filter(
        ForumMembership.user_id == user.id,
        ForumMembership.forum_id == forum.id,
        ForumMembership.is_banned.is_(True)).first()
    if denied:
        return False
    if is_staff(user) or forum.creator_id == user.id:
        return True
    # A teacher also remains a regular member of the site. Teacher approval or
    # classroom assignments must never hide ordinary forums or public content.
    if not forum.is_approved:
        return False
    if forum.is_private:
        return bool(db.query(ForumMembership).filter(
            ForumMembership.forum_id == forum.id,
            ForumMembership.user_id == user.id,
            ForumMembership.is_active.is_(True)).first())
    return True

def require_forum(user, forum, db):
    if not can_enter_forum(user, forum, db):
        raise HTTPException(status_code=403, detail="Forum membership required")
    return forum

def weekly_bounds(monday_date):
    if monday_date.weekday() != 0:
        raise ValueError("Weekly challenge must start on Monday")
    start = datetime.combine(monday_date, time(8, 0), tzinfo=TIRANA)
    close = datetime.combine(monday_date + timedelta(days=6), time(20, 0), tzinfo=TIRANA)
    # DB stores timezone-naive UTC in keeping with current SQLAlchemy project convention.
    return (start.astimezone(timezone.utc).replace(tzinfo=None),
            close.astimezone(timezone.utc).replace(tzinfo=None))

def current_week_date(now=None):
    now = now or datetime.now(timezone.utc)
    local = now.astimezone(TIRANA)
    return (local.date() - timedelta(days=local.weekday()))

def weekly_status(challenge, now):
    if challenge.status == "published":
        return "published"
    if now >= challenge.closes_at:
        return "closed"
    if now >= challenge.starts_at:
        return "open"
    return "scheduled"


def require_open_week(challenge_id, student_id, db, now):
    """Lock the week and refuse late or repeated answers."""
    challenge = db.query(WeeklyChallenge).filter_by(id=challenge_id).with_for_update().first()
    if not challenge or weekly_status(challenge, now) != "open":
        raise HTTPException(409, "Weekly submissions are closed")
    if db.query(WeeklySubmission.id).filter_by(challenge_id=challenge_id, student_id=student_id).first():
        raise HTTPException(409, "Only one submission per student is allowed")


def add_weekly_submission(challenge_id, student_id, answer, db, now):
    """Record a student's only answer for the week. Caller commits."""
    require_open_week(challenge_id, student_id, db, now)
    submission = WeeklySubmission(challenge_id=challenge_id, student_id=student_id, answer_text=answer,
                                  submitted_at=now, status="pending")
    db.add(submission)
    try:
        db.flush()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, "You already submitted an answer")
    return submission


def run_weekly_transitions(db, now=None):
    """Idempotent, safe to re-run. No emailing within transition transaction."""
    now = now or datetime.utcnow()
    opened, closed = 0, 0
    for challenge in db.query(WeeklyChallenge).filter(
        WeeklyChallenge.status.in_(("scheduled", "open"))).with_for_update().all():
        if challenge.status == "scheduled" and now >= challenge.starts_at:
            challenge.status = "open"
            opened += 1
        if challenge.status == "open" and now >= challenge.closes_at:
            challenge.status = "closed"
            closed += 1
    db.commit()
    return {"opened": opened, "closed": closed, "published": 0}
