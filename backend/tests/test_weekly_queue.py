"""Weekly problems loaded from one file: scheduling, secrecy, removal and the top five."""
import itertools
import unittest
from datetime import date, datetime, timedelta

from fastapi.testclient import TestClient

import models
from auth.utils import create_jwt
from database import SessionLocal, engine
from main import app
from phase2_service import current_week_date, weekly_bounds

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

    def test_full_calendar_and_staff_only_detail(self):
        response = self.load(*[self.prepared(f"Problem {i:03}") for i in range(100)])
        self.assertEqual(response.status_code, 200, response.text)
        response = self.client.get("/core/weekly/admin/queue?compact=true", headers=self.admin.headers)
        self.assertEqual(response.status_code, 200, response.text)
        rows = response.json()
        self.assertEqual(len(rows), 100)
        self.assertEqual([r["problem_title"] for r in rows], [f"Problem {i:03}" for i in range(100)])
        self.assertNotIn("official_solution", rows[0])
        self.assertNotIn(STATEMENT, response.text)
        for a, b in zip(rows, rows[1:]):
            self.assertEqual((date.fromisoformat(b["week_date"]) - date.fromisoformat(a["week_date"])).days, 7)
        url = f'/core/weekly/admin/{rows[0]["id"]}/detail'
        private = self.client.get(url, headers=self.admin.headers)
        self.assertEqual(private.status_code, 200)
        self.assertEqual(private.json()["problem"]["description"], STATEMENT)
        self.assertEqual(private.json()["official_solution"], SOLUTION)
        self.assertEqual(self.client.get(url, headers=self.student.headers).status_code, 403)
        self.assertNotEqual(self.client.get(url).status_code, 200)
        self.assertNotIn(STATEMENT, self.client.get("/core/weekly", headers=self.student.headers).text)

    def test_insert_shifts_contiguous_chain_preserving_ids_and_contents(self):
        self.assertEqual(self.load(
            self.prepared("Before", week=self.monday(1)),
            self.prepared("First", week=self.monday(2)),
            self.prepared("Second", week=self.monday(3)),
            self.prepared("After gap", week=self.monday(5))).status_code, 200)
        original = {r.week_date: (r.id, r.problem_id, r.official_solution)
                    for r in self.db.query(models.WeeklyChallenge)}
        url = "/core/weekly/admin/insert"
        payload = self.prepared("Inserted", week=self.monday(2), expected_shift_count=2)
        self.assertEqual(self.client.post(url, headers=self.student.headers, json=payload).status_code, 403)
        # A stale preview must not change any dates or create a new problem.
        stale = self.client.post(url, headers=self.admin.headers,
                                 json={**payload, "expected_shift_count": 1})
        self.assertEqual(stale.status_code, 409)
        self.assertEqual(self.db.query(models.WeeklyChallenge).count(), 4)
        inserted = self.client.post(url, headers=self.admin.headers, json=payload)
        self.assertEqual(inserted.status_code, 200, inserted.text)
        self.assertEqual(len(inserted.json()["shifted"]), 2)
        self.db.expire_all()
        rows = {r.week_date: r for r in self.db.query(models.WeeklyChallenge)}
        self.assertEqual(rows[self.monday(1)].id, original[self.monday(1)][0])
        self.assertEqual(rows[self.monday(5)].id, original[self.monday(5)][0])
        for old, new in ((2, 3), (3, 4)):
            row = rows[self.monday(new)]
            self.assertEqual((row.id, row.problem_id, row.official_solution), original[self.monday(old)])
            self.assertEqual((row.starts_at, row.closes_at), weekly_bounds(date.fromisoformat(row.week_date)))
            self.assertEqual(self.db.get(models.Problem, row.problem_id).created_at, row.starts_at)
        self.assertEqual(rows[self.monday(2)].id, inserted.json()["id"])
        self.assertNotIn(STATEMENT, self.client.get("/auth/problems/", headers=self.student.headers).text)
        self.assertEqual(self.client.post(url, headers=self.admin.headers, json=payload).status_code, 409)
        self.assertEqual(self.db.query(models.WeeklyChallenge).count(), 5)

    def test_existing_problem_can_insert_without_changing_its_creation_date(self):
        self.assertEqual(self.load(self.prepared("Queued", week=self.monday(2))).status_code, 200)
        original = self.db.query(models.WeeklyChallenge).one()
        old_id = original.id
        problem = models.Problem(title="Existing", description="Existing statement", subject="Mathematics",
                                 author_id=self.admin.id, created_at=datetime(2020, 1, 1))
        self.db.add(problem)
        self.db.commit()
        result = self.client.post("/core/weekly/admin/schedule", headers=self.admin.headers, json={
            "week_date": self.monday(2), "problem_id": problem.id,
            "official_solution": SOLUTION, "insert": True, "expected_shift_count": 1})
        self.assertEqual(result.status_code, 200, result.text)
        self.db.expire_all()
        self.assertEqual(self.db.get(models.WeeklyChallenge, old_id).week_date, self.monday(3))
        self.assertEqual(problem.created_at, datetime(2020, 1, 1))

    def test_insert_refuses_non_monday_past_or_opened_and_free_week_stays_free(self):
        existing = self.open_week()
        url = "/core/weekly/admin/insert"
        for value in ("2020-01-06", self.monday(0),
                      (date.fromisoformat(self.monday(2)) + timedelta(days=1)).isoformat()):
            result = self.client.post(url, headers=self.admin.headers,
                                      json=self.prepared("Invalid", week=value))
            self.assertIn(result.status_code, (409, 422))
        self.assertEqual(self.db.query(models.WeeklyChallenge).count(), 1)
        result = self.client.post(url, headers=self.admin.headers,
                                  json=self.prepared("Free", week=self.monday(2), expected_shift_count=0))
        self.assertEqual(result.status_code, 200, result.text)
        self.assertEqual(result.json()["shifted"], [])
        self.db.expire_all()
        self.assertEqual(existing.week_date, self.monday(0))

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

        best = self.client.get(f"/core/weekly/rankings?week={week.week_date}", headers=self.student.headers).json()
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
