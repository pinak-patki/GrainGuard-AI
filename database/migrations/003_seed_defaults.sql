-- GrainGuard AI — Migration 003: Default Simulator & Agronomic Risk Configurations
-- Run this third in Supabase Dashboard -> SQL Editor

INSERT INTO public.simulation_configs (scenario_key, display_name, description, default_interval_sec, parameters_json)
VALUES
  (
    'normal_storage',
    'Normal Hermetic Storage',
    'Stable low-moisture hermetic storage with gradual O2 depletion and mild CO2 stabilization.',
    5,
    '{"target_temp_c": 22.0, "target_rh_pct": 55.0, "target_moisture_pct": 12.2, "co2_baseline_ppm": 650.0, "o2_baseline_pct": 18.5}'::jsonb
  ),
  (
    'increasing_moisture',
    'Increasing Moisture Ingress',
    'Gradual rise in grain moisture and interstitial relative humidity indicating potential moisture ingress.',
    5,
    '{"moisture_drift_per_tick": 0.18, "rh_drift_per_tick": 0.75}'::jsonb
  ),
  (
    'temperature_spike',
    'Localized Temperature Spike',
    'Rapid ambient or biological hotspot heating event inside the grain mass.',
    5,
    '{"temp_spike_rate": 0.65, "peak_temp_c": 39.5}'::jsonb
  ),
  (
    'fungal_risk',
    'Fungal-Risk Environmental Conditions',
    'Sustained warm temperature (>26 C), high relative humidity (>72%), and elevated moisture (>14.5%) favorable to mold growth.',
    5,
    '{"target_temp_c": 31.0, "target_rh_pct": 79.0, "target_moisture_pct": 16.5, "co2_rise_rate": 85.0}'::jsonb
  ),
  (
    'pest_activity',
    'Possible Pest-Activity Indicators',
    'Elevated CO2 respiration combined with localized warmth and moderate moisture consistent with metabolic activity.',
    5,
    '{"target_temp_c": 30.5, "co2_rise_rate": 140.0, "o2_drop_rate": 0.15}'::jsonb
  ),
  (
    'hermetic_seal_failure',
    'Hermetic Seal Failure',
    'Loss of anaerobic seal causing oxygen rebound toward ~20.9% and humidity equilibration with outside air.',
    5,
    '{"o2_recovery_rate": 0.45, "rh_drift_per_tick": 0.65}'::jsonb
  )
ON CONFLICT (scenario_key) DO NOTHING;

-- Baseline safe-storage reference thresholds (editable by Platform Admin with audit logging)
INSERT INTO public.system_settings (setting_key, category, value_json, description, version)
VALUES
  (
    'risk_thresholds_wheat',
    'risk_threshold',
    '{"grain_type": "wheat", "safe_moisture_max_pct": 13.0, "warning_moisture_pct": 14.5, "critical_moisture_pct": 16.0, "safe_rh_max_pct": 65.0, "warning_rh_pct": 72.0, "safe_temp_max_c": 25.0, "warning_temp_c": 30.0}'::jsonb,
    'Reference safe storage moisture/RH/temperature thresholds for wheat.',
    1
  ),
  (
    'risk_thresholds_rice',
    'risk_threshold',
    '{"grain_type": "rice", "safe_moisture_max_pct": 13.0, "warning_moisture_pct": 14.0, "critical_moisture_pct": 15.5, "safe_rh_max_pct": 65.0, "warning_rh_pct": 72.0, "safe_temp_max_c": 25.0, "warning_temp_c": 30.0}'::jsonb,
    'Reference safe storage moisture/RH/temperature thresholds for paddy/rice.',
    1
  ),
  (
    'risk_thresholds_maize',
    'risk_threshold',
    '{"grain_type": "maize", "safe_moisture_max_pct": 13.5, "warning_moisture_pct": 15.0, "critical_moisture_pct": 16.5, "safe_rh_max_pct": 65.0, "warning_rh_pct": 72.0, "safe_temp_max_c": 25.0, "warning_temp_c": 30.0}'::jsonb,
    'Reference safe storage moisture/RH/temperature thresholds for maize.',
    1
  ),
  (
    'risk_thresholds_default',
    'risk_threshold',
    '{"grain_type": "default", "safe_moisture_max_pct": 13.0, "warning_moisture_pct": 14.5, "critical_moisture_pct": 16.0, "safe_rh_max_pct": 65.0, "warning_rh_pct": 72.0, "safe_temp_max_c": 25.0, "warning_temp_c": 30.0}'::jsonb,
    'Fallback reference storage thresholds for other grain types.',
    1
  )
ON CONFLICT (setting_key) DO NOTHING;
