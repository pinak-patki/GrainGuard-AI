-- GrainGuard AI — Migration 002: Auth Signup Trigger & Row Level Security (RLS)
-- Run this second in Supabase Dashboard -> SQL Editor

-- ---------------------------------------------------------------------------
-- Automatic profile provisioning on Supabase Auth user signup
-- SECURITY: Public signup only allows 'farmer' or 'warehouse_admin'.
-- 'platform_admin' can NEVER be self-assigned via signup metadata.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  requested_role TEXT;
  safe_role TEXT;
  org_name TEXT;
  new_org_id UUID := NULL;
BEGIN
  requested_role := COALESCE(NEW.raw_user_meta_data ->> 'role', 'farmer');
  IF requested_role IN ('farmer', 'warehouse_admin') THEN
    safe_role := requested_role;
  ELSE
    safe_role := 'farmer';
  END IF;

  org_name := NULLIF(trim(COALESCE(NEW.raw_user_meta_data ->> 'organization_name', '')), '');
  IF safe_role = 'warehouse_admin' AND org_name IS NOT NULL THEN
    INSERT INTO public.organizations (name, contact_email)
    VALUES (org_name, NEW.email)
    RETURNING id INTO new_org_id;
  END IF;

  INSERT INTO public.profiles (id, email, full_name, role, organization_id, is_active)
  VALUES (
    NEW.id,
    COALESCE(NEW.email, ''),
    COALESCE(NEW.raw_user_meta_data ->> 'full_name', ''),
    safe_role,
    new_org_id,
    TRUE
  )
  ON CONFLICT (id) DO NOTHING;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- ---------------------------------------------------------------------------
-- Non-recursive SECURITY DEFINER helpers for RLS policies
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_my_role()
RETURNS TEXT
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT role FROM public.profiles WHERE id = auth.uid();
$$;

CREATE OR REPLACE FUNCTION public.get_my_org_id()
RETURNS UUID
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT organization_id FROM public.profiles WHERE id = auth.uid();
$$;

CREATE OR REPLACE FUNCTION public.is_user_active()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE((SELECT is_active FROM public.profiles WHERE id = auth.uid()), FALSE);
$$;

CREATE OR REPLACE FUNCTION public.is_platform_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(
    (SELECT role = 'platform_admin' AND is_active = TRUE FROM public.profiles WHERE id = auth.uid()),
    FALSE
  );
$$;

CREATE OR REPLACE FUNCTION public.can_access_storage_unit(unit_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.storage_units su
    WHERE su.id = unit_id
      AND public.is_user_active()
      AND (
        public.is_platform_admin()
        OR su.owner_id = auth.uid()
        OR (
          public.get_my_role() = 'warehouse_admin'
          AND public.get_my_org_id() IS NOT NULL
          AND su.organization_id = public.get_my_org_id()
        )
      )
  );
$$;

-- ---------------------------------------------------------------------------
-- Enable Row Level Security on ALL 15 tables
-- ---------------------------------------------------------------------------
ALTER TABLE public.organizations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.storage_units ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.grain_batches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.simulation_configs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.simulation_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sensor_readings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.datasets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.model_registry ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.risk_assessments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.anomaly_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.alerts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.recommendations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.system_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

-- ---------------------------------------------------------------------------
-- Policies: organizations
-- ---------------------------------------------------------------------------
CREATE POLICY orgs_select ON public.organizations
  FOR SELECT TO authenticated
  USING (public.is_platform_admin() OR id = public.get_my_org_id());

CREATE POLICY orgs_admin_all ON public.organizations
  FOR ALL TO authenticated
  USING (public.is_platform_admin())
  WITH CHECK (public.is_platform_admin());

-- ---------------------------------------------------------------------------
-- Policies: profiles
-- ---------------------------------------------------------------------------
CREATE POLICY profiles_select ON public.profiles
  FOR SELECT TO authenticated
  USING (
    id = auth.uid()
    OR public.is_platform_admin()
    OR (
      public.get_my_role() = 'warehouse_admin'
      AND public.get_my_org_id() IS NOT NULL
      AND organization_id = public.get_my_org_id()
    )
  );

CREATE POLICY profiles_update_self_or_admin ON public.profiles
  FOR UPDATE TO authenticated
  USING (id = auth.uid() OR public.is_platform_admin())
  WITH CHECK (id = auth.uid() OR public.is_platform_admin());

-- ---------------------------------------------------------------------------
-- Policies: storage_units
-- ---------------------------------------------------------------------------
CREATE POLICY storage_units_select ON public.storage_units
  FOR SELECT TO authenticated
  USING (public.can_access_storage_unit(id));

