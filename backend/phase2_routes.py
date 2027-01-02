"""Phase 2 APIs. Private content is authorization-gated at every read and write."""
from datetime import date, datetime, timedelta
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import func, or_
from sqlalchemy.orm import Session
from sqlalchemy.exc import IntegrityError
from database import get_db
from auth.dependencies import get_current_user, get_verified_user, get_visitor
from models import (User, Problem, Forum, WeeklyChallenge, WeeklySubmission,
                    CourseItem, CourseAttempt, ForumMembership, ProblemImage, WeeklyFile)
from phase1_service import require_staff, require_feature, is_staff
from phase2_service import (weekly_bounds, is_teacher_or_staff,
                            weekly_status, can_enter_forum, add_weekly_submission,
                            lock_weekly_schedule, shift_weekly_slot, announce_results)
from weekly_files import group_files, weekly_pictures
import file_storage

router = APIRouter(prefix="/core", tags=["phase2"])

class WeeklySchedule(BaseModel):
    week_date: date
    problem_id: int = Field(gt=0)
    official_solution: str = Field(min_length=1, max_length=60000)
    insert: bool = False
    expected_shift_count: int | None = Field(default=None, ge=0)

class WeeklyAnswer(BaseModel):
    answer: str = Field(min_length=1, max_length=20000)

class WeeklyReview(BaseModel):
    approve: bool
    score: int | None = Field(default=None, strict=True, ge=0, le=10)
    note: str = Field(default="", max_length=1000)

class ItemCreate(BaseModel):
    kind: str
    forum_id: int | None = None
    classroom_id: int | None = None
    lesson_id: int | None = None
    title: str = Field(min_length=2, max_length=250)
    subject: str = Field(min_length=2, max_length=100)
    instructions: str = Field(default="", max_length=2000)
    body: str = Field(default="", max_length=100000)
    topic: str = Field(default="", max_length=120)
    file_ids: list[int] = Field(default_factory=list, max_length=10)
    published_at: datetime
    due_at: datetime | None = None
    duration_minutes: int | None = Field(default=None, ge=1, le=360)

class NewItem(ItemCreate):
    homework_file_ids: list[int] = Field(default_factory=list, max_length=10)
    homework: str = Field(default="", max_length=100000)


class ItemSubmit(BaseModel):
    answers: str = Field(min_length=1, max_length=40000)

def shown_problem(problem, challenge, db):
    """The problem as the weekly page shows it, with its own figures and those added for the week."""
    return {"id": problem.id, "title": problem.title, "description": problem.description,
            "figures": [row.filename for row in db.query(ProblemImage).filter_by(
                problem_id=problem.id).order_by(ProblemImage.id)],
            "pictures": weekly_pictures(db, challenge.id, "problem")}

def for_visitor(week):
    """The same week for someone without an account: only the title of the problem, and no solution."""
    problem = {field: week["problem"][field] for field in ("id", "title", "subject", "level") if field in week["problem"]}
    return {**week, "problem": problem, "official_solution": None, "solution_pictures": []}

def safe_challenge(challenge, db):
    if not challenge:
        return None
    problem = db.get(Problem, challenge.problem_id)
    if not problem:
        return None
    status = weekly_status(challenge, datetime.utcnow())
    published = status == "published"
    winners = []
    if published:
        winners = db.query(WeeklySubmission, User).join(
            User, User.id == WeeklySubmission.student_id).filter(
                WeeklySubmission.challenge_id == challenge.id,
                WeeklySubmission.status == "approved",
                or_(WeeklySubmission.score.is_(None), WeeklySubmission.score > 0)).order_by(
                    WeeklySubmission.score.desc().nulls_last(),
                    WeeklySubmission.submitted_at.asc(), User.id.asc()).all()
    return {"id": challenge.id, "week_date": challenge.week_date,
            "starts_at": challenge.starts_at, "closes_at": challenge.closes_at,
            "status": status,
            "problem": {**shown_problem(problem, challenge, db),
                        "subject": problem.subject, "level": problem.level},
            "accepts_files": file_storage.is_configured(),
            "solution_pictures": weekly_pictures(db, challenge.id, "solution") if published else [],
            "official_solution": challenge.official_solution if published else None,
            "winners": [{"username": u.username} for _, u in winners],
            "rankings": rank_students((u.id, u.username, s.score) for s, u in winners if s.score is not None)}

