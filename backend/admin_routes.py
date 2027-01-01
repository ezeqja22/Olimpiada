from datetime import datetime, timedelta
import time
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Query
from pydantic import BaseModel, Field, field_validator
from sqlalchemy import func, desc, or_
from sqlalchemy.orm import Session, selectinload

from access_control import moderation_target, role_rank
from account_service import anonymize_account, existing_accounts, is_deleted_account
from admin_dependencies import require_admin, require_admin_or_moderator
from auth.account_security import ban_expires_at
from database import get_db
from email_service import email_service, plain_text_to_html
from models import User, Forum, Problem, Comment, AdminAction, EmailCampaign, SiteReport, UserModerationHistory, ForumMembership, ForumMessage, ForumReply
from notification_service import notify_later
from phase1_service import is_super_admin, is_forum_admin
from settings_service import SETTING_RULES, list_settings, save_settings
# Removed notification cleanup service
try:
    import psutil
    PSUTIL_AVAILABLE = True
except ImportError:
    PSUTIL_AVAILABLE = False

router = APIRouter(prefix="/admin", tags=["admin"])

# Pydantic models for requests/responses
class UserUpdate(BaseModel):
    role: Optional[str] = None
    is_active: Optional[bool] = None
    is_banned: Optional[bool] = None
    ban_reason: Optional[str] = None

class EmailCampaignCreate(BaseModel):
    subject: str = Field(min_length=1, max_length=200)
    content: str = Field(min_length=1, max_length=20000)
    target_audience: str
    target_user_ids: Optional[List[int]] = None

class SettingsUpdate(BaseModel):
    settings: Dict[str, Any]

class OptionalModerationReason(BaseModel):
    reason: str = Field(default="", max_length=2000)
    report_id: Optional[int] = None

class ModerationReason(OptionalModerationReason):
    reason: str = Field(min_length=1, max_length=2000)

class BanRequest(ModerationReason):
    duration: Optional[int] = Field(default=None, ge=1, le=3650)  # days; empty means permanent

    @field_validator("duration", mode="before")
    @classmethod
    def permanent(cls, value):
        return None if value in ("", "permanent") else value

class ReportResolution(BaseModel):
    resolution: str = Field(min_length=1, max_length=5000)

class InvestigationNotes(BaseModel):
    notes: str = Field(default="", max_length=10000)

class ReportEmail(BaseModel):
    email_content: str = Field(min_length=1, max_length=10000)


