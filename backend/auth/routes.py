from datetime import datetime, timedelta
import hashlib
import logging
import os
import re
import secrets
import time
from typing import List, Optional

from fastapi import APIRouter, BackgroundTasks, Body, Depends, File, Form, HTTPException, Query, UploadFile
from sqlalchemy import and_, case, func, or_
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, contains_eager, joinedload, selectinload

from access_control import get_visible_problem, public_problems_filter, require_open_discussion, visible_problems_filter
from account_service import (
    anonymize_account, delete_forum_rows, delete_problem_rows, purge_unverified,
    signup_is_stale, used_in_weekly_challenge
)
from auth.account_security import (
    ban_expires_at, check_one_time_code, lift_expired_ban, revoke_sessions, validate_new_password
)
from auth.dependencies import get_current_user, get_verified_user
from auth.schemas import (
    RegisterRequest, LoginRequest, TokenResponse, UserOut, UserUpdate, FollowUser, EducationDetails,
    PasswordVerifyRequest, PasswordChangeRequest, ForgotPasswordRequest,
    ResetPasswordRequest, EmailRequest, VerifyEmailRequest, VerificationCodeRequest,
    ProblemCreate, ProblemResponse, CompetitionLevel, CommentCreate,
    CommentResponse, ThreadedCommentResponse, VoteCreate, VoteResponse,
    VoteStatusResponse, NotificationPreferencesCreate,
    NotificationPreferencesResponse, NotificationResponse,
    ForumCreate, ForumPreview, ForumUpdate, Forum as ForumSchema, PublicUser,
    ForumMembership as ForumMembershipSchema, ForumMessageCreate,
    ForumMessage as ForumMessageSchema, ForumInvitationCreate,
    ForumInvitation as ForumInvitationSchema,
    ForumJoinRequest as ForumJoinRequestSchema, DraftCreate, DraftUpdate,
    DraftResponse, ForumReplyCreate, ForumReply as ForumReplySchema,
    ReportBase, CommentReport, MessageReport, UserReport
)
from auth.utils import hash_password, verify_password, create_jwt
from database import get_db
from email_service import email_service, public_site_url
from family_service import attach_new_account, deliver_first_invitations, prepare_invitation
from learning import throttle
from models import (
    User, Problem, Comment, Vote, Bookmark, Follow, ProblemImage,
    Notification, NotificationPreferences, Forum, ForumMembership,
    ForumMessage, ForumInvitation, ForumJoinRequest, Draft,
    UserOnlineStatus, ForumReply, SiteReport, PasswordResetToken, WeeklyChallenge, WeeklyFile
)
from notification_service import notify_later
from phase1_service import is_staff, is_super_admin
from phase2_service import can_enter_forum, is_teacher_or_staff
from settings_service import get_settings_service

logger = logging.getLogger(__name__)

MAX_IMAGE_BYTES = 5 * 1024 * 1024
MAX_TITLE_LENGTH = 300


# ------------------------------
# Validation
# ------------------------------
def limit_length(value, maximum: int, label: str):
    if value and len(value) > maximum:
        raise HTTPException(status_code=400, detail=f"{label} is too long. The limit is {maximum} characters")


def require_text(value, label: str):
    if not (value or "").strip():
        raise HTTPException(status_code=400, detail=f"{label} is required")


def validate_problem(problem, db: Session):
    require_text(problem.title, "Title")
    require_text(problem.description, "Description")
    limit_length(problem.title, MAX_TITLE_LENGTH, "Title")
    limit_length(problem.description, get_settings_service(db).get_int("max_problem_length", 50000), "Description")


def validate_comment(comment, db: Session):
    if not comment.images:
        require_text(comment.text, "Comment")
    limit_length(comment.text, get_settings_service(db).get_int("max_comment_length", 5000), "Comment")


def validate_message(content: str, db: Session, allow_empty: bool = False):
    if not allow_empty:
        require_text(content, "Message")
    limit_length(content, get_settings_service(db).get_int("max_comment_length", 5000), "Message")


def validate_forum(forum, db: Session):
    if forum.title is not None:
        require_text(forum.title, "Title")
        limit_length(forum.title, MAX_TITLE_LENGTH, "Title")
    limit_length(forum.description, get_settings_service(db).get_int("max_forum_description_length", 10000),
                 "Description")
    if len([tag for tag in (forum.tags or "").split(",") if tag.strip()]) > 5:
        raise HTTPException(status_code=400, detail="Maximum 5 tags allowed")


def require_image(file: UploadFile):
    if not (file.content_type or "").startswith("image/"):
        raise HTTPException(status_code=400, detail="File must be an image")
    if file.size is not None and file.size > MAX_IMAGE_BYTES:
        raise HTTPException(status_code=400, detail="File is too large. Maximum size is 5MB")


def clean_username(value: str) -> str:
    username = value.strip()
    # The username is part of the profile address, and the prefix marks deleted accounts.
    if len(username) < 2 or re.search(r"[/\\?#%<>@\x00-\x1f]", username) or username.startswith("__deleted_user"):
        raise HTTPException(status_code=400, detail="This username is not allowed. Use letters, numbers, dots or dashes")
    return username


# ------------------------------
# Accounts
# ------------------------------
def find_user_by_email(email: str, db: Session) -> Optional[User]:
    """Match the exact address first, then ignore upper and lower case."""
    address = (email or "").strip()
    return (db.query(User).filter(User.email == address).first()
            or db.query(User).filter(func.lower(User.email) == address.lower()).order_by(User.id).first())


def find_user_by_username(username: str, db: Session) -> Optional[User]:
    return db.query(User).filter(func.lower(User.username) == username.lower()).first()


def require_current_password(user: User, password: str, db: Session, message: str):
    """Check the password, slowing down anyone who guesses it from an open session."""
    throttle(db, user, "verify_password", 10, 15 * 60)
    if not verify_password(password, user.password_hash):
        raise HTTPException(status_code=400, detail=message)


def hash_reset_token(token: str) -> str:
    """Only the hash is stored, so a database copy cannot be used to reset passwords."""
    return hashlib.sha256(token.encode()).hexdigest()


# ------------------------------
# Response building
# ------------------------------
def iso(value: Optional[datetime]) -> Optional[str]:
    return value.isoformat() if value else None


def page_count(total: int, limit: int) -> int:
    return max(1, (total + limit - 1) // limit)


def problem_cards(problems: List[Problem], db: Session) -> List[dict]:
    """Serialize problems, loading all authors and comment counts in two queries."""
    if not problems:
        return []
    authors = {user.id: user for user in db.query(User).filter(
        User.id.in_({problem.author_id for problem in problems}))}
    comments = dict(db.query(Comment.problem_id, func.count(Comment.id)).filter(
        Comment.problem_id.in_({problem.id for problem in problems})).group_by(Comment.problem_id).all())

    def card(problem):
        author = authors.get(problem.author_id)
        return {
            "id": problem.id,
            "title": problem.title,
            "description": problem.description,
            "tags": problem.tags,
            "subject": problem.subject,
            "level": problem.level,
            "competition_level": problem.competition_level,
            "year": problem.year,
            "view_count": problem.view_count or 0,
            "author_id": problem.author_id,
            "forum_id": problem.forum_id,
            "comment_count": comments.get(problem.id, 0),
            "created_at": iso(problem.created_at),
            "updated_at": iso(problem.updated_at),
            "author": {
                "id": author.id,
                "username": author.username,
                "profile_picture": author.profile_picture
            } if author else None
        }
    return [card(problem) for problem in problems]


def problem_card(problem: Problem, db: Session) -> dict:
    return problem_cards([problem], db)[0]


def vote_summary(problem_ids: List[int], user: User, db: Session) -> dict:
    """Vote counts and the member's own vote, for several problems in one query."""
    result = {problem_id: {"like_count": 0, "dislike_count": 0, "user_vote": None} for problem_id in problem_ids}
    rows = db.query(
        Vote.problem_id, Vote.vote_type, func.count(Vote.id),
        func.sum(case((Vote.user_id == user.id, 1), else_=0))
    ).filter(Vote.problem_id.in_(result)).group_by(Vote.problem_id, Vote.vote_type)
    for problem_id, vote_type, count, own in rows:
        result[problem_id]["like_count" if vote_type == "like" else "dislike_count"] += count
        if own:
            result[problem_id]["user_vote"] = vote_type
    return result


def user_search(q: str, db: Session):
    return db.query(User).filter(
        User.username.ilike(f"%{q.strip()}%"),
        User.is_verified.is_(True),
        User.is_active.is_(True)
    ).order_by(User.username)


def user_cards(users: List[User], viewer: User, db: Session) -> List[dict]:
    ids = [user.id for user in users]
    followers = dict(db.query(Follow.following_id, func.count(Follow.id)).filter(
        Follow.following_id.in_(ids)).group_by(Follow.following_id).all())
    followed = {row.following_id for row in db.query(Follow.following_id).filter(
        Follow.follower_id == viewer.id, Follow.following_id.in_(ids))}
    return [
        {
            "id": user.id,
            "username": user.username,
            "bio": user.bio,
            "profile_picture": user.profile_picture,
            "follower_count": followers.get(user.id, 0),
            "is_following": user.id in followed
        }
        for user in users
    ]


def problem_search(q: str, db: Session):
    """Public problems that contain the text, newest first"""
    query = db.query(Problem).filter(public_problems_filter())
    if q.strip():
        pattern = f"%{q.strip()}%"
        query = query.filter(or_(
            Problem.title.ilike(pattern), Problem.description.ilike(pattern), Problem.tags.ilike(pattern)))
    return query.order_by(Problem.created_at.desc(), Problem.id.desc())


# ------------------------------
# Forum access
# ------------------------------
def get_forum_or_404(forum_id: int, db: Session) -> Forum:
    forum = db.get(Forum, forum_id)
    if not forum:
        raise HTTPException(status_code=404, detail="Forum not found")
    return forum


def get_readable_forum(forum_id: int, user: User, db: Session,
                       message: str = "Access denied to private forum") -> Forum:
    """Load a forum the member may read, with a clear reason when they may not."""
    forum = get_forum_or_404(forum_id, db)
    if can_enter_forum(user, forum, db):
        return forum
    banned = db.query(ForumMembership.id).filter(
        ForumMembership.forum_id == forum_id,
        ForumMembership.user_id == user.id,
        ForumMembership.is_banned.is_(True)
    ).first()
    if banned:
        raise HTTPException(status_code=403, detail="You are banned from this forum")
    if not forum.is_approved:
        raise HTTPException(status_code=403, detail="This forum is waiting for approval")
    raise HTTPException(status_code=403, detail=message)


def require_forum_member(forum_id: int, user: User, db: Session,
                         message: str = "Not a member of this forum") -> Forum:
    """Taking part needs an active membership. Site staff may always take part."""
    forum = get_forum_or_404(forum_id, db)
    if is_staff(user) and can_enter_forum(user, forum, db):
        return forum
    member = db.query(ForumMembership.id).filter(
        ForumMembership.forum_id == forum_id,
        ForumMembership.user_id == user.id,
        ForumMembership.is_active.is_(True),
        ForumMembership.is_banned.is_not(True)
    ).first()
    if not member:
        raise HTTPException(status_code=403, detail=message)
    return forum


def get_managed_forum(forum_id: int, user: User, db: Session, message: str) -> Forum:
    """Load a forum that the member runs, as its creator or as site staff."""
    forum = get_forum_or_404(forum_id, db)
    if forum.creator_id != user.id and not is_staff(user):
        raise HTTPException(status_code=403, detail=message)
    return forum


def get_pending_join_request(forum_id: int, request_id: int, db: Session) -> ForumJoinRequest:
    join_request = db.query(ForumJoinRequest).filter(
        ForumJoinRequest.id == request_id,
        ForumJoinRequest.forum_id == forum_id,
        ForumJoinRequest.status == "pending"
    ).first()
    if not join_request:
        raise HTTPException(status_code=404, detail="Join request not found or already processed")
    return join_request


def add_forum_member(forum: Forum, user_id: int, db: Session) -> bool:
    """Add a member, or bring back one who left. False if they are already in. Caller commits."""
    membership = db.query(ForumMembership).filter(
        ForumMembership.forum_id == forum.id, ForumMembership.user_id == user_id).first()
    if membership and membership.is_banned:
        raise HTTPException(status_code=403, detail="This member is banned from the forum")
    if membership and membership.is_active:
        return False
    member_count = db.query(ForumMembership).filter(
        ForumMembership.forum_id == forum.id, ForumMembership.is_active.is_(True)).count()
    if forum.max_members and member_count >= forum.max_members:
        raise HTTPException(status_code=400, detail="Forum is full")
    if membership:
        # Coming back does not restore an old moderator role.
        membership.is_active = True
        membership.role = "member"
        membership.joined_at = datetime.utcnow()
    else:
        db.add(ForumMembership(forum_id=forum.id, user_id=user_id, role="member"))
    return True


def describe_forums(forums: List[Forum], user: User, db: Session) -> List[ForumSchema]:
    """Add member counts and the member's own status, in three queries for the whole list."""
    ids = [forum.id for forum in forums]
    counts = dict(db.query(ForumMembership.forum_id, func.count(ForumMembership.id)).filter(
        ForumMembership.forum_id.in_(ids), ForumMembership.is_active.is_(True)
    ).group_by(ForumMembership.forum_id).all())
    roles = dict(db.query(ForumMembership.forum_id, ForumMembership.role).filter(
        ForumMembership.forum_id.in_(ids), ForumMembership.user_id == user.id,
        ForumMembership.is_active.is_(True)).all())
    pending = {row.forum_id for row in db.query(ForumJoinRequest.forum_id).filter(
        ForumJoinRequest.forum_id.in_(ids), ForumJoinRequest.user_id == user.id,
        ForumJoinRequest.status == "pending")}
    result = []
    for forum in forums:
        item = ForumSchema.model_validate(forum)
        item.member_count = counts.get(forum.id, 0)
        item.is_member = forum.id in roles
        item.user_role = roles.get(forum.id)
        item.has_pending_request = forum.id in pending
        result.append(item)
    return result


def add_chat_previews(forums: List[ForumSchema], user: User, db: Session) -> List[ForumSchema]:
    """Add the newest message and how many messages the member has not seen, in two queries.

    A member has seen a forum until the last sign that they had it open (or until they joined).
    """
    ids = [forum.id for forum in forums]
    newest = db.query(func.max(ForumMessage.id)).filter(
        ForumMessage.forum_id.in_(ids)).group_by(ForumMessage.forum_id)
    previews = {message.forum_id: ForumPreview(
        author=message.author.username, message_type=message.message_type or "text", created_at=message.created_at,
        text="" if message.message_type in ("image", "problem") else " ".join(message.content.split())[:140])
        for message in db.query(ForumMessage).options(selectinload(ForumMessage.author)).filter(
            ForumMessage.id.in_(newest.scalar_subquery()))}
    seen_until = func.coalesce(UserOnlineStatus.last_heartbeat, ForumMembership.joined_at)
    unread = dict(db.query(ForumMessage.forum_id, func.count(ForumMessage.id)).join(
        ForumMembership, and_(ForumMembership.forum_id == ForumMessage.forum_id,
                              ForumMembership.user_id == user.id, ForumMembership.is_active.is_(True))
    ).outerjoin(
        UserOnlineStatus, and_(UserOnlineStatus.forum_id == ForumMessage.forum_id,
                               UserOnlineStatus.user_id == user.id)
    ).filter(
        ForumMessage.forum_id.in_(ids), ForumMessage.author_id != user.id, ForumMessage.created_at > seen_until
    ).group_by(ForumMessage.forum_id).all())
    for forum in forums:
        forum.last_message = previews.get(forum.id)
        forum.unread_count = unread.get(forum.id, 0)
    return forums


def remove_forum(forum: Forum, actor: User, background: BackgroundTasks, db: Session):
    """Delete a forum, commit, and tell its other members."""
    member_ids = [row.user_id for row in db.query(ForumMembership.user_id).filter(
        ForumMembership.forum_id == forum.id, ForumMembership.is_active.is_(True))]
    title, actor_name, actor_id = forum.title, actor.username, actor.id
    delete_forum_rows(forum, db)
    db.commit()
    for user_id in member_ids:
        if user_id != actor_id:
            notify_later(background, db, "send_forum_deleted_notification", user_id=user_id,
                         forum_title=title, creator_username=actor_name)


# ------------------------------
# Forum Permission Check Function
# ------------------------------
def check_forum_permission(db: Session, forum_id: int, user_id: int, required_permission: str):
    """Check if user has required permission in forum"""

    # Check if user is a site admin/moderator
    user = db.query(User).filter(User.id == user_id).first()
    if is_staff(user):
        return True

    # Check forum membership
    membership = db.query(ForumMembership).filter(
        ForumMembership.forum_id == forum_id,
        ForumMembership.user_id == user_id,
        ForumMembership.is_active == True
    ).first()

    if not membership:
        return False

    # Permission hierarchy
    if membership.role == 'creator':
        return True
    elif membership.role == 'moderator':
        return required_permission in ['moderate', 'pin', 'kick']
    elif membership.role == 'helper':
        return required_permission in ['pin']
    else:
        return False


router = APIRouter()

# Signed upload signature generator for Cloudinary
@router.get("/cloudinary/signature")
def get_cloudinary_signature(
    _current_user: User = Depends(get_verified_user),
):
    """Sign uploads for the server-configured signed comments preset."""
    cloud_name = os.getenv("CLOUDINARY_CLOUD_NAME")
    api_key = os.getenv("CLOUDINARY_API_KEY")
    api_secret = os.getenv("CLOUDINARY_API_SECRET")
    upload_preset = os.getenv("CLOUDINARY_UPLOAD_PRESET")
    if not (cloud_name and api_key and api_secret):
        raise HTTPException(status_code=500, detail="Cloudinary credentials not configured")
    if not upload_preset:
        raise HTTPException(status_code=500, detail="Cloudinary upload preset not configured")

    timestamp = int(time.time())
    folder = "comments"

    # Build the string to sign (alphabetically by parameter name)
    params = {
        "folder": folder,
        "timestamp": timestamp,
        "upload_preset": upload_preset,
    }
    to_sign = "&".join(f"{key}={params[key]}" for key in sorted(params)) + api_secret

    signature = hashlib.sha1(to_sign.encode("utf-8")).hexdigest()

    return {
        "cloud_name": cloud_name,
        "api_key": api_key,
        "timestamp": timestamp,
        "signature": signature,
        "folder": folder,
        "upload_preset": upload_preset,
    }

# Backend upload for comment images (signed via server)
@router.post("/problems/{problem_id}/comment-images")
def upload_comment_image(
    problem_id: int,
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_verified_user)
):
    """Upload a comment image to Cloudinary via backend and return its URL."""
    from cloudinary_service import cloudinary_service

    if not cloudinary_service.is_configured():
        raise HTTPException(status_code=500, detail="Image service not configured")

    get_visible_problem(problem_id, current_user, db)
    require_image(file)

    url = cloudinary_service.upload_image(file, folder=f"comment_images/problem_{problem_id}")
    if not url:
        raise HTTPException(status_code=500, detail="Failed to upload image")

    return {"url": url}