def active_week(db):
    return db.query(WeeklyChallenge).filter(
        WeeklyChallenge.starts_at <= datetime.utcnow()).order_by(
        WeeklyChallenge.starts_at.desc()).first()

@router.get("/weekly")
def public_weekly(visitor: User | None = Depends(get_visitor), db: Session = Depends(get_db)):
    week = safe_challenge(active_week(db), db)
    return {"challenge": week if visitor or not week else for_visitor(week)}

def rank_students(rows):
    ranked = []
    previous = None
    rank = 0
    for index, (user_id, username, points) in enumerate(rows, 1):
        if points != previous:
            rank, previous = index, points
        ranked.append({"username": username, "points": points, "rank": rank})
    return ranked


@router.get("/weekly/rankings")
def weekly_rankings(week: date | None = None, visitor: User | None = Depends(get_visitor),
                    db: Session = Depends(get_db)):
    """The overall table, or one published week: its five best and, for members, its problem and solution."""
    now = datetime.utcnow()
    visible = (WeeklyChallenge.starts_at <= now,
               WeeklyChallenge.status == "published")
    published = db.query(WeeklyChallenge.week_date).filter(*visible)
    published = [row.week_date for row in published.order_by(WeeklyChallenge.week_date.desc()).all()]
    if week and week.isoformat() not in published:
        raise HTTPException(404, "Rezultatet e kësaj jave nuk janë publikuar.")
    total = func.sum(WeeklySubmission.score)
    rows = db.query(User.id, User.username, total).select_from(WeeklySubmission).join(
        User, User.id == WeeklySubmission.student_id).join(
        WeeklyChallenge, WeeklyChallenge.id == WeeklySubmission.challenge_id).filter(
        *visible, WeeklySubmission.status == "approved",
        WeeklySubmission.score.is_not(None))
    if week:
        challenge = db.query(WeeklyChallenge).filter_by(week_date=week.isoformat()).one()
        # Equal scores share a rank; whoever answered first is listed first.
        best = rows.filter(WeeklyChallenge.id == challenge.id, WeeklySubmission.score > 0).group_by(
            User.id, User.username, WeeklySubmission.submitted_at).order_by(
            total.desc(), WeeklySubmission.submitted_at.asc(), User.id.asc()).limit(5)
        problem = db.get(Problem, challenge.problem_id)
        result = {"weeks": published, "rankings": rank_students(best.all()),
                  "problem": shown_problem(problem, challenge, db),
                  "solution_pictures": weekly_pictures(db, challenge.id, "solution"),
                  "official_solution": challenge.official_solution}
        return result if visitor else for_visitor(result)
    rows = rows.group_by(User.id, User.username).order_by(total.desc(), User.username.asc(), User.id.asc())
    return {"weeks": published, "rankings": rank_students(rows.all())}


@router.post("/weekly/admin/schedule")
def schedule_week(data: WeeklySchedule, user: User = Depends(get_verified_user),
                  db: Session = Depends(get_db)):
    require_staff(user)
    lock_weekly_schedule(db)
    if data.week_date.weekday() != 0:
        raise HTTPException(422, "Date must be a Monday")
    start, close = weekly_bounds(data.week_date)
    if start <= datetime.utcnow():
        raise HTTPException(422, "Schedule must be set before Monday 08:00 Europe/Tirane")
    problem = db.get(Problem, data.problem_id)
    if not problem:
        raise HTTPException(404, "Problem not found")
    if problem.forum_id:
        # The challenge is public, so it must not reveal what members posted inside a forum.
        raise HTTPException(422, "A forum problem cannot be used. Choose a public problem")
    challenge = WeeklyChallenge(week_date=data.week_date.isoformat(),
                                problem_id=data.problem_id, starts_at=start,
                                closes_at=close, official_solution=data.official_solution,
                                status="scheduled", created_by=user.id)
    try:
        shifted = shift_weekly_slot(db, data.week_date, data.expected_shift_count) if data.insert else []
        db.add(challenge)
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, "This week already has a challenge")
    db.refresh(challenge)
    return {"id": challenge.id, "week_date": challenge.week_date,
            "starts_at": challenge.starts_at, "closes_at": challenge.closes_at, "shifted": shifted}

