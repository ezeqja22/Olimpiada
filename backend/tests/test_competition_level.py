"""The competition level is a choice of its own, next to the free-text level."""
import unittest

import models
from test_member_safety import ApiTest


class CompetitionLevelTests(ApiTest):
    def body(self, **fields):
        return {"title": "Sum of cubes", "description": "Prove it", "subject": "Mathematics", "level": "Klasa 12", **fields}

    def test_level_is_saved_changed_and_cleared(self):
        author = self.user()
        problem = self.call("POST", "/auth/problems/", author, json=self.body(competition_level="regional"))
        self.assertEqual((problem["level"], problem["competition_level"]), ("Klasa 12", "regional"))
        path = f"/auth/problems/{problem['id']}"
        self.assertEqual(self.call("PUT", path, author, json=self.body(competition_level="national"))["competition_level"], "national")
        # A page loaded before this field existed does not send it.
        self.assertEqual(self.call("PUT", path, author, json=self.body())["competition_level"], "national")
        self.assertIsNone(self.call("PUT", path, author, json=self.body(competition_level=None))["competition_level"])

    def test_unknown_level_is_refused(self):
        self.call("POST", "/auth/problems/", self.user(), expect=422, json=self.body(competition_level="galactic"))

    def test_search_by_level(self):
        author = self.user()
        made = {level: self.call("POST", "/auth/problems/", author, json=self.body(competition_level=level))["id"]
                for level in ("school", "international", None)}
        found = self.call("GET", "/auth/search/advanced?category=problems&competition=international&limit=50", author)
        ids = {problem["id"] for problem in found["problems"]}
        self.assertIn(made["international"], ids)
        self.assertFalse({made["school"], made[None]} & ids)

    def test_draft_keeps_level_when_published(self):
        author = self.user()
        draft = self.call("POST", "/auth/drafts", author, json=self.body(competition_level="balkan_european"))
        self.assertEqual(draft["competition_level"], "balkan_european")
        self.call("PUT", f"/auth/drafts/{draft['id']}", author, json=self.body(competition_level="international"))
        self.call("POST", f"/auth/drafts/{draft['id']}/publish", author)
        problem = self.db.query(models.Problem).filter_by(author_id=author.id).one()
        self.assertEqual(problem.competition_level, "international")

    def test_problem_from_deleted_forum_keeps_level(self):
        owner = self.user()
        forum = self.call("POST", "/auth/forums", owner, json={"title": "Algebra", "description": "Notes"})["id"]
        self.call("POST", f"/auth/forums/{forum}/problems", owner, json=self.body(competition_level="school"))
        self.call("DELETE", f"/auth/forums/{forum}", self.designated_admin())
        draft = self.db.query(models.Draft).filter_by(author_id=owner.id).one()
        self.assertEqual(draft.competition_level, "school")


del ApiTest  # Its own tests run from the file that defines it.

if __name__ == "__main__":
    unittest.main()
