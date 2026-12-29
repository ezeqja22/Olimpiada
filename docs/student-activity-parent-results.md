# Student activity and parent result notices

The private calendar reads historical homework/test submissions, weekly problem submissions,
and (for the owner only) currently accepted solutions to other members' problems, once per
problem. Data is dated in Europe/Tirane. Participation in the weekly problem counts without
revealing its unpublished grade. Login, material opens and unverified self-reported completion
do not count. A parent can see coursework/weekly participation for a consenting child; a teacher
can see only coursework they are permitted to grade. Public profiles are unchanged.

The signed-in home uses a seven-week compact widget. The private profile and progress pages
use a year calendar with subject, topic and activity filters, current and best streaks, and day
details. Current/best streaks span years; the active-day total applies to the displayed range.

Grades enqueue one delivery for each approved parent connection in the same transaction.
Identical repeated saves don't create another delivery; each changed score or feedback does.
A background task attempts immediate delivery after commit and the existing inline/standalone
scheduler retries failed emails with backoff. Only authorized addresses are used, including
confirmed email-only parents; consent and account validity are checked again before sending.
The delivery table records pending/sent/cancelled and attempt count. It is server-only with RLS
on PostgreSQL. Reports carry the published grade time and a way to manage/stop the connection.
No historical grade emails are automatically sent to newly connected parents.

## Release and verification

1. Apply `alembic upgrade head` to the target database before deploying the new backend.
   Migration `88f2714` adds only the report outbox; existing records are not modified.
2. Deploy backend, then frontend. Ensure the existing scheduled cycle is enabled either by
   the single-replica inline scheduler or the separate `backend/phase2_cron.py`, not both.
3. Verify with synthetic accounts and a test mail sink: both approved account and email-only
   guardian, pending/declined guardian, a changed grade, failed delivery and retry, and revocation.
4. A successful delivery means the configured mail adapter accepted the message, not that
   the recipient's mail server delivered it to the inbox. As with SMTP, a crash between the
   mail provider accepting a message and recording success may cause an occasional retry.

Do not apply production migration or send test emails to real parents during development.
