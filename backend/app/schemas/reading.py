"""Pydantic schemas for Sensor Readings and Manual Data Entry (Module 6)."""

from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Literal, Optional
from pydantic import BaseModel, Field, field_validator

ReadingSource = Literal["simulated", "manual", "iot"]


class ManualReadingCreate(BaseModel):
    """Strict validation schema for manual sensor measurements."""

    storage_unit_id: str
    batch_id: str
    temperature_c: float = Field(..., ge=-40.0, le=90.0)
    relative_humidity_pct: float = Field(..., ge=0.0, le=100.0)
    grain_moisture_pct: float = Field(..., ge=0.0, le=100.0)
    co2_ppm: float = Field(..., ge=0.0, le=1_000_000.0)
    oxygen_pct: Optional[float] = Field(default=None, ge=0.0, le=100.0)
    recorded_at: Optional[datetime] = None
    notes: Optional[str] = Field(default=None, max_length=500)

    @field_validator("recorded_at")
    @classmethod
    def validate_not_future(cls, value: Optional[datetime]) -> Optional[datetime]:
        if value is None:
            return None
        utc_val = value if value.tzinfo else value.replace(tzinfo=timezone.utc)
        if utc_val > datetime.now(timezone.utc) + timedelta(minutes=5):
            raise ValueError("recorded_at cannot be more than 5 minutes in the future.")
        return utc_val


class SensorReadingResponse(BaseModel):
    """Serialized sensor reading with explicit provenance."""

    id: str
    storage_unit_id: str
    batch_id: str
    source: ReadingSource
    simulation_session_id: Optional[str] = None
    submitted_by: Optional[str] = None
    device_id: Optional[str] = None
    temperature_c: float
    relative_humidity_pct: float
    grain_moisture_pct: float
    co2_ppm: float
    oxygen_pct: Optional[float] = None
    recorded_at: datetime
    metadata_json: Dict[str, Any] = Field(default_factory=dict)
    created_at: Optional[datetime] = None


class SensorReadingListResponse(BaseModel):
    items: List[SensorReadingResponse]
    total: int
