"""REST API routes for Contextual Recommendations (Module 10)."""

from typing import List, Optional
from fastapi import APIRouter, Depends, Query

from app.core.security import AuthenticatedUser, get_admin_db, get_current_user
from app.core.supabase_client import SupabaseRestClient
from app.schemas.alert import RecommendationResponse
from app.services import recommendation_service

router = APIRouter(prefix="/recommendations", tags=["Recommendations"])


@router.get("", response_model=List[RecommendationResponse])
async def list_recommendations(
    storage_unit_id: Optional[str] = Query(default=None),
    batch_id: Optional[str] = Query(default=None),
    limit: int = Query(default=40, ge=1, le=100),
    current_user: AuthenticatedUser = Depends(get_current_user),
    db: SupabaseRestClient = Depends(get_admin_db),
) -> List[RecommendationResponse]:
    return await recommendation_service.list_recommendations(
        current_user,
        db,
        storage_unit_id=storage_unit_id,
        batch_id=batch_id,
        limit=limit,
    )
