"""Private, deduplicated reader evidence and batched difficulty estimates."""
from sqlalchemy import case, func, literal, or_, select, union_all
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.dialects.sqlite import insert as sqlite_insert

from difficulty_rating import calculate_difficulty
from models import Comment, Problem, ProblemDifficultyView, User, WeeklyChallenge, WeeklySubmission

LEARNER_ROLES = ("student", "user")


def record_difficulty_view(db, problem, user):
    """Called by the existing authenticated view endpoint, after access control.

    The legacy counter is unchanged. The composite primary key and conflict-safe
    insertion guarantee one rating view per account even with concurrent clicks.
    """
    if (user.id == problem.author_id or user.role not in LEARNER_ROLES
            or user.is_superuser or not user.is_active or not user.is_verified or user.is_banned):
        return
    table = ProblemDifficultyView.__table__
    insert = pg_insert if db.get_bind().dialect.name == "postgresql" else sqlite_insert
    db.execute(insert(table).values(problem_id=problem.id, user_id=user.id)
               .on_conflict_do_nothing(index_elements=["problem_id", "user_id"]))


def difficulty_for_problems(db, problems):
    """Aggregate the entire requested page in one SQL statement, never per card.

    Existing top-level discussion participation is an attempt *proxy*; only
    accepted solutions count as solved. Correct replies are included, but ordinary
    replies are not treated as attempts. Published weekly submissions are also
    evidence: all are attempts, and an approved full-score answer is a solve.
    Historical comments/submissions imply a view, not a fabricated click count.
    """
    if not problems:
        return {}
    ids = [problem.id for problem in problems]
    views = select(
        ProblemDifficultyView.problem_id.label("problem_id"),
        ProblemDifficultyView.user_id.label("learner_id"),
        literal(0).label("attempted"), literal(0).label("solved"),
    ).where(ProblemDifficultyView.problem_id.in_(ids))

    comments = select(
        Comment.problem_id.label("problem_id"), Comment.author_id.label("learner_id"),
        literal(1).label("attempted"),
        case((Comment.is_solution.is_(True), 1), else_=0).label("solved"),
    ).where(
        Comment.problem_id.in_(ids),
        Comment.author_id.is_not(None),
        or_(Comment.parent_comment_id.is_(None), Comment.is_solution.is_(True)),
    )

    weekly = select(
        WeeklyChallenge.problem_id.label("problem_id"),
        WeeklySubmission.student_id.label("learner_id"),
        literal(1).label("attempted"),
        case(((WeeklySubmission.status == "approved") & (WeeklySubmission.score == 10), 1),
             else_=0).label("solved"),
    ).join(WeeklyChallenge, WeeklyChallenge.id == WeeklySubmission.challenge_id).where(
        WeeklyChallenge.problem_id.in_(ids), WeeklyChallenge.status == "published",
    )

    evidence = union_all(views, comments, weekly).subquery()
    # Reject author, staff, teachers, banned/deactivated and unverified accounts.
    # MAX enforces one attempt/solve per account across every evidence source.
    learners = (select(evidence.c.problem_id, evidence.c.learner_id,
                       func.max(evidence.c.attempted).label("attempted"),
                       func.max(evidence.c.solved).label("solved"))
                .join(Problem, Problem.id == evidence.c.problem_id)
                .join(User, User.id == evidence.c.learner_id)
                .where(
                    or_(Problem.author_id.is_(None), Problem.author_id != User.id),
                    User.role.in_(LEARNER_ROLES),
                    User.is_active.is_(True), User.is_verified.is_(True),
                    User.is_superuser.is_not(True), User.is_banned.is_not(True),
                )
                .group_by(evidence.c.problem_id, evidence.c.learner_id)
                .subquery())

    counts = {pid: (v, a, s) for pid, v, a, s in db.execute(
        select(learners.c.problem_id, func.count(), func.sum(learners.c.attempted),
               func.sum(learners.c.solved)).group_by(learners.c.problem_id)
    )}
    return {
        problem.id: calculate_difficulty(problem.competition_level, *counts.get(problem.id, (0, 0, 0)))
        for problem in problems
    }
