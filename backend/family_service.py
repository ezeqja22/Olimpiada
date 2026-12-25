"""Connections between parents and students.

A student invites a parent by email, which already is the student's consent, and the parent confirms from the
email or on the site. A connection that an administrator creates needs both: the parent accepts, then the
student approves. Statuses: pending, parent_accepted, approved, declined (by the parent), rejected (by the student).
"""
from datetime import datetime, timedelta
import hashlib
import hmac
import logging

from fastapi import HTTPException
from sqlalchemy import func, or_
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from auth.utils import SECRET_KEY
from email_service import email_service, site_link
from models import EmailTemplate, ParentStudentLink, User
from phase3_service import TEMPLATE_DEFAULTS, enqueue_notice, render

logger = logging.getLogger(__name__)

INVITATION_LIFETIME = timedelta(days=30)
MAX_PARENTS = 4


def link_token(link) -> str:
    """Proves that its holder reads the parent's email. Never show it anywhere but in that email."""
    text = f"parent-link:{link.id}:{link.student_id}:{link.parent_email}"
    return f"{link.id}.{hmac.new(SECRET_KEY.encode(), text.encode(), hashlib.sha256).hexdigest()}"


def link_from_token(db, token):
    number, _, _ = token.partition(".")
    link = db.get(ParentStudentLink, int(number)) if number.isascii() and number.isdigit() and len(number) < 10 else None
    if not link or not link.parent_email or not hmac.compare_digest(link_token(link).encode(), token.encode()):
        raise HTTPException(404, "Invitation not found")
    return link


def invitation_address(link) -> str:
    # The part after # stays in the browser: it reaches neither server logs nor analytics.
    return site_link(f"/parent-invitation#{link_token(link)}")


def is_expired(link) -> bool:
    return (link.status != "approved" and link.email_sent_at is not None
            and datetime.utcnow() - link.email_sent_at > INVITATION_LIFETIME)


def account_for_email(db, email):
    """The account that has confirmed this address, if there is one."""
    return db.query(User).filter(func.lower(User.email) == email, User.is_verified.is_(True),
                                 User.is_active.is_(True)).order_by(User.id).first()


def parent_name(link, db) -> str:
    """What the student may see: the address they typed themselves, or the account an administrator chose."""
    if link.parent_email:
        return link.parent_email
    parent = db.get(User, link.parent_id)
    return parent.username if parent else ""


def attach_account(db, link, parent):
    """Connect the parent's account to a link that so far had only their email. Caller commits."""
    if link.parent_id or parent.id == link.student_id:
        return
    other = db.query(ParentStudentLink).filter(
        ParentStudentLink.parent_id == parent.id, ParentStudentLink.student_id == link.student_id,
        ParentStudentLink.id != link.id).first()
    if other:
        # An administrator connected the same two people meanwhile. Keep one link.
        if other.status == "approved":
            link.status = "approved"
        db.delete(other)
        db.flush()
    link.parent_id = parent.id


def attach_new_account(db, user):
    """After a sign-up is confirmed, connect the invitations sent to its address. Caller commits."""
    for link in db.query(ParentStudentLink).filter(ParentStudentLink.parent_email == user.email.lower(),
                                                   ParentStudentLink.parent_id.is_(None)).all():
        attach_account(db, link, user)


def prepare_invitation(db, student, email):
    """Find or create the student's link to this address, without sending anything. Caller commits."""
    address = email.strip().lower()
    if address == student.email.lower():
        raise HTTPException(422, "Enter your parent's email, not your own")
    account = account_for_email(db, address)
    match = ParentStudentLink.parent_email == address
    if account:
        match = or_(match, ParentStudentLink.parent_id == account.id)
    link = db.query(ParentStudentLink).filter(ParentStudentLink.student_id == student.id, match).order_by(
        ParentStudentLink.parent_email.is_(None)).first()
    if link and link.status == "approved":
        raise HTTPException(409, "This parent is already connected")
    if link and link.status == "declined":
        # Whoever said no is not written to again. The link in their email still lets them change their mind.
        raise HTTPException(409, "This parent declined the invitation")
    if not link:
        if db.query(ParentStudentLink).filter_by(student_id=student.id).count() >= MAX_PARENTS:
            raise HTTPException(409, "You can invite up to 4 parents")
        link = ParentStudentLink(student_id=student.id, status="pending", created_at=datetime.utcnow())
        db.add(link)
    link.parent_email = address
    # The parent of an administrator's link may have accepted already; the student has now agreed too.
    link.status = "approved" if link.status == "parent_accepted" else "pending"
    if account:
        attach_account(db, link, account)
    try:
        db.flush()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, "This parent was already invited")
    return link


def deliver_invitation(db, link) -> bool:
    """Email the parent and, if they have an account, tell them on the site. Commits."""
    student = db.get(User, link.student_id)
    first = link.email_sent_at is None
    if link.parent_id and first:
        parent = db.get(User, link.parent_id)
        enqueue_notice(db, parent, "parent_invitation",
                       {"name": parent.username, "child_name": student.username, "link": "/family"}, email=False)
    sent = email_service.send_parent_invitation_email(link.parent_email, student.username, invitation_address(link))
    if sent:
        link.email_sent_at = datetime.utcnow()
    db.commit()
    return sent


def deliver_first_invitations(bind, student_id):
    """Runs after the response: send what the student asked for at sign-up, now that their own email is confirmed."""
    with Session(bind=bind) as db:
        for link in db.query(ParentStudentLink).filter(
                ParentStudentLink.student_id == student_id, ParentStudentLink.status == "pending",
                ParentStudentLink.parent_email.is_not(None), ParentStudentLink.email_sent_at.is_(None)).all():
            account = account_for_email(db, link.parent_email)
            if account:
                attach_account(db, link, account)
            if not deliver_invitation(db, link):
                logger.error("A parent invitation from sign-up could not be sent")


def answer_as_parent(db, link, accept):
    """The parent says yes or no, or stops later. Caller commits."""
    if accept:
        if link.status not in ("pending", "declined"):
            raise HTTPException(409, "Link already handled")
        # An invitation by email came from the student, so their approval is not needed again.
        link.status = "approved" if link.parent_email else "parent_accepted"
    elif link.status != "declined":
        link.status = "declined"
    else:
        return
    student = db.get(User, link.student_id)
    template = {"approved": "parent_confirmed", "parent_accepted": "parent_waiting"}.get(link.status, "parent_declined")
    # Only the notice that asks the student to decide is worth an email.
    enqueue_notice(db, student, template,
                   {"name": student.username, "title": parent_name(link, db), "link": "/family"},
                   email=template == "parent_waiting")


def send_report(db, link, report) -> tuple:
    """Deliver a written report. Returns (emailed, on the site). Caller commits."""
    student = db.get(User, link.student_id)
    if link.parent_id:
        parent = db.get(User, link.parent_id)
        if not parent or not parent.is_verified:
            raise HTTPException(422, "Verified parent required")
        return enqueue_notice(db, parent, "parent_progress", {
            "name": parent.username, "child_name": student.username, "result": report,
            "link": f"/progress/{student.id}"}), True
    template = db.query(EmailTemplate).filter_by(key="parent_progress").first()
    if template and not template.active:
        raise HTTPException(409, "Template is not active")
    subject, body = (template.subject_sq, template.body_sq) if template else TEMPLATE_DEFAULTS["parent_progress"][::2]
    data = {"name": "i nderuar prind", "child_name": student.username, "result": report, "link": ""}
    return email_service.send_parent_report_email(
        link.parent_email, render(subject, data), render(body, data), invitation_address(link)), False
