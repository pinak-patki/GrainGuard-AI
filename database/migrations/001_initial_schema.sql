-- GrainGuard AI — Migration 001: Initial Normalized PostgreSQL Schema
-- Run this first in Supabase Dashboard -> SQL Editor

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ---------------------------------------------------------------------------
-- Reusable updated_at trigger helper
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

-- ---------------------------------------------------------------------------
-- 1. organizations
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.organizations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL CHECK (char_length(trim(name)) >= 2),
  region TEXT,
  contact_email TEXT,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER trg_organizations_updated_at
  BEFORE UPDATE ON public.organizations
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ---------------------------------------------------------------------------
-- 2. profiles (1:1 with auth.users)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email TEXT NOT NULL UNIQUE,
  full_name TEXT NOT NULL DEFAULT '',
  phone TEXT,
  role TEXT NOT NULL DEFAULT 'farmer'
    CHECK (role IN ('farmer', 'warehouse_admin', 'platform_admin')),
  organization_id UUID REFERENCES public.organizations(id) ON DELETE SET NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_profiles_role ON public.profiles(role);
CREATE INDEX IF NOT EXISTS idx_profiles_org ON public.profiles(organization_id);

CREATE TRIGGER trg_profiles_updated_at
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Prevent non-privileged users from escalating their own role/active/org flags
CREATE OR REPLACE FUNCTION public.protect_profile_privileged_fields()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
  jwt_role TEXT := COALESCE(current_setting('request.jwt.claim.role', true), '');
BEGIN
  IF jwt_role = 'service_role' OR current_user IN ('postgres', 'supabase_admin') THEN
    RETURN NEW;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.id = auth.uid() AND p.role = 'platform_admin' AND p.is_active = TRUE
  ) THEN
    IF NEW.role IS DISTINCT FROM OLD.role
       OR NEW.is_active IS DISTINCT FROM OLD.is_active
       OR NEW.organization_id IS DISTINCT FROM OLD.organization_id THEN
      RAISE EXCEPTION 'Insufficient privileges to modify role, organization, or account status';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_profiles_protect_privileged
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.protect_profile_privileged_fields();

