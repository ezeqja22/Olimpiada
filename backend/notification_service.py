"""In-app notifications and their matching emails."""
import logging
from datetime import timedelta
from typing import Optional
from urllib.parse import quote

from fastapi import BackgroundTasks
from sqlalchemy.orm import Session
from starlette.concurrency import run_in_threadpool

import email_layout as layout
from email_service import email_service, plain_text_to_html, public_site_url, site_link
from models import Notification, NotificationPreferences, SiteReport, TeacherApplication, User
from phase1_service import STAFF_ROLES
from settings_service import get_settings_service

logger = logging.getLogger(__name__)

# Which preference controls each type. None means that members cannot switch it off,
# because the notification carries an accept/decline action or a moderation notice.
EMAIL_PREFERENCES = {
    "like": "email_likes",
    "comment": "email_comments",
    "comment_reply": "email_comments",
    "forum_reply": "email_comments",
    "follow": "email_follows",
    "forum_invitation": "email_forum_invitations",
    "forum_invitation_accepted": "email_forum_invitations",
    "forum_join_request": "email_forum_join_requests",
    "forum_join_request_accepted": "email_forum_join_requests",
    "forum_join_request_declined": "email_forum_join_requests",
    "forum_deleted": "email_forum_deleted",
    "forum_approved": None,
    "forum_rejected": None,
    "moderation_warning": None,
    "new_report": None,
    "new_teacher_application": None,
    "teacher_approved": None,
    "teacher_rejected": None,
}
IN_APP_PREFERENCES = {
    "like": "in_app_likes",
    "comment": "in_app_comments",
    "comment_reply": "in_app_comments",
    "forum_reply": "in_app_comments",
    "follow": "in_app_follows",
    "forum_deleted": "in_app_forum_deleted",
}

# (Albanian title, English title, Albanian message, English message)
TEXTS = {
    "like": ("Dikush pëlqeu problemin tënd", "Someone liked your problem",
             "{actor} pëlqeu problemin tënd '{title}'.", "{actor} liked your problem '{title}'."),
    "comment": ("Koment i ri te problemi yt", "New comment on your problem",
                "{actor} komentoi te problemi yt '{title}'.", "{actor} commented on your problem '{title}'."),
    "comment_reply": ("Përgjigje e re te komenti yt", "New reply to your comment",
                      "{actor} iu përgjigj komentit tënd te '{title}'.", "{actor} replied to your comment on '{title}'."),
    "forum_reply": ("Përgjigje e re në forum", "New forum reply",
                    "{actor} iu përgjigj mesazhit tënd në '{title}'.", "{actor} replied to your message in '{title}'."),
    "follow": ("Ndjekës i ri", "New follower", "{actor} filloi të të ndjekë.", "{actor} started following you."),
    "forum_invitation": ("Ftesë në forum", "Forum invitation",
                         "{actor} të ftoi në forumin '{title}'.", "{actor} invited you to join '{title}'."),
    "forum_invitation_accepted": ("Ftesa u pranua", "Invitation accepted",
                                  "{actor} pranoi ftesën për '{title}'.", "{actor} accepted your invitation to '{title}'."),
    "forum_join_request": ("Kërkesë për anëtarësim", "Join request",
                           "{actor} kërkon të hyjë në '{title}'.", "{actor} wants to join '{title}'."),
    "forum_join_request_accepted": ("Kërkesa u pranua", "Request accepted",
                                    "Kërkesa jote për '{title}' u pranua.",
                                    "Your request to join '{title}' has been accepted."),
    "forum_join_request_declined": ("Kërkesa u refuzua", "Request declined",
                                    "Kërkesa jote për '{title}' u refuzua.",
                                    "Your request to join '{title}' has been declined."),
    "forum_deleted": ("Forumi u fshi", "Forum deleted",
                      "Forumi '{title}' u fshi nga {actor}. Problemet e tua janë te draftet.",
                      "The forum '{title}' was deleted by {actor}. Your problems are in your drafts."),
    "forum_approved": ("Forumi u miratua", "Forum approved",
                       "Forumi yt '{title}' u miratua dhe tani shihet nga të gjithë.",
                       "Your forum '{title}' was approved and members can now find it."),
    "forum_rejected": ("Forumi nuk u miratua", "Forum not approved",
                       "Forumi yt '{title}' nuk u miratua dhe nuk shihet nga të tjerët.",
                       "Your forum '{title}' was not approved, so other members cannot see it."),
    "moderation_warning": ("Paralajmërim nga moderatorët", "Warning from the moderators",
                           "Arsyeja: {title}", "Reason: {title}"),
    "new_report": ("Raportim i ri", "New report",
                   "{actor} dërgoi një raportim për {title}.", "{actor} sent a report about {title}."),
    "new_teacher_application": ("Aplikim i ri si mësues", "New teacher application",
                                "{actor} aplikoi për t'u bërë mësues.", "{actor} applied to become a teacher."),
    "teacher_approved": ("Tani je mësues në Olimpiada", "You are now a teacher on Olimpiada",
                         "Aplikimi yt u miratua. Mund të krijosh klasa dhe të shtosh materiale.",
                         "Your application was approved. You can create classes and add materials."),
    "teacher_rejected": ("Aplikimi yt si mësues nuk u miratua", "Your teacher application was not approved",
                         "Shiko përgjigjen e administratorit. Mund ta korrigjosh aplikimin dhe ta dërgosh përsëri.",
                         "Read the administrator's answer. You can correct your application and send it again."),
}


