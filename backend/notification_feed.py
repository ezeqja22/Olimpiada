"""What the bell and the notifications page read: who did what, and which invitations still wait."""
import re

from learning_models import Enrollment
from models import ForumInvitation, ForumJoinRequest

# Older notifications keep the member and the problem only inside their sentence.
SENTENCES = {
    "like": re.compile(r"(?P<actor>.+?) (?:pëlqeu problemin tënd|liked your problem) '(?P<subject>.*)'\.?", re.S),
    "comment": re.compile(r"(?P<actor>.+?) (?:komentoi te problemi yt|commented on your problem) '(?P<subject>.*)'\.?", re.S),
    "follow": re.compile(r"(?P<actor>.+?) (?:filloi të të ndjekë|started following you)\.?", re.S),
}
# Type: (its table, the id of the request inside the notification)
REQUESTS = {
    "forum_invitation": (ForumInvitation, "invitation_id"),
    "forum_join_request": (ForumJoinRequest, "request_id"),
    "classroom_invitation": (Enrollment, "invitation_id"),
}


def names(notification_type, message, data) -> dict:
    """The member who acted and the problem, forum or class it is about, where they are known."""
    data = data or {}
    found = SENTENCES[notification_type].fullmatch(message) if notification_type in SENTENCES else None
    found = found.groupdict() if found else {}
    return {"actor": data.get("actor") or data.get("inviter_name") or data.get("requester_name") or found.get("actor"),
            "subject": data.get("subject") or data.get("forum_title") or found.get("subject")}


def describe(db, notifications) -> list:
    """Notifications as the site shows them, newest first. `answer` is the state of an invitation or a request."""
    wanted = {}
    for row in notifications:
        if row.type in REQUESTS:
            wanted.setdefault(row.type, set()).add((row.data or {}).get(REQUESTS[row.type][1]))
    answers = {}
    for kind, ids in wanted.items():
        table = REQUESTS[kind][0]
        for request_id, status in db.query(table.id, table.status).filter(table.id.in_(ids - {None})):
            answers[kind, request_id] = status
    result = []
    for row in notifications:
        # Someone invited to the same class twice answers only the latest invitation.
        answer = answers.pop((row.type, (row.data or {}).get(REQUESTS[row.type][1])), None) if row.type in REQUESTS else None
        result.append({"id": row.id, "user_id": row.user_id, "type": row.type, "title": row.title,
                       "message": row.message, "data": row.data, "is_read": row.is_read,
                       "created_at": row.created_at, "answer": answer, **names(row.type, row.message, row.data)})
    return result


def count_lines(rows) -> int:
    """How many lines (type, message, data) take on the site, where the likes of one problem share a line."""
    lines, liked = 0, set()
    for kind, message, data in rows:
        subject = names(kind, message, data)["subject"] if kind == "like" else None
        if subject:
            liked.add(subject)
        else:
            lines += 1
    return lines + len(liked)
