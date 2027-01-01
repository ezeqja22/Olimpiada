"""The live forum connection: who receives what, and when it ends."""
import json
from contextlib import contextmanager
from datetime import datetime, timedelta

from starlette.websockets import WebSocketDisconnect

import forum_live
import models
from test_member_safety import ApiTest as Base


class ForumLiveTest(Base):
    def setUp(self):
        super().setUp()
        self.owner, self.reader, self.stranger = self.user(), self.user(), self.user()
        self.forum_id = self.forum(self.owner)
        self.join(self.forum_id, self.reader)

    @contextmanager
    def live(self, user, forum_id=None):
        with self.client.websocket_connect(f"/auth/forums/{forum_id or self.forum_id}/live") as socket:
            socket.send_json({"type": "hello", "token": user.headers["Authorization"][7:]})
            yield socket

    @contextmanager
    def ready(self, user, forum_id=None):
        with self.live(user, forum_id) as socket:
            self.assertEqual(socket.receive_json(), {"type": "ready"})
            yield socket

    def until(self, socket, kind):
        """The next event of this kind."""
        for _ in range(10):
            event = socket.receive_json()
            if event["type"] == kind:
                return event
        self.fail(f"No {kind} event")

    def closed(self, socket):
        with self.assertRaises(WebSocketDisconnect) as caught:
            for _ in range(50):
                socket.receive_json()
        return caught.exception.code

    def path(self, rest=""):
        return f"/auth/forums/{self.forum_id}{rest}"

    def membership(self, user):
        return self.db.query(models.ForumMembership.id).filter_by(forum_id=self.forum_id, user_id=user.id).scalar()

    def test_a_message_and_its_changes_arrive_as_the_api_shows_them(self):
        with self.ready(self.reader) as socket:
            sent = self.call("POST", self.path("/messages"), self.owner, json={"content": "Try $x^2$"})
            event = self.until(socket, "message")
            self.assertEqual(event["message"], sent)
            self.assertEqual(event["message"], self.call("GET", self.path("/messages"), self.reader)[0])
            self.assertNotIn("email", json.dumps(event))
            message = self.path(f"/messages/{sent['id']}")
            self.call("POST", message + "/pin", self.owner)
            self.assertEqual(self.until(socket, "pinned")["id"], sent["id"])
            reply = self.call("POST", message + "/replies", self.reader,
                              json={"content": "Yes", "parent_message_id": sent["id"]})
            self.assertEqual(self.until(socket, "replies"), {"type": "replies", "id": sent["id"], "count": 1})
            self.call("DELETE", self.path(f"/replies/{reply['id']}"), self.reader)
            self.assertEqual(self.until(socket, "replies")["count"], 0)
            self.call("PUT", message + "?new_content=Better", self.owner)
            self.assertEqual(self.until(socket, "edited")["content"], "Better")
            self.call("DELETE", message, self.owner)
            self.assertEqual(self.until(socket, "deleted")["id"], sent["id"])

    def test_deleting_a_shared_problem_removes_its_message(self):
        problem = self.call("POST", self.path("/problems"), self.owner,
                            json={"title": "T", "description": "D", "subject": "Mathematics"})["id"]
        sent = self.call("POST", self.path("/messages"), self.owner,
                         json={"content": "T", "message_type": "problem", "problem_id": problem})
        with self.ready(self.reader) as socket:
            self.call("DELETE", f"/auth/problems/{problem}", self.owner)
            self.assertEqual(self.until(socket, "deleted")["id"], sent["id"])

    def test_typing_is_told_only_for_those_who_may_write(self):
        with self.ready(self.reader) as reader, self.ready(self.stranger) as stranger, self.ready(self.owner) as owner:
            stranger.send_json({"type": "typing", "active": True})
            stranger.send_json({"type": "ping"})
            self.assertEqual(stranger.receive_json(), {"type": "ok"})
            reader.send_json({"type": "typing", "active": True})
            self.assertEqual(self.until(owner, "typing"), {
                "type": "typing", "user_id": self.reader.id, "username": self.reader.username, "active": True})

    def test_presence_reaches_members_but_not_visitors(self):
        with self.ready(self.owner) as owner, self.ready(self.stranger) as stranger:
            with self.ready(self.reader) as reader:
                reader.send_json({"type": "here"})
                self.assertEqual([m["username"] for m in self.until(owner, "online")["members"]],
                                 [self.reader.username])
                reader.send_json({"type": "leave"})
                self.assertEqual(self.until(owner, "online")["online_count"], 0)
            stranger.send_json({"type": "here"})
            self.assertEqual(stranger.receive_json(), {"type": "ok"})

    def test_a_broken_connection_does_not_mark_messages_as_read(self):
        status = dict(user_id=self.reader.id, forum_id=self.forum_id)
        with self.ready(self.owner) as owner:
            with self.ready(self.reader) as reader:
                reader.send_json({"type": "here"})
                self.until(reader, "online")
                self.until(owner, "online")
                seen = datetime.utcnow() - timedelta(seconds=20)
                self.db.query(models.UserOnlineStatus).filter_by(**status).update({"last_heartbeat": seen})
                self.db.commit()
            self.assertEqual(self.until(owner, "online")["online_count"], 0)
        self.db.expire_all()
        row = self.db.query(models.UserOnlineStatus).filter_by(**status).one()
        self.assertEqual((row.last_heartbeat, row.is_online), (seen, False))

    def test_the_list_of_forums_hears_only_about_own_forums(self):
        other = self.forum(self.owner, is_private=True)
        with self.ready(self.reader) as reader, self.ready(self.owner) as owner:
            self.call("POST", f"/auth/forums/{other}/messages", self.owner, json={"content": "secret plan"})
            event = self.until(owner, "activity")
            self.assertEqual((event["forum_id"], event["last_message"]["text"]), (other, "secret plan"))
            reader.send_json({"type": "ping"})
            self.assertEqual(reader.receive_json()["type"], "online")

    def test_refusals(self):
        private = self.forum(self.owner, is_private=True)
        with self.live(self.reader, private) as socket:
            self.assertEqual(self.closed(socket), forum_live.REFUSED)
        with self.live(self.reader, 999999) as socket:
            self.assertEqual(self.closed(socket), forum_live.REFUSED)
        with self.client.websocket_connect(self.path("/live")) as socket:
            socket.send_json({"type": "hello", "token": "wrong"})
            self.assertEqual(self.closed(socket), forum_live.SIGNED_OUT)
        with self.client.websocket_connect(self.path("/live")) as socket:
            socket.send_text("not json")
            self.assertEqual(self.closed(socket), forum_live.SIGNED_OUT)

    def test_kicked_and_banned_members_hear_nothing_more(self):
        self.call("PUT", self.path(), self.owner, json={"is_private": True})
        with self.ready(self.reader) as socket:
            self.call("DELETE", self.path(f"/members/{self.membership(self.reader)}"), self.owner)
            self.call("POST", self.path("/messages"), self.owner, json={"content": "without you"})
            self.assertEqual(self.closed(socket), forum_live.CHANGED)
        with self.live(self.reader) as socket:
            self.assertEqual(self.closed(socket), forum_live.REFUSED)

        self.call("PUT", self.path(), self.owner, json={"is_private": False})
        self.join(self.forum_id, self.reader)
        with self.ready(self.reader) as socket:
            self.call("POST", self.path(f"/members/{self.membership(self.reader)}/ban"), self.owner)
            self.assertEqual(self.closed(socket), forum_live.CHANGED)
        with self.live(self.reader) as socket:
            self.assertEqual(self.closed(socket), forum_live.REFUSED)

    def test_a_forum_that_becomes_private_or_is_deleted_sends_visitors_away(self):
        with self.ready(self.stranger) as socket:
            self.call("PUT", self.path(), self.owner, json={"is_private": True})
            self.assertEqual(self.closed(socket), forum_live.CHANGED)
        with self.live(self.stranger) as socket:
            self.assertEqual(self.closed(socket), forum_live.REFUSED)
        with self.ready(self.reader) as socket:
            self.call("DELETE", self.path(), self.designated_admin())
            self.assertEqual(self.closed(socket), forum_live.CHANGED)

    def test_signing_out_a_site_ban_and_a_new_password_end_the_connection(self):
        admin = self.user("admin")
        with self.ready(self.reader) as socket:
            self.call("PUT", f"/admin/users/{self.reader.id}", admin, json={"is_banned": True})
            self.assertEqual(self.closed(socket), forum_live.CHANGED)
        with self.live(self.reader) as socket:
            self.assertEqual(self.closed(socket), forum_live.REFUSED)
        with self.ready(self.stranger) as socket:
            self.call("POST", "/access/session/logout", self.stranger)
            self.assertEqual(self.closed(socket), forum_live.CHANGED)
        with self.live(self.stranger) as socket:
            self.assertEqual(self.closed(socket), forum_live.SIGNED_OUT)

    def test_one_member_cannot_open_endless_connections(self):
        original, forum_live.MAX_PER_USER = forum_live.MAX_PER_USER, 1
        try:
            with self.ready(self.reader), self.live(self.reader) as second:
                self.assertEqual(self.closed(second), forum_live.TOO_MANY)
        finally:
            forum_live.MAX_PER_USER = original

    def test_a_flood_ends_the_connection(self):
        with self.ready(self.reader) as socket:
            for _ in range(40):
                socket.send_json({"type": "typing", "active": False})
            self.assertEqual(self.closed(socket), forum_live.TOO_SLOW)

    def test_nothing_is_told_when_the_change_is_rolled_back(self):
        called = []
        forum_live.after_commit(self.db, called.append, 1)
        self.db.execute(models.User.__table__.select().limit(1))
        self.db.rollback()
        self.db.commit()
        self.assertEqual(called, [])


del Base
