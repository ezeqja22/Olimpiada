# Supabase Security Advisor remediation — Olimpiada.al

## Decision and exact production change

Disable the Supabase **Data API** for this project after the dependency checks
below. This repository uses a server-side PostgreSQL connection, not the Data API.
No table, row, grant, policy, database role, authentication flow, or UI needs to
change for this fix. No mutating SQL migration is proposed or automatically run.
Do not enable RLS on all tables just to clear the advisor: it could break a
non-owner backend role, while owner/BYPASSRLS connections could bypass it anyway.

**Status:** repository inspection and isolated application tests can establish the
architecture and route behavior. They cannot establish that production is secure.
The production dashboard change and HTTP verification must still be performed.

## Evidence from this checkout

| Area | Verified implementation |
| --- | --- |
| Browser | React uses axios/fetch against `REACT_APP_API_URL` (localhost fallback). `src/context/AuthContext.jsx` sends the app token to `/auth/me`. |
| Build | `vite.config.mjs` explicitly substitutes `REACT_APP_API_URL`; Vite also exposes `VITE_*` variables by default. Never put credentials in either frontend prefix. |
| Database | `backend/database.py` constructs a SQLAlchemy engine from server-only `DATABASE_URL`; requirements include psycopg2 and psycopg. Routes/services use ORM sessions. |
| Migrations | `alembic/env.py` uses a direct SQLAlchemy connection from local `alembic.ini`. The ignored local config contains a credential-bearing Supabase PostgreSQL URL; its values were not printed. This does not prove the deployed backend uses that same project/role. |
| Authentication | `backend/auth/utils.py` hashes passwords with bcrypt and signs HS256 JWTs containing integer `user_id` and expiry using the app's `SECRET_KEY`. `auth/dependencies.py` verifies signature/expiry, looks up the user, and checks active/banned/session status. This is not Supabase Auth. |
| Private drafts | `/auth/drafts` derives author from the authenticated user. List, get, update, delete and publish filter by `Draft.author_id == current_user.id`. |
| Notifications | List/count and mark-read operations filter by `Notification.user_id == current_user.id`. |
| Users | `/auth/me` uses `UserOut`; public profile constructs selected fields. User/admin authorization is handled in FastAPI. Some existing content responses intentionally include author email; this fix does not redefine profile visibility. |
| Admin | `admin_dependencies.py` checks the stored role. Admin actions and campaigns require admin; some moderation routes allow moderators. |
| Supabase SDK/Data API | No SDK dependency, Supabase client initialization, REST `/rest/v1`, GraphQL, or Supabase Realtime usage found in application source. Forum chat uses backend polling. Cloudinary and email integrations are separate. |

No credential-bearing PostgreSQL URL, Supabase `sb_secret_` key or hardcoded JWT
was found by a pattern scan of current tracked files. Frontend source has no
Supabase key configuration. This is not proof about Git history, deployed bundles,
hosting environment variables, or other clients. `.env` files and `alembic.ini`
are ignored; no local `.env` files were found in root/backend/frontend locations.
Keep the local credential file private; rotate any credentials previously shared
or committed, after checking their consumers. Do not paste secrets into reports.

## Exposure: confirmed versus conditional

The screenshot reports 26 tables without RLS in `public`. It does **not** establish
the current Data API toggle, exposed schemas, effective role grants, or whether
data has been accessed. The model includes sensitive data such as password hashes,
verification codes, reset tokens, private drafts, notifications, admin actions and
email campaigns. If `public` is exposed and an API role has matching grants, those
tables can be accessible outside FastAPI. Read grants can expose rows; write grants
can permit tampering, including roles on `users`. FastAPI ownership checks and CORS
do not protect this separate API. A frontend with no Supabase key is not a defense:
publishable/anon keys are not intended to be secrets.

Do not add `auth.uid() = author_id` policies: the app uses integer IDs and its own
JWTs, not an established Supabase JWT identity mapping. A future Data API integration
requires an explicit trusted authentication integration and policies for the full
access model, including forum membership and staff permissions.

## Dashboard rollout (review before applying)

1. Verify the selected project is the database used by the deployed backend's
   `DATABASE_URL`. Compare privately; do not copy the URL into browser code.
2. In hosting settings, confirm `REACT_APP_API_URL` points to FastAPI. Inspect all
   frontend `VITE_*`/`REACT_APP_*` variables and the deployed JS for privileged keys
   or connection strings. Check external scripts, mobile apps, integrations and
   Supabase Edge Functions not represented in this repository.
