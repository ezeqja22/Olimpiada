"""Member privacy, account safety, moderation and deletion rules, through the real API."""
import unittest
import uuid
from datetime import date, datetime, timedelta
from unittest.mock import patch

from fastapi.testclient import TestClient

import models
from auth.utils import create_jwt, hash_password
from database import SessionLocal, engine
from email_service import EmailService
from main import app

PASSWORD = "ExamplePassword123!"
PASSWORD_HASH = hash_password(PASSWORD)


class ApiTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        models.Base.metadata.create_all(bind=engine)
        cls.client = TestClient(app)

    def setUp(self):
        self.db = SessionLocal()
        self.addCleanup(self.db.close)
        self.sent = []

        def deliver(_service, to_email, subject, html_content):
            self.sent.append((to_email, subject, html_content))
            return True
        mail = patch.object(EmailService, "_send_html", deliver)
        mail.start()
        self.addCleanup(mail.stop)

    def user(self, role="student", **fields):
        name = "u" + uuid.uuid4().hex[:12]
        values = dict(username=name, email=f"{name}@example.org", password_hash=PASSWORD_HASH, role=role,
                      is_verified=True, is_active=True, is_banned=False, created_at=datetime.utcnow())
        user = models.User(**{**values, **fields})
        self.db.add(user)
        self.db.commit()
        # Other test files share this database when run by unittest and count active members.
        self.addCleanup(self.retire, user.id)
        user.headers = {"Authorization": "Bearer " + create_jwt(user.id, self.db)}
        self.db.commit()
        return user

    def designated_admin(self):
        admin = self.user("admin")
        original = admin.email
        def restore_email():
            self.db.query(models.User).filter_by(id=admin.id).update({"email":original})
            self.db.commit()
        self.addCleanup(restore_email)
        admin.email = "lbejko21@epoka.edu.al"
        self.db.commit()
        return admin

    def retire(self, user_id):
        self.db.query(models.User).filter_by(id=user_id).update({"is_active": False})
        self.db.commit()

    def setting(self, key, value):
        """Change a site setting for one test."""
        def remove():
            self.db.query(models.SystemSettings).filter_by(key=key).delete()
            self.db.commit()
        remove()
        self.db.add(models.SystemSettings(key=key, value=value))
        self.db.commit()
        self.addCleanup(remove)

    def call(self, method, path, user=None, expect=200, **kwargs):
        response = self.client.request(method, path, headers=user.headers if user else {}, **kwargs)
        self.assertEqual(response.status_code, expect, f"{method} {path}: {response.text}")
        self.db.expire_all()
        return response.json()

    def problem(self, author, **fields):
        data = {"title": "Sum of cubes", "description": "Prove it", "subject": "Mathematics", **fields}
        return self.call("POST", "/auth/problems/", author, json=data)["id"]

    def forum(self, owner, **fields):
        data = {"title": "Forum " + uuid.uuid4().hex[:8], "description": "Notes", **fields}
        return self.call("POST", "/auth/forums", owner, json=data)["id"]

    def join(self, forum_id, *users):
        for user in users:
            self.call("POST", f"/auth/forums/{forum_id}/join", user)

    def invite(self, forum_id, owner, guest):
        invitation = self.call("POST", f"/auth/forums/{forum_id}/invite", owner,
                               json={"invitee_id": guest.id, "forum_id": forum_id})
        self.call("POST", f"/auth/forums/{forum_id}/invitations/{invitation['id']}/accept", guest)

    def ban_from_forum(self, forum_id, owner, guest):
        membership = self.db.query(models.ForumMembership).filter_by(forum_id=forum_id, user_id=guest.id).one()
        self.call("POST", f"/auth/forums/{forum_id}/members/{membership.id}/ban", owner, json={})

    def message(self, forum_id, user, text="Hello"):
        return self.call("POST", f"/auth/forums/{forum_id}/messages", user,
                         json={"content": text, "message_type": "text"})["id"]