@router.get("/weekly/admin/queue")
def weekly_admin_queue(compact: bool = False, user: User = Depends(get_current_user),
                       db: Session = Depends(get_db)):
    require_staff(user)
    now = datetime.utcnow()
    storage = file_storage.is_configured()
    # Never silently truncate the calendar: a prepared file can contain 104 weeks.
    query = db.query(WeeklyChallenge.id, WeeklyChallenge.week_date, WeeklyChallenge.status,
                     WeeklyChallenge.starts_at, WeeklyChallenge.closes_at, WeeklyChallenge.problem_id,
                     Problem.title, Problem.subject, Problem.level).join(
                         Problem, Problem.id == WeeklyChallenge.problem_id)
    if not compact:
        query = query.add_columns(WeeklyChallenge.official_solution)
    pictures = {} if compact else group_files(
        db.query(WeeklyFile).filter(WeeklyFile.purpose != "answer").order_by(WeeklyFile.id),
        lambda row: (row.challenge_id, row.purpose))
    result = []
    for row in query.order_by(WeeklyChallenge.week_date.asc()).all():
        item = {"id": row.id, "week_date": row.week_date, "status": weekly_status(row, now),
                "starts_at": row.starts_at, "closes_at": row.closes_at, "problem_id": row.problem_id,
                "problem_title": row.title, "subject": row.subject, "level": row.level,
                "accepts_files": storage}
        if not compact:
            item.update(official_solution=row.official_solution,
                        problem_pictures=pictures.get((row.id, "problem"), []),
                        solution_pictures=pictures.get((row.id, "solution"), []))
        result.append(item)
    return result


@router.get("/weekly/admin/{challenge_id}/detail")
def weekly_admin_detail(challenge_id: int, user: User = Depends(get_verified_user),
                        db: Session = Depends(get_db)):
    """The full problem and official solution, staff-only even before publication."""
    require_staff(user)
    challenge = db.get(WeeklyChallenge, challenge_id)
    if not challenge:
        raise HTTPException(404, "Challenge not found")
    problem = db.get(Problem, challenge.problem_id)
    if not problem:
        raise HTTPException(404, "Problem not found")
    return {"id": challenge.id, "week_date": challenge.week_date,
            "status": weekly_status(challenge, datetime.utcnow()),
            "starts_at": challenge.starts_at, "closes_at": challenge.closes_at,
            "problem_id": problem.id, "problem_title": problem.title,
            "problem": {**shown_problem(problem, challenge, db),
                        "subject": problem.subject, "level": problem.level, "tags": problem.tags},
            "official_solution": challenge.official_solution,
            "accepts_files": file_storage.is_configured(),
            "problem_pictures": weekly_pictures(db, challenge.id, "problem"),
            "solution_pictures": weekly_pictures(db, challenge.id, "solution")}


@router.post("/weekly/{challenge_id}/submit")
def submit_weekly(challenge_id: int, data: WeeklyAnswer, user: User = Depends(get_verified_user),
                  db: Session = Depends(get_db)):
    """The Problem of the Week is free; no paid entitlement is required."""
    s = add_weekly_submission(challenge_id, user.id, data.answer, db, datetime.utcnow())
    db.commit()
    return {"id": s.id, "status": "pending"}


@router.get("/weekly/admin/{challenge_id}/submissions")
def submissions(challenge_id: int, user: User = Depends(get_verified_user),
                db: Session = Depends(get_db)):
    require_staff(user)
    files = group_files(db.query(WeeklyFile).filter_by(challenge_id=challenge_id, purpose="answer").order_by(
        WeeklyFile.id), lambda row: row.submission_id)
    return [{"id": s.id, "files": files.get(s.id, []), "student_id": s.student_id, "student": username, "answer": s.answer_text,
             "status": s.status, "score": s.score, "review_note": s.review_note,
             "submitted_at": s.submitted_at}
            for s, username in db.query(WeeklySubmission, User.username).join(User, User.id == WeeklySubmission.student_id)
            .filter(WeeklySubmission.challenge_id == challenge_id).order_by(WeeklySubmission.submitted_at).all()]