@router.get("/problems/trending")
def get_trending_problems(
    page: int = Query(1, ge=1),
    limit: int = Query(10, ge=1, le=50),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_verified_user)
):
    """Get public problems by engagement: comments x2, votes x1, bookmarks x1.5, views x0.3"""
    def total(model):
        # Counted separately: joining the three tables would multiply the rows.
        return (db.query(func.count(model.id)).filter(model.problem_id == Problem.id)
                .correlate(Problem).scalar_subquery())

    score = (total(Comment) * 2 + total(Vote) + total(Bookmark) * 1.5
             + func.coalesce(Problem.view_count, 0) * 0.3)
    query = db.query(Problem, score.label("engagement_score")).filter(public_problems_filter())
    rows = query.order_by(score.desc(), Problem.created_at.desc(), Problem.id.desc()).offset(
        (page - 1) * limit).limit(limit).all()

    problems = problem_cards([problem for problem, _ in rows], db)
    for card, (_, engagement_score) in zip(problems, rows):
        card["engagement_score"] = float(engagement_score)
    total_problems = db.query(Problem).filter(public_problems_filter()).count()

    return {
        "problems": problems,
        "total_problems": total_problems,
        "page": page,
        "limit": limit,
        "total_pages": page_count(total_problems, limit)
    }

@router.post("/register")
def register(req: RegisterRequest, db: Session = Depends(get_db)):
    if not get_settings_service(db).get_boolean("registration_enabled", True):
        raise HTTPException(status_code=403, detail="Registration is currently closed")

    if req.parent_email and req.parent_email.strip().lower() == req.email.strip().lower():
        raise HTTPException(422, "Enter your parent's email, not your own")

    username = clean_username(req.username)
    validate_new_password(req.password, db)

    # An unconfirmed sign-up must not block an email or username forever.
    for holder in (find_user_by_email(req.email, db), find_user_by_username(username, db)):
        if holder and signup_is_stale(holder):
            purge_unverified(holder, db)

    holder = find_user_by_email(req.email, db)
    if holder:
        if not holder.is_verified:
            raise HTTPException(
                status_code=400,
                detail="This email is waiting for verification. Enter the code we sent, or try again in 15 minutes."
            )
        raise HTTPException(status_code=400, detail="Email already registered")
    if find_user_by_username(username, db):
        raise HTTPException(status_code=400, detail="Username already taken")

    verification_code = email_service.generate_verification_code()
    user = User(
        username=username,
        email=req.email,
        password_hash=hash_password(req.password),
        is_verified=False,
        verification_code=verification_code,
        verification_expires=email_service.get_verification_expiry(),
        marketing_emails=req.marketing_emails,
        role="student",  # The only public sign-up role. Teacher access requires staff approval.
        student_school=req.student_school,
        student_grade=req.student_grade,
        student_city=req.student_city,
    )
    db.add(user)
    try:
        db.flush()
    except IntegrityError:
        db.rollback()
        raise HTTPException(status_code=400, detail="Email or username already taken")
    db.add(NotificationPreferences(
        user_id=user.id,
        email_likes=req.email_notifications,
        email_comments=req.email_notifications,
        email_follows=req.email_notifications,
        email_marketing=req.marketing_emails,
        in_app_likes=True,
        in_app_comments=True,
        in_app_follows=True
    ))
    if req.parent_email:
        prepare_invitation(db, user, req.parent_email)
    db.commit()

    # Send the email after committing, so a slow mail server does not hold the transaction.
    sent = email_service.send_verification_email(req.email, username, verification_code)
    access_token = create_jwt(user.id, db)

    return {
        "message": (
            "Registration successful! Please check your email for verification code." if sent else
            "Registration successful, but the verification email could not be sent. Please request a new verification code."
        ),
        "email_sent": sent,
        "email": req.email,
        "username": username,
        "access_token": access_token,
        "token_type": "bearer"
    }

@router.post("/login", response_model=TokenResponse)
def login(req: LoginRequest, db: Session = Depends(get_db)):
    settings = get_settings_service(db)
    user = find_user_by_email(req.email, db)
    now = datetime.utcnow()

    if user and user.locked_until and user.locked_until > now:
        minutes = int((user.locked_until - now).total_seconds() // 60) + 1
        raise HTTPException(
            status_code=423,
            detail=f"Account locked due to too many failed login attempts. Try again in {minutes} minutes."
        )

    password_ok = bool(user) and verify_password(req.password, user.password_hash)
    if user and not password_ok:
        security = settings.get_security_settings()
        user.login_attempts = (user.login_attempts or 0) + 1
        if user.login_attempts >= max(1, security["max_login_attempts"]):
            user.locked_until = now + timedelta(minutes=max(1, security["lockout_duration_minutes"]))
            user.login_attempts = 0
        db.commit()

    # During maintenance only staff may sign in. Nobody else learns whether the account exists.
    if settings.is_maintenance_mode() and not (password_ok and is_staff(user)):
        raise HTTPException(
            status_code=503,
            detail="Site is currently under maintenance. Please try again later."
        )
    if not password_ok:
        raise HTTPException(status_code=401, detail="Invalid credentials")

    if not user.is_verified:
        raise HTTPException(
            status_code=403,
            detail="Email not verified. Please check your email for verification code."
        )
    if not user.is_active:
        raise HTTPException(status_code=403, detail="Account has been deactivated")
    if lift_expired_ban(user, db):
        ends = ban_expires_at(user, db)
        until = f" until {ends:%Y-%m-%d %H:%M} UTC" if ends else ""
        raise HTTPException(
            status_code=403,
            detail=f"Account has been banned{until}. Reason: {user.ban_reason or 'No reason provided'}"
        )

    user.login_attempts = 0
    user.locked_until = None
    user.last_login = now
    db.commit()

    return {"token": create_jwt(user.id, db)}


@router.get("/me", response_model=UserOut)
def me(current_user: User = Depends(get_verified_user)):
    return current_user

@router.post("/problems/", response_model=ProblemResponse)
def create_problem(
    problem: ProblemCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_verified_user)
):
    validate_problem(problem, db)
    db_problem = Problem(
        title=problem.title,
        description=problem.description,
        tags=problem.tags,
        subject=problem.subject,
        level=problem.level,
        competition_level=problem.competition_level,
        year=problem.year,
        author_id=current_user.id
    )
    db.add(db_problem)
    db.commit()
    db.refresh(db_problem)
    return problem_card(db_problem, db)


@router.get("/problems/")
def get_problems(
    page: int = Query(1, ge=1),
    limit: int = Query(10, ge=1, le=100),
    db: Session = Depends(get_db)
):
    """Get public problems with pagination, newest first"""
    query = db.query(Problem).filter(public_problems_filter())
    total_problems = query.count()
    problems = query.order_by(Problem.created_at.desc(), Problem.id.desc()).offset(
        (page - 1) * limit).limit(limit).all()

    return {
        "problems": problem_cards(problems, db),
        "total": total_problems,
        "page": page,
        "limit": limit,
        "total_pages": (total_problems + limit - 1) // limit
    }


@router.get("/problems/{problem_id}/images")
def get_problem_images(
    problem_id: int,
    current_user: User = Depends(get_verified_user),
    db: Session = Depends(get_db)
):
    """Get all images for a problem"""
    get_visible_problem(problem_id, current_user, db)
    images = db.query(ProblemImage).filter(ProblemImage.problem_id == problem_id).order_by(ProblemImage.id).all()
    # The figures of a weekly problem stay with it after its week, for as long as they are public.
    opened = db.query(WeeklyFile.id).join(WeeklyChallenge, WeeklyChallenge.id == WeeklyFile.challenge_id).filter(
        WeeklyChallenge.problem_id == problem_id, WeeklyChallenge.starts_at <= datetime.utcnow(),
        WeeklyFile.purpose == "problem").order_by(WeeklyFile.id)
    return {"images": [image.filename for image in images], "weekly_pictures": [row.id for row in opened]}

@router.get("/problems/by-subject/{subject}")
def get_problems_by_subject(
    subject: str,
    page: int = Query(1, ge=1),
    limit: int = Query(10, ge=1, le=50),
    db: Session = Depends(get_db)
):
    query = db.query(Problem).filter(func.lower(Problem.subject) == func.lower(subject), public_problems_filter())
    total_problems = query.count()
    problems = query.order_by(Problem.created_at.desc(), Problem.id.desc()).offset(
        (page - 1) * limit).limit(limit).all()

    return {
        "problems": problem_cards(problems, db),
        "total": total_problems,
        "total_problems": total_problems,
        "page": page,
        "limit": limit,
        "total_pages": page_count(total_problems, limit)
    }


@router.get("/problems/public/{problem_id}")
def public_problem_preview(problem_id: int, db: Session = Depends(get_db)):
    """Only an already public statement and its figures; no authors, comments or solutions."""
    if not get_settings_service(db).is_feature_enabled("problems"):
        raise HTTPException(404, "Problem not found")
    problem = db.query(Problem).filter(Problem.id == problem_id, public_problems_filter()).first()
    if problem is None:
        raise HTTPException(404, "Problem not found")
    figures = [row.filename for row in db.query(ProblemImage).filter(
        ProblemImage.problem_id == problem.id).order_by(ProblemImage.id)]
    pictures = db.query(WeeklyFile.id).join(WeeklyChallenge,
        WeeklyChallenge.id == WeeklyFile.challenge_id).filter(
            WeeklyChallenge.problem_id == problem.id, WeeklyChallenge.starts_at <= datetime.utcnow(),
            WeeklyFile.purpose == "problem").order_by(WeeklyFile.id)
    return {"id": problem.id, "title": problem.title, "description": problem.description,
            "subject": problem.subject, "level": problem.level, "year": problem.year,
            "competition_level": problem.competition_level, "figures": figures,
            "pictures": [{"id": row.id} for row in pictures]}