class PrivacyTests(ApiTest):
    def assert_private(self, body, *owners):
        text = str(body)
        for secret in ("password_hash", "verification_code", "reset_token", "$2b$"):
            self.assertNotIn(secret, text)
        for owner in owners:
            self.assertNotIn(owner.email, text)

    def test_member_lists_and_comments_never_show_emails_or_hashes(self):
        author, reader = self.user(), self.user()
        self.call("POST", f"/auth/follow/{author.id}", reader)
        problem = self.problem(author)
        comment = self.call("POST", f"/auth/problems/{problem}/comments", author, json={"text": "Hint"})
        self.assert_private(comment, author)
        followers = self.call("GET", f"/auth/followers/{author.id}", reader)
        self.assertEqual([row["username"] for row in followers], [reader.username])
        for body in (followers,
                     self.call("GET", f"/auth/following/{reader.id}", reader),
                     self.call("GET", f"/auth/problems/{problem}/comments", reader),
                     self.call("GET", f"/auth/problems/id/{problem}", reader),
                     self.call("GET", f"/auth/user/{author.username}", reader)):
            self.assert_private(body, author, reader)

    def test_banned_members_list_hides_contact_details(self):
        owner, guest = self.user(), self.user()
        forum = self.forum(owner)
        self.join(forum, guest)
        self.ban_from_forum(forum, owner, guest)
        self.assert_private(self.call("GET", f"/auth/forums/{forum}/banned-members", owner), guest)
        self.call("GET", f"/auth/forums/{forum}/banned-members", self.user(), expect=403)

    def test_votes_do_not_reveal_who_voted(self):
        author, voter, reader = self.user(), self.user(), self.user()
        problem = self.problem(author)
        self.call("POST", f"/auth/problems/{problem}/vote", voter, json={"vote_type": "like"})
        votes = self.call("GET", f"/auth/problems/{problem}/votes", reader)
        self.assertEqual([vote["user_id"] for vote in votes], [None])

    def test_private_forum_is_closed_to_outsiders(self):
        owner, guest, outsider = self.user(), self.user(), self.user()
        forum = self.forum(owner, is_private=True)
        self.invite(forum, owner, guest)
        title = "Secret " + uuid.uuid4().hex[:8]
        problem = self.call("POST", f"/auth/forums/{forum}/problems", owner, json={
            "title": title, "description": "Hidden", "subject": "Mathematics", "forum_id": forum})["id"]
        message = self.message(forum, owner, "Hidden words")
        self.call("GET", f"/auth/problems/id/{problem}", guest)
        self.call("GET", f"/auth/forums/{forum}/messages", guest)
        for method, path, body in (
                ("GET", f"/auth/problems/id/{problem}", None), ("GET", f"/auth/problems/{problem}/comments", None),
                ("GET", f"/auth/problems/{problem}/votes", None), ("GET", f"/auth/problems/{problem}/images", None),
                ("POST", f"/auth/problems/{problem}/comments", {"text": "Let me in"}),
                ("POST", f"/auth/problems/{problem}/vote", {"vote_type": "like"}),
                ("POST", f"/auth/problems/{problem}/bookmark", None), ("POST", f"/auth/problems/{problem}/view", None),
                ("GET", f"/auth/forums/{forum}/messages", None), ("GET", f"/auth/forums/{forum}/problems", None),
                ("GET", f"/auth/forums/{forum}/members", None),
                ("GET", f"/auth/forums/{forum}/messages/{message}/replies", None),
                ("POST", "/auth/reports/message", {"message_id": message, "category": "Spam"})):
            response = self.client.request(method, path, headers=outsider.headers, json=body)
            self.assertIn(response.status_code, (403, 404), f"{method} {path}: {response.text}")
        for path in (f"/auth/user/{owner.username}", f"/auth/problems/search?q={title}", "/auth/problems/trending",
                     "/auth/problems/?limit=100"):
            self.assertNotIn(title, str(self.call("GET", path, outsider)), path)


