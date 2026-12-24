"""In-app notifications and their matching emails."""
import logging
from typing import Optional

from fastapi import BackgroundTasks
from sqlalchemy.orm import Session
from starlette.concurrency import run_in_threadpool

from email_service import email_service, plain_text_to_html, public_site_url
from models import Notification, NotificationPreferences, User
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
}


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
                                  data: Optional[dict] = None) -> Optional[Notification]:
        """Create the in-app notification and send the email, each only if it is switched on.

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
            if self._email_enabled(settings, preferences, notification_type):
                await self._send_email(self.db.get(User, user_id), title, message)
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

    async def _send_email(self, user: Optional[User], title: str, message: str):
        if not user or not user.is_verified or not user.is_active or user.is_banned:
            return
        english = user.preferred_language == "en"
        site = public_site_url()
        greeting = f"Hello {user.username}," if english else f"Përshëndetje {user.username},"
        visit = "Open Olimpiada" if english else "Hap Olimpiadën"
        body = (f"{plain_text_to_html(greeting)}<br><br>{plain_text_to_html(message)}<br><br>"
                f'<a href="{site}">{visit}</a>')
        # Delivery uses blocking network calls, so keep it off the event loop.
        await run_in_threadpool(email_service.send_notification_email, user.email, f"Olimpiada: {title}", body)

    async def _notify(self, user_id, notification_type, actor="", title="", data=None):
        user = self.db.get(User, user_id) if user_id else None
        if not user:
            return None
        english = user.preferred_language == "en"
        texts = TEXTS[notification_type]
        return await self.create_notification(
            user_id, notification_type, texts[1 if english else 0],
            texts[3 if english else 2].format(actor=actor, title=title), data)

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
