"""Outgoing email, with one layout for every message.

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

logger = logging.getLogger(__name__)

LOGO_URL = "https://res.cloudinary.com/dqmmgk88b/image/upload/v1760809158/Olimpiada_Logo_hosmuj.png"
BRAND_GREEN = "#2d7a5f"
DANGER_RED = "#b42318"


def public_site_url() -> str:
    """Address used in links inside emails. Set PUBLIC_SITE_URL when the domain changes."""
    return os.getenv("PUBLIC_SITE_URL", "https://science-pioneers.vercel.app").strip().rstrip("/")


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
        self.resend_api_key = os.getenv('RESEND_API_KEY')
        self.resend_from_email = os.getenv('RESEND_FROM_EMAIL', 'onboarding@resend.dev')

        self.relay_secret = os.getenv('EMAIL_RELAY_SECRET', '').strip()
        self.relay_url = os.getenv('EMAIL_RELAY_URL', '').strip() or f"{public_site_url()}/api/send-email"

    def is_configured(self):
        """True if at least one delivery method can be used."""
        return bool(self.relay_secret or self.resend_api_key or (self.smtp_server and self.sender_email and self.sender_password))

    def generate_verification_code(self) -> str:
        """Generate an unpredictable 6-digit verification code"""
        return f"{secrets.randbelow(10 ** 6):06d}"

    def get_verification_expiry(self) -> datetime:
        """Get verification code expiry time (15 minutes from now)"""
        return datetime.utcnow() + timedelta(minutes=15)

    def _layout(self, title: str, content: str, color: str = BRAND_GREEN) -> str:
        """Wrap trusted HTML content. Escape anything written by people before calling this."""
        return f"""<!DOCTYPE html>
<html>
<body style="font-family: Arial, sans-serif; line-height: 1.6; color: #333;">
  <div style="max-width: 600px; margin: 0 auto; padding: 20px;">
    <div style="background: {color}; color: white; padding: 20px; text-align: center;">
      <img src="{LOGO_URL}" alt="Olimpiada" height="48">
      <h1 style="margin: 8px 0 0; font-size: 22px;">{title}</h1>
    </div>
    <div style="background: #f9f9f9; padding: 24px;">{content}</div>
  </div>
</body>
</html>"""

    def _code_block(self, code: str, color: str) -> str:
        return (f'<p style="font-size: 28px; font-weight: bold; letter-spacing: 6px; text-align: center; '
                f'color: {color};">{escape(code)}</p>')

    def create_verification_email(self, username: str, verification_code: str) -> str:
        """Bilingual sign-up code email"""
        name = escape(username)
        return self._layout("Verifikimi i email-it / Email verification", f"""
<p>Përshëndetje {name},</p>
<p>Mirë se erdhe në Olimpiada. Shkruaj këtë kod në faqen e verifikimit. Kodi vlen 15 minuta.</p>
{self._code_block(verification_code, BRAND_GREEN)}
<p>Hello {name},</p>
<p>Welcome to Olimpiada. Enter this code on the verification page. It is valid for 15 minutes.</p>
<p style="color: #666; font-size: 13px;">Nëse nuk ke krijuar llogari, injoroje këtë email. /
If you did not create an account, ignore this email.</p>""")

    def create_account_deletion_email(self, username: str, verification_code: str) -> str:
        """Bilingual account-deletion code email"""
        name = escape(username)
        return self._layout("Fshirja e llogarisë / Account deletion", f"""
<p>Përshëndetje {name},</p>
<p>Ke kërkuar të fshish llogarinë tënde në Olimpiada. Ky veprim nuk kthehet pas. Kodi vlen 15 minuta.
Përmbajtja që ke publikuar mbetet pa emrin tënd.</p>
{self._code_block(verification_code, DANGER_RED)}
<p>Hello {name},</p>
<p>You asked to delete your Olimpiada account. This cannot be undone. The code is valid for 15 minutes.
Content you published stays on the site without your name.</p>
<p style="color: #666; font-size: 13px;">Nëse nuk e ke kërkuar ti, injoroje këtë email dhe ndrysho fjalëkalimin. /
If this was not you, ignore this email and change your password.</p>""", DANGER_RED)

    def send_verification_email(self, to_email: str, username: str, verification_code: str) -> bool:
        return self._send_html(to_email, "Olimpiada - Kodi i verifikimit / Verification code",
                               self.create_verification_email(username, verification_code))

    def send_account_deletion_email(self, to_email: str, username: str, verification_code: str) -> bool:
        return self._send_html(to_email, "Olimpiada - Fshirja e llogarisë / Account deletion",
                               self.create_account_deletion_email(username, verification_code))

    def send_password_reset_email(self, to_email: str, username: str, reset_link: str) -> bool:
        name, link = escape(username), escape(reset_link, quote=True)

        def button(text):
            return (f'<p style="text-align: center;"><a href="{link}" style="background: {BRAND_GREEN}; '
                    f'color: white; padding: 12px 20px; text-decoration: none;">{text}</a></p>')
        return self._send_html(to_email, "Olimpiada - Rivendos fjalëkalimin / Reset your password", self._layout(
            "Rivendos fjalëkalimin / Reset your password", f"""
<p>Përshëndetje {name},</p>
<p>Përdor këtë lidhje për të vendosur një fjalëkalim të ri. Lidhja vlen 30 minuta.</p>
{button("Vendos fjalëkalim të ri")}
<p>Hello {name},</p>
<p>Use this link to choose a new password. It is valid for 30 minutes.</p>
{button("Choose a new password")}
<p style="color: #666; font-size: 13px;">Nëse nuk e ke kërkuar ti, injoroje këtë email. /
If you did not ask for this, ignore this email.</p>"""))

    def send_notification_email(self, to_email: str, subject: str, body: str) -> bool:
        """Send a general email. `body` is HTML: escape anything written by people first."""
        return self._send_html(to_email, subject, self._layout("Olimpiada", f"<p>{body}</p>"))

    def _send_html(self, to_email: str, subject: str, html_content: str) -> bool:
        """Send one message. Never raises: callers only need to know if it was sent."""
        if os.getenv("STAGING_MODE") == "1":
            return self._staging_email(to_email, subject, html_content)
        # A header value must stay on one line.
        subject = " ".join(subject.split())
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
