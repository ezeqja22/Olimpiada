import asyncio
import os
import re
import unittest
from types import SimpleNamespace
from unittest.mock import Mock, patch

import email_layout as layout
from email_service import EmailService
from notification_service import TEXTS, NotificationService, email_button

SITE = "https://site.example"


class EmailLayoutTests(unittest.TestCase):
    def setUp(self):
        env = patch.dict(os.environ, {"PUBLIC_SITE_URL": SITE})
        env.start()
        self.addCleanup(env.stop)
        self.service = EmailService()

    def notification(self, kind, language="sq", actor="besa", title="Shuma e këndeve", data=None):
        """Subject and HTML of the email a member gets for one notification."""
        user = SimpleNamespace(username="arta", email="arta@example.com", preferred_language=language,
                               is_verified=True, is_active=True, is_banned=False)
        english = language == "en"
        texts = TEXTS[kind]
        with patch.object(EmailService, "_send_html", return_value=True) as send:
            asyncio.run(NotificationService(Mock())._send_email(
                user, kind, texts[1 if english else 0],
                texts[3 if english else 2].format(actor=actor, title=title), data, actor, title))
        return send.call_args.args[1:]

    def test_account_emails_keep_the_languages_apart(self):
        for html in (self.service.create_verification_email("arta", "482913"),
                     self.service.create_account_deletion_email("arta", "482913"),
                     self.service.create_password_reset_email("arta", SITE + "/reset-password?token=abc")):
            albanian, english = html.split(">English</td>")
            self.assertIn(">Shqip</td>", albanian)
            self.assertNotIn('lang="en"', albanian)
            self.assertNotIn('lang="sq"', english)
            self.assertIn(SITE + "/email/mountain.png", html)

    def test_code_is_one_piece_of_text(self):
        html = self.service.create_verification_email("arta", "482913")
        self.assertEqual(html.count(">482913<"), 2)

    def test_sign_up_email_links_to_code_entry_without_credentials(self):
        html = self.service.create_verification_email("arta", "482913")
        self.assertEqual(html.count('href="' + SITE + '/verify-email"'), 2)
        self.assertNotIn("/verify-email?", html)

    def test_text_from_people_is_escaped(self):
        self.assertNotIn("<b>x", self.service.create_verification_email("<b>x", "482913"))
        _, html = self.notification("comment", actor="<i>eve</i>", title="<script>'.")
        self.assertNotIn("<i>eve", html)
        self.assertNotIn("<script>", html)

    def test_every_notification_is_in_one_language(self):
        for kind in TEXTS:
            for language, other in (("sq", "en"), ("en", "sq")):
                with self.subTest(kind=kind, language=language):
                    subject, html = self.notification(kind, language)
                    self.assertNotIn(f'lang="{other}"', html)
                    text = TEXTS[kind][2]
                    if "{title}" in text or "{actor}" in text:
                        self.assertIn("Shuma e këndeve" if "{title}" in text else "besa", html)
                    self.assertIn(TEXTS[kind][1 if language == "en" else 0], html)

    def test_settings_link_only_where_the_email_can_be_switched_off(self):
        self.assertIn(SITE + "/settings", self.notification("comment")[1])
        self.assertNotIn(SITE + "/settings", self.notification("moderation_warning")[1])

    def test_button_opens_the_page_the_bell_opens(self):
        for kind, data, path in (("comment", {"problem_id": 4}, "/problem/4"),
                                 ("forum_reply", {"forum_id": 2, "message_id": 9}, "/forum/2/thread/9"),
                                 ("forum_approved", {"forum_id": 2}, "/forum/2"),
                                 ("follow", {"username": "arta b"}, "/user/arta%20b"),
                                 ("forum_invitation", {"forum_id": 2}, ""),
                                 ("new_report", {"link": "/admin/reports?open=3"}, "/admin/reports?open=3"),
                                 ("new_teacher_application", {"link": "/admin/teachers"}, "/admin/teachers"),
                                 ("teacher_rejected", {"link": "/teacher/apply"}, "/teacher/apply"),
                                 ("like", None, "")):
            with self.subTest(kind=kind):
                self.assertEqual(email_button(kind, data, True)[1], SITE + path)

    def test_title_comes_from_the_subject(self):
        for subject, title in (("Olimpiada - Raporti", "Raporti"), ("Olimpiada kombëtare", "Olimpiada kombëtare")):
            with patch.object(EmailService, "_send_html", return_value=True) as send:
                self.service.send_notification_email("arta@example.com", subject, "Text")
            self.assertEqual(re.search(r"<h1[^>]*>(.*?)</h1>", send.call_args.args[2]).group(1), title)

    def test_event_card_handles_a_message_without_a_quoted_subject(self):
        self.assertIn("filloi", layout.event_card("besa filloi të të ndjekë.", "besa"))


if __name__ == "__main__":
    unittest.main()