@router.get("/problems/id/{problem_id}", response_model=ProblemResponse)
def get_problem(problem_id: int, current_user: User = Depends(get_verified_user), db: Session = Depends(get_db)):
    return problem_card(get_visible_problem(problem_id, current_user, db), db)

@router.put("/problems/{problem_id}", response_model=ProblemResponse)
def update_problem(
    problem_id: int,
    problem: ProblemCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_verified_user)
):
    """Edit a problem (its author, or site staff)"""
    db_problem = db.query(Problem).filter(Problem.id == problem_id).first()
    if not db_problem:
        raise HTTPException(status_code=404, detail="Problem not found")
    if db_problem.author_id != current_user.id and not is_staff(current_user):
        raise HTTPException(status_code=403, detail="You don't have permission to edit this problem")

    validate_problem(problem, db)
    db_problem.title = problem.title
    db_problem.description = problem.description
    db_problem.tags = problem.tags
    db_problem.subject = problem.subject
    db_problem.level = problem.level
    # A page opened before this field existed does not send it, and must not clear it.
    if "competition_level" in problem.model_fields_set:
        db_problem.competition_level = problem.competition_level
    db_problem.year = problem.year
    db_problem.updated_at = datetime.utcnow()
    db.commit()
    db.refresh(db_problem)
    return problem_card(db_problem, db)

@router.delete("/problems/{problem_id}")
def delete_problem(
    problem_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_verified_user)
):
    """Delete a problem (its author, or site staff)"""
    db_problem = db.query(Problem).filter(Problem.id == problem_id).first()
    # Members get the same answer for a missing problem and for somebody else's.
    if not db_problem or (db_problem.author_id != current_user.id and not is_staff(current_user)):
        raise HTTPException(status_code=404, detail="Problem not found")
    if used_in_weekly_challenge(problem_id, db):
        raise HTTPException(
            status_code=409,
            detail="This problem is used in a weekly challenge and cannot be deleted"
        )

    delete_problem_rows(db_problem, db)
    db.commit()

    return {"message": "Problem deleted successfully"}

# Comment endpoints
@router.post("/problems/{problem_id}/comments", response_model=CommentResponse)
def create_comment(
    problem_id: int,
    comment: CommentCreate,
    background: BackgroundTasks,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_verified_user)
):
    if not get_settings_service(db).is_feature_enabled("comments"):
        raise HTTPException(status_code=403, detail="Comments are temporarily disabled")

    problem = get_visible_problem(problem_id, current_user, db)
    require_open_discussion(problem, db)
    validate_comment(comment, db)
    parent = None
    if comment.parent_comment_id is not None:
        parent = db.query(Comment).filter(
            Comment.id == comment.parent_comment_id, Comment.problem_id == problem_id).first()
        if not parent:
            raise HTTPException(status_code=404, detail="Parent comment not found")

    db_comment = Comment(
        text=comment.text,
        author_id=current_user.id,
        problem_id=problem_id,
        parent_comment_id=comment.parent_comment_id,
        images=comment.images
    )
    db.add(db_comment)
    db.commit()
    db.refresh(db_comment)

    if parent and parent.author_id not in (None, current_user.id):
        notify_later(background, db, "send_comment_reply_notification", user_id=parent.author_id,
                     replier_username=current_user.username, problem_title=problem.title, problem_id=problem.id)
    # One notification is enough when the problem's author also wrote the parent comment.
    if problem.author_id != current_user.id and (not parent or parent.author_id != problem.author_id):
        notify_later(background, db, "send_comment_notification", user_id=problem.author_id,
                     commenter_username=current_user.username, problem_title=problem.title, problem_id=problem.id)

    return db_comment

@router.get("/problems/{problem_id}/comments", response_model=List[ThreadedCommentResponse])
def get_comments(problem_id: int, current_user: User = Depends(get_verified_user), db: Session = Depends(get_db)):
    """Comments as a tree: newest threads first, replies in reading order"""
    get_visible_problem(problem_id, current_user, db)
    comments = db.query(Comment).options(joinedload(Comment.author)).filter(
        Comment.problem_id == problem_id).order_by(Comment.created_at.asc(), Comment.id.asc()).all()

    nodes = {
        comment.id: {**CommentResponse.model_validate(comment).model_dump(), "replies": []}
        for comment in comments
    }
    threads = []
    for node in nodes.values():
        parent = nodes.get(node["parent_comment_id"])
        (parent["replies"] if parent else threads).append(node)
    return threads[::-1]

@router.put("/problems/{problem_id}/comments/{comment_id}", response_model=CommentResponse)
def update_comment(
    problem_id: int,
    comment_id: int,
    comment: CommentCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_verified_user)
):
    """Edit a comment (its author, or site staff)"""
    get_visible_problem(problem_id, current_user, db)
    db_comment = db.query(Comment).filter(
        Comment.id == comment_id,
        Comment.problem_id == problem_id
    ).first()
    if not db_comment:
        raise HTTPException(status_code=404, detail="Comment not found")
    if db_comment.author_id != current_user.id and not is_staff(current_user):
        raise HTTPException(status_code=403, detail="You don't have permission to edit this comment")

    validate_comment(comment, db)
    db_comment.text = comment.text
    db_comment.images = comment.images
    db_comment.updated_at = datetime.utcnow()
    db.commit()
    db.refresh(db_comment)
    return db_comment

@router.delete("/problems/{problem_id}/comments/{comment_id}")
def delete_comment(
    problem_id: int,
    comment_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_verified_user)
):
    # Find comment by ID and problem only
    db_comment = db.query(Comment).filter(
        Comment.id == comment_id,
        Comment.problem_id == problem_id
    ).first()

    if not db_comment:
        raise HTTPException(status_code=404, detail="Comment not found")

    # Permission:
    # - comment author can delete their own comment
    # - admin/moderator can delete any comment
    is_comment_author = db_comment.author_id == current_user.id

    if not is_comment_author and not is_staff(current_user):
        raise HTTPException(
            status_code=403,
            detail="You don't have permission to delete this comment"
        )

    db.delete(db_comment)
    db.commit()

    return {"message": "Comment deleted successfully"}

@router.put("/problems/{problem_id}/comments/{comment_id}/solution")
def mark_comment_as_solution(
    problem_id: int,
    comment_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_verified_user)
):
    """Mark/unmark a comment as the solution.

    Allowed users:
    - problem author
    - admin
    - moderator
    """
    # Check if problem exists
    problem = db.query(Problem).filter(Problem.id == problem_id).first()
    if not problem:
        raise HTTPException(status_code=404, detail="Problem not found")

    # Check if current user has permission
    can_mark_solution = (
        problem.author_id == current_user.id
        or is_staff(current_user)
    )

    if not can_mark_solution:
        raise HTTPException(
            status_code=403,
            detail="Only the problem author, admins, or moderators can mark comments as solutions"
        )

    # Check if comment exists and belongs to this problem
    db_comment = db.query(Comment).filter(
        Comment.id == comment_id,
        Comment.problem_id == problem_id
    ).first()

    if not db_comment:
        raise HTTPException(status_code=404, detail="Comment not found")

    # Toggle the solution status
    db_comment.is_solution = not db_comment.is_solution
    db.commit()
    db.refresh(db_comment)

    action = "marked as solution" if db_comment.is_solution else "unmarked as solution"
    return {
        "message": f"Comment {action} successfully",
        "is_solution": db_comment.is_solution
    }

# Vote endpoints

@router.get("/problems/{problem_id}/votes", response_model=List[VoteResponse])
def get_votes(
    problem_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_verified_user)
):
    """Votes for counting. Only the member's own vote carries a user id."""
    get_visible_problem(problem_id, current_user, db)
    return [
        {
            "id": vote.id,
            "user_id": vote.user_id if vote.user_id == current_user.id else None,
            "problem_id": vote.problem_id,
            "vote_type": vote.vote_type,
            "created_at": vote.created_at
        }
        for vote in db.query(Vote).filter(Vote.problem_id == problem_id).all()
    ]

@router.get("/problems/{problem_id}/vote-status", response_model=VoteStatusResponse)
def get_vote_status(
    problem_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_verified_user)
):
    get_visible_problem(problem_id, current_user, db)
    return vote_summary([problem_id], current_user, db)[problem_id]

@router.post("/problems/{problem_id}/vote", response_model=VoteStatusResponse)
def vote_problem(
    problem_id: int,
    vote: VoteCreate,
    background: BackgroundTasks,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_verified_user)
):
    """Like or dislike a problem. Sending the same vote again removes it."""
    if not get_settings_service(db).is_feature_enabled("voting"):
        raise HTTPException(status_code=403, detail="Voting is temporarily disabled")

    problem = get_visible_problem(problem_id, current_user, db)
    existing_vote = db.query(Vote).filter(
        Vote.user_id == current_user.id,
        Vote.problem_id == problem_id
    ).first()

    if existing_vote and existing_vote.vote_type == vote.vote_type:
        db.delete(existing_vote)
    elif existing_vote:
        existing_vote.vote_type = vote.vote_type
    else:
        db.add(Vote(user_id=current_user.id, problem_id=problem_id, vote_type=vote.vote_type))
    try:
        db.commit()
    except IntegrityError:
        # A double click already stored this vote.
        db.rollback()

    if not existing_vote and vote.vote_type == "like" and problem.author_id != current_user.id:
        notify_later(background, db, "send_like_notification", user_id=problem.author_id,
                     liker_username=current_user.username, problem_title=problem.title, problem_id=problem.id)

    return vote_summary([problem_id], current_user, db)[problem_id]

# Bookmark endpoints

@router.post("/problems/{problem_id}/bookmark")
def bookmark_problem(
    problem_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_verified_user)
):
    # Check if bookmarks are enabled
    from settings_service import get_settings_service
    settings_service = get_settings_service(db)
    feature_settings = settings_service.get_feature_settings()
    
    if not feature_settings.get('bookmarks_enabled', True):
        raise HTTPException(status_code=403, detail="Bookmarks are temporarily disabled")
    
    get_visible_problem(problem_id, current_user, db)
    
    # Check if already bookmarked
    existing_bookmark = db.query(Bookmark).filter(
        Bookmark.user_id == current_user.id,
        Bookmark.problem_id == problem_id
    ).first()
    
    if existing_bookmark:
        raise HTTPException(status_code=400, detail="Problem already bookmarked")
    
    # Create bookmark
    bookmark = Bookmark(
        user_id=current_user.id,
        problem_id=problem_id
    )
    db.add(bookmark)
    db.commit()
    
    return {"message": "Problem bookmarked successfully"}

@router.delete("/problems/{problem_id}/bookmark")
def unbookmark_problem(
    problem_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_verified_user)
):
    # Check if bookmark exists
    bookmark = db.query(Bookmark).filter(
        Bookmark.user_id == current_user.id,
        Bookmark.problem_id == problem_id
    ).first()
    
    if not bookmark:
        raise HTTPException(status_code=404, detail="Bookmark not found")
    
    # Delete bookmark
    db.delete(bookmark)
    db.commit()
    
    return {"message": "Bookmark removed successfully"}

@router.post("/problems/bookmark-status")
def get_bookmark_status(
    problem_ids: list[int],
    db: Session = Depends(get_db),
    current_user: User = Depends(get_verified_user)
):
    """Get bookmark status for multiple problems"""
    # Get all bookmarks for the current user and the specified problems
    bookmarks = db.query(Bookmark).filter(
        Bookmark.user_id == current_user.id,
        Bookmark.problem_id.in_(problem_ids)
    ).all()
    
    # Create a set of bookmarked problem IDs for quick lookup
    bookmarked_problem_ids = {bookmark.problem_id for bookmark in bookmarks}
    
    # Return bookmark status for each problem
    bookmark_status = {}
    for problem_id in problem_ids:
        bookmark_status[problem_id] = {
            "isBookmarked": problem_id in bookmarked_problem_ids
        }
    
    return bookmark_status

@router.get("/user/profile", response_model=dict)
def get_user_profile(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_verified_user)
):
    """The member's own profile, problems, comments and bookmarks"""
    problems = db.query(Problem).filter(Problem.author_id == current_user.id).order_by(
        Problem.created_at.desc()).all()
    # Comments and bookmarks can point to forums the member has since left or been banned from.
    comments = db.query(Comment).join(Comment.problem).options(contains_eager(Comment.problem)).filter(
        Comment.author_id == current_user.id, visible_problems_filter(current_user)
    ).order_by(Comment.created_at.desc()).all()
    bookmarks = db.query(Bookmark).join(Bookmark.problem).options(contains_eager(Bookmark.problem)).filter(
        Bookmark.user_id == current_user.id, visible_problems_filter(current_user)
    ).order_by(Bookmark.created_at.desc()).all()
    bookmarked = {card["id"]: card for card in problem_cards([bookmark.problem for bookmark in bookmarks], db)}

    # Old accounts still store local paths such as "uploads/picture.png".
    profile_picture = current_user.profile_picture
    if profile_picture and profile_picture.startswith("uploads/"):
        profile_picture = profile_picture.replace("uploads/", "")

    return {
        "user": {
            "id": current_user.id,
            "username": current_user.username,
            "email": current_user.email,
            "bio": current_user.bio,
            "profile_picture": profile_picture,
            "student_school": current_user.student_school,
            "student_grade": current_user.student_grade,
            "student_city": current_user.student_city,
            "follower_count": db.query(Follow).filter(Follow.following_id == current_user.id).count(),
            "following_count": db.query(Follow).filter(Follow.follower_id == current_user.id).count()
        },
        "problems": problem_cards(problems, db),
        "comments": [
            {
                "id": comment.id,
                "text": comment.text,
                "author_id": comment.author_id,
                "problem_id": comment.problem_id,
                "is_solution": comment.is_solution,
                "created_at": iso(comment.created_at),
                "updated_at": iso(comment.updated_at),
                "problem": {
                    "id": comment.problem.id,
                    "title": comment.problem.title,
                    "subject": comment.problem.subject,
                    "level": comment.problem.level
                }
            }
            for comment in comments
        ],
        "bookmarks": [
            {
                "id": bookmark.id,
                "user_id": bookmark.user_id,
                "problem_id": bookmark.problem_id,
                "created_at": iso(bookmark.created_at),
                "problem": bookmarked[bookmark.problem_id]
            }
            for bookmark in bookmarks
        ]
    }

