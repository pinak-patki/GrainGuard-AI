"""Business logic for Grain Batch management (Module 4)."""

from typing import Any, Dict, List, Optional
from fastapi import HTTPException, status

from app.core.security import AuthenticatedUser
from app.core.supabase_client import SupabaseClientError, SupabaseRestClient
from app.schemas.batch import (
    BatchHistoryResponse,
    GrainBatchCreate,
    GrainBatchListResponse,
    GrainBatchResponse,
    GrainBatchUpdate,
)
from app.services.access_control import (
    get_authorized_batch,
    get_authorized_storage_unit,
    list_authorized_storage_units,
)
from app.services.risk_service import get_cached_threshold_map


async def _load_threshold_map(db: SupabaseRestClient) -> Dict[str, Dict[str, Any]]:
    return await get_cached_threshold_map(db)


async def _validate_unit_capacity(
    unit: Dict[str, Any],
    incoming_qty: float,
    db: SupabaseRestClient,
    *,
    exclude_batch_id: Optional[str] = None,
) -> None:
    if unit.get("status") == "archived":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Cannot assign an active batch to an archived storage unit.",
        )

    existing_batches = await db.select(
        "grain_batches",
        columns="id,quantity_kg,status",
        filters={"storage_unit_id": f"eq.{unit['id']}"},
    )
    used_kg = sum(
        float(b.get("quantity_kg", 0) or 0)
        for b in existing_batches
        if b.get("id") != exclude_batch_id and b.get("status") in ("active", "quarantined")
    )
    capacity_kg = float(unit.get("capacity_kg", 0) or 0)
    if used_kg + incoming_qty > capacity_kg:
        remaining = max(0.0, capacity_kg - used_kg)
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=(
                f"Batch quantity ({incoming_qty:.2f} kg) exceeds remaining storage capacity "
                f"({remaining:.2f} kg available of {capacity_kg:.2f} kg)."
            ),
        )


def _format_batch(
    batch: Dict[str, Any],
    unit_names: Dict[str, str],
    thresholds: Dict[str, Dict[str, Any]],
    latest_reading: Optional[Dict[str, Any]] = None,
    latest_assessment: Optional[Dict[str, Any]] = None,
) -> GrainBatchResponse:
    grain_type = batch["grain_type"]
    grain_thresholds = thresholds.get(grain_type) or thresholds.get("default") or {}
    return GrainBatchResponse(
        id=batch["id"],
        storage_unit_id=batch["storage_unit_id"],
        storage_unit_name=unit_names.get(batch["storage_unit_id"]),
        created_by=batch["created_by"],
        batch_code=batch["batch_code"],
        grain_type=grain_type,
        variety=batch.get("variety"),
        quantity_kg=float(batch["quantity_kg"]),
        storage_date=batch["storage_date"],
        initial_moisture_pct=(
            float(batch["initial_moisture_pct"])
            if batch.get("initial_moisture_pct") is not None
            else None
        ),
        status=batch.get("status", "active"),
        notes=batch.get("notes"),
        risk_thresholds=grain_thresholds,
        latest_reading=latest_reading,
        latest_assessment=latest_assessment,
        created_at=batch.get("created_at"),
        updated_at=batch.get("updated_at"),
    )


async def list_grain_batches(
    user: AuthenticatedUser,
    db: SupabaseRestClient,
    *,
    storage_unit_id: Optional[str] = None,
) -> GrainBatchListResponse:
    try:
        units = await list_authorized_storage_units(user, db)
        if not units:
            return GrainBatchListResponse(items=[], total=0)

        unit_names = {u["id"]: u["name"] for u in units}
        if storage_unit_id:
            if storage_unit_id not in unit_names:
                raise HTTPException(
                    status_code=status.HTTP_403_FORBIDDEN,
                    detail="You are not authorized to access this storage unit.",
                )
            filters = {"storage_unit_id": f"eq.{storage_unit_id}"}
        else:
            unit_ids = ",".join(unit_names.keys())
            filters = {"storage_unit_id": f"in.({unit_ids})"}

        batches = await db.select(
            "grain_batches",
            columns="*",
            filters=filters,
            order="created_at.desc",
        )
        thresholds = await _load_threshold_map(db)

        latest_readings_by_batch: Dict[str, Dict[str, Any]] = {}
        latest_assessments_by_batch: Dict[str, Dict[str, Any]] = {}
        if batches:
            batch_ids = ",".join(b["id"] for b in batches)
            readings = await db.select(
                "sensor_readings",
                columns="id,batch_id,source,temperature_c,relative_humidity_pct,grain_moisture_pct,co2_ppm,oxygen_pct,recorded_at",
                filters={"batch_id": f"in.({batch_ids})"},
                order="recorded_at.desc",
                limit=200,
            )
            for r in readings:
                latest_readings_by_batch.setdefault(r["batch_id"], r)

            assessments = await db.select(
                "risk_assessments",
                columns="id,batch_id,fungal_risk_level,pest_risk_level,anomaly_detected,model_version,assessed_at",
                filters={"batch_id": f"in.({batch_ids})"},
                order="assessed_at.desc",
                limit=200,
            )
            for a in assessments:
                latest_assessments_by_batch.setdefault(a["batch_id"], a)

    except SupabaseClientError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc

    items = [
        _format_batch(
            b,
            unit_names,
            thresholds,
            latest_readings_by_batch.get(b["id"]),
            latest_assessments_by_batch.get(b["id"]),
        )
        for b in batches
    ]
    return GrainBatchListResponse(items=items, total=len(items))