class AccountTests(ApiTest):
    def test_codes_are_never_returned_and_guessing_is_limited(self):
        name = "n" + uuid.uuid4().hex[:12]
        body = {"username": name, "email": f"{name}@example.org", "password": PASSWORD, "parent_email": f"parent-{name}@example.org"}
        answer = self.call("POST", "/auth/register", json=body)
        user = self.db.query(models.User).filter_by(username=name).one()
        code = user.verification_code
        self.assertNotIn(code, str(answer))
        self.assertIn(code, self.sent[-1][2])
        wrong = "000000" if code != "000000" else "111111"
        for _ in range(5):
            self.call("POST", "/auth/verify-email", expect=400, json={"email": user.email, "verification_code": wrong})
        self.call("POST", "/auth/verify-email", expect=429, json={"email": user.email, "verification_code": code})

    def test_unverified_account_cannot_post(self):
        user = self.user(is_verified=False)
        self.call("POST", "/auth/problems/", user, expect=403,
                  json={"title": "T", "description": "D", "subject": "Mathematics"})
        self.call("POST", "/auth/forums", user, expect=403, json={"title": "Forum", "description": "D"})

    def test_password_reset_uses_a_hashed_single_use_link_and_ends_sessions(self):
        user = self.user()
        self.call("POST", "/auth/forgot-password", json={"email": user.email})
        token = self.sent[-1][2].split("reset-password?token=")[1].split('"')[0].split("<")[0].strip()
        row = self.db.query(models.PasswordResetToken).filter_by(user_id=user.id, used=False).one()
        self.assertNotEqual(row.token, token)
        self.call("POST", "/auth/reset-password", expect=400, json={"token": token, "new_password": "short"})
        self.call("POST", "/auth/reset-password", json={"token": token, "new_password": "BetterPassword456!"})
        self.call("GET", "/auth/me", user, expect=401)
        self.call("POST", "/auth/reset-password", expect=400, json={"token": token, "new_password": "Another789pass!"})
        self.call("POST", "/auth/login", json={"email": user.email, "password": "BetterPassword456!"})

    def test_reset_answer_is_the_same_for_unknown_addresses(self):
        known = self.call("POST", "/auth/forgot-password", json={"email": self.user().email})
        self.assertEqual(known, self.call("POST", "/auth/forgot-password", json={"email": "nobody@example.org"}))
        # Pages opened before an update still send the address in the link.
        self.assertEqual(known, self.call("POST", "/auth/forgot-password?email=nobody@example.org"))

    def test_changing_password_keeps_this_device_and_limits_guesses(self):
        user = self.user()
        other = {"Authorization": "Bearer " + create_jwt(user.id, self.db)}
        self.call("POST", "/auth/change-password", user,
                  json={"old_password": PASSWORD, "new_password": "BetterPassword456!"})
        self.call("GET", "/auth/me", user)
        self.assertEqual(self.client.get("/auth/me", headers=other).status_code, 401)
        guesser = self.user()
        codes = [self.client.post("/auth/verify-password", headers=guesser.headers,
                                  json={"old_password": "wrong"}).status_code for _ in range(10)]
        self.assertEqual(set(codes), {400})
        self.call("POST", "/auth/verify-password", guesser, expect=429, json={"old_password": PASSWORD})

    def test_sign_ups_can_be_closed(self):
        self.setting("registration_enabled", "false")
        self.call("POST", "/auth/register", expect=403,
                  json={"username": "late" + uuid.uuid4().hex[:6], "email": "late@example.org", "password": PASSWORD, "parent_email": "parent@example.org"})

    def test_deleted_account_keeps_contributions_without_the_person(self):
        author, reader = self.user(), self.user()
        email, name = author.email, author.username
        problem = self.problem(author)
        self.call("POST", f"/auth/problems/{problem}/comments", author, json={"text": "Hint"})
        self.call("POST", f"/auth/follow/{author.id}", reader)
        self.call("POST", "/auth/delete-account-request", author)
        code = self.db.get(models.User, author.id).verification_code
        self.call("POST", "/auth/delete-account", author, json={"verification_code": code})
        self.call("GET", "/auth/me", author, expect=401)
        body = str(self.call("GET", f"/auth/problems/id/{problem}", reader))
        self.assertNotIn(name, body)
        self.assertNotIn(email, body)
        self.assertEqual(self.call("GET", f"/auth/following/{reader.id}", reader), [])


