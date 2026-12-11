"""Pydantic schemas for Storage Units (Module 3)."""

from datetime import datetime
from typing import List, Literal, Optional
from pydantic import BaseModel, Field

StorageType = Literal["silo", "warehouse_bay", "hermetic_bag", "bin", "other"]
StorageStatus = Literal["active", "archived", "maintenance"]


class StorageUnitCreate(BaseModel):
    """Payload to create a new storage unit."""

    name: str = Field(..., min_length=2, max_length=120)
    code: Optional[str] = Field(default=None, max_length=40)
    storage_type: StorageType
    is_hermetic: bool = True
    capacity_kg: float = Field(..., gt=0, le=100_000_000)
    location: str = Field(default="", max_length=200)
    notes: Optional[str] = Field(default=None, max_length=1000)


class StorageUnitUpdate(BaseModel):
    """Payload to update an existing storage unit."""

    name: Optional[str] = Field(default=None, min_length=2, max_length=120)
    code: Optional[str] = Field(default=None, max_length=40)
    storage_type: Optional[StorageType] = None
    is_hermetic: Optional[bool] = None
    capacity_kg: Optional[float] = Field(default=None, gt=0, le=100_000_000)
    location: Optional[str] = Field(default=None, max_length=200)
    status: Optional[StorageStatus] = None
    notes: Optional[str] = Field(default=None, max_length=1000)


class StorageUnitResponse(BaseModel):
    """Storage unit representation with computed batch utilization."""

    id: str
    owner_id: str
    organization_id: Optional[str] = None
    name: str
    code: Optional[str] = None
    storage_type: StorageType
    is_hermetic: bool
    capacity_kg: float
    location: str
    status: StorageStatus
    notes: Optional[str] = None
    active_batches_count: int = 0
    utilized_kg: float = 0.0
    utilization_pct: float = 0.0
    latest_risk_level: Optional[str] = None
    created_at: Optional[datetime] = None
    updated_at: Optional[datetime] = None


class StorageUnitListResponse(BaseModel):
    items: List[StorageUnitResponse]
    total: int
