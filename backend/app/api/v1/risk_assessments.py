"""REST API routes for Risk Assessments & ML Model Metadata (Modules 7 & 8)."""

from typing import Any, Dict, List, Optional
from fastapi import APIRouter, Depends, Query

from app.core.security import AuthenticatedUser, get_admin_db, get_current_user
from app.core.supabase_client import SupabaseRestClient
from app.schemas.risk import RiskAssessmentResponse
from app.services import risk_service

router = APIRouter(prefix="/risk-assessments", tags=["ML Risk Assessments"])


@router.get("", response_model=List[RiskAssessmentResponse])
async def list_assessments(
    storage_unit_id: Optional[str] = Query(default=None),
    batch_id: Optional[str] = Query(default=None),
    limit: int = Query(default=40, ge=1, le=100),
    current_user: AuthenticatedUser = Depends(get_current_user),
    db: SupabaseRestClient = Depends(get_admin_db),
) -> List[RiskAssessmentResponse]:
    return await risk_service.list_risk_assessments(
        current_user,
        db,
        storage_unit_id=storage_unit_id,
        batch_id=batch_id,
        limit=limit,
    )


@router.post("/batches/{batch_id}/evaluate-latest", response_model=RiskAssessmentResponse)
async def evaluate_latest(
    batch_id: str,
    current_user: AuthenticatedUser = Depends(get_current_user),
    db: SupabaseRestClient = Depends(get_admin_db),
) -> RiskAssessmentResponse:
    return await risk_service.evaluate_latest_for_batch(batch_id, current_user, db)


@router.get("/models")
async def get_models_summary(
    current_user: AuthenticatedUser = Depends(get_current_user),
) -> Dict[str, Any]:
    return risk_service.get_deployed_models_metadata()