class ForumTests(ApiTest):
    def test_member_can_leave_and_return_but_not_after_a_ban(self):
        owner, guest = self.user(), self.user()
        forum = self.forum(owner)
        self.join(forum, guest)
        self.call("DELETE", f"/auth/forums/{forum}/leave", guest)
        self.join(forum, guest)
        self.assertEqual(self.call("GET", f"/auth/forums/{forum}", guest)["member_count"], 2)
        self.ban_from_forum(forum, owner, guest)
        self.call("POST", f"/auth/forums/{forum}/join", guest, expect=403)

    def test_messages_can_be_pinned_unpinned_and_deleted(self):
        owner, guest, other = self.user(), self.user(), self.user()
        forum = self.forum(owner)
        self.join(forum, guest, other)
        message = self.message(forum, guest)
        self.call("POST", f"/auth/forums/{forum}/messages/{message}/pin", owner, json={})
        self.call("DELETE", f"/auth/forums/{forum}/messages/unpin", owner)
        self.call("DELETE", f"/auth/forums/{forum}/messages/{message}", other, expect=403)
        self.call("DELETE", f"/auth/forums/{forum}/messages/{message}", guest)
        self.assertEqual(self.call("GET", f"/auth/forums/{forum}/messages", guest), [])

    def test_forum_title_can_be_edited(self):
        owner = self.user()
        forum = self.forum(owner)
        self.assertEqual(self.call("PUT", f"/auth/forums/{forum}", owner, json={"title": "New name"})["title"], "New name")
        self.call("PUT", f"/auth/forums/{forum}", self.user(), expect=403, json={"title": "Mine"})

    def test_new_forum_can_wait_for_approval(self):
        owner, reader, admin = self.user(), self.user(), self.user("admin")
        self.setting("forum_creation_requires_approval", "true")
        forum = self.forum(owner)
        self.call("GET", f"/auth/forums/{forum}", owner)
        self.assertNotIn(forum, [row["id"] for row in self.call("GET", "/auth/forums", reader)])
        self.assertIn(self.client.post(f"/auth/forums/{forum}/join", headers=reader.headers).status_code, (403, 404))
        pending = self.call("GET", "/admin/forums?privacy=pending", admin)["forums"]
        self.assertIn(forum, [row["id"] for row in pending])
        self.call("POST", f"/admin/forums/{forum}/approve", admin)
        self.join(forum, reader)
        self.assertIn("forum_approved", [row["type"] for row in self.call("GET", "/auth/notifications", owner)])

    def test_forum_and_problem_with_activity_can_be_deleted(self):
        owner, guest = self.user(), self.user()
        forum = self.forum(owner)
        self.join(forum, guest)
        problem = self.call("POST", f"/auth/forums/{forum}/problems", guest, json={
            "title": "In forum", "description": "D", "subject": "Mathematics", "forum_id": forum})["id"]
        comment = self.call("POST", f"/auth/problems/{problem}/comments", owner, json={"text": "One"})["id"]
        self.call("POST", f"/auth/problems/{problem}/comments", guest, json={"text": "Two", "parent_comment_id": comment})
        self.call("POST", f"/auth/problems/{problem}/vote", owner, json={"vote_type": "like"})
        self.call("POST", f"/auth/problems/{problem}/bookmark", owner)
        message = self.message(forum, guest)
        self.call("POST", f"/auth/forums/{forum}/messages/{message}/replies", owner,
                  json={"content": "Reply", "parent_message_id": message})
        second = self.problem(guest)
        self.call("POST", f"/auth/problems/{second}/comments", owner, json={"text": "One"})
        self.call("DELETE", f"/auth/problems/{second}", owner, expect=404)
        self.call("DELETE", f"/auth/problems/{second}", guest)
        self.call("DELETE", f"/auth/forums/{forum}", owner, expect=403)
        self.call("DELETE", f"/admin/forums/{forum}", self.user("admin"), expect=403)
        self.call("DELETE", f"/auth/forums/{forum}", self.designated_admin())
        self.call("GET", f"/auth/forums/{forum}", owner, expect=404)
        self.call("GET", f"/auth/problems/id/{problem}", guest, expect=404)
        self.assertIn("forum_deleted", [row["type"] for row in self.call("GET", "/auth/notifications", guest)])