@router.post("/weekly/admin/submissions/{submission_id}/review")
def review_submission(submission_id: int, data: WeeklyReview,
                      user: User = Depends(get_verified_user), db: Session = Depends(get_db)):
    require_staff(user)
    s = db.get(WeeklySubmission, submission_id)
    if not s:
        raise HTTPException(404, "Submission not found")
    challenge = db.query(WeeklyChallenge).filter_by(id=s.challenge_id).with_for_update().first()
    db.refresh(s, with_for_update=True)
    if weekly_status(challenge, datetime.utcnow()) == "published":
        raise HTTPException(409, "Winner list has already closed")
    if data.approve and data.score is None and s.score is None:
        raise HTTPException(422, "Vendos pikët nga 0 në 10.")
    if not data.approve and data.score is not None:
        raise HTTPException(422, "Zgjidhjet e refuzuara nuk marrin pikë.")
    s.status = "approved" if data.approve else "rejected"
    s.score = (data.score if data.score is not None else s.score) if data.approve else None
    s.review_note = data.note
    s.reviewed_at = datetime.utcnow()
    s.reviewed_by = user.id
    db.commit()
    return {"id": s.id, "status": s.status, "score": s.score}

@router.post("/weekly/admin/{challenge_id}/publish")
def publish_week(challenge_id: int, user: User = Depends(get_verified_user),
                 db: Session = Depends(get_db)):
    require_staff(user)
    challenge = db.query(WeeklyChallenge).filter_by(id=challenge_id).with_for_update().first()
    if not challenge:
        raise HTTPException(404, "Challenge not found")
    if challenge.status == "published":
        return {"id": challenge.id, "status": "published"}
    if datetime.utcnow() < challenge.closes_at:
        raise HTTPException(409, "Submissions must close before publication")
    incomplete = db.query(WeeklySubmission.id).filter(
        WeeklySubmission.challenge_id == challenge_id,
        or_(WeeklySubmission.status == "pending",
            (WeeklySubmission.status == "approved") & WeeklySubmission.score.is_(None))).first()
    if incomplete:
        raise HTTPException(409, "Review all submissions and score approved answers before publishing")
    challenge.status = "published"
    challenge.published_at = datetime.utcnow()
    announce_results(db, challenge)
    db.commit()
    return {"id": challenge.id, "status": "published"}


@router.get("/forums/catalog")
def forum_catalog(user: User = Depends(get_verified_user), db: Session = Depends(get_db)):
    """All forums are discoverable, but content never accompanies catalogue entries."""
    return [{"id": f.id, "title": f.title, "subject": f.subject,
             "is_private": f.is_private,
             "accessible": can_enter_forum(user, f, db)}
            for f in db.query(Forum).filter(Forum.is_approved.is_(True))
            .order_by(Forum.created_at.desc()).limit(500).all()]

def can_access_course(item, user, db):
    from learning import can_access_classroom, can_manage_classroom
    from learning_models import Lesson, Classroom
    if item.classroom_id is not None:
        if not can_access_classroom(db, item.classroom_id, user):
            return False
        if item.lesson_id is not None:
            lesson = db.get(Lesson, item.lesson_id)
            room = db.get(Classroom, item.classroom_id)
            if not lesson or lesson.classroom_id != room.id or (not lesson.published and not can_manage_classroom(db, room, user)):
                return False
        return True
    return not item.forum_id or can_enter_forum(user, db.get(Forum, item.forum_id), db)

def serialize_item(item, include_body=True):
    return {"id": item.id, "classroom_id": item.classroom_id, "lesson_id": item.lesson_id, "kind": item.kind, "title": item.title,
            "subject": item.subject, "instructions": item.instructions,
            "topic": item.topic,
            "body": item.body if include_body else None, "published_at": item.published_at,
            "due_at": item.due_at, "duration_minutes": item.duration_minutes}

