"""Version 1 API router aggregation."""

from fastapi import APIRouter

from app.api.v1.admin import router as admin_router
from app.api.v1.alerts import router as alerts_router
from app.api.v1.analytics import router as analytics_router
from app.api.v1.assistant import router as assistant_router
from app.api.v1.auth import router as auth_router
from app.api.v1.dashboard import router as dashboard_router
from app.api.v1.grain_batches import router as batches_router
from app.api.v1.health import router as health_router
from app.api.v1.org import router as org_router
from app.api.v1.readings import router as readings_router
from app.api.v1.recommendations import router as recommendations_router
from app.api.v1.risk_assessments import router as risk_router
from app.api.v1.simulator import router as simulator_router
from app.api.v1.storage_units import router as storage_router

api_v1_router = APIRouter(prefix="/api/v1")
api_v1_router.include_router(health_router)
api_v1_router.include_router(auth_router)
api_v1_router.include_router(dashboard_router)
api_v1_router.include_router(storage_router)
api_v1_router.include_router(batches_router)
api_v1_router.include_router(readings_router)
api_v1_router.include_router(simulator_router)
api_v1_router.include_router(risk_router)
api_v1_router.include_router(alerts_router)
api_v1_router.include_router(recommendations_router)
api_v1_router.include_router(analytics_router)
api_v1_router.include_router(assistant_router)
api_v1_router.include_router(org_router)
api_v1_router.include_router(admin_router)
