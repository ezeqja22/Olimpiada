"""Parents: invitations by email, connections and written reports."""
from datetime import datetime
from typing import Literal

from fastapi import APIRouter, Depends, Form, HTTPException
from pydantic import BaseModel, EmailStr, Field
from sqlalchemy.orm import Session, aliased

from account_service import is_deleted_account
from auth.dependencies import get_verified_user
from database import get_db
from family_service import (account_for_email, answer_as_parent, attach_account, deliver_invitation, is_expired,
                            link_from_token, parent_name, prepare_invitation, send_report)
from learning import throttle
from models import ParentStudentLink, User
from phase3_routes import require_admin
from phase3_service import enqueue_notice

router = APIRouter(prefix="/experience", tags=["family"])


class LinkData(BaseModel):
    parent_id: int
    student_id: int


class InvitationData(BaseModel):
    email: EmailStr = Field(max_length=254)


class TokenData(BaseModel):
    token: str = Field(min_length=10, max_length=100)


class AnswerData(TokenData):
    accept: bool


# ------------------------------
# The invitation in the parent's email. No account needed: the token proves who reads the email.
# ------------------------------
def describe_invitation(link, db):
    student = db.get(User, link.student_id)
    if not student or not student.is_active or is_deleted_account(student):
        raise HTTPException(404, "Invitation not found")
    return {"student": student.username, "student_id": student.id, "email": link.parent_email, "status": link.status,
            "expired": is_expired(link), "has_account": bool(link.parent_id)}


@router.post("/parent-invitations/open")
def open_invitation(data: TokenData, db: Session = Depends(get_db)):
    """Only reads. Mail programs open links by themselves, so the answer needs a button."""
    return describe_invitation(link_from_token(db, data.token), db)


@router.post("/parent-invitations/answer")
def answer_invitation(data: AnswerData, db: Session = Depends(get_db)):
    link = link_from_token(db, data.token)
    describe_invitation(link, db)
    if data.accept and link.status != "approved":
        if is_expired(link):
            raise HTTPException(410, "This invitation has expired")
        account = account_for_email(db, link.parent_email)
        if account:
            attach_account(db, link, account)
        # Connecting the account can approve the link by itself.
        if link.status != "approved":
            answer_as_parent(db, link, True)
    elif not data.accept:
        answer_as_parent(db, link, False)
    db.commit()
    return describe_invitation(link, db)


# ------------------------------
# The student
# ------------------------------
@router.post("/student/parent-invitations")
def invite_parent(data: InvitationData, user: User = Depends(get_verified_user), db: Session = Depends(get_db)):
    """Invite a parent, or send a waiting invitation again."""
    throttle(db, user, "parent_invite", 5, 24 * 3600)
    link = prepare_invitation(db, user, data.email)
    db.commit()
    if link.status == "approved":
        parent = db.get(User, link.parent_id)
        enqueue_notice(db, parent, "parent_connected",
                       {"name": parent.username, "child_name": user.username, "link": f"/progress/{user.id}"})
        db.commit()
    elif not deliver_invitation(db, link):
        raise HTTPException(503, "The email could not be sent. Please try again later.")
    return {"id": link.id, "status": link.status}


@router.get("/student/parent-links")
def student_links(user: User = Depends(get_verified_user), db: Session = Depends(get_db)):
    links = db.query(ParentStudentLink).filter_by(student_id=user.id).order_by(ParentStudentLink.id).all()
    return [{"id": link.id, "parent_id": None if link.parent_email else link.parent_id, "parent": parent_name(link, db),
             "email": link.parent_email, "status": link.status, "expired": is_expired(link),
             "email_sent": link.email_sent_at is not None} for link in links]


@router.post("/student/parent-links/{link_id}/approve")
def approve_parent(link_id: int, approve: bool, user: User = Depends(get_verified_user), db: Session = Depends(get_db)):
    link = db.query(ParentStudentLink).filter_by(id=link_id, student_id=user.id).first()
    if not link:
        raise HTTPException(404, "Link not found")
    if link.status != "parent_accepted":
        raise HTTPException(409, "Parent must accept first")
    link.status = "approved" if approve else "rejected"
    if approve:
        parent = db.get(User, link.parent_id)
        enqueue_notice(db, parent, "parent_connected",
                       {"name": parent.username, "child_name": user.username, "link": f"/progress/{user.id}"})
    db.commit()
    return {"status": link.status}