def validate_item(data, user, db):
    """Check who may publish this, where, and whether it is complete."""
    if user.role not in ("teacher", "admin", "super_admin") and not user.is_superuser:
        raise HTTPException(403, "Only teachers and admins may publish course materials")
    from learning import require_teacher, classroom_owner, validate_subject, throttle
    from learning_models import Classroom, Lesson
    require_teacher(user, db)
    throttle(db, user)
    validate_subject(db, user, data.subject)
    if data.classroom_id is not None:
        room = classroom_owner(db, data.classroom_id, user)
        db.query(Classroom.id).filter_by(id=room.id).with_for_update().one()
        if data.forum_id is not None or data.subject != room.subject:
            raise HTTPException(422, "Use the classroom subject and one audience")
        if data.lesson_id is not None and not db.query(Lesson.id).filter_by(id=data.lesson_id, classroom_id=room.id).first():
            raise HTTPException(422, "Lesson does not belong to classroom")
    elif data.lesson_id is not None:
        raise HTTPException(422, "Lesson requires classroom")
    if data.forum_id and not can_enter_forum(user, db.get(Forum, data.forum_id), db):
        raise HTTPException(403, "You need access to this forum")
    if data.kind not in ("material", "homework", "test"):
        raise HTTPException(422, "Invalid content type")
    if data.kind == "test" and not data.duration_minutes:
        raise HTTPException(422, "Timed tests require duration_minutes")
    if data.due_at and data.due_at <= data.published_at:
        raise HTTPException(422, "Deadline must follow publication")
    if not data.body.strip() and not data.file_ids:
        raise HTTPException(422, "Add a file or write the content")

def item_values(data):
    return {**data.model_dump(exclude={"file_ids"}), "topic": " ".join(data.topic.split())}

@router.post("/courses/admin/items")
def add_course_item(data: NewItem, user: User = Depends(get_verified_user),
                    db: Session = Depends(get_db)):
    from course_files import attach_files
    validate_item(data, user, db)
    values = item_values(data)
    homework = values.pop("homework").strip()
    task_files = values.pop("homework_file_ids")
    if set(data.file_ids).intersection(task_files):
        raise HTTPException(422, "Upload separate files for the material and homework")
    if homework or task_files:
        if data.kind != "material":
            raise HTTPException(422, "Homework must accompany a material")
        task = {**values, "kind": "homework", "title": "Detyrë · " + data.title[:241],
                "body": homework, "duration_minutes": None}
        values["due_at"] = None
    item = CourseItem(**values, created_by=user.id)
    db.add(item)
    db.flush()
    attach_files(db, item, data.file_ids, user)
    result = {"id": item.id}
    if homework or task_files:
        assignment = CourseItem(**task, created_by=user.id)
        db.add(assignment)
        db.flush()
        attach_files(db, assignment, task_files, user)
        result["homework_id"] = assignment.id
    db.commit()
    return result

def own_item(item_id, user, db):
    """The author changes a publication; administrators can change any."""
    from learning import require_teacher, is_admin, classroom_owner
    require_teacher(user, db)
    item = db.query(CourseItem).filter_by(id=item_id, archived=False).with_for_update().first()
    if not item or (item.created_by != user.id and not is_admin(user)):
        raise HTTPException(404, "Publication not found")
    if item.classroom_id is not None and not is_admin(user):
        classroom_owner(db, item.classroom_id, user)
    return item

@router.put("/courses/admin/items/{item_id}")
def update_course_item(item_id: int, data: ItemCreate, user: User = Depends(get_verified_user),
                       db: Session = Depends(get_db)):
    import file_storage
    from course_files import attach_files
    own_item(item_id, user, db)
    validate_item(data, user, db)
    item = own_item(item_id, user, db)  # Lock again: the checks above may commit.
    values = item_values(data)
    if db.query(CourseAttempt.id).filter_by(item_id=item.id).first():
        # Students already work on it, so the kind, the audience and the timer stay as they were.
        if any(values[field] != getattr(item, field) for field in ("kind", "classroom_id", "forum_id", "duration_minutes")):
            raise HTTPException(409, "Students have already started this")
    for field, value in values.items():
        setattr(item, field, value)
    removed = attach_files(db, item, data.file_ids, user)
    db.commit()
    for key in removed:
        file_storage.delete(key)
    return {"id": item.id}

