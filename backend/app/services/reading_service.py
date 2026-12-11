"""Service layer for manual sensor reading submission and reading queries."""

from datetime import datetime, timezone
from typing import Optional
from fastapi import HTTPException, status

from app.core.security import AuthenticatedUser
from app.core.supabase_client import SupabaseClientError, SupabaseRestClient
from app.schemas.reading import (
    ManualReadingCreate,
    ReadingSource,
    SensorReadingListResponse,
    SensorReadingResponse,
)
from app.services.access_control import (
    get_authorized_batch,
    list_authorized_storage_units,
)
from app.services.reading_pipeline import process_new_reading


async def submit_manual_reading(
    payload: ManualReadingCreate,
    user: AuthenticatedUser,
    db: SupabaseRestClient,
) -> SensorReadingResponse:
    """Validate ownership/association and persist a manual sensor reading."""
    batch, unit = await get_authorized_batch(payload.batch_id, user, db)
    if batch["storage_unit_id"] != payload.storage_unit_id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Specified grain batch does not belong to the selected storage unit.",
        )
    if unit.get("status") == "archived" or batch.get("status") == "archived":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Cannot record readings for an archived storage unit or batch.",
        )

    recorded_at = (payload.recorded_at or datetime.now(timezone.utc)).isoformat()
    record = {
        "storage_unit_id": payload.storage_unit_id,
        "batch_id": payload.batch_id,
        "source": "manual",
        "simulation_session_id": None,
        "submitted_by": user.id,
        "device_id": None,
        "temperature_c": payload.temperature_c,
        "relative_humidity_pct": payload.relative_humidity_pct,
        "grain_moisture_pct": payload.grain_moisture_pct,
        "co2_ppm": payload.co2_ppm,
        "oxygen_pct": payload.oxygen_pct,
        "recorded_at": recorded_at,
        "metadata_json": {"notes": payload.notes.strip()} if payload.notes else {},
    }
    try:
        created = await db.insert("sensor_readings", record)
    except SupabaseClientError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    await process_new_reading(reading=created[0], batch=batch, unit=unit, db=db)
    return SensorReadingResponse(**created[0])


async def list_readings(
    user: AuthenticatedUser,
    db: SupabaseRestClient,
    *,
    storage_unit_id: Optional[str] = None,
    batch_id: Optional[str] = None,
    source: Optional[ReadingSource] = None,
    limit: int = 50,
) -> SensorReadingListResponse:
    """List authorized sensor readings with optional unit, batch, and source filters."""
    safe_limit = max(1, min(limit, 200))
    try:
        units = await list_authorized_storage_units(user, db)
        if not units:
            return SensorReadingListResponse(items=[], total=0)
        allowed_unit_ids = {u["id"] for u in units}

        filters = {}
        if storage_unit_id:
            if storage_unit_id not in allowed_unit_ids:
                raise HTTPException(
                    status_code=status.HTTP_403_FORBIDDEN,
                    detail="You are not authorized to view readings for this storage unit.",
                )
            filters["storage_unit_id"] = f"eq.{storage_unit_id}"
        else:
            filters["storage_unit_id"] = f"in.({','.join(allowed_unit_ids)})"

        if batch_id:
            filters["batch_id"] = f"eq.{batch_id}"
        if source:
            filters["source"] = f"eq.{source}"

        rows = await db.select(
            "sensor_readings",
            columns="*",
            filters=filters,
            order="recorded_at.desc",
            limit=safe_limit,
        )
    except SupabaseClientError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc

    items = [SensorReadingResponse(**row) for row in rows]
    return SensorReadingListResponse(items=items, total=len(items))
