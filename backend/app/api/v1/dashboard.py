"""REST API route for the database-driven Main Dashboard (Module 2)."""

from fastapi import APIRouter, Depends

from app.core.security import AuthenticatedUser, get_admin_db, get_current_user
from app.core.supabase_client import SupabaseRestClient
from app.schemas.dashboard import DashboardSummaryResponse
from app.services import dashboard_service

router = APIRouter(prefix="/dashboard", tags=["Dashboard"])


@router.get("/summary", response_model=DashboardSummaryResponse)
async def get_summary(
    current_user: AuthenticatedUser = Depends(get_current_user),
    db: SupabaseRestClient = Depends(get_admin_db),
) -> DashboardSummaryResponse:
    return await dashboard_service.get_dashboard_summary(current_user, db)