class ModerationTests(ApiTest):
    def test_designated_promotions(self):
        actor, student = self.designated_admin(), self.user()
        self.assertTrue(self.call("GET", "/auth/me", actor)["can_delete_forums"])
        url = f"/admin/users/{student.id}"
        self.call("PUT", url, self.user("admin"), expect=403, json={"role":"teacher"})
        self.call("PUT", url, actor, expect=403, json={"role":"super_admin"})
        for role in ["teacher", "admin"]:
            self.call("PUT", url, actor, json={"role":role})
            self.assertEqual(student.role, role)

    def report(self, kind, field, target_id):
        self.call("POST", f"/auth/reports/{kind}", self.user(), json={field: target_id, "category": "Spam"})
        return self.db.query(models.SiteReport).filter_by(report_type=kind, target_id=target_id).one().id

    def test_report_leads_to_the_author_of_the_content(self):
        author, moderator = self.user(), self.user("moderator")
        problem = self.problem(author)
        comment = self.call("POST", f"/auth/problems/{problem}/comments", author, json={"text": "Rude words"})["id"]
        forum = self.forum(author)
        message = self.message(forum, author, "Rude message")
        for kind, field, target, text in (("comment", "comment_id", comment, "Rude words"),
                                          ("message", "message_id", message, "Rude message")):
            details = self.call("GET", f"/admin/reports/{self.report(kind, field, target)}", moderator)
            self.assertEqual(details["target_user"]["id"], author.id)
            self.assertEqual(details["content"]["text"], text)

    def test_staff_hear_about_a_new_report(self):
        author, reporter, moderator, admin = self.user(), self.user(), self.user("moderator"), self.user("admin")
        problem = self.problem(author)
        comments = [self.call("POST", f"/auth/problems/{problem}/comments", author, json={"text": text})["id"]
                    for text in ("Rude", "Ruder")]
        self.sent.clear()
        first, again = [self.call("POST", "/auth/reports/comment", reporter,
                                  json={"comment_id": comments[0], "category": "Spam"})["report_id"] for _ in range(2)]
        self.assertEqual(first, again)

        def notices(user):
            return [row for row in self.call("GET", "/auth/notifications", user) if row["type"] == "new_report"]
        for member in (moderator, admin):
            notice, = notices(member)
            self.assertEqual(notice["data"]["link"], f"/admin/reports?open={first}")
            self.assertIn(reporter.username, notice["message"])
            self.assertIn(author.username, notice["message"])
            self.assertEqual([to for to, *_ in self.sent].count(member.email), 1)
        self.assertEqual(notices(author) + notices(reporter), [])
        # Several reports from one member in a row: each is in the bell, only the first is emailed.
        self.call("POST", "/auth/reports/comment", reporter, json={"comment_id": comments[1], "category": "Spam"})
        self.assertEqual(len(notices(moderator)), 2)
        self.assertEqual([to for to, *_ in self.sent].count(moderator.email), 1)

    def test_a_reported_moderator_is_not_told(self):
        reported, admin = self.user("moderator"), self.user("admin")
        self.report("user", "user_id", reported.id)
        types = lambda user: [row["type"] for row in self.call("GET", "/auth/notifications", user)]
        self.assertNotIn("new_report", types(reported))
        self.assertIn("new_report", types(admin))

    def test_temporary_ban_ends_by_itself(self):
        member, moderator = self.user(), self.user("moderator")
        self.call("POST", f"/admin/users/{member.id}/ban", moderator, json={"reason": "Spam", "duration": 1})
        login = {"email": member.email, "password": PASSWORD}
        self.call("POST", "/auth/login", expect=403, json=login)
        entry = self.db.query(models.UserModerationHistory).filter_by(user_id=member.id).one()
        entry.created_at = self.db.get(models.User, member.id).banned_at = datetime.utcnow() - timedelta(days=2)
        self.db.commit()
        self.call("POST", "/auth/login", json=login)

    def test_staff_cannot_act_on_equal_or_higher_roles(self):
        moderator, admin = self.user("moderator"), self.user("admin")
        body = {"reason": "Mistake"}
        self.call("POST", f"/admin/users/{admin.id}/ban", moderator, expect=403, json=body)
        self.call("POST", f"/admin/users/{self.user('moderator').id}/warn", moderator, expect=403, json=body)
        self.call("POST", f"/admin/users/{moderator.id}/ban", self.user(), expect=403, json=body)
        self.call("PUT", f"/admin/users/{self.user().id}", moderator, expect=403, json={"role": "admin"})

    def test_warning_reaches_the_member(self):
        member = self.user()
        self.call("POST", f"/admin/users/{member.id}/warn", self.user("moderator"), json={"reason": "Be kind"})
        self.assertIn("Be kind", str(self.call("GET", "/auth/notifications", member)))

    def test_admin_can_delete_member_with_activity(self):
        member, admin = self.user(), self.user("admin")
        self.message(self.forum(member), member)
        self.call("DELETE", f"/admin/users/{member.id}", admin)
        self.call("GET", "/auth/me", member, expect=401)

    def test_settings_are_for_administrators_and_hold_no_password(self):
        admin, moderator = self.user("admin"), self.user("moderator")
        self.setting("smtp_password", "c2VjcmV0")
        self.setting("site_name", "Olimpiada")
        for path in ("/get-settings", "/test-settings", "/admin/settings", "/admin/settings/export"):
            self.call("GET", path, moderator, expect=403)
            body = str(self.call("GET", path, admin))
            self.assertNotIn("smtp_password", body)
            self.assertNotIn("c2VjcmV0", body)
        self.call("POST", "/save-settings", admin, expect=422, json={"settings": {"password_min_length": "2"}})
        self.call("POST", "/save-settings", admin, json={"settings": {"site_name": "Olimpiada", "unknown_key": "x"}})
        self.assertIsNone(self.db.query(models.SystemSettings).filter_by(key="unknown_key").first())
        self.assertIsNone(self.db.query(models.SystemSettings).filter_by(key="smtp_password").first())

    def test_campaign_reaches_only_chosen_members_and_can_be_retried(self):
        admin, member = self.user("admin"), self.user()
        campaign = self.call("POST", "/admin/email/campaigns", admin, json={
            "subject": "News", "content": "Hello <b>", "target_audience": "specific", "target_user_ids": [member.id]})
        campaign_id = campaign.get("id") or campaign.get("campaign_id")
        with patch.object(EmailService, "_send_html", lambda *args: False):
            self.client.post(f"/admin/email/campaigns/{campaign_id}/send", headers=admin.headers)
        self.assertEqual(self.call("GET", f"/admin/email/campaigns/{campaign_id}", admin)["status"], "failed")
        self.call("POST", f"/admin/email/campaigns/{campaign_id}/send", admin)
        self.assertEqual([to for to, *_ in self.sent], [member.email])
        self.assertIn("Hello &lt;b&gt;", self.sent[0][2])
        self.assertEqual(self.call("GET", f"/admin/email/campaigns/{campaign_id}", admin)["status"], "sent")


