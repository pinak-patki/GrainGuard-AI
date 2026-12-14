"""Organization-scoped management endpoints for Warehouse Admins & Platform Admins."""

from typing import Any, Dict, Optional
from fastapi import APIRouter, Depends, Query

from app.core.config import Settings, get_settings
from app.core.security import AuthenticatedUser, get_admin_db, require_roles
from app.core.supabase_client import SupabaseRestClient
from app.schemas.admin import OrgMemberCreateRequest, OrgMemberUpdateRequest
from app.services import org_service

router = APIRouter(prefix="/org", tags=["Organization Management"])
org_guard = require_roles("warehouse_admin", "platform_admin")


@router.get("/users")
async def list_organization_users(
    organization_id: Optional[str] = Query(default=None),
    search: Optional[str] = Query(default=None),
    role: Optional[str] = Query(default=None),
    is_active: Optional[bool] = Query(default=None),
    actor: AuthenticatedUser = Depends(org_guard),
    db: SupabaseRestClient = Depends(get_admin_db),
) -> Dict[str, Any]:
    return await org_service.list_org_users(
        actor,
        db,
        organization_id=organization_id,
        search=search,
        role=role,
        is_active=is_active,
    )


@router.post("/users", status_code=201)
async def create_organization_member(
    payload: OrgMemberCreateRequest,
    actor: AuthenticatedUser = Depends(org_guard),
    db: SupabaseRestClient = Depends(get_admin_db),
    settings: Settings = Depends(get_settings),
) -> Dict[str, Any]:
    return await org_service.create_org_member(payload, actor, db, settings)


@router.patch("/users/{user_id}")
async def update_organization_member(
    user_id: str,
    payload: OrgMemberUpdateRequest,
    actor: AuthenticatedUser = Depends(org_guard),
    db: SupabaseRestClient = Depends(get_admin_db),
) -> Dict[str, Any]:
    return await org_service.update_org_member(user_id, payload, actor, db)
