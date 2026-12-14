"""Organization-scoped member management for Warehouse Admins & Platform Admins."""

from typing import Any, Dict, List, Optional
from fastapi import HTTPException, status
import httpx

from app.core.config import Settings
from app.core.security import AuthenticatedUser, invalidate_user_profile_cache
from app.core.supabase_client import SupabaseClientError, SupabaseRestClient
from app.schemas.admin import OrgMemberCreateRequest, OrgMemberUpdateRequest
from app.services.audit_service import record_audit_log


def _resolve_target_org_id(
    actor: AuthenticatedUser, requested_org_id: Optional[str]
) -> str:
    """Resolve and strictly enforce organization scoping for the actor."""
    if actor.role == "warehouse_admin":
        if not actor.organization_id:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Warehouse Admin account is not linked to an active organization.",
            )
        if requested_org_id and requested_org_id != actor.organization_id:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Warehouse Admins cannot access another organization's members.",
            )
        return actor.organization_id

    # platform_admin
    target_org = requested_org_id or actor.organization_id
    if not target_org:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="organization_id query parameter is required for Platform Admin.",
        )
    return target_org


async def list_org_users(
    actor: AuthenticatedUser,
    db: SupabaseRestClient,
    *,
    organization_id: Optional[str] = None,
    search: Optional[str] = None,
    role: Optional[str] = None,
    is_active: Optional[bool] = None,
) -> Dict[str, Any]:
    target_org_id = _resolve_target_org_id(actor, organization_id)

    try:
        org = await db.select_one(
            "organizations",
            columns="id,name,region,contact_email,is_active,created_at",
            filters={"id": f"eq.{target_org_id}"},
        )
        if not org:
            raise HTTPException(status_code=404, detail="Organization not found.")

        filters: Dict[str, str] = {"organization_id": f"eq.{target_org_id}"}
        if role:
            filters["role"] = f"eq.{role}"
        if is_active is not None:
            filters["is_active"] = f"eq.{str(is_active).lower()}"

        rows = await db.select(
            "profiles",
            columns="id,email,full_name,phone,role,organization_id,is_active,created_at,updated_at",
            filters=filters,
            order="created_at.desc",
            limit=300,
        )
    except SupabaseClientError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc

    if search:
        q = search.strip().lower()
        rows = [
            r
            for r in rows
            if q in str(r.get("email", "")).lower()
            or q in str(r.get("full_name", "")).lower()
        ]

    return {"organization": org, "users": rows, "total": len(rows)}


async def create_org_member(
    payload: OrgMemberCreateRequest,
    actor: AuthenticatedUser,
    db: SupabaseRestClient,
    settings: Settings,
) -> Dict[str, Any]:
    """Create a confirmed 'farmer' account within the actor's organization via Supabase Auth."""
    target_org_id = _resolve_target_org_id(actor, payload.organization_id)
    if not settings.is_supabase_admin_configured:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Supabase Auth admin service is not configured for user creation.",
        )

    org = await db.select_one(
        "organizations",
        columns="id,name,is_active",
        filters={"id": f"eq.{target_org_id}"},
    )
    if not org or not org.get("is_active", True):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Target organization is inactive or missing.",
        )

    admin_key = settings.supabase_service_role_key.strip()
    headers = {"apikey": admin_key, "Content-Type": "application/json"}
    if admin_key.startswith("eyJ"):
        headers["Authorization"] = f"Bearer {admin_key}"

    async with httpx.AsyncClient(timeout=15.0) as client:
        resp = await client.post(
            f"{settings.supabase_url.rstrip('/')}/auth/v1/admin/users",
            headers=headers,
            json={
                "email": payload.email,
                "password": payload.password,
                "email_confirm": True,
                "user_metadata": {
                    "full_name": payload.full_name.strip(),
                    "role": "farmer",
                },
            },
        )

    if resp.status_code >= 400:
        detail_text = resp.text
        if resp.status_code == 422 or "already" in detail_text.lower() or "exists" in detail_text.lower():
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="An account with this email already exists.",
            )
        raise HTTPException(status_code=400, detail=detail_text)

    created_user = resp.json()
    new_user_id = created_user["id"]

    updated = await db.update(
        "profiles",
        filters={"id": f"eq.{new_user_id}"},
        payload={"organization_id": target_org_id, "role": "farmer", "is_active": True},
    )
    profile_row = updated[0] if updated else {
        "id": new_user_id,
        "email": payload.email,
        "full_name": payload.full_name.strip(),
        "role": "farmer",
        "organization_id": target_org_id,
        "is_active": True,
    }

    await record_audit_log(
        db,
        actor=actor,
        action="org_user_created",
        entity_type="profile",
        entity_id=new_user_id,
        details={"organization_id": target_org_id, "email": payload.email, "role": "farmer"},
    )
    return profile_row


async def update_org_member(
    user_id: str,
    payload: OrgMemberUpdateRequest,
    actor: AuthenticatedUser,
    db: SupabaseRestClient,
) -> Dict[str, Any]:
    target = await db.select_one(
        "profiles",
        columns="id,email,full_name,role,organization_id,is_active",
        filters={"id": f"eq.{user_id}"},
    )
    if not target:
        raise HTTPException(status_code=404, detail="User not found.")

    if actor.role == "warehouse_admin":
        if not actor.organization_id or target.get("organization_id") != actor.organization_id:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Warehouse Admins cannot modify users outside their organization.",
            )

    if payload.role is not None:
        if payload.role == "platform_admin":
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Organization user management cannot assign the platform_admin role.",
            )
        if actor.role == "warehouse_admin" and payload.role == "warehouse_admin":
            if target.get("role") != "warehouse_admin":
                raise HTTPException(
                    status_code=status.HTTP_403_FORBIDDEN,
                    detail="Warehouse Admins cannot promote members to warehouse_admin.",
                )

    if user_id == actor.id:
        if payload.is_active is False:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="You cannot deactivate your own account.",
            )
        if payload.role and payload.role != actor.role:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="You cannot demote your own role.",
            )

    # Prevent deactivating/demoting the last active warehouse_admin in an organization
    target_org = target.get("organization_id")
    if target_org and target.get("role") == "warehouse_admin" and (
        payload.is_active is False or (payload.role is not None and payload.role != "warehouse_admin")
    ):
        org_admins = await db.select(
            "profiles",
            columns="id,is_active,role",
            filters={"organization_id": f"eq.{target_org}", "role": "eq.warehouse_admin"},
        )
        other_active = [a for a in org_admins if a.get("id") != user_id and a.get("is_active")]
        if not other_active:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Cannot deactivate or demote the last active Warehouse Admin in the organization.",
            )

    updates = payload.model_dump(exclude_none=True)
    if not updates:
        return target

    updated = await db.update(
        "profiles",
        filters={"id": f"eq.{user_id}"},
        payload=updates,
    )
    invalidate_user_profile_cache(user_id)
    await record_audit_log(
        db,
        actor=actor,
        action="org_user_updated",
        entity_type="profile",
        entity_id=user_id,
        details={
            "organization_id": target_org,
            "previous": {"role": target.get("role"), "is_active": target.get("is_active")},
            "updated": updates,
        },
    )
    return updated[0] if updated else {**target, **updates}
