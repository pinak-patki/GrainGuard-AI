"""Historical analytics aggregation service (Module 12)."""

import asyncio
from collections import Counter
from datetime import date, datetime, timezone
from typing import Any, Dict, List, Optional
from fastapi import HTTPException

from app.core.security import AuthenticatedUser
from app.core.supabase_client import SupabaseClientError, SupabaseRestClient
from app.schemas.analytics import (
    AnalyticsOverviewResponse,
    AnalyticsSummaryStats,
    AnalyticsTimePoint,
    StorageUnitComparisonItem,
)
from app.services.access_control import list_authorized_storage_units


def _in_date_range(iso_ts: Any, start_date: Optional[date], end_date: Optional[date]) -> bool:
    if not start_date and not end_date:
        return True
    try:
        dt = datetime.fromisoformat(str(iso_ts).replace("Z", "+00:00"))
        d = dt.date()
        if start_date and d < start_date:
            return False
        if end_date and d > end_date:
            return False
        return True
    except Exception:
        return True


async def get_analytics_overview(
    user: AuthenticatedUser,
    db: SupabaseRestClient,
    *,
    storage_unit_id: Optional[str] = None,
    batch_id: Optional[str] = None,
    source: Optional[str] = None,
    start_date: Optional[date] = None,
    end_date: Optional[date] = None,
    limit: int = 200,
) -> AnalyticsOverviewResponse:
    """Compute historical analytics & unit comparisons from stored DB records and ML outputs."""
    units = await list_authorized_storage_units(user, db, include_archived=True)
    if not units:
        return AnalyticsOverviewResponse(summary=AnalyticsSummaryStats())

    unit_map = {u["id"]: u for u in units}
    if storage_unit_id and storage_unit_id not in unit_map:
        raise HTTPException(status_code=403, detail="Unauthorized storage unit.")

    target_unit_ids = [storage_unit_id] if storage_unit_id else list(unit_map.keys())
    unit_ids_csv = ",".join(target_unit_ids)

    try:
        batches = await db.select(
            "grain_batches",
            columns="id,storage_unit_id,batch_code,grain_type,status",
            filters={"storage_unit_id": f"in.({unit_ids_csv})"},
        )
        batch_map = {b["id"]: b for b in batches}

        r_filters: Dict[str, str] = {"storage_unit_id": f"in.({unit_ids_csv})"}
        if batch_id:
            if batch_id not in batch_map:
                raise HTTPException(status_code=403, detail="Unauthorized grain batch.")
            r_filters["batch_id"] = f"eq.{batch_id}"
        if source:
            r_filters["source"] = f"eq.{source}"

        a_filters: Dict[str, str] = {"storage_unit_id": f"in.({unit_ids_csv})"}
        if batch_id:
            a_filters["batch_id"] = f"eq.{batch_id}"

        readings, assessments, anomalies, alerts = await asyncio.gather(
            db.select(
                "sensor_readings",
                columns="*",
                filters=r_filters,
                order="recorded_at.desc",
                limit=max(1, min(limit, 500)),
            ),
            db.select(
                "risk_assessments",
                columns="*",
                filters=a_filters,
                order="assessed_at.desc",
                limit=500,
            ),
            db.select(
                "anomaly_records",
                columns="id,storage_unit_id,batch_id,severity,detected_at",
                filters=a_filters,
                order="detected_at.desc",
                limit=500,
            ),
            db.select(
                "alerts",
                columns="id,storage_unit_id,batch_id,severity,status,created_at",
                filters=a_filters,
                order="created_at.desc",
                limit=500,
            ),
        )
    except SupabaseClientError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc

    readings = [r for r in readings if _in_date_range(r.get("recorded_at"), start_date, end_date)]
    assessments = [a for a in assessments if _in_date_range(a.get("assessed_at"), start_date, end_date)]
    anomalies = [a for a in anomalies if _in_date_range(a.get("detected_at"), start_date, end_date)]
    alerts = [a for a in alerts if _in_date_range(a.get("created_at"), start_date, end_date)]

    assessment_by_reading: Dict[str, Dict[str, Any]] = {}
    for a in assessments:
        assessment_by_reading.setdefault(a["reading_id"], a)

    # Time series (chronological)
    time_series: List[AnalyticsTimePoint] = []
    temps, moistures, rhs, co2s = [], [], [], []
    source_counts = Counter()

    for r in reversed(readings):
        t = float(r["temperature_c"])
        m = float(r["grain_moisture_pct"])
        h = float(r["relative_humidity_pct"])
        c = float(r["co2_ppm"])
        temps.append(t)
        moistures.append(m)
        rhs.append(h)
        co2s.append(c)
        source_counts[r["source"]] += 1

        ass = assessment_by_reading.get(r["id"], {})
        time_series.append(
            AnalyticsTimePoint(
                recorded_at=r["recorded_at"],
                storage_unit_id=r["storage_unit_id"],
                storage_unit_name=unit_map.get(r["storage_unit_id"], {}).get("name", "Unit"),
                batch_id=r["batch_id"],
                batch_code=batch_map.get(r["batch_id"], {}).get("batch_code", "Batch"),
                source=r["source"],
                temperature_c=t,
                grain_moisture_pct=m,
                relative_humidity_pct=h,
                co2_ppm=c,
                fungal_risk_score=(
                    float(ass["fungal_risk_score"])
                    if ass.get("fungal_risk_score") is not None
                    else None
                ),
                fungal_risk_level=ass.get("fungal_risk_level"),
                pest_risk_score=(
                    float(ass["pest_risk_score"])
                    if ass.get("pest_risk_score") is not None
                    else None
                ),
                pest_risk_level=ass.get("pest_risk_level"),
                anomaly_detected=bool(ass.get("anomaly_detected", False)),
            )
        )

    summary = AnalyticsSummaryStats(
        total_readings=len(readings),
        simulated_readings=source_counts.get("simulated", 0),
        manual_readings=source_counts.get("manual", 0),
        iot_readings=source_counts.get("iot", 0),
        total_assessments=len(assessments),
        total_anomalies=len(anomalies),
        total_alerts=len(alerts),
        open_alerts=sum(1 for al in alerts if al.get("status") != "resolved"),
        avg_temperature_c=round(sum(temps) / len(temps), 2) if temps else None,
        max_temperature_c=round(max(temps), 2) if temps else None,
        avg_moisture_pct=round(sum(moistures) / len(moistures), 2) if moistures else None,
        max_moisture_pct=round(max(moistures), 2) if moistures else None,
        avg_humidity_pct=round(sum(rhs) / len(rhs), 2) if rhs else None,
        avg_co2_ppm=round(sum(co2s) / len(co2s), 1) if co2s else None,
        max_co2_ppm=round(max(co2s), 1) if co2s else None,
    )

    # Storage unit comparisons
    comparisons: List[StorageUnitComparisonItem] = []
    for uid in target_unit_ids:
        u = unit_map[uid]
        u_readings = [r for r in readings if r["storage_unit_id"] == uid]
        u_batches = [
            b for b in batches if b["storage_unit_id"] == uid and b.get("status") != "archived"
        ]
        u_assessments = [a for a in assessments if a["storage_unit_id"] == uid]
        u_open_alerts = sum(
            1 for al in alerts if al["storage_unit_id"] == uid and al.get("status") != "resolved"
        )
        comparisons.append(
            StorageUnitComparisonItem(
                storage_unit_id=uid,
                storage_unit_name=u["name"],
                storage_type=u["storage_type"],
                is_hermetic=bool(u.get("is_hermetic", True)),
                active_batches_count=len(u_batches),
                readings_count=len(u_readings),
                avg_temp_c=(
                    round(sum(float(r["temperature_c"]) for r in u_readings) / len(u_readings), 2)
                    if u_readings
                    else None
                ),
                max_moisture_pct=(
                    round(max(float(r["grain_moisture_pct"]) for r in u_readings), 2)
                    if u_readings
                    else None
                ),
                max_co2_ppm=(
                    round(max(float(r["co2_ppm"]) for r in u_readings), 1)
                    if u_readings
                    else None
                ),
                latest_fungal_risk=(
                    u_assessments[0].get("fungal_risk_level") if u_assessments else None
                ),
                latest_pest_risk=(
                    u_assessments[0].get("pest_risk_level") if u_assessments else None
                ),
                open_alerts_count=u_open_alerts,
            )
        )

    risk_counts = Counter(a.get("fungal_risk_level", "Low") for a in assessments)
    alert_counts = Counter(al.get("severity", "Low") for al in alerts)
    model_versions = sorted({str(a.get("model_version", "")) for a in assessments if a.get("model_version")})

    return AnalyticsOverviewResponse(
        summary=summary,
        time_series=time_series,
        storage_comparisons=comparisons,
        risk_level_counts=dict(risk_counts),
        alert_severity_counts=dict(alert_counts),
        model_versions_used=model_versions,
    )
