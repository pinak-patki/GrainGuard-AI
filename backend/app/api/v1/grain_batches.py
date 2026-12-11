"""REST API routes for Grain Batch Management (Module 4)."""

from typing import Optional
from fastapi import APIRouter, Depends, Query

from app.core.security import AuthenticatedUser, get_admin_db, get_current_user
from app.core.supabase_client import SupabaseRestClient
from app.schemas.batch import (
    BatchHistoryResponse,
    GrainBatchCreate,
    GrainBatchListResponse,
    GrainBatchResponse,
    GrainBatchUpdate,
)
from app.services import batch_service

router = APIRouter(prefix="/grain-batches", tags=["Grain Batches"])


@router.get("", response_model=GrainBatchListResponse)
async def list_batches(
    storage_unit_id: Optional[str] = Query(default=None),
    current_user: AuthenticatedUser = Depends(get_current_user),
    db: SupabaseRestClient = Depends(get_admin_db),
) -> GrainBatchListResponse:
    return await batch_service.list_grain_batches(
        current_user, db, storage_unit_id=storage_unit_id
    )


@router.post("", response_model=GrainBatchResponse, status_code=201)
async def create_batch(
    payload: GrainBatchCreate,
    current_user: AuthenticatedUser = Depends(get_current_user),
    db: SupabaseRestClient = Depends(get_admin_db),
) -> GrainBatchResponse:
    return await batch_service.create_grain_batch(payload, current_user, db)


@router.get("/{batch_id}/history", response_model=BatchHistoryResponse)
async def get_batch_history(
    batch_id: str,
    current_user: AuthenticatedUser = Depends(get_current_user),
    db: SupabaseRestClient = Depends(get_admin_db),
) -> BatchHistoryResponse:
    return await batch_service.get_grain_batch_history(batch_id, current_user, db)


@router.patch("/{batch_id}", response_model=GrainBatchResponse)
async def update_batch(
    batch_id: str,
    payload: GrainBatchUpdate,
    current_user: AuthenticatedUser = Depends(get_current_user),
    db: SupabaseRestClient = Depends(get_admin_db),
) -> GrainBatchResponse:
    return await batch_service.update_grain_batch(batch_id, payload, current_user, db)