async def create_grain_batch(
    payload: GrainBatchCreate,
    user: AuthenticatedUser,
    db: SupabaseRestClient,
) -> GrainBatchResponse:
    unit = await get_authorized_storage_unit(payload.storage_unit_id, user, db)
    await _validate_unit_capacity(unit, payload.quantity_kg, db)

    record = {
        "storage_unit_id": payload.storage_unit_id,
        "created_by": user.id,
        "batch_code": payload.batch_code.strip(),
        "grain_type": payload.grain_type,
        "variety": payload.variety.strip() if payload.variety else None,
        "quantity_kg": payload.quantity_kg,
        "storage_date": payload.storage_date.isoformat(),
        "initial_moisture_pct": payload.initial_moisture_pct,
        "status": "active",
        "notes": payload.notes.strip() if payload.notes else None,
    }
    try:
        created = await db.insert("grain_batches", record)
        thresholds = await _load_threshold_map(db)
    except SupabaseClientError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    return _format_batch(created[0], {unit["id"]: unit["name"]}, thresholds)


async def update_grain_batch(
    batch_id: str,
    payload: GrainBatchUpdate,
    user: AuthenticatedUser,
    db: SupabaseRestClient,
) -> GrainBatchResponse:
    existing, current_unit = await get_authorized_batch(batch_id, user, db)
    target_unit = current_unit
    if payload.storage_unit_id and payload.storage_unit_id != current_unit["id"]:
        target_unit = await get_authorized_storage_unit(payload.storage_unit_id, user, db)

    new_status = payload.status or existing.get("status", "active")
    new_qty = payload.quantity_kg if payload.quantity_kg is not None else float(existing["quantity_kg"])
    if new_status in ("active", "quarantined"):
        await _validate_unit_capacity(target_unit, new_qty, db, exclude_batch_id=batch_id)

    updates = payload.model_dump(exclude_none=True)
    if "storage_date" in updates:
        updates["storage_date"] = updates["storage_date"].isoformat()
    if "batch_code" in updates:
        updates["batch_code"] = updates["batch_code"].strip()

    try:
        if updates:
            updated = await db.update(
                "grain_batches",
                filters={"id": f"eq.{batch_id}"},
                payload=updates,
            )
            row = updated[0]
        else:
            row = existing
        thresholds = await _load_threshold_map(db)
    except SupabaseClientError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    return _format_batch(row, {target_unit["id"]: target_unit["name"]}, thresholds)


async def get_grain_batch_history(
    batch_id: str,
    user: AuthenticatedUser,
    db: SupabaseRestClient,
) -> BatchHistoryResponse:
    batch, unit = await get_authorized_batch(batch_id, user, db)
    thresholds = await _load_threshold_map(db)
    readings = await db.select(
        "sensor_readings",
        columns="*",
        filters={"batch_id": f"eq.{batch_id}"},
        order="recorded_at.desc",
        limit=100,
    )
    assessments = await db.select(
        "risk_assessments",
        columns="*",
        filters={"batch_id": f"eq.{batch_id}"},
        order="assessed_at.desc",
        limit=50,
    )
    alerts = await db.select(
        "alerts",
        columns="*",
        filters={"batch_id": f"eq.{batch_id}"},
        order="created_at.desc",
        limit=50,
    )
    formatted = _format_batch(
        batch,
        {unit["id"]: unit["name"]},
        thresholds,
        readings[0] if readings else None,
        assessments[0] if assessments else None,
    )
    return BatchHistoryResponse(
        batch=formatted,
        readings=readings,
        assessments=assessments,
        alerts=alerts,
    )
