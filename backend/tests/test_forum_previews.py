"""The chat's list of forums: newest message, unread count, and who is there."""
from datetime import datetime, timedelta

import models
from test_member_safety import ApiTest as Base


class ForumPreviewTest(Base):
    def setUp(self):
        super().setUp()
        self.owner, self.reader, self.stranger = self.user(), self.user(), self.user()
        joined = datetime.utcnow() - timedelta(days=2)
        self.forum = models.Forum(title="Numbers", creator_id=self.owner.id, is_private=True)
        self.db.add(self.forum)
        self.db.flush()
        for member, role in ((self.owner, "creator"), (self.reader, "member")):
            self.db.add(models.ForumMembership(forum_id=self.forum.id, user_id=member.id, role=role, joined_at=joined))
        self.db.commit()

    def write(self, author, content, ago, **fields):
        message = models.ForumMessage(forum_id=self.forum.id, author_id=author.id, content=content,
                                      created_at=datetime.utcnow() - ago, **fields)
        self.db.add(message)
        self.db.commit()
        return message

    def listed(self, user):
        rows = self.client.get("/auth/forums/my-forums", headers=user.headers).json()
        return next((row for row in rows if row["id"] == self.forum.id), None)

    def call(self, method, path, user):
        response = self.client.request(method, f"/auth/forums/{self.forum.id}{path}", headers=user.headers)
        self.assertEqual(response.status_code, 200, response.text)
        return response.json()

    def test_unread_counts_only_what_others_wrote_since_the_last_visit(self):
        self.write(self.owner, "before joining", timedelta(days=3))
        self.write(self.owner, "first", timedelta(hours=2))
        self.write(self.reader, "mine", timedelta(hours=1))
        self.write(self.owner, "a\n long   text " + "x" * 300, timedelta(minutes=5))
        row = self.listed(self.reader)
        self.assertEqual(row["unread_count"], 2)
        self.assertEqual(row["last_message"]["author"], self.owner.username)
        self.assertTrue(row["last_message"]["text"].startswith("a long text x"))
        self.assertEqual(len(row["last_message"]["text"]), 140)
        self.assertEqual(self.listed(self.owner)["unread_count"], 1)

        self.assertIsNone(self.call("POST", "/online", self.reader)["last_seen"])
        self.assertEqual(self.listed(self.reader)["unread_count"], 0)
        self.call("DELETE", "/online", self.reader)
        self.write(self.owner, "later", timedelta(seconds=-1))
        self.assertEqual(self.listed(self.reader)["unread_count"], 1)
        self.assertIsNotNone(self.call("POST", "/online", self.reader)["last_seen"])

    def test_leaving_twice_does_not_hide_new_messages(self):
        self.call("POST", "/online", self.reader)
        self.call("DELETE", "/online", self.reader)
        self.write(self.owner, "new", timedelta(0))
        self.call("DELETE", "/online", self.reader)
        self.assertEqual(self.listed(self.reader)["unread_count"], 1)

    def test_strangers_see_no_preview_and_an_empty_forum_has_none(self):
        self.assertIsNone(self.listed(self.stranger))
        row = self.listed(self.reader)
        self.assertEqual((row["last_message"], row["unread_count"]), (None, 0))

    def test_online_members_are_named_without_private_data(self):
        self.call("POST", "/online", self.reader)
        data = self.call("GET", "/online-count", self.owner)
        self.assertEqual(data["online_count"], 1)
        self.assertEqual(data["members"][0]["username"], self.reader.username)
        self.assertNotIn("email", data["members"][0])

    def test_messages_carry_their_number_of_replies(self):
        message = self.write(self.owner, "question", timedelta(minutes=1))
        for deleted in (False, False, True):
            self.db.add(models.ForumReply(content="r", author_id=self.reader.id, forum_id=self.forum.id,
                                          parent_message_id=message.id, is_deleted=deleted))
        self.db.commit()
        self.assertEqual(self.call("GET", "/messages", self.reader)[0]["reply_count"], 2)


del Base
