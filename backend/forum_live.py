"""Live forum chat: one WebSocket for each open forum page.

Messages are written through the normal API; this module only tells the open pages what changed.
The connections live in the memory of this process. If the site ever runs in several processes,
`publish` and the `drop_*` functions must also go through something shared, such as Redis. Pages that
miss an event catch up by themselves: they load the messages on every connection and once a minute.
"""
import asyncio
import json
import logging
import threading
import time
from datetime import datetime, timedelta

import anyio
from fastapi import APIRouter, HTTPException, WebSocket, WebSocketDisconnect
from sqlalchemy import event, inspect, or_
from starlette.concurrency import run_in_threadpool

from auth.dependencies import authenticate_token
from auth.schemas import ForumMessage as ForumMessageSchema, ForumPreview, PublicUser
from database import SessionLocal
from models import Forum, ForumMembership, ForumReply, User, UserOnlineStatus, UserSession
from phase1_service import is_staff
from phase2_service import can_enter_forum

logger = logging.getLogger(__name__)
router = APIRouter()

HELLO_SECONDS = 10      # to present a login after connecting
SILENCE_SECONDS = 75    # the page speaks every 25 seconds
PRESENCE_SECONDS = 60   # a member counts as present this long after the last sign
QUEUE_LIMIT = 200       # events waiting for one slow connection
MAX_PER_USER = 10       # open forum pages of one member

# Closing codes, also known to the page (src/hooks/useForumLive.js)
CHANGED = 4001    # what the member may see changed: connect again
SIGNED_OUT = 4401
REFUSED = 4403
TOO_MANY = 4429
TOO_SLOW = 1013


class Connection:
    """One open page. Other threads may call `offer` and `drop`."""

    def __init__(self, forum_id):
        self.loop = asyncio.get_running_loop()
        self.queue = asyncio.Queue(QUEUE_LIMIT)
        self.forum_id = forum_id
        self.user_id = None
        self.username = ""
        self.member = False      # may see who is present
        self.takes_part = False  # may write
        self.forums = set()      # the member's own forums, for the list beside the chat
        self.here = False        # the chat is on the member's screen
        self.ready = False
        self.last_typing = 0.0

    def offer(self, text):
        self._later(self._put, text)

    def drop(self, code):
        self._later(self._end, code)

    def _later(self, call, value):
        try:
            self.loop.call_soon_threadsafe(call, value)
        except RuntimeError:
            pass  # The server is stopping.

    def _put(self, text):
        if self.queue.full():
            self._end(TOO_SLOW)
        else:
            self.queue.put_nowait(text)

    def _end(self, code):
        """Whatever still waits is not sent: the member may have lost the right to read it."""
        while not self.queue.empty():
            self.queue.get_nowait()
        self.queue.put_nowait(code)


class Hub:
    def __init__(self):
        self.lock = threading.Lock()
        self.connections = set()

    def add(self, connection):
        with self.lock:
            own = sum(other.user_id == connection.user_id for other in self.connections)
            if own >= MAX_PER_USER:
                return False
            self.connections.add(connection)
            return True

    def remove(self, connection):
        with self.lock:
            self.connections.discard(connection)

    def select(self, wanted):
        with self.lock:
            return [connection for connection in self.connections if wanted(connection)]

    def send(self, wanted, data):
        receivers = self.select(lambda connection: connection.ready and wanted(connection))
        if receivers:
            text = json.dumps(data)
            for connection in receivers:
                connection.offer(text)

    def drop(self, wanted, code=CHANGED):
        with self.lock:
            leaving = [connection for connection in self.connections if wanted(connection)]
            self.connections.difference_update(leaving)
        for connection in leaving:
            connection.drop(code)


hub = Hub()


# ------------------------------
# Telling the open pages
# ------------------------------
def publish(forum_id, kind, members_only=False, **data):
    """Tell everybody who has this forum open. Call it after the commit."""
    hub.send(lambda connection: connection.forum_id == forum_id and (connection.member or not members_only),
             {"type": kind, **data})


def forum_preview(message):
    """The newest message, shortened for a list of forums."""
    return ForumPreview(
        author=message.author.username, message_type=message.message_type or "text", created_at=message.created_at,
        text="" if message.message_type in ("image", "problem") else " ".join(message.content.split())[:140])


def publish_message(message):
    """Show a new message in the open chats, and in the forum lists of the other members."""
    try:
        publish(message.forum_id, "message",
                message=ForumMessageSchema.model_validate(message).model_dump(mode="json"))
        forum_id = message.forum_id
        hub.send(lambda connection: forum_id in connection.forums,
                 {"type": "activity", "forum_id": forum_id, "author_id": message.author_id,
                  "last_message": forum_preview(message).model_dump(mode="json")})
    except Exception:
        # The message is saved; the pages find it with their next check.
        logger.exception("Could not announce a forum message")