-- ---------------------------------------------------------------------------
-- 3. storage_units
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.storage_units (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  organization_id UUID REFERENCES public.organizations(id) ON DELETE SET NULL,
  name TEXT NOT NULL CHECK (char_length(trim(name)) >= 2),
  code TEXT,
  storage_type TEXT NOT NULL
    CHECK (storage_type IN ('silo', 'warehouse_bay', 'hermetic_bag', 'bin', 'other')),
  is_hermetic BOOLEAN NOT NULL DEFAULT TRUE,
  capacity_kg NUMERIC(12, 2) NOT NULL CHECK (capacity_kg > 0),
  location TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'active'
    CHECK (status IN ('active', 'archived', 'maintenance')),
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_storage_units_owner ON public.storage_units(owner_id);
CREATE INDEX IF NOT EXISTS idx_storage_units_org ON public.storage_units(organization_id);
CREATE INDEX IF NOT EXISTS idx_storage_units_status ON public.storage_units(status);

CREATE TRIGGER trg_storage_units_updated_at
  BEFORE UPDATE ON public.storage_units
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ---------------------------------------------------------------------------
-- 4. grain_batches
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.grain_batches (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  storage_unit_id UUID NOT NULL REFERENCES public.storage_units(id) ON DELETE CASCADE,
  created_by UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  batch_code TEXT NOT NULL CHECK (char_length(trim(batch_code)) >= 2),
  grain_type TEXT NOT NULL
    CHECK (grain_type IN ('wheat', 'rice', 'maize', 'barley', 'sorghum', 'soybean', 'other')),
  variety TEXT,
  quantity_kg NUMERIC(12, 2) NOT NULL CHECK (quantity_kg > 0),
  storage_date DATE NOT NULL,
  initial_moisture_pct NUMERIC(5, 2)
    CHECK (initial_moisture_pct IS NULL OR (initial_moisture_pct >= 0 AND initial_moisture_pct <= 100)),
  status TEXT NOT NULL DEFAULT 'active'
    CHECK (status IN ('active', 'dispatched', 'quarantined', 'archived')),
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (storage_unit_id, batch_code)
);

CREATE INDEX IF NOT EXISTS idx_grain_batches_unit ON public.grain_batches(storage_unit_id);
CREATE INDEX IF NOT EXISTS idx_grain_batches_grain_type ON public.grain_batches(grain_type);
CREATE INDEX IF NOT EXISTS idx_grain_batches_status ON public.grain_batches(status);

CREATE TRIGGER trg_grain_batches_updated_at
  BEFORE UPDATE ON public.grain_batches
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ---------------------------------------------------------------------------
-- 5. simulation_configs
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.simulation_configs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  scenario_key TEXT NOT NULL UNIQUE CHECK (scenario_key IN (
    'normal_storage',
    'increasing_moisture',
    'temperature_spike',
    'fungal_risk',
    'pest_activity',
    'hermetic_seal_failure'
  )),
  display_name TEXT NOT NULL,
  description TEXT NOT NULL,
  default_interval_sec INTEGER NOT NULL DEFAULT 5 CHECK (default_interval_sec BETWEEN 1 AND 3600),
  parameters_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  is_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  updated_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER trg_simulation_configs_updated_at
  BEFORE UPDATE ON public.simulation_configs
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ---------------------------------------------------------------------------
-- 6. simulation_sessions
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.simulation_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  config_id UUID NOT NULL REFERENCES public.simulation_configs(id) ON DELETE RESTRICT,
  storage_unit_id UUID NOT NULL REFERENCES public.storage_units(id) ON DELETE CASCADE,
  batch_id UUID NOT NULL REFERENCES public.grain_batches(id) ON DELETE CASCADE,
  started_by UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  scenario_key TEXT NOT NULL,
  interval_sec INTEGER NOT NULL DEFAULT 5 CHECK (interval_sec BETWEEN 1 AND 3600),
  status TEXT NOT NULL DEFAULT 'running'
    CHECK (status IN ('running', 'paused', 'stopped', 'completed', 'error')),
  tick_count INTEGER NOT NULL DEFAULT 0 CHECK (tick_count >= 0),
  state_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_tick_at TIMESTAMPTZ,
  stopped_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_sim_sessions_status ON public.simulation_sessions(status);
CREATE INDEX IF NOT EXISTS idx_sim_sessions_batch ON public.simulation_sessions(batch_id);

CREATE TRIGGER trg_simulation_sessions_updated_at
  BEFORE UPDATE ON public.simulation_sessions
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ---------------------------------------------------------------------------
-- 7. sensor_readings (Simulated, Manual, and Future IoT)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.sensor_readings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  storage_unit_id UUID NOT NULL REFERENCES public.storage_units(id) ON DELETE CASCADE,
  batch_id UUID NOT NULL REFERENCES public.grain_batches(id) ON DELETE CASCADE,
  source TEXT NOT NULL CHECK (source IN ('simulated', 'manual', 'iot')),
  simulation_session_id UUID REFERENCES public.simulation_sessions(id) ON DELETE SET NULL,
  submitted_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  device_id TEXT,
  temperature_c NUMERIC(6, 2) NOT NULL CHECK (temperature_c BETWEEN -40 AND 90),
  relative_humidity_pct NUMERIC(5, 2) NOT NULL CHECK (relative_humidity_pct BETWEEN 0 AND 100),
  grain_moisture_pct NUMERIC(5, 2) NOT NULL CHECK (grain_moisture_pct BETWEEN 0 AND 100),
  co2_ppm NUMERIC(10, 2) NOT NULL CHECK (co2_ppm >= 0 AND co2_ppm <= 1000000),
  oxygen_pct NUMERIC(5, 2) CHECK (oxygen_pct IS NULL OR (oxygen_pct >= 0 AND oxygen_pct <= 100)),
  recorded_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  metadata_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (
    (source = 'simulated' AND simulation_session_id IS NOT NULL)
    OR (source IN ('manual', 'iot'))
  )
);