# ------------------------------
# The parent, signed in
# ------------------------------
@router.get("/parent/links")
def parent_links(user: User = Depends(get_verified_user), db: Session = Depends(get_db)):
    links = db.query(ParentStudentLink, User.username).join(User, User.id == ParentStudentLink.student_id).filter(
        ParentStudentLink.parent_id == user.id).order_by(ParentStudentLink.id).all()
    return [{"id": link.id, "student_id": link.student_id, "student": name, "status": link.status}
            for link, name in links]


@router.post("/parent/links/{link_id}/{answer}")
def answer_link(link_id: int, answer: Literal["accept", "decline"], user: User = Depends(get_verified_user),
                db: Session = Depends(get_db)):
    link = db.query(ParentStudentLink).filter_by(id=link_id, parent_id=user.id).with_for_update().first()
    if not link:
        raise HTTPException(404, "Link not found")
    answer_as_parent(db, link, answer == "accept")
    db.commit()
    return {"status": link.status}


# ------------------------------
# Both sides and administrators
# ------------------------------
@router.delete("/student/parent-links/{link_id}")
def remove_parent(link_id: int, user: User = Depends(get_verified_user), db: Session = Depends(get_db)):
    link = db.query(ParentStudentLink).filter_by(id=link_id, student_id=user.id).first()
    if not link:
        raise HTTPException(404, "Link not found")
    if link.status == "declined":
        # Keep it, so that somebody who said no cannot be invited over and over.
        raise HTTPException(409, "This parent declined the invitation")
    db.delete(link)
    db.commit()
    return {"ok": True}


@router.post("/admin/parent-links")
def create_parent_link(data: LinkData, user: User = Depends(get_verified_user), db: Session = Depends(get_db)):
    require_admin(user)
    parent, student = db.get(User, data.parent_id), db.get(User, data.student_id)
    if not parent or not student or not parent.is_verified or not student.is_verified:
        raise HTTPException(422, "Verified parent and student accounts required")
    if parent.id == student.id:
        raise HTTPException(422, "Accounts must differ")
    link = db.query(ParentStudentLink).filter_by(parent_id=parent.id, student_id=student.id).first()
    if link and link.status not in ("declined", "rejected"):
        raise HTTPException(409, "Link already exists")
    if not link:
        link = ParentStudentLink(parent_id=parent.id, student_id=student.id, created_at=datetime.utcnow())
        db.add(link)
    link.status = "pending"
    link.reviewed_by = user.id
    db.commit()
    enqueue_notice(db, parent, "parent_invitation",
                   {"name": parent.username, "child_name": student.username, "link": "/family"})
    db.commit()
    return {"id": link.id, "status": "pending_parent_acceptance"}


@router.get("/admin/parent-links")
def admin_parent_links(user: User = Depends(get_verified_user), db: Session = Depends(get_db)):
    require_admin(user)
    parent, student = aliased(User), aliased(User)
    links = db.query(ParentStudentLink, parent.username, student.username).outerjoin(
        parent, parent.id == ParentStudentLink.parent_id).join(student, student.id == ParentStudentLink.student_id)
    return [{"id": link.id, "parent_id": link.parent_id, "student_id": link.student_id,
             "parent": parent_username or link.parent_email, "student": student_username, "status": link.status}
            for link, parent_username, student_username in links.order_by(ParentStudentLink.id.desc()).limit(200).all()]


@router.delete("/admin/parent-links/{link_id}")
def delete_parent_link(link_id: int, user: User = Depends(get_verified_user), db: Session = Depends(get_db)):
    require_admin(user)
    link = db.get(ParentStudentLink, link_id)
    if not link:
        raise HTTPException(404, "Link not found")
    db.delete(link)
    db.commit()
    return {"ok": True}


@router.post("/admin/parent-reports/{link_id}")
def send_parent_report(link_id: int, report: str = Form(...), user: User = Depends(get_verified_user),
                       db: Session = Depends(get_db)):
    require_admin(user)
    link = db.get(ParentStudentLink, link_id)
    if not link or link.status != "approved":
        raise HTTPException(403, "Parent has not accepted this link")
    if not 10 <= len(report) <= 3500:
        raise HTTPException(422, "Report must be 10-3500 characters")
    delivered, in_app = send_report(db, link, report)
    db.commit()
    if not delivered and not in_app:
        raise HTTPException(503, "The email could not be sent. Please try again later.")
    return {"delivered": delivered, "in_app": in_app}
