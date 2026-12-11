"""Alert generation (with deduplication) and lifecycle management (Module 9)."""

from datetime import datetime, timezone
from typing import Any, Dict, List, Optional
from fastapi import HTTPException, status

from app.core.security import AuthenticatedUser
from app.core.supabase_client import SupabaseClientError, SupabaseRestClient
from app.schemas.alert import (
    AlertResponse,
    AlertSeverity,
    AlertStatus,
    AlertSummaryCounts,
    ReadingSource,
    RecommendationResponse,
)
from app.services.access_control import (
    get_authorized_storage_unit,
    list_authorized_storage_units,
)
from app.services.notification_service import notification_dispatcher


async def _find_open_alert_by_dedup_key(
    dedup_key: str, db: SupabaseRestClient
) -> Optional[Dict[str, Any]]:
    rows = await db.select(
        "alerts",
        columns="id,status,severity,dedup_key",
        filters={"dedup_key": f"eq.{dedup_key}", "status": "neq.resolved"},
        limit=1,
    )
    return rows[0] if rows else None


async def generate_alerts_for_assessment(
    *,
    reading: Dict[str, Any],
    assessment: Dict[str, Any],
    anomalies: List[Dict[str, Any]],
    batch: Dict[str, Any],
    unit: Dict[str, Any],
    db: SupabaseRestClient,
) -> List[Dict[str, Any]]:
    """Evaluate assessment & anomalies and insert deduplicated alerts."""
    source = str(reading.get("source", "manual"))
    source_tag = "[Simulated] " if source == "simulated" else ""
    batch_code = batch.get("batch_code", "Batch")
    unit_name = unit.get("name", "Storage Unit")

    candidates: List[Dict[str, Any]] = []

    fungal_level = assessment.get("fungal_risk_level", "Low")
    if fungal_level in ("Moderate", "High", "Critical"):
        candidates.append({
            "alert_type": "fungal_risk_threshold",
            "severity": fungal_level,
            "title": f"{source_tag}{fungal_level} Fungal-Risk Conditions in {batch_code}",
            "message": (
                f"{unit_name} ({batch_code}): Environmental moisture ({reading['grain_moisture_pct']}%) "
                f"and RH ({reading['relative_humidity_pct']}%) indicate {fungal_level.lower()} "
                f"fungal growth suitability (does not confirm contamination)."
            ),
            "dedup_key": f"fungal:{batch['id']}:{fungal_level}:{source}",
            "anomaly_id": None,
        })

    pest_level = assessment.get("pest_risk_level", "Low")
    if pest_level in ("Moderate", "High", "Critical"):
        candidates.append({
            "alert_type": "pest_risk_indicator",
            "severity": pest_level,
            "title": f"{source_tag}{pest_level} Potential Pest-Activity Indicator in {batch_code}",
            "message": (
                f"{unit_name} ({batch_code}): Temperature ({reading['temperature_c']}°C) and CO2 "
                f"({reading['co2_ppm']} ppm) match {pest_level.lower()} pest suitability patterns "
                f"(potential risk indicator only; physical inspection required)."
            ),
            "dedup_key": f"pest:{batch['id']}:{pest_level}:{source}",
            "anomaly_id": None,
        })

    for anom in anomalies:
        anom_type = anom.get("anomaly_type", "environmental_anomaly")
        sev = anom.get("severity", "Moderate")
        candidates.append({
            "alert_type": f"anomaly:{anom_type}",
            "severity": sev,
            "title": f"{source_tag}Anomaly Detected ({anom_type.replace('_', ' ')}) in {batch_code}",
            "message": (
                f"{unit_name} ({batch_code}): {anom_type.replace('_', ' ')} flagged by "
                f"{anom.get('detector_name', 'detector')} at {reading['temperature_c']}°C, "
                f"{reading['grain_moisture_pct']}% moisture, {reading['co2_ppm']} ppm CO2."
            ),
            "dedup_key": f"anomaly:{batch['id']}:{anom_type}:{sev}:{source}",
            "anomaly_id": anom.get("id"),
        })

    created_alerts: List[Dict[str, Any]] = []
    for cand in candidates:
        existing = await _find_open_alert_by_dedup_key(cand["dedup_key"], db)
        if existing:
            continue

        row = {
            "storage_unit_id": unit["id"],
            "batch_id": batch["id"],
            "reading_id": reading["id"],
            "assessment_id": assessment["id"],
            "anomaly_id": cand["anomaly_id"],
            "alert_type": cand["alert_type"],
            "severity": cand["severity"],
            "title": cand["title"],
            "message": cand["message"],
            "source": source,
            "dedup_key": cand["dedup_key"],
            "status": "unread",
        }
        inserted = await db.insert("alerts", row)
        if inserted:
            alert_obj = inserted[0]
            created_alerts.append(alert_obj)
            await notification_dispatcher.dispatch(alert_obj)

    return created_alerts


