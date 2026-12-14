"""Protected REST API routes for Platform Admin Panel (Module 13)."""

from datetime import date
from typing import Any, Dict, List, Optional
from fastapi import APIRouter, Depends, Query

from app.core.security import AuthenticatedUser, get_admin_db, require_roles
from app.core.supabase_client import SupabaseRestClient
from app.schemas.admin import (
    AdminDashboardOverview,
    AdminDatasetCreate,
    AdminDatasetValidateRequest,
    AdminModelRegisterRequest,
    AdminOrganizationCreate,
    AdminOrganizationUpdate,
    AdminRiskConfigUpdate,
    AdminSimulatorConfigUpdate,
    AdminUserUpdateRequest,
)
from app.services import admin_service

router = APIRouter(prefix="/admin", tags=["Platform Administration"])
admin_guard = require_roles("platform_admin")


@router.get("/overview", response_model=AdminDashboardOverview)
async def overview(
    actor: AuthenticatedUser = Depends(admin_guard),
    db: SupabaseRestClient = Depends(get_admin_db),
) -> AdminDashboardOverview:
    return await admin_service.get_admin_overview(db)


@router.get("/organizations")
async def list_organizations(
    search: Optional[str] = Query(default=None),
    is_active: Optional[bool] = Query(default=None),
    actor: AuthenticatedUser = Depends(admin_guard),
    db: SupabaseRestClient = Depends(get_admin_db),
) -> List[Dict[str, Any]]:
    return await admin_service.list_organizations(db, search=search, is_active=is_active)


@router.post("/organizations", status_code=201)
async def create_organization(
    payload: AdminOrganizationCreate,
    actor: AuthenticatedUser = Depends(admin_guard),
    db: SupabaseRestClient = Depends(get_admin_db),
) -> Dict[str, Any]:
    return await admin_service.create_organization(payload, actor, db)


@router.get("/organizations/{organization_id}")
async def get_organization_details(
    organization_id: str,
    actor: AuthenticatedUser = Depends(admin_guard),
    db: SupabaseRestClient = Depends(get_admin_db),
) -> Dict[str, Any]:
    return await admin_service.get_organization_details(organization_id, db)


@router.patch("/organizations/{organization_id}")
async def update_organization(
    organization_id: str,
    payload: AdminOrganizationUpdate,
    actor: AuthenticatedUser = Depends(admin_guard),
    db: SupabaseRestClient = Depends(get_admin_db),
) -> Dict[str, Any]:
    return await admin_service.update_organization(organization_id, payload, actor, db)


@router.get("/users")
async def list_users(
    search: Optional[str] = Query(default=None),
    role: Optional[str] = Query(default=None),
    is_active: Optional[bool] = Query(default=None),
    organization_id: Optional[str] = Query(default=None),
    actor: AuthenticatedUser = Depends(admin_guard),
    db: SupabaseRestClient = Depends(get_admin_db),
) -> List[Dict[str, Any]]:
    return await admin_service.list_users(
        db,
        search=search,
        role=role,
        is_active=is_active,
        organization_id=organization_id,
    )


@router.patch("/users/{user_id}")
async def update_user(
    user_id: str,
    payload: AdminUserUpdateRequest,
    actor: AuthenticatedUser = Depends(admin_guard),
    db: SupabaseRestClient = Depends(get_admin_db),
) -> Dict[str, Any]:
    return await admin_service.update_user_account(user_id, payload, actor, db)