@router.put("/user/education", response_model=EducationDetails)
def update_education_details(data: EducationDetails, db: Session = Depends(get_db),
                             current_user: User = Depends(get_verified_user)):
    # Allow the owner to update private school details, never the member/staff role.
    for field, value in data.model_dump().items():
        setattr(current_user, field, value)
    db.commit()
    return data


@router.put("/user/profile", response_model=UserOut)
def update_user_profile(
    user_update: UserUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_verified_user)
):
    """Update the bio. Pictures change only through the upload and remove endpoints."""
    if user_update.bio is not None:
        current_user.bio = user_update.bio
    db.commit()
    db.refresh(current_user)
    return current_user

@router.post("/user/profile-picture")
async def upload_profile_picture(
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_verified_user)
):
    from cloudinary_service import cloudinary_service
    
    # Check if Cloudinary is configured
    if not cloudinary_service.is_configured():
        raise HTTPException(status_code=500, detail="Image service not configured")
    
    # Check file type
    if not file.content_type.startswith("image/"):
        raise HTTPException(status_code=400, detail="File is not an image")

    # Check file size
    content = await file.read()
    if len(content) > 5 * 1024 * 1024:
        raise HTTPException(status_code=400, detail="File is too large. Maximum size is 5MB")

    # Reset file pointer for Cloudinary upload
    await file.seek(0)
    
    # Upload to Cloudinary
    cloudinary_url = cloudinary_service.upload_profile_picture(file, current_user.id)
    
    if not cloudinary_url:
        raise HTTPException(status_code=500, detail="Failed to upload image")
    
    # Delete old profile picture if exists
    if current_user.profile_picture and current_user.profile_picture.startswith("http"):
        cloudinary_service.delete_image(current_user.profile_picture)
    
    # Update database with Cloudinary URL
    current_user.profile_picture = cloudinary_url
    db.commit()
    db.refresh(current_user)
    
    return {"message": "Profile picture uploaded successfully", "file_path": cloudinary_url}


@router.delete("/user/profile-picture")
def remove_profile_picture(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_verified_user)
):
    """Remove user's profile picture"""
    if not current_user.profile_picture:
        raise HTTPException(status_code=400, detail="No profile picture to remove")
    
    # Delete from Cloudinary if it's a Cloudinary URL
    if current_user.profile_picture.startswith("http"):
        from cloudinary_service import cloudinary_service
        cloudinary_service.delete_image(current_user.profile_picture)
    
    # Update database to remove profile picture
    current_user.profile_picture = None
    db.commit()
    db.refresh(current_user)
    
    return {"message": "Profile picture removed successfully"}


@router.post("/forums/upload-image")
def upload_forum_image(
    file: UploadFile = File(...),
    forum_id: int = Form(...),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_verified_user)
):
    """Upload image for forum messages"""
    from cloudinary_service import cloudinary_service

    if not cloudinary_service.is_configured():
        raise HTTPException(status_code=500, detail="Image service not configured")

    require_forum_member(forum_id, current_user, db)
    require_image(file)
    cloudinary_url = cloudinary_service.upload_forum_image(file, forum_id)
    if not cloudinary_url:
        raise HTTPException(status_code=500, detail="Failed to upload image")

    return {"message": "Image uploaded successfully", "file_path": cloudinary_url}


@router.post("/follow/{user_id}")
def follow_user(
    user_id: int,
    background: BackgroundTasks,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_verified_user)
):
    """Follow a user"""
    # Check if following is enabled
    from settings_service import get_settings_service
    settings_service = get_settings_service(db)
    feature_settings = settings_service.get_feature_settings()
    
    if not feature_settings.get('following_enabled', True):
        raise HTTPException(status_code=403, detail="Following is temporarily disabled")
    
    # Can't follow yourself
    if user_id == current_user.id:
        raise HTTPException(status_code=400, detail="Cannot follow yourself")
    
    # Check if user exists
    target_user = db.query(User).filter(User.id == user_id, User.is_active == True).first()
    if not target_user:
        raise HTTPException(status_code=404, detail="User not found")
    
    # Check if already following
    existing_follow = db.query(Follow).filter(
        Follow.follower_id == current_user.id,
        Follow.following_id == user_id
    ).first()
    
    if existing_follow:
        raise HTTPException(status_code=400, detail="Already following this user")
    
    # Create follow relationship
    follow = Follow(follower_id=current_user.id, following_id=user_id)
    db.add(follow)
    db.commit()
    
    # Send notification to the user being followed
    notify_later(background, db, "send_follow_notification", user_id=user_id,
                 follower_username=current_user.username)
    
    return {"message": f"Now following {target_user.username}"}

@router.delete("/follow/{user_id}")
def unfollow_user(
    user_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_verified_user)
):
    """Unfollow a user"""
    # Find the follow relationship
    follow = db.query(Follow).filter(
        Follow.follower_id == current_user.id,
        Follow.following_id == user_id
    ).first()
    
    if not follow:
        raise HTTPException(status_code=404, detail="Not following this user")
    
    # Delete the follow relationship
    db.delete(follow)
    db.commit()
    
    return {"message": f"Unfollowed user {user_id}"}

@router.get("/feed/following")
def get_following_feed(
    page: int = Query(1, ge=1),
    limit: int = Query(10, ge=1, le=50),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_verified_user)
):
    """Get paginated problems from users you follow"""
    following = db.query(Follow.following_id).filter(Follow.follower_id == current_user.id)
    following_count = following.count()
    query = db.query(Problem).filter(Problem.author_id.in_(following.scalar_subquery()), public_problems_filter())
    total_problems = query.count() if following_count else 0
    problems = query.order_by(Problem.created_at.desc(), Problem.id.desc()).offset(
        (page - 1) * limit).limit(limit).all() if following_count else []

    result = {
        "problems": problem_cards(problems, db),
        "following_count": following_count,
        "total_problems": total_problems,
        "total": total_problems,
        "page": page,
        "limit": limit,
        "total_pages": page_count(total_problems, limit),
    }
    if not following_count:
        result["message"] = "You don't follow anyone yet"
    return result

@router.get("/follow/status/{user_id}")
def get_follow_status(
    user_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_verified_user)
):
    """Check if current user is following a specific user"""
    follow = db.query(Follow).filter(
        Follow.follower_id == current_user.id,
        Follow.following_id == user_id
    ).first()
    
    return {
        "is_following": follow is not None,
        "user_id": user_id
    }

@router.post("/follow/status/bulk")
def get_follow_status_bulk(
    user_ids: List[int] = Body(...),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_verified_user)
):
    """Check if current user is following multiple users"""
    if not user_ids:
        return {}

    unique_user_ids = list(set(user_ids))

    follows = db.query(Follow.following_id).filter(
        Follow.follower_id == current_user.id,
        Follow.following_id.in_(unique_user_ids)
    ).all()

    followed_ids = {follow[0] for follow in follows}

    return {
        str(user_id): user_id in followed_ids
        for user_id in unique_user_ids
    }

@router.get("/user/{username}")
def get_public_user_profile(
    username: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_verified_user)
):
    """Get public profile of any user by username"""
    user = db.query(User).filter(User.username == username).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")

    def follows(follower_id, following_id):
        return follower_id != following_id and db.query(Follow).filter(
            Follow.follower_id == follower_id, Follow.following_id == following_id).first() is not None

    # Forum problems appear only to people who may open that forum.
    problems = db.query(Problem).filter(
        Problem.author_id == user.id, visible_problems_filter(current_user)
    ).order_by(Problem.created_at.desc()).all()

    return {
        "user": {
            "id": user.id,
            "username": user.username,
            "bio": user.bio,
            "profile_picture": user.profile_picture,
            "created_at": iso(user.created_at)
        },
        "follower_count": db.query(Follow).filter(Follow.following_id == user.id).count(),
        "following_count": db.query(Follow).filter(Follow.follower_id == user.id).count(),
        "is_following": follows(current_user.id, user.id),
        "is_followed_by_profile_owner": follows(user.id, current_user.id),
        "problems": problem_cards(problems, db)
    }

@router.get("/users/search")
def search_users(
    q: str,
    page: int = Query(1, ge=1),
    limit: int = Query(10, ge=1, le=50),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_verified_user)
):
    """Search for users by username with pagination"""
    if len(q.strip()) < 2:
        return {"users": [], "total": 0, "page": page, "limit": limit, "total_pages": 0}

    query = user_search(q, db)
    total_users = query.count()
    return {
        "users": user_cards(query.offset((page - 1) * limit).limit(limit).all(), current_user, db),
        "total": total_users,
        "page": page,
        "limit": limit,
        "total_pages": (total_users + limit - 1) // limit
    }

@router.get("/problems/search")
def search_problems(
    q: str,
    page: int = Query(1, ge=1),
    limit: int = Query(10, ge=1, le=50),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_verified_user)
):
    """Search public problems by title, description, or tags with pagination"""
    if len(q.strip()) < 2:
        return {"problems": [], "total": 0, "page": page, "limit": limit, "total_pages": 0}

    query = problem_search(q, db)
    total_problems = query.count()
    problems = query.offset((page - 1) * limit).limit(limit).all()
    votes = vote_summary([problem.id for problem in problems], current_user, db)
    results = problem_cards(problems, db)
    for card in results:
        card["upvotes"] = votes[card["id"]]["like_count"]
        card["downvotes"] = votes[card["id"]]["dislike_count"]

    return {
        "problems": results,
        "total": total_problems,
        "page": page,
        "limit": limit,
        "total_pages": (total_problems + limit - 1) // limit
    }

@router.get("/search/combined")
def combined_search(
    q: str,
    page: int = 1,
    limit: int = 10,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_verified_user)
):
    """Combined search for both users and problems, five results each"""
    if len(q.strip()) < 2:
        return {"users": [], "problems": [], "query": q}

    return {
        "users": user_cards(user_search(q, db).limit(5).all(), current_user, db),
        "problems": problem_cards(problem_search(q, db).limit(5).all(), db),
        "query": q
    }

@router.get("/search/advanced")
def advanced_search(
    q: str = "",
    category: str = "problems",
    subjects: str = "",
    level: str = "",
    competition: Optional[CompetitionLevel] = None,
    year: Optional[int] = None,
    tags: str = "",
    page: int = Query(1, ge=1),
    limit: int = Query(10, ge=1, le=50),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_verified_user)
):
    """Advanced search with multiple filters - focuses on problems"""
    query = problem_search(q, db)
    subject_list = [subject.strip() for subject in subjects.split(",") if subject.strip()]
    if subject_list:
        query = query.filter(Problem.subject.in_(subject_list))
    if level:
        query = query.filter(Problem.level.ilike(f"%{level}%"))
    if competition:
        query = query.filter(Problem.competition_level == competition)
    if year:
        query = query.filter(Problem.year == year)
    for tag in (tag.strip() for tag in tags.split(",")):
        if tag:
            query = query.filter(Problem.tags.ilike(f"%{tag}%"))

    total_problems = query.count()
    return {
        "users": [],  # Advanced search focuses only on problems
        "problems": problem_cards(query.offset((page - 1) * limit).limit(limit).all(), db),
        "total_users": 0,
        "total_problems": total_problems,
        "page": page,
        "limit": limit,
        "total_pages": page_count(total_problems, limit)
    }

@router.post("/send-verification")
def send_verification_email(request: EmailRequest, db: Session = Depends(get_db)):
    """Send a new sign-up code. The answer does not reveal whether the account exists."""
    message = {"message": "If this account still needs verification, a new code has been sent."}
    user = find_user_by_email(request.email, db)
    if not user or user.is_verified:
        return message

    throttle(db, user, "send_code", 5, 15 * 60)
    user.verification_code = email_service.generate_verification_code()
    user.verification_expires = email_service.get_verification_expiry()
    db.commit()
    if not email_service.send_verification_email(user.email, user.username, user.verification_code):
        raise HTTPException(status_code=503, detail="The email could not be sent. Please try again later.")
    return message

@router.post("/verify-email")
def verify_email(request: VerifyEmailRequest, background: BackgroundTasks, db: Session = Depends(get_db)):
    """Verify user's email with verification code"""
    user = find_user_by_email(request.email, db)
    if not user:
        raise HTTPException(status_code=400, detail="Invalid verification code")
    if user.is_verified:
        raise HTTPException(status_code=400, detail="Email already verified")

    check_one_time_code(user, request.verification_code, db)
    user.is_verified = True
    user.verification_code = None
    user.verification_expires = None
    attach_new_account(db, user)
    db.commit()
    background.add_task(deliver_first_invitations, db.get_bind(), user.id)
    return {"message": "Email verified successfully"}

@router.post("/delete-account-request")
def delete_account_request(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Send verification code for account deletion"""
    throttle(db, current_user, "send_code", 5, 15 * 60)
    current_user.verification_code = email_service.generate_verification_code()
    current_user.verification_expires = email_service.get_verification_expiry()
    db.commit()

    if not email_service.send_account_deletion_email(
            current_user.email, current_user.username, current_user.verification_code):
        raise HTTPException(
            status_code=503,
            detail="Failed to send verification email. Please try again."
        )
    return {"message": "Verification code sent to your email address"}

@router.post("/delete-account")
def delete_account(
    request: VerificationCodeRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Delete the account after verification. Published content stays as "[deleted user]"."""
    check_one_time_code(current_user, request.verification_code, db)
    anonymize_account(current_user, db)
    db.commit()
    return {"message": "Account successfully deleted"}

@router.post("/problems/{problem_id}/images")
async def upload_problem_image(
    problem_id: int,
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_verified_user)
):
    """Upload an image for a problem"""
    from cloudinary_service import cloudinary_service
    
    # Check if Cloudinary is configured
    if not cloudinary_service.is_configured():
        raise HTTPException(status_code=500, detail="Image service not configured")
    
    # Check if problem exists and user owns it
    problem = db.query(Problem).filter(Problem.id == problem_id).first()
    if not problem:
        raise HTTPException(status_code=404, detail="Problem not found")
    
    if problem.author_id != current_user.id:
        raise HTTPException(status_code=403, detail="Not authorized to modify this problem")
    
    # Check file type
    if not file.content_type.startswith("image/"):
        raise HTTPException(status_code=400, detail="File must be an image")
    
    # Upload to Cloudinary
    cloudinary_url = cloudinary_service.upload_problem_image(file, problem_id)
    
    if not cloudinary_url:
        raise HTTPException(status_code=500, detail="Failed to upload image")
    
    # Store the image association in the database with Cloudinary URL
    problem_image = ProblemImage(
        problem_id=problem_id,
        filename=cloudinary_url  # Store Cloudinary URL instead of filename
    )
    db.add(problem_image)
    db.commit()
    
    return {
        "message": "Image uploaded successfully",
        "filename": cloudinary_url,
        "file_path": cloudinary_url
    }

