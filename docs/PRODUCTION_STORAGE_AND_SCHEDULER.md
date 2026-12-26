# Olimpiada.al — production scheduler and uploads

This document supersedes the earlier private-library/S3 setup notes. Teacher applications use profile text (not identity
documents), and the site editor accepts HTTPS image URLs. Legacy user uploads
(profiles, problems, comments, forums) still use Cloudinary.

## Private files: books and class materials

New library PDFs and the files teachers attach to materials, homework and tests
are stored, together with the pictures and answers of the weekly problem
(`backend/weekly_files.py`), in the private Supabase bucket through its S3 endpoint
(`backend/file_storage.py`). Railway needs all five of `S3_PRIVATE_BUCKET`,
`S3_ENDPOINT_URL`, `S3_REGION`, `S3_ACCESS_KEY_ID` and `S3_SECRET_ACCESS_KEY`.
If one is missing, books fall back to the database (25 MB) and class file upload
is switched off. Books uploaded earlier stay in the database and keep working.

- Limits: 50 MB for a book (the Supabase free plan's maximum per file), 25 MB for
  a class file. The free plan holds 1 GB in total.
- The bucket must stay private, allow 50 MB per file, and accept PDF, JPEG, PNG,
  WebP, DOCX, PPTX and XLSX. The API checks who may read a file and sends it itself.
- Apply Alembic revision `88f2709` before deploying the code that needs it.

## Weekly competition and scheduled coursework

The backend's scheduled worker opens/closes weekly challenges and dispatches
time-sensitive coursework notifications. One supported option is a single
in-process scheduler in a single-process, single-replica Railway API:

```text
ENABLE_INLINE_SCHEDULER=1
```

The default is **off**. Alternatively, schedule `backend/phase2_cron.py` in a
dedicated worker and leave the in-process scheduler disabled. Never run both or
multiple schedulers. The in-process worker polls approximately once per minute;
while the API sleeps or is down, jobs resume after it restarts. Verify the
current Railway instance/replica layout before enabling.

Keep `ENABLE_INACTIVE_ACCOUNT_CLEANUP` **disabled** unless account deletion is
explicitly approved; it is independent of the weekly scheduler.

## Before enabling production

1. Verify the exact release commit is deployed to Vercel *and* Railway.
2. Verify the backend `DATABASE_URL` targets the expected existing database,
   and that a fresh logical backup can actually be restored. Never paste
   database credentials into PR comments or chat.
3. Verify Alembic revision `77f26f3` and smoke-test login, forum access, weekly
   challenges, course publication, FAQ, and support abuse controls.
4. Check Cloudinary user uploads and SMTP/SES email on controlled test accounts.
5. Verify only one scheduler owner is active, and check logs after a scheduled
   transition. Verify that `STAGING_MODE` is not enabled on the live backend.
6. Leave Supabase Data API disabled; all app database traffic goes through FastAPI.

Configuration changes are **not** made by preparing or merging this code branch.
They require an explicit production rollout decision.
