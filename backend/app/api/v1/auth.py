"""Authentication, profile, and RBAC verification endpoints."""

from fastapi import APIRouter, Depends, HTTPException, status
import httpx

from app.core.config import Settings, get_settings
from app.core.security import (
    AuthenticatedUser,
    get_admin_db,
    get_capabilities_for_role,
    get_current_user,
    invalidate_user_profile_cache,
    require_roles,
)
from app.core.supabase_client import SupabaseClientError, SupabaseRestClient
from app.schemas.auth import (
    OrganizationSummary,
    PublicRegisterRequest,
    PublicRegisterResponse,
    RbacCheckResponse,
    UserProfileResponse,
    UserProfileUpdateRequest,
)

router = APIRouter(prefix="/auth", tags=["Authentication & RBAC"])


@router.post("/register", response_model=PublicRegisterResponse, status_code=201)
async def register_user(
    payload: PublicRegisterRequest,
    settings: Settings = Depends(get_settings),
) -> PublicRegisterResponse:
    """Create and confirm a new farmer or warehouse_admin user for immediate login."""
    if not settings.is_supabase_admin_configured:
        raise HTTPException(
            status_code=503,
            detail="Supabase service credentials are not configured on the backend.",
        )

    if payload.role == "warehouse_admin" and (
        not payload.organization_name or len(payload.organization_name.strip()) < 2
    ):
        raise HTTPException(
            status_code=400,
            detail="Organization name is required for Warehouse Administrator accounts.",
        )

    admin_key = settings.supabase_service_role_key.strip()
    headers = {"apikey": admin_key, "Content-Type": "application/json"}
    if admin_key.startswith("eyJ"):
        headers["Authorization"] = f"Bearer {admin_key}"

    user_metadata = {
        "full_name": payload.full_name.strip(),
        "role": payload.role,
    }
    if payload.role == "warehouse_admin" and payload.organization_name:
        user_metadata["organization_name"] = payload.organization_name.strip()

    async with httpx.AsyncClient(timeout=15.0) as client:
        resp = await client.post(
            f"{settings.supabase_url.rstrip('/')}/auth/v1/admin/users",
            headers=headers,
            json={
                "email": payload.email.strip().lower(),
                "password": payload.password,
                "email_confirm": True,
                "user_metadata": user_metadata,
            },
        )

    if resp.status_code >= 400:
        detail_text = resp.text
        if resp.status_code == 422 or "already" in detail_text.lower() or "exists" in detail_text.lower():
            raise HTTPException(
                status_code=409,
                detail="An account with this email already exists. Please sign in instead.",
            )
        raise HTTPException(status_code=400, detail=detail_text)

    created = resp.json()
    return PublicRegisterResponse(
        id=created["id"],
        email=created.get("email", payload.email.strip().lower()),
        role=payload.role,
        message="Account created and ready.",
    )


async def _build_profile_response(
    user_id: str, db: SupabaseRestClient
) -> UserProfileResponse:
    profile = await db.select_one(
        "profiles",
        columns="id,email,full_name,phone,role,organization_id,is_active,created_at",
        filters={"id": f"eq.{user_id}"},
    )
    if not profile:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Profile not found.",
        )

    org_summary = None
    org_id = profile.get("organization_id")
    if org_id:
        org = await db.select_one(
            "organizations",
            columns="id,name,region,is_active",
            filters={"id": f"eq.{org_id}"},
        )
        if org:
            org_summary = OrganizationSummary(**org)

    role = profile["role"]
    return UserProfileResponse(
        id=profile["id"],
        email=profile["email"],
        full_name=profile.get("full_name", ""),
        phone=profile.get("phone"),
        role=role,
        organization_id=org_id,
        organization=org_summary,
        is_active=bool(profile.get("is_active", False)),
        created_at=profile.get("created_at"),
        capabilities=get_capabilities_for_role(role),
    )


@router.get("/me", response_model=UserProfileResponse)
async def get_my_profile(
    current_user: AuthenticatedUser = Depends(get_current_user),
    db: SupabaseRestClient = Depends(get_admin_db),
) -> UserProfileResponse:
    """Return the authenticated user's profile, organization, and permissions."""
    try:
        org_summary = None
        if current_user.organization_id:
            org = await db.select_one(
                "organizations",
                columns="id,name,region,is_active",
                filters={"id": f"eq.{current_user.organization_id}"},
            )
            if org:
                org_summary = OrganizationSummary(**org)
        return UserProfileResponse(
            id=current_user.id,
            email=current_user.email,
            full_name=current_user.full_name,
            phone=current_user.phone,
            role=current_user.role,
            organization_id=current_user.organization_id,
            organization=org_summary,
            is_active=current_user.is_active,
            capabilities=get_capabilities_for_role(current_user.role),
        )
    except SupabaseClientError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc


@router.patch("/me", response_model=UserProfileResponse)
async def update_my_profile(
    payload: UserProfileUpdateRequest,
    current_user: AuthenticatedUser = Depends(get_current_user),
    db: SupabaseRestClient = Depends(get_admin_db),
) -> UserProfileResponse:
    """Allow an authenticated user to update their own full_name or phone."""
    updates = payload.model_dump(exclude_none=True)
    if updates:
        try:
            await db.update(
                "profiles",
                filters={"id": f"eq.{current_user.id}"},
                payload=updates,
            )
            invalidate_user_profile_cache(current_user.id)
        except SupabaseClientError as exc:
            raise HTTPException(status_code=503, detail=str(exc)) from exc
    return await _build_profile_response(current_user.id, db)


@router.get("/rbac-check/farmer", response_model=RbacCheckResponse)
async def check_farmer_access(
    user: AuthenticatedUser = Depends(
        require_roles("farmer", "warehouse_admin", "platform_admin")
    ),
) -> RbacCheckResponse:
    return RbacCheckResponse(
        authorized=True,
        required_roles=["farmer", "warehouse_admin", "platform_admin"],
        current_role=user.role,
        user_id=user.id,
    )


@router.get("/rbac-check/warehouse", response_model=RbacCheckResponse)
async def check_warehouse_access(
    user: AuthenticatedUser = Depends(
        require_roles("warehouse_admin", "platform_admin")
    ),
) -> RbacCheckResponse:
    return RbacCheckResponse(
        authorized=True,
        required_roles=["warehouse_admin", "platform_admin"],
        current_role=user.role,
        user_id=user.id,
    )


@router.get("/rbac-check/admin", response_model=RbacCheckResponse)
async def check_platform_admin_access(
    user: AuthenticatedUser = Depends(require_roles("platform_admin")),
) -> RbacCheckResponse:
    return RbacCheckResponse(
        authorized=True,
        required_roles=["platform_admin"],
        current_role=user.role,
        user_id=user.id,
    )