# Removed: /serve-problem-image/{filename} - Images now served directly from Cloudinary

# Removed: /create-first-admin endpoint for security

@router.delete("/problems/{problem_id}/images/{filename:path}")
async def delete_problem_image(
    problem_id: int,
    filename: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_verified_user)
):
    """Delete a problem image"""
    from cloudinary_service import cloudinary_service
    
    # Check if problem exists and user owns it
    problem = db.query(Problem).filter(Problem.id == problem_id).first()
    if not problem:
        raise HTTPException(status_code=404, detail="Problem not found")
    
    if problem.author_id != current_user.id:
        raise HTTPException(status_code=403, detail="Not authorized to modify this problem")
    
    # Delete from database
    problem_image = db.query(ProblemImage).filter(
        ProblemImage.problem_id == problem_id,
        ProblemImage.filename == filename
    ).first()
    
    if not problem_image:
        raise HTTPException(status_code=404, detail="Image not found in database")
    
    # Delete from Cloudinary if it's a Cloudinary URL
    if filename.startswith("http"):
        cloudinary_service.delete_image(filename)
    
    db.delete(problem_image)
    db.commit()
    
    return {"message": "Image deleted successfully"}


@router.post("/problems/{problem_id}/view")
def increment_view_count(
    problem_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_verified_user)
):
    """Increment view count for a problem"""
    problem = get_visible_problem(problem_id, current_user, db)
    # Counted by the database, so simultaneous readers are not lost.
    problem.view_count = func.coalesce(Problem.view_count, 0) + 1
    db.commit()
    db.refresh(problem)
    return {"message": "View count incremented", "view_count": problem.view_count}

# Notification endpoints
@router.get("/notifications", response_model=List[NotificationResponse])
def get_notifications(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_verified_user)
):
    """Get the latest 100 notifications for the current user"""
    return db.query(Notification).filter(
        Notification.user_id == current_user.id
    ).order_by(Notification.created_at.desc(), Notification.id.desc()).limit(100).all()

@router.get("/notifications/unread-count")
def get_unread_notifications_count(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_verified_user)
):
    """Get count of unread notifications"""
    count = db.query(Notification).filter(
        Notification.user_id == current_user.id,
        Notification.is_read == False
    ).count()
    
    return {"unread_count": count}

@router.put("/notifications/{notification_id}/read")
def mark_notification_as_read(
    notification_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_verified_user)
):
    """Mark a notification as read"""
    notification = db.query(Notification).filter(
        Notification.id == notification_id,
        Notification.user_id == current_user.id
    ).first()
    
    if not notification:
        raise HTTPException(status_code=404, detail="Notification not found")
    
    notification.is_read = True
    db.commit()
    
    return {"message": "Notification marked as read"}

@router.put("/notifications/mark-all-read")
def mark_all_notifications_as_read(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_verified_user)
):
    """Mark all notifications as read"""
    db.query(Notification).filter(
        Notification.user_id == current_user.id,
        Notification.is_read == False
    ).update({"is_read": True})
    
    db.commit()
    return {"message": "All notifications marked as read"}

@router.get("/notification-preferences", response_model=NotificationPreferencesResponse)
def get_notification_preferences(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_verified_user)
):
    """Get user's notification preferences"""
    preferences = db.query(NotificationPreferences).filter(
        NotificationPreferences.user_id == current_user.id
    ).first()
    
    if not preferences:
        # Create default preferences if they don't exist
        preferences = NotificationPreferences(
            user_id=current_user.id,
            email_likes=True,
            email_comments=True,
            email_follows=True,
            email_marketing=current_user.marketing_emails,
            email_forum_invitations=True,
            email_forum_join_requests=True,
            email_forum_deleted=True,
            in_app_likes=True,
            in_app_comments=True,
            in_app_follows=True,
            in_app_forum_deleted=True
        )
        db.add(preferences)
        db.commit()
        db.refresh(preferences)
    else:
        # Ensure email forum fields exist and are not NULL
        if preferences.email_forum_invitations is None:
            preferences.email_forum_invitations = True
        if preferences.email_forum_join_requests is None:
            preferences.email_forum_join_requests = True
        if preferences.email_forum_deleted is None:
            preferences.email_forum_deleted = True
        if preferences.in_app_forum_deleted is None:
            preferences.in_app_forum_deleted = True
            
        db.commit()
    
    return preferences

@router.put("/notification-preferences", response_model=NotificationPreferencesResponse)
def update_notification_preferences(
    preferences: NotificationPreferencesCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_verified_user)
):
    """Update user's notification preferences"""
    db_preferences = db.query(NotificationPreferences).filter(
        NotificationPreferences.user_id == current_user.id
    ).first()
    
    if not db_preferences:
        # Create new preferences
        db_preferences = NotificationPreferences(
            user_id=current_user.id,
            **preferences.dict()
        )
        db.add(db_preferences)
    else:
        # Update existing preferences
        for field, value in preferences.dict().items():
            setattr(db_preferences, field, value)
        db_preferences.updated_at = datetime.utcnow()
    
    # Also update marketing_emails in user table
    current_user.marketing_emails = preferences.email_marketing
    
    db.commit()
    db.refresh(db_preferences)
    
    return db_preferences

# Follow/Following endpoints
@router.get("/followers/{user_id}", response_model=List[FollowUser])
def get_followers(
    user_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_verified_user)
):
    """Get list of users who follow the specified user"""
    return db.query(User).join(Follow, Follow.follower_id == User.id).filter(
        Follow.following_id == user_id,
        User.is_active == True
    ).order_by(User.username).all()

@router.get("/following/{user_id}", response_model=List[FollowUser])
def get_following(
    user_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_verified_user)
):
    """Get list of users that the specified user follows"""
    return db.query(User).join(Follow, Follow.following_id == User.id).filter(
        Follow.follower_id == user_id,
        User.is_active == True
    ).order_by(User.username).all()

@router.get("/followers/count/{user_id}")
def get_followers_count(
    user_id: int,
    db: Session = Depends(get_db)
):
    """Get count of followers for a user"""
    count = db.query(Follow).filter(Follow.following_id == user_id).count()
    return {"followers_count": count}

@router.get("/following/count/{user_id}")
def get_following_count(
    user_id: int,
    db: Session = Depends(get_db)
):
    """Get count of users that a user follows"""
    count = db.query(Follow).filter(Follow.follower_id == user_id).count()
    return {"following_count": count}


# Forum Endpoints
@router.post("/forums", response_model=ForumSchema)
def create_forum(
    forum: ForumCreate,
    current_user: User = Depends(get_verified_user),
    db: Session = Depends(get_db)
):
    """Create a new forum"""
    settings = get_settings_service(db)
    validate_forum(forum, db)
    max_members_limit = settings.get_int("max_members_per_forum", 100)
    if forum.max_members and forum.max_members > max_members_limit:
        raise HTTPException(
            status_code=400,
            detail=f"Maximum members per forum is {max_members_limit}"
        )

    # Staff do not need to approve their own forums.
    approved = is_staff(current_user) or not settings.get_boolean("forum_creation_requires_approval", False)
    db_forum = Forum(
        title=forum.title,
        description=forum.description,
        creator_id=current_user.id,
        is_private=forum.is_private,
        max_members=forum.max_members or max_members_limit,
        subject=forum.subject,
        level=forum.level,
        tags=forum.tags,
        is_approved=approved
    )
    db.add(db_forum)
    db.flush()
    db.add(ForumMembership(forum_id=db_forum.id, user_id=current_user.id, role="creator"))
    db.commit()
    db.refresh(db_forum)

    result = describe_forums([db_forum], current_user, db)[0]
    if not approved:
        result.message = "Forum created and is pending approval"
    return result

@router.put("/forums/{forum_id}", response_model=ForumSchema)
def update_forum(
    forum_id: int,
    forum_update: ForumUpdate,
    current_user: User = Depends(get_verified_user),
    db: Session = Depends(get_db)
):
    """Update a forum (its creator, or site staff)"""
    forum = get_managed_forum(forum_id, current_user, db, "Only the forum creator can update the forum")
    validate_forum(forum_update, db)
    for field, value in forum_update.model_dump(exclude_unset=True).items():
        # The name and visibility cannot be empty; the other fields can be cleared.
        if value is not None or field not in ("title", "is_private"):
            setattr(forum, field, value)
    db.commit()
    db.refresh(forum)
    return describe_forums([forum], current_user, db)[0]

@router.get("/forums", response_model=List[ForumSchema])
def get_forums(
    skip: int = Query(0, ge=0),
    limit: int = Query(100, ge=1, le=200),
    current_user: User = Depends(get_verified_user),
    db: Session = Depends(get_db)
):
    """Public forums for everyone, private forums for discovery"""
    query = db.query(Forum)
    if not is_staff(current_user):
        # A forum waiting for approval is visible only to its creator and to staff.
        query = query.filter(or_(Forum.is_approved.is_(True), Forum.creator_id == current_user.id))
    forums = query.order_by(Forum.id).offset(skip).limit(limit).all()
    return describe_forums(forums, current_user, db)

@router.get("/forums/my-forums", response_model=List[ForumSchema])
def get_my_forums(
    current_user: User = Depends(get_verified_user),
    db: Session = Depends(get_db)
):
    """Get forums where user is an active member or creator"""
    joined = db.query(ForumMembership.forum_id).filter(
        ForumMembership.user_id == current_user.id,
        ForumMembership.is_active.is_(True)
    ).scalar_subquery()
    forums = db.query(Forum).filter(
        or_(Forum.creator_id == current_user.id, Forum.id.in_(joined))
    ).order_by(Forum.id).all()
    return add_chat_previews(describe_forums(forums, current_user, db), current_user, db)

@router.get("/forums/{forum_id}", response_model=ForumSchema)
def get_forum(
    forum_id: int,
    current_user: User = Depends(get_verified_user),
    db: Session = Depends(get_db)
):
    """Get a specific forum"""
    return describe_forums([get_readable_forum(forum_id, current_user, db)], current_user, db)[0]

# ---------- Performance helpers ----------
@router.post("/problems/vote-status-bulk")
def get_vote_status_bulk(
    problem_ids: List[int] = Body(..., max_length=200),
    current_user: User = Depends(get_verified_user),
    db: Session = Depends(get_db)
):
    """Return vote counts and current user's vote for a list of problem ids in one request."""
    if not problem_ids:
        return {}
    visible = [row.id for row in db.query(Problem.id).filter(
        Problem.id.in_(problem_ids), visible_problems_filter(current_user))]
    empty = {"like_count": 0, "dislike_count": 0, "user_vote": None}
    return {**{problem_id: empty for problem_id in problem_ids}, **vote_summary(visible, current_user, db)}

@router.post("/forums/{forum_id}/join")
def join_forum(
    forum_id: int,
    current_user: User = Depends(get_verified_user),
    db: Session = Depends(get_db)
):
    """Join a forum (public forums only)"""
    forum = get_forum_or_404(forum_id, db)
    if forum.is_private:
        raise HTTPException(status_code=403, detail="Cannot join private forum directly")
    get_readable_forum(forum_id, current_user, db)
    if not add_forum_member(forum, current_user.id, db):
        raise HTTPException(status_code=400, detail="Already a member of this forum")
    db.commit()
    return {"message": "Successfully joined forum"}


@router.delete("/forums/{forum_id}/leave")
def leave_forum(
    forum_id: int,
    current_user: User = Depends(get_verified_user),
    db: Session = Depends(get_db)
):
    """Leave a forum"""
    membership = db.query(ForumMembership).filter(
        ForumMembership.forum_id == forum_id,
        ForumMembership.user_id == current_user.id,
        ForumMembership.is_active == True
    ).first()
    
    if not membership:
        raise HTTPException(status_code=404, detail="Not a member of this forum")
    
    if membership.role == "creator":
        raise HTTPException(status_code=400, detail="Creator cannot leave forum")
    
    membership.is_active = False
    db.commit()
    
    return {"message": "Successfully left forum"}

@router.get("/forums/{forum_id}/members", response_model=List[ForumMembershipSchema])
def get_forum_members(
    forum_id: int,
    current_user: User = Depends(get_verified_user),
    db: Session = Depends(get_db)
):
    """Get members of a forum"""
    get_readable_forum(forum_id, current_user, db)
    require_forum_member(forum_id, current_user, db, "Access denied")
    return db.query(ForumMembership).options(
        selectinload(ForumMembership.user)
    ).filter(
        ForumMembership.forum_id == forum_id,
        ForumMembership.is_active == True
    ).all()

@router.post("/forums/{forum_id}/problems", response_model=ProblemResponse)
def create_forum_problem(
    forum_id: int,
    problem: ProblemCreate,
    current_user: User = Depends(get_verified_user),
    db: Session = Depends(get_db)
):
    """Create a problem in a forum"""
    forum = require_forum_member(forum_id, current_user, db, "Must be a member to post problems")
    validate_problem(problem, db)
    db_problem = Problem(**{**problem.model_dump(), "forum_id": forum_id, "author_id": current_user.id})
    db.add(db_problem)
    forum.last_activity = datetime.utcnow()
    db.commit()
    db.refresh(db_problem)
    return problem_card(db_problem, db)

@router.get("/forums/{forum_id}/problems", response_model=List[ProblemResponse])
def get_forum_problems(
    forum_id: int,
    skip: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=200),
    current_user: User = Depends(get_verified_user),
    db: Session = Depends(get_db)
):
    """Get problems from a forum"""
    get_readable_forum(forum_id, current_user, db, "Must be a member to view private forum problems")
    problems = db.query(Problem).filter(
        Problem.forum_id == forum_id
    ).order_by(Problem.created_at.desc(), Problem.id.desc()).offset(skip).limit(limit).all()
    return problem_cards(problems, db)

