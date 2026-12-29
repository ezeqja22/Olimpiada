"""Private learning activity, derived from real submitted work rather than page views."""
from collections import defaultdict
from datetime import date, datetime, timedelta, timezone
from zoneinfo import ZoneInfo

from models import Comment, CourseAttempt, CourseItem, Problem, WeeklyChallenge, WeeklySubmission

TIRANE = ZoneInfo("Europe/Tirane")
POINTS = {"homework": 15, "test": 25, "weekly": 30, "solution": 10}


def local_day(value):
    if value.tzinfo is None:  # Historical database timestamps are stored as UTC.
        value = value.replace(tzinfo=timezone.utc)
    return value.astimezone(TIRANE).date()


def events_for(student, db, allowed, role):
    events = []

    def add(kind, timestamp, subject, title, topic=""):
        if timestamp:
            events.append({"day": local_day(timestamp), "kind": kind, "subject": subject,
                           "topic": topic or "", "title": title, "points": POINTS[kind]})

    for submitted_at, item in db.query(CourseAttempt.submitted_at, CourseItem).join(
            CourseItem, CourseItem.id == CourseAttempt.item_id).filter(
            CourseAttempt.student_id == student.id, CourseAttempt.submitted_at.is_not(None),
            CourseItem.kind.in_(("homework", "test"))).all():
        if allowed(item):
            add(item.kind, submitted_at, item.subject, item.title, item.topic)
    # Submission is activity, even while its result is private. No unpublished scores are returned.
    if role != "teacher":
        for submitted_at, subject, title in db.query(WeeklySubmission.submitted_at, Problem.subject, Problem.title).select_from(Problem).join(WeeklyChallenge, WeeklyChallenge.problem_id == Problem.id).join(
                WeeklySubmission, WeeklySubmission.challenge_id == WeeklyChallenge.id).filter(
                WeeklySubmission.student_id == student.id).all():
            add("weekly", submitted_at, subject, title)
    # Only the owner sees their accepted forum/problem solutions; never disclose private problem
    # activity to a teacher/parent merely because they can see coursework.
    if role == "self":
        seen = set()
        for comment, problem in db.query(Comment, Problem).join(
                Problem, Problem.id == Comment.problem_id).filter(
                Comment.author_id == student.id, Comment.is_solution.is_(True),
                Problem.author_id != student.id, Comment.created_at.is_not(None)).order_by(
                Comment.created_at, Comment.id).all():
            if problem.id not in seen:
                seen.add(problem.id)
                add("solution", comment.created_at, problem.subject, problem.title)
    return events


def streaks(days, today):
    if not days:
        return 0, 0
    current_day = today if today in days else today - timedelta(days=1)
    current = 0
    while current_day in days:
        current += 1
        current_day -= timedelta(days=1)
    longest = run = 0
    previous = None
    for day in sorted(days):
        run = run + 1 if previous and day == previous + timedelta(days=1) else 1
        longest = max(longest, run)
        previous = day
    return current, longest


def activity_summary(student, db, allowed, role, year=None, recent=False, kind=None, subject=None, topic=None, now=None):
    today = local_day(now or datetime.now(timezone.utc))
    events = [event for event in events_for(student, db, allowed, role) if event["day"] <= today]
    first_year = min([today.year, local_day(student.created_at).year if student.created_at else today.year]
                     + [event["day"].year for event in events])
    year = year or today.year
    selected = [event for event in events if (not kind or event["kind"] == kind)
                and (not subject or event["subject"] == subject) and (not topic or event["topic"] == topic)]
    current, longest = streaks({event["day"] for event in selected}, today)
    if recent:
        start = today - timedelta(days=today.weekday() + 6 * 7)
        end = start + timedelta(days=48)
    else:
        start, end = date(year, 1, 1), date(year, 12, 31)
    buckets = defaultdict(list)
    for event in selected:
        if start <= event["day"] <= end:
            buckets[event["day"]].append({key: value for key, value in event.items() if key != "day"})
    return {
        "today": today.isoformat(), "start": start.isoformat(), "end": end.isoformat(),
        "year": year, "years": list(range(today.year, min(today.year, first_year) - 1, -1)),
        "current_streak": current, "longest_streak": longest, "active_days": len(buckets),
        "subjects": sorted({event["subject"] for event in events if event["subject"]}),
        "topics": sorted({event["topic"] for event in events if event["topic"]}),
        "days": [{"date": day.isoformat(), "points": sum(event["points"] for event in entries),
                  "activities": sorted(entries, key=lambda event: (event["kind"], event["title"]))}
                 for day, entries in sorted(buckets.items())],
    }
