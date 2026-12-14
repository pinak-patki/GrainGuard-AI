"""Business logic for the database-driven Main Dashboard (Module 2)."""

import asyncio
from collections import Counter
from typing import Any, Dict, List
from fastapi import HTTPException

from app.core.security import AuthenticatedUser
from app.core.supabase_client import SupabaseClientError, SupabaseRestClient
from app.schemas.dashboard import (
    ActivityItem,
    DashboardAlertItem,
    DashboardReadingItem,
    DashboardSummaryResponse,
    DashboardTrendPoint,
    RiskDistributionItem,
)
from app.services.access_control import list_authorized_storage_units

RISK_RANK = {"Low": 1, "Moderate": 2, "High": 3, "Critical": 4}


def _max_risk(a: str, b: str) -> str:
    return a if RISK_RANK.get(a, 0) >= RISK_RANK.get(b, 0) else b


async def get_dashboard_summary(
    user: AuthenticatedUser,
    db: SupabaseRestClient,
) -> DashboardSummaryResponse:
    """Aggregate real storage, batch, reading, risk, and alert data for the user."""
    try:
        units = await list_authorized_storage_units(user, db, include_archived=False)
        if not units:
            return DashboardSummaryResponse(
                risk_distribution=[
                    RiskDistributionItem(level=lvl, count=0)
                    for lvl in ("Low", "Moderate", "High", "Critical", "Unassessed")
                ]
            )

        unit_map = {u["id"]: u for u in units}
        unit_ids = ",".join(unit_map.keys())

        batches, readings, assessments, alerts, open_alert_rows = await asyncio.gather(
            db.select(
                "grain_batches",
                columns="id,storage_unit_id,batch_code,grain_type,status,created_at",
                filters={"storage_unit_id": f"in.({unit_ids})", "status": "neq.archived"},
                order="created_at.desc",
            ),
            db.select(
                "sensor_readings",
                columns="id,storage_unit_id,batch_id,source,temperature_c,relative_humidity_pct,grain_moisture_pct,co2_ppm,oxygen_pct,recorded_at",
                filters={"storage_unit_id": f"in.({unit_ids})"},
                order="recorded_at.desc",
                limit=60,
            ),
            db.select(
                "risk_assessments",
                columns="id,storage_unit_id,batch_id,fungal_risk_level,pest_risk_level,assessed_at",
                filters={"storage_unit_id": f"in.({unit_ids})"},
                order="assessed_at.desc",
                limit=100,
            ),
            db.select(
                "alerts",
                columns="id,storage_unit_id,batch_id,severity,title,message,source,status,created_at",
                filters={"storage_unit_id": f"in.({unit_ids})"},
                order="created_at.desc",
                limit=30,
            ),
            db.select(
                "alerts",
                columns="id",
                filters={"storage_unit_id": f"in.({unit_ids})", "status": "neq.resolved"},
                limit=1000,
            ),
        )
        batch_map = {b["id"]: b for b in batches}
    except SupabaseClientError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc

    # Latest assessment per storage unit & per batch
    latest_unit_risk: Dict[str, str] = {}
    latest_batch_risk: Dict[str, str] = {}
    for a in assessments:
        overall = _max_risk(
            a.get("fungal_risk_level", "Low"),
            a.get("pest_risk_level", "Low"),
        )
        latest_unit_risk.setdefault(a["storage_unit_id"], overall)
        latest_batch_risk.setdefault(a["batch_id"], overall)

    healthy_units = 0
    attention_units = 0
    high_risk_units = 0
    for uid in unit_map:
        risk = latest_unit_risk.get(uid, "Low")
        if risk in ("High", "Critical"):
            high_risk_units += 1
        elif risk == "Moderate":
            attention_units += 1
        else:
            healthy_units += 1

    # Risk distribution across active batches
    dist_counter: Counter[str] = Counter()
    for bid in batch_map:
        dist_counter[latest_batch_risk.get(bid, "Unassessed")] += 1
    risk_distribution = [
        RiskDistributionItem(level=lvl, count=dist_counter.get(lvl, 0))
        for lvl in ("Low", "Moderate", "High", "Critical", "Unassessed")
    ]

    latest_readings: List[DashboardReadingItem] = []
    trend_points: List[DashboardTrendPoint] = []
    for r in readings:
        u_name = unit_map.get(r["storage_unit_id"], {}).get("name", "Storage Unit")
        b_code = batch_map.get(r["batch_id"], {}).get("batch_code", "Batch")
        if len(latest_readings) < 10:
            latest_readings.append(
                DashboardReadingItem(
                    id=r["id"],
                    storage_unit_id=r["storage_unit_id"],
                    storage_unit_name=u_name,
                    batch_id=r["batch_id"],
                    batch_code=b_code,
                    source=r["source"],
                    temperature_c=float(r["temperature_c"]),
                    relative_humidity_pct=float(r["relative_humidity_pct"]),
                    grain_moisture_pct=float(r["grain_moisture_pct"]),
                    co2_ppm=float(r["co2_ppm"]),
                    oxygen_pct=float(r["oxygen_pct"]) if r.get("oxygen_pct") is not None else None,
                    recorded_at=r["recorded_at"],
                )
            )
        trend_points.append(
            DashboardTrendPoint(
                recorded_at=r["recorded_at"],
                storage_unit_name=u_name,
                batch_code=b_code,
                source=r["source"],
                temperature_c=float(r["temperature_c"]),
                grain_moisture_pct=float(r["grain_moisture_pct"]),
                relative_humidity_pct=float(r["relative_humidity_pct"]),
                co2_ppm=float(r["co2_ppm"]),
            )
        )
    trend_points.reverse()

    open_alerts = open_alert_rows
    recent_alerts = [
        DashboardAlertItem(
            id=a["id"],
            storage_unit_id=a["storage_unit_id"],
            batch_id=a["batch_id"],
            severity=a["severity"],
            title=a["title"],
            message=a["message"],
            source=a["source"],
            status=a["status"],
            created_at=a["created_at"],
        )
        for a in alerts[:6]
    ]

    activity: List[ActivityItem] = []
    for u in units[:4]:
        if u.get("created_at"):
            activity.append(
                ActivityItem(
                    id=f"unit-{u['id']}",
                    event_type="storage_unit",
                    title=f"Storage unit registered: {u['name']}",
                    subtitle=f"{u['storage_type']} • {u['capacity_kg']} kg",
                    timestamp=u["created_at"],
                )
            )
    for b in batches[:4]:
        if b.get("created_at"):
            activity.append(
                ActivityItem(
                    id=f"batch-{b['id']}",
                    event_type="grain_batch",
                    title=f"Grain batch {b['batch_code']} ({b['grain_type']})",
                    subtitle=f"Unit: {unit_map.get(b['storage_unit_id'], {}).get('name', 'Unknown')}",
                    timestamp=b["created_at"],
                )
            )
    for a in alerts[:4]:
        activity.append(
            ActivityItem(
                id=f"alert-{a['id']}",
                event_type="alert",
                title=a["title"],
                subtitle=f"{a['severity']} • {a['status']}",
                timestamp=a["created_at"],
            )
        )
    activity.sort(key=lambda item: item.timestamp, reverse=True)

    return DashboardSummaryResponse(
        total_storage_units=len(units),
        total_grain_batches=len(batches),
        healthy_storage_units=healthy_units,
        attention_storage_units=attention_units,
        high_risk_storage_units=high_risk_units,
        open_alerts_count=len(open_alerts),
        recent_alerts=recent_alerts,
        latest_readings=latest_readings,
        environmental_trends=trend_points,
        risk_distribution=risk_distribution,
        recent_activity=activity[:8],
    )
