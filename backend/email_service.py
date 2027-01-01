"""Transactional email via Brevo with Resend as the only production fallback."""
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


def setting(name):
    """Accept raw values and common quoted or NAME=value pastes."""
    value = os.getenv(name, "").strip().strip("\ufeff").strip()
    if value.startswith(name + "="):
        value = value[len(name)+1:].strip()
    if len(value) >= 2 and value[0] == value[-1] and value[0] in ("'", '"'):
        value = value[1:-1].strip()
    return value


def refusal(response):
    """Classify without logging response bodies, addresses or credentials."""
    try:
        data = response.json()
        text = " ".join(str(data.get(k, "")) for k in ("code","name","message")).lower()
    except (ValueError, AttributeError):
        return "unknown"
    for code in ("restricted_api_key", "suspended_api_key", "invalid_permission", "missing_api_key"):
        if code in text:
            return code
    if "ip address" in text or "unrecognised ip" in text or "unauthorized ip" in text:
        return "ip_restricted"
    if "sandbox" in text or "testing emails" in text:
        return "test_mode"
    if "domain" in text:
        return "domain"
    if "sender" in text:
        return "sender"
    if "permission" in text or "scope" in text:
        return "permission"
    if "key not found" in text or "invalid_api_key" in text or "invalid api key" in text:
        return "invalid_key"
    if "not activated" in text or "suspended" in text:
        return "account_inactive"
    return "unclassified"


class EmailService:
    def __init__(self):
        # Email configuration loaded from environment variables
        self.smtp_server = os.getenv('SMTP_SERVER') or os.getenv('SMTP_HOST')
        self.smtp_port = int(os.getenv('SMTP_PORT', '587'))
        self.email_from_name = os.getenv('EMAIL_FROM_NAME', 'Olimpiada')
        self.resend_api_key = setting("RESEND_API_KEY").removeprefix("Bearer ").strip()
        self.resend_from_email = setting("RESEND_FROM_EMAIL") or "onboarding@resend.dev"
        self.brevo_key = setting("BREVO_API_KEY").removeprefix("Bearer ").removeprefix("api-key:").strip()
        self.brevo_from = setting("BREVO_FROM_EMAIL") or setting("EMAIL_FROM_ADDRESS") or setting("RESEND_FROM_EMAIL")

    def is_configured(self):
        return bool((self.brevo_key and self.brevo_from) or self.resend_api_key)

    def check_backup(self):
        """Read only sender-domain status, without delivering mail or listing domains in logs."""
        if not self.resend_api_key or os.getenv("STAGING_MODE") == "1":
            return
        domain = self.resend_from_email.rpartition("@")[2].strip().lower()
        if domain == "resend.dev":
            logger.warning("Resend check: test sender restricted to account owner")
            return
        try:
            result = requests.get("https://api.resend.com/domains?limit=100",
                                  headers={"Authorization": f"Bearer {self.resend_api_key}"},
                                  timeout=6, allow_redirects=False)
            if result.status_code != 200:
                logger.warning("Resend check: lookup status=%s reason=%s",
                               result.status_code, refusal(result))
                return
            data = result.json()
            match = next((row for row in data["data"] if row["name"].lower() == domain), None)
            if match:
                logger.warning("Resend check: sender domain verified=%s", match["status"] == "verified")
            elif not data.get("has_more"):
                logger.warning("Resend check: sender domain missing")
        except Exception as exc:
            logger.warning("Resend check failed: %s", type(exc).__name__)

    def check_brevo(self):
        """Non-delivering probe. Never use the production fallback for a probe."""
        if os.getenv("STAGING_MODE") == "1" or not self.brevo_key:
            return
        if not self.brevo_from:
            logger.warning("Brevo check: missing sender")
            return
        if self.brevo_key.startswith("xsmtpsib-"):
            logger.warning("Brevo check: SMTP credential supplied instead of API key")
            self.check_backup()
            return
        try:
            response = self._brevo_request("check@example.invalid", "Configuration check",
                                           "<p>Configuration check</p>", sandbox=True)
            if not 200 <= response.status_code < 300:
                logger.warning("Brevo check: sandbox refused status=%s reason=%s", response.status_code, refusal(response))
                self.check_backup()
                return
            logger.warning("Brevo check: sandbox accepted")
            result = requests.get("https://api.brevo.com/v3/senders", headers={"api-key":self.brevo_key},
                                  timeout=6, allow_redirects=False)
            if result.status_code == 200:
                verified = any(s.get("active") and s.get("email","").casefold()==self.brevo_from.casefold()
                               for s in result.json().get("senders", []))
                logger.warning("Brevo check: active sender listed=%s", verified)
            else:
                logger.warning("Brevo check: sender lookup unavailable status=%s", result.status_code)
        except Exception as exc:
            logger.warning("Brevo check failed: %s", type(exc).__name__)

    def _brevo_request(self, to_email, subject, html_content, *, sandbox=False):
        payload = {"sender":{"email":self.brevo_from, "name":self.email_from_name},
                   "to":[{"email":to_email}], "subject":subject, "htmlContent":html_content}
        if sandbox:
            payload["headers"] = {"X-Sib-Sandbox":"drop"}
        return requests.post("https://api.brevo.com/v3/smtp/email", headers={"api-key":self.brevo_key},
                             json=payload, timeout=8, allow_redirects=False)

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
        if self.brevo_key and self.brevo_from and not self.brevo_key.startswith("xsmtpsib-"):
            try:
                result = self._brevo_request(to_email, subject, html_content)
                if 200 <= result.status_code < 300:
                    return True
                logger.warning("Brevo refused status=%s reason=%s", result.status_code, refusal(result))
            except (requests.RequestException, ValueError) as exc:
                logger.warning("Brevo request failed: %s", type(exc).__name__)
        return self._send_via_resend(to_email, subject, html_content)

    def _send_via_resend(self, to_email: str, subject: str, html_content: str) -> bool:
        if not self.resend_api_key:
            return False
        try:
            response = requests.post(
                "https://api.resend.com/emails",
                headers={"Authorization": f"Bearer {self.resend_api_key}"},
                json={"from": f"{self.email_from_name} <{self.resend_from_email}>",
                      "to": [to_email], "subject": subject, "html": html_content},
                timeout=8, allow_redirects=False)
        except (requests.RequestException, ValueError) as error:
            logger.error("Resend request failed: %s", type(error).__name__)
            return False
        if response.status_code in (200, 201, 202):
            return True
        # The response text can repeat the recipient's address, so log only the status.
        logger.error("Resend refused status=%s reason=%s", response.status_code, refusal(response))
        return False

    def _message(self, to_email: str, subject: str, html_content: str, sender: str) -> MIMEMultipart:
        message = MIMEMultipart('alternative')
        message['Subject'] = subject
        message['From'] = sender
        message['To'] = to_email
        message.attach(MIMEText(html_content, 'html', 'utf-8'))
        return message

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
