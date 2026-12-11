export type StorageType = "silo" | "warehouse_bay" | "hermetic_bag" | "bin" | "other";
export type StorageStatus = "active" | "archived" | "maintenance";

export interface StorageUnit {
  id: string;
  owner_id: string;
  organization_id?: string | null;
  name: string;
  code?: string | null;
  storage_type: StorageType;
  is_hermetic: boolean;
  capacity_kg: number;
  location: string;
  status: StorageStatus;
  notes?: string | null;
  active_batches_count: number;
  utilized_kg: number;
  utilization_pct: number;
  latest_risk_level?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
}

export interface StorageUnitCreatePayload {
  name: string;
  code?: string;
  storage_type: StorageType;
  is_hermetic: boolean;
  capacity_kg: number;
  location: string;
  notes?: string;
}

export interface StorageUnitUpdatePayload {
  name?: string;
  code?: string;
  storage_type?: StorageType;
  is_hermetic?: boolean;
  capacity_kg?: number;
  location?: string;
  status?: StorageStatus;
  notes?: string;
}

export type GrainType =
  | "wheat"
  | "rice"
  | "maize"
  | "barley"
  | "sorghum"
  | "soybean"
  | "other";
export type BatchStatus = "active" | "dispatched" | "quarantined" | "archived";

export interface GrainBatch {
  id: string;
  storage_unit_id: string;
  storage_unit_name?: string | null;
  created_by: string;
  batch_code: string;
  grain_type: GrainType;
  variety?: string | null;
  quantity_kg: number;
  storage_date: string;
  initial_moisture_pct?: number | null;
  status: BatchStatus;
  notes?: string | null;
  risk_thresholds: Record<string, number | string>;
  latest_reading?: Record<string, unknown> | null;
  latest_assessment?: Record<string, unknown> | null;
  created_at?: string | null;
  updated_at?: string | null;
}

export interface GrainBatchCreatePayload {
  storage_unit_id: string;
  batch_code: string;
  grain_type: GrainType;
  variety?: string;
  quantity_kg: number;
  storage_date: string;
  initial_moisture_pct?: number;
  notes?: string;
}

export interface GrainBatchUpdatePayload {
  storage_unit_id?: string;
  batch_code?: string;
  grain_type?: GrainType;
  variety?: string;
  quantity_kg?: number;
  storage_date?: string;
  initial_moisture_pct?: number;
  status?: BatchStatus;
  notes?: string;
}

export interface BatchHistory {
  batch: GrainBatch;
  readings: Record<string, unknown>[];
  assessments: Record<string, unknown>[];
  alerts: Record<string, unknown>[];
}

export interface DashboardTrendPoint {
  recorded_at: string;
  storage_unit_name: string;
  batch_code: string;
  source: string;
  temperature_c: number;
  grain_moisture_pct: number;
  relative_humidity_pct: number;
  co2_ppm: number;
}

export interface DashboardReadingItem {
  id: string;
  storage_unit_id: string;
  storage_unit_name: string;
  batch_id: string;
  batch_code: string;
  source: string;
  temperature_c: number;
  relative_humidity_pct: number;
  grain_moisture_pct: number;
  co2_ppm: number;
  oxygen_pct?: number | null;
  recorded_at: string;
}

export interface DashboardAlertItem {
  id: string;
  storage_unit_id: string;
  batch_id: string;
  severity: string;
  title: string;
  message: string;
  source: string;
  status: string;
  created_at: string;
}

export interface DashboardSummary {
  total_storage_units: number;
  total_grain_batches: number;
  healthy_storage_units: number;
  attention_storage_units: number;
  high_risk_storage_units: number;
  open_alerts_count: number;
  recent_alerts: DashboardAlertItem[];
  latest_readings: DashboardReadingItem[];
  environmental_trends: DashboardTrendPoint[];
  risk_distribution: { level: string; count: number }[];
  recent_activity: {
    id: string;
    event_type: string;
    title: string;
    subtitle: string;
    timestamp: string;
  }[];
}

export type ReadingSource = "simulated" | "manual" | "iot";

export interface SensorReading {
  id: string;
  storage_unit_id: string;
  batch_id: string;
  source: ReadingSource;
  simulation_session_id?: string | null;
  submitted_by?: string | null;
  device_id?: string | null;
  temperature_c: number;
  relative_humidity_pct: number;
  grain_moisture_pct: number;
  co2_ppm: number;
  oxygen_pct?: number | null;
  recorded_at: string;
  metadata_json: Record<string, unknown>;
}

export interface ManualReadingPayload {
  storage_unit_id: string;
  batch_id: string;
  temperature_c: number;
  relative_humidity_pct: number;
  grain_moisture_pct: number;
  co2_ppm: number;
  oxygen_pct?: number;
  notes?: string;
}

export type ScenarioKey =
  | "normal_storage"
  | "increasing_moisture"
  | "temperature_spike"
  | "fungal_risk"
  | "pest_activity"
  | "hermetic_seal_failure";

export interface SimulationScenario {
  key: ScenarioKey;
  display_name: string;
  description: string;
  default_interval_sec: number;
  is_enabled: boolean;
}

