"""Pydantic schemas for the Main Dashboard (Module 2)."""

from datetime import datetime
from typing import List, Optional
from pydantic import BaseModel, Field


class DashboardTrendPoint(BaseModel):
    """Single timestamped environmental point for trend charts."""

    recorded_at: datetime
    storage_unit_name: str
    batch_code: str
    source: str
    temperature_c: float
    grain_moisture_pct: float
    relative_humidity_pct: float
    co2_ppm: float


class DashboardReadingItem(BaseModel):
    id: str
    storage_unit_id: str
    storage_unit_name: str
    batch_id: str
    batch_code: str
    source: str
    temperature_c: float
    relative_humidity_pct: float
    grain_moisture_pct: float
    co2_ppm: float
    oxygen_pct: Optional[float] = None
    recorded_at: datetime


class DashboardAlertItem(BaseModel):
    id: str
    storage_unit_id: str
    batch_id: str
    severity: str
    title: str
    message: str
    source: str
    status: str
    created_at: datetime


class RiskDistributionItem(BaseModel):
    level: str
    count: int


class ActivityItem(BaseModel):
    id: str
    event_type: str
    title: str
    subtitle: str
    timestamp: datetime


class DashboardSummaryResponse(BaseModel):
    """Aggregated backend-driven summary for the main dashboard."""

    total_storage_units: int = 0
    total_grain_batches: int = 0
    healthy_storage_units: int = 0
    attention_storage_units: int = 0
    high_risk_storage_units: int = 0
    open_alerts_count: int = 0
    recent_alerts: List[DashboardAlertItem] = Field(default_factory=list)
    latest_readings: List[DashboardReadingItem] = Field(default_factory=list)
    environmental_trends: List[DashboardTrendPoint] = Field(default_factory=list)
    risk_distribution: List[RiskDistributionItem] = Field(default_factory=list)
    recent_activity: List[ActivityItem] = Field(default_factory=list)
