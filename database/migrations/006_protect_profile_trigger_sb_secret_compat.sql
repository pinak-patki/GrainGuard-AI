-- GrainGuard AI — Migration 006 (Additive / Non-Destructive):
-- Compatibility fix for protect_profile_privileged_fields() with Supabase sb_secret_... keys.
--
-- WHY THIS MIGRATION IS NECESSARY:
-- In Migration 001, `protect_profile_privileged_fields()` allowed bypass only when:
--   `jwt_role = 'service_role' OR current_user IN ('postgres', 'supabase_admin')`
-- When the backend uses a modern Supabase Secret API key (`sb_secret_...`) instead of a legacy
-- JWT `service_role` key (`eyJ...`), PostgREST executes via `SET LOCAL ROLE service_role`
-- WITHOUT setting `request.jwt.claim.role`. That caused legitimate backend updates from
-- `/api/v1/admin/users/{id}`, `/api/v1/org/users`, and `/api/v1/org/users/{id}` to raise
-- PostgreSQL error `P0001: Insufficient privileges to modify role, organization, or account status`.
--
-- SECURITY PRESERVED:
-- 1. Explicitly declared `SECURITY INVOKER` so `current_user` always reflects the active caller
--    (`authenticated`/`anon` for client sessions vs `service_role`/`postgres` for backend/admin).
-- 2. Never uses `SECURITY DEFINER` (which would change `current_user` to the function owner).
-- 3. Preserves exact check allowing an active authenticated `platform_admin` (`auth.uid()`)
--    and continues blocking all ordinary `farmer` / `warehouse_admin` / `anon` modifications to
--    `role`, `organization_id`, and `is_active`.
-- 4. Updates the existing function in place (`CREATE OR REPLACE FUNCTION`); trigger
--    `trg_profiles_protect_privileged` on `public.profiles` and all existing RLS policies
--    and profile rows remain completely untouched.

CREATE OR REPLACE FUNCTION public.protect_profile_privileged_fields()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  jwt_role TEXT := COALESCE(NULLIF(current_setting('request.jwt.claim.role', TRUE), ''), '');
BEGIN
  IF jwt_role = 'service_role'
     OR current_user IN ('postgres', 'service_role', 'supabase_admin') THEN
    RETURN NEW;
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.profiles p
    WHERE p.id = auth.uid()
      AND p.role = 'platform_admin'
      AND p.is_active = TRUE
  ) THEN
    IF NEW.role IS DISTINCT FROM OLD.role
       OR NEW.is_active IS DISTINCT FROM OLD.is_active
       OR NEW.organization_id IS DISTINCT FROM OLD.organization_id THEN
      RAISE EXCEPTION 'Insufficient privileges to modify role, organization, or account status'
        USING ERRCODE = 'P0001';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;