def email_button(notification_type: str, data: Optional[dict], english: bool) -> tuple:
    """(label, address) of an email's button. Opens the same page as notificationTarget in NotificationBell.jsx."""
    data = data or {}
    path, albanian, label = "", "Hap Olimpiadën", "Open Olimpiada"
    if notification_type in ("forum_deleted", "forum_rejected", "forum_invitation"):
        pass  # No page to open: an invitation is answered from the bell on the site.
    elif notification_type == "new_report" and data.get("link"):
        path, albanian, label = data["link"], "Shqyrto raportimin", "Review the report"
    elif notification_type == "new_teacher_application":
        path, albanian, label = data.get("link", ""), "Shqyrto aplikimin", "Review the application"
    elif notification_type in ("teacher_approved", "teacher_rejected"):
        path, albanian, label = data.get("link", ""), "Shiko përgjigjen", "See the answer"
    elif data.get("problem_id"):
        path, albanian, label = f"/problem/{data['problem_id']}", "Shiko problemin", "View the problem"
    elif data.get("forum_id") and data.get("message_id"):
        path = f"/forum/{data['forum_id']}/thread/{data['message_id']}"
        albanian, label = "Shiko përgjigjen", "View the reply"
    elif data.get("forum_id"):
        path, albanian, label = f"/forum/{data['forum_id']}", "Hap forumin", "Open the forum"
    elif notification_type == "follow" and data.get("username"):
        path, albanian, label = f"/user/{quote(data['username'], safe='')}", "Shiko profilin", "View the profile"
    return label if english else albanian, site_link(path) or public_site_url()


async def _deliver(bind, method, arguments):
    # The request's own session is closed by now, so use a new one on the same database.
    with Session(bind=bind) as db:
        await getattr(NotificationService(db), method)(**arguments)


def notify_later(background: BackgroundTasks, db: Session, method: str, **arguments):
    """Send a notification after the response, so a slow mail server never delays the member."""
    background.add_task(_deliver, db.get_bind(), method, arguments)


