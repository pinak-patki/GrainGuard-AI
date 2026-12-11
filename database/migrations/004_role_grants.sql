-- GrainGuard AI — Migration 004: Explicit Schema & Table Role Grants
-- Ensures PostgREST roles (authenticated & service_role) can access public tables
-- while Row Level Security (RLS) still strictly isolates rows for authenticated users.

GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;

-- Backend service_role (bypasses RLS)
GRANT ALL PRIVILEGES ON ALL TABLES IN SCHEMA public TO service_role;
GRANT ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA public TO service_role;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO service_role;

-- Authenticated users (strictly governed by RLS policies on every table)
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO authenticated;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO authenticated;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO authenticated;

-- Keep audit_logs & privilege-protected tables restricted from direct client inserts
REVOKE INSERT, UPDATE, DELETE ON public.audit_logs FROM authenticated, anon;
REVOKE INSERT, UPDATE, DELETE ON public.profiles FROM anon;
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon;
