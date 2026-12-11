"""Pydantic schemas for Grain Batches (Module 4)."""

from datetime import date, datetime
from typing import Any, Dict, List, Literal, Optional
from pydantic import BaseModel, Field

GrainType = Literal[
    "wheat", "rice", "maize", "barley", "sorghum", "soybean", "other"
]
BatchStatus = Literal["active", "dispatched", "quarantined", "archived"]


class GrainBatchCreate(BaseModel):
    """Payload to register a grain batch inside an authorized storage unit."""

    storage_unit_id: str
    batch_code: str = Field(..., min_length=2, max_length=60)
    grain_type: GrainType
    variety: Optional[str] = Field(default=None, max_length=80)
    quantity_kg: float = Field(..., gt=0, le=100_000_000)
    storage_date: date
    initial_moisture_pct: Optional[float] = Field(default=None, ge=0, le=100)
    notes: Optional[str] = Field(default=None, max_length=1000)


class GrainBatchUpdate(BaseModel):
    """Payload to update grain batch metadata or status."""

    storage_unit_id: Optional[str] = None
    batch_code: Optional[str] = Field(default=None, min_length=2, max_length=60)
    grain_type: Optional[GrainType] = None
    variety: Optional[str] = Field(default=None, max_length=80)
    quantity_kg: Optional[float] = Field(default=None, gt=0, le=100_000_000)
    storage_date: Optional[date] = None
    initial_moisture_pct: Optional[float] = Field(default=None, ge=0, le=100)
    status: Optional[BatchStatus] = None
    notes: Optional[str] = Field(default=None, max_length=1000)


class GrainBatchResponse(BaseModel):
    """Grain batch response enriched with storage unit context and thresholds."""

    id: str
    storage_unit_id: str
    storage_unit_name: Optional[str] = None
    created_by: str
    batch_code: str
    grain_type: GrainType
    variety: Optional[str] = None
    quantity_kg: float
    storage_date: date
    initial_moisture_pct: Optional[float] = None
    status: BatchStatus
    notes: Optional[str] = None
    risk_thresholds: Dict[str, Any] = Field(default_factory=dict)
    latest_reading: Optional[Dict[str, Any]] = None
    latest_assessment: Optional[Dict[str, Any]] = None
    created_at: Optional[datetime] = None
    updated_at: Optional[datetime] = None


class GrainBatchListResponse(BaseModel):
    items: List[GrainBatchResponse]
    total: int


class BatchHistoryResponse(BaseModel):
    """Batch-specific monitoring history."""

    batch: GrainBatchResponse
    readings: List[Dict[str, Any]]
    assessments: List[Dict[str, Any]]
    alerts: List[Dict[str, Any]]
