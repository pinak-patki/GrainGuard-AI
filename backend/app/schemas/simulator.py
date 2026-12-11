"""Pydantic schemas for Virtual Sensor Simulator APIs (Module 5)."""

from datetime import datetime
from typing import Any, Dict, List, Literal, Optional
from pydantic import BaseModel, Field

ScenarioKey = Literal[
    "normal_storage",
    "increasing_moisture",
    "temperature_spike",
    "fungal_risk",
    "pest_activity",
    "hermetic_seal_failure",
]
SessionStatus = Literal["running", "paused", "stopped", "completed", "error"]


class SimulationScenarioResponse(BaseModel):
    key: ScenarioKey
    display_name: str
    description: str
    default_interval_sec: int
    is_enabled: bool = True


class SimulationStartRequest(BaseModel):
    storage_unit_id: str
    batch_id: str
    scenario_key: ScenarioKey
    interval_sec: int = Field(default=5, ge=3, le=300)
    max_ticks: int = Field(default=60, ge=5, le=240)


class SimulationSessionResponse(BaseModel):
    id: str
    config_id: str
    storage_unit_id: str
    batch_id: str
    started_by: str
    scenario_key: str
    interval_sec: int
    status: SessionStatus
    tick_count: int
    max_ticks: int = 60
    state_json: Dict[str, Any] = Field(default_factory=dict)
    started_at: datetime
    last_tick_at: Optional[datetime] = None
    stopped_at: Optional[datetime] = None


class SimulationStepResponse(BaseModel):
    session: SimulationSessionResponse
    reading: Dict[str, Any]