# Forum Message Endpoints
@router.post("/forums/{forum_id}/messages", response_model=ForumMessageSchema)
def send_message(
    forum_id: int,
    message: ForumMessageCreate,
    current_user: User = Depends(get_verified_user),
    db: Session = Depends(get_db)
):
    """Send a message to a forum"""
    forum = require_forum_member(forum_id, current_user, db, "Must be a member to send messages")
    validate_message(message.content, db, allow_empty=bool(message.attachment_url))
    if message.attachment_url and not message.attachment_url.startswith("https://"):
        raise HTTPException(status_code=400, detail="Invalid attachment address")
    if message.message_type == "problem" or message.problem_id is not None:
        task = db.get(Problem, message.problem_id) if message.problem_id else None
        own_forum_task = task and task.forum_id == forum_id and task.author_id == current_user.id
        if not own_forum_task and not is_teacher_or_staff(current_user):
            raise HTTPException(status_code=403, detail="You may share only your own forum task")
        if not task or task.forum_id not in (None, forum_id):
            raise HTTPException(status_code=404, detail="Problem not found in this forum")

    db_message = ForumMessage(
        forum_id=forum_id,
        author_id=current_user.id,
        content=message.content,
        message_type=message.message_type,
        problem_id=message.problem_id,
        attachment_url=message.attachment_url,
        attachment_type=message.attachment_type,
        attachment_name=message.attachment_name
    )
    db.add(db_message)
    forum.last_activity = datetime.utcnow()
    db.commit()
    db.refresh(db_message)
    return db_message

@router.get("/forums/{forum_id}/messages", response_model=List[ForumMessageSchema])
def get_messages(
    forum_id: int,
    skip: int = Query(0, ge=0),
    limit: int = Query(100, ge=1, le=200),
    current_user: User = Depends(get_verified_user),
    db: Session = Depends(get_db)
):
    """Get messages from a forum"""
    get_readable_forum(forum_id, current_user, db, "Must be a member to view private forum messages")
    messages = db.query(ForumMessage).options(
        selectinload(ForumMessage.author)
    ).filter(
        ForumMessage.forum_id == forum_id
    ).order_by(ForumMessage.created_at.desc(), ForumMessage.id.desc()).offset(skip).limit(limit).all()
    replies = dict(db.query(ForumReply.parent_message_id, func.count(ForumReply.id)).filter(
        ForumReply.parent_message_id.in_([message.id for message in messages]), ForumReply.is_deleted.is_(False)
    ).group_by(ForumReply.parent_message_id).all())
    for message in messages:
        message.reply_count = replies.get(message.id, 0)
    return messages

@router.put("/forums/{forum_id}/messages/{message_id}")
def edit_message(
    forum_id: int,
    message_id: int,
    new_content: str,
    current_user: User = Depends(get_verified_user),
    db: Session = Depends(get_db)
):
    """Edit your own message"""
    require_forum_member(forum_id, current_user, db, "Must be a member to edit messages")
    message = db.query(ForumMessage).filter(
        ForumMessage.id == message_id,
        ForumMessage.forum_id == forum_id,
        ForumMessage.author_id == current_user.id
    ).first()
    if not message:
        raise HTTPException(status_code=404, detail="Message not found")

    validate_message(new_content, db)
    message.content = new_content
    message.is_edited = True
    message.edited_at = datetime.utcnow()
    db.commit()
    return {"message": "Message updated successfully"}

# Forum Invitation Endpoints
@router.post("/forums/{forum_id}/invite", response_model=ForumInvitationSchema)
def invite_user_to_forum(
    forum_id: int,
    invitation: ForumInvitationCreate,
    background: BackgroundTasks,
    current_user: User = Depends(get_verified_user),
    db: Session = Depends(get_db)
):
    """Invite a user to a forum (its creator, or site staff)"""
    forum = get_managed_forum(forum_id, current_user, db, "Only the forum creator can send invitations")
    invitee = db.query(User).filter(User.id == invitation.invitee_id, User.is_active == True).first()
    if not invitee:
        raise HTTPException(status_code=404, detail="User not found")

    membership = db.query(ForumMembership).filter(
        ForumMembership.forum_id == forum_id,
        ForumMembership.user_id == invitation.invitee_id
    ).first()
    if membership and membership.is_banned:
        raise HTTPException(status_code=400, detail="This user is banned from the forum. Unban them first.")
    if membership and membership.is_active:
        raise HTTPException(status_code=400, detail="User is already a member of this forum")
    if db.query(ForumInvitation).filter(
        ForumInvitation.forum_id == forum_id,
        ForumInvitation.invitee_id == invitation.invitee_id,
        ForumInvitation.status == "pending"
    ).first():
        raise HTTPException(status_code=400, detail="Invitation already sent to this user")

    db_invitation = ForumInvitation(
        forum_id=forum_id,
        inviter_id=current_user.id,
        invitee_id=invitation.invitee_id,
        status="pending"
    )
    db.add(db_invitation)
    db.commit()
    db.refresh(db_invitation)

    notify_later(background, db, "send_forum_invitation_notification", user_id=invitation.invitee_id,
                 inviter_username=current_user.username, forum_title=forum.title, forum_id=forum.id,
                 invitation_id=db_invitation.id)
    return db_invitation

@router.get("/forums/{forum_id}/invitations", response_model=List[ForumInvitationSchema])
def get_forum_invitations(
    forum_id: int,
    current_user: User = Depends(get_verified_user),
    db: Session = Depends(get_db)
):
    """Get all invitations for a forum (its creator, or site staff)"""
    get_managed_forum(forum_id, current_user, db, "Only the forum creator can view invitations")
    return db.query(ForumInvitation).options(
        selectinload(ForumInvitation.invitee)
    ).filter(ForumInvitation.forum_id == forum_id).all()

@router.post("/forums/{forum_id}/invitations/{invitation_id}/accept")
def accept_forum_invitation(
    forum_id: int,
    invitation_id: int,
    background: BackgroundTasks,
    current_user: User = Depends(get_verified_user),
    db: Session = Depends(get_db)
):
    """Accept a forum invitation"""
    invitation = db.query(ForumInvitation).filter(
        ForumInvitation.id == invitation_id,
        ForumInvitation.forum_id == forum_id,
        ForumInvitation.invitee_id == current_user.id,
        ForumInvitation.status == "pending"
    ).first()
    if not invitation:
        raise HTTPException(status_code=404, detail="Invitation not found or already processed")

    forum = get_forum_or_404(forum_id, db)
    add_forum_member(forum, current_user.id, db)
    invitation.status = "accepted"
    invitation.responded_at = datetime.utcnow()
    db.commit()

    notify_later(background, db, "send_forum_invitation_accepted_notification", user_id=invitation.inviter_id,
                 invitee_username=current_user.username, forum_title=forum.title)
    return {"message": "Successfully joined the forum"}

@router.post("/forums/{forum_id}/invitations/{invitation_id}/decline")
def decline_forum_invitation(
    forum_id: int,
    invitation_id: int,
    current_user: User = Depends(get_verified_user),
    db: Session = Depends(get_db)
):
    """Decline a forum invitation"""
    # Check if invitation exists and belongs to current user
    invitation = db.query(ForumInvitation).filter(
        ForumInvitation.id == invitation_id,
        ForumInvitation.forum_id == forum_id,
        ForumInvitation.invitee_id == current_user.id,
        ForumInvitation.status == "pending"
    ).first()
    
    if not invitation:
        raise HTTPException(status_code=404, detail="Invitation not found or already processed")
    
    # Update invitation status
    invitation.status = "declined"
    invitation.responded_at = datetime.utcnow()
    
    db.commit()
    
    return {"message": "Invitation declined"}

# Forum Join Request Endpoints
@router.post("/forums/{forum_id}/request-join", response_model=ForumJoinRequestSchema)
def request_to_join_forum(
    forum_id: int,
    background: BackgroundTasks,
    current_user: User = Depends(get_verified_user),
    db: Session = Depends(get_db)
):
    """Request to join a private forum"""
    forum = get_forum_or_404(forum_id, db)
    if not forum.is_approved:
        raise HTTPException(status_code=404, detail="Forum not found")
    if not forum.is_private:
        raise HTTPException(status_code=400, detail="Forum is public, use join endpoint")

    membership = db.query(ForumMembership).filter(
        ForumMembership.forum_id == forum_id,
        ForumMembership.user_id == current_user.id
    ).first()
    if membership and membership.is_banned:
        raise HTTPException(status_code=403, detail="You are banned from this forum")
    if membership and membership.is_active:
        raise HTTPException(status_code=400, detail="Already a member of this forum")
    if db.query(ForumJoinRequest).filter(
        ForumJoinRequest.forum_id == forum_id,
        ForumJoinRequest.user_id == current_user.id,
        ForumJoinRequest.status == "pending"
    ).first():
        raise HTTPException(status_code=400, detail="Join request already sent")

    db_request = ForumJoinRequest(
        forum_id=forum_id,
        user_id=current_user.id,
        status="pending"
    )
    db.add(db_request)
    db.commit()
    db.refresh(db_request)

    notify_later(background, db, "send_forum_join_request_notification", user_id=forum.creator_id,
                 requester_username=current_user.username, forum_title=forum.title, forum_id=forum.id,
                 request_id=db_request.id)
    return db_request

@router.delete("/forums/{forum_id}/retract-request")
def retract_join_request(
    forum_id: int,
    current_user: User = Depends(get_verified_user),
    db: Session = Depends(get_db)
):
    """Retract a pending join request for a private forum"""
    # Check if forum exists
    forum = db.query(Forum).filter(Forum.id == forum_id).first()
    if not forum:
        raise HTTPException(status_code=404, detail="Forum not found")
    
    # Find the pending request
    existing_request = db.query(ForumJoinRequest).filter(
        ForumJoinRequest.forum_id == forum_id,
        ForumJoinRequest.user_id == current_user.id,
        ForumJoinRequest.status == "pending"
    ).first()
    
    if not existing_request:
        raise HTTPException(status_code=404, detail="No pending request found")
    
    # Delete only the notification about this request; the creator may have others waiting
    for notification in db.query(Notification).filter(
        Notification.user_id == forum.creator_id,
        Notification.type == "forum_join_request"
    ):
        if (notification.data or {}).get("request_id") == existing_request.id:
            db.delete(notification)
    
    db.delete(existing_request)
    db.commit()
    
    return {"message": "Join request retracted successfully"}

@router.get("/forums/{forum_id}/join-requests", response_model=List[ForumJoinRequestSchema])
def get_forum_join_requests(
    forum_id: int,
    current_user: User = Depends(get_verified_user),
    db: Session = Depends(get_db)
):
    """Get all join requests for a forum (its creator, or site staff)"""
    get_managed_forum(forum_id, current_user, db, "Only the forum creator can view join requests")
    return db.query(ForumJoinRequest).options(
        selectinload(ForumJoinRequest.user)
    ).filter(ForumJoinRequest.forum_id == forum_id).all()

@router.post("/forums/{forum_id}/join-requests/{request_id}/accept")
def accept_join_request(
    forum_id: int,
    request_id: int,
    background: BackgroundTasks,
    current_user: User = Depends(get_verified_user),
    db: Session = Depends(get_db)
):
    """Accept a join request (forum creator, or site staff)"""
    forum = get_managed_forum(forum_id, current_user, db, "Only the forum creator can accept requests")
    join_request = get_pending_join_request(forum_id, request_id, db)
    add_forum_member(forum, join_request.user_id, db)
    join_request.status = "accepted"
    join_request.responded_at = datetime.utcnow()
    db.commit()

    notify_later(background, db, "send_forum_join_request_accepted_notification", user_id=join_request.user_id,
                 forum_title=forum.title, forum_id=forum.id)
    return {"message": "Join request accepted"}

@router.post("/forums/{forum_id}/join-requests/{request_id}/decline")
def decline_join_request(
    forum_id: int,
    request_id: int,
    background: BackgroundTasks,
    current_user: User = Depends(get_verified_user),
    db: Session = Depends(get_db)
):
    """Decline a join request (forum creator, or site staff)"""
    forum = get_managed_forum(forum_id, current_user, db, "Only the forum creator can decline requests")
    join_request = get_pending_join_request(forum_id, request_id, db)
    join_request.status = "declined"
    join_request.responded_at = datetime.utcnow()
    db.commit()

    notify_later(background, db, "send_forum_join_request_declined_notification", user_id=join_request.user_id,
                 forum_title=forum.title)
    return {"message": "Join request declined"}

@router.get("/forums/{forum_id}/invite-users")
def get_users_for_invitation(
    forum_id: int,
    search: str = "",
    tab: str = "all",  # "all", "following", "followers"
    current_user: User = Depends(get_verified_user),
    db: Session = Depends(get_db)
):
    """Get users that can be invited to a forum"""
    # Check if forum exists and user is creator
    forum = db.query(Forum).filter(Forum.id == forum_id).first()
    if not forum:
        raise HTTPException(status_code=404, detail="Forum not found")
    
    if forum.creator_id != current_user.id and not is_staff(current_user):
        raise HTTPException(status_code=403, detail="Only the forum creator can invite users")
    
    # Get existing members to exclude them
    existing_members = db.query(ForumMembership.user_id).filter(
        ForumMembership.forum_id == forum_id,
        or_(ForumMembership.is_active == True, ForumMembership.is_banned == True)
    ).all()
    existing_member_ids = [member[0] for member in existing_members]
    
    # Get existing invitations to exclude them
    existing_invitations = db.query(ForumInvitation.invitee_id).filter(
        ForumInvitation.forum_id == forum_id,
        ForumInvitation.status == "pending"
    ).all()
    existing_invitation_ids = [invitation[0] for invitation in existing_invitations]
    
    # Build query based on tab
    query = db.query(User).filter(
        User.id != current_user.id,  # Don't include self
        User.is_active == True,
        User.is_verified == True,
        ~User.id.in_(existing_member_ids)  # Only exclude existing members, not pending invitations
    )
    
    if tab == "following":
        # Only users that current user follows
        following_ids = db.query(Follow.following_id).filter(Follow.follower_id == current_user.id).all()
        following_ids = [f[0] for f in following_ids]
        query = query.filter(User.id.in_(following_ids))
    elif tab == "followers":
        # Only users that follow current user
        follower_ids = db.query(Follow.follower_id).filter(Follow.following_id == current_user.id).all()
        follower_ids = [f[0] for f in follower_ids]
        query = query.filter(User.id.in_(follower_ids))
    # "all" tab includes all users
    
    # Apply search filter
    if search:
        query = query.filter(User.username.ilike(f"%{search}%"))
    
    # Limit to 5 results
    users = query.limit(5).all()
    
    # Format response
    results = []
    for user in users:
        # Check if user is already a member
        is_member = user.id in existing_member_ids
        
        # Check if user has pending invitation
        has_pending_invitation = user.id in existing_invitation_ids
        
        results.append({
            "id": user.id,
            "username": user.username,
            "profile_picture": user.profile_picture,
            "bio": user.bio,
            "is_member": is_member,
            "has_pending_invitation": has_pending_invitation
        })
    
    return {"users": results}

