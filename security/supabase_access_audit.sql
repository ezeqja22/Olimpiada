-- READ ONLY. Run in Supabase SQL Editor; export results privately for review.
-- This does not prove the HTTP Data API is disabled. Check the dashboard too.
BEGIN READ ONLY;

SELECT current_user, session_user;
SELECT rolname, rolsuper, rolbypassrls, rolinherit, rolcanlogin
FROM pg_roles
WHERE rolname IN ('anon', 'authenticated', 'service_role', 'authenticator', current_user);

-- Effective privileges include PUBLIC and inherited role privileges.
SELECT n.nspname AS schema, c.relname AS object, c.relkind,
       pg_get_userbyid(c.relowner) AS owner, c.relrowsecurity, c.relforcerowsecurity,
       r.rolname,
       has_schema_privilege(r.oid, n.oid, 'USAGE') AS schema_usage,
       has_table_privilege(r.oid, c.oid, 'SELECT') AS can_select,
       has_table_privilege(r.oid, c.oid, 'INSERT') AS can_insert,
       has_table_privilege(r.oid, c.oid, 'UPDATE') AS can_update,
       has_table_privilege(r.oid, c.oid, 'DELETE') AS can_delete,
       has_any_column_privilege(r.oid, c.oid, 'SELECT') AS any_column_select
FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
CROSS JOIN pg_roles r
WHERE n.nspname = 'public' AND c.relkind IN ('r', 'p', 'v', 'm', 'f')
  AND r.rolname IN ('anon', 'authenticated', 'service_role')
ORDER BY c.relname, r.rolname;

SELECT schemaname, tablename, policyname, roles, cmd, qual, with_check
FROM pg_policies WHERE schemaname = 'public';

-- RPC functions need a separate review, especially SECURITY DEFINER routines.
SELECT p.oid::regprocedure AS routine, p.prosecdef AS security_definer,
       pg_get_userbyid(p.proowner) AS owner, r.rolname,
       has_function_privilege(r.oid, p.oid, 'EXECUTE') AS can_execute
FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
CROSS JOIN pg_roles r
WHERE n.nspname = 'public'
  AND r.rolname IN ('anon', 'authenticated', 'service_role');

SELECT pg_get_userbyid(d.defaclrole) AS creator_role,
       n.nspname AS schema, d.defaclobjtype, d.defaclacl
FROM pg_default_acl d LEFT JOIN pg_namespace n ON n.oid = d.defaclnamespace;
SELECT extname FROM pg_extension WHERE extname = 'pg_graphql';
COMMIT;