def count_replies(message_id, db):
    return db.query(ForumReply).filter(
        ForumReply.parent_message_id == message_id, ForumReply.is_deleted.is_(False)).count()


def drop_user(user_id):
    hub.drop(lambda connection: connection.user_id == user_id)


def drop_forum(forum_id):
    hub.drop(lambda connection: connection.forum_id == forum_id or forum_id in connection.forums)


def after_commit(db, call, *args, **kwargs):
    """Run `call` once the current transaction is saved, and never if it is rolled back."""
    db.info.setdefault("live_calls", []).append((call, args, kwargs))


WATCHED = {
    User: ("is_banned", "is_active", "is_verified", "role", "is_superuser"),
    UserSession: ("revoked_at",),
    ForumMembership: ("is_active", "is_banned", "role"),
    Forum: ("is_private", "is_approved"),
}


@event.listens_for(SessionLocal, "after_flush")
def notice_access_changes(db, _context):
    """Every change of a right ends the connections it touches; the pages connect again and are checked again."""
    for row in [*db.new, *db.dirty, *db.deleted]:
        fields = WATCHED.get(type(row))
        if not fields:
            continue
        if type(row) is not ForumMembership and row not in db.dirty:
            continue
        if row in db.dirty and not any(inspect(row).attrs[field].history.has_changes() for field in fields):
            continue
        if isinstance(row, Forum):
            after_commit(db, drop_forum, row.id)
        else:
            after_commit(db, drop_user, row.id if isinstance(row, User) else row.user_id)


@event.listens_for(SessionLocal, "after_commit")
def run_waiting_calls(db):
    for call, args, kwargs in db.info.pop("live_calls", ()):
        try:
            call(*args, **kwargs)
        except Exception:
            logger.exception("Could not update the open forum pages")


@event.listens_for(SessionLocal, "after_soft_rollback")
def forget_waiting_calls(db, _previous):
    db.info.pop("live_calls", None)


# ------------------------------
# Who is in the chat
# ------------------------------
def online_members(forum_id, db):
    """Members with the chat open, for the page."""
    since = datetime.utcnow() - timedelta(seconds=PRESENCE_SECONDS)
    db.query(UserOnlineStatus).filter(
        UserOnlineStatus.forum_id == forum_id, UserOnlineStatus.is_online.is_(True),
        UserOnlineStatus.last_heartbeat <= since).update({"is_online": False}, synchronize_session=False)
    db.commit()
    online = db.query(User).join(UserOnlineStatus, UserOnlineStatus.user_id == User.id).filter(
        UserOnlineStatus.forum_id == forum_id, UserOnlineStatus.is_online.is_(True)).order_by(User.username).all()
    members = [PublicUser.model_validate(member).model_dump(mode="json") for member in online]
    return {"online_count": len(members), "members": members}


def announce_presence(forum_id, db):
    publish(forum_id, "online", members_only=True, **online_members(forum_id, db))


def enter_chat(user_id, forum_id, db):
    """Note that the chat is on the member's screen. Returns when it last was."""
    now = datetime.utcnow()
    status = db.get(UserOnlineStatus, (user_id, forum_id))
    last_seen = status.last_heartbeat if status else None
    arriving = not (status and status.is_online and last_seen
                    and last_seen > now - timedelta(seconds=PRESENCE_SECONDS))
    if status:
        status.last_heartbeat = now
        status.is_online = True
    else:
        db.add(UserOnlineStatus(user_id=user_id, forum_id=forum_id, last_heartbeat=now, is_online=True))
    db.commit()
    if arriving:
        announce_presence(forum_id, db)
    return last_seen


def leave_chat(user_id, forum_id, db, seen=True):
    """Note that the chat was closed. `seen` is False when the connection broke, so nobody knows what was read."""
    status = db.get(UserOnlineStatus, (user_id, forum_id))
    if not status or not status.is_online:
        return
    if seen:
        status.last_heartbeat = datetime.utcnow()
    status.is_online = False
    db.commit()
    announce_presence(forum_id, db)


# ------------------------------
# The connection
# ------------------------------
def check_access(connection, token, db):
    """The same rules as reading the forum through the API. Raises HTTPException."""
    user = authenticate_token(token, db)
    if not user.is_verified:
        raise HTTPException(403, "Email not verified")
    if connection.user_id is None:
        connection.user_id, connection.username = user.id, user.username
        # Known before the forum is checked, so a right that is taken away meanwhile ends this connection.
        if not hub.add(connection):
            raise HTTPException(429, "Too many open forum pages")
    elif connection.user_id != user.id:
        raise HTTPException(401, "Another account")
    if not can_enter_forum(user, db.get(Forum, connection.forum_id), db):
        raise HTTPException(403, "Access denied")
    joined = db.query(ForumMembership.forum_id).filter(
        ForumMembership.user_id == user.id, ForumMembership.is_active.is_(True),
        ForumMembership.is_banned.is_not(True))
    own = db.query(Forum.id).filter(or_(Forum.creator_id == user.id, Forum.id.in_(joined.scalar_subquery())))
    connection.member = joined.filter(ForumMembership.forum_id == connection.forum_id).first() is not None
    connection.takes_part = connection.member or is_staff(user)
    connection.forums = {row.id for row in own}


