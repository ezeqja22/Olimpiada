"""A student's results, for the student, their connected parents, their teachers and administrators."""
from collections import defaultdict
from datetime import datetime, timedelta

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session

from account_service import is_deleted_account
from auth.dependencies import get_verified_user
from database import get_db
from learning import can_teach, is_admin
from learning_models import Enrollment
from models import CourseAttempt, CourseItem, ParentStudentLink, Problem, User, WeeklyChallenge, WeeklySubmission
from phase2_routes import can_access_course
from phase3_routes import authorize_course_grading
from student_activity import activity_summary

router = APIRouter(prefix="/experience", tags=["progress"])
RESULT_LIMIT = 200


def viewer_role(viewer, student, db):
    """Why this person may look at the student's results, or None."""
    if viewer.id == student.id:
        return "self"
    if is_admin(viewer):
        return "admin"
    if db.query(ParentStudentLink.id).filter_by(parent_id=viewer.id, student_id=student.id, status="approved").first():
        return "parent"
    return "teacher" if can_teach(viewer, db) else None


def grading_filter(teacher, db):
    """Tells which coursework this teacher may grade. The answer is the same for a whole class or forum."""
    known = {}

    def allowed(item):
        key = (item.classroom_id, item.forum_id, item.created_by == teacher.id)
        if key not in known:
            try:
                authorize_course_grading(teacher, item, db)
                known[key] = True
            except HTTPException:
                known[key] = False
        return known[key]
    return allowed


def attempt_state(item, attempt, now):
    if attempt and attempt.submitted_at:
        return "graded" if attempt.score is not None else "waiting"
    if item.due_at and now >= item.due_at:
        return "missed"
    if attempt and item.kind == "test" and now >= attempt.started_at + timedelta(minutes=item.duration_minutes or 0):
        return "missed"
    return "open"


def coursework(student, db, allowed, now):
    """What the student handed in anywhere, and what their classes still expect."""
    attempts = db.query(CourseAttempt, CourseItem).join(CourseItem, CourseItem.id == CourseAttempt.item_id).filter(
        CourseAttempt.student_id == student.id).order_by(CourseAttempt.started_at.desc()).limit(RESULT_LIMIT).all()
    pairs = [(item, attempt) for attempt, item in attempts if allowed(item)]
    seen = {item.id for _, item in attempts}
    rooms = db.query(Enrollment.classroom_id).filter_by(student_id=student.id, status="accepted")
    reachable = {}
    for item in db.query(CourseItem).filter(
            CourseItem.classroom_id.in_(rooms), CourseItem.kind.in_(("homework", "test")), CourseItem.archived.is_(False),
            CourseItem.published_at <= now).order_by(CourseItem.published_at.desc()).limit(RESULT_LIMIT).all():
        key = (item.classroom_id, item.lesson_id)
        if key not in reachable:
            # Also leaves out archived classes and lessons that are not published.
            reachable[key] = can_access_course(item, student, db)
        if item.id not in seen and reachable[key] and allowed(item):
            pairs.append((item, None))
    rows = []
    for item, attempt in pairs:
        state = attempt_state(item, attempt, now)
        rows.append({"id": item.id, "title": item.title, "kind": item.kind, "subject": item.subject, "state": state,
                     "due_at": item.due_at, "submitted_at": attempt.submitted_at if attempt else None,
                     "graded_at": attempt.graded_at if state == "graded" else None,
                     "score": attempt.score if state == "graded" else None,
                     "feedback": attempt.feedback if state == "graded" else None})
    return rows


def weekly_results(student, db):
    rows = db.query(WeeklySubmission, WeeklyChallenge, Problem).join(
        WeeklyChallenge, WeeklyChallenge.id == WeeklySubmission.challenge_id).join(
        Problem, Problem.id == WeeklyChallenge.problem_id).filter(
        WeeklySubmission.student_id == student.id).order_by(WeeklyChallenge.starts_at.desc()).limit(60).all()
    # Nobody learns a result before the week is published.
    return [{"id": challenge.id, "week_date": challenge.week_date, "title": problem.title, "subject": problem.subject,
             "state": submission.status if challenge.status == "published" else "waiting",
             "score": submission.score if challenge.status == "published" and submission.status == "approved" else None}
            for submission, challenge, problem in rows]


