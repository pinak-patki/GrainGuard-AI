"""Pydantic schemas for ML Risk Assessments, Anomalies, and Model Metadata (Modules 7 & 8)."""

from datetime import datetime
from typing import Any, Dict, List, Literal, Optional
from pydantic import BaseModel, Field

RiskLevel = Literal["Low", "Moderate", "High", "Critical"]


class ContributingFactor(BaseModel):
    factor: str
    value: float | str
    threshold: Optional[float | str] = None
    impact: str
    explanation: str


class AnomalyRecordResponse(BaseModel):
    id: str
    storage_unit_id: str
    batch_id: str
    reading_id: str
    assessment_id: Optional[str] = None
    anomaly_type: str
    severity: RiskLevel
    anomaly_score: Optional[float] = None
    detector_name: str
    details_json: Dict[str, Any] = Field(default_factory=dict)
    detected_at: datetime


class RiskAssessmentResponse(BaseModel):
    id: str
    storage_unit_id: str
    batch_id: str
    reading_id: str
    model_id: Optional[str] = None
    assessment_method: str
    model_version: str
    fungal_risk_level: RiskLevel
    fungal_risk_score: Optional[float] = None
    pest_risk_level: RiskLevel
    pest_risk_score: Optional[float] = None
    anomaly_detected: bool
    contributing_factors_json: List[Dict[str, Any]] = Field(default_factory=list)
    uncertainty_note: str
    assessed_at: datetime
    reading_source: Optional[str] = None
    storage_unit_name: Optional[str] = None
    batch_code: Optional[str] = None
    grain_type: Optional[str] = None
    reading_snapshot: Optional[Dict[str, Any]] = None
    anomalies: List[AnomalyRecordResponse] = Field(default_factory=list)