def pagination(page: int, limit: int, total: int) -> dict:
    return {"page": page, "limit": limit, "total": total, "pages": (total + limit - 1) // limit}


def log_action(db: Session, admin: User, action_type: str, target_id: int, target_type: str, details: str):
    db.add(AdminAction(admin_id=admin.id, action_type=action_type, target_id=target_id,
                       target_type=target_type, details=details))


def get_report(report_id: int, db: Session) -> SiteReport:
    report = db.get(SiteReport, report_id)
    if not report:
        raise HTTPException(status_code=404, detail="Report not found")
    return report


def record_moderation(user: User, moderator: User, action_type: str, reason: str,
                      report_id: Optional[int], db: Session, duration: Optional[int] = None):
    if report_id is not None:
        get_report(report_id, db)
    db.add(UserModerationHistory(user_id=user.id, moderator_id=moderator.id, action_type=action_type,
                                 reason=reason, duration=duration, report_id=report_id))


def set_ban(user: User, moderator: User, reason: str, duration: Optional[int],
            report_id: Optional[int], db: Session):
    """Ban for `duration` days, or permanently without one. The history entry holds the length."""
    record_moderation(user, moderator, "time_ban" if duration else "ban", reason, report_id, db, duration)
    user.is_banned = True
    user.banned_at = datetime.utcnow()
    user.ban_reason = reason


def lift_ban(user: User, moderator: User, reason: str, report_id: Optional[int], db: Session):
    record_moderation(user, moderator, "unban", reason, report_id, db)
    user.is_banned = False
    user.banned_at = None
    user.ban_reason = None


# Dashboard endpoints
@router.get("/dashboard")
async def get_dashboard_stats(
    current_user: User = Depends(require_admin_or_moderator),
    db: Session = Depends(get_db)
):
    """Get admin dashboard statistics"""
    
    # User statistics
    total_users = existing_accounts(db).count()
    active_users = existing_accounts(db).filter(User.is_active == True).count()
    banned_users = db.query(User).filter(User.is_banned == True).count()
    new_users_today = db.query(User).filter(
        User.created_at >= datetime.utcnow().replace(hour=0, minute=0, second=0, microsecond=0)
    ).count()
    
    # Forum statistics
    total_forums = db.query(Forum).count()
    private_forums = db.query(Forum).filter(Forum.is_private == True).count()
    public_forums = total_forums - private_forums
    
    # Problem statistics
    total_problems = db.query(Problem).count()
    problems_today = db.query(Problem).filter(
        Problem.created_at >= datetime.utcnow().replace(hour=0, minute=0, second=0, microsecond=0)
    ).count()
    
    # Recent activity
    recent_users = existing_accounts(db).order_by(desc(User.created_at)).limit(5).all()
    recent_forums = db.query(Forum).order_by(desc(Forum.created_at)).limit(5).all()
    
    # Pending reports
    pending_reports = db.query(SiteReport).filter(SiteReport.status == "pending").count()
    
    return {
        "users": {
            "total": total_users,
            "active": active_users,
            "banned": banned_users,
            "new_today": new_users_today
        },
        "forums": {
            "total": total_forums,
            "public": public_forums,
            "private": private_forums
        },
        "problems": {
            "total": total_problems,
            "new_today": problems_today
        },
        "reports": {
            "pending": pending_reports
        },
        "pending_forums": db.query(Forum).filter(Forum.is_approved == False).count(),
        "recent_users": [
            {
                "id": user.id,
                "username": user.username,
                "email": user.email,
                "role": user.role,
                "created_at": user.created_at,
                "is_active": user.is_active
            } for user in recent_users
        ],
        "recent_forums": [
            {
                "id": forum.id,
                "title": forum.title,
                "creator": forum.creator.username,
                "is_private": forum.is_private,
                "created_at": forum.created_at
            } for forum in recent_forums
        ]
    }

# User management endpoints
@router.get("/users")
def get_users(
    page: int = Query(1, ge=1),
    limit: int = Query(20, ge=1, le=100),
    search: Optional[str] = None,
    role: Optional[str] = None,
    status: Optional[str] = None,
    current_user: User = Depends(require_admin_or_moderator),
    db: Session = Depends(get_db)
):
    """Get paginated list of users with filters"""
    query = existing_accounts(db)
    if search:
        query = query.filter(
            or_(
                User.username.ilike(f"%{search}%"),
                User.email.ilike(f"%{search}%")
            )
        )
    if role:
        query = query.filter(User.role == role)
    if status == "active":
        query = query.filter(User.is_active == True, or_(User.is_banned == False, User.is_banned.is_(None)))
    elif status == "banned":
        query = query.filter(User.is_banned == True)
    elif status == "inactive":
        query = query.filter(User.is_active == False)

    total = query.count()
    users = query.order_by(desc(User.created_at)).offset((page - 1) * limit).limit(limit).all()

    return {
        "users": [
            {
                "id": user.id,
                "username": user.username,
                "email": user.email,
                "role": user.role,
                "is_active": user.is_active,
                "is_banned": user.is_banned,
                "ban_reason": user.ban_reason,
                "banned_until": ban_expires_at(user, db),
                "created_at": user.created_at,
                "last_login": user.last_login
            } for user in users
        ],
        "pagination": pagination(page, limit, total)
    }

def review_forum(forum_id: int, approved: bool, background: BackgroundTasks, moderator: User, db: Session):
    forum = db.get(Forum, forum_id)
    if not forum:
        raise HTTPException(status_code=404, detail="Forum not found")
    changed = forum.is_approved != approved
    forum.is_approved = approved
    if changed:
        log_action(db, moderator, "approve_forum" if approved else "reject_forum", forum_id, "forum",
                   f"{'Approved' if approved else 'Rejected'} forum: {forum.title}")
    db.commit()
    if changed and forum.creator_id != moderator.id:
        notify_later(background, db, "send_forum_review_notification", user_id=forum.creator_id,
                     forum_title=forum.title, approved=approved)


@router.post("/forums/{forum_id}/approve")
def approve_forum(
    forum_id: int,
    background: BackgroundTasks,
    current_user: User = Depends(require_admin_or_moderator),
    db: Session = Depends(get_db)
):
    """Approve a forum, so that members can find it"""
    review_forum(forum_id, True, background, current_user, db)
    return {"message": "Forum approved successfully"}

@router.post("/forums/{forum_id}/reject")
def reject_forum(
    forum_id: int,
    background: BackgroundTasks,
    current_user: User = Depends(require_admin_or_moderator),
    db: Session = Depends(get_db)
):
    """Hide a forum from everyone except its creator and staff"""
    review_forum(forum_id, False, background, current_user, db)
    return {"message": "Forum rejected successfully"}

@router.get("/users/{user_id}")
async def get_user_details(
    user_id: int,
    current_user: User = Depends(require_admin_or_moderator),
    db: Session = Depends(get_db)
):
    """Get detailed information about a specific user"""
    
    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
    
    # Get user's forums
    user_forums = db.query(Forum).filter(Forum.creator_id == user_id).all()
    
    # Get user's problems
    user_problems = db.query(Problem).filter(Problem.author_id == user_id).all()
    
    # Get user's comments
    user_comments = db.query(Comment).filter(Comment.author_id == user_id).all()
    
    return {
        "user": {
            "id": user.id,
            "username": user.username,
            "email": user.email,
            "role": user.role,
            "is_active": user.is_active,
            "is_banned": user.is_banned,
            "ban_reason": user.ban_reason,
            "banned_at": user.banned_at,
            "created_at": user.created_at,
            "bio": user.bio,
            "is_verified": user.is_verified
        },
        "stats": {
            "forums_created": len(user_forums),
            "problems_submitted": len(user_problems),
            "comments_made": len(user_comments)
        },
        "forums": [
            {
                "id": forum.id,
                "title": forum.title,
                "is_private": forum.is_private,
                "created_at": forum.created_at
            } for forum in user_forums
        ]
    }

@router.put("/users/{user_id}")
def update_user(
    user_id: int,
    user_update: UserUpdate,
    current_user: User = Depends(require_admin),
    db: Session = Depends(get_db)
):
    """Update user information (admin only)"""
    user = db.get(User, user_id)
    if not user or is_deleted_account(user):
        raise HTTPException(status_code=404, detail="User not found")

    super_admin = is_super_admin(current_user)
    if user.id == current_user.id:
        if user_update.is_active is False or user_update.is_banned:
            raise HTTPException(status_code=403, detail="You cannot ban or deactivate your own account")
        if user_update.role is not None and user_update.role != user.role:
            raise HTTPException(status_code=403, detail="You cannot change your own role")
    elif role_rank(user) >= role_rank(current_user) and not super_admin:
        raise HTTPException(status_code=403, detail="Cannot modify another admin account")

    if user_update.role is not None and user_update.role != user.role:
        # Keep legacy user/moderator roles assignable alongside the new records.
        allowed_roles = {"user", "student", "teacher", "moderator", "reviewer", "admin", "super_admin"}
        promotion = (is_forum_admin(current_user) and user.role in ("student", "user", "teacher")
                     and not user.is_superuser and user_update.role in ("admin", "teacher"))
        if not (promotion or super_admin):
            raise HTTPException(status_code=403, detail="Insufficient role permissions")
        if user_update.role not in allowed_roles:
            raise HTTPException(status_code=422, detail="Invalid role")
        user.role = user_update.role
        # The old superuser flag would silently keep full rights after a demotion.
        user.is_superuser = user_update.role == "super_admin"

    if user_update.is_active is not None:
        user.is_active = user_update.is_active

    if user_update.is_banned is not None and user_update.is_banned != bool(user.is_banned):
        if user_update.is_banned:
            set_ban(user, current_user, user_update.ban_reason or "No reason provided", None, None, db)
        else:
            lift_ban(user, current_user, "Ban lifted", None, db)
    elif user_update.ban_reason is not None and user.is_banned:
        user.ban_reason = user_update.ban_reason

    changes = user_update.model_dump(exclude_none=True)
    log_action(db, current_user, "update_user", user_id, "user", f"Updated user {user.username}: {changes}")
    db.commit()

    return {"message": "User updated successfully"}

@router.delete("/users/{user_id}")
def delete_user(
    user_id: int,
    current_user: User = Depends(require_admin),
    db: Session = Depends(get_db)
):
    """Erase an account (admin only). Published content stays as "[deleted user]"."""
    user = moderation_target(user_id, current_user, db)
    log_action(db, current_user, "delete_user", user_id, "user", f"Deleted account #{user_id}")
    anonymize_account(user, db)
    db.commit()
    return {"message": "User deleted successfully"}

# Forum management endpoints
@router.get("/forums")
def get_forums(
    page: int = Query(1, ge=1),
    limit: int = Query(20, ge=1, le=100),
    search: Optional[str] = None,
    privacy: Optional[str] = None,
    current_user: User = Depends(require_admin_or_moderator),
    db: Session = Depends(get_db)
):
    """Get paginated list of forums with filters. Forums waiting for approval come first."""
    query = db.query(Forum)
    if search:
        query = query.filter(Forum.title.ilike(f"%{search}%"))
    if privacy == "private":
        query = query.filter(Forum.is_private == True)
    elif privacy == "public":
        query = query.filter(Forum.is_private == False)
    elif privacy == "pending":
        query = query.filter(Forum.is_approved == False)

    total = query.count()
    forums = query.options(selectinload(Forum.creator)).order_by(
        Forum.is_approved, desc(Forum.created_at)).offset((page - 1) * limit).limit(limit).all()
    members = dict(db.query(ForumMembership.forum_id, func.count(ForumMembership.id)).filter(
        ForumMembership.forum_id.in_([forum.id for forum in forums]), ForumMembership.is_active == True
    ).group_by(ForumMembership.forum_id).all())

    return {
        "forums": [
            {
                "id": forum.id,
                "title": forum.title,
                "description": forum.description,
                "creator": forum.creator.username,
                "is_private": forum.is_private,
                "is_approved": forum.is_approved,
                "member_count": members.get(forum.id, 0),
                "max_members": forum.max_members,
                "created_at": forum.created_at,
                "last_activity": forum.last_activity
            } for forum in forums
        ],
        "pagination": pagination(page, limit, total)
    }

@router.delete("/forums/{forum_id}")
def delete_forum(
    forum_id: int,
    background: BackgroundTasks,
    current_user: User = Depends(require_admin),
    db: Session = Depends(get_db)
):
    """Delete a forum (admin only). Its problems return to their authors as private drafts."""
    from auth.routes import remove_forum
    if not is_forum_admin(current_user):
        raise HTTPException(403, "Forum deletion restricted")

    forum = db.get(Forum, forum_id)
    if not forum:
        raise HTTPException(status_code=404, detail="Forum not found")
    log_action(db, current_user, "delete_forum", forum_id, "forum", f"Deleted forum: {forum.title}")
    remove_forum(forum, current_user, background, db)
    return {"message": "Forum deleted successfully"}

# Reports management
def report_target(report: SiteReport, db: Session):
    """The member responsible for the reported item, and the item itself while it still exists."""
    if report.report_type == "user":
        return db.get(User, report.target_id), None
    model, text_field = {
        "comment": (Comment, "text"),
        "message": (ForumMessage, "content"),
        "problem": (Problem, "title"),
        "forum": (Forum, "title"),
    }.get(report.report_type, (None, None))
    item = db.get(model, report.target_id) if model else None
    if not item:
        return None, None
    link = {
        "comment": lambda: f"/problem/{item.problem_id}",
        "message": lambda: f"/forum/{item.forum_id}",
        "problem": lambda: f"/problem/{item.id}",
        "forum": lambda: f"/forum/{item.id}",
    }[report.report_type]()
    user_id = item.creator_id if report.report_type == "forum" else item.author_id
    return db.get(User, user_id), {"text": getattr(item, text_field), "link": link}


@router.get("/reports")
def get_reports(
    page: int = Query(1, ge=1),
    limit: int = Query(20, ge=1, le=100),
    status: Optional[str] = None,
    current_user: User = Depends(require_admin_or_moderator),
    db: Session = Depends(get_db)
):
    """Get paginated list of reports"""
    query = db.query(SiteReport)
    if status:
        query = query.filter(SiteReport.status == status)
    total = query.count()
    reports = query.order_by(desc(SiteReport.created_at)).offset((page - 1) * limit).limit(limit).all()

    def card(report):
        target, content = report_target(report, db)
        return {
            "id": report.id,
            "report_type": report.report_type,
            "target_id": report.target_id,
            "target_username": target.username if target else None,
            "content": content,
            "reason": report.reason,
            "description": report.description,
            "status": report.status,
            "reporter": report.reporter.username,
            "reviewer": report.reviewer.username if report.reviewer else None,
            "assigned_to": report.assignee.username if report.assignee else None,
            "created_at": report.created_at,
            "reviewed_at": report.reviewed_at
        }
    return {"reports": [card(report) for report in reports], "pagination": pagination(page, limit, total)}

def close_report(report_id: int, status: str, resolution: str, moderator: User, db: Session):
    report = get_report(report_id, db)
    report.status = status
    report.reviewed_by = moderator.id
    report.reviewed_at = datetime.utcnow()
    report.resolution = resolution
    db.commit()


@router.put("/reports/{report_id}/resolve")
def resolve_report(
    report_id: int,
    data: ReportResolution,
    current_user: User = Depends(require_admin_or_moderator),
    db: Session = Depends(get_db)
):
    """Resolve a report"""
    close_report(report_id, "resolved", data.resolution, current_user, db)
    return {"message": "Report resolved successfully"}

@router.put("/reports/{report_id}/dismiss")
def dismiss_report(
    report_id: int,
    data: ModerationReason,
    current_user: User = Depends(require_admin_or_moderator),
    db: Session = Depends(get_db)
):
    """Dismiss a report"""
    close_report(report_id, "dismissed", f"Dismissed: {data.reason}", current_user, db)
    return {"message": "Report dismissed successfully"}

@router.put("/reports/{report_id}/assign")
async def assign_report(
    report_id: int,
    current_user: User = Depends(require_admin_or_moderator),
    db: Session = Depends(get_db)
):
    """Assign a report to the current user"""
    
    report = db.query(SiteReport).filter(SiteReport.id == report_id).first()
    if not report:
        raise HTTPException(status_code=404, detail="Report not found")
    
    if report.assigned_to:
        raise HTTPException(status_code=400, detail="Report is already assigned")
    
    report.assigned_to = current_user.id
    report.status = "under_review"
    report.investigation_notes = f"Assigned to {current_user.username} on {datetime.utcnow().strftime('%Y-%m-%d %H:%M')}"
    
    db.commit()
    
    return {"message": "Report assigned successfully"}

@router.put("/reports/{report_id}/investigation-notes")
def update_investigation_notes(
    report_id: int,
    data: InvestigationNotes,
    current_user: User = Depends(require_admin_or_moderator),
    db: Session = Depends(get_db)
):
    """Update investigation notes for a report"""
    report = get_report(report_id, db)
    if report.assigned_to != current_user.id:
        raise HTTPException(status_code=403, detail="You can only update notes for reports assigned to you")
    report.investigation_notes = data.notes
    db.commit()
    return {"message": "Investigation notes updated successfully"}

@router.post("/reports/{report_id}/send-email")
def send_report_email(
    report_id: int,
    data: ReportEmail,
    current_user: User = Depends(require_admin_or_moderator),
    db: Session = Depends(get_db)
):
    """Send email to reporter about report resolution"""
    report = get_report(report_id, db)
    if report.assigned_to != current_user.id:
        raise HTTPException(status_code=403, detail="You can only send emails for reports assigned to you")
    if report.status != "resolved":
        raise HTTPException(status_code=400, detail="Can only send emails for resolved reports")
    if is_deleted_account(report.reporter):
        raise HTTPException(status_code=400, detail="The reporter has deleted their account")

    english = report.reporter.preferred_language == "en"
    if not email_service.send_notification_email(
            report.reporter.email,
            "Olimpiada - Reply to your report" if english else "Olimpiada - Përgjigje për raportimin tënd",
            plain_text_to_html(data.email_content), language="en" if english else "sq"):
        raise HTTPException(status_code=503, detail="Failed to send email")
    report.email_sent = True
    report.email_content = data.email_content
    report.email_sent_at = datetime.utcnow()
    db.commit()
    return {"message": "Email sent successfully"}

@router.get("/reports/{report_id}")
async def get_report_details(
    report_id: int,
    current_user: User = Depends(require_admin_or_moderator),
    db: Session = Depends(get_db)
):
    """Get detailed information about a specific report"""
    
    report = db.query(SiteReport).options(
        selectinload(SiteReport.reporter),
        selectinload(SiteReport.assignee),
        selectinload(SiteReport.reviewer)
    ).filter(SiteReport.id == report_id).first()
    
    if not report:
        raise HTTPException(status_code=404, detail="Report not found")
    
    # Get target user information
    target, content = report_target(report, db)
    target_user = {
        "id": target.id,
        "username": target.username,
        "email": target.email,
        "is_banned": target.is_banned,
        "is_active": target.is_active
    } if target else None
    
    response_data = {
        "id": report.id,
        "report_type": report.report_type,
        "target_id": report.target_id,
        "reason": report.reason,
        "description": report.description,
        "status": report.status,
        "assigned_to": report.assignee.username if report.assignee else None,
        "investigation_notes": report.investigation_notes,
        "resolution": report.resolution,
        "email_sent": report.email_sent,
        "email_content": report.email_content,
        "email_sent_at": report.email_sent_at.isoformat() if report.email_sent_at else None,
        "created_at": report.created_at.isoformat(),
        "reviewed_at": report.reviewed_at.isoformat() if report.reviewed_at else None,
        "reporter": {
            "id": report.reporter.id,
            "username": report.reporter.username,
            "email": report.reporter.email
        },
        "target_user": target_user,
        "content": content
    }
    
    return response_data

# User moderation endpoints
@router.post("/users/{user_id}/warn")
def warn_user(
    user_id: int,
    data: ModerationReason,
    background: BackgroundTasks,
    current_user: User = Depends(require_admin_or_moderator),
    db: Session = Depends(get_db)
):
    """Warn a user. The member is told the reason."""
    user = moderation_target(user_id, current_user, db)
    record_moderation(user, current_user, "warn", data.reason, data.report_id, db)
    db.commit()
    notify_later(background, db, "send_warning_notification", user_id=user.id, reason=data.reason)
    return {"message": "User warned successfully"}

@router.post("/users/{user_id}/ban")
def ban_user(
    user_id: int,
    data: BanRequest,
    current_user: User = Depends(require_admin_or_moderator),
    db: Session = Depends(get_db)
):
    """Ban a user, for a number of days or permanently"""
    user = moderation_target(user_id, current_user, db)
    set_ban(user, current_user, data.reason, data.duration, data.report_id, db)
    db.commit()
    return {"message": "User banned successfully"}

@router.post("/users/{user_id}/unban")
def unban_user(
    user_id: int,
    data: OptionalModerationReason,
    current_user: User = Depends(require_admin_or_moderator),
    db: Session = Depends(get_db)
):
    """Unban a user"""
    user = moderation_target(user_id, current_user, db)
    lift_ban(user, current_user, data.reason or "Ban lifted", data.report_id, db)
    db.commit()
    return {"message": "User unbanned successfully"}

@router.post("/users/{user_id}/deactivate")
def deactivate_user(
    user_id: int,
    data: ModerationReason,
    current_user: User = Depends(require_admin_or_moderator),
    db: Session = Depends(get_db)
):
    """Deactivate a user account"""
    user = moderation_target(user_id, current_user, db)
    user.is_active = False
    record_moderation(user, current_user, "deactivate", data.reason, data.report_id, db)
    db.commit()
    return {"message": "User deactivated successfully"}

@router.post("/users/{user_id}/activate")
def activate_user(
    user_id: int,
    data: OptionalModerationReason,
    current_user: User = Depends(require_admin_or_moderator),
    db: Session = Depends(get_db)
):
    """Activate a user account"""
    user = moderation_target(user_id, current_user, db)
    user.is_active = True
    record_moderation(user, current_user, "activate", data.reason or "Account reactivated", data.report_id, db)
    db.commit()
    return {"message": "User activated successfully"}

@router.get("/users/{user_id}/moderation-history")
async def get_user_moderation_history(
    user_id: int,
    current_user: User = Depends(require_admin_or_moderator),
    db: Session = Depends(get_db)
):
    """Get moderation history for a user"""
    
    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
    
    history = db.query(UserModerationHistory).options(
        selectinload(UserModerationHistory.moderator),
        selectinload(UserModerationHistory.report)
    ).filter(UserModerationHistory.user_id == user_id).order_by(desc(UserModerationHistory.created_at)).all()
    
    return {
        "user": {
            "id": user.id,
            "username": user.username,
            "email": user.email,
            "is_banned": user.is_banned,
            "is_active": user.is_active
        },
        "history": [
            {
                "id": entry.id,
                "action_type": entry.action_type,
                "reason": entry.reason,
                "duration": entry.duration,
                "moderator": entry.moderator.username,
                "report_id": entry.report_id,
                "created_at": entry.created_at.isoformat()
            } for entry in history
        ]
    }

# Email campaigns
CAMPAIGN_ROLES = {
    "admins": ("admin", "super_admin"),
    "moderators": ("moderator", "reviewer"),
    # Older accounts have the role "user" or no role at all, newer ones "student".
    "users": ("user", "student"),
    "teachers": ("teacher",),
}


def campaign_recipients(audience: str, user_ids: Optional[List[int]], db: Session):
    """Members who can receive this campaign: confirmed, active and not banned."""
    query = existing_accounts(db).filter(
        User.is_active.is_(True), User.is_verified.is_(True), User.is_banned.is_not(True))
    if audience == "all":
        return query
    if audience == "marketing_opt_in":
        return query.filter(User.marketing_emails.is_(True))
    if audience == "specific":
        return query.filter(User.id.in_(user_ids or []))
    if audience in CAMPAIGN_ROLES:
        in_role = User.role.in_(CAMPAIGN_ROLES[audience])
        return query.filter(or_(in_role, User.role.is_(None)) if audience == "users" else in_role)
    raise HTTPException(status_code=422, detail="Unknown audience")


@router.post("/email/campaigns")
def create_email_campaign(
    campaign: EmailCampaignCreate,
    current_user: User = Depends(require_admin),
    db: Session = Depends(get_db)
):
    """Create a new email campaign"""
    email_campaign = EmailCampaign(
        subject=campaign.subject,
        content=campaign.content,
        target_audience=campaign.target_audience,
        target_user_ids=campaign.target_user_ids,
        created_by=current_user.id,
        recipient_count=campaign_recipients(campaign.target_audience, campaign.target_user_ids, db).count()
    )
    db.add(email_campaign)
    db.commit()
    return {"message": "Email campaign created successfully", "campaign_id": email_campaign.id}

@router.get("/email/campaigns")
async def get_email_campaigns(
    current_user: User = Depends(require_admin),
    db: Session = Depends(get_db)
):
    """Get all email campaigns"""
    
    campaigns = db.query(EmailCampaign).order_by(desc(EmailCampaign.created_at)).all()
    
    return [
        {
            "id": campaign.id,
            "subject": campaign.subject,
            "target_audience": campaign.target_audience,
            "status": campaign.status,
            "recipient_count": campaign.recipient_count,
            "created_by": campaign.creator.username,
            "created_at": campaign.created_at,
            "sent_at": campaign.sent_at
        } for campaign in campaigns
    ]

@router.post("/email/campaigns/{campaign_id}/send")
def send_email_campaign(
    campaign_id: int,
    current_user: User = Depends(require_admin),
    db: Session = Depends(get_db)
):
    """Send an email campaign. One that reached nobody can be tried again."""
    campaign = db.query(EmailCampaign).filter(EmailCampaign.id == campaign_id).with_for_update().first()
    if not campaign:
        raise HTTPException(status_code=404, detail="Campaign not found")
    if campaign.status not in ("draft", "failed"):
        raise HTTPException(status_code=400, detail="Campaign has already been sent")

    addresses = [user.email for user in campaign_recipients(campaign.target_audience, campaign.target_user_ids, db)]
    if not addresses:
        raise HTTPException(status_code=400, detail="No target users found for this campaign")

    # Claimed before the first email, so a double click cannot send everything twice.
    campaign.status = "sent"
    campaign.sent_at = datetime.utcnow()
    db.commit()

    body = plain_text_to_html(campaign.content)
    sent = sum(email_service.send_notification_email(address, campaign.subject, body) for address in addresses)
    if not sent:
        campaign.status = "failed"
        campaign.sent_at = None
        db.commit()
        raise HTTPException(status_code=503, detail="Failed to send campaign to any users")

    campaign.recipient_count = sent
    db.commit()
    return {
        "message": f"Campaign sent successfully to {sent} users",
        "successful_sends": sent,
        "failed_sends": len(addresses) - sent
    }

@router.get("/email/campaigns/{campaign_id}")
async def get_campaign_details(
    campaign_id: int,
    current_user: User = Depends(require_admin),
    db: Session = Depends(get_db)
):
    """Get detailed information about a specific campaign"""
    
    campaign = db.query(EmailCampaign).filter(EmailCampaign.id == campaign_id).first()
    if not campaign:
        raise HTTPException(status_code=404, detail="Campaign not found")
    
    return {
        "id": campaign.id,
        "subject": campaign.subject,
        "content": campaign.content,
        "target_audience": campaign.target_audience,
        "target_user_ids": campaign.target_user_ids,
        "status": campaign.status,
        "recipient_count": campaign.recipient_count,
        "created_by": campaign.creator.username,
        "created_at": campaign.created_at.isoformat(),
        "sent_at": campaign.sent_at.isoformat() if campaign.sent_at else None,
        "scheduled_at": campaign.scheduled_at.isoformat() if campaign.scheduled_at else None
    }

@router.delete("/email/campaigns/{campaign_id}")
async def delete_campaign(
    campaign_id: int,
    current_user: User = Depends(require_admin),
    db: Session = Depends(get_db)
):
    """Delete an email campaign"""
    
    campaign = db.query(EmailCampaign).filter(EmailCampaign.id == campaign_id).first()
    if not campaign:
        raise HTTPException(status_code=404, detail="Campaign not found")
    
    if campaign.status == "sent":
        raise HTTPException(status_code=400, detail="Cannot delete a campaign that has already been sent")
    
    db.delete(campaign)
    db.commit()
    
    return {"message": "Campaign deleted successfully"}

# Analytics
ACTIVITY_STEPS = {"1d": (8, timedelta(hours=3)), "7d": (7, timedelta(days=1)), "30d": (30, timedelta(days=1)),
                  "90d": (13, timedelta(days=7)), "1y": (12, timedelta(days=365 / 12))}


def activity_series(period: str, now: datetime, db: Session):
    """What was added in each part of the period, oldest first. The last part ends now."""
    parts, step = ACTIVITY_STEPS.get(period, ACTIVITY_STEPS["7d"])
    start = now - parts * step
    series = [{"start": (start + part * step).isoformat(), "users": 0, "problems": 0, "comments": 0, "messages": 0}
              for part in range(parts)]
    for name, model in (("users", User), ("problems", Problem), ("comments", Comment), ("messages", ForumMessage)):
        for (created_at,) in db.query(model.created_at).filter(model.created_at >= start, model.created_at <= now):
            series[min(int((created_at - start) / step), parts - 1)][name] += 1
    return series


@router.get("/analytics")
async def get_analytics(
    range: str = "7d",
    current_user: User = Depends(require_admin_or_moderator),
    db: Session = Depends(get_db)
):
    """Get analytics data for the admin dashboard"""
    
    # Calculate date range
    now = datetime.utcnow()
    if range == "1d":
        start_date = now - timedelta(days=1)
    elif range == "7d":
        start_date = now - timedelta(days=7)
    elif range == "30d":
        start_date = now - timedelta(days=30)
    elif range == "90d":
        start_date = now - timedelta(days=90)
    elif range == "1y":
        start_date = now - timedelta(days=365)
    else:
        start_date = now - timedelta(days=7)
    
    # User analytics
    new_users = db.query(User).filter(User.created_at >= start_date).count()
    total_users = existing_accounts(db).count()
    active_users = db.query(User).filter(User.is_active == True).count()
    
    # Calculate user activity rate (users with recent activity)
    recent_activity_users = db.query(User).join(Comment).filter(
        Comment.created_at >= start_date
    ).distinct().count()
    
    user_activity_rate = round((recent_activity_users / total_users * 100), 1) if total_users > 0 else 0
    
    # Forum analytics
    new_forums = db.query(Forum).filter(Forum.created_at >= start_date).count()
    
    # Problem analytics
    new_problems = db.query(Problem).filter(Problem.created_at >= start_date).count()
    total_comments = db.query(Comment).count()
    comments_in_period = db.query(Comment).filter(Comment.created_at >= start_date).count()
    
    # Calculate comments per day
    days = (now - start_date).days or 1
    comments_per_day = round(comments_in_period / days, 1)
    
    # Reports analytics
    total_reports = db.query(SiteReport).count()
    resolved_reports = db.query(SiteReport).filter(SiteReport.status == "resolved").count()
    
    # Top users by activity (problems + comments) in the selected time period
    # Use subqueries to get accurate counts
    problems_subquery = db.query(
        Problem.author_id,
        func.count(Problem.id).label('problems_count')
    ).filter(Problem.created_at >= start_date).group_by(Problem.author_id).subquery()
    
    comments_subquery = db.query(
        Comment.author_id,
        func.count(Comment.id).label('comments_count')
    ).filter(Comment.created_at >= start_date).group_by(Comment.author_id).subquery()
    
    top_users = db.query(
        User.id,
        User.username,
        func.coalesce(problems_subquery.c.problems_count, 0).label('problems_count'),
        func.coalesce(comments_subquery.c.comments_count, 0).label('comments_count')
    ).outerjoin(problems_subquery, User.id == problems_subquery.c.author_id
    ).outerjoin(comments_subquery, User.id == comments_subquery.c.author_id
    ).filter(
        or_(
            problems_subquery.c.problems_count > 0,
            comments_subquery.c.comments_count > 0
        )
    ).order_by(
        desc(func.coalesce(problems_subquery.c.problems_count, 0) + func.coalesce(comments_subquery.c.comments_count, 0))
    ).limit(10).all()
    
    # Format top users
    top_users_formatted = []
    for user in top_users:
        activity_score = user.problems_count + user.comments_count
        top_users_formatted.append({
            "id": user.id,
            "username": user.username,
            "problems_count": user.problems_count,
            "comments_count": user.comments_count,
            "activity_score": activity_score
        })
    
    # Popular forums (by recent activity in the selected time period)
    # Use subqueries for accurate counts
    forum_messages_subquery = db.query(
        ForumMessage.forum_id,
        func.count(ForumMessage.id).label('message_count')
    ).filter(ForumMessage.created_at >= start_date).group_by(ForumMessage.forum_id).subquery()
    
    forum_replies_subquery = db.query(
        ForumReply.forum_id,
        func.count(ForumReply.id).label('reply_count')
    ).filter(ForumReply.created_at >= start_date).group_by(ForumReply.forum_id).subquery()
    
    forum_members_subquery = db.query(
        ForumMembership.forum_id,
        func.count(ForumMembership.id).label('member_count')
    ).filter(ForumMembership.is_active == True).group_by(ForumMembership.forum_id).subquery()
    
    popular_forums = db.query(
        Forum.id,
        Forum.title,
        Forum.description,
        Forum.created_at,
        func.coalesce(forum_members_subquery.c.member_count, 0).label('member_count'),
        func.coalesce(forum_messages_subquery.c.message_count, 0).label('message_count'),
        func.coalesce(forum_replies_subquery.c.reply_count, 0).label('reply_count')
    ).outerjoin(forum_members_subquery, Forum.id == forum_members_subquery.c.forum_id
    ).outerjoin(forum_messages_subquery, Forum.id == forum_messages_subquery.c.forum_id
    ).outerjoin(forum_replies_subquery, Forum.id == forum_replies_subquery.c.forum_id
    ).order_by(desc(
        func.coalesce(forum_messages_subquery.c.message_count, 0) + 
        func.coalesce(forum_replies_subquery.c.reply_count, 0)
    )).limit(10).all()
    
    # Format popular forums
    popular_forums_formatted = []
    for forum in popular_forums:
        # Calculate activity score based on recent activity (messages + replies in time period)
        recent_activity = forum.message_count + forum.reply_count
        
        # Determine activity level based on recent activity and member count
        if recent_activity > 10 or forum.member_count > 15:
            activity_level = "High"
        elif recent_activity > 3 or forum.member_count > 8:
            activity_level = "Medium"
        else:
            activity_level = "Low"
        
        popular_forums_formatted.append({
            "id": forum.id,
            "name": forum.title,
            "description": forum.description,
            "member_count": forum.member_count,
            "message_count": forum.message_count,
            "reply_count": forum.reply_count,
            "recent_activity": recent_activity,
            "created_at": forum.created_at.isoformat() if forum.created_at else None,
            "activity_level": activity_level
        })
    
    # System health metrics
    # Database response time
    db_start = time.time()
    db.query(User).count()  # Simple query to test response time
    db_response_time = round((time.time() - db_start) * 1000, 2)
    
    # Storage usage
    if PSUTIL_AVAILABLE:
        try:
            disk_usage = psutil.disk_usage('/')
            storage_usage = f"{round(disk_usage.used / (1024**3), 1)}GB / {round(disk_usage.total / (1024**3), 1)}GB"
        except:
            storage_usage = "N/A"
    else:
        storage_usage = "N/A (psutil not installed)"
    
    return {
        "new_users": new_users,
        "active_users": active_users,
        "user_activity_rate": user_activity_rate,
        "new_forums": new_forums,
        "new_problems": new_problems,
        "total_comments": total_comments,
        "comments_per_day": comments_per_day,
        "total_reports": total_reports,
        "resolved_reports": resolved_reports,
        "series": activity_series(range, now, db),
        "top_users": top_users_formatted,
        "popular_forums": popular_forums_formatted,
        "db_response_time": db_response_time,
        "storage_usage": storage_usage
    }

# ==================== SETTINGS ENDPOINTS ====================

@router.get("/settings")
def get_settings(
    current_user: User = Depends(require_admin),
    db: Session = Depends(get_db)
):
    """Get all settings by category"""
    return list_settings(db)

def store_settings(values: dict, user: User, db: Session) -> List[str]:
    try:
        return save_settings(db, values, user.id)
    except ValueError as error:
        raise HTTPException(status_code=422, detail=str(error))


@router.post("/settings")
def update_settings(
    data: SettingsUpdate,
    current_user: User = Depends(require_admin),
    db: Session = Depends(get_db)
):
    """Update system settings"""
    return {
        "message": "Settings updated successfully",
        "updated_settings": store_settings(data.settings, current_user, db)
    }

def default_settings() -> dict:
    return {key: rule[1] for key, rule in SETTING_RULES.items()}


@router.post("/settings/initialize")
def initialize_default_settings(
    current_user: User = Depends(require_admin),
    db: Session = Depends(get_db)
):
    """Store the default for every setting that has no value yet"""
    current = {key: entry["value"] for group in list_settings(db).values() for key, entry in group.items()}
    store_settings(current, current_user, db)
    return {"message": "Default settings initialized successfully"}

@router.post("/settings/reset")
def reset_settings_to_default(
    current_user: User = Depends(require_admin),
    db: Session = Depends(get_db)
):
    """Return every setting on the settings page to its default. Other stored values are kept."""
    store_settings(default_settings(), current_user, db)
    return {"message": "Settings reset to defaults"}

@router.get("/settings/export")
def export_settings(
    current_user: User = Depends(require_admin),
    db: Session = Depends(get_db)
):
    """Export all settings in the format that the import accepts"""
    return {
        "exported_at": datetime.utcnow().isoformat(),
        "exported_by": current_user.username,
        "settings": {
            key: {"value": entry["value"], "description": entry["description"]}
            for group in list_settings(db).values() for key, entry in group.items()
        }
    }

@router.post("/settings/import")
def import_settings(
    data: SettingsUpdate,
    current_user: User = Depends(require_admin),
    db: Session = Depends(get_db)
):
    """Import settings from an exported file, replacing the current values"""
    values = {key: item.get("value") if isinstance(item, dict) else item for key, item in data.settings.items()}
    imported = store_settings(values, current_user, db)
    return {"message": f"Successfully imported {len(imported)} settings", "imported_count": len(imported)}

@router.get("/actions")
async def get_admin_actions(
    page: int = Query(1, ge=1),
    limit: int = Query(50, ge=1, le=100),
    current_user: User = Depends(require_admin),
    db: Session = Depends(get_db)
):
    """Get admin actions log"""
    
    query = db.query(AdminAction)
    total = query.count()
    
    offset = (page - 1) * limit
    actions = query.order_by(desc(AdminAction.created_at)).offset(offset).limit(limit).all()
    
    return {
        "actions": [
            {
                "id": action.id,
                "admin": action.admin.username,
                "action_type": action.action_type,
                "target_id": action.target_id,
                "target_type": action.target_type,
                "details": action.details,
                "created_at": action.created_at
            } for action in actions
        ],
        "pagination": {
            "page": page,
            "limit": limit,
            "total": total,
            "pages": (total + limit - 1) // limit
        }
    }
