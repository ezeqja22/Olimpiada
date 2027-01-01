"""Membership-based forum access and timezone-correct weekly-challenge transitions."""
from datetime import date, datetime, time, timedelta, timezone
from zoneinfo import ZoneInfo
from fastapi import HTTPException
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError
from models import ForumMembership, Notification, Problem, User, WeeklyChallenge, WeeklySubmission
from phase1_service import is_staff, is_forum_admin
from settings_service import get_settings_service

TIRANA = ZoneInfo("Europe/Tirane")

def is_teacher_or_staff(user):
    return user is not None and (user.role == "teacher" or is_staff(user))

def can_enter_forum(user, forum, db):
    if not user or not forum:
        return False
    if is_forum_admin(user):
        return True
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

def lock_weekly_schedule(db):
    """Serialize staff scheduling writes on PostgreSQL, without a schema change."""
    if db.get_bind().dialect.name == "postgresql":
        db.execute(text("SELECT pg_advisory_xact_lock(1330403671)"))


def shift_weekly_slot(db, monday, expected_count=None):
    """Make room on a Monday, preserving the order and IDs of a contiguous future queue.

    Caller holds the scheduling lock and commits the entire insertion transaction.
    Shift from the end towards the start so the unique week_date is never duplicated.
    """
    now = datetime.utcnow()
    if monday.weekday() != 0 or weekly_bounds(monday)[0] <= now:
        raise HTTPException(422, "Zgjidh një të hënë të ardhshme, para orës 08:00.")
    chain = []
    cursor = monday
    rows = db.query(WeeklyChallenge).filter(
        WeeklyChallenge.week_date >= monday.isoformat()).order_by(
        WeeklyChallenge.week_date.asc()).with_for_update().all()
    for row in rows:
        if row.week_date != cursor.isoformat():
            break
        chain.append(row)
        cursor += timedelta(days=7)
    if expected_count is not None and expected_count != len(chain):
        raise HTTPException(409, "Plani ka ndryshuar. Ringarko javët dhe provo përsëri.")
    if not chain:
        return []
    if (any(row.status != "scheduled" or row.starts_at <= datetime.utcnow() for row in chain)
            or db.query(WeeklySubmission.id).filter(
                WeeklySubmission.challenge_id.in_([row.id for row in chain])).first()):
        raise HTTPException(409, "Një nga javët është hapur ose ka zgjidhje. Nuk mund të zhvendoset.")
    moved = []
    for row in reversed(chain):
        previous = row.week_date
        old_start = row.starts_at
        next_date = date.fromisoformat(previous) + timedelta(days=7)
        start, close = weekly_bounds(next_date)
        row.week_date, row.starts_at, row.closes_at = next_date.isoformat(), start, close
        # Imported/new private problems are dated for their opening week. Preserve
        # unrelated original creation times and any later edits of existing problems.
        if row.from_file:
            problem = db.get(Problem, row.problem_id)
            if problem is not None and problem.created_at == old_start:
                problem.created_at = start
                if problem.updated_at == old_start:
                    problem.updated_at = start
        db.flush()
        moved.append({"id": row.id, "from": previous, "to": row.week_date})
    return list(reversed(moved))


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


def _tell(db, user, kind, title, challenge, **data):
    """Add a notice about the weekly problem on the site. It is never emailed. Caller commits."""
    db.add(Notification(user_id=user.id, type=kind, title=title[1 if user.preferred_language == "en" else 0],
                        message="", data={"link": "/weekly", "subject": db.get(Problem, challenge.problem_id).title, **data}))


def _notices_on(db):
    settings = get_settings_service(db)
    return (settings.get_boolean("notifications_enabled", True)
            and settings.get_boolean("in_app_notifications_enabled", True))


def announce_week(db, challenge):
    """Tell the students that this week's problem is open. Caller commits."""
    if not _notices_on(db):
        return
    for user in db.query(User).filter(User.role.in_(("user", "student")), User.is_active.is_(True),
                                      User.is_verified.is_(True), User.is_banned.is_not(True)).all():
        _tell(db, user, "weekly_open", ("Problemi i ri i javës", "The new problem of the week"), challenge,
              due_at=challenge.closes_at.isoformat())


def announce_results(db, challenge):
    """Tell everyone who sent a solution that the results are out, with their points. Caller commits."""
    if not _notices_on(db):
        return
    for submission, user in db.query(WeeklySubmission, User).join(User, User.id == WeeklySubmission.student_id).filter(
            WeeklySubmission.challenge_id == challenge.id, User.is_active.is_(True)).all():
        points = {} if submission.score is None else {"score": submission.score, "out_of": 10}
        _tell(db, user, "weekly_result", ("Rezultatet e javës dolën", "The weekly results are out"), challenge, **points)


def run_weekly_transitions(db, now=None):
    """Idempotent, safe to re-run. No emailing within transition transaction."""
    now = now or datetime.utcnow()
    opened, closed = 0, 0
    for challenge in db.query(WeeklyChallenge).filter(
        WeeklyChallenge.status.in_(("scheduled", "open"))).with_for_update().all():
        if challenge.status == "scheduled" and now >= challenge.starts_at:
            challenge.status = "open"
            opened += 1
            # After a long outage, a week that opened days ago is no longer news.
            if now - challenge.starts_at < timedelta(days=1):
                announce_week(db, challenge)
        if challenge.status == "open" and now >= challenge.closes_at:
            challenge.status = "closed"
            closed += 1
    db.commit()
    return {"opened": opened, "closed": closed, "published": 0}
