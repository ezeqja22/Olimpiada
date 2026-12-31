"""Removing accounts without breaking the content other members rely on."""
from datetime import datetime, timedelta
import secrets

from sqlalchemy import exists, or_

from auth.utils import hash_password
from database import Base
from models import (Bookmark, Comment, Draft, Follow, ForumInvitation, ForumJoinRequest, ForumMessage,
                    ForumMembership, ForumReply, Notification, NotificationPreferences,
                    PasswordResetToken, Problem, ProblemDifficultyView, ProblemImage, TeacherApplication,
                    TeacherForumAssignment, TeacherSubject, User, UserOnlineStatus, UserSession, Vote,
                    WeeklyChallenge, ParentStudentLink)
from learning_models import Enrollment, LearningRateBucket

DELETED_USERNAME = "__deleted_user_{}__"
# Rows that only describe the account itself and may disappear with it.
PRIVATE_ROWS = (
    (ProblemDifficultyView, ProblemDifficultyView.user_id),
    (UserSession, UserSession.user_id), (NotificationPreferences, NotificationPreferences.user_id),
    (Notification, Notification.user_id), (PasswordResetToken, PasswordResetToken.user_id),
    (LearningRateBucket, LearningRateBucket.user_id),
    (ParentStudentLink, ParentStudentLink.parent_id), (ParentStudentLink, ParentStudentLink.student_id),
)
PERSONAL_ROWS = PRIVATE_ROWS + (
    (Draft, Draft.author_id), (Bookmark, Bookmark.user_id), (Follow, Follow.follower_id),
    (Follow, Follow.following_id), (UserOnlineStatus, UserOnlineStatus.user_id),
    (ForumJoinRequest, ForumJoinRequest.user_id), (ForumInvitation, ForumInvitation.invitee_id),
    (TeacherApplication, TeacherApplication.user_id), (TeacherSubject, TeacherSubject.teacher_id),
    (TeacherForumAssignment, TeacherForumAssignment.teacher_id),
)


def is_deleted_account(user):
    return user.username.startswith("__deleted_user_") or user.username.startswith("deleted-user-")


def existing_accounts(db):
    """Users without the placeholders that deleted accounts leave behind."""
    return db.query(User).filter(~User.username.startswith("__deleted_user_", autoescape=True),
                                 ~User.username.startswith("deleted-user-", autoescape=True))


def _delete_rows(rows, user_id, db):
    for model, column in rows:
        db.query(model).filter(column == user_id).delete(synchronize_session=False)


def anonymize_account(user, db):
    """Erase the person, keep their public contributions as "[deleted user]". Caller commits."""
    from models import WeeklyFile
    from weekly_files import delete_weekly_files
    _delete_rows(PERSONAL_ROWS, user.id, db)
    # Photos of handwriting are personal; the written answers and scores stay without a name.
    delete_weekly_files(db.query(WeeklyFile).filter_by(uploaded_by=user.id, purpose="answer").all(), db)
    db.query(Enrollment).filter(Enrollment.student_id == user.id).delete(synchronize_session=False)
    db.query(ForumMembership).filter(ForumMembership.user_id == user.id,
                                     ForumMembership.role != "creator").update(
        {"is_active": False}, synchronize_session=False)
    user.username = DELETED_USERNAME.format(user.id)
    user.email = f"deleted_{user.id}@example.com"
    user.password_hash = hash_password(secrets.token_urlsafe(48))
    user.bio = None
    user.student_school = None
    user.student_grade = None
    user.student_city = None
    user.profile_picture = None
    user.verification_code = None
    user.verification_expires = None
    user.reset_token = None
    user.marketing_emails = False
    user.role = "user"
    user.is_superuser = False
    user.is_active = False
    # The unverified-account cleanup must never pick up this placeholder.
    user.is_verified = True


def has_activity(user_id, db):
    """True if any table other than the account's own private rows refers to this user."""
    private_tables = {model.__tablename__ for model, _ in PRIVATE_ROWS}
    for table in Base.metadata.sorted_tables:
        if table.name in private_tables:
            continue
        columns = [column for column in table.columns
                   if any(key.target_fullname == "users.id" for key in column.foreign_keys)]
        if columns and db.query(exists().where(or_(*(column == user_id for column in columns)))).scalar():
            return True
    return False