@router.get("/storage-units")
async def list_storage(
    owner_id: Optional[str] = Query(default=None),
    organization_id: Optional[str] = Query(default=None),
    storage_type: Optional[str] = Query(default=None),
    status_filter: Optional[str] = Query(default=None, alias="status"),
    risk_level: Optional[str] = Query(default=None),
    limit: int = Query(default=100, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    actor: AuthenticatedUser = Depends(admin_guard),
    db: SupabaseRestClient = Depends(get_admin_db),
) -> List[Dict[str, Any]]:
    return await admin_service.list_all_storage_units(
        db,
        owner_id=owner_id,
        organization_id=organization_id,
        storage_type=storage_type,
        status_filter=status_filter,
        risk_level=risk_level,
        limit=limit,
        offset=offset,
    )


@router.get("/simulator")
async def simulator_oversight(
    actor: AuthenticatedUser = Depends(admin_guard),
    db: SupabaseRestClient = Depends(get_admin_db),
) -> Dict[str, Any]:
    return await admin_service.get_simulator_oversight(db)


@router.patch("/simulator/configs/{config_id}")
async def update_sim_config(
    config_id: str,
    payload: AdminSimulatorConfigUpdate,
    actor: AuthenticatedUser = Depends(admin_guard),
    db: SupabaseRestClient = Depends(get_admin_db),
) -> Dict[str, Any]:
    return await admin_service.update_simulator_config(config_id, payload, actor, db)


@router.post("/simulator/sessions/{session_id}/stop")
async def force_stop_sim(
    session_id: str,
    actor: AuthenticatedUser = Depends(admin_guard),
    db: SupabaseRestClient = Depends(get_admin_db),
) -> Dict[str, Any]:
    return await admin_service.force_stop_simulation(session_id, actor, db)


@router.get("/alerts")
async def system_alerts(
    organization_id: Optional[str] = Query(default=None),
    severity: Optional[str] = Query(default=None),
    status_filter: Optional[str] = Query(default=None, alias="status"),
    start_date: Optional[date] = Query(default=None),
    end_date: Optional[date] = Query(default=None),
    limit: int = Query(default=100, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    actor: AuthenticatedUser = Depends(admin_guard),
    db: SupabaseRestClient = Depends(get_admin_db),
) -> List[Dict[str, Any]]:
    return await admin_service.list_system_alerts(
        db,
        organization_id=organization_id,
        severity=severity,
        status_filter=status_filter,
        start_date=start_date,
        end_date=end_date,
        limit=limit,
        offset=offset,
    )


@router.get("/models")
async def list_models(
    actor: AuthenticatedUser = Depends(admin_guard),
    db: SupabaseRestClient = Depends(get_admin_db),
) -> List[Dict[str, Any]]:
    return await admin_service.list_models(db)


@router.post("/models", status_code=201)
async def register_model(
    payload: AdminModelRegisterRequest,
    actor: AuthenticatedUser = Depends(admin_guard),
    db: SupabaseRestClient = Depends(get_admin_db),
) -> Dict[str, Any]:
    return await admin_service.register_candidate_model(payload, actor, db)


@router.post("/models/{model_id}/validate")
async def validate_model(
    model_id: str,
    actor: AuthenticatedUser = Depends(admin_guard),
    db: SupabaseRestClient = Depends(get_admin_db),
) -> Dict[str, Any]:
    return await admin_service.validate_model_version(model_id, actor, db)


@router.post("/models/{model_id}/approve-deploy")
async def approve_deploy_model(
    model_id: str,
    actor: AuthenticatedUser = Depends(admin_guard),
    db: SupabaseRestClient = Depends(get_admin_db),
) -> Dict[str, Any]:
    return await admin_service.approve_and_deploy_model(model_id, actor, db)


@router.get("/risk-configs")
async def list_risk_configs(
    actor: AuthenticatedUser = Depends(admin_guard),
    db: SupabaseRestClient = Depends(get_admin_db),
) -> List[Dict[str, Any]]:
    return await admin_service.list_risk_configs(db)


@router.patch("/risk-configs/{setting_key}")
async def update_risk_config(
    setting_key: str,
    payload: AdminRiskConfigUpdate,
    actor: AuthenticatedUser = Depends(admin_guard),
    db: SupabaseRestClient = Depends(get_admin_db),
) -> Dict[str, Any]:
    return await admin_service.update_risk_config(setting_key, payload, actor, db)


@router.get("/datasets")
async def list_datasets(
    actor: AuthenticatedUser = Depends(admin_guard),
    db: SupabaseRestClient = Depends(get_admin_db),
) -> List[Dict[str, Any]]:
    return await admin_service.list_datasets(db)


@router.post("/datasets", status_code=201)
async def register_dataset(
    payload: AdminDatasetCreate,
    actor: AuthenticatedUser = Depends(admin_guard),
    db: SupabaseRestClient = Depends(get_admin_db),
) -> Dict[str, Any]:
    return await admin_service.register_dataset(payload, actor, db)


@router.post("/datasets/{dataset_id}/validate")
async def validate_dataset(
    dataset_id: str,
    payload: AdminDatasetValidateRequest,
    actor: AuthenticatedUser = Depends(admin_guard),
    db: SupabaseRestClient = Depends(get_admin_db),
) -> Dict[str, Any]:
    return await admin_service.validate_dataset(dataset_id, payload, actor, db)


@router.get("/audit-logs")
async def list_audit_logs(
    search: Optional[str] = Query(default=None),
    action: Optional[str] = Query(default=None),
    actor_id: Optional[str] = Query(default=None),
    start_date: Optional[date] = Query(default=None),
    end_date: Optional[date] = Query(default=None),
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    actor: AuthenticatedUser = Depends(admin_guard),
    db: SupabaseRestClient = Depends(get_admin_db),
) -> List[Dict[str, Any]]:
    return await admin_service.list_audit_logs(
        db,
        search=search,
        action=action,
        actor_id=actor_id,
        start_date=start_date,
        end_date=end_date,
        limit=limit,
        offset=offset,
    )
