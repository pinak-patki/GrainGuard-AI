"""REST API endpoints for the Virtual Sensor Simulator (Module 5)."""

from typing import List
from fastapi import APIRouter, Depends

from app.core.security import AuthenticatedUser, get_admin_db, get_current_user
from app.core.supabase_client import SupabaseRestClient
from app.schemas.simulator import (
    SimulationScenarioResponse,
    SimulationSessionResponse,
    SimulationStartRequest,
    SimulationStepResponse,
)
from app.simulator import manager as simulator_service

router = APIRouter(prefix="/simulator", tags=["Virtual Sensor Simulator"])


@router.get("/scenarios", response_model=List[SimulationScenarioResponse])
async def list_scenarios(
    current_user: AuthenticatedUser = Depends(get_current_user),
    db: SupabaseRestClient = Depends(get_admin_db),
) -> List[SimulationScenarioResponse]:
    return await simulator_service.list_scenarios(db)


@router.get("/sessions", response_model=List[SimulationSessionResponse])
async def list_sessions(
    current_user: AuthenticatedUser = Depends(get_current_user),
    db: SupabaseRestClient = Depends(get_admin_db),
) -> List[SimulationSessionResponse]:
    return await simulator_service.list_sessions(current_user, db)


@router.post("/sessions/start", response_model=SimulationStepResponse, status_code=201)
async def start_session(
    payload: SimulationStartRequest,
    current_user: AuthenticatedUser = Depends(get_current_user),
    db: SupabaseRestClient = Depends(get_admin_db),
) -> SimulationStepResponse:
    return await simulator_service.start_simulation(payload, current_user, db)


@router.post("/sessions/{session_id}/stop", response_model=SimulationSessionResponse)
async def stop_session(
    session_id: str,
    current_user: AuthenticatedUser = Depends(get_current_user),
    db: SupabaseRestClient = Depends(get_admin_db),
) -> SimulationSessionResponse:
    return await simulator_service.stop_simulation(session_id, current_user, db)


@router.post("/sessions/{session_id}/step", response_model=SimulationStepResponse)
async def step_session(
    session_id: str,
    current_user: AuthenticatedUser = Depends(get_current_user),
    db: SupabaseRestClient = Depends(get_admin_db),
) -> SimulationStepResponse:
    return await simulator_service.step_simulation_once(session_id, current_user, db)
