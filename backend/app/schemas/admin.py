"""Pydantic schemas for Platform Admin & Organization Management (Module 13)."""

from typing import Any, Dict, List, Literal, Optional
from pydantic import BaseModel, Field, field_validator

from app.schemas.auth import UserRole


class ServiceHealthItem(BaseModel):
    status: Literal["healthy", "degraded", "unavailable", "unknown"]
    detail: str
    latency_ms: Optional[float] = None


class AdminDashboardOverview(BaseModel):
    total_users: int = 0
    active_users: int = 0
    total_organizations: int = 0
    active_organizations: int = 0
    total_storage_units: int = 0
    total_grain_batches: int = 0
    total_alerts: int = 0
    unresolved_alerts: int = 0
    critical_unresolved_alerts: int = 0
    running_simulations: int = 0
    stopped_simulations: int = 0
    failed_simulations: int = 0
    total_simulations: int = 0
    deployed_models_count: int = 0
    validated_datasets_count: int = 0
    system_status: Literal["healthy", "degraded", "unavailable", "unknown"] = "unknown"
    checked_at_utc: Optional[str] = None
    services: Dict[str, ServiceHealthItem] = Field(default_factory=dict)


class AdminOrganizationCreate(BaseModel):
    name: str = Field(..., min_length=2, max_length=160)
    region: Optional[str] = Field(default=None, max_length=120)
    contact_email: str = Field(..., min_length=5, max_length=254)

    @field_validator("name")
    @classmethod
    def clean_name(cls, v: str) -> str:
        val = v.strip()
        if len(val) < 2:
            raise ValueError("Organization name must be at least 2 characters.")
        return val

    @field_validator("contact_email")
    @classmethod
    def clean_email(cls, v: str) -> str:
        val = v.strip().lower()
        if "@" not in val or "." not in val.split("@", 1)[-1]:
            raise ValueError("Please provide a valid contact email address.")
        return val


class AdminOrganizationUpdate(BaseModel):
    name: Optional[str] = Field(default=None, min_length=2, max_length=160)
    region: Optional[str] = Field(default=None, max_length=120)
    contact_email: Optional[str] = Field(default=None, min_length=5, max_length=254)
    is_active: Optional[bool] = None

    @field_validator("contact_email")
    @classmethod
    def clean_optional_email(cls, v: Optional[str]) -> Optional[str]:
        if v is None:
            return None
        val = v.strip().lower()
        if "@" not in val or "." not in val.split("@", 1)[-1]:
            raise ValueError("Please provide a valid contact email address.")
        return val


class AdminUserUpdateRequest(BaseModel):
    role: Optional[UserRole] = None
    is_active: Optional[bool] = None
    organization_id: Optional[str] = None


class OrgMemberCreateRequest(BaseModel):
    full_name: str = Field(..., min_length=2, max_length=120)
    email: str = Field(..., min_length=5, max_length=254)
    password: str = Field(..., min_length=8, max_length=128)
    organization_id: Optional[str] = None

    @field_validator("email")
    @classmethod
    def clean_email(cls, v: str) -> str:
        val = v.strip().lower()
        if "@" not in val or "." not in val.split("@", 1)[-1]:
            raise ValueError("Please provide a valid email address.")
        return val


class OrgMemberUpdateRequest(BaseModel):
    role: Optional[UserRole] = None
    is_active: Optional[bool] = None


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