def closing_code(error):
    return {401: SIGNED_OUT, 429: TOO_MANY}.get(error.status_code, REFUSED)


def open_connection(connection, token):
    with SessionLocal() as db:
        check_access(connection, token, db)


def still_there(connection, token, here):
    """The page's regular sign of life. Checks the login again, as every request does."""
    with SessionLocal() as db:
        check_access(connection, token, db)
        connection.here = here and connection.member
        if connection.here:
            enter_chat(connection.user_id, connection.forum_id, db)
        if connection.member:
            return {"type": "online", **online_members(connection.forum_id, db)}
        return {"type": "ok"}


def gone(connection, seen):
    """The page was closed. Another page of the same member may still show this chat."""
    connection.here = False
    if hub.select(lambda other: other is not connection and other.here and other.user_id == connection.user_id
                  and other.forum_id == connection.forum_id):
        return
    with SessionLocal() as db:
        leave_chat(connection.user_id, connection.forum_id, db, seen)


def read(text):
    try:
        data = json.loads(text) if len(text) <= 4096 else None
    except ValueError:
        data = None
    return data if isinstance(data, dict) else {}


async def listen(socket, connection, token):
    """Handle what the page says. Returns the closing code."""
    budget, renewed = 30, time.monotonic()
    while True:
        with anyio.fail_after(SILENCE_SECONDS):
            data = read(await socket.receive_text())
        now = time.monotonic()
        if now - renewed >= 10:
            budget, renewed = 30, now
        budget -= 1
        if budget < 0:
            return TOO_SLOW
        kind = data.get("type")
        if kind in ("here", "ping"):
            try:
                answer = await run_in_threadpool(still_there, connection, token, kind == "here")
            except HTTPException as error:
                return closing_code(error)
            connection.offer(json.dumps(answer))
        elif kind == "typing" and connection.takes_part:
            active = data.get("active") is True
            if active and now - connection.last_typing < 1:
                continue
            connection.last_typing = now if active else 0.0
            publish(connection.forum_id, "typing", user_id=connection.user_id, username=connection.username,
                    active=active)
        elif kind == "leave" and connection.here:
            await run_in_threadpool(gone, connection, True)


async def deliver(socket, connection):
    """Send the waiting events in order. Returns the closing code."""
    while True:
        item = await connection.queue.get()
        if isinstance(item, int):
            return item
        with anyio.fail_after(20):
            await socket.send_text(item)


async def converse(socket, connection, token):
    """Listen and deliver until one of them ends. Returns the closing code, or None if the page left."""
    code = None

    async def run(part, *args):
        nonlocal code
        try:
            code = await part(*args)
        except TimeoutError:
            code = TOO_SLOW
        except WebSocketDisconnect:
            code = None
        group.cancel_scope.cancel()

    async with anyio.create_task_group() as group:
        group.start_soon(run, listen, socket, connection, token)
        group.start_soon(run, deliver, socket, connection)
    return code


@router.websocket("/auth/forums/{forum_id}/live")
async def forum_live(socket: WebSocket, forum_id: int):
    """The first text must carry the login: an address with the token in it would end up in logs."""
    await socket.accept()
    connection = Connection(forum_id)
    code = 1011
    try:
        with anyio.fail_after(HELLO_SECONDS):
            hello = read(await socket.receive_text())
        token = hello.get("token")
        if hello.get("type") != "hello" or not isinstance(token, str):
            code = SIGNED_OUT
            return
        try:
            await run_in_threadpool(open_connection, connection, token)
        except HTTPException as error:
            code = closing_code(error)
            return
        connection.offer('{"type": "ready"}')
        # Events from here on reach the page; it loads everything earlier when it reads "ready".
        connection.ready = True
        code = await converse(socket, connection, token)
    except TimeoutError:
        code = TOO_SLOW
    except WebSocketDisconnect:
        code = None
    except Exception:
        logger.exception("A live forum connection failed")
    finally:
        hub.remove(connection)
        # Finish tidying up even if the server is stopping, but do not hold it back for long.
        with anyio.move_on_after(5, shield=True):
            if code is not None:
                try:
                    await socket.close(code)
                except (RuntimeError, WebSocketDisconnect):
                    pass  # It is closed already.
            if connection.here:
                try:
                    await run_in_threadpool(gone, connection, False)
                except Exception:
                    logger.exception("Could not note that a member left a chat")
