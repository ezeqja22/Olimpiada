"""The HTML of every email: a mountain header, then one section per language.

Mail programs drop web fonts, SVG and most CSS, so this uses tables, inline styles and PNG pictures from
frontend/olympiad-frontend/public/email. Text arguments are escaped here, except `body_html`.
"""
from html import escape

DARK_GREEN = "#123d2e"
GREEN = "#1f5844"
RED = "#b8401f"
PALE_GREEN = "#eaf2ed"
ENGLISH_BACKGROUND = "#dfeae3"
FONT = "font-family: Arial, Helvetica, sans-serif;"
TABLE = 'role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"'

STYLES = """
  body { margin: 0; padding: 0; }
  @media (max-width: 620px) {
    .outer { padding: 0 !important; }
    .pad { padding-left: 22px !important; padding-right: 22px !important; }
    .title { font-size: 28px !important; }
    .code { font-size: 42px !important; letter-spacing: 7px !important; padding-left: 7px !important; }
  }"""


def _row(content: str, space: int = 20) -> str:
    return f'<tr><td style="padding: 0 0 {space}px;">{content}</td></tr>'


def text(content: str) -> str:
    return body_html(escape(content))


def body_html(content: str) -> str:
    """A paragraph of trusted HTML. Escape anything written by people first."""
    return _row(f'<div style="{FONT} font-size: 17px; line-height: 1.6; color: #26332d; '
                f'overflow-wrap: anywhere;">{content}</div>')


def small(content: str, link=None) -> str:
    """Small print, with an optional (label, url) link after it."""
    end = (f' <a href="{escape(link[1])}" style="color: {GREEN};">{escape(link[0])}</a>') if link else ""
    return _row(f'<div style="{FONT} font-size: 14px; line-height: 1.6; color: #56635c;">{escape(content)}{end}</div>',
                12)


def code_box(label: str, code: str, note: str, danger: bool = False) -> str:
    # The code stays one piece of text, so that it copies without spaces.
    background, color = ("#fbe3db", "#8f2f14") if danger else ("#fbe7b8", DARK_GREEN)
    line = f"{FONT} font-size: 15px; line-height: 1.4; color: #4d4327;"
    return _row(f'''<table {TABLE}><tr>
<td align="center" bgcolor="{background}" style="background: {background}; border-radius: 12px; padding: 20px 8px 22px;">
<div style="{line}">{escape(label)}</div>
<div class="code" style="{FONT} font-size: 54px; line-height: 1.25; font-weight: bold; letter-spacing: 10px; padding-left: 10px; color: {color};">{escape(code)}</div>
<div style="{line}">{escape(note)}</div>
</td></tr></table>''')


def button(label: str, url: str) -> str:
    return _row(f'''<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>
<td bgcolor="{GREEN}" style="background: {GREEN}; border-radius: 10px;"><a href="{escape(url)}" style="display: inline-block; {FONT} font-size: 16px; line-height: 24px; font-weight: bold; color: #ffffff; text-decoration: none; padding: 13px 24px;">{escape(label)}</a></td>
</tr></table>''')


def event_card(message: str, actor: str = "", subject: str = "") -> str:
    """What happened, with the first letter of who did it. A quoted subject that ends the message gets its own line."""
    quoted = f"'{subject}'."
    headline = ""
    if subject and message.endswith(quoted):
        message, headline = message[:-len(quoted)].strip(), subject
    if actor and message.startswith(actor):
        content = f"<b>{escape(actor)}</b>{escape(message[len(actor):])}"
    else:
        content = escape(message)
    if headline:
        content += (f'<div style="font-size: 20px; line-height: 1.35; font-weight: bold; '
                    f'padding-top: 4px;">{escape(headline)}</div>')
    circle = ""
    if actor:
        circle = f'''<td width="52" valign="top" style="padding: 22px 0 22px 20px;"><table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>
<td width="52" height="52" align="center" valign="middle" bgcolor="{RED}" style="background: {RED}; border-radius: 26px; {FONT} font-size: 22px; font-weight: bold; color: #ffffff;">{escape(actor[0].upper())}</td>
</tr></table></td>'''
    return _row(f'''<table {TABLE} bgcolor="{PALE_GREEN}" style="background: {PALE_GREEN}; border-radius: 12px;"><tr>{circle}
<td valign="middle" style="padding: 22px 20px 22px {16 if actor else 20}px; {FONT} font-size: 16px; line-height: 1.6; color: {DARK_GREEN}; overflow-wrap: anywhere;">{content}</td>
</tr></table>''')


def section(language: str, title: str, *blocks: str, labelled: bool = False) -> str:
    """One language's part of an email. Label both parts when an email carries two languages."""
    english = language == "en"
    label = ""
    if labelled:
        color = GREEN if english else RED
        label = (f'<tr><td class="pad" bgcolor="{color}" style="background: {color}; padding: 13px 44px; {FONT} '
                 f'font-size: 18px; line-height: 1.3; font-weight: bold; color: #ffffff;">'
                 f'{"English" if english else "Shqip"}</td></tr>')
    background = ENGLISH_BACKGROUND if labelled and english else "#ffffff"
    heading = _row(f'<h1 class="title" style="margin: 0; {FONT} font-size: 34px; line-height: 1.15; font-weight: bold; '
                   f'color: {DARK_GREEN}; overflow-wrap: anywhere;">{escape(title)}</h1>')
    return (f'{label}<tr><td lang="{language}" class="pad" bgcolor="{background}" '
            f'style="background: {background}; padding: 36px 44px 24px;">'
            f'<table {TABLE}>{heading}{"".join(blocks)}</table></td></tr>')


def document(site_url: str, preview: str, *sections: str, language: str = "sq") -> str:
    """The whole email. `preview` is the line that inboxes show next to the subject."""
    site = escape(site_url)
    address = escape(site_url.split("://")[-1])
    return f"""<!DOCTYPE html>
<html lang="{language}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light">
<title>Olimpiada</title>
<style>{STYLES}
</style>
</head>
<body bgcolor="#e8ece6" style="margin: 0; padding: 0; background: #e8ece6;">
<div style="display: none; max-height: 0; overflow: hidden;">{escape(preview)}</div>
<table {TABLE} bgcolor="#e8ece6"><tr><td class="outer" align="center" style="padding: 32px 12px;">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="width: 100%; max-width: 600px;">
<tr><td class="pad" bgcolor="{DARK_GREEN}" style="background: {DARK_GREEN}; padding: 20px 44px;">
<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>
<td valign="middle"><img src="{site}/email/torch.png" alt="" width="22" height="36" style="display: block; border: 0;"></td>
<td valign="middle" style="padding-left: 12px; {FONT} font-size: 21px; font-weight: bold; color: #ffffff;">Olimpiada</td>
</tr></table></td></tr>
<tr><td bgcolor="#f6cf7a" style="background: #f6cf7a; font-size: 0; line-height: 0;"><img src="{site}/email/mountain.png" alt="" width="600" style="display: block; width: 100%; height: auto; border: 0;"></td></tr>
{"".join(sections)}
<tr><td class="pad" bgcolor="{DARK_GREEN}" style="background: {DARK_GREEN}; padding: 22px 44px; {FONT} font-size: 14px; line-height: 1.6;"><a href="{site}" style="color: #dcebe2; text-decoration: none;">{address}</a></td></tr>
</table>
</td></tr></table>
</body>
</html>"""
