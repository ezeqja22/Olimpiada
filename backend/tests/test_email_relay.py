import os
import unittest
from unittest.mock import Mock, patch

import requests

from email_service import EmailService

SECRET = "test-only-relay-secret-of-enough-length"


class EmailRelayTests(unittest.TestCase):
    def service(self, **extra):
        env = {"EMAIL_RELAY_SECRET": SECRET, "PUBLIC_SITE_URL": "https://site.example/", "RESEND_API_KEY": "unused",
               "STAGING_MODE": "", **extra}
        patcher = patch.dict(os.environ, env)
        patcher.start()
        self.addCleanup(patcher.stop)
        return EmailService()

    def test_brevo_first_and_resend_only_on_failure(self):
        service = self.service(BREVO_API_KEY="test", BREVO_FROM_EMAIL="sender@example.org")
        with patch("email_service.requests.post", side_effect=[
                Mock(status_code=201), Mock(status_code=503), Mock(status_code=200)]) as post:
            self.assertTrue(service.send_verification_email("member@example.org","student","123456"))
            self.assertEqual(post.call_count,1)
            self.assertTrue(service.send_notification_email("member@example.org","Homework","Solve"))
            self.assertEqual([call.args[0] for call in post.call_args_list],
                             ["https://api.brevo.com/v3/smtp/email"]*2+["https://api.resend.com/emails"])

    def test_sends_through_the_relay_only(self):
        service = self.service()
        answer = Mock(status_code=200, json=lambda: {"sent": True})
        with patch("email_service.requests.post", return_value=answer) as post:
            self.assertTrue(service.send_verification_email("member@example.com", "member", "123456"))
        post.assert_called_once()
        self.assertEqual(post.call_args.args[0], "https://site.example/api/send-email")
        self.assertEqual(post.call_args.kwargs["headers"], {"Authorization": f"Bearer {SECRET}"})
        self.assertEqual(post.call_args.kwargs["json"]["to"], "member@example.com")
        self.assertFalse(post.call_args.kwargs["allow_redirects"])

    def test_failure_is_reported_without_trying_blocked_routes(self):
        service = self.service()
        home_page = Mock(status_code=200)
        home_page.json.side_effect = ValueError
        refused = Mock(status_code=502, json=lambda: {"error": "delivery_failed"})
        for outcome in (home_page, refused, requests.Timeout()):
            with patch("email_service.requests.post", side_effect=[outcome]) as post, \
                    patch("email_service.smtplib.SMTP") as smtp, self.assertLogs("email_service", "ERROR") as logs:
                self.assertFalse(service.send_notification_email("member@example.com", "Hi", "Text"))
            self.assertEqual(post.call_count, 1)
            smtp.assert_not_called()
            self.assertNotIn("member@example.com", "".join(logs.output))

    def test_without_the_secret_resend_is_used(self):
        service = self.service(EMAIL_RELAY_SECRET="")
        with patch("email_service.requests.post", return_value=Mock(status_code=200)) as post:
            self.assertTrue(service.send_notification_email("member@example.com", "Hi", "Text"))
        self.assertEqual(post.call_args.args[0], "https://api.resend.com/emails")


if __name__ == "__main__":
    unittest.main()