def subject_averages(rows):
    scores = defaultdict(list)
    for row in rows:
        if row["state"] == "graded":
            scores[row["subject"]].append(row["score"])
    return [{"subject": subject, "average": round(sum(values) / len(values)), "count": len(values)}
            for subject, values in sorted(scores.items())]


def describe_progress(student, viewer, db):
    role = viewer_role(viewer, student, db)
    if not role or is_deleted_account(student):
        raise HTTPException(404, "Student not found")
    rows = coursework(student, db, grading_filter(viewer, db) if role == "teacher" else lambda item: True,
                      datetime.utcnow())
    if role == "teacher" and not rows and not teaches(viewer, student, db):
        raise HTTPException(404, "Student not found")
    graded = [row["score"] for row in rows if row["state"] == "graded"]
    return {"student": {"id": student.id, "username": student.username}, "viewer": role,
            "average": round(sum(graded) / len(graded)) if graded else None,
            "subjects": subject_averages(rows), "coursework": rows,
            # A teacher sees only the work from their own classes.
            "weekly": [] if role == "teacher" else weekly_results(student, db)}


def teaches(teacher, student, db):
    from learning import teaching_classroom_filter
    from learning_models import Classroom
    return db.query(Enrollment.id).join(Classroom, Classroom.id == Enrollment.classroom_id).filter(
        Enrollment.student_id == student.id, Enrollment.status == "accepted", teaching_classroom_filter(db, teacher)).first() is not None


@router.get("/progress")
def my_progress(user: User = Depends(get_verified_user), db: Session = Depends(get_db)):
    return describe_progress(user, user, db)


@router.get("/progress/{student_id}")
def student_progress(student_id: int, user: User = Depends(get_verified_user), db: Session = Depends(get_db)):
    student = db.get(User, student_id)
    if not student:
        raise HTTPException(404, "Student not found")
    return describe_progress(student, user, db)


def describe_activity(student, viewer, db, **filters):
    role = viewer_role(viewer, student, db)
    if not role or is_deleted_account(student):
        raise HTTPException(404, "Student not found")
    allowed = grading_filter(viewer, db) if role == "teacher" else lambda item: True
    if role == "teacher" and not teaches(viewer, student, db):
        # Forum and global assignments remain visible only to their authorized grader.
        if not any(allowed(item) for item in db.query(CourseItem).join(
                CourseAttempt, CourseAttempt.item_id == CourseItem.id).filter(
                CourseAttempt.student_id == student.id, CourseAttempt.submitted_at.is_not(None)).all()):
            raise HTTPException(404, "Student not found")
    return activity_summary(student, db, allowed, role, **filters)


@router.get("/activity")
def my_activity(year: int | None = Query(None, ge=2000, le=2100), recent: bool = False,
                kind: str | None = Query(None, pattern="^(homework|test|weekly|solution)$"),
                subject: str | None = Query(None, max_length=120), topic: str | None = Query(None, max_length=120),
                user: User = Depends(get_verified_user), db: Session = Depends(get_db)):
    return describe_activity(user, user, db, year=year, recent=recent, kind=kind, subject=subject, topic=topic)


@router.get("/activity/{student_id}")
def student_activity(student_id: int, year: int | None = Query(None, ge=2000, le=2100), recent: bool = False,
                     kind: str | None = Query(None, pattern="^(homework|test|weekly|solution)$"),
                     subject: str | None = Query(None, max_length=120), topic: str | None = Query(None, max_length=120),
                     user: User = Depends(get_verified_user), db: Session = Depends(get_db)):
    student = db.get(User, student_id)
    if not student:
        raise HTTPException(404, "Student not found")
    return describe_activity(student, user, db, year=year, recent=recent, kind=kind, subject=subject, topic=topic)
