"""Outgoing email. Every message uses the layout in email_layout.py.

With EMAIL_RELAY_SECRET set, every message goes through the site's Gmail account, using the function in
frontend/olympiad-frontend/api/send-email.mjs. Without it: Resend first, SMTP as the fallback.
"""
from datetime import datetime, timedelta
from email.mime.multipart import MIMEMultipart
from email.mime.text import MIMEText
from html import escape
import logging
import os
import secrets
import smtplib

import requests

import email_layout as layout

logger = logging.getLogger(__name__)


def public_site_url() -> str:
    """Address used in links inside emails. Set PUBLIC_SITE_URL when the domain changes."""
    return os.getenv("PUBLIC_SITE_URL", "https://science-pioneers.vercel.app").strip().rstrip("/")


def site_link(path) -> str:
    """Full address of a page on the site, or "" when `path` is not one."""
    path = str(path or "")
    return public_site_url() + path if path.startswith("/") and not path.startswith("//") else ""


def plain_text_to_html(text) -> str:
    """Escape text written by people before it goes into an HTML email."""
    return escape(str(text or "").strip()).replace("\n", "<br>")


class EmailService:
    def __init__(self):
        # Email configuration loaded from environment variables
        self.smtp_server = os.getenv('SMTP_SERVER') or os.getenv('SMTP_HOST')
        self.smtp_port = int(os.getenv('SMTP_PORT', '587'))
        self.sender_email = os.getenv('SMTP_USERNAME')
        self.sender_password = os.getenv('SMTP_PASSWORD')
        self.smtp_use_tls = os.getenv('SMTP_USE_TLS', 'true').lower() == 'true'
        self.email_from_name = os.getenv('EMAIL_FROM_NAME', 'Olimpiada')
        # Providers such as SendGrid log in with "apikey", which is not a sender address.
        login_address = self.sender_email if '@' in (self.sender_email or '') else None
        self.email_from_address = os.getenv('EMAIL_FROM_ADDRESS') or login_address
        self.brevo_key = os.getenv("BREVO_API_KEY", "").strip()
        self.brevo_from = (os.getenv("BREVO_FROM_EMAIL") or self.email_from_address
                           or os.getenv("RESEND_FROM_EMAIL") or "").strip()
        self.resend_api_key = os.getenv('RESEND_API_KEY')
        self.resend_from_email = os.getenv('RESEND_FROM_EMAIL', 'onboarding@resend.dev')

        self.relay_secret = os.getenv('EMAIL_RELAY_SECRET', '').strip()
        self.relay_url = os.getenv('EMAIL_RELAY_URL', '').strip() or f"{public_site_url()}/api/send-email"

    def is_configured(self):
        """True if at least one delivery method can be used."""
        return bool((self.brevo_key and self.brevo_from) or self.relay_secret or self.resend_api_key or (self.smtp_server and self.sender_email and self.sender_password))

    def generate_verification_code(self) -> str:
        """Generate an unpredictable 6-digit verification code"""
        return f"{secrets.randbelow(10 ** 6):06d}"

    def get_verification_expiry(self) -> datetime:
        """Get verification code expiry time (15 minutes from now)"""
        return datetime.utcnow() + timedelta(minutes=15)

    def _bilingual(self, albanian: tuple, english: tuple) -> str:
        """All of the Albanian first, then all of the English. Each is (title, introduction, *more blocks)."""
        sections = [layout.section(language, title, layout.text(introduction), *blocks, labelled=True)
                    for language, (title, introduction, *blocks) in (("sq", albanian), ("en", english))]
        return layout.document(public_site_url(), albanian[1], *sections)

    def create_verification_email(self, username: str, verification_code: str) -> str:
        """Bilingual sign-up code email"""
        return self._bilingual(
            (f"Mirë se erdhe, {username}!",
             "Shkruaj këtë kod në faqen e verifikimit për të hapur llogarinë tënde.",
             layout.code_box("Kodi yt", verification_code, "Vlen 15 minuta"),
             layout.button("Verifiko emailin", site_link("/verify-email")),
             layout.small("Nëse nuk ke krijuar llogari, injoroje këtë email.")),
            (f"Welcome, {username}!",
             "Enter this code on the verification page to open your account.",
             layout.code_box("Your code", verification_code, "Valid for 15 minutes"),
             layout.button("Verify email", site_link("/verify-email")),
             layout.small("If you did not create an account, ignore this email.")))

    def create_account_deletion_email(self, username: str, verification_code: str) -> str:
        """Bilingual account-deletion code email"""
        return self._bilingual(
            ("Fshirja e llogarisë",
             f"Përshëndetje {username}, ke kërkuar të fshish llogarinë tënde në Olimpiada. Ky veprim nuk kthehet pas.",
             layout.code_box("Kodi për fshirjen", verification_code, "Vlen 15 minuta", danger=True),
             layout.text("Përmbajtja që ke publikuar mbetet pa emrin tënd."),
             layout.small("Nëse nuk e ke kërkuar ti, injoroje këtë email dhe ndrysho fjalëkalimin.")),
            ("Account deletion",
             f"Hello {username}, you asked to delete your Olimpiada account. This cannot be undone.",
             layout.code_box("Your deletion code", verification_code, "Valid for 15 minutes", danger=True),
             layout.text("Content you published stays on the site without your name."),
             layout.small("If this was not you, ignore this email and change your password.")))

    def create_password_reset_email(self, username: str, reset_link: str) -> str:
        """Bilingual password-reset email"""
        return self._bilingual(
            ("Rivendos fjalëkalimin",
             f"Përshëndetje {username}, përdor këtë lidhje për të vendosur një fjalëkalim të ri.",
             layout.button("Vendos fjalëkalim të ri", reset_link),
             layout.small("Lidhja vlen 30 minuta. Nëse nuk e ke kërkuar ti, injoroje këtë email.")),
            ("Reset your password",
             f"Hello {username}, use this link to choose a new password.",
             layout.button("Choose a new password", reset_link),
             layout.small("The link is valid for 30 minutes. If you did not ask for this, ignore this email.")))

    def send_verification_email(self, to_email: str, username: str, verification_code: str) -> bool:
        return self._send_html(to_email, "Olimpiada - Kodi i verifikimit / Verification code",
                               self.create_verification_email(username, verification_code))

    def send_account_deletion_email(self, to_email: str, username: str, verification_code: str) -> bool:
        return self._send_html(to_email, "Olimpiada - Fshirja e llogarisë / Account deletion",
                               self.create_account_deletion_email(username, verification_code))

    def send_password_reset_email(self, to_email: str, username: str, reset_link: str) -> bool:
        return self._send_html(to_email, "Olimpiada - Rivendos fjalëkalimin / Reset your password",
                               self.create_password_reset_email(username, reset_link))

    def create_parent_invitation_email(self, student: str, link: str) -> str:
        """Bilingual invitation for a parent, who may never have heard of the site"""
        return self._bilingual(
            ("Ndiq progresin e fëmijës tënd",
             f"{student} të ka shtuar si prind në Olimpiada, platformën shqiptare për olimpiadat shkencore.",
             layout.text("Nëse pranon, do të marrësh me email çdo rezultat të publikuar të detyrave dhe testeve."),
             layout.button("Shiko ftesën", link),
             layout.small("Nuk të dërgojmë asnjë raport pa e pranuar. Nëse nuk e njeh këtë nxënës, refuzoje ftesën ose "
                          "injoroje këtë email. Lidhja vlen 30 ditë.")),
            ("Follow your child's progress",
             f"{student} added you as a parent on Olimpiada, the Albanian platform for science olympiads.",
             layout.text("If you accept, you will receive an email for each published homework and test result."),
             layout.button("See the invitation", link),
             layout.small("We send no reports unless you accept. If you do not know this student, decline the invitation "
                          "or ignore this email. The link is valid for 30 days.")))

    def send_parent_invitation_email(self, to_email: str, student: str, link: str) -> bool:
        return self._send_html(to_email, "Olimpiada - Ftesë për prindin / Parent invitation",
                               self.create_parent_invitation_email(student, link))

    def send_parent_report_email(self, to_email: str, subject: str, body: str, link: str) -> bool:
        """A report for a parent without an account. `link` lets them stop the reports or see all results."""
        return self.send_notification_email(to_email, subject, plain_text_to_html(body), preview=body, blocks=(
            layout.button("Shiko rezultatet", link),
            layout.small("Nuk dëshiron më raporte?", ("Ndaloji këtu", link))))

    def send_notification_email(self, to_email: str, subject: str, body: str, *, title: str = "",
                                language: str = "sq", blocks: tuple = (), preview: str = "") -> bool:
        """Send an email in one language. `body` is HTML: escape anything written by people first.

        `blocks` are parts from email_layout that follow the body. The title is the subject unless given.
        """
        title = title or subject.removeprefix("Olimpiada - ")
        return self._send_html(to_email, subject, layout.document(
            public_site_url(), preview, layout.section(language, title, layout.body_html(body), *blocks),
            language=language))

    def _send_html(self, to_email: str, subject: str, html_content: str) -> bool:
        """Send one message. Never raises: callers only need to know if it was sent."""
        if os.getenv("STAGING_MODE") == "1":
            return self._staging_email(to_email, subject, html_content)
        # A header value must stay on one line.
        subject = " ".join(subject.split())
        if self.brevo_key:
            if self.brevo_from:
                try:
                    result = requests.post(
                        "https://api.brevo.com/v3/smtp/email",
                        headers={"api-key": self.brevo_key},
                        json={"sender": {"email": self.brevo_from, "name": self.email_from_name},
                              "to": [{"email": to_email}], "subject": subject,
                              "htmlContent": html_content},
                        timeout=8, allow_redirects=False)
                    if 200 <= result.status_code < 300:
                        return True
                    logger.warning("Brevo refused a message (%s)", result.status_code)
                except (requests.RequestException, ValueError) as exc:
                    logger.warning("Brevo request failed: %s", type(exc).__name__)
            return self._send_via_resend(to_email, subject, html_content)
        # Preserve existing delivery until the Brevo credential is installed.
        if self.relay_secret:
            # No fallback: the other routes are the ones that do not work, and SMTP makes sign-up wait.
            return self._send_via_relay(to_email, subject, html_content)
        return (self._send_via_resend(to_email, subject, html_content)
                or self._send_via_smtp(to_email, subject, html_content))

    def _send_via_relay(self, to_email: str, subject: str, html_content: str) -> bool:
        try:
            response = requests.post(
                self.relay_url,
                headers={"Authorization": f"Bearer {self.relay_secret}"},
                json={"to": to_email, "subject": subject, "html": html_content},
                timeout=30, allow_redirects=False)
        except (requests.RequestException, ValueError) as error:
            logger.error("Email relay request failed: %s", type(error).__name__)
            return False
        # The site answers unknown addresses with its home page and status 200, so check the body too.
        try:
            sent = response.status_code == 200 and response.json().get("sent") is True
        except (ValueError, AttributeError):
            sent = False
        if not sent:
            logger.error("Email relay refused an email with status %s", response.status_code)
        return sent

    def _send_via_resend(self, to_email: str, subject: str, html_content: str) -> bool:
        if not self.resend_api_key:
            return False
        try:
            response = requests.post(
                "https://api.resend.com/emails",
                headers={"Authorization": f"Bearer {self.resend_api_key}"},
                json={"from": f"{self.email_from_name} <{self.resend_from_email}>",
                      "to": [to_email], "subject": subject, "html": html_content},
                timeout=30)
        except requests.RequestException as error:
            logger.error("Resend request failed: %s", type(error).__name__)
            return False
        if response.status_code in (200, 201, 202):
            return True
        # The response text can repeat the recipient's address, so log only the status.
        logger.error("Resend refused an email with status %s", response.status_code)
        return False

    def _message(self, to_email: str, subject: str, html_content: str, sender: str) -> MIMEMultipart:
        message = MIMEMultipart('alternative')
        message['Subject'] = subject
        message['From'] = sender
        message['To'] = to_email
        message.attach(MIMEText(html_content, 'html', 'utf-8'))
        return message

    def _send_via_smtp(self, to_email: str, subject: str, html_content: str) -> bool:
        if not (self.smtp_server and self.sender_email and self.sender_password):
            logger.warning("Email not sent: no working delivery method is configured")
            return False
        try:
            sender = f"{self.email_from_name} <{self.email_from_address or self.sender_email}>"
            message = self._message(to_email, subject, html_content, sender)
            with smtplib.SMTP(self.smtp_server, self.smtp_port, timeout=30) as server:
                if self.smtp_use_tls:
                    server.starttls()
                server.login(self.sender_email, self.sender_password)
                server.send_message(message)
            return True
        except (smtplib.SMTPException, OSError, ValueError) as error:
            logger.error("SMTP delivery failed: %s", type(error).__name__)
            return False

    def _staging_email(self, to_email, subject, body):
        """Send test messages to the local Mailpit inbox only."""
        if self.smtp_server != "mailpit" or self.smtp_port != 1025:
            return False
        try:
            message = self._message(to_email, subject, body, "Olimpiada Staging <staging@olimpiada.test>")
            with smtplib.SMTP("mailpit", 1025, timeout=6) as server:
                server.send_message(message)
            return True
        except Exception:
            return False


# Create global email service instance
email_service = EmailService()
