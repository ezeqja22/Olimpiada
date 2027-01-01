import os
import unittest
from unittest.mock import Mock, patch

import requests

from email_service import EmailService

SECRET = "test-only-relay-secret-of-enough-length"


class EmailRelayTests(unittest.TestCase):
    def service(self, **extra):
        env = {"EMAIL_RELAY_SECRET": SECRET, "PUBLIC_SITE_URL": "https://site.example/", "RESEND_API_KEY": "unused",
               "STAGING_MODE": "", "BREVO_API_KEY":"", **extra}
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

    def test_sandbox_probe_cannot_send_or_trigger_fallback(self):
        service = self.service(BREVO_API_KEY='BREVO_API_KEY="test"', BREVO_FROM_EMAIL="sender@example.org")
        refused = Mock(status_code=401, json=lambda: {"message":"Unknown IP address private-detail"})
        with patch("email_service.requests.get", return_value=refused), patch("email_service.requests.post", return_value=refused) as post, self.assertLogs("email_service") as logs:
            service.check_brevo()
            post.assert_called_once()
            self.assertEqual(post.call_args.kwargs["headers"]["api-key"], "test")
            self.assertEqual(post.call_args.kwargs["json"]["headers"], {"X-Sib-Sandbox":"drop"})
            self.assertIn("ip_restricted", str(logs.output))
            self.assertNotIn("private-detail", str(logs.output))

    def test_refusals_do_not_use_other_services(self):
        service = self.service(BREVO_API_KEY="test", BREVO_FROM_EMAIL="sender@example.org")
        with patch("email_service.requests.post", side_effect=[requests.Timeout(),Mock(status_code=403)]) as post, \
                patch("email_service.smtplib.SMTP") as smtp:
            self.assertFalse(service.send_notification_email("member@example.org","Subject","Body"))
            self.assertEqual(post.call_count, 2)
            smtp.assert_not_called()

    def test_smtp_credential_never_sent_to_api(self):
        service = self.service(BREVO_API_KEY="xsmtpsib-test", BREVO_FROM_EMAIL="sender@example.org",
                               RESEND_FROM_EMAIL="fallback@example.org")
        answer = Mock(status_code=200, json=lambda: {"data":[{"name":"example.org","status":"verified"}]})
        with patch("email_service.requests.post") as post, patch("email_service.requests.get", return_value=answer) as get, self.assertLogs("email_service") as logs:
            service.check_brevo()
            post.assert_not_called()
            get.assert_called_once()
            self.assertIn("sender domain verified=True", str(logs.output))
            self.assertNotIn("xsmtpsib", str(logs.output))

    def test_without_the_secret_resend_is_used(self):
        service = self.service(EMAIL_RELAY_SECRET="")
        with patch("email_service.requests.post", return_value=Mock(status_code=200)) as post:
            self.assertTrue(service.send_notification_email("member@example.com", "Hi", "Text"))
        self.assertEqual(post.call_args.args[0], "https://api.resend.com/emails")


if __name__ == "__main__":
    unittest.main()
