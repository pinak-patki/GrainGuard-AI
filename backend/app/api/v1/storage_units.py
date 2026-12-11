"""REST API routes for Storage Unit Management (Module 3)."""

from fastapi import APIRouter, Depends, Query

from app.core.security import AuthenticatedUser, get_admin_db, get_current_user
from app.core.supabase_client import SupabaseRestClient
from app.schemas.storage import (
    StorageUnitCreate,
    StorageUnitListResponse,
    StorageUnitResponse,
    StorageUnitUpdate,
)
from app.services import storage_service

router = APIRouter(prefix="/storage-units", tags=["Storage Units"])


@router.get("", response_model=StorageUnitListResponse)
async def list_units(
    include_archived: bool = Query(default=True),
    current_user: AuthenticatedUser = Depends(get_current_user),
    db: SupabaseRestClient = Depends(get_admin_db),
) -> StorageUnitListResponse:
    return await storage_service.list_storage_units(
        current_user, db, include_archived=include_archived
    )


@router.post("", response_model=StorageUnitResponse, status_code=201)
async def create_unit(
    payload: StorageUnitCreate,
    current_user: AuthenticatedUser = Depends(get_current_user),
    db: SupabaseRestClient = Depends(get_admin_db),
) -> StorageUnitResponse:
    return await storage_service.create_storage_unit(payload, current_user, db)


@router.get("/{unit_id}", response_model=StorageUnitResponse)
async def get_unit(
    unit_id: str,
    current_user: AuthenticatedUser = Depends(get_current_user),
    db: SupabaseRestClient = Depends(get_admin_db),
) -> StorageUnitResponse:
    return await storage_service.get_storage_unit_detail(unit_id, current_user, db)


@router.patch("/{unit_id}", response_model=StorageUnitResponse)
async def update_unit(
    unit_id: str,
    payload: StorageUnitUpdate,
    current_user: AuthenticatedUser = Depends(get_current_user),
    db: SupabaseRestClient = Depends(get_admin_db),
) -> StorageUnitResponse:
    return await storage_service.update_storage_unit(unit_id, payload, current_user, db)


@router.post("/{unit_id}/archive", response_model=StorageUnitResponse)
async def archive_unit(
    unit_id: str,
    current_user: AuthenticatedUser = Depends(get_current_user),
    db: SupabaseRestClient = Depends(get_admin_db),
) -> StorageUnitResponse:
    return await storage_service.archive_storage_unit(unit_id, current_user, db)
