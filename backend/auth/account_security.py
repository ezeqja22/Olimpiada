"""Password rules, one-time codes, temporary bans and session revocation."""
from datetime import datetime, timedelta
import hmac
import re

from fastapi import HTTPException

from models import UserModerationHistory, UserSession
from settings_service import get_settings_service

CODE_ATTEMPTS = 5
CODE_WINDOW_SECONDS = 15 * 60


def validate_new_password(password, db):
    """Apply the same administrator-configured rules to sign-up, change and reset."""
    settings = get_settings_service(db)
    minimum = max(6, settings.get_int("password_min_length", 8))
    if len(password) < minimum:
        raise HTTPException(400, f"Password must be at least {minimum} characters long")
    if len(password.encode()) > 72:
        # bcrypt ignores everything after 72 bytes, so a longer password would be misleading.
        raise HTTPException(400, "Password is too long")
    if settings.get_boolean("password_require_special", False) and not re.search(r"[^A-Za-z0-9\s]", password):
        raise HTTPException(400, "Password must contain at least one special character")


def check_one_time_code(user, supplied, db):
    """Validate a six-digit code, allowing only a few guesses per time window."""
    from learning import throttle
    try:
        throttle(db, user, "verify_code", CODE_ATTEMPTS, CODE_WINDOW_SECONDS)
    except HTTPException as error:
        raise HTTPException(429, "Too many attempts. Wait 15 minutes, then request a new code.",
                            headers=error.headers)
    if not user.verification_code or not hmac.compare_digest(
            str(user.verification_code).encode(), str(supplied).strip().encode()):
        raise HTTPException(400, "Invalid verification code")
    if not user.verification_expires or user.verification_expires < datetime.utcnow():
        raise HTTPException(400, "Verification code has expired")


def ban_expires_at(user, db):
    """End of the current temporary ban, or None for a permanent ban."""
    if not user.is_banned or not user.banned_at:
        return None
    entry = db.query(UserModerationHistory).filter(
        UserModerationHistory.user_id == user.id,
        UserModerationHistory.action_type.in_(("ban", "time_ban")),
    ).order_by(UserModerationHistory.created_at.desc(), UserModerationHistory.id.desc()).first()
    # A later ban set from the user editor has no history entry and stays permanent.
    if not entry or not entry.duration or abs(entry.created_at - user.banned_at) > timedelta(minutes=1):
        return None
    return user.banned_at + timedelta(days=entry.duration)


def lift_expired_ban(user, db):
    """Return True while the account is still banned."""
    if not user.is_banned:
        return False
    ends = ban_expires_at(user, db)
    if ends is None or ends > datetime.utcnow():
        return True
    user.is_banned = False
    user.banned_at = None
    user.ban_reason = None
    db.commit()
    return False


def revoke_sessions(user_id, db, keep_session_id=None):
    query = db.query(UserSession).filter(UserSession.user_id == user_id, UserSession.revoked_at.is_(None))
    if keep_session_id:
        query = query.filter(UserSession.id != keep_session_id)
    query.update({"revoked_at": datetime.utcnow()}, synchronize_session=False)
    from forum_live import after_commit, drop_user
    after_commit(db, drop_user, user_id)
