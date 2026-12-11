"""Business logic for Storage Unit management (Module 3)."""

import asyncio
from typing import Any, Dict, List
from fastapi import HTTPException, status

from app.core.security import AuthenticatedUser
from app.core.supabase_client import SupabaseClientError, SupabaseRestClient
from app.schemas.storage import (
    StorageUnitCreate,
    StorageUnitListResponse,
    StorageUnitResponse,
    StorageUnitUpdate,
)
from app.services.access_control import (
    get_authorized_storage_unit,
    list_authorized_storage_units,
)


def _enrich_unit(
    unit: Dict[str, Any],
    batches: List[Dict[str, Any]],
    assessments: List[Dict[str, Any]],
) -> StorageUnitResponse:
    unit_id = unit["id"]
    active_batches = [
        b
        for b in batches
        if b.get("storage_unit_id") == unit_id and b.get("status") in ("active", "quarantined")
    ]
    utilized_kg = sum(float(b.get("quantity_kg", 0) or 0) for b in active_batches)
    capacity_kg = float(unit.get("capacity_kg", 1) or 1)
    utilization_pct = round(min(100.0, (utilized_kg / capacity_kg) * 100.0), 1)

    unit_assessments = [a for a in assessments if a.get("storage_unit_id") == unit_id]
    latest_risk = None
    if unit_assessments:
        latest = unit_assessments[0]
        rank = {"Low": 1, "Moderate": 2, "High": 3, "Critical": 4}
        fungal = latest.get("fungal_risk_level", "Low")
        pest = latest.get("pest_risk_level", "Low")
        latest_risk = fungal if rank.get(fungal, 0) >= rank.get(pest, 0) else pest

    return StorageUnitResponse(
        id=unit["id"],
        owner_id=unit["owner_id"],
        organization_id=unit.get("organization_id"),
        name=unit["name"],
        code=unit.get("code"),
        storage_type=unit["storage_type"],
        is_hermetic=bool(unit.get("is_hermetic", True)),
        capacity_kg=capacity_kg,
        location=unit.get("location", ""),
        status=unit.get("status", "active"),
        notes=unit.get("notes"),
        active_batches_count=len(active_batches),
        utilized_kg=round(utilized_kg, 2),
        utilization_pct=utilization_pct,
        latest_risk_level=latest_risk,
        created_at=unit.get("created_at"),
        updated_at=unit.get("updated_at"),
    )


async def list_storage_units(
    user: AuthenticatedUser,
    db: SupabaseRestClient,
    *,
    include_archived: bool = True,
) -> StorageUnitListResponse:
    try:
        units = await list_authorized_storage_units(
            user, db, include_archived=include_archived
        )
        if not units:
            return StorageUnitListResponse(items=[], total=0)

        unit_ids = ",".join(u["id"] for u in units)
        batches, assessments = await asyncio.gather(
            db.select(
                "grain_batches",
                columns="id,storage_unit_id,quantity_kg,status",
                filters={"storage_unit_id": f"in.({unit_ids})"},
            ),
            db.select(
                "risk_assessments",
                columns="storage_unit_id,fungal_risk_level,pest_risk_level,assessed_at",
                filters={"storage_unit_id": f"in.({unit_ids})"},
                order="assessed_at.desc",
            ),
        )
    except SupabaseClientError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc

    enriched = [_enrich_unit(u, batches, assessments) for u in units]
    return StorageUnitListResponse(items=enriched, total=len(enriched))


async def create_storage_unit(
    payload: StorageUnitCreate,
    user: AuthenticatedUser,
    db: SupabaseRestClient,
) -> StorageUnitResponse:
    record = {
        "owner_id": user.id,
        "organization_id": user.organization_id,
        "name": payload.name.strip(),
        "code": payload.code.strip() if payload.code else None,
        "storage_type": payload.storage_type,
        "is_hermetic": payload.is_hermetic,
        "capacity_kg": payload.capacity_kg,
        "location": payload.location.strip(),
        "status": "active",
        "notes": payload.notes.strip() if payload.notes else None,
    }
    try:
        created = await db.insert("storage_units", record)
    except SupabaseClientError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    return _enrich_unit(created[0], [], [])


async def get_storage_unit_detail(
    unit_id: str,
    user: AuthenticatedUser,
    db: SupabaseRestClient,
) -> StorageUnitResponse:
    unit = await get_authorized_storage_unit(unit_id, user, db)
    batches = await db.select(
        "grain_batches",
        columns="id,storage_unit_id,quantity_kg,status",
        filters={"storage_unit_id": f"eq.{unit_id}"},
    )
    assessments = await db.select(
        "risk_assessments",
        columns="storage_unit_id,fungal_risk_level,pest_risk_level,assessed_at",
        filters={"storage_unit_id": f"eq.{unit_id}"},
        order="assessed_at.desc",
        limit=1,
    )
    return _enrich_unit(unit, batches, assessments)


async def update_storage_unit(
    unit_id: str,
    payload: StorageUnitUpdate,
    user: AuthenticatedUser,
    db: SupabaseRestClient,
) -> StorageUnitResponse:
    await get_authorized_storage_unit(unit_id, user, db)
    updates = payload.model_dump(exclude_none=True)
    if not updates:
        return await get_storage_unit_detail(unit_id, user, db)

    if "name" in updates:
        updates["name"] = updates["name"].strip()
    if "location" in updates:
        updates["location"] = updates["location"].strip()

    try:
        updated = await db.update(
            "storage_units",
            filters={"id": f"eq.{unit_id}"},
            payload=updates,
        )
    except SupabaseClientError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    if not updated:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Storage unit not found.")
    return await get_storage_unit_detail(unit_id, user, db)


async def archive_storage_unit(
    unit_id: str,
    user: AuthenticatedUser,
    db: SupabaseRestClient,
) -> StorageUnitResponse:
    return await update_storage_unit(
        unit_id,
        StorageUnitUpdate(status="archived"),
        user,
        db,
    )