def purge_unverified(user, db):
    """Remove a sign-up that was never confirmed. Accounts with any activity are kept."""
    if user.is_verified or has_activity(user.id, db):
        return False
    _delete_rows(PRIVATE_ROWS, user.id, db)
    db.query(User).filter(User.id == user.id).delete(synchronize_session=False)
    db.commit()
    db.expire_all()
    return True


def signup_is_stale(user, now=None):
    """The verification code ran out, so somebody else may use the email or username."""
    now = now or datetime.utcnow()
    return (not user.is_verified and (user.created_at or now) < now - timedelta(minutes=15)
            and (user.verification_expires is None or user.verification_expires < now))


def cleanup_unverified_accounts(db, older_than=timedelta(hours=24)):
    now = datetime.utcnow()
    removed = 0
    for user_id, in db.query(User.id).filter(User.is_verified.is_(False),
                                             User.created_at < now - older_than).all():
        user = db.get(User, user_id)
        if user and signup_is_stale(user, now) and purge_unverified(user, db):
            removed += 1
    return removed


def delete_problem_rows(problem, db):
    """Delete a problem with everything attached to it. Caller commits."""
    # Forum threads that only announce this problem go with it, including their replies.
    from forum_live import after_commit, publish
    rows = db.query(ForumMessage.id, ForumMessage.forum_id).filter(ForumMessage.problem_id == problem.id).all()
    messages = [row.id for row in rows]
    if messages:
        for row in rows:
            after_commit(db, publish, row.forum_id, "deleted", id=row.id)
        db.query(ForumReply).filter(ForumReply.parent_message_id.in_(messages)).delete(synchronize_session=False)
        db.query(ForumMessage).filter(ForumMessage.id.in_(messages)).delete(synchronize_session=False)
    db.query(Comment).filter(Comment.problem_id == problem.id).update(
        {"parent_comment_id": None}, synchronize_session=False)
    for model in (Comment, Vote, Bookmark, ProblemImage, ProblemDifficultyView):
        db.query(model).filter(model.problem_id == problem.id).delete(synchronize_session=False)
    db.query(Problem).filter(Problem.id == problem.id).delete(synchronize_session=False)


def used_in_weekly_challenge(problem_id, db):
    return db.query(exists().where(WeeklyChallenge.problem_id == problem_id)).scalar()


def delete_forum_rows(forum, db):
    """Delete a forum; its problems return privately to their authors as drafts. Caller commits.

    Problems used in a weekly challenge are already public, so they stay as public problems.
    """
    from fastapi import HTTPException
    from models import CourseAttempt, CourseItem
    items = [row.id for row in db.query(CourseItem.id).filter(CourseItem.forum_id == forum.id)]
    if items and db.query(CourseAttempt.id).filter(CourseAttempt.item_id.in_(items)).first():
        raise HTTPException(409, "This forum has coursework with student answers and cannot be deleted")
    for problem in db.query(Problem).filter(Problem.forum_id == forum.id).all():
        if used_in_weekly_challenge(problem.id, db):
            problem.forum_id = None
            continue
        db.add(Draft(title=problem.title, description=problem.description, subject=problem.subject,
                     level=problem.level, competition_level=problem.competition_level, year=problem.year,
                     tags=problem.tags, author_id=problem.author_id))
        delete_problem_rows(problem, db)
    db.flush()
    if items:
        db.query(CourseItem).filter(CourseItem.id.in_(items)).delete(synchronize_session=False)
    for model in (ForumReply, ForumMessage, ForumInvitation, ForumJoinRequest, UserOnlineStatus,
                  TeacherForumAssignment, ForumMembership):
        db.query(model).filter(model.forum_id == forum.id).delete(synchronize_session=False)
    db.query(type(forum)).filter(type(forum).id == forum.id).delete(synchronize_session=False)