async def list_alerts(
    user: AuthenticatedUser,
    db: SupabaseRestClient,
    *,
    status_filter: Optional[AlertStatus] = None,
    severity_filter: Optional[AlertSeverity] = None,
    source_filter: Optional[ReadingSource] = None,
    storage_unit_id: Optional[str] = None,
    batch_id: Optional[str] = None,
    limit: int = 50,
) -> List[AlertResponse]:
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

    if status_filter:
        filters["status"] = f"eq.{status_filter}"
    if severity_filter:
        filters["severity"] = f"eq.{severity_filter}"
    if source_filter:
        filters["source"] = f"eq.{source_filter}"
    if batch_id:
        filters["batch_id"] = f"eq.{batch_id}"

    try:
        rows = await db.select(
            "alerts",
            columns="*",
            filters=filters,
            order="created_at.desc",
            limit=max(1, min(limit, 100)),
        )
        if not rows:
            return []

        batch_ids = ",".join({r["batch_id"] for r in rows})
        alert_ids = ",".join(r["id"] for r in rows)
        batches = await db.select(
            "grain_batches",
            columns="id,batch_code",
            filters={"id": f"in.({batch_ids})"},
        )
        batch_map = {b["id"]: b["batch_code"] for b in batches}

        recs = await db.select(
            "recommendations",
            columns="*",
            filters={"alert_id": f"in.({alert_ids})"},
            order="created_at.desc",
        )
        recs_by_alert: Dict[str, List[RecommendationResponse]] = {}
        for rec in recs:
            aid = rec.get("alert_id")
            if aid:
                recs_by_alert.setdefault(aid, []).append(
                    RecommendationResponse(
                        **rec,
                        storage_unit_name=unit_map.get(rec["storage_unit_id"], {}).get("name"),
                        batch_code=batch_map.get(rec["batch_id"]),
                    )
                )
    except SupabaseClientError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc

    return [
        AlertResponse(
            **r,
            storage_unit_name=unit_map.get(r["storage_unit_id"], {}).get("name"),
            batch_code=batch_map.get(r["batch_id"]),
            recommendations=recs_by_alert.get(r["id"], []),
        )
        for r in rows
    ]


async def get_alert_counts(
    user: AuthenticatedUser, db: SupabaseRestClient
) -> AlertSummaryCounts:
    units = await list_authorized_storage_units(user, db)
    if not units:
        return AlertSummaryCounts(
            total=0, unread=0, acknowledged=0, resolved=0, critical_open=0, high_open=0
        )
    unit_ids = ",".join(u["id"] for u in units)
    rows = await db.select(
        "alerts",
        columns="id,status,severity",
        filters={"storage_unit_id": f"in.({unit_ids})"},
        limit=200,
    )
    unread = sum(1 for r in rows if r["status"] == "unread")
    acked = sum(1 for r in rows if r["status"] == "acknowledged")
    resolved = sum(1 for r in rows if r["status"] == "resolved")
    crit_open = sum(1 for r in rows if r["status"] != "resolved" and r["severity"] == "Critical")
    high_open = sum(1 for r in rows if r["status"] != "resolved" and r["severity"] == "High")
    return AlertSummaryCounts(
        total=len(rows),
        unread=unread,
        acknowledged=acked,
        resolved=resolved,
        critical_open=crit_open,
        high_open=high_open,
    )


async def transition_alert_status(
    alert_id: str,
    target_status: AlertStatus,
    user: AuthenticatedUser,
    db: SupabaseRestClient,
) -> AlertResponse:
    alert = await db.select_one(
        "alerts",
        columns="*",
        filters={"id": f"eq.{alert_id}"},
    )
    if not alert:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Alert not found.")

    unit = await get_authorized_storage_unit(alert["storage_unit_id"], user, db)
    now_iso = datetime.now(timezone.utc).isoformat()
    updates: Dict[str, Any] = {"status": target_status}

    if target_status == "acknowledged":
        updates["acknowledged_by"] = user.id
        updates["acknowledged_at"] = now_iso
    elif target_status == "resolved":
        if not alert.get("acknowledged_by"):
            updates["acknowledged_by"] = user.id
            updates["acknowledged_at"] = now_iso
        updates["resolved_by"] = user.id
        updates["resolved_at"] = now_iso

    updated = await db.update(
        "alerts",
        filters={"id": f"eq.{alert_id}"},
        payload=updates,
    )
    row = updated[0] if updated else alert
    batch = await db.select_one(
        "grain_batches", columns="id,batch_code", filters={"id": f"eq.{row['batch_id']}"}
    )
    return AlertResponse(
        **row,
        storage_unit_name=unit.get("name"),
        batch_code=batch.get("batch_code") if batch else None,
        recommendations=[],
    )
