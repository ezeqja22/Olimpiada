"""Parents: invitations by email, consent on both sides and who may see a student's progress."""
from datetime import datetime, timedelta
import unittest
from unittest.mock import patch

from fastapi.testclient import TestClient

from auth.utils import create_jwt
from database import SessionLocal, engine
from email_service import email_service
from family_service import link_token
from learning_models import Classroom, Enrollment
from main import app
from models import (Base, CourseAttempt, CourseItem, Notification, ParentStudentLink, Problem, TeacherApplication,
                    TeacherSubject, User, WeeklyChallenge, WeeklySubmission)

INVITE = "/experience/student/parent-invitations"
PARENT = "mum@example.org"


class FamilyTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        Base.metadata.create_all(bind=engine)
        cls.client = TestClient(app)

    def setUp(self):
        self.db = SessionLocal()
        self.addCleanup(self.db.close)
        self.student = self.user("student")
        self.sent = []
        patcher = patch.object(email_service, "_send_html",
                               side_effect=lambda to, subject, html: self.sent.append((to, subject, html)) or True)
        patcher.start()
        self.addCleanup(patcher.stop)

    def user(self, name, role="student", email=None):
        user = User(username=f"fam_{name}", email=email or f"fam_{name}@example.org", password_hash="unneeded", role=role,
                    is_verified=True, is_active=True, is_banned=False)
        self.db.add(user)
        self.db.commit()
        return user

    def call(self, method, path, user=None, **arguments):
        headers = {"Authorization": f"Bearer {create_jwt(user.id, self.db)}"} if user else {}
        self.db.commit()
        answer = self.client.request(method, path, headers=headers, **arguments)
        self.db.expire_all()
        return answer

    def invite(self, email=PARENT, user=None):
        return self.call("POST", INVITE, user or self.student, json={"email": email})

    def link(self):
        return self.db.query(ParentStudentLink).one()

    def answer(self, accept, token=None):
        return self.call("POST", "/experience/parent-invitations/answer",
                         json={"token": token or link_token(self.link()), "accept": accept})

    def test_parent_without_an_account_confirms_before_any_report(self):
        admin = self.user("admin", "admin")
        self.assertEqual(self.invite("Mum@Example.org").status_code, 200)
        link = self.link()
        self.assertEqual((link.parent_email, link.parent_id, link.status), (PARENT, None, "pending"))
        to, _, html = self.sent.pop()
        self.assertEqual(to, PARENT)
        self.assertIn(f"/parent-invitation#{link_token(link)}", html)
        report = {"data": {"report": "Anna works well on geometry."}}
        path = f"/experience/admin/parent-reports/{link.id}"
        self.assertEqual(self.call("POST", path, admin, **report).status_code, 403)

        opened = self.call("POST", "/experience/parent-invitations/open", json={"token": link_token(link)}).json()
        self.assertEqual((opened["student"], opened["status"], opened["has_account"]), ("fam_student", "pending", False))
        self.assertEqual(self.link().status, "pending", "opening the page must not count as an answer")
        self.assertEqual(self.answer(True).json()["status"], "approved")
        self.assertEqual(self.db.query(Notification).one().type, "parent_confirmed")

        self.assertEqual(self.call("POST", path, admin, **report).json(), {"delivered": True, "in_app": False})
        to, _, html = self.sent.pop()
        self.assertEqual(to, PARENT)
        self.assertIn("Anna works well on geometry.", html)
        self.assertIn(link_token(self.link()), html, "a parent without an account must be able to stop the reports")
        # The parent stops the reports from that email.
        self.assertEqual(self.answer(False).json()["status"], "declined")
        self.assertEqual(self.call("POST", path, admin, **report).status_code, 403)

    def test_bad_and_expired_tokens(self):
        self.invite()
        token = link_token(self.link())
        for bad in (token[:-1] + ("0" if token[-1] != "0" else "1"), "999999." + token.split(".")[1], "x" * 40, "²." + "a" * 40):
            self.assertEqual(self.answer(True, bad).status_code, 404, bad)
        self.link().email_sent_at = datetime.utcnow() - timedelta(days=31)
        self.db.commit()
        self.assertEqual(self.answer(True, token).status_code, 410)
        self.assertEqual(self.link().status, "pending")

    def test_declined_parent_is_not_written_to_again_but_may_change_their_mind(self):
        self.invite()
        self.answer(False)
        self.assertEqual(self.invite().status_code, 409)
        self.assertEqual(self.call("DELETE", f"/experience/student/parent-links/{self.link().id}", self.student).status_code, 409)
        self.assertEqual(len(self.sent), 1)
        self.assertEqual(self.answer(True).json()["status"], "approved")

    def test_student_limits_and_removal(self):
        self.assertEqual(self.invite(self.student.email.upper()).status_code, 422)
        self.assertEqual(self.invite().status_code, 200)
        self.assertEqual(self.invite().status_code, 200, "a waiting invitation can be sent again")
        self.assertEqual(self.db.query(ParentStudentLink).count(), 1)
        token = link_token(self.link())
        self.assertEqual(self.call("DELETE", f"/experience/student/parent-links/{self.link().id}", self.user("other")).status_code, 404)
        self.assertEqual(self.call("DELETE", f"/experience/student/parent-links/{self.link().id}", self.student).status_code, 200)
        self.assertEqual(self.answer(True, token).status_code, 404)
        self.assertEqual([self.invite(f"p{i}@example.org").status_code for i in range(3)], [200, 200, 429])

    def test_failed_email_is_reported(self):
        with patch.object(email_service, "_send_html", return_value=False):
            self.assertEqual(self.invite().status_code, 503)
        mine = self.call("GET", "/experience/student/parent-links", self.student).json()
        self.assertEqual((mine[0]["status"], mine[0]["email_sent"]), ("pending", False))
        self.assertEqual(self.invite().status_code, 200)

    def test_parent_with_an_account_is_told_on_the_site_and_the_student_is_not_told_of_the_account(self):
        parent = self.user("parent", email="Mum@example.org")
        self.invite()
        self.assertEqual(self.link().parent_id, parent.id)
        notice = self.db.query(Notification).filter_by(user_id=parent.id).one()
        self.assertEqual((notice.type, notice.data["link"]), ("parent_invitation", "/family"))
        self.assertEqual(len(self.sent), 1)
        self.assertNotIn("fam_parent", self.call("GET", "/experience/student/parent-links", self.student).text)
        self.assertNotIn(str(parent.id), str(self.call("GET", "/experience/student/parent-links", self.student).json()[0]["parent_id"]))
        path = f"/experience/progress/{self.student.id}"
        self.assertEqual(self.call("GET", path, parent).status_code, 404)
        answer = self.call("POST", f"/experience/parent/links/{self.link().id}/accept", parent)
        self.assertEqual(answer.json(), {"status": "approved"})
        self.assertEqual(self.call("GET", path, parent).json()["viewer"], "parent")
        self.call("POST", f"/experience/parent/links/{self.link().id}/decline", parent)
        self.assertEqual(self.call("GET", path, parent).status_code, 404)

    def test_administrator_link_tells_both_and_can_be_sent_again_after_a_refusal(self):
        admin, parent = self.user("admin", "admin"), self.user("parent")
        create = lambda: self.call("POST", "/experience/admin/parent-links", admin,
                                   json={"parent_id": parent.id, "student_id": self.student.id})
        types = lambda user: [row.type for row in self.db.query(Notification).filter_by(user_id=user.id).order_by(Notification.id)]
        self.assertEqual(create().status_code, 200)
        self.assertEqual(create().status_code, 409)
        self.assertEqual(types(parent), ["parent_invitation"])
        self.call("POST", f"/experience/parent/links/{self.link().id}/accept", parent)
        self.assertEqual(types(self.student), ["parent_waiting"])
        self.call("POST", f"/experience/student/parent-links/{self.link().id}/approve?approve=false", self.student)
        self.assertEqual(create().status_code, 200)
        self.call("POST", f"/experience/parent/links/{self.link().id}/accept", parent)
        self.call("POST", f"/experience/student/parent-links/{self.link().id}/approve?approve=true", self.student)
        self.assertEqual(types(parent), ["parent_invitation", "parent_invitation", "parent_connected"])
        self.assertEqual({to for to, _, _ in self.sent}, {parent.email, self.student.email})
        self.assertEqual(self.call("DELETE", f"/experience/admin/parent-links/{self.link().id}", parent).status_code, 403)
        self.assertEqual(self.call("DELETE", f"/experience/admin/parent-links/{self.link().id}", admin).status_code, 200)

    def test_sign_up_invites_only_after_the_student_confirms_their_own_email(self):
        form = {"username": "fam_new", "email": "fam_new@example.org", "password": "Str0ng-password!", "parent_email": PARENT}
        self.assertEqual(self.call("POST", "/auth/register", json={**form, "parent_email": form["email"]}).status_code, 422)
        self.assertEqual(self.call("POST", "/auth/register", json={**form, "parent_email": "nonsense"}).status_code, 422)
        self.assertEqual(self.call("POST", "/auth/register", json=form).status_code, 200)
        self.assertEqual([to for to, _, _ in self.sent], [form["email"]])
        code = self.db.query(User).filter_by(email=form["email"]).one().verification_code
        self.call("POST", "/auth/verify-email", json={"email": form["email"], "verification_code": code})
        self.assertEqual([to for to, _, _ in self.sent], [form["email"], PARENT])
        self.answer(True)
        # The parent signs up with the same address and is connected without another step.
        parent = {"username": "fam_mum", "email": "Mum@example.org", "password": "Str0ng-password!", "parent_email": ""}
        self.assertEqual(self.call("POST", "/auth/register", json=parent).status_code, 200)
        self.assertIsNone(self.link().parent_id, "an unconfirmed address proves nothing")
        account = self.db.query(User).filter_by(username="fam_mum").one()
        self.call("POST", "/auth/verify-email", json={"email": account.email, "verification_code": account.verification_code})
        self.assertEqual(self.link().parent_id, account.id)
        self.assertEqual(self.call("GET", f"/experience/progress/{self.link().student_id}", account).status_code, 200)

    def test_unconfirmed_sign_up_with_a_parent_can_still_be_cleaned_up(self):
        from account_service import purge_unverified
        form = {"username": "fam_new", "email": "fam_new@example.org", "password": "Str0ng-password!", "parent_email": PARENT}
        self.call("POST", "/auth/register", json=form)
        self.assertTrue(purge_unverified(self.db.query(User).filter_by(username="fam_new").one(), self.db))
        self.assertEqual(self.db.query(ParentStudentLink).count(), 0)

    def teacher(self, name):
        teacher = self.user(name, "teacher")
        self.db.add_all([TeacherSubject(teacher_id=teacher.id, subject="Mathematics"),
                         TeacherApplication(user_id=teacher.id, first_name="A", last_name="B", birth_date=datetime(1990, 1, 1),
                                            bio="Bio", subject="Mathematics", id_photo_key="", portrait_key="", status="approved")])
        room = Classroom(teacher_id=teacher.id, title=name, subject="Mathematics", level="10")
        self.db.add(room)
        self.db.flush()
        self.db.add(Enrollment(classroom_id=room.id, student_id=self.student.id, status="accepted"))
        self.db.commit()
        return teacher, room

    def item(self, teacher, room, title, **extra):
        now = datetime.utcnow()
        item = CourseItem(**{"classroom_id": room.id, "kind": "homework", "title": title, "subject": "Mathematics",
                             "body": "x", "published_at": now - timedelta(days=9), "created_by": teacher.id, **extra})
        self.db.add(item)
        self.db.flush()
        return item

    def test_progress_shows_each_viewer_only_what_they_may_see(self):
        (first, room), (second, other_room) = self.teacher("first"), self.teacher("second")
        now = datetime.utcnow()
        graded, waiting = self.item(first, room, "Graded"), self.item(first, room, "Waiting")
        theirs = self.item(second, other_room, "Second teacher")
        self.item(first, room, "Late", due_at=now - timedelta(days=1))
        self.item(first, room, "Open", due_at=now + timedelta(days=1))
        self.item(first, room, "Future", published_at=now + timedelta(days=1))
        self.item(first, room, "Reading", kind="material")
        for item, score in ((graded, 90), (waiting, None), (theirs, 50)):
            self.db.add(CourseAttempt(item_id=item.id, student_id=self.student.id, submitted_at=now, answers="secret answer",
                                      score=score, feedback="Well done" if score else None, graded_at=now if score else None))
        problem = Problem(title="Weekly", description="x", subject="Physics", author_id=first.id)
        self.db.add(problem)
        self.db.flush()
        for day, status in (("2026-12-07", "published"), ("2026-12-14", "closed")):
            week = WeeklyChallenge(week_date=day, problem_id=problem.id, starts_at=datetime.fromisoformat(day),
                                   closes_at=now, status=status, created_by=first.id)
            self.db.add(week)
            self.db.flush()
            self.db.add(WeeklySubmission(challenge_id=week.id, student_id=self.student.id, status="approved", score=8))
        self.db.commit()

        mine = self.call("GET", "/experience/progress", self.student)
        self.assertNotIn("secret answer", mine.text)
        data = mine.json()
        states = lambda data: {row["title"]: row["state"] for row in data["coursework"]}
        self.assertEqual(states(data), {"Graded": "graded", "Waiting": "waiting", "Late": "missed", "Open": "open",
                                        "Second teacher": "graded"})
        self.assertEqual(data["average"], 70)
        self.assertEqual(data["subjects"], [{"subject": "Mathematics", "average": 70, "count": 2}])
        self.assertEqual([(week["state"], week["score"]) for week in data["weekly"]], [("waiting", None), ("approved", 8)],
                         "a score must not show before the week is published")
        path = f"/experience/progress/{self.student.id}"
        seen = self.call("GET", path, first).json()
        self.assertEqual(set(states(seen)), {"Graded", "Waiting", "Late", "Open"})
        self.assertEqual((seen["viewer"], seen["average"], seen["weekly"]), ("teacher", 90, []))
        self.assertEqual(self.call("GET", path, self.user("admin", "admin")).json()["average"], 70)
        for outsider in (self.user("stranger"), self.user("reviewer", "reviewer")):
            self.assertEqual(self.call("GET", path, outsider).status_code, 404)
        # A teacher who no longer has the student in a class keeps nothing but work they may still grade.
        self.db.query(CourseAttempt).delete()
        self.db.query(Enrollment).delete()
        self.db.commit()
        self.assertEqual(self.call("GET", path, first).status_code, 404)


if __name__ == "__main__":
    unittest.main()
