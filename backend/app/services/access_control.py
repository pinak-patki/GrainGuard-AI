"""Shared authorization & scope helpers for storage units and grain batches."""

from typing import Any, Dict, List
from fastapi import HTTPException, status

from app.core.security import AuthenticatedUser
from app.core.supabase_client import SupabaseRestClient


def user_can_access_unit(user: AuthenticatedUser, unit: Dict[str, Any]) -> bool:
    """Mirror PostgreSQL RLS authorization rules in backend service layer."""
    if user.role == "platform_admin":
        return True
    if unit.get("owner_id") == user.id:
        return True
    if (
        user.role == "warehouse_admin"
        and user.organization_id
        and unit.get("organization_id") == user.organization_id
    ):
        return True
    return False


async def list_authorized_storage_units(
    user: AuthenticatedUser,
    db: SupabaseRestClient,
    *,
    include_archived: bool = True,
) -> List[Dict[str, Any]]:
    """Return storage units the user is authorized to see."""
    filters: Dict[str, str] = {}
    if not include_archived:
        filters["status"] = "neq.archived"

    if user.role == "farmer":
        filters["owner_id"] = f"eq.{user.id}"
    elif user.role == "warehouse_admin":
        if user.organization_id:
            filters["or"] = f"(owner_id.eq.{user.id},organization_id.eq.{user.organization_id})"
        else:
            filters["owner_id"] = f"eq.{user.id}"

    return await db.select(
        "storage_units",
        columns="*",
        filters=filters,
        order="created_at.desc",
    )


async def get_authorized_storage_unit(
    unit_id: str,
    user: AuthenticatedUser,
    db: SupabaseRestClient,
) -> Dict[str, Any]:
    """Fetch a storage unit and verify user authorization."""
    unit = await db.select_one(
        "storage_units",
        columns="*",
        filters={"id": f"eq.{unit_id}"},
    )
    if not unit:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Storage unit not found.",
        )
    if not user_can_access_unit(user, unit):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You are not authorized to access this storage unit.",
        )
    return unit


async def get_authorized_batch(
    batch_id: str,
    user: AuthenticatedUser,
    db: SupabaseRestClient,
) -> tuple[Dict[str, Any], Dict[str, Any]]:
    """Fetch a grain batch and verify user access via its parent storage unit."""
    batch = await db.select_one(
        "grain_batches",
        columns="*",
        filters={"id": f"eq.{batch_id}"},
    )
    if not batch:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Grain batch not found.",
        )
    unit = await get_authorized_storage_unit(batch["storage_unit_id"], user, db)
    return batch, unit
