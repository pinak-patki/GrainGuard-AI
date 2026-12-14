"""Service layer orchestrating ML risk assessment persistence and queries."""

import asyncio
from datetime import datetime, timezone
import logging
import time
from typing import Any, Dict, List, Optional
from fastapi import HTTPException

from app.core.security import AuthenticatedUser
from app.core.supabase_client import SupabaseClientError, SupabaseRestClient
from app.ml.inference import get_loaded_artifacts, run_inference
from app.schemas.risk import AnomalyRecordResponse, RiskAssessmentResponse
from app.services.access_control import (
    get_authorized_batch,
    list_authorized_storage_units,
)

logger = logging.getLogger(__name__)

_THRESHOLD_CACHE_TTL_SEC = 60.0
_THRESHOLD_CACHE_EXPIRES = 0.0
_THRESHOLD_CACHE_BY_GRAIN: Dict[str, Dict[str, Any]] = {}

_PRIMARY_MODEL_ID_CACHE: Optional[str] = None
_PRIMARY_MODEL_ID_EXPIRES = 0.0


async def _get_primary_deployed_model_id(db: SupabaseRestClient) -> Optional[str]:
    """Resolve the active deployed fungal/ensemble model_registry ID (best-effort)."""
    global _PRIMARY_MODEL_ID_CACHE, _PRIMARY_MODEL_ID_EXPIRES
    use_cache = type(db) is SupabaseRestClient and db.base_url.startswith("http")
    now = time.monotonic()
    if use_cache and now < _PRIMARY_MODEL_ID_EXPIRES:
        return _PRIMARY_MODEL_ID_CACHE

    try:
        rows = await db.select(
            "model_registry",
            columns="id,task_type",
            filters={"deployment_status": "eq.deployed"},
            limit=10,
        )
    except Exception:
        return None

    model_id: Optional[str] = None
    for row in rows:
        if row.get("task_type") == "fungal_risk":
            model_id = row.get("id")
            break
    if not model_id and rows:
        model_id = rows[0].get("id")

    if use_cache and model_id:
        _PRIMARY_MODEL_ID_CACHE = model_id
        _PRIMARY_MODEL_ID_EXPIRES = now + 60.0
    return model_id


def invalidate_threshold_cache() -> None:
    """Clear cached grain risk thresholds after admin updates."""
    global _THRESHOLD_CACHE_EXPIRES
    _THRESHOLD_CACHE_EXPIRES = 0.0
    _THRESHOLD_CACHE_BY_GRAIN.clear()


async def get_cached_threshold_map(db: SupabaseRestClient) -> Dict[str, Dict[str, Any]]:
    """Return grain_type -> threshold mapping with bounded 60s TTL for real Supabase DBs."""
    global _THRESHOLD_CACHE_EXPIRES, _THRESHOLD_CACHE_BY_GRAIN
    use_cache = type(db) is SupabaseRestClient and db.base_url.startswith("http")
    now = time.monotonic()
    if use_cache and now < _THRESHOLD_CACHE_EXPIRES and _THRESHOLD_CACHE_BY_GRAIN:
        return _THRESHOLD_CACHE_BY_GRAIN

    try:
        rows = await db.select(
            "system_settings",
            columns="setting_key,value_json",
            filters={"category": "eq.risk_threshold"},
        )
    except SupabaseClientError:
        rows = []

    by_grain: Dict[str, Dict[str, Any]] = {}
    for row in rows:
        val = row.get("value_json") or {}
        g = str(val.get("grain_type", "")).lower()
        if g:
            by_grain[g] = val

    if use_cache and by_grain:
        _THRESHOLD_CACHE_BY_GRAIN = by_grain
        _THRESHOLD_CACHE_EXPIRES = now + _THRESHOLD_CACHE_TTL_SEC
    return by_grain


async def _load_grain_thresholds(
    grain_type: str, db: SupabaseRestClient
) -> Dict[str, Any]:
    by_grain = await get_cached_threshold_map(db)
    return by_grain.get(grain_type.lower()) or by_grain.get("default") or {}


async def assess_reading_and_persist(
    *,
    reading: Dict[str, Any],
    batch: Dict[str, Any],
    unit: Dict[str, Any],
    db: SupabaseRestClient,
) -> Dict[str, Any]:
    """Run ML inference on a newly stored reading and persist assessment & anomalies."""
    try:
        recent_history = await db.select(
            "sensor_readings",
            columns="id,temperature_c,relative_humidity_pct,grain_moisture_pct,co2_ppm,oxygen_pct,recorded_at",
            filters={"batch_id": f"eq.{batch['id']}"},
            order="recorded_at.desc",
            limit=10,
        )
    except SupabaseClientError:
        recent_history = []

    thresholds = await _load_grain_thresholds(batch.get("grain_type", "default"), db)
    result = run_inference(
        reading=reading,
        recent_history=recent_history,
        batch=batch,
        unit=unit,
        thresholds=thresholds,
    )

    now_iso = datetime.now(timezone.utc).isoformat()
    primary_model_id = await _get_primary_deployed_model_id(db)
    assessment_payload = {
        "storage_unit_id": unit["id"],
        "batch_id": batch["id"],
        "reading_id": reading["id"],
        "model_id": primary_model_id,
        "assessment_method": result["assessment_method"],
        "model_version": result["model_version"],
        "fungal_risk_level": result["fungal_risk_level"],
        "fungal_risk_score": result["fungal_risk_score"],
        "pest_risk_level": result["pest_risk_level"],
        "pest_risk_score": result["pest_risk_score"],
        "anomaly_detected": result["anomaly_detected"],
        "contributing_factors_json": result["contributing_factors"],
        "uncertainty_note": result["uncertainty_note"],
        "assessed_at": now_iso,
    }
    inserted = await db.insert("risk_assessments", assessment_payload)
    assessment = inserted[0]

    saved_anomalies: List[Dict[str, Any]] = []
    if result["anomalies"]:
        anom_rows = [
            {
                "storage_unit_id": unit["id"],
                "batch_id": batch["id"],
                "reading_id": reading["id"],
                "assessment_id": assessment["id"],
                "anomaly_type": a["anomaly_type"],
                "severity": a["severity"],
                "anomaly_score": a["anomaly_score"],
                "detector_name": a["detector_name"],
                "details_json": a["details_json"],
                "detected_at": now_iso,
            }
            for a in result["anomalies"]
        ]
        saved_anomalies = await db.insert("anomaly_records", anom_rows)

    # Best-effort update of last_inference_at in model_registry
    try:
        await db.update(
            "model_registry",
            filters={"deployment_status": "eq.deployed"},
            payload={"last_inference_at": now_iso},
        )
    except Exception:
        pass

    assessment["anomalies"] = saved_anomalies
    assessment["predicted_next_temp_c"] = result["predicted_next_temp_c"]
    return assessment


