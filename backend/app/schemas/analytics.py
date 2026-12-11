"""Pydantic schemas for Historical Analytics & CSV/PDF Reports (Module 12)."""

from datetime import datetime
from typing import Dict, List, Optional
from pydantic import BaseModel, Field


class AnalyticsSummaryStats(BaseModel):
    total_readings: int = 0
    simulated_readings: int = 0
    manual_readings: int = 0
    iot_readings: int = 0
    total_assessments: int = 0
    total_anomalies: int = 0
    total_alerts: int = 0
    open_alerts: int = 0
    avg_temperature_c: Optional[float] = None
    max_temperature_c: Optional[float] = None
    avg_moisture_pct: Optional[float] = None
    max_moisture_pct: Optional[float] = None
    avg_humidity_pct: Optional[float] = None
    avg_co2_ppm: Optional[float] = None
    max_co2_ppm: Optional[float] = None


class AnalyticsTimePoint(BaseModel):
    recorded_at: datetime
    storage_unit_id: str
    storage_unit_name: str
    batch_id: str
    batch_code: str
    source: str
    temperature_c: float
    grain_moisture_pct: float
    relative_humidity_pct: float
    co2_ppm: float
    fungal_risk_score: Optional[float] = None
    fungal_risk_level: Optional[str] = None
    pest_risk_score: Optional[float] = None
    pest_risk_level: Optional[str] = None
    anomaly_detected: bool = False


class StorageUnitComparisonItem(BaseModel):
    storage_unit_id: str
    storage_unit_name: str
    storage_type: str
    is_hermetic: bool
    active_batches_count: int
    readings_count: int
    avg_temp_c: Optional[float] = None
    max_moisture_pct: Optional[float] = None
    max_co2_ppm: Optional[float] = None
    latest_fungal_risk: Optional[str] = None
    latest_pest_risk: Optional[str] = None
    open_alerts_count: int = 0


class AnalyticsOverviewResponse(BaseModel):
    summary: AnalyticsSummaryStats
    time_series: List[AnalyticsTimePoint] = Field(default_factory=list)
    storage_comparisons: List[StorageUnitComparisonItem] = Field(default_factory=list)
    risk_level_counts: Dict[str, int] = Field(default_factory=dict)
    alert_severity_counts: Dict[str, int] = Field(default_factory=dict)
    model_versions_used: List[str] = Field(default_factory=list)
