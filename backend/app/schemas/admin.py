"""Pydantic schemas for Platform Admin Panel (Module 13)."""

from datetime import datetime
from typing import Any, Dict, List, Literal, Optional
from pydantic import BaseModel, Field

from app.schemas.auth import UserRole


class AdminDashboardOverview(BaseModel):
    total_users: int = 0
    active_users: int = 0
    total_organizations: int = 0
    total_storage_units: int = 0
    total_grain_batches: int = 0
    total_alerts: int = 0
    unresolved_alerts: int = 0
    critical_unresolved_alerts: int = 0
    running_simulations: int = 0
    total_simulations: int = 0
    deployed_models_count: int = 0
    validated_datasets_count: int = 0
    system_status: str = "healthy"


class AdminUserUpdateRequest(BaseModel):
    role: Optional[UserRole] = None
    is_active: Optional[bool] = None
    organization_id: Optional[str] = None


class AdminSimulatorConfigUpdate(BaseModel):
    is_enabled: Optional[bool] = None
    default_interval_sec: Optional[int] = Field(default=None, ge=3, le=300)


class AdminRiskConfigUpdate(BaseModel):
    value_json: Dict[str, Any]
    description: Optional[str] = Field(default=None, max_length=500)


class AdminDatasetCreate(BaseModel):
    name: str = Field(..., min_length=2, max_length=200)
    version: str = Field(..., min_length=1, max_length=40)
    source_name: str = Field(..., min_length=2, max_length=200)
    source_url: Optional[str] = Field(default=None, max_length=500)
    description: Optional[str] = Field(default=None, max_length=1000)
    record_count: Optional[int] = Field(default=None, ge=0)
    features_json: List[str] = Field(default_factory=list)


class AdminDatasetValidateRequest(BaseModel):
    validation_status: Literal["validated", "rejected"]
    validation_notes: Optional[str] = Field(default=None, max_length=500)


class AdminModelRegisterRequest(BaseModel):
    model_name: str = Field(..., min_length=2, max_length=120)
    version: str = Field(..., min_length=1, max_length=40)
    task_type: Literal["fungal_risk", "pest_risk", "anomaly_detection", "forecasting"]
    algorithm: str = Field(..., min_length=2, max_length=80)
    dataset_id: str
    artifact_path: Optional[str] = None
    metrics_json: Dict[str, Any] = Field(default_factory=dict)
    feature_names_json: List[str] = Field(default_factory=list)
    notes: Optional[str] = Field(default=None, max_length=1000)
