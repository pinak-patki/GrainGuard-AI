-- GrainGuard AI — Migration 005: Register Real Trained Datasets & Deployed ML Models
-- Values match backend/app/ml/artifacts/model_evaluation_report.json exactly.

INSERT INTO public.datasets (name, version, source_name, source_url, description, record_count, features_json, validation_status, validation_notes)
VALUES
  (
    'USDA ADC 28264451 Stored Wheat Microclimate',
    'v1',
    'USDA Agricultural Data Commons (CC0)',
    'https://doi.org/10.15482/USDA.ADC/28264451.v1',
    'Abiotic microclimate monitoring (temperature, RH, variability, exposure stage) across Aspergillus flavus, Sitophilus oryzae, co-infestation, and clean wheat controls.',
    1250,
    '["temp", "rh", "tempsd", "rhsd", "period_idx"]'::jsonb,
    'validated',
    'Deduplicated 3 rows; grouped by 20 independent replicates (treatment x rep) to prevent data leakage.'
  ),
  (
    'USDA ADC 31048804 Grain Silo Aeration & Rice Weevil',
    'v1',
    'USDA Agricultural Data Commons (CC0)',
    'https://doi.org/10.15482/USDA.ADC/31048804.v1',
    'Multi-year (2004-2023) daily grain temperature and Sitophilus oryzae adult density trajectories across 4 Middle East climates.',
    29800,
    '["grain_temp_c", "temp_rolling_7d", "temp_delta", "exposure_days"]'::jsonb,
    'validated',
    'Split strictly by future years (>=2021) and unseen climate site (SA_Nejran) to prevent temporal/spatial leakage.'
  ),
  (
    'Figshare 30265084 Stored Maize Mycotoxigenic Fungi',
    'v1',
    'Figshare Scientific Repository',
    'https://doi.org/10.6084/m9.figshare.30265084.v1',
    'Experimental fungal incidence and aflatoxin measurements across 12%, 15%, and 18% grain moisture over 10-90 days.',
    360,
    '["Humedad_(%)", "Incidencia_(%)_90_dias", "Aflatoxinas_(ppm)"]'::jsonb,
    'validated',
    'Used as empirical agronomic reference validating moisture escalation thresholds.'
  )
ON CONFLICT (name, version) DO NOTHING;

INSERT INTO public.model_registry (model_name, version, task_type, algorithm, dataset_id, artifact_path, metrics_json, feature_names_json, deployment_status, trained_at, deployed_at, notes)
VALUES
  (
    'fungal_microclimate_classifier',
    '1.0.0',
    'fungal_risk',
    'logistic_regression',
    (SELECT id FROM public.datasets WHERE name = 'USDA ADC 28264451 Stored Wheat Microclimate' AND version = 'v1' LIMIT 1),
    'fungal_risk_model_v1.joblib',
    '{"accuracy": 0.9742, "precision": 0.8857, "recall": 1.0, "f1_score": 0.9394, "roc_auc": 0.9992, "cv_roc_auc": 0.8757, "support": 310}'::jsonb,
    '["temp", "rh", "tempsd", "rhsd", "period_idx"]'::jsonb,
    'deployed',
    '2026-12-08T12:24:53Z',
    '2026-12-08T12:24:53Z',
    'Evaluated on held-out experimental replicates via GroupShuffleSplit; combined at inference with grain-specific moisture thresholds.'
  ),
  (
    'pest_environmental_risk_classifier',
    '1.0.0',
    'pest_risk',
    'random_forest',
    (SELECT id FROM public.datasets WHERE name = 'USDA ADC 31048804 Grain Silo Aeration & Rice Weevil' AND version = 'v1' LIMIT 1),
    'pest_risk_model_v1.joblib',
    '{"accuracy": 0.6701, "precision": 0.5241, "recall": 0.9454, "f1_score": 0.6744, "roc_auc": 0.7904, "val_roc_auc": 0.9014, "support": 10804}'::jsonb,
    '["grain_temp_c", "temp_rolling_7d", "temp_delta", "exposure_days"]'::jsonb,
    'deployed',
    '2026-12-08T12:24:53Z',
    '2026-12-08T12:24:53Z',
    'High-recall thermal suitability screening on unseen years (>=2021) and unseen site SA_Nejran. Estimates potential risk only.'
  ),
  (
    'grain_temp_short_horizon_forecaster',
    '1.0.0',
    'forecasting',
    'ridge',
    (SELECT id FROM public.datasets WHERE name = 'USDA ADC 31048804 Grain Silo Aeration & Rice Weevil' AND version = 'v1' LIMIT 1),
    'temp_forecast_model_v1.joblib',
    '{"mae_c": 0.565, "rmse_c": 0.9539, "support": 10746}'::jsonb,
    '["grain_temp_c", "temp_rolling_7d", "temp_delta", "exposure_days"]'::jsonb,
    'deployed',
    '2026-12-08T12:24:53Z',
    '2026-12-08T12:24:53Z',
    'Short-horizon grain temperature forecast evaluated on unseen years and unseen site.'
  ),
  (
    'multivariate_environmental_anomaly_detector',
    '1.0.0',
    'anomaly_detection',
    'isolation_forest',
    (SELECT id FROM public.datasets WHERE name = 'USDA ADC 28264451 Stored Wheat Microclimate' AND version = 'v1' LIMIT 1),
    'anomaly_detector_v1.joblib',
    '{"normal_false_alarm_rate": 0.0156, "stressed_detection_rate_proxy": 0.9968}'::jsonb,
    '["temperature_c", "relative_humidity_pct", "grain_moisture_pct", "co2_ppm"]'::jsonb,
    'deployed',
    '2026-12-08T12:24:53Z',
    '2026-12-08T12:24:53Z',
    'Fit strictly on clean CTRL baseline observations paired with temporal delta rules.'
  )
ON CONFLICT (model_name, version) DO NOTHING;
