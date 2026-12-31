"""Exercise the authenticated view endpoint and aggregated rating through the real API."""
import unittest

import models
from difficulty_rating import calculate_difficulty
from test_member_safety import ApiTest


class ProblemDifficultyTests(ApiTest):
    def test_repeated_reader_dedup_and_no_change_to_legacy_views(self):
        author, reader, teacher = self.user(), self.user(), self.user(role="teacher")
        pid = self.problem(author, competition_level="national")
        for member in (reader, reader, author, teacher):
            self.call("POST", f"/auth/problems/{pid}/view", member)
        self.assertEqual(self.db.get(models.Problem, pid).view_count, 4)
        events = self.db.query(models.ProblemDifficultyView).filter_by(problem_id=pid).all()
        self.assertEqual([event.user_id for event in events], [reader.id])
        detail = self.call("GET", f"/auth/problems/id/{pid}", reader)
        self.assertEqual(detail["difficulty"], calculate_difficulty("national", 1, 0, 0))
        public = self.call("GET", "/auth/problems/?limit=100")
        card = next(item for item in public["problems"] if item["id"] == pid)
        self.assertEqual(card["difficulty"], detail["difficulty"])
        self.assertNotIn("description", card)
        self.assertNotIn("author_id", card)
        self.call("DELETE", f"/auth/problems/{pid}", author)
        self.assertEqual(self.db.query(models.ProblemDifficultyView).filter_by(problem_id=pid).count(), 0)

    def test_count_unique_solvers_exclude_staff_and_author_and_update_on_unmark(self):
        author, staff = self.user(), self.user(role="admin")
        pid = self.problem(author, competition_level="national")
        # 15 distinct learners participating in discussions are the attempt proxy.
        learners = [self.user() for _ in range(15)]
        for i, member in enumerate(learners):
            self.db.add(models.Comment(problem_id=pid, author_id=member.id, text="Attempt", is_solution=i < 6))
        # Duplicate marked solution plus an official answer must not raise the numerator.
        for member in (learners[0], staff, author):
            self.db.add(models.Comment(problem_id=pid, author_id=member.id, text="Extra", is_solution=True))
        self.db.commit()
        for _ in range(4):
            reader = self.user()
            self.call("POST", f"/auth/problems/{pid}/view", reader)
        # A view by an attempter does not create an extra person in the denominator.
        self.call("POST", f"/auth/problems/{pid}/view", learners[0])
        expected = calculate_difficulty("national", 19, 15, 6)
        self.assertEqual(self.call("GET", f"/auth/problems/id/{pid}", learners[0])["difficulty"], expected)
        row = self.db.query(models.Comment).filter_by(problem_id=pid, author_id=learners[1].id).one()
        self.call("PUT", f"/auth/problems/{pid}/comments/{row.id}/solution", author)
        self.assertEqual(self.call("GET", f"/auth/problems/id/{pid}", learners[0])["difficulty"],
                         calculate_difficulty("national", 19, 15, 5))


del ApiTest

if __name__ == "__main__":
    unittest.main()