export interface SimulationSession {
  id: string;
  config_id: string;
  storage_unit_id: string;
  batch_id: string;
  started_by: string;
  scenario_key: ScenarioKey;
  interval_sec: number;
  status: "running" | "paused" | "stopped" | "completed" | "error";
  tick_count: number;
  max_ticks: number;
  state_json: Record<string, number>;
  started_at: string;
  last_tick_at?: string | null;
  stopped_at?: string | null;
}

export interface SimulationStartPayload {
  storage_unit_id: string;
  batch_id: string;
  scenario_key: ScenarioKey;
  interval_sec: number;
  max_ticks: number;
}

export type RiskLevel = "Low" | "Moderate" | "High" | "Critical";

export interface AnomalyRecord {
  id: string;
  anomaly_type: string;
  severity: RiskLevel;
  anomaly_score?: number | null;
  detector_name: string;
  details_json: Record<string, unknown>;
  detected_at: string;
}

export interface ContributingFactor {
  factor: string;
  value: number | string;
  threshold?: number | string | null;
  impact: string;
  explanation: string;
}

export interface RiskAssessment {
  id: string;
  storage_unit_id: string;
  batch_id: string;
  reading_id: string;
  assessment_method: string;
  model_version: string;
  fungal_risk_level: RiskLevel;
  fungal_risk_score?: number | null;
  pest_risk_level: RiskLevel;
  pest_risk_score?: number | null;
  anomaly_detected: boolean;
  contributing_factors_json: ContributingFactor[];
  uncertainty_note: string;
  assessed_at: string;
  reading_source?: string | null;
  storage_unit_name?: string | null;
  batch_code?: string | null;
  grain_type?: string | null;
  reading_snapshot?: Record<string, unknown> | null;
  anomalies: AnomalyRecord[];
}

export type AlertStatus = "unread" | "read" | "acknowledged" | "resolved";

export interface RecommendationRecord {
  id: string;
  storage_unit_id: string;
  batch_id: string;
  assessment_id?: string | null;
  alert_id?: string | null;
  priority: RiskLevel;
  action_title: string;
  action_details: string;
  rationale: string;
  created_at: string;
  storage_unit_name?: string | null;
  batch_code?: string | null;
}

export interface AlertRecord {
  id: string;
  storage_unit_id: string;
  batch_id: string;
  reading_id?: string | null;
  assessment_id?: string | null;
  anomaly_id?: string | null;
  alert_type: string;
  severity: RiskLevel;
  title: string;
  message: string;
  source: ReadingSource;
  dedup_key: string;
  status: AlertStatus;
  acknowledged_by?: string | null;
  acknowledged_at?: string | null;
  resolved_by?: string | null;
  resolved_at?: string | null;
  created_at: string;
  storage_unit_name?: string | null;
  batch_code?: string | null;
  recommendations: RecommendationRecord[];
}

export interface AlertCounts {
  total: number;
  unread: number;
  acknowledged: number;
  resolved: number;
  critical_open: number;
  high_open: number;
}

export interface AnalyticsOverview {
  summary: {
    total_readings: number;
    simulated_readings: number;
    manual_readings: number;
    iot_readings: number;
    total_assessments: number;
    total_anomalies: number;
    total_alerts: number;
    open_alerts: number;
    avg_temperature_c?: number | null;
    max_temperature_c?: number | null;
    avg_moisture_pct?: number | null;
    max_moisture_pct?: number | null;
    avg_humidity_pct?: number | null;
    avg_co2_ppm?: number | null;
    max_co2_ppm?: number | null;
  };
  time_series: {
    recorded_at: string;
    storage_unit_id: string;
    storage_unit_name: string;
    batch_id: string;
    batch_code: string;
    source: string;
    temperature_c: number;
    grain_moisture_pct: number;
    relative_humidity_pct: number;
    co2_ppm: number;
    fungal_risk_score?: number | null;
    fungal_risk_level?: string | null;
    pest_risk_score?: number | null;
    pest_risk_level?: string | null;
    anomaly_detected: boolean;
  }[];
  storage_comparisons: {
    storage_unit_id: string;
    storage_unit_name: string;
    storage_type: string;
    is_hermetic: boolean;
    active_batches_count: number;
    readings_count: number;
    avg_temp_c?: number | null;
    max_moisture_pct?: number | null;
    max_co2_ppm?: number | null;
    latest_fungal_risk?: string | null;
    latest_pest_risk?: string | null;
    open_alerts_count: number;
  }[];
  risk_level_counts: Record<string, number>;
  alert_severity_counts: Record<string, number>;
  model_versions_used: string[];
}

export interface AssistantChatResponse {
  answer: string;
  provider: string;
  model: string;
  llm_configured: boolean;
  context_summary: {
    authorized_units: number;
    authorized_batches: number;
    recent_readings_used: number;
    simulated_readings_in_context: number;
    manual_readings_in_context: number;
    open_alerts_in_context: number;
    assessments_in_context: number;
  };
  generated_at: string;
}
