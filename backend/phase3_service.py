"""Safe email-template rendering and notification outbox."""
import re
from datetime import datetime
from fastapi import HTTPException
from models import EmailTemplate, EmailDeliveryLog, Notification, User
import email_layout as layout
from email_service import email_service, plain_text_to_html, site_link

TEMPLATE_DEFAULTS = {
 "new_homework": ("Detyrë e re: {{title}}","New homework: {{title}}",
                  "Përshëndetje {{name}}, është publikuar detyra {{title}}. Hyr në {{link}}.",
                  "Hello {{name}}, new homework {{title}} is available at {{link}}."),
 "new_test": ("Test i ri: {{title}}","New test: {{title}}",
              "Përshëndetje {{name}}, testi {{title}} është publikuar. Hyr në {{link}}.",
              "Hello {{name}}, the test {{title}} is now available at {{link}}."),
 "new_result": ("Rezultati yt: {{title}}","Your result: {{title}}",
                "Përshëndetje {{name}}, rezultati i {{title}} është publikuar: {{result}}.",
                "Hello {{name}}, your result for {{title}}: {{result}}."),
 "parent_progress": ("Raporti i progresit: {{child_name}}","Progress report: {{child_name}}",
                     "Përshëndetje {{name}}, raporti për {{child_name}}: {{result}}.",
                     "Hello {{name}}, progress report for {{child_name}}: {{result}}."),
 "parent_invitation": ("{{child_name}} të fton të ndjekësh progresin","{{child_name}} invites you to follow their progress",
                       "Përshëndetje {{name}}, mund të shohësh rezultatet e {{child_name}} dhe të marrësh raporte. Prano ose refuzo ftesën te {{link}}.",
                       "Hello {{name}}, you can see the results of {{child_name}} and receive reports. Accept or decline at {{link}}."),
 "parent_connected": ("Tani ndjek progresin e {{child_name}}","You now follow the progress of {{child_name}}",
                      "Përshëndetje {{name}}, {{child_name}} e miratoi lidhjen. Shiko rezultatet te {{link}}.",
                      "Hello {{name}}, {{child_name}} approved the connection. See the results at {{link}}."),
 "parent_waiting": ("{{title}} kërkon të ndjekë progresin tënd","{{title}} asks to follow your progress",
                    "Përshëndetje {{name}}, {{title}} e pranoi lidhjen si prind. Lejoje ose refuzoje te {{link}}.",
                    "Hello {{name}}, {{title}} accepted the connection as your parent. Approve or decline it at {{link}}."),
 "parent_confirmed": ("Prindi e pranoi ftesën","Your parent accepted the invitation",
                      "{{title}} tani mund të shohë progresin tënd.","{{title}} can now see your progress."),
 "parent_declined": ("Prindi nuk e ndjek progresin tënd","Your parent does not follow your progress",
                     "{{title}} e refuzoi ftesën ose i ndaloi raportet.","{{title}} declined the invitation or stopped the reports."),
 "forum_meeting": ("Takimi i forumit {{forum_name}}","Meeting in forum {{forum_name}}",
                  "Përshëndetje {{name}}, takimi i forumit {{forum_name}}: {{title}}. {{link}}",
                  "Hello {{name}}, upcoming meeting in {{forum_name}}: {{title}}. {{link}}"),
}
# On the site the title already says what happened. These add a line below it; the greeting and the link are only for the email.
SITE_DETAILS = {"new_result": ("feedback", "result"), "parent_progress": ("result",), "forum_meeting": ("title",)}
SITE_FIELDS = ("due_at", "score", "out_of")

ALLOWED_TOKENS = {"name","title","child_name","forum_name","result","link"}
TOKEN_RE = re.compile(r"\{\{([a-z_]+)\}\}")

def validate_template(value):
    if len(value) > 12000:
        raise HTTPException(422,"Template exceeds 12,000 characters")
    tokens=set(TOKEN_RE.findall(value))
    if not tokens.issubset(ALLOWED_TOKENS):
        raise HTTPException(422,"Unsupported placeholder")
    # Email bodies rendered as plain text and escaped by delivery layer.
    return value

def render(value, data):
    return TOKEN_RE.sub(lambda m: str(data.get(m.group(1),"")),value)

def enqueue_notice(db, user, template_key, data, email=True):
    """Create an in-app notice, deliver matching user-facing email and log outcome.
    Called only after an authorized event. No email is sent to unverified accounts.
    With email=False only the notice on the site is created.
    """
    template=db.query(EmailTemplate).filter_by(key=template_key).first()
    defaults=TEMPLATE_DEFAULTS.get(template_key)
    if (template and not template.active) or (not template and not defaults):
        return False
    english=user.preferred_language=="en"
    subject=(template.subject_en if english else template.subject_sq) if template else defaults[1 if english else 0]
    template_body=(template.body_en if english else template.body_sq) if template else defaults[3 if english else 2]
    subject=render(subject,data)
    body=render(template_body,data)
    detail=body
    if defaults and template_body==defaults[3 if english else 2]:
        detail=str(next((data[field] for field in SITE_DETAILS.get(template_key,()) if field in data),""))
    db.add(Notification(user_id=user.id,type=template_key,title=subject[:250],message=detail[:5000],
                        data={"link":str(data.get("link",""))[:300],"subject":str(data.get("title",""))[:250],
                              **{field:data[field] for field in SITE_FIELDS if data.get(field) is not None}}))
    db.flush()
    if not email:
        return False
    sent=False
    if user.is_active and user.is_verified:
        try:
            # In an email, a page of the site needs its full address.
            link=site_link(data.get("link"))
            email_text=render(template_body,{**data,"link":link} if link else data)
            sent=email_service.send_notification_email(
                user.email,subject,plain_text_to_html(email_text),language="en" if english else "sq",
                blocks=(layout.button("Open on Olimpiada" if english else "Hape në Olimpiada",link),) if link else (),
                preview=email_text)
        except Exception:
            sent=False
    db.add(EmailDeliveryLog(template_key=template_key,recipient_user_id=user.id,
                            status="sent" if sent else "failed",
                            error_code=None if sent else "DELIVERY_UNAVAILABLE",
                            sent_at=datetime.utcnow() if sent else None))
    return sent
