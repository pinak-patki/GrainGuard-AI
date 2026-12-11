"""REST API routes for Alerts & Lifecycle Management (Module 9)."""

from typing import List, Optional
from fastapi import APIRouter, Depends, Query

from app.core.security import AuthenticatedUser, get_admin_db, get_current_user
from app.core.supabase_client import SupabaseRestClient
from app.schemas.alert import (
    AlertResponse,
    AlertSeverity,
    AlertStatus,
    AlertSummaryCounts,
    ReadingSource,
)
from app.services import alert_service

router = APIRouter(prefix="/alerts", tags=["Alerts & Notifications"])


@router.get("", response_model=List[AlertResponse])
async def list_alerts(
    status_filter: Optional[AlertStatus] = Query(default=None, alias="status"),
    severity: Optional[AlertSeverity] = Query(default=None),
    source: Optional[ReadingSource] = Query(default=None),
    storage_unit_id: Optional[str] = Query(default=None),
    batch_id: Optional[str] = Query(default=None),
    limit: int = Query(default=50, ge=1, le=100),
    current_user: AuthenticatedUser = Depends(get_current_user),
    db: SupabaseRestClient = Depends(get_admin_db),
) -> List[AlertResponse]:
    return await alert_service.list_alerts(
        current_user,
        db,
        status_filter=status_filter,
        severity_filter=severity,
        source_filter=source,
        storage_unit_id=storage_unit_id,
        batch_id=batch_id,
        limit=limit,
    )


@router.get("/counts", response_model=AlertSummaryCounts)
async def get_counts(
    current_user: AuthenticatedUser = Depends(get_current_user),
    db: SupabaseRestClient = Depends(get_admin_db),
) -> AlertSummaryCounts:
    return await alert_service.get_alert_counts(current_user, db)


@router.post("/{alert_id}/read", response_model=AlertResponse)
async def mark_alert_read(
    alert_id: str,
    current_user: AuthenticatedUser = Depends(get_current_user),
    db: SupabaseRestClient = Depends(get_admin_db),
) -> AlertResponse:
    return await alert_service.transition_alert_status(
        alert_id, "read", current_user, db
    )


@router.post("/{alert_id}/acknowledge", response_model=AlertResponse)
async def acknowledge_alert(
    alert_id: str,
    current_user: AuthenticatedUser = Depends(get_current_user),
    db: SupabaseRestClient = Depends(get_admin_db),
) -> AlertResponse:
    return await alert_service.transition_alert_status(
        alert_id, "acknowledged", current_user, db
    )


@router.post("/{alert_id}/resolve", response_model=AlertResponse)
async def resolve_alert(
    alert_id: str,
    current_user: AuthenticatedUser = Depends(get_current_user),
    db: SupabaseRestClient = Depends(get_admin_db),
) -> AlertResponse:
    return await alert_service.transition_alert_status(
        alert_id, "resolved", current_user, db
    )
