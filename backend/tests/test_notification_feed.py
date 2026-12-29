"""The bell and the notifications page: joined likes, open invitations and the weekly problem."""
import json
import uuid
from datetime import datetime, timedelta

import models
from learning_models import Classroom, Enrollment
from phase2_service import run_weekly_transitions
from phase3_service import enqueue_notice
from test_member_safety import ApiTest


class NotificationFeedTests(ApiTest):
    def notice(self, user, kind, message="", data=None, read=False, minutes=0):
        row = models.Notification(user_id=user.id, type=kind, title="T", message=message, data=data, is_read=read,
                                  created_at=datetime.utcnow() - timedelta(minutes=minutes))
        self.db.add(row)
        self.db.commit()
        return row

    def feed(self, user, query=""):
        return self.call("GET", "/auth/notifications" + query, user)

    def unread(self, user):
        return self.call("GET", "/auth/notifications/unread-count", user)["unread_count"]

    def test_old_and_new_likes_name_the_member_and_the_problem(self):
        member = self.user()
        self.notice(member, "like", "Ana Zoto liked your problem 'It's 60°'.")
        self.notice(member, "like", "beni pëlqeu problemin tënd 'It's 60°'.", minutes=1)
        self.notice(member, "like", "era liked your problem 'Cubes'", minutes=2)
        self.notice(member, "follow", "era started following you", minutes=3)
        self.assertEqual([(row["actor"], row["subject"]) for row in self.feed(member)],
                         [("Ana Zoto", "It's 60°"), ("beni", "It's 60°"), ("era", "Cubes"), ("era", None)])
        self.assertEqual(self.unread(member), 3)

    def test_a_real_like_carries_its_names(self):
        author, reader = self.user(), self.user()
        self.call("POST", f"/auth/problems/{self.problem(author)}/vote", reader, json={"vote_type": "like"})
        row = self.feed(author)[0]
        self.assertEqual((row["actor"], row["subject"]), (reader.username, "Sum of cubes"))

    def test_pages_and_reading_one_line(self):
        member, other = self.user(), self.user()
        rows = [self.notice(member, "follow", f"m{i} started following you.", minutes=i) for i in range(5)]
        foreign = self.notice(other, "follow", "x started following you.")
        self.assertEqual([row["id"] for row in self.feed(member, "?limit=2&offset=2")], [rows[2].id, rows[3].id])
        self.call("PUT", "/auth/notifications/read", member, json={"ids": [rows[0].id, rows[1].id, foreign.id]})
        self.assertEqual((self.unread(member), self.unread(other)), (3, 1))
        self.call("PUT", "/auth/notifications/read", member, expect=422, json={"ids": []})

    def test_invitations_say_whether_they_still_wait(self):
        owner, guest, asker = self.user(), self.user(), self.user()
        forum_id = self.forum(owner, is_private=True)
        invitation = self.call("POST", f"/auth/forums/{forum_id}/invite", owner,
                               json={"invitee_id": guest.id, "forum_id": forum_id})
        self.assertEqual(self.feed(guest)[0]["answer"], "pending")
        self.call("POST", f"/auth/forums/{forum_id}/invitations/{invitation['id']}/decline", guest)
        self.assertEqual(self.feed(guest)[0]["answer"], "declined")

    def test_only_the_latest_invitation_to_a_class_can_be_answered(self):
        teacher, student = self.user("teacher"), self.user()
        room = Classroom(teacher_id=teacher.id, title="Geometry", subject="Mathematics", level="10")
        self.db.add(room)
        self.db.flush()
        entry = Enrollment(classroom_id=room.id, student_id=student.id, status="pending")
        self.db.add(entry)
        self.db.commit()
        for minutes in (5, 0):
            self.notice(student, "classroom_invitation", "Geometry", {"link": "/learning", "invitation_id": entry.id}, minutes=minutes)
        self.assertEqual([row["answer"] for row in self.feed(student)], ["pending", None])

    def test_site_notices_have_no_greeting_or_raw_address(self):
        student = self.user(preferred_language="en")
        enqueue_notice(self.db, student, "new_homework", {"name": "x", "title": "Congruences", "link": "/learning?tab=materials",
                                                          "due_at": "2027-01-05T14:35:00"}, email=False)
        enqueue_notice(self.db, student, "new_result", {"name": "x", "title": "Test 1", "result": "85/100 — Well done", "link": "/progress",
                                                        "score": 85, "out_of": 100, "feedback": "Well done"}, email=False)
        self.db.commit()
        result, homework = self.feed(student)
        self.assertEqual((homework["title"], homework["message"], homework["subject"]), ("New homework: Congruences", "", "Congruences"))
        self.assertEqual(homework["data"]["due_at"], "2027-01-05T14:35:00")
        self.assertEqual((result["message"], result["data"]["score"]), ("Well done", 85))

    def week(self, starts, closes, status="scheduled"):
        staff = self.user("admin")
        problem = models.Problem(title="Week " + uuid.uuid4().hex[:6], description="Solve", author_id=staff.id, subject="Mathematics")
        self.db.add(problem)
        self.db.flush()
        week = models.WeeklyChallenge(week_date="test-" + uuid.uuid4().hex[:5], problem_id=problem.id, starts_at=starts,
                                      closes_at=closes, official_solution="SECRET", status=status, created_by=staff.id)
        self.db.add(week)
        self.db.commit()
        self.addCleanup(self.forget, week.id)
        return week, problem.title, staff

    def forget(self, week_id):
        self.db.query(models.WeeklySubmission).filter_by(challenge_id=week_id).delete()
        self.db.query(models.WeeklyChallenge).filter_by(id=week_id).delete()
        self.db.commit()

    def about(self, user, title):
        return [row for row in self.feed(user) if row["subject"] == title]

    def test_a_new_week_is_announced_once_to_students(self):
        student, parent = self.user(), self.user("parent")
        now = datetime.utcnow()
        _, title, _ = self.week(now - timedelta(minutes=1), now + timedelta(days=6))
        _, old, _ = self.week(now - timedelta(days=3), now + timedelta(days=3))
        run_weekly_transitions(self.db)
        run_weekly_transitions(self.db)
        self.assertEqual([row["type"] for row in self.about(student, title)], ["weekly_open"])
        self.assertEqual(self.about(student, old) + self.about(parent, title), [])
        self.assertNotIn("SECRET", json.dumps(self.feed(student)))
        self.assertEqual(self.sent, [])

    def test_switched_off_notifications_stay_off(self):
        self.setting("in_app_notifications_enabled", "false")
        student, now = self.user(), datetime.utcnow()
        self.week(now - timedelta(minutes=1), now + timedelta(days=6))
        run_weekly_transitions(self.db)
        self.assertEqual(self.feed(student), [])

    def test_results_reach_only_those_who_sent_a_solution(self):
        solver, refused, bystander = self.user(), self.user(), self.user()
        now = datetime.utcnow()
        week, title, staff = self.week(now - timedelta(days=6), now - timedelta(minutes=1), "closed")
        for user, status, score in ((solver, "approved", 8), (refused, "rejected", None)):
            self.db.add(models.WeeklySubmission(challenge_id=week.id, student_id=user.id, answer_text="A", status=status, score=score))
        self.db.commit()
        for _ in range(2):
            self.call("POST", f"/core/weekly/admin/{week.id}/publish", staff)
        first = self.about(solver, title)
        self.assertEqual([(row["type"], row["data"]["score"], row["data"]["out_of"]) for row in first], [("weekly_result", 8, 10)])
        self.assertNotIn("score", self.about(refused, title)[0]["data"])
        self.assertEqual(self.about(bystander, title), [])
