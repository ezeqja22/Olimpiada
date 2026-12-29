"""Pictures on weekly problems, and answers sent as photos or PDFs."""
from datetime import datetime, timedelta
from io import BytesIO
from tempfile import TemporaryDirectory
from unittest.mock import patch

import file_storage
import models
from account_service import anonymize_account
from test_weekly_queue import WeeklyCase

PNG, PDF = b"\x89PNG\r\n\x1a\nfigure", b"%PDF-1.4 answer"


class FakeStorage:
    def __init__(self):
        self.objects, self.broken_after = {}, None

    def put_object(self, Bucket, Key, Body, ContentType):
        if self.broken_after is not None and len(self.objects) >= self.broken_after:
            raise OSError("storage is down")
        self.objects[Key] = Body

    def get_object(self, Bucket, Key):
        return {"Body": BytesIO(self.objects[Key])}

    def delete_object(self, Bucket, Key):
        self.objects.pop(Key, None)


class WeeklyFileTests(WeeklyCase):
    def setUp(self):
        super().setUp()
        folder = TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.storage = FakeStorage()
        for change in (patch.dict("os.environ", {name: "test" for name in file_storage.SETTINGS}),
                       patch.object(file_storage, "_client", self.storage),
                       patch.object(file_storage, "disk_cache", file_storage.DiskCache(folder.name))):
            change.start()
            self.addCleanup(change.stop)

    def add_picture(self, week, purpose="problem", content=PNG, user=None):
        return self.client.post(f"/core/weekly/admin/{week.id}/pictures", headers=(user or self.admin).headers,
                                data={"purpose": purpose}, files={"file": ("drawing.png", content, "image/png")})

    def answer(self, week, files, user=None, text=""):
        return self.client.post(f"/core/weekly/{week.id}/submit-with-files", headers=(user or self.student).headers,
                                data={"answer": text}, files=[("files", (name, content, "x/y")) for name, content in files])

    def read(self, file_id, user=None):
        return self.client.get(f"/core/weekly/files/{file_id}", headers=user.headers if user else {}).status_code

    def test_pictures_appear_only_with_their_text(self):
        week = self.open_week()
        week.starts_at = datetime.utcnow() + timedelta(hours=1)
        self.db.commit()
        problem = self.add_picture(week).json()["id"]
        solution = self.add_picture(week, "solution").json()["id"]
        detail = f"/auth/problems/{week.problem_id}/images"
        for picture in (problem, solution):
            self.assertEqual([self.read(picture), self.read(picture, self.student), self.read(picture, self.admin)],
                             [404, 404, 200])

        week.starts_at = datetime.utcnow() - timedelta(hours=1)
        self.db.commit()
        self.assertEqual([self.read(problem), self.read(problem, self.student), self.read(solution, self.student)], [404, 200, 404])
        shown = self.client.get("/core/weekly", headers=self.student.headers).json()["challenge"]
        self.assertEqual([row["id"] for row in shown["problem"]["pictures"]], [problem])
        self.assertEqual(shown["solution_pictures"], [])
        self.assertEqual(self.client.get(detail, headers=self.student.headers).json()["weekly_pictures"], [problem])

        week.status, week.closes_at = "published", datetime.utcnow()
        self.db.commit()
        self.assertEqual([self.read(solution), self.read(solution, self.student)], [404, 200])
        past = self.client.get(f"/core/weekly/rankings?week={week.week_date}", headers=self.student.headers).json()
        self.assertEqual([row["id"] for row in past["solution_pictures"]], [solution])
        for path in ("/core/weekly", f"/core/weekly/rankings?week={week.week_date}", "/public/problem-of-week"):
            visitor = self.client.get(path).json()
            seen = visitor.get("challenge", visitor)
            self.assertTrue(seen["problem"]["title"])
            self.assertFalse({"description", "figures", "pictures"} & set(seen["problem"]), path)
            self.assertEqual((seen["official_solution"], seen["solution_pictures"]), (None, []), path)

    def test_only_staff_manage_pictures_and_only_real_pictures_are_kept(self):
        week = self.open_week()
        self.assertEqual(self.add_picture(week, user=self.student).status_code, 403)
        self.assertEqual(self.add_picture(week, content=PDF).status_code, 415)
        self.assertEqual(self.add_picture(week, content=b"<svg/>").status_code, 415)
        self.assertEqual(self.add_picture(week, "answer").status_code, 422)
        self.assertEqual([self.add_picture(week).status_code for _ in range(6)], [201] * 5 + [409])
        self.assertEqual(len(self.storage.objects), 5)
        first = self.db.query(models.WeeklyFile.id).first().id
        url = f"/core/weekly/admin/pictures/{first}"
        self.assertEqual(self.client.delete(url, headers=self.student.headers).status_code, 403)
        self.assertEqual(self.client.delete(url, headers=self.admin.headers).status_code, 200)
        self.assertEqual(len(self.storage.objects), 4)

    def test_answer_files_reach_staff_and_their_author_only(self):
        week = self.open_week()
        sent = self.answer(week, [("page 1.PNG", PNG), ("rest.pdf", PDF)])
        self.assertEqual(sent.status_code, 200, sent.text)
        rows = self.client.get(f"/core/weekly/admin/{week.id}/submissions", headers=self.admin.headers).json()
        self.assertEqual([file["name"] for file in rows[0]["files"]], ["page 1.png", "rest.pdf"])
        file_id = rows[0]["files"][0]["id"]
        other = self.member("student")
        self.assertEqual([self.read(file_id, user) for user in (None, other, self.student, self.admin)],
                         [404, 404, 200, 200])
        self.assertEqual(self.client.delete(f"/core/weekly/admin/pictures/{file_id}",
                                            headers=self.admin.headers).status_code, 404)
        self.assertEqual(self.answer(week, [("again.png", PNG)]).status_code, 409)
        self.assertEqual(len(self.storage.objects), 2)

    def test_a_refused_answer_leaves_nothing_behind(self):
        week = self.open_week()
        self.assertEqual(self.answer(week, [("a.png", PNG), ("b.png", b"not a picture")]).status_code, 415)
        self.assertEqual(self.answer(week, [("a.png", PNG)] * 6).status_code, 422)
        self.assertEqual(self.answer(week, [("a.pdf", PDF + b"0" * 10 * 1024 * 1024)]).status_code, 413)
        self.storage.broken_after = 1
        refused = self.answer(week, [("a.png", PNG), ("b.png", PNG)])
        self.assertEqual(refused.status_code, 503)
        self.assertIn("nuk është i disponueshëm", refused.json()["detail"])
        self.storage.broken_after = None
        week.closes_at = datetime.utcnow()
        self.db.commit()
        self.assertEqual(self.answer(week, [("a.png", PNG)]).status_code, 409)
        self.assertEqual(self.storage.objects, {})
        self.assertEqual(self.db.query(models.WeeklySubmission).count(), 0)

    def test_files_go_with_a_removed_week_and_a_deleted_account(self):
        self.load(self.prepared("Loaded", week=self.monday(2)))
        planned = self.db.query(models.WeeklyChallenge).one()
        self.add_picture(planned)
        self.assertEqual(self.client.delete(f"/core/weekly/admin/{planned.id}", headers=self.admin.headers).status_code, 200)
        self.assertEqual(self.storage.objects, {})

        week = self.open_week()
        self.answer(week, [("a.png", PNG)], text="Written part")
        anonymize_account(self.db.get(models.User, self.student.id), self.db)
        self.assertEqual(len(self.storage.objects), 1)
        self.db.commit()
        self.assertEqual(self.storage.objects, {})
        self.assertEqual(self.db.query(models.WeeklySubmission.answer_text).scalar(), "Written part")
