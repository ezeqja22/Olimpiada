"""Weekly problems loaded from one file: scheduling, secrecy, removal and the top five."""
import itertools
import unittest
from datetime import datetime, timedelta

from fastapi.testclient import TestClient

import models
from auth.utils import create_jwt
from database import SessionLocal, engine
from main import app
from phase2_service import current_week_date

numbers = itertools.count(1)
STATEMENT, SOLUTION = "HIDDEN_STATEMENT", "HIDDEN_SOLUTION"


class WeeklyCase(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        models.Base.metadata.create_all(bind=engine)
        cls.client = TestClient(app)

    def setUp(self):
        self.db = SessionLocal()
        self.addCleanup(self.db.close)
        self.admin, self.student = self.member("admin"), self.member("student")

    def member(self, role):
        name = f"weekly{role}{next(numbers)}"
        user = models.User(username=name, email=f"{name}@example.org", password_hash="unused", role=role,
                           is_verified=True, is_active=True, is_banned=False)
        self.db.add(user)
        self.db.commit()
        user.headers = {"Authorization": "Bearer " + create_jwt(user.id, self.db)}
        return user

    def prepared(self, title, **extra):
        return {"title": title, "subject": "Mathematics", "statement": STATEMENT, "solution": SOLUTION, **extra}

    def load(self, *problems, preview=False, user=None):
        return self.client.post("/core/weekly/admin/import", headers=(user or self.admin).headers,
                                json={"problems": list(problems), "preview": preview})

    def monday(self, weeks):
        return (current_week_date() + timedelta(days=7 * weeks)).isoformat()

    def open_week(self, closes=timedelta(days=1)):
        now = datetime.utcnow()
        problem = models.Problem(title="Open", description="Text", subject="Mathematics", author_id=self.admin.id)
        self.db.add(problem)
        self.db.flush()
        week = models.WeeklyChallenge(week_date=self.monday(0), problem_id=problem.id, official_solution=SOLUTION,
                                      starts_at=now - timedelta(days=2), closes_at=now + closes,
                                      status="open", created_by=self.admin.id)
        self.db.add(week)
        self.db.commit()
        return week


class WeeklyQueueTests(WeeklyCase):
    def test_only_staff_load_and_preview_saves_nothing(self):
        self.assertEqual(self.load(self.prepared("A"), user=self.student).status_code, 403)
        preview = self.load(self.prepared("A"), preview=True)
        self.assertEqual(preview.status_code, 200, preview.text)
        self.assertEqual(len(preview.json()["weeks"]), 1)
        self.assertEqual(self.db.query(models.WeeklyChallenge).count(), 0)
        self.assertEqual(self.db.query(models.Problem).count(), 0)

    def test_problems_fill_free_mondays_and_reloading_adds_only_new_ones(self):
        first = self.load(self.prepared("A"), self.prepared("Fixed", week=self.monday(3)), self.prepared("B"),
                          self.prepared("C"))
        self.assertEqual(first.status_code, 200, first.text)
        weeks = [(row["title"], row["week_date"]) for row in first.json()["weeks"]]
        start = 0 if weeks[0][1] == self.monday(0) else 1
        free = [self.monday(n) for n in range(start, 6) if n != 3]
        self.assertEqual(sorted(weeks), sorted([("A", free[0]), ("B", free[1]), ("C", free[2]),
                                                ("Fixed", self.monday(3))]))
        again = self.load(self.prepared("a "), self.prepared("D")).json()
        self.assertEqual(again["skipped"], ["a"])
        self.assertEqual([(row["title"], row["week_date"]) for row in again["weeks"]], [("D", free[3])])

    def test_one_bad_problem_schedules_nothing(self):
        without_solution = self.prepared("Bad")
        del without_solution["solution"]
        for bad, status in ((without_solution, 422), (self.prepared("Bad", solutoin="typo"), 422),
                            (self.prepared("Bad", week="2020-01-06"), 422),
                            (self.prepared("Bad", week=(current_week_date() + timedelta(days=15)).isoformat()), 422)):
            self.assertEqual(self.load(self.prepared("Good"), bad).status_code, status)
        self.assertEqual(self.db.query(models.Problem).count(), 0)

    def test_loaded_problem_and_solution_stay_hidden(self):
        self.load(self.prepared("Secret", week=self.monday(2)))
        problem = self.db.query(models.Problem).one()
        for url in ("/auth/problems/", "/core/weekly", "/core/weekly/rankings", f"/auth/problems/{problem.id}",
                    f"/auth/users/{self.admin.id}/problems", "/auth/problems/search?q=Secret"):
            self.assertNotIn("HIDDEN", self.client.get(url, headers=self.student.headers).text, url)
        self.assertEqual(self.client.get("/core/weekly/admin/queue", headers=self.student.headers).status_code, 403)

    def test_removing_a_week_deletes_a_loaded_problem_but_keeps_an_older_one(self):
        self.load(self.prepared("Loaded", week=self.monday(2)))
        older = models.Problem(title="Older", description="Text", subject="Mathematics", author_id=self.admin.id)
        self.db.add(older)
        self.db.commit()
        scheduled = self.client.post("/core/weekly/admin/schedule", headers=self.admin.headers, json={
            "week_date": self.monday(3), "problem_id": older.id, "official_solution": SOLUTION})
        self.assertEqual(scheduled.status_code, 200, scheduled.text)
        ids = [row.id for row in self.db.query(models.WeeklyChallenge.id)]
        self.assertEqual(self.client.delete(f"/core/weekly/admin/{ids[0]}", headers=self.student.headers).status_code, 403)
        for week_id in ids:
            self.assertEqual(self.client.delete(f"/core/weekly/admin/{week_id}", headers=self.admin.headers).status_code, 200)
        self.assertEqual([row.title for row in self.db.query(models.Problem.title)], ["Older"])

    def test_an_open_week_cannot_be_removed_and_takes_no_comments(self):
        week = self.open_week()
        self.assertEqual(self.client.delete(f"/core/weekly/admin/{week.id}", headers=self.admin.headers).status_code, 409)
        url = f"/auth/problems/{week.problem_id}/comments"
        self.assertEqual(self.client.post(url, json={"text": "x = 1"}, headers=self.student.headers).status_code, 409)
        week.closes_at = datetime.utcnow() - timedelta(seconds=1)
        self.db.commit()
        self.assertEqual(self.client.post(url, json={"text": "x = 1"}, headers=self.student.headers).status_code, 200)

    def test_zero_counts_as_graded_and_the_week_lists_its_five_best(self):
        week = self.open_week(closes=-timedelta(seconds=1))
        names = []
        for index, score in enumerate((0, 7, 10, 7, 3, 9, 3)):
            student = self.member("student")
            names.append(student.username)
            answer = models.WeeklySubmission(challenge_id=week.id, student_id=student.id, answer_text="Answer",
                                             status="pending", submitted_at=datetime.utcnow() - timedelta(minutes=60 - index))
            self.db.add(answer)
            self.db.commit()
            review = self.client.post(f"/core/weekly/admin/submissions/{answer.id}/review",
                                      json={"approve": True, "score": score}, headers=self.admin.headers)
            self.assertEqual(review.status_code, 200, review.text)
        published = self.client.post(f"/core/weekly/admin/{week.id}/publish", headers=self.admin.headers)
        self.assertEqual(published.status_code, 200, published.text)

        best = self.client.get(f"/core/weekly/rankings?week={week.week_date}").json()
        self.assertEqual([(row["username"], row["points"], row["rank"]) for row in best["rankings"]],
                         [(names[2], 10, 1), (names[5], 9, 2), (names[1], 7, 3), (names[3], 7, 3), (names[4], 3, 5)])
        self.assertEqual(best["official_solution"], SOLUTION)
        overall = self.client.get("/core/weekly/rankings").json()
        self.assertEqual(len(overall["rankings"]), 7)
        self.assertEqual(overall["rankings"][-1]["points"], 0)
        self.assertNotIn("official_solution", overall)
        self.assertNotIn(names[0], [row["username"] for row in self.client.get("/core/weekly").json()["challenge"]["winners"]])


if __name__ == "__main__":
    unittest.main()
