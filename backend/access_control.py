"""One place that decides who may read forum content and who may moderate whom."""
from datetime import datetime

from fastapi import HTTPException
from sqlalchemy import and_, or_, select

from account_service import is_deleted_account
from models import Forum, ForumMembership, Problem, User, WeeklyChallenge
from phase1_service import is_staff, is_super_admin, is_forum_admin
from phase2_service import can_enter_forum


def upcoming_weekly_problems():
    """Problems chosen for a weekly challenge that has not opened yet."""
    return select(WeeklyChallenge.problem_id).where(WeeklyChallenge.starts_at > datetime.utcnow())


def require_open_discussion(problem, db):
    """Answers are scored, so nobody may post one under the problem while its week is open."""
    now = datetime.utcnow()
    if db.query(WeeklyChallenge.id).filter(WeeklyChallenge.problem_id == problem.id,
                                           WeeklyChallenge.starts_at <= now,
                                           WeeklyChallenge.closes_at > now).first():
        raise HTTPException(status_code=409, detail="Ky është problemi i javës. Komentet hapen kur mbyllen dërgimet.")


def public_problems_filter():
    """Problems for the feed and search: outside forums, not waiting for their challenge week."""
    return and_(Problem.forum_id.is_(None), Problem.id.not_in(upcoming_weekly_problems()))


def can_view_problem(user, problem, db):
    """Forum problems follow the forum's own access rules; authors keep their own work."""
    if problem.author_id == user.id:
        return True
    if not is_staff(user) and db.query(WeeklyChallenge.id).filter(
            WeeklyChallenge.problem_id == problem.id,
            WeeklyChallenge.starts_at > datetime.utcnow()).first():
        return False
    if problem.forum_id is None:
        return True
    return can_enter_forum(user, db.get(Forum, problem.forum_id), db)


def get_visible_problem(problem_id, user, db):
    problem = db.get(Problem, problem_id)
    if not problem:
        raise HTTPException(status_code=404, detail="Problem not found")
    if not can_view_problem(user, problem, db):
        raise HTTPException(status_code=403, detail="Access denied: Not a member of this forum"
                            if problem.forum_id else "This problem opens with its weekly challenge")
    return problem


def visible_problems_filter(user):
    """SQL counterpart of can_view_problem, for lists."""
    membership = select(ForumMembership.forum_id).where(ForumMembership.user_id == user.id)
    banned = membership.where(ForumMembership.is_banned.is_(True))
    if is_forum_admin(user):
        forums = select(Forum.id)
    elif is_staff(user):
        forums = select(Forum.id).where(Forum.id.not_in(banned))
    else:
        joined = membership.where(ForumMembership.is_active.is_(True))
        forums = select(Forum.id).where(
            Forum.id.not_in(banned),
            or_(Forum.creator_id == user.id,
                and_(Forum.is_approved.is_(True),
                     or_(Forum.is_private.is_(False), Forum.id.in_(joined)))))
    readable = or_(Problem.forum_id.is_(None), Problem.forum_id.in_(forums))
    if not is_staff(user):
        readable = and_(readable, Problem.id.not_in(upcoming_weekly_problems()))
    return or_(Problem.author_id == user.id, readable)


def role_rank(user):
    if is_super_admin(user):
        return 3
    return {"admin": 2, "moderator": 1, "reviewer": 1}.get(user.role, 0)


def moderation_target(user_id, actor, db):
    """Load the member to be moderated, refusing peers, superiors and oneself."""
    target = db.get(User, user_id)
    if not target or is_deleted_account(target):
        raise HTTPException(status_code=404, detail="User not found")
    if target.id == actor.id:
        raise HTTPException(status_code=403, detail="You cannot moderate your own account")
    if role_rank(target) >= role_rank(actor):
        raise HTTPException(status_code=403, detail="You cannot moderate an account with an equal or higher role")
    return target