CREATE INDEX IF NOT EXISTS idx_readings_batch_time ON public.sensor_readings(batch_id, recorded_at DESC);
CREATE INDEX IF NOT EXISTS idx_readings_unit_time ON public.sensor_readings(storage_unit_id, recorded_at DESC);
CREATE INDEX IF NOT EXISTS idx_readings_source_time ON public.sensor_readings(source, recorded_at DESC);

-- ---------------------------------------------------------------------------
-- 8. datasets
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.datasets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  version TEXT NOT NULL,
  source_name TEXT NOT NULL,
  source_url TEXT,
  description TEXT,
  record_count INTEGER CHECK (record_count IS NULL OR record_count >= 0),
  features_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  validation_status TEXT NOT NULL DEFAULT 'pending'
    CHECK (validation_status IN ('pending', 'validated', 'rejected')),
  validation_notes TEXT,
  registered_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (name, version)
);

CREATE TRIGGER trg_datasets_updated_at
  BEFORE UPDATE ON public.datasets
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ---------------------------------------------------------------------------
-- 9. model_registry
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.model_registry (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  model_name TEXT NOT NULL,
  version TEXT NOT NULL,
  task_type TEXT NOT NULL
    CHECK (task_type IN ('fungal_risk', 'pest_risk', 'anomaly_detection', 'forecasting')),
  algorithm TEXT NOT NULL,
  dataset_id UUID REFERENCES public.datasets(id) ON DELETE SET NULL,
  artifact_path TEXT,
  metrics_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  feature_names_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  deployment_status TEXT NOT NULL DEFAULT 'candidate'
    CHECK (deployment_status IN ('candidate', 'validated', 'deployed', 'retired')),
  trained_at TIMESTAMPTZ,
  approved_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  deployed_at TIMESTAMPTZ,
  last_inference_at TIMESTAMPTZ,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (model_name, version)
);

CREATE INDEX IF NOT EXISTS idx_model_registry_status ON public.model_registry(task_type, deployment_status);

CREATE TRIGGER trg_model_registry_updated_at
  BEFORE UPDATE ON public.model_registry
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ---------------------------------------------------------------------------
-- 10. risk_assessments
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.risk_assessments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  storage_unit_id UUID NOT NULL REFERENCES public.storage_units(id) ON DELETE CASCADE,
  batch_id UUID NOT NULL REFERENCES public.grain_batches(id) ON DELETE CASCADE,
  reading_id UUID NOT NULL REFERENCES public.sensor_readings(id) ON DELETE CASCADE,
  model_id UUID REFERENCES public.model_registry(id) ON DELETE SET NULL,
  assessment_method TEXT NOT NULL,
  model_version TEXT NOT NULL,
  fungal_risk_level TEXT NOT NULL CHECK (fungal_risk_level IN ('Low', 'Moderate', 'High', 'Critical')),
  fungal_risk_score NUMERIC(5, 4) CHECK (fungal_risk_score IS NULL OR (fungal_risk_score >= 0 AND fungal_risk_score <= 1)),
  pest_risk_level TEXT NOT NULL CHECK (pest_risk_level IN ('Low', 'Moderate', 'High', 'Critical')),
  pest_risk_score NUMERIC(5, 4) CHECK (pest_risk_score IS NULL OR (pest_risk_score >= 0 AND pest_risk_score <= 1)),
  anomaly_detected BOOLEAN NOT NULL DEFAULT FALSE,
  contributing_factors_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  uncertainty_note TEXT NOT NULL DEFAULT 'Environmental indicators estimate potential risk only and do not confirm biological contamination or infestation.',
  assessed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_risk_assessments_batch_time ON public.risk_assessments(batch_id, assessed_at DESC);