@router.delete("/courses/admin/items/{item_id}")
def delete_course_item(item_id: int, user: User = Depends(get_verified_user), db: Session = Depends(get_db)):
    """Remove a publication. If students answered it, it is only hidden, so results are never lost."""
    import file_storage
    from learning import throttle
    from models import CourseFile
    throttle(db, user)
    item = own_item(item_id, user, db)
    if db.query(CourseAttempt.id).filter_by(item_id=item.id).first():
        item.archived = True
        db.commit()
        return {"id": item_id, "results_kept": True}
    files = db.query(CourseFile).filter_by(item_id=item.id).all()
    keys = [row.object_key for row in files]
    for row in files:
        db.delete(row)
    db.flush()
    db.delete(item)
    db.commit()
    for key in keys:
        file_storage.delete(key)
    return {"id": item_id, "results_kept": False}

@router.get("/courses/items")
def course_items(classroom_id: int | None = None, lesson_id: int | None = None, user: User = Depends(get_verified_user), db: Session = Depends(get_db)):
    require_feature(user, "material")
    now = datetime.utcnow()
    q = db.query(CourseItem).filter(CourseItem.published_at <= now, CourseItem.archived.is_(False))
    if classroom_id is not None:
        from learning import can_access_classroom
        if not can_access_classroom(db, classroom_id, user):
            raise HTTPException(404, "Classroom not found")
        q = q.filter(CourseItem.classroom_id == classroom_id)
    if lesson_id is not None:
        if classroom_id is None:
            raise HTTPException(422, "Lesson requires classroom")
        q = q.filter(CourseItem.lesson_id == lesson_id)
    visible = []
    from course_files import submission_files
    attempts = {a.item_id:a for a in db.query(CourseAttempt).filter_by(student_id=user.id).all()}
    for item in q.order_by(CourseItem.published_at.desc()).limit(300).all():
        if not can_access_course(item, user, db):
            continue
        # Teacher accounts also participate as ordinary learners. A teacher's
        # badge alone must not reveal another author's timed test before start.
        can_preview_test = is_staff(user) or item.created_by == user.id
        if item.classroom_id is not None:
            from learning import can_manage_classroom
            from learning_models import Classroom
            can_preview_test = can_manage_classroom(db, db.get(Classroom, item.classroom_id), user)
        visible.append(serialize_item(item, include_body=(item.kind != "test" or can_preview_test)))
        attempt = attempts.get(item.id)
        visible[-1]["my_attempt"] = ({"id": attempt.id, "started_at": attempt.started_at,
            "submitted_at": attempt.submitted_at, "score": attempt.score,
            "feedback": attempt.feedback, "graded_at": attempt.graded_at,
            "files": submission_files(attempt) if item.kind == "homework" else []} if attempt else None)
        if len(visible) >= 200:
            break
    from course_files import files_by_item
    files = files_by_item(db, [row["id"] for row in visible])
    for row in visible:
        # As with the text, the files of a test are shown only after the student starts it.
        row["files"] = files.get(row["id"], []) if row["body"] is not None else []
    return visible

