"""Pydantic schemas for Alerts and Contextual Recommendations (Modules 9 & 10)."""

from datetime import datetime
from typing import List, Literal, Optional
from pydantic import BaseModel

AlertStatus = Literal["unread", "read", "acknowledged", "resolved"]
AlertSeverity = Literal["Low", "Moderate", "High", "Critical"]
ReadingSource = Literal["simulated", "manual", "iot"]


class RecommendationResponse(BaseModel):
    id: str
    storage_unit_id: str
    batch_id: str
    assessment_id: Optional[str] = None
    alert_id: Optional[str] = None
    priority: AlertSeverity
    action_title: str
    action_details: str
    rationale: str
    created_at: datetime
    storage_unit_name: Optional[str] = None
    batch_code: Optional[str] = None


class AlertResponse(BaseModel):
    id: str
    storage_unit_id: str
    batch_id: str
    reading_id: Optional[str] = None
    assessment_id: Optional[str] = None
    anomaly_id: Optional[str] = None
    alert_type: str
    severity: AlertSeverity
    title: str
    message: str
    source: ReadingSource
    dedup_key: str
    status: AlertStatus
    acknowledged_by: Optional[str] = None
    acknowledged_at: Optional[datetime] = None
    resolved_by: Optional[str] = None
    resolved_at: Optional[datetime] = None
    created_at: datetime
    updated_at: Optional[datetime] = None
    storage_unit_name: Optional[str] = None
    batch_code: Optional[str] = None
    recommendations: List[RecommendationResponse] = []


class AlertSummaryCounts(BaseModel):
    total: int
    unread: int
    acknowledged: int
    resolved: int
    critical_open: int
    high_open: int