CREATE INDEX IF NOT EXISTS idx_risk_assessments_unit_time ON public.risk_assessments(storage_unit_id, assessed_at DESC);

-- ---------------------------------------------------------------------------
-- 11. anomaly_records
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.anomaly_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  storage_unit_id UUID NOT NULL REFERENCES public.storage_units(id) ON DELETE CASCADE,
  batch_id UUID NOT NULL REFERENCES public.grain_batches(id) ON DELETE CASCADE,
  reading_id UUID NOT NULL REFERENCES public.sensor_readings(id) ON DELETE CASCADE,
  assessment_id UUID REFERENCES public.risk_assessments(id) ON DELETE SET NULL,
  anomaly_type TEXT NOT NULL,
  severity TEXT NOT NULL CHECK (severity IN ('Low', 'Moderate', 'High', 'Critical')),
  anomaly_score NUMERIC(8, 4),
  detector_name TEXT NOT NULL,
  details_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  detected_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_anomaly_batch_time ON public.anomaly_records(batch_id, detected_at DESC);

-- ---------------------------------------------------------------------------
-- 12. alerts
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.alerts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  storage_unit_id UUID NOT NULL REFERENCES public.storage_units(id) ON DELETE CASCADE,
  batch_id UUID NOT NULL REFERENCES public.grain_batches(id) ON DELETE CASCADE,
  reading_id UUID REFERENCES public.sensor_readings(id) ON DELETE SET NULL,
  assessment_id UUID REFERENCES public.risk_assessments(id) ON DELETE SET NULL,
  anomaly_id UUID REFERENCES public.anomaly_records(id) ON DELETE SET NULL,
  alert_type TEXT NOT NULL,
  severity TEXT NOT NULL CHECK (severity IN ('Low', 'Moderate', 'High', 'Critical')),
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  source TEXT NOT NULL CHECK (source IN ('simulated', 'manual', 'iot')),
  dedup_key TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'unread'
    CHECK (status IN ('unread', 'read', 'acknowledged', 'resolved')),
  acknowledged_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  acknowledged_at TIMESTAMPTZ,
  resolved_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  resolved_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_alerts_status_created ON public.alerts(status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_alerts_batch ON public.alerts(batch_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_alerts_dedup_active ON public.alerts(dedup_key)
  WHERE status IN ('unread', 'read', 'acknowledged');

CREATE TRIGGER trg_alerts_updated_at
  BEFORE UPDATE ON public.alerts
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ---------------------------------------------------------------------------
-- 13. recommendations
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.recommendations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  storage_unit_id UUID NOT NULL REFERENCES public.storage_units(id) ON DELETE CASCADE,
  batch_id UUID NOT NULL REFERENCES public.grain_batches(id) ON DELETE CASCADE,
  assessment_id UUID REFERENCES public.risk_assessments(id) ON DELETE SET NULL,
  alert_id UUID REFERENCES public.alerts(id) ON DELETE SET NULL,
  priority TEXT NOT NULL CHECK (priority IN ('Low', 'Moderate', 'High', 'Critical')),
  action_title TEXT NOT NULL,
  action_details TEXT NOT NULL,
  rationale TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_recommendations_batch_time ON public.recommendations(batch_id, created_at DESC);

-- ---------------------------------------------------------------------------
-- 14. system_settings (Crop-specific risk configs & platform settings)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.system_settings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  setting_key TEXT NOT NULL UNIQUE,
  category TEXT NOT NULL CHECK (category IN ('risk_threshold', 'simulator', 'platform')),
  value_json JSONB NOT NULL,
  description TEXT,
  version INTEGER NOT NULL DEFAULT 1,
  updated_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER trg_system_settings_updated_at
  BEFORE UPDATE ON public.system_settings
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ---------------------------------------------------------------------------
-- 15. audit_logs
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  actor_role TEXT,
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT,
  details_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_created ON public.audit_logs(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_actor ON public.audit_logs(actor_id);