class NotificationService:
    def __init__(self, db: Session):
        self.db = db

    async def create_notification(self, user_id: int, notification_type: str, title: str, message: str,
                                  data: Optional[dict] = None, actor: str = "",
                                  subject: str = "", email: bool = True) -> Optional[Notification]:
        """Create the in-app notification and send the email, each only if it is switched on.

        `actor` and `subject` are the member and the problem or forum in the message. The email highlights them.

        A failure here must never break the action that caused the notification.
        """
        try:
            settings = get_settings_service(self.db)
            preferences = self.db.query(NotificationPreferences).filter(
                NotificationPreferences.user_id == user_id).first()
            notification = None
            if self._in_app_enabled(settings, preferences, notification_type):
                notification = Notification(user_id=user_id, type=notification_type, title=title,
                                            message=message, data=data)
                self.db.add(notification)
                self.db.commit()
                self.db.refresh(notification)
            if email and self._email_enabled(settings, preferences, notification_type):
                await self._send_email(self.db.get(User, user_id), notification_type, title, message,
                                       data, actor, subject)
            return notification
        except Exception:
            self.db.rollback()
            logger.exception("Could not deliver a %s notification", notification_type)
            return None

    @staticmethod
    def _allowed(preferences, field) -> bool:
        # Members without a saved choice, or with an older row, get the default: on.
        value = getattr(preferences, field) if preferences and field else None
        return True if value is None else bool(value)

    def _email_enabled(self, settings, preferences, notification_type) -> bool:
        return (settings.get_boolean("email_notifications_enabled", True)
                and notification_type in EMAIL_PREFERENCES
                and self._allowed(preferences, EMAIL_PREFERENCES[notification_type]))

    def _in_app_enabled(self, settings, preferences, notification_type) -> bool:
        return (settings.get_boolean("notifications_enabled", True)
                and settings.get_boolean("in_app_notifications_enabled", True)
                and self._allowed(preferences, IN_APP_PREFERENCES.get(notification_type)))

    async def _send_email(self, user: Optional[User], notification_type: str, title: str, message: str,
                          data: Optional[dict], actor: str, subject: str):
        if not user or not user.is_verified or not user.is_active or user.is_banned:
            return
        english = user.preferred_language == "en"
        greeting = f"Hello {user.username}," if english else f"Përshëndetje {user.username},"
        blocks = [layout.event_card(message, actor, subject),
                  layout.button(*email_button(notification_type, data, english))]
        if EMAIL_PREFERENCES[notification_type]:
            settings = site_link("/settings")
            blocks.append(
                layout.small("You get this email because email notifications are on.",
                             ("Change notifications", settings)) if english else
                layout.small("E merr këtë email sepse njoftimet me email janë aktive.",
                             ("Ndrysho njoftimet", settings)))
        # Delivery uses blocking network calls, so keep it off the event loop.
        await run_in_threadpool(
            email_service.send_notification_email, user.email, f"Olimpiada: {title}", plain_text_to_html(greeting),
            title=title, language="en" if english else "sq", blocks=tuple(blocks), preview=message)

    async def _notify(self, user_id, notification_type, actor="", title="", data=None, email=True):
        user = self.db.get(User, user_id) if user_id else None
        if not user:
            return None
        english = user.preferred_language == "en"
        texts = TEXTS[notification_type]
        return await self.create_notification(
            user_id, notification_type, texts[1 if english else 0],
            texts[3 if english else 2].format(actor=actor, title=title),
            {**(data or {}), **({"actor": actor} if actor else {}), **({"subject": title} if title else {})}, actor, title, email)

    async def send_like_notification(self, user_id: int, liker_username: str, problem_title: str,
                                     problem_id: int = None):
        return await self._notify(user_id, "like", liker_username, problem_title, {"problem_id": problem_id})

    async def send_comment_notification(self, user_id: int, commenter_username: str, problem_title: str,
                                        problem_id: int = None):
        return await self._notify(user_id, "comment", commenter_username, problem_title, {"problem_id": problem_id})

    async def send_comment_reply_notification(self, user_id: int, replier_username: str, problem_title: str,
                                              problem_id: int = None):
        return await self._notify(user_id, "comment_reply", replier_username, problem_title,
                                  {"problem_id": problem_id})

    async def send_forum_reply_notification(self, user_id: int, replier_username: str, forum_title: str,
                                            forum_id: int, message_id: int):
        return await self._notify(user_id, "forum_reply", replier_username, forum_title,
                                  {"forum_id": forum_id, "message_id": message_id})

    async def send_follow_notification(self, user_id: int, follower_username: str):
        return await self._notify(user_id, "follow", follower_username, data={"username": follower_username})

    async def send_forum_invitation_notification(self, user_id: int, inviter_username: str, forum_title: str,
                                                 forum_id: int = None, invitation_id: int = None):
        # The data field drives the Accept/Decline buttons.
        return await self._notify(user_id, "forum_invitation", inviter_username, forum_title, {
            "forum_id": forum_id, "invitation_id": invitation_id,
            "inviter_name": inviter_username, "forum_title": forum_title})

    async def send_forum_invitation_accepted_notification(self, user_id: int, invitee_username: str,
                                                          forum_title: str):
        return await self._notify(user_id, "forum_invitation_accepted", invitee_username, forum_title)

    async def send_forum_join_request_notification(self, user_id: int, requester_username: str, forum_title: str,
                                                   forum_id: int = None, request_id: int = None):
        return await self._notify(user_id, "forum_join_request", requester_username, forum_title, {
            "forum_id": forum_id, "request_id": request_id,
            "requester_name": requester_username, "forum_title": forum_title})

    async def send_forum_join_request_accepted_notification(self, user_id: int, forum_title: str,
                                                            forum_id: int = None):
        return await self._notify(user_id, "forum_join_request_accepted", title=forum_title,
                                  data={"forum_id": forum_id})

    async def send_forum_join_request_declined_notification(self, user_id: int, forum_title: str):
        return await self._notify(user_id, "forum_join_request_declined", title=forum_title)

    async def send_forum_deleted_notification(self, user_id: int, forum_title: str, creator_username: str):
        return await self._notify(user_id, "forum_deleted", creator_username, forum_title)

    async def send_forum_review_notification(self, user_id: int, forum_title: str, approved: bool):
        return await self._notify(user_id, "forum_approved" if approved else "forum_rejected", title=forum_title)

    async def send_warning_notification(self, user_id: int, reason: str):
        return await self._notify(user_id, "moderation_warning", title=reason)

    async def send_new_report_notifications(self, report_id: int, reported_user_id: int):
        """Tell the staff about a report, except the member who sent it and the one it is about."""
        report = self.db.get(SiteReport, report_id)
        reported = self.db.get(User, reported_user_id)
        if not report or not reported:
            return
        reporter = report.reporter
        # A member who sends many reports at once must not fill the staff's inboxes: the bell still shows each one.
        recent = self.db.query(SiteReport.id).filter(
            SiteReport.reporter_id == reporter.id, SiteReport.id < report.id,
            SiteReport.created_at > report.created_at - timedelta(hours=1)).first()
        # Read before sending, because each notification commits.
        arguments = {"actor": reporter.username, "title": reported.username,
                     "data": {"link": f"/admin/reports?open={report.id}"}, "email": recent is None}
        staff = self.db.query(User.id).filter(
            User.role.in_(STAFF_ROLES) | User.is_superuser.is_(True), User.is_active.is_(True),
            User.is_verified.is_(True), User.is_banned.is_not(True),
            User.id.not_in([reporter.id, reported.id])).order_by(User.id).all()
        for user_id, in staff:
            await self._notify(user_id, "new_report", **arguments)

    async def send_new_teacher_application_notifications(self, application_id: int):
        """Tell the administrators, the only ones who may read and decide on an application."""
        application = self.db.get(TeacherApplication, application_id)
        applicant = self.db.get(User, application.user_id) if application else None
        if not applicant:
            return
        username = applicant.username
        administrators = self.db.query(User.id).filter(
            User.role.in_(("admin", "super_admin")) | User.is_superuser.is_(True), User.is_active.is_(True),
            User.is_verified.is_(True), User.is_banned.is_not(True), User.id != applicant.id).order_by(User.id).all()
        for user_id, in administrators:
            await self._notify(user_id, "new_teacher_application", username, data={"link": "/admin/teachers"})

    async def send_teacher_decision_notification(self, user_id: int, approved: bool):
        return await self._notify(user_id, "teacher_approved" if approved else "teacher_rejected",
                                  data={"link": "/teacher/apply"})