CREATE POLICY storage_units_insert ON public.storage_units
  FOR INSERT TO authenticated
  WITH CHECK (
    public.is_user_active()
    AND (
      public.is_platform_admin()
      OR owner_id = auth.uid()
    )
  );

CREATE POLICY storage_units_update ON public.storage_units
  FOR UPDATE TO authenticated
  USING (public.can_access_storage_unit(id))
  WITH CHECK (public.can_access_storage_unit(id));

CREATE POLICY storage_units_delete ON public.storage_units
  FOR DELETE TO authenticated
  USING (public.can_access_storage_unit(id));

-- ---------------------------------------------------------------------------
-- Policies: grain_batches
-- ---------------------------------------------------------------------------
CREATE POLICY grain_batches_all ON public.grain_batches
  FOR ALL TO authenticated
  USING (public.can_access_storage_unit(storage_unit_id))
  WITH CHECK (public.can_access_storage_unit(storage_unit_id));

-- ---------------------------------------------------------------------------
-- Policies: simulation_configs (readable by active users, writable by platform_admin)
-- ---------------------------------------------------------------------------
CREATE POLICY sim_configs_select ON public.simulation_configs
  FOR SELECT TO authenticated
  USING (public.is_user_active());

CREATE POLICY sim_configs_admin_write ON public.simulation_configs
  FOR ALL TO authenticated
  USING (public.is_platform_admin())
  WITH CHECK (public.is_platform_admin());

-- ---------------------------------------------------------------------------
-- Policies: simulation_sessions
-- ---------------------------------------------------------------------------
CREATE POLICY sim_sessions_all ON public.simulation_sessions
  FOR ALL TO authenticated
  USING (public.can_access_storage_unit(storage_unit_id))
  WITH CHECK (public.can_access_storage_unit(storage_unit_id));

-- ---------------------------------------------------------------------------
-- Policies: sensor_readings
-- ---------------------------------------------------------------------------
CREATE POLICY sensor_readings_select ON public.sensor_readings
  FOR SELECT TO authenticated
  USING (public.can_access_storage_unit(storage_unit_id));

CREATE POLICY sensor_readings_insert ON public.sensor_readings
  FOR INSERT TO authenticated
  WITH CHECK (public.can_access_storage_unit(storage_unit_id));

-- ---------------------------------------------------------------------------
-- Policies: risk_assessments, anomaly_records, alerts, recommendations
-- ---------------------------------------------------------------------------
CREATE POLICY risk_assessments_select ON public.risk_assessments
  FOR SELECT TO authenticated
  USING (public.can_access_storage_unit(storage_unit_id));

CREATE POLICY anomaly_records_select ON public.anomaly_records
  FOR SELECT TO authenticated
  USING (public.can_access_storage_unit(storage_unit_id));

CREATE POLICY alerts_select ON public.alerts
  FOR SELECT TO authenticated
  USING (public.can_access_storage_unit(storage_unit_id));

CREATE POLICY alerts_update ON public.alerts
  FOR UPDATE TO authenticated
  USING (public.can_access_storage_unit(storage_unit_id))
  WITH CHECK (public.can_access_storage_unit(storage_unit_id));

CREATE POLICY recommendations_select ON public.recommendations
  FOR SELECT TO authenticated
  USING (public.can_access_storage_unit(storage_unit_id));

-- ---------------------------------------------------------------------------
-- Policies: datasets, model_registry, system_settings, audit_logs
-- ---------------------------------------------------------------------------
CREATE POLICY datasets_admin_all ON public.datasets
  FOR ALL TO authenticated
  USING (public.is_platform_admin())
  WITH CHECK (public.is_platform_admin());

CREATE POLICY model_registry_select ON public.model_registry
  FOR SELECT TO authenticated
  USING (public.is_user_active() AND (deployment_status = 'deployed' OR public.is_platform_admin()));

CREATE POLICY model_registry_admin_write ON public.model_registry
  FOR ALL TO authenticated
  USING (public.is_platform_admin())
  WITH CHECK (public.is_platform_admin());

CREATE POLICY system_settings_select ON public.system_settings
  FOR SELECT TO authenticated
  USING (public.is_user_active());

CREATE POLICY system_settings_admin_write ON public.system_settings
  FOR ALL TO authenticated
  USING (public.is_platform_admin())
  WITH CHECK (public.is_platform_admin());

CREATE POLICY audit_logs_admin_select ON public.audit_logs
  FOR SELECT TO authenticated
  USING (public.is_platform_admin());