async def list_risk_assessments(
    user: AuthenticatedUser,
    db: SupabaseRestClient,
    *,
    storage_unit_id: Optional[str] = None,
    batch_id: Optional[str] = None,
    limit: int = 50,
) -> List[RiskAssessmentResponse]:
    units = await list_authorized_storage_units(user, db)
    if not units:
        return []
    unit_map = {u["id"]: u for u in units}

    filters: Dict[str, str] = {}
    if storage_unit_id:
        if storage_unit_id not in unit_map:
            raise HTTPException(status_code=403, detail="Unauthorized storage unit.")
        filters["storage_unit_id"] = f"eq.{storage_unit_id}"
    else:
        filters["storage_unit_id"] = f"in.({','.join(unit_map.keys())})"

    if batch_id:
        filters["batch_id"] = f"eq.{batch_id}"

    rows = await db.select(
        "risk_assessments",
        columns="*",
        filters=filters,
        order="assessed_at.desc",
        limit=max(1, min(limit, 100)),
    )
    if not rows:
        return []

    batch_ids = ",".join({r["batch_id"] for r in rows})
    reading_ids = ",".join({r["reading_id"] for r in rows})
    assessment_ids = ",".join(r["id"] for r in rows)

    batches, readings, anomalies = await asyncio.gather(
        db.select(
            "grain_batches",
            columns="id,batch_code,grain_type",
            filters={"id": f"in.({batch_ids})"},
        ),
        db.select(
            "sensor_readings",
            columns="id,source,temperature_c,relative_humidity_pct,grain_moisture_pct,co2_ppm,oxygen_pct,recorded_at",
            filters={"id": f"in.({reading_ids})"},
        ),
        db.select(
            "anomaly_records",
            columns="*",
            filters={"assessment_id": f"in.({assessment_ids})"},
            order="detected_at.desc",
        ),
    )
    batch_map = {b["id"]: b for b in batches}
    reading_map = {r["id"]: r for r in readings}
    anom_by_assessment: Dict[str, List[AnomalyRecordResponse]] = {}
    for a in anomalies:
        aid = a.get("assessment_id")
        if aid:
            anom_by_assessment.setdefault(aid, []).append(AnomalyRecordResponse(**a))

    results: List[RiskAssessmentResponse] = []
    for r in rows:
        b = batch_map.get(r["batch_id"], {})
        u = unit_map.get(r["storage_unit_id"], {})
        rd = reading_map.get(r["reading_id"])
        results.append(
            RiskAssessmentResponse(
                **r,
                reading_source=rd.get("source") if rd else None,
                storage_unit_name=u.get("name"),
                batch_code=b.get("batch_code"),
                grain_type=b.get("grain_type"),
                reading_snapshot=rd,
                anomalies=anom_by_assessment.get(r["id"], []),
            )
        )
    return results


async def evaluate_latest_for_batch(
    batch_id: str,
    user: AuthenticatedUser,
    db: SupabaseRestClient,
) -> RiskAssessmentResponse:
    batch, unit = await get_authorized_batch(batch_id, user, db)
    readings = await db.select(
        "sensor_readings",
        columns="*",
        filters={"batch_id": f"eq.{batch_id}"},
        order="recorded_at.desc",
        limit=1,
    )
    if not readings:
        raise HTTPException(
            status_code=404,
            detail="No sensor readings exist for this batch yet.",
        )
    saved = await assess_reading_and_persist(
        reading=readings[0], batch=batch, unit=unit, db=db
    )
    anoms = [AnomalyRecordResponse(**a) for a in saved.pop("anomalies", [])]
    saved.pop("predicted_next_temp_c", None)
    return RiskAssessmentResponse(
        **saved,
        reading_source=readings[0].get("source"),
        storage_unit_name=unit.get("name"),
        batch_code=batch.get("batch_code"),
        grain_type=batch.get("grain_type"),
        reading_snapshot=readings[0],
        anomalies=anoms,
    )


def get_deployed_models_metadata() -> Dict[str, Any]:
    artifacts = get_loaded_artifacts()
    return artifacts.evaluation_report
