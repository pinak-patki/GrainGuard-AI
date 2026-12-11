"""REST API endpoints for sensor readings and Manual Data Entry (Module 6)."""

from typing import Optional
from fastapi import APIRouter, Depends, Query

from app.core.security import AuthenticatedUser, get_admin_db, get_current_user
from app.core.supabase_client import SupabaseRestClient
from app.schemas.reading import (
    ManualReadingCreate,
    ReadingSource,
    SensorReadingListResponse,
    SensorReadingResponse,
)
from app.services import reading_service

router = APIRouter(prefix="/readings", tags=["Sensor Readings"])


@router.get("", response_model=SensorReadingListResponse)
async def get_readings(
    storage_unit_id: Optional[str] = Query(default=None),
    batch_id: Optional[str] = Query(default=None),
    source: Optional[ReadingSource] = Query(default=None),
    limit: int = Query(default=50, ge=1, le=200),
    current_user: AuthenticatedUser = Depends(get_current_user),
    db: SupabaseRestClient = Depends(get_admin_db),
) -> SensorReadingListResponse:
    return await reading_service.list_readings(
        current_user,
        db,
        storage_unit_id=storage_unit_id,
        batch_id=batch_id,
        source=source,
        limit=limit,
    )


@router.post("/manual", response_model=SensorReadingResponse, status_code=201)
async def create_manual_reading(
    payload: ManualReadingCreate,
    current_user: AuthenticatedUser = Depends(get_current_user),
    db: SupabaseRestClient = Depends(get_admin_db),
) -> SensorReadingResponse:
    return await reading_service.submit_manual_reading(payload, current_user, db)
