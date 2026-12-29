"""Send every newly published/changed grade to parents who accepted the connection.

Queue in the grading transaction. Fast delivery after commit, durable retries via the
existing scheduler. A revoked link is checked again immediately before delivery.
"""
from datetime import datetime, timedelta
import logging

from sqlalchemy.orm import Session
from zoneinfo import ZoneInfo
from datetime import timezone

import email_layout as layout
from account_service import is_deleted_account
from email_service import email_service, plain_text_to_html, site_link
from family_service import invitation_address
from models import CourseAttempt, CourseItem, Notification, ParentResultDelivery, ParentStudentLink, User

logger = logging.getLogger(__name__)


def queue_parent_results(db, attempt):
    if attempt.score is None or not attempt.graded_at:
        return []
    links = db.query(ParentStudentLink).filter_by(student_id=attempt.student_id, status="approved").all()
    deliveries = []
    for link in links:
        delivery = ParentResultDelivery(parent_link_id=link.id, link_created_at=link.created_at,
                                        attempt_id=attempt.id, graded_at=attempt.graded_at,
                                        score=attempt.score, feedback=attempt.feedback or "",
                                        next_attempt_at=datetime.utcnow())
        db.add(delivery)
        deliveries.append(delivery)
    db.flush()
    return [delivery.id for delivery in deliveries]


def _active(user):
    return bool(user and user.is_active and user.is_verified and not user.is_banned and not is_deleted_account(user))


def _deliver(db, delivery):
    # Recheck consent now, not just when the result was graded. Lock the link so a
    # concurrent revoke and delivery are ordered; it cannot be changed mid-send.
    link = db.query(ParentStudentLink).filter_by(id=delivery.parent_link_id).with_for_update().first()
    attempt = db.get(CourseAttempt, delivery.attempt_id)
    item = db.get(CourseItem, attempt.item_id) if attempt else None
    student = db.get(User, attempt.student_id) if attempt else None
    if (not link or link.status != "approved" or link.created_at != delivery.link_created_at
            or not attempt or link.student_id != attempt.student_id or not item or not _active(student)):
        return "cancelled"
    parent = db.get(User, link.parent_id) if link.parent_id else None
    if link.parent_id and not _active(parent):
        return "cancelled"
    address = parent.email if parent else link.parent_email
    if not address or address.lower() == student.email.lower():
        return "cancelled"
    english = bool(parent and parent.preferred_language == "en")
    kind = ("Test" if item.kind == "test" else "Homework") if english else ("Test" if item.kind == "test" else "Detyrë")
    subject = f"{'New result' if english else 'Rezultat i ri'}: {student.username} · {kind}"
    message = (f"{student.username} received a new result.\n{kind}: {item.title}\nScore: {delivery.score}/100"
               if english else f"{student.username} ka një rezultat të ri.\n{kind}: {item.title}\nRezultati: {delivery.score}/100")
    published = delivery.graded_at.replace(tzinfo=timezone.utc).astimezone(ZoneInfo("Europe/Tirane"))
    message += f"\n{'Published' if english else 'Publikuar'}: {published:%d/%m/%Y %H:%M} (Tiranë)"
    if delivery.feedback:
        message += f"\n{'Teacher feedback' if english else 'Komenti i mësuesit'}: {delivery.feedback}"
    if not parent:
        sent = email_service.send_parent_report_email(address, subject, message, invitation_address(link))
    else:
        path = f"/progress/{student.id}"
        sent = email_service.send_notification_email(
            address, subject, plain_text_to_html(message), language="en" if english else "sq",
            blocks=(layout.button("View progress" if english else "Shiko progresin", site_link(path)),
                    layout.small("Manage reports" if english else "Menaxho raportet",
                                 ("Preferences" if english else "Cilësimet", site_link("/family")))),
            preview=message)
        if sent:
            db.add(Notification(user_id=parent.id, type="parent_result", title=subject[:250],
                                message=message[:5000], data={"link": path}))
    return "sent" if sent else "pending"


def send_pending_parent_results(db, ids=None, limit=30, now=None):
    """One locked row per transaction; concurrent scheduler and request jobs cannot double-send."""
    now = now or datetime.utcnow()
    sent = 0
    for _ in range(limit):
        query = db.query(ParentResultDelivery).filter(
            ParentResultDelivery.status == "pending", ParentResultDelivery.next_attempt_at <= now)
        if ids is not None:
            query = query.filter(ParentResultDelivery.id.in_(ids))
        delivery = query.order_by(ParentResultDelivery.next_attempt_at, ParentResultDelivery.id).with_for_update(
            skip_locked=True).first()
        if not delivery:
            db.rollback()
            break
        try:
            with db.begin_nested():
                outcome = _deliver(db, delivery)
        except Exception:
            logger.exception("Parent result delivery failed; will retry")
            outcome = "pending"
        delivery.attempts += 1
        delivery.status = outcome
        if outcome == "sent":
            delivery.sent_at = datetime.utcnow()
            sent += 1
        if outcome == "pending":
            delivery.next_attempt_at = now + timedelta(minutes=min(2 ** min(delivery.attempts, 11), 1440))
        else:
            # The source grade already stores feedback; do not retain a redundant copy after delivery/cancellation.
            delivery.feedback = ""
        db.commit()
    return sent


def deliver_parent_results(bind, ids):
    with Session(bind=bind) as db:
        send_pending_parent_results(db, ids)
