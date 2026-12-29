"""What guests may see and private student registration information."""
import itertools
import unittest
from datetime import datetime, timedelta
from unittest.mock import patch

from fastapi.testclient import TestClient
from database import SessionLocal, engine
from main import app
from models import Base, User, Problem, WeeklyChallenge, Forum, ParentStudentLink
from auth.utils import create_jwt
from account_service import anonymize_account

ids = itertools.count(1)


class GuestOnboardingTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        Base.metadata.create_all(bind=engine)
        cls.client = TestClient(app)

    def setUp(self):
        self.db = SessionLocal()
        self.addCleanup(self.db.close)

    def member(self):
        n = next(ids)
        u = User(username=f"guesttest{n}", email=f"guesttest{n}@example.org",
                 password_hash="unused", is_verified=True, is_active=True)
        self.db.add(u); self.db.commit()
        return u

    def headers(self, user):
        return {"Authorization": "Bearer " + create_jwt(user.id, self.db)}

    def test_guest_sees_only_titles_of_public_problems(self):
        author = self.member()
        public = Problem(title="Public statement", description="Read $x^2$", subject="Mathematics", author_id=author.id)
        future = Problem(title="HIDDEN_FUTURE", description="HIDDEN_SECRET", subject="Mathematics", author_id=author.id)
        forum = Forum(title="Private forum", creator_id=author.id, is_private=True)
        self.db.add(forum); self.db.flush()
        forum_problem = Problem(title="FORUM_ONLY", description="HIDDEN_FORUM", subject="Mathematics",
                                author_id=author.id, forum_id=forum.id)
        self.db.add_all([public, future, forum_problem]); self.db.flush()
        self.db.add(WeeklyChallenge(week_date="2099-01-05", starts_at=datetime.utcnow()+timedelta(days=7),
            closes_at=datetime.utcnow()+timedelta(days=14), official_solution="NEVER_PUBLIC",
            status="scheduled", problem_id=future.id, created_by=author.id))
        self.db.commit()
        for path in ("/auth/problems/?limit=100", "/auth/problems/by-subject/mathematics?limit=50"):
            for headers in ({}, {"Authorization": "Bearer not-a-real-token"}):
                listed = self.client.get(path, headers=headers)
                self.assertEqual(listed.status_code, 200, listed.text)
                row = next(p for p in listed.json()["problems"] if p["id"] == public.id)
                self.assertEqual(row["title"], "Public statement")
                self.assertFalse({"description", "author", "author_id"} & set(row))
                for hidden in ("Read $x^2$", author.username, "HIDDEN", "FORUM_ONLY"):
                    self.assertNotIn(hidden, listed.text)
            member = self.client.get(path, headers=self.headers(author)).json()["problems"]
            self.assertEqual(next(p for p in member if p["id"] == public.id)["description"], "Read $x^2$")
        self.assertEqual(self.client.get(f"/auth/problems/public/{public.id}").status_code, 404)
        self.assertIn(self.client.get(f"/auth/problems/id/{public.id}").status_code, (401, 403))

    def test_private_school_data_registration_edits_and_erasure(self):
        n=next(ids)
        payload={"username":f"education{n}","email":f"education{n}@example.org","password":"Test-password-123!",
                 "parent_email":"testparent@example.org","student_school":"  Example school  ","student_grade":9,"student_city":"Durres","role":"teacher","is_superuser":True}
        with patch("auth.routes.email_service.send_verification_email", return_value=True):
            result=self.client.post("/auth/register",json=payload)
        self.assertEqual(result.status_code,200,result.text)
        user=self.db.query(User).filter_by(email=payload["email"]).one()
        self.assertEqual(user.student_school,"Example school")
        self.assertEqual(user.student_grade,9)
        self.assertEqual(user.role,"student")
        self.assertFalse(user.is_superuser)
        link=self.db.query(ParentStudentLink).filter_by(student_id=user.id).one()
        self.assertEqual(link.parent_email,"testparent@example.org")
        self.assertIsNone(link.parent_id)
        self.assertEqual(link.status,"pending")
        self.assertIsNone(link.email_sent_at)
        user.is_verified=True;self.db.commit()
        headers=self.headers(user)
        details=self.client.get("/auth/me",headers=headers).json()
        self.assertEqual(details["student_city"],"Durres")
        other=self.member()
        public=self.client.get(f"/auth/user/{user.username}",headers=self.headers(other))
        self.assertEqual(public.status_code,200,public.text)
        self.assertNotIn("student_school",public.text)
        self.assertNotIn("Durres",public.text)
        self.assertNotIn("testparent@example.org",public.text)
        self.assertIn(self.client.put("/auth/user/education",json={"student_city":"Other city"}).status_code,(401,403))
        edited=self.client.put("/auth/user/education",headers=headers,json={"student_city":"New city","role":"teacher","is_superuser":True})
        self.assertEqual(edited.status_code,200,edited.text)
        self.db.expire_all();self.assertIsNone(user.student_school)
        self.assertEqual(user.role,"student")
        self.assertFalse(user.is_superuser)
        self.assertEqual(user.student_city,"New city")
        anonymize_account(user,self.db);self.db.commit()
        self.assertIsNone(user.student_city);self.assertIsNone(user.student_grade)

    def test_parent_email_required_and_school_details_optional(self):
        n=next(ids)
        body={"username":f"ordinary{n}","email":f"ordinary{n}@example.org","password":"Test-password-123!"}
        self.assertEqual(self.client.post("/auth/register",json=body).status_code,422)
        for invalid in ("", None, "not-an-email", body["email"].upper()):
            self.assertEqual(self.client.post("/auth/register",json={**body,"parent_email":invalid}).status_code,422)
        self.assertIsNone(self.db.query(User).filter_by(email=body["email"]).first())
        body["parent_email"]="other-parent@example.org"
        with patch("auth.routes.email_service.send_verification_email",return_value=True):
            self.assertEqual(self.client.post("/auth/register",json=body).status_code,200)
        bad={**body,"username":"badstudent","email":"badstudent@example.org","student_grade":13}
        self.assertEqual(self.client.post("/auth/register",json=bad).status_code,422)

    def test_teachers_and_parents_need_no_parent_email_and_get_no_extra_rights(self):
        for kind in ("teacher", "parent"):
            n=next(ids)
            body={"username":f"adult{n}","email":f"adult{n}@example.org","password":"Test-password-123!","account_type":kind}
            with patch("auth.routes.email_service.send_verification_email",return_value=True):
                sent=self.client.post("/auth/register",json={**body,"parent_email":"ignored@example.org","student_grade":9})
            self.assertEqual(sent.status_code,200,sent.text)
            user=self.db.query(User).filter_by(email=body["email"]).one()
            self.assertEqual(user.role,"student")
            self.assertIsNone(user.student_grade)
            self.assertEqual(self.db.query(ParentStudentLink).filter_by(student_id=user.id).count(),0)
        for refused in ({"account_type":"admin"},{"account_type":"student"}):
            self.assertEqual(self.client.post("/auth/register",json={**body,"username":"refused","email":"refused@example.org",**refused}).status_code,422)