@router.delete("/forums/{forum_id}")
def delete_forum(
    forum_id: int,
    background: BackgroundTasks,
    current_user: User = Depends(get_verified_user),
    db: Session = Depends(get_db)
):
    """Delete a forum (its creator, or a site administrator). Problems return to their authors as drafts."""
    forum = get_forum_or_404(forum_id, db)
    if forum.creator_id != current_user.id and current_user.role != "admin" and not is_super_admin(current_user):
        raise HTTPException(status_code=403, detail="Only the forum creator can delete the forum")

    remove_forum(forum, current_user, background, db)
    return {"message": "Forum deleted successfully"}


# ==================== DRAFT ENDPOINTS ====================

@router.post("/drafts", response_model=DraftResponse)
def create_draft(
    draft: DraftCreate,
    current_user: User = Depends(get_verified_user),
    db: Session = Depends(get_db)
):
    """Create a new draft"""
    db_draft = Draft(
        title=draft.title,
        description=draft.description,
        subject=draft.subject,
        level=draft.level,
        competition_level=draft.competition_level,
        year=draft.year,
        tags=draft.tags,
        author_id=current_user.id
    )
    db.add(db_draft)
    db.commit()
    db.refresh(db_draft)
    
    return db_draft

@router.get("/drafts", response_model=List[DraftResponse])
def get_user_drafts(
    current_user: User = Depends(get_verified_user),
    db: Session = Depends(get_db)
):
    """Get all drafts for the current user"""
    drafts = db.query(Draft).filter(Draft.author_id == current_user.id).order_by(Draft.updated_at.desc()).all()
    return drafts

@router.get("/drafts/{draft_id}", response_model=DraftResponse)
def get_draft(
    draft_id: int,
    current_user: User = Depends(get_verified_user),
    db: Session = Depends(get_db)
):
    """Get a specific draft by ID"""
    draft = db.query(Draft).filter(
        Draft.id == draft_id,
        Draft.author_id == current_user.id
    ).first()
    
    if not draft:
        raise HTTPException(status_code=404, detail="Draft not found")
    
    return draft

@router.put("/drafts/{draft_id}", response_model=DraftResponse)
def update_draft(
    draft_id: int,
    draft_update: DraftUpdate,
    current_user: User = Depends(get_verified_user),
    db: Session = Depends(get_db)
):
    """Update an existing draft"""
    draft = db.query(Draft).filter(
        Draft.id == draft_id,
        Draft.author_id == current_user.id
    ).first()
    
    if not draft:
        raise HTTPException(status_code=404, detail="Draft not found")
    
    # Update only provided fields
    update_data = draft_update.model_dump(exclude_unset=True)
    for field, value in update_data.items():
        setattr(draft, field, value)
    
    draft.updated_at = datetime.utcnow()
    db.commit()
    db.refresh(draft)
    
    return draft

@router.delete("/drafts/{draft_id}")
def delete_draft(
    draft_id: int,
    current_user: User = Depends(get_verified_user),
    db: Session = Depends(get_db)
):
    """Delete a draft"""
    draft = db.query(Draft).filter(
        Draft.id == draft_id,
        Draft.author_id == current_user.id
    ).first()
    
    if not draft:
        raise HTTPException(status_code=404, detail="Draft not found")
    
    db.delete(draft)
    db.commit()
    
    return {"message": "Draft deleted successfully"}

@router.post("/drafts/{draft_id}/publish", response_model=ProblemResponse)
def publish_draft(
    draft_id: int,
    current_user: User = Depends(get_verified_user),
    db: Session = Depends(get_db)
):
    """Publish a draft as a new problem"""
    draft = db.query(Draft).filter(
        Draft.id == draft_id,
        Draft.author_id == current_user.id
    ).first()
    if not draft:
        raise HTTPException(status_code=404, detail="Draft not found")

    # Drafts may be incomplete, a published problem may not.
    if not all((value or "").strip() for value in (draft.title, draft.description, draft.subject)):
        raise HTTPException(status_code=400, detail="Add a title, description and subject before publishing")
    problem = ProblemCreate(title=draft.title, description=draft.description, subject=draft.subject,
                            level=draft.level, competition_level=draft.competition_level,
                            year=draft.year, tags=draft.tags)
    validate_problem(problem, db)

    # One transaction: the draft disappears only if the problem was really published.
    db_problem = Problem(**problem.model_dump(), author_id=current_user.id)
    db.add(db_problem)
    db.delete(draft)
    db.commit()
    db.refresh(db_problem)
    return problem_card(db_problem, db)



# Password Change Endpoints
@router.post("/verify-password")
def verify_user_password(
    request: PasswordVerifyRequest,
    current_user: User = Depends(get_verified_user),
    db: Session = Depends(get_db)
):
    """Verify user's current password"""
    require_current_password(current_user, request.old_password, db, "Incorrect password")
    return {"message": "Password verified successfully"}

@router.post("/change-password")
def change_password(
    request: PasswordChangeRequest,
    current_user: User = Depends(get_verified_user),
    db: Session = Depends(get_db)
):
    """Change the password and sign out every other device"""
    session_id = current_user.current_session_id
    require_current_password(current_user, request.old_password, db, "Incorrect old password")
    validate_new_password(request.new_password, db)
    current_user.password_hash = hash_password(request.new_password)
    revoke_sessions(current_user.id, db, keep_session_id=session_id)
    db.commit()
    return {"message": "Password changed successfully"}

# Online Status Endpoints
@router.post("/forums/{forum_id}/online")
def mark_user_online(
    forum_id: int,
    current_user: User = Depends(get_verified_user),
    db: Session = Depends(get_db)
):
    """Mark user as online in a forum"""
    # Check if forum exists
    forum = db.query(Forum).filter(Forum.id == forum_id).first()
    if not forum:
        raise HTTPException(status_code=404, detail="Forum not found")
    
    # Check if user is a member
    membership = db.query(ForumMembership).filter(
        ForumMembership.forum_id == forum_id,
        ForumMembership.user_id == current_user.id,
        ForumMembership.is_active == True
    ).first()
    
    if not membership:
        raise HTTPException(status_code=403, detail="Not a member of this forum")
    
    # Update or create online status
    online_status = db.query(UserOnlineStatus).filter(
        UserOnlineStatus.user_id == current_user.id,
        UserOnlineStatus.forum_id == forum_id
    ).first()
    
    last_seen = online_status.last_heartbeat if online_status else None
    if online_status:
        online_status.last_heartbeat = datetime.utcnow()
        online_status.is_online = True
    else:
        online_status = UserOnlineStatus(
            user_id=current_user.id,
            forum_id=forum_id,
            last_heartbeat=datetime.utcnow(),
            is_online=True
        )
        db.add(online_status)
    
    db.commit()
    
    # The chat marks the messages that arrived after this moment as new.
    return {"message": "Marked as online", "last_seen": last_seen}

@router.delete("/forums/{forum_id}/online")
def mark_user_offline(
    forum_id: int,
    current_user: User = Depends(get_verified_user),
    db: Session = Depends(get_db)
):
    """Mark user as offline in a forum"""
    online_status = db.query(UserOnlineStatus).filter(
        UserOnlineStatus.user_id == current_user.id,
        UserOnlineStatus.forum_id == forum_id
    ).first()
    
    if online_status:
        # Everything until this moment was on the member's screen.
        if online_status.is_online:
            online_status.last_heartbeat = datetime.utcnow()
        online_status.is_online = False
        db.commit()
    
    return {"message": "Marked as offline"}

@router.get("/forums/{forum_id}/online-count")
def get_online_count(
    forum_id: int,
    current_user: User = Depends(get_verified_user),
    db: Session = Depends(get_db)
):
    """Get count of online users in a forum"""
    # Check if user is a member
    membership = db.query(ForumMembership).filter(
        ForumMembership.forum_id == forum_id,
        ForumMembership.user_id == current_user.id,
        ForumMembership.is_active == True
    ).first()
    
    if not membership:
        raise HTTPException(status_code=403, detail="Not a member of this forum")
    
    # Production-ready cleanup and counting
    cutoff_time = datetime.utcnow() - timedelta(minutes=1)  # 1 minute for testing
    
    # Clean up old online statuses (mark as offline if no heartbeat in 1 minute)
    old_online_users = db.query(UserOnlineStatus).filter(
        UserOnlineStatus.forum_id == forum_id,
        UserOnlineStatus.is_online == True,
        UserOnlineStatus.last_heartbeat <= cutoff_time
    ).all()
    
    if old_online_users:
        for user_status in old_online_users:
            user_status.is_online = False
    
    # Count online users (active within last 1 minute)
    online = db.query(User).join(UserOnlineStatus, UserOnlineStatus.user_id == User.id).filter(
        UserOnlineStatus.forum_id == forum_id,
        UserOnlineStatus.is_online == True,
        UserOnlineStatus.last_heartbeat > cutoff_time
    ).order_by(User.username).all()
    members = [PublicUser.model_validate(member) for member in online]
    
    db.commit()
    
    return {"online_count": len(members), "members": members}

@router.post("/forums/{forum_id}/typing")
def set_typing_status(
    forum_id: int,
    is_typing: bool = Form(...),
    current_user: User = Depends(get_verified_user),
    db: Session = Depends(get_db)
):
    """Set user's typing status in a forum"""
    require_forum_member(forum_id, current_user, db)
    typing_status = db.query(UserOnlineStatus).filter(
        UserOnlineStatus.user_id == current_user.id,
        UserOnlineStatus.forum_id == forum_id
    ).first()

    if typing_status:
        typing_status.is_typing = is_typing
        if is_typing:
            typing_status.last_typing = datetime.utcnow()
    else:
        typing_status = UserOnlineStatus(
            user_id=current_user.id,
            forum_id=forum_id,
            is_typing=is_typing,
            last_typing=datetime.utcnow() if is_typing else None
        )
        db.add(typing_status)

    db.commit()

    return {"message": "Typing status updated"}

@router.get("/forums/{forum_id}/typing")
def get_typing_users(
    forum_id: int,
    current_user: User = Depends(get_verified_user),
    db: Session = Depends(get_db)
):
    """Get users currently typing in a forum"""
    require_forum_member(forum_id, current_user, db)

    # Get users typing within last 5 seconds
    cutoff_time = datetime.utcnow() - timedelta(seconds=5)
    typing_users = db.query(User).join(UserOnlineStatus, UserOnlineStatus.user_id == User.id).filter(
        UserOnlineStatus.forum_id == forum_id,
        UserOnlineStatus.is_typing == True,
        UserOnlineStatus.last_typing > cutoff_time,
        UserOnlineStatus.user_id != current_user.id  # Exclude current user
    ).all()
    return {"typing_users": [{"user_id": user.id, "username": user.username} for user in typing_users]}


@router.post("/forums/{forum_id}/messages/{message_id}/pin")
async def pin_message(
    forum_id: int,
    message_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_verified_user)
):
    """Pin a message in the forum (only forum creator can pin)"""
    try:
        # Check if user is the forum creator
        forum = db.query(Forum).filter(Forum.id == forum_id).first()
        if not forum:
            raise HTTPException(status_code=404, detail="Forum not found")
        
        # Check if user has permission to pin messages
        if not check_forum_permission(db, forum_id, current_user.id, 'pin'):
            raise HTTPException(status_code=403, detail="You don't have permission to pin messages")
        
        # Get the message
        message = db.query(ForumMessage).filter(
            ForumMessage.id == message_id,
            ForumMessage.forum_id == forum_id
        ).first()
        
        if not message:
            raise HTTPException(status_code=404, detail="Message not found")
        
        # Unpin any currently pinned message
        db.query(ForumMessage).filter(
            ForumMessage.forum_id == forum_id,
            ForumMessage.is_pinned == True
        ).update({"is_pinned": False})
        
        # Pin the new message
        message.is_pinned = True
        db.commit()
        
        return {"message": "Message pinned successfully"}
    except HTTPException:
        raise
    except Exception as e:
        db.rollback()
        logger.exception("Unexpected forum error")
        raise HTTPException(status_code=500, detail="Something went wrong. Please try again.")


@router.delete("/forums/{forum_id}/messages/unpin")
async def unpin_message(
    forum_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_verified_user)
):
    """Unpin the currently pinned message (only forum creator can unpin)"""
    try:
        # Check if user is the forum creator
        forum = db.query(Forum).filter(Forum.id == forum_id).first()
        if not forum:
            raise HTTPException(status_code=404, detail="Forum not found")
        
        # Check if user has permission to unpin messages
        if not check_forum_permission(db, forum_id, current_user.id, 'pin'):
            raise HTTPException(status_code=403, detail="You don't have permission to unpin messages")
        
        # Unpin the currently pinned message
        result = db.query(ForumMessage).filter(
            ForumMessage.forum_id == forum_id,
            ForumMessage.is_pinned == True
        ).update({"is_pinned": False})
        
        if result == 0:
            raise HTTPException(status_code=404, detail="No pinned message found")
        
        db.commit()
        
        return {"message": "Message unpinned successfully"}
    except HTTPException:
        raise
    except Exception as e:
        db.rollback()
        logger.exception("Unexpected forum error")
        raise HTTPException(status_code=500, detail="Something went wrong. Please try again.")


@router.delete("/forums/{forum_id}/messages/{message_id}")
def delete_message(
    forum_id: int,
    message_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_verified_user)
):
    """Delete a message with its replies (its author, forum moderators, or site staff)"""
    require_forum_member(forum_id, current_user, db, "Must be a member to delete messages")
    message = db.query(ForumMessage).filter(
        ForumMessage.id == message_id,
        ForumMessage.forum_id == forum_id
    ).first()
    if not message:
        raise HTTPException(status_code=404, detail="Message not found")
    if message.author_id != current_user.id and not check_forum_permission(
            db, forum_id, current_user.id, 'moderate'):
        raise HTTPException(status_code=403, detail="You don't have permission to delete messages")

    db.query(ForumReply).filter(ForumReply.parent_message_id == message_id).delete(synchronize_session=False)
    db.delete(message)
    db.commit()
    return {"message": "Message deleted successfully"}