3. Exercise login, profiles, draft CRUD/publish, notification read state, forum
   chat and admin pages in browser Network tools. Requests should go to FastAPI,
   Cloudinary, or the app's assets, not Supabase REST/GraphQL. Review Supabase API
   logs for legitimate clients before turning the service off.
4. Run `security/supabase_access_audit.sql` in SQL Editor to record effective table
   privileges, column access, RLS, policies, RPC execution grants and default grants.
   It is read-only and returns metadata, not application rows or secret values.
   SQL Editor's `current_user` is its own role, not necessarily the backend role.
   Inspect the backend role separately using its deployment configuration. Also
   record Data API enabled state and exposed schemas in the dashboard; SQL cannot
   prove the gateway toggle. Additional exposed schemas require separate review.
5. In **Integrations → Data API → Overview** (older UI: **Settings → API → Data API
   Settings**), turn **Enable Data API** off and save/apply if prompted. Record the
   change time. Keep the PostgreSQL connection configuration unchanged.
6. Perform the production checks below. Rerun Security Advisor, but do not use the
   number of warnings as the success criterion: tables may still be reported as
   lacking RLS even though the HTTP exposure is removed.

Supabase recommends disabling the Data API for direct-connection-only applications:
[Securing your API](https://supabase.com/docs/guides/api/securing-your-api) and
[Securing your data](https://supabase.com/docs/guides/database/secure-data).

## Verification and acceptance criteria

Run isolated regression tests from the repository root:

```powershell
python -m venv .venv-security
.\.venv-security\Scripts\python.exe -m pip install -r backend/requirements.txt -r backend/tests/requirements.txt
.\.venv-security\Scripts\python.exe -m pytest backend/tests -q
```

The tests use real routers, JWT verification and SQLAlchemy on disposable SQLite.
They override `DATABASE_URL`/`SECRET_KEY`, disable dotenv loading, and do not import
the production app startup or run its background cleanup tasks. They are not
PostgreSQL RLS tests and do not validate production credentials or gateway settings.

Local result on 2026-10-28: **15 passed**. Existing dependency deprecation warnings
remain. On this Windows host, the sandbox blocked asyncio's local socket pair;
the suite passed outside the sandbox with the same isolated database settings.

After disabling the Data API, use a valid project publishable/anon key privately
to make read-only HTTP checks. An invalid key's 401 proves nothing. Never use a
service-role key in browser tools. Test these exact paths at the project's API host:

* `GET /rest/v1/users?select=id&limit=0`
* `GET /rest/v1/drafts?select=id&limit=0`
* `GET /rest/v1/notifications?select=id&limit=0`
* `GET /rest/v1/admin_actions?select=id&limit=0`
* `POST /graphql/v1` with JSON `{"query":"{ __typename }"}` (read-only query).

Set `apikey` to the valid publishable/anon key; for legacy anon JWT keys also use
`Authorization: Bearer <anon-key>`. Repeat without credentials. If existing
Supabase-authenticated clients exist, test their valid sessions too. Expected:
explicit service-disabled/unavailable response, with no working data endpoint.
Any 2xx REST response (even empty) means the endpoint is still active. Network
failure, invalid-key errors or arbitrary 404s are inconclusive; confirm the correct
project and dashboard toggle. Check GraphQL independently; if it remains reachable,
stop and review its exposure/extension configuration before declaring success.
These probes deliberately fetch no sensitive rows; never perform trial writes
against production. Disabling the service, not an empty table response, must block
read and write access. Use synthetic data in staging to test write rejection.

Using two ordinary test accounts A/B and a staff account, verify on staging and
then smoke-test production with synthetic records:

| Check | Expected |
| --- | --- |
| Login and `/auth/me` | Works for valid account; response excludes auth secrets |
| Draft list/create/get/update/delete/publish as A | Works for A's drafts |
| Same draft ID as B, including publish/delete | 404; draft remains unchanged |
| Notifications as A | Only A's; changing B's notification returns 404 |
| Admin actions/campaigns as ordinary user | 403 |
| Admin actions/campaigns as admin | Works |
| Anonymous/invalid token on private routes | 401/403 |
| Problem browsing, forums, uploads, email flow | Existing behavior continues |

## Rollback

There is no database migration to roll back and the audit SQL changes nothing.
The dashboard reversal is to re-enable **Enable Data API**. This restores the old
exposure as well, so do not do it just to clear an unrelated application error.
If a previously unknown legitimate client fails, first identify its API dependency;
keep the API disabled until access can be restricted with reviewed grants and
policies or the client moved behind FastAPI. Record any deliberate rollback and
repeat both HTTP and application checks. Never add blanket allow policies.

This review is focused on the reported Data API exposure, not a complete audit of
every application route, historical secret, or third-party integration.