class LearningTests(ApiTest):
    def teacher(self, subject="Mathematics"):
        user = self.user("teacher")
        self.db.add(models.TeacherApplication(user_id=user.id, first_name="Ana", last_name="Hoxha",
                                              birth_date=date(1990, 1, 1), bio="Coach", subject=subject,
                                              status="approved", id_photo_key="", portrait_key=""))
        self.db.add(models.TeacherSubject(teacher_id=user.id, subject=subject))
        self.db.commit()
        return user

    def test_homework_for_everyone_is_graded_by_its_author(self):
        author, other, student, admin = self.teacher(), self.teacher(), self.user(), self.user("admin")
        publish = lambda kind: self.call("POST", "/core/courses/admin/items", author, json={
            "kind": kind, "title": "Open work", "subject": "Mathematics", "body": "Prove it",
            "published_at": (datetime.utcnow() - timedelta(minutes=1)).isoformat()})["id"]
        item, material = publish("homework"), publish("material")
        self.call("POST", f"/core/courses/items/{item}/submit", student, expect=422, json={"answers": "Proof"})
        # Existing text submissions remain available for grading.
        self.db.add(models.CourseAttempt(item_id=item, student_id=student.id, answers="Proof",
                        started_at=datetime.utcnow(), submitted_at=datetime.utcnow()))
        self.db.commit()
        listed = lambda user: [row["id"] for row in self.call("GET", "/experience/teacher/courses", user)]
        self.assertIn(item, listed(author))
        self.assertIn(item, listed(admin))
        self.assertNotIn(material, listed(author))
        self.assertNotIn(item, listed(other))
        path = f"/experience/teacher/courses/{item}/submissions"
        self.call("GET", path, other, expect=404)
        self.call("GET", path, student, expect=403)
        self.assertEqual(len(self.call("GET", path, admin)), 1)
        attempt, = self.call("GET", path, author)
        self.assertEqual(attempt["answers"], "Proof")
        grade = f"/experience/teacher/submissions/{attempt['attempt_id']}/grade"
        self.call("POST", grade, other, expect=404, json={"score": 1})
        self.call("POST", grade, author, json={"score": 90, "feedback": "Clear"})
        mine = next(row for row in self.call("GET", "/core/courses/items", student) if row["id"] == item)
        self.assertEqual((mine["my_attempt"]["score"], mine["my_attempt"]["feedback"]), (90, "Clear"))

    def test_tutors_are_found_by_the_albanian_subject_name(self):
        english, albanian, physics = self.teacher(), self.teacher("Matematikë"), self.teacher("Physics")
        for subject in ("Matematikë", "matematike", "Mathematics"):
            rows = self.call("GET", "/access/teachers", params={"subject": subject})
            found = {row["teacher_id"] for row in rows}
            self.assertLessEqual({english.id, albanian.id}, found)
            self.assertNotIn(physics.id, found)
            self.assertEqual({row["subject"] for row in rows}, {"Mathematics"})
        student = self.user()
        for teacher in (english, albanian):
            body = {"teacher_id": teacher.id, "subject": "Matematikë"}
            result = self.call("POST", "/access/tutoring/requests", student, json=body)
            self.assertEqual(result, self.call("POST", "/access/tutoring/requests", student, json=body))
        self.call("POST", "/access/tutoring/requests", student, expect=422,
                  json={"teacher_id": physics.id, "subject": "Matematikë"})

    def test_forum_problem_cannot_become_the_weekly_challenge(self):
        admin, owner = self.user("admin"), self.user()
        forum = self.forum(owner, is_private=True)
        problem = self.call("POST", f"/auth/forums/{forum}/problems", owner, json={
            "title": "Hidden", "description": "D", "subject": "Mathematics", "forum_id": forum})["id"]
        response = self.client.post("/core/weekly/admin/schedule", headers=admin.headers, json={
            "problem_id": problem, "week_date": "2030-01-07", "official_solution": "S"})
        self.assertEqual(response.status_code, 422, response.text)
        self.assertIn("forum problem", response.text)

    APPLICATION = {"first_name": "Ana", "last_name": "Hoxha", "birth_date": "1990-01-01", "phone": "+355 69 123 4567",
                   "city": "Tirana", "subject": "Mathematics", "levels": ["upper_secondary", "lower_secondary"],
                   "school": "", "years_teaching": 10, "qualifications": "MSc in Mathematics",
                   "olympiad_experience": "JBMO team leader", "profile_link": "https://example.org/ana",
                   "bio": "Ten years of olympiad coaching"}

    def test_rejected_teacher_can_correct_the_application(self):
        user, admin = self.user(), self.user("admin")
        apply = lambda expect=200, **changes: self.call("POST", "/experience/teacher/apply", user, expect,
                                                        json={**self.APPLICATION, **changes})
        sent = apply()
        self.assertEqual((sent["status"], sent["answers"]["city"]), ("pending", "Tirana"))
        apply(409)
        review = f"/experience/admin/teachers/{sent['id']}/review"
        self.call("POST", review, admin, json={"approve": False, "note": "Add your school"})
        mine = self.call("GET", "/experience/teacher/me", user)
        self.assertEqual((mine["status"], mine["review_note"], mine["answers"]["phone"]),
                         ("rejected", "Add your school", "+355 69 123 4567"))
        again = apply(school="Gjimnazi Sami Frashëri")
        self.assertEqual((again["status"], again["review_note"], again["answers"]["school"]),
                         ("pending", "", "Gjimnazi Sami Frashëri"))
        self.call("POST", review, admin, json={"approve": True})
        kinds = [row.type for row in self.db.query(models.Notification).filter_by(user_id=user.id).order_by(
            models.Notification.id)]
        self.assertEqual(kinds, ["teacher_rejected", "teacher_approved"])
        self.assertEqual(sum(to == user.email for to, *_ in self.sent), 2)

    def test_application_details_reach_only_administrators_and_the_applicant(self):
        user, admin = self.user(), self.user("admin")
        others = [self.user(role) for role in ("student", "teacher", "reviewer", "moderator")]
        application = self.call("POST", "/experience/teacher/apply", user, json=self.APPLICATION)
        for other in others:
            self.call("GET", "/experience/admin/teachers", other, expect=403)
            self.assertEqual(self.call("GET", "/experience/teacher/me", other)["status"], "not_applied")
            self.assertFalse(self.db.query(models.Notification).filter_by(user_id=other.id).count())
        row = next(row for row in self.call("GET", "/experience/admin/teachers", admin) if row["user_id"] == user.id)
        self.assertEqual((row["email"], row["phone"], row["years_teaching"]), (user.email, "+355 69 123 4567", 10))
        alert = self.db.query(models.Notification).filter_by(user_id=admin.id, type="new_teacher_application").one()
        self.assertEqual(alert.data, {"link": "/admin/teachers", "actor": user.username})
        self.call("POST", f"/experience/admin/teachers/{application['id']}/review", admin, json={"approve": True})
        for path in (f"/auth/user/{user.username}", "/access/teachers"):
            response = self.client.get(path, headers=others[0].headers)
            self.assertNotIn("+355 69 123 4567", response.text)
            self.assertNotIn("MSc in Mathematics", response.text)

    def test_application_needs_complete_and_safe_answers(self):
        user = self.user()
        for changes in ({"phone": "call me"}, {"city": " "}, {"levels": []}, {"levels": ["kindergarten"]},
                        {"years_teaching": -1}, {"qualifications": ""}, {"bio": "Short"},
                        {"birth_date": "2999-01-01"}, {"profile_link": "javascript:alert(1)"}):
            with self.subTest(changes=changes):
                self.call("POST", "/experience/teacher/apply", user, 422, json={**self.APPLICATION, **changes})


if __name__ == "__main__":
    unittest.main()