@router.delete("/forums/{forum_id}/members/{member_id}")
async def kick_member(
    forum_id: int,
    member_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_verified_user)
):
    """Kick a member from the forum (only forum creator can kick)"""
    try:
        # Check if user is the forum creator
        forum = db.query(Forum).filter(Forum.id == forum_id).first()
        if not forum:
            raise HTTPException(status_code=404, detail="Forum not found")
        
        # Check if user has permission to kick members
        if not check_forum_permission(db, forum_id, current_user.id, 'kick'):
            raise HTTPException(status_code=403, detail="You don't have permission to kick members")
        
        # Get the membership
        membership = db.query(ForumMembership).filter(
            ForumMembership.id == member_id,
            ForumMembership.forum_id == forum_id
        ).first()
        
        if not membership:
            raise HTTPException(status_code=404, detail="Member not found")
        
        # Can't kick the creator
        if membership.user_id == forum.creator_id:
            raise HTTPException(status_code=403, detail="Cannot kick the forum creator")
        # Forum moderators manage members, not each other
        if membership.role == "moderator" and forum.creator_id != current_user.id and not is_staff(current_user):
            raise HTTPException(status_code=403, detail="Only the forum creator can remove a moderator")
        
        # Remove the membership
        db.delete(membership)
        db.commit()
        
        return {"message": "Member kicked successfully"}
    except HTTPException:
        raise
    except Exception as e:
        db.rollback()
        logger.exception("Unexpected forum error")
        raise HTTPException(status_code=500, detail="Something went wrong. Please try again.")


@router.post("/forums/{forum_id}/members/{member_id}/ban")
async def ban_member(
    forum_id: int,
    member_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_verified_user)
):
    """Ban a member from the forum (only forum creator can ban)"""
    try:
        # Check if user is the forum creator
        forum = db.query(Forum).filter(Forum.id == forum_id).first()
        if not forum:
            raise HTTPException(status_code=404, detail="Forum not found")
        
        if forum.creator_id != current_user.id and not is_staff(current_user):
            raise HTTPException(status_code=403, detail="Only forum creator can ban members")
        
        # Get the membership
        membership = db.query(ForumMembership).filter(
            ForumMembership.id == member_id,
            ForumMembership.forum_id == forum_id
        ).first()
        
        if not membership:
            raise HTTPException(status_code=404, detail="Member not found")
        
        # Can't ban the creator
        if membership.user_id == forum.creator_id:
            raise HTTPException(status_code=403, detail="Cannot ban the forum creator")
        
        # Mark as banned
        membership.is_banned = True
        membership.is_active = False
        db.commit()
        
        return {"message": "Member banned successfully"}
    except HTTPException:
        raise

@router.get("/forums/{forum_id}/banned-members", response_model=List[ForumMembershipSchema])
def get_banned_members(
    forum_id: int,
    current_user: User = Depends(get_verified_user),
    db: Session = Depends(get_db)
):
    """Get all banned members of a forum (its creator, or site staff)"""
    get_managed_forum(forum_id, current_user, db, "Only the forum creator can view banned members")
    return db.query(ForumMembership).options(
        selectinload(ForumMembership.user)
    ).filter(
        ForumMembership.forum_id == forum_id,
        ForumMembership.is_banned == True
    ).all()

@router.post("/forums/{forum_id}/members/{member_id}/unban")
async def unban_member(
    forum_id: int,
    member_id: int,
    current_user: User = Depends(get_verified_user),
    db: Session = Depends(get_db)
):
    """Unban a member from a forum (creator only)"""
    try:
        # Get forum
        forum = db.query(Forum).filter(Forum.id == forum_id).first()
        if not forum:
            raise HTTPException(status_code=404, detail="Forum not found")
        
        # Check if user is the creator or admin/moderator
        if forum.creator_id != current_user.id and not is_staff(current_user):
            raise HTTPException(status_code=403, detail="Only the forum creator can unban members")
        
        # Get membership
        membership = db.query(ForumMembership).filter(
            ForumMembership.id == member_id,
            ForumMembership.forum_id == forum_id
        ).first()
        
        if not membership:
            raise HTTPException(status_code=404, detail="Membership not found")
        
        if not membership.is_banned:
            raise HTTPException(status_code=400, detail="Member is not banned")
        
        # Unban the member
        membership.is_banned = False
        membership.is_active = True
        membership.role = "member"
        db.commit()
        
        return {"message": "Member unbanned successfully"}
    except HTTPException:
        raise
    except Exception as e:
        db.rollback()
        logger.exception("Unexpected forum error")
        raise HTTPException(status_code=500, detail="Something went wrong. Please try again.")

@router.post("/forums/{forum_id}/members/{member_id}/assign-role")
async def assign_member_role(
    forum_id: int,
    member_id: int,
    role_data: dict,
    current_user: User = Depends(get_verified_user),
    db: Session = Depends(get_db)
):
    """Assign a role to a forum member (creator only)"""
    try:
        # Get forum
        forum = db.query(Forum).filter(Forum.id == forum_id).first()
        if not forum:
            raise HTTPException(status_code=404, detail="Forum not found")
        
        # Check if user is the creator or admin/moderator
        if forum.creator_id != current_user.id and not is_staff(current_user):
            raise HTTPException(status_code=403, detail="Only the forum creator can assign roles")
        
        # Get membership
        membership = db.query(ForumMembership).filter(
            ForumMembership.id == member_id,
            ForumMembership.forum_id == forum_id
        ).first()
        
        if not membership:
            raise HTTPException(status_code=404, detail="Membership not found")
        
        # Can't change creator's role
        if membership.user_id == forum.creator_id:
            raise HTTPException(status_code=403, detail="Cannot change creator's role")
        
        # Validate role
        valid_roles = ['member', 'moderator', 'helper']
        new_role = role_data.get('role')
        if new_role not in valid_roles:
            raise HTTPException(status_code=400, detail="Invalid role")
        
        # Update role
        membership.role = new_role
        db.commit()
        
        return {"message": f"Role updated to {new_role}"}
    except HTTPException:
        raise
    except Exception as e:
        db.rollback()
        logger.exception("Unexpected forum error")
        raise HTTPException(status_code=500, detail="Something went wrong. Please try again.")

# Thread/Reply Endpoints
@router.get("/forums/{forum_id}/messages/{message_id}/replies", response_model=List[ForumReplySchema])
def get_message_replies(
    forum_id: int,
    message_id: int,
    current_user: User = Depends(get_verified_user),
    db: Session = Depends(get_db)
):
    """Get all replies to a specific message"""
    get_readable_forum(forum_id, current_user, db)
    return db.query(ForumReply).options(
        selectinload(ForumReply.author)
    ).filter(
        ForumReply.forum_id == forum_id,
        ForumReply.parent_message_id == message_id,
        ForumReply.is_deleted == False
    ).order_by(ForumReply.created_at.asc()).all()

@router.post("/forums/{forum_id}/messages/{message_id}/replies", response_model=ForumReplySchema)
def create_message_reply(
    forum_id: int,
    message_id: int,
    reply_data: ForumReplyCreate,
    background: BackgroundTasks,
    current_user: User = Depends(get_verified_user),
    db: Session = Depends(get_db)
):
    """Create a reply to a message"""
    forum = require_forum_member(forum_id, current_user, db, "Access denied")
    validate_message(reply_data.content, db)
    parent_message = db.query(ForumMessage).filter(
        ForumMessage.id == message_id,
        ForumMessage.forum_id == forum_id
    ).first()
    if not parent_message:
        raise HTTPException(status_code=404, detail="Parent message not found")

    reply = ForumReply(
        content=reply_data.content,
        author_id=current_user.id,
        forum_id=forum_id,
        parent_message_id=message_id
    )
    db.add(reply)
    forum.last_activity = datetime.utcnow()
    db.commit()
    db.refresh(reply)

    if parent_message.author_id != current_user.id:
        notify_later(background, db, "send_forum_reply_notification", user_id=parent_message.author_id,
                     replier_username=current_user.username, forum_title=forum.title, forum_id=forum_id,
                     message_id=message_id)
    return reply

@router.delete("/forums/{forum_id}/replies/{reply_id}")
def delete_reply(
    forum_id: int,
    reply_id: int,
    current_user: User = Depends(get_verified_user),
    db: Session = Depends(get_db)
):
    """Delete a reply (its author, forum moderators, or site staff)"""
    require_forum_member(forum_id, current_user, db, "Access denied")
    reply = db.query(ForumReply).filter(
        ForumReply.id == reply_id,
        ForumReply.forum_id == forum_id
    ).first()
    if not reply:
        raise HTTPException(status_code=404, detail="Reply not found")
    if reply.author_id != current_user.id and not check_forum_permission(
            db, forum_id, current_user.id, 'moderate'):
        raise HTTPException(status_code=403, detail="You don't have permission to delete this reply")

    # Soft delete
    reply.is_deleted = True
    db.commit()
    return {"message": "Reply deleted successfully"}

@router.get("/forums/{forum_id}/messages/{message_id}/reply-count")
def get_reply_count(
    forum_id: int,
    message_id: int,
    current_user: User = Depends(get_verified_user),
    db: Session = Depends(get_db)
):
    """Get reply count for a message"""
    get_readable_forum(forum_id, current_user, db)
    return {"reply_count": db.query(ForumReply).filter(
        ForumReply.forum_id == forum_id,
        ForumReply.parent_message_id == message_id,
        ForumReply.is_deleted == False
    ).count()}


# Report Endpoints
def submit_report(report_type: str, target_id: int, reported_user_id: int, data: ReportBase, user: User,
                  background: BackgroundTasks, db: Session):
    """Store a report once, even if the member sends it again while it is open, and tell the staff."""
    if not get_settings_service(db).is_feature_enabled("reports"):
        raise HTTPException(status_code=403, detail="Reports are temporarily disabled")
    report = db.query(SiteReport).filter(
        SiteReport.reporter_id == user.id,
        SiteReport.report_type == report_type,
        SiteReport.target_id == target_id,
        SiteReport.status.in_(("pending", "under_review"))
    ).first()
    if not report:
        report = SiteReport(
            reporter_id=user.id,
            report_type=report_type,
            target_id=target_id,
            reason=data.category,
            description=data.description,
            status="pending"
        )
        db.add(report)
        db.commit()
        db.refresh(report)
        notify_later(background, db, "send_new_report_notifications", report_id=report.id,
                     reported_user_id=reported_user_id)
    return {"message": "Report submitted successfully", "report_id": report.id}


@router.post("/reports/comment")
def report_comment(
    data: CommentReport,
    background: BackgroundTasks,
    current_user: User = Depends(get_verified_user),
    db: Session = Depends(get_db)
):
    """Report a comment"""
    comment = db.get(Comment, data.comment_id)
    if not comment:
        raise HTTPException(status_code=404, detail="Comment not found")
    get_visible_problem(comment.problem_id, current_user, db)
    return submit_report("comment", comment.id, comment.author_id, data, current_user, background, db)


@router.post("/reports/message")
def report_message(
    data: MessageReport,
    background: BackgroundTasks,
    current_user: User = Depends(get_verified_user),
    db: Session = Depends(get_db)
):
    """Report a forum message"""
    message = db.get(ForumMessage, data.message_id)
    if not message:
        raise HTTPException(status_code=404, detail="Message not found")
    get_readable_forum(message.forum_id, current_user, db)
    return submit_report("message", message.id, message.author_id, data, current_user, background, db)


@router.post("/reports/user")
def report_user(
    data: UserReport,
    background: BackgroundTasks,
    current_user: User = Depends(get_verified_user),
    db: Session = Depends(get_db)
):
    """Report a user"""
    if data.user_id == current_user.id:
        raise HTTPException(status_code=400, detail="Cannot report yourself")
    if not db.get(User, data.user_id):
        raise HTTPException(status_code=404, detail="User not found")
    return submit_report("user", data.user_id, data.user_id, data, current_user, background, db)


@router.get("/reports/my-reports")
def get_my_reports(
    current_user: User = Depends(get_verified_user),
    db: Session = Depends(get_db)
):
    """The member's own reports, without the moderators' internal notes"""
    reports = db.query(SiteReport).filter(
        SiteReport.reporter_id == current_user.id
    ).order_by(SiteReport.created_at.desc()).all()
    return {"reports": [
        {
            "id": report.id,
            "report_type": report.report_type,
            "target_id": report.target_id,
            "reason": report.reason,
            "description": report.description,
            "status": report.status,
            "created_at": report.created_at,
            "reviewed_at": report.reviewed_at
        }
        for report in reports
    ]}

@router.post("/forgot-password")
def forgot_password(
    background: BackgroundTasks,
    request: Optional[ForgotPasswordRequest] = Body(None),
    email: Optional[str] = Query(None),
    db: Session = Depends(get_db)
):
    """Email a reset link. The answer is always the same, so it never reveals who has an account."""
    address = request.email if request else email
    if not address:
        raise HTTPException(status_code=400, detail="Email is required")
    message = {"message": "If the email exists, a password reset link has been sent."}

    user = find_user_by_email(address, db)
    if not user or not user.is_active:
        return message
    try:
        throttle(db, user, "password_reset", 3, 15 * 60)
    except HTTPException:
        return message

    reset_token = secrets.token_urlsafe(32)
    db.query(PasswordResetToken).filter(
        PasswordResetToken.user_id == user.id, PasswordResetToken.used == False
    ).update({"used": True}, synchronize_session=False)
    db.add(PasswordResetToken(
        user_id=user.id,
        token=hash_reset_token(reset_token),
        created_at=datetime.utcnow(),
        expires_at=datetime.utcnow() + timedelta(minutes=30),
        used=False,
    ))
    db.commit()

    background.add_task(email_service.send_password_reset_email, user.email, user.username,
                        f"{public_site_url()}/reset-password?token={reset_token}")
    return message

@router.post("/reset-password")
def reset_password(
    request: Optional[ResetPasswordRequest] = Body(None),
    token: Optional[str] = Query(None),
    new_password: Optional[str] = Query(None),
    db: Session = Depends(get_db)
):
    """Set a new password with an emailed link and sign out every device"""
    if request:
        token, new_password = request.token, request.new_password
    if not token or not new_password:
        raise HTTPException(status_code=400, detail="Token and new password are required")

    db_token = db.query(PasswordResetToken).filter(
        PasswordResetToken.token == hash_reset_token(token)).with_for_update().first()
    if not db_token or db_token.used or db_token.expires_at < datetime.utcnow():
        raise HTTPException(status_code=400, detail="Invalid or expired token.")

    validate_new_password(new_password, db)
    user = db.get(User, db_token.user_id)
    user.password_hash = hash_password(new_password)
    user.login_attempts = 0
    user.locked_until = None
    db.query(PasswordResetToken).filter(PasswordResetToken.user_id == user.id).update(
        {"used": True}, synchronize_session=False)
    revoke_sessions(user.id, db)
    db.commit()
    return {"message": "Password reset successfully"}

