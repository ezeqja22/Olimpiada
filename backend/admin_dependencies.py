from fastapi import Depends, HTTPException

from auth.dependencies import get_verified_user
from models import User
from phase1_service import is_staff, is_super_admin


def require_admin(current_user: User = Depends(get_verified_user)) -> User:
    """Administrators and super administrators only"""
    if current_user.role != "admin" and not is_super_admin(current_user):
        raise HTTPException(status_code=403, detail="Admin access required")
    return current_user


def require_admin_or_moderator(current_user: User = Depends(get_verified_user)) -> User:
    """Any site staff: moderators, reviewers and administrators"""
    if not is_staff(current_user):
        raise HTTPException(status_code=403, detail="Admin or moderator access required")
    return current_user