@router.get("/courses/admin/items")
def admin_course_items(user: User = Depends(get_verified_user), db: Session = Depends(get_db)):
    if not is_teacher_or_staff(user):
        raise HTTPException(403,"Staff access required")
    q=db.query(CourseItem).filter(CourseItem.archived.is_(False))
    if not is_staff(user):
        # A teacher may manage their own content, not inspect every other
        # teacher's private assignments through the management endpoint.
        from learning import teaching_classroom_filter
        from learning_models import Classroom
        rooms = db.query(Classroom.id).filter(teaching_classroom_filter(db, user))
        q=q.filter(CourseItem.created_by == user.id, CourseItem.classroom_id.is_(None) | CourseItem.classroom_id.in_(rooms))
    from course_files import files_by_item
    from learning import is_admin
    items = q.order_by(CourseItem.id.desc()).limit(300).all()
    ids = [i.id for i in items]
    files = files_by_item(db, ids)
    started = dict(db.query(CourseAttempt.item_id, func.count(CourseAttempt.id)).filter(
        CourseAttempt.item_id.in_(ids)).group_by(CourseAttempt.item_id).all())
    return [{**serialize_item(i), "forum_id": i.forum_id, "files": files.get(i.id, []), "attempts": started.get(i.id, 0),
             "can_edit": i.created_by == user.id or is_admin(user)} for i in items]

def attempt_deadline(item, attempt):
    deadline = attempt.started_at + timedelta(minutes=item.duration_minutes)
    return min(deadline, item.due_at) if item.due_at else deadline

@router.post("/courses/items/{item_id}/start")
def start_test(item_id: int, user: User = Depends(get_verified_user), db: Session = Depends(get_db)):
    item = db.get(CourseItem, item_id)
    if not item or item.archived or item.kind != "test":
        raise HTTPException(404, "Test not found")
    require_feature(user, "test")
    if not can_access_course(item, user, db):
        raise HTTPException(403, "Not authorized for this classroom")
    now = datetime.utcnow()
    if now < item.published_at or (item.due_at and now >= item.due_at):
        raise HTTPException(409, "Test is not available")
    attempt = db.query(CourseAttempt).filter_by(item_id=item.id, student_id=user.id).first()
    if not attempt:
        attempt = CourseAttempt(item_id=item.id, student_id=user.id, started_at=now)
        db.add(attempt)
        try:
            db.commit()
        except IntegrityError:
            db.rollback()
            attempt = db.query(CourseAttempt).filter_by(item_id=item.id, student_id=user.id).one()
    from course_files import files_by_item
    deadline = attempt_deadline(item, attempt)
    running = not attempt.submitted_at and now < deadline
    return {"attempt_id": attempt.id, "started_at": attempt.started_at,
            "deadline": deadline, "server_now": now,
            "submitted": attempt.submitted_at is not None,
            "body": item.body if running else None,
            "files": files_by_item(db, [item.id]).get(item.id, []) if running else []}

# The page hands in the answer by itself when the time ends; allow for a slow connection.
SUBMISSION_GRACE = timedelta(seconds=30)

@router.post("/courses/items/{item_id}/submit")
def submit_test(item_id: int, data: ItemSubmit, user: User = Depends(get_verified_user),
                db: Session = Depends(get_db)):
    item = db.get(CourseItem, item_id)
    if not item or item.archived or item.kind not in ("test", "homework"):
        raise HTTPException(404, "Assignment not found")
    require_feature(user, "test" if item.kind == "test" else "material")
    if not can_access_course(item, user, db):
        raise HTTPException(403, "Not authorized for this classroom")
    now = datetime.utcnow()
    if item.kind == "homework":
        raise HTTPException(422, "Dorëzo detyrën si dokument PDF ose DOCX.")
    grace = SUBMISSION_GRACE
    if now < item.published_at or (item.due_at and now > item.due_at + grace):
        raise HTTPException(409, "Assignment is not open")
    attempt = db.query(CourseAttempt).filter_by(item_id=item_id, student_id=user.id).with_for_update().first()
    if item.kind == "test" and not attempt:
        raise HTTPException(409, "Start your test before submitting")
    if attempt and attempt.submitted_at:
        raise HTTPException(409, "Already submitted")
    if item.kind == "test" and now > attempt.started_at + timedelta(minutes=item.duration_minutes) + grace:
        raise HTTPException(409, "Timer expired")
    if not attempt:
        attempt = CourseAttempt(item_id=item_id, student_id=user.id, started_at=now)
        db.add(attempt)
    attempt.answers = data.answers
    attempt.submitted_at = now
    db.commit()
    return {"id": attempt.id, "submitted_at": attempt.submitted_at}
