"""Weekly problems prepared in one JSON file: one problem for each free Monday.

The file holds the official solutions, so it is uploaded by staff and never kept in the
public repository. Problems stay hidden until their Monday, solutions until publication.
"""
from datetime import date, datetime, timedelta
from typing import Annotated, List, Literal, Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, ConfigDict, Field, StringConstraints
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from account_service import delete_problem_rows
from auth.dependencies import get_verified_user
from auth.schemas import CompetitionLevel
from database import get_db
from models import Problem, User, WeeklyChallenge, WeeklyFile, WeeklySubmission
from phase1_service import require_staff
from phase2_service import current_week_date, weekly_bounds, lock_weekly_schedule, shift_weekly_slot
from weekly_files import delete_weekly_files

router = APIRouter(prefix="/core/weekly/admin", tags=["weekly"])


def text_field(maximum):
    return Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=maximum)]


class PreparedProblem(BaseModel):
    # A misspelt key must not silently drop a week or a solution.
    model_config = ConfigDict(extra="forbid")
    title: text_field(300)
    subject: Literal["Mathematics", "Physics", "Chemistry", "Biology", "Computer Science", "Other"]
    statement: text_field(50000)
    solution: text_field(60000)
    level: text_field(100) = "Any Level"
    competition_level: Optional[CompetitionLevel] = None
    year: Optional[int] = Field(default=None, ge=1900, le=2100)
    tags: Optional[str] = Field(default=None, max_length=300)
    week: Optional[date] = None


class WeeklyInsert(PreparedProblem):
    week: date = Field(...)
    expected_shift_count: Optional[int] = Field(default=None, ge=0)


class PreparedFile(BaseModel):
    model_config = ConfigDict(extra="forbid")
    problems: List[PreparedProblem] = Field(min_length=1, max_length=104)
    preview: bool = True


def same_title(title):
    return " ".join(title.split()).casefold()


def plan_weeks(problems, db, now):
    """Pair each new problem with a Monday. Returns the plan and the titles already used."""
    taken = {row.week_date for row in db.query(WeeklyChallenge.week_date)}
    used = {same_title(row.title) for row in db.query(Problem.title).join(
        WeeklyChallenge, WeeklyChallenge.problem_id == Problem.id)}
    fresh, skipped = [], []
    for problem in problems:
        key = same_title(problem.title)
        if key in used:
            skipped.append(problem.title)
            continue
        used.add(key)
        fresh.append(problem)

    for problem in fresh:
        if problem.week is None:
            continue
        label = f"“{problem.title}”: {problem.week.isoformat()}"
        if problem.week.weekday() != 0:
            raise HTTPException(422, f"{label} nuk është e hënë.")
        if weekly_bounds(problem.week)[0] <= now:
            raise HTTPException(422, f"{label} ka kaluar.")
        if problem.week.isoformat() in taken:
            raise HTTPException(409, f"{label} ka tashmë një problem.")
        taken.add(problem.week.isoformat())

    plan, monday = [], current_week_date()
    for problem in fresh:
        week = problem.week
        if week is None:
            while monday.isoformat() in taken or weekly_bounds(monday)[0] <= now:
                monday += timedelta(days=7)
            week = monday
            taken.add(week.isoformat())
        plan.append((week, problem))
    return sorted(plan, key=lambda pair: pair[0]), skipped


def add_prepared_week(db, prepared, week, author_id):
    start, close = weekly_bounds(week)
    problem = Problem(title=prepared.title, description=prepared.statement, tags=prepared.tags,
                      subject=prepared.subject, level=prepared.level,
                      competition_level=prepared.competition_level, year=prepared.year,
                      author_id=author_id, created_at=start, updated_at=start)
    db.add(problem)
    db.flush()
    challenge = WeeklyChallenge(week_date=week.isoformat(), problem_id=problem.id,
                                starts_at=start, closes_at=close, official_solution=prepared.solution,
                                status="scheduled", created_by=author_id, from_file=True)
    db.add(challenge)
    return challenge


@router.post("/insert")
def insert_prepared_week(data: WeeklyInsert, user: User = Depends(get_verified_user),
                         db: Session = Depends(get_db)):
    """Create a new, hidden problem on a chosen Monday and move only its occupied chain."""
    require_staff(user)
    lock_weekly_schedule(db)
    used = {same_title(row.title) for row in db.query(Problem.title).join(
        WeeklyChallenge, WeeklyChallenge.problem_id == Problem.id)}
    if same_title(data.title) in used:
        raise HTTPException(409, "Një problem me këtë titull është tashmë në plan.")
    try:
        shifted = shift_weekly_slot(db, data.week, data.expected_shift_count)
        challenge = add_prepared_week(db, data, data.week, user.id)
        db.flush()
        challenge_id = challenge.id
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, "Plani ka ndryshuar. Ringarko javët dhe provo përsëri.")
    return {"id": challenge_id, "week_date": data.week.isoformat(), "shifted": shifted}


@router.post("/import")
def import_problems(data: PreparedFile, user: User = Depends(get_verified_user), db: Session = Depends(get_db)):
    """Preview or schedule a prepared file. Either every new problem is scheduled or none is."""
    require_staff(user)
    if not data.preview:
        lock_weekly_schedule(db)
    plan, skipped = plan_weeks(data.problems, db, datetime.utcnow())
    if not data.preview:
        try:
            for week, prepared in plan:
                add_prepared_week(db, prepared, week, user.id)
            db.commit()
        except IntegrityError:
            db.rollback()
            raise HTTPException(409, "Një nga javët u zu ndërkohë. Ngarko skedarin përsëri.")
    return {"scheduled": not data.preview, "skipped": skipped,
            "weeks": [{"week_date": week.isoformat(), "title": prepared.title, "subject": prepared.subject}
                      for week, prepared in plan]}


@router.delete("/{challenge_id}")
def unschedule_week(challenge_id: int, user: User = Depends(get_verified_user), db: Session = Depends(get_db)):
    """Free a week that has not opened. A problem that came from the file goes with it, still unseen."""
    require_staff(user)
    lock_weekly_schedule(db)
    challenge = db.query(WeeklyChallenge).filter_by(id=challenge_id).with_for_update().first()
    if not challenge:
        raise HTTPException(404, "Java nuk u gjet.")
    if challenge.starts_at <= datetime.utcnow() or db.query(WeeklySubmission.id).filter_by(
            challenge_id=challenge.id).first():
        raise HTTPException(409, "Kjo javë është hapur dhe nuk hiqet më.")
    problem = db.get(Problem, challenge.problem_id) if challenge.from_file else None
    delete_weekly_files(db.query(WeeklyFile).filter_by(challenge_id=challenge.id).all(), db)
    db.flush()
    db.delete(challenge)
    db.flush()
    if problem and not db.query(WeeklyChallenge.id).filter_by(problem_id=problem.id).first():
        delete_problem_rows(problem, db)
    db.commit()
    return {"removed": challenge_id}
