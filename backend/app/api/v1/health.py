"""Health and foundation status endpoints."""

from datetime import datetime, timezone

from fastapi import APIRouter, Depends

from app.core.config import Settings, get_settings
from app.core.database import get_database_readiness
from app.schemas.health import HealthResponseSchema, SupabaseStatusSchema

router = APIRouter(tags=["Health"])


@router.get("/health", response_model=HealthResponseSchema)
def health_check(settings: Settings = Depends(get_settings)) -> HealthResponseSchema:
    """Return service health and non-sensitive configuration readiness."""
    readiness = get_database_readiness(settings)
    return HealthResponseSchema(
        status="ok",
        service=settings.app_name,
        version=settings.app_version,
        environment=settings.environment,
        timestamp_utc=datetime.now(timezone.utc),
        supabase=SupabaseStatusSchema(
            url_configured=readiness.supabase_url_configured,
            public_key_configured=readiness.supabase_public_key_configured,
            service_role_configured=readiness.supabase_service_role_configured,
        ),
    )
