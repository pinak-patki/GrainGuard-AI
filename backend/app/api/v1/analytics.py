"""REST API routes for Historical Analytics & CSV/PDF Report Exports (Module 12)."""

from datetime import date
from typing import Optional
from fastapi import APIRouter, Depends, Query
from fastapi.responses import Response

from app.core.security import AuthenticatedUser, get_admin_db, get_current_user
from app.core.supabase_client import SupabaseRestClient
from app.schemas.analytics import AnalyticsOverviewResponse
from app.services import analytics_service, report_service

router = APIRouter(prefix="/analytics", tags=["Analytics & Reports"])


@router.get("/overview", response_model=AnalyticsOverviewResponse)
async def get_overview(
    storage_unit_id: Optional[str] = Query(default=None),
    batch_id: Optional[str] = Query(default=None),
    source: Optional[str] = Query(default=None),
    start_date: Optional[date] = Query(default=None),
    end_date: Optional[date] = Query(default=None),
    limit: int = Query(default=200, ge=1, le=500),
    current_user: AuthenticatedUser = Depends(get_current_user),
    db: SupabaseRestClient = Depends(get_admin_db),
) -> AnalyticsOverviewResponse:
    return await analytics_service.get_analytics_overview(
        current_user,
        db,
        storage_unit_id=storage_unit_id,
        batch_id=batch_id,
        source=source,
        start_date=start_date,
        end_date=end_date,
        limit=limit,
    )


@router.get("/export/csv")
async def export_csv(
    storage_unit_id: Optional[str] = Query(default=None),
    batch_id: Optional[str] = Query(default=None),
    source: Optional[str] = Query(default=None),
    start_date: Optional[date] = Query(default=None),
    end_date: Optional[date] = Query(default=None),
    current_user: AuthenticatedUser = Depends(get_current_user),
    db: SupabaseRestClient = Depends(get_admin_db),
) -> Response:
    overview = await analytics_service.get_analytics_overview(
        current_user,
        db,
        storage_unit_id=storage_unit_id,
        batch_id=batch_id,
        source=source,
        start_date=start_date,
        end_date=end_date,
        limit=500,
    )
    csv_text = report_service.generate_csv_report(overview)
    return Response(
        content=csv_text,
        media_type="text/csv",
        headers={"Content-Disposition": 'attachment; filename="grainguard_report.csv"'},
    )


@router.get("/export/pdf")
async def export_pdf(
    storage_unit_id: Optional[str] = Query(default=None),
    batch_id: Optional[str] = Query(default=None),
    source: Optional[str] = Query(default=None),
    start_date: Optional[date] = Query(default=None),
    end_date: Optional[date] = Query(default=None),
    current_user: AuthenticatedUser = Depends(get_current_user),
    db: SupabaseRestClient = Depends(get_admin_db),
) -> Response:
    overview = await analytics_service.get_analytics_overview(
        current_user,
        db,
        storage_unit_id=storage_unit_id,
        batch_id=batch_id,
        source=source,
        start_date=start_date,
        end_date=end_date,
        limit=500,
    )
    pdf_bytes = report_service.generate_pdf_report(
        overview, requester_email=current_user.email
    )
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={"Content-Disposition": 'attachment; filename="grainguard_report.pdf"'},
    )
