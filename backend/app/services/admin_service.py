"""Business logic for Platform Administration & Organization Management (Module 13)."""

import asyncio
from datetime import date, datetime, timezone
from pathlib import Path
import time
from typing import Any, Dict, List, Optional
from fastapi import HTTPException, status

from app.core.config import get_settings
from app.core.security import AuthenticatedUser, invalidate_user_profile_cache
from app.core.supabase_client import SupabaseClientError, SupabaseRestClient
from app.ml.inference import get_loaded_artifacts
from app.schemas.admin import (
    AdminDashboardOverview,
    AdminDatasetCreate,
    AdminDatasetValidateRequest,
    AdminModelRegisterRequest,
    AdminOrganizationCreate,
    AdminOrganizationUpdate,
    AdminRiskConfigUpdate,
    AdminSimulatorConfigUpdate,
    AdminUserUpdateRequest,
    ServiceHealthItem,
)
from app.services.audit_service import record_audit_log
from app.services.risk_service import get_cached_threshold_map, invalidate_threshold_cache
from app.simulator.manager import simulator_manager

RISK_RANK = {"Low": 1, "Moderate": 2, "High": 3, "Critical": 4}


def _max_risk(a: str, b: str) -> str:
    return a if RISK_RANK.get(a, 0) >= RISK_RANK.get(b, 0) else b


def _in_date_range(iso_ts: Any, start_date: Optional[date], end_date: Optional[date]) -> bool:
    if not start_date and not end_date:
        return True
    try:
        dt = datetime.fromisoformat(str(iso_ts).replace("Z", "+00:00")).date()
        if start_date and dt < start_date:
            return False
        if end_date and dt > end_date:
            return False
        return True
    except Exception:
        return True


def _resolve_artifact_dir() -> Path:
    settings = get_settings()
    artifact_dir = Path(settings.ml_artifact_dir)
    if not artifact_dir.is_absolute():
        artifact_dir = Path(__file__).resolve().parents[2] / artifact_dir
    return artifact_dir


async def _check_database_health(db: SupabaseRestClient) -> tuple[ServiceHealthItem, Dict[str, List[Dict[str, Any]]]]:
    t0 = time.perf_counter()
    try:
        results = await asyncio.wait_for(
            asyncio.gather(
                db.select("profiles", columns="id,is_active", limit=1000),
                db.select("organizations", columns="id,is_active", limit=1000),
                db.select("storage_units", columns="id", limit=1000),
                db.select("grain_batches", columns="id", limit=1000),
                db.select("alerts", columns="id,status,severity", limit=1000),
                db.select("simulation_sessions", columns="id,status", limit=1000),
                db.select("model_registry", columns="id,deployment_status", limit=200),
                db.select("datasets", columns="id,validation_status", limit=200),
            ),
            timeout=6.0,
        )
        latency_ms = round((time.perf_counter() - t0) * 1000.0, 1)
        data = {
            "profiles": results[0],
            "organizations": results[1],
            "storage_units": results[2],
            "grain_batches": results[3],
            "alerts": results[4],
            "simulation_sessions": results[5],
            "model_registry": results[6],
            "datasets": results[7],
        }
        return (
            ServiceHealthItem(
                status="healthy",
                detail="Supabase / PostgREST query succeeded.",
                latency_ms=latency_ms,
            ),
            data,
        )
    except asyncio.TimeoutError:
        return (
            ServiceHealthItem(
                status="unavailable",
                detail="Database health check timed out.",
                latency_ms=round((time.perf_counter() - t0) * 1000.0, 1),
            ),
            {},
        )
    except Exception as exc:
        return (
            ServiceHealthItem(
                status="unavailable",
                detail=f"Database connectivity error ({type(exc).__name__}).",
                latency_ms=round((time.perf_counter() - t0) * 1000.0, 1),
            ),
            {},
        )


def _check_ml_health() -> ServiceHealthItem:
    t0 = time.perf_counter()
    expected = (
        "fungal_risk_model_v1.joblib",
        "pest_risk_model_v1.joblib",
        "temp_forecast_model_v1.joblib",
        "anomaly_detector_v1.joblib",
    )
    artifact_dir = _resolve_artifact_dir()
    missing = [name for name in expected if not (artifact_dir / name).is_file()]
    if missing:
        return ServiceHealthItem(
            status="unavailable",
            detail=f"Missing {len(missing)} ML artifact(s): {', '.join(missing)}.",
            latency_ms=round((time.perf_counter() - t0) * 1000.0, 1),
        )
    try:
        artifacts = get_loaded_artifacts()
        loaded_count = sum(
            1
            for b in (
                artifacts.fungal_bundle,
                artifacts.pest_bundle,
                artifacts.forecast_bundle,
                artifacts.anomaly_bundle,
            )
            if isinstance(b, dict) and b.get("model") is not None
        )
        status_val = "healthy" if loaded_count == 4 else "degraded"
        return ServiceHealthItem(
            status=status_val,
            detail=f"{loaded_count}/4 ML inference models loaded and ready.",
            latency_ms=round((time.perf_counter() - t0) * 1000.0, 1),
        )
    except Exception as exc:
        return ServiceHealthItem(
            status="unavailable",
            detail=f"ML artifact load failure ({type(exc).__name__}).",
            latency_ms=round((time.perf_counter() - t0) * 1000.0, 1),
        )


async def get_admin_overview(db: SupabaseRestClient) -> AdminDashboardOverview:
    checked_at = datetime.now(timezone.utc).isoformat()
    settings = get_settings()

    db_health, data = await _check_database_health(db)
    ml_health = _check_ml_health()
    api_health = ServiceHealthItem(
        status="healthy",
        detail=f"{settings.app_name} v{settings.app_version} ({settings.environment}) responsive.",
        latency_ms=0.1,
    )

    sessions = data.get("simulation_sessions", [])
    running_sim = sum(1 for s in sessions if s.get("status") == "running")
    stopped_sim = sum(1 for s in sessions if s.get("status") == "stopped")
    failed_sim = sum(1 for s in sessions if s.get("status") == "error")

    if db_health.status == "unavailable":
        sim_health = ServiceHealthItem(
            status="unknown",
            detail="Simulator status unknown because database check failed.",
        )
    elif failed_sim > 0:
        sim_health = ServiceHealthItem(
            status="degraded",
            detail=f"{running_sim} running, {failed_sim} error session(s).",
        )
    else:
        loop_state = "active" if simulator_manager._task and not simulator_manager._task.done() else "standby"
        sim_health = ServiceHealthItem(
            status="healthy",
            detail=f"Simulator loop {loop_state}; {running_sim} running, {stopped_sim} stopped.",
        )

    services = {
        "backend_api": api_health,
        "supabase_database": db_health,
        "ml_services": ml_health,
        "simulator": sim_health,
    }

    statuses = {svc.status for svc in services.values()}
    if "unavailable" in statuses:
        overall = "unavailable"
    elif "degraded" in statuses or "unknown" in statuses:
        overall = "degraded"
    else:
        overall = "healthy"

    profiles = data.get("profiles", [])
    orgs = data.get("organizations", [])
    units = data.get("storage_units", [])
    batches = data.get("grain_batches", [])
    alerts = data.get("alerts", [])
    models = data.get("model_registry", [])
    datasets = data.get("datasets", [])

    return AdminDashboardOverview(
        total_users=len(profiles),
        active_users=sum(1 for p in profiles if p.get("is_active")),
        total_organizations=len(orgs),
        active_organizations=sum(1 for o in orgs if o.get("is_active", True)),
        total_storage_units=len(units),
        total_grain_batches=len(batches),
        total_alerts=len(alerts),
        unresolved_alerts=sum(1 for a in alerts if a.get("status") != "resolved"),
        critical_unresolved_alerts=sum(
            1 for a in alerts if a.get("status") != "resolved" and a.get("severity") == "Critical"
        ),
        running_simulations=running_sim,
        stopped_simulations=stopped_sim,
        failed_simulations=failed_sim,
        total_simulations=len(sessions),
        deployed_models_count=sum(
            1 for m in models if m.get("deployment_status") == "deployed"
        ),
        validated_datasets_count=sum(
            1 for d in datasets if d.get("validation_status") == "validated"
        ),
        system_status=overall,
        checked_at_utc=checked_at,
        services=services,
    )


# ---------------------------------------------------------------------------
# Organization Management
# ---------------------------------------------------------------------------

async def list_organizations(
    db: SupabaseRestClient,
    *,
    search: Optional[str] = None,
    is_active: Optional[bool] = None,
) -> List[Dict[str, Any]]:
    orgs, profiles, units, batches, alerts = await asyncio.gather(
        db.select("organizations", columns="*", order="created_at.desc", limit=300),
        db.select("profiles", columns="id,organization_id", limit=1000),
        db.select("storage_units", columns="id,organization_id", limit=1000),
        db.select("grain_batches", columns="id,storage_unit_id", limit=1000),
        db.select("alerts", columns="id,storage_unit_id,status", limit=1000),
    )

    unit_to_org = {u["id"]: u.get("organization_id") for u in units}
    user_counts: Dict[str, int] = {}
    for p in profiles:
        oid = p.get("organization_id")
        if oid:
            user_counts[oid] = user_counts.get(oid, 0) + 1

    unit_counts: Dict[str, int] = {}
    for u in units:
        oid = u.get("organization_id")
        if oid:
            unit_counts[oid] = unit_counts.get(oid, 0) + 1

    batch_counts: Dict[str, int] = {}
    for b in batches:
        oid = unit_to_org.get(b.get("storage_unit_id"))
        if oid:
            batch_counts[oid] = batch_counts.get(oid, 0) + 1

    open_alert_counts: Dict[str, int] = {}
    for a in alerts:
        if a.get("status") != "resolved":
            oid = unit_to_org.get(a.get("storage_unit_id"))
            if oid:
                open_alert_counts[oid] = open_alert_counts.get(oid, 0) + 1

    results: List[Dict[str, Any]] = []
    q = search.strip().lower() if search else ""
    for org in orgs:
        active_flag = bool(org.get("is_active", True))
        if is_active is not None and active_flag != is_active:
            continue
        if q:
            haystack = f"{org.get('name', '')} {org.get('region', '')} {org.get('contact_email', '')}".lower()
            if q not in haystack:
                continue
        oid = org["id"]
        results.append({
            **org,
            "is_active": active_flag,
            "user_count": user_counts.get(oid, 0),
            "storage_unit_count": unit_counts.get(oid, 0),
            "grain_batch_count": batch_counts.get(oid, 0),
            "open_alert_count": open_alert_counts.get(oid, 0),
        })
    return results


async def create_organization(
    payload: AdminOrganizationCreate,
    actor: AuthenticatedUser,
    db: SupabaseRestClient,
) -> Dict[str, Any]:
    existing = await db.select("organizations", columns="id,name", limit=300)
    if any(str(o.get("name", "")).strip().lower() == payload.name.lower() for o in existing):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Organization '{payload.name}' already exists.",
        )

    created = await db.insert(
        "organizations",
        {
            "name": payload.name,
            "region": payload.region.strip() if payload.region else None,
            "contact_email": payload.contact_email,
            "is_active": True,
        },
    )
    org = created[0]
    await record_audit_log(
        db,
        actor=actor,
        action="organization_created",
        entity_type="organization",
        entity_id=org["id"],
        details={"name": org.get("name"), "region": org.get("region"), "contact_email": org.get("contact_email")},
    )
    return {**org, "user_count": 0, "storage_unit_count": 0, "grain_batch_count": 0, "open_alert_count": 0}


async def update_organization(
    organization_id: str,
    payload: AdminOrganizationUpdate,
    actor: AuthenticatedUser,
    db: SupabaseRestClient,
) -> Dict[str, Any]:
    existing = await db.select_one(
        "organizations", columns="*", filters={"id": f"eq.{organization_id}"}
    )
    if not existing:
        raise HTTPException(status_code=404, detail="Organization not found.")

    updates = payload.model_dump(exclude_none=True)
    if "name" in updates:
        updates["name"] = updates["name"].strip()
    if "region" in updates:
        updates["region"] = updates["region"].strip() or None
    if not updates:
        return existing

    updated = await db.update(
        "organizations",
        filters={"id": f"eq.{organization_id}"},
        payload=updates,
    )
    action_name = (
        "organization_deactivated"
        if updates.get("is_active") is False and existing.get("is_active", True)
        else "organization_updated"
    )
    await record_audit_log(
        db,
        actor=actor,
        action=action_name,
        entity_type="organization",
        entity_id=organization_id,
        details={
            "previous": {k: existing.get(k) for k in updates},
            "updated": updates,
        },
    )
    return updated[0] if updated else {**existing, **updates}


async def get_organization_details(
    organization_id: str,
    db: SupabaseRestClient,
) -> Dict[str, Any]:
    org = await db.select_one(
        "organizations", columns="*", filters={"id": f"eq.{organization_id}"}
    )
    if not org:
        raise HTTPException(status_code=404, detail="Organization not found.")

    users, units, all_batches, all_alerts = await asyncio.gather(
        db.select(
            "profiles",
            columns="id,email,full_name,role,is_active,created_at",
            filters={"organization_id": f"eq.{organization_id}"},
            order="created_at.desc",
        ),
        db.select(
            "storage_units",
            columns="*",
            filters={"organization_id": f"eq.{organization_id}"},
            order="created_at.desc",
        ),
        db.select("grain_batches", columns="*", order="created_at.desc", limit=500),
        db.select("alerts", columns="*", order="created_at.desc", limit=300),
    )

    unit_ids = {u["id"] for u in units}
    unit_names = {u["id"]: u.get("name", "Unit") for u in units}
    batches = [b for b in all_batches if b.get("storage_unit_id") in unit_ids]
    batch_codes = {b["id"]: b.get("batch_code", "Batch") for b in batches}
    alerts = [
        {
            **a,
            "storage_unit_name": unit_names.get(a.get("storage_unit_id"), "Unit"),
            "batch_code": batch_codes.get(a.get("batch_id"), "Batch"),
        }
        for a in all_alerts
        if a.get("storage_unit_id") in unit_ids
    ][:20]

    activity: List[Dict[str, Any]] = []
    for u in units[:5]:
        if u.get("created_at"):
            activity.append({
                "type": "storage_unit",
                "title": f"Storage unit: {u.get('name')}",
                "subtitle": f"{u.get('storage_type')} • {u.get('capacity_kg')} kg",
                "timestamp": u.get("created_at"),
            })
    for b in batches[:5]:
        if b.get("created_at"):
            activity.append({
                "type": "grain_batch",
                "title": f"Grain batch: {b.get('batch_code')} ({b.get('grain_type')})",
                "subtitle": f"{b.get('quantity_kg')} kg • {b.get('status')}",
                "timestamp": b.get("created_at"),
            })
    for a in alerts[:5]:
        activity.append({
            "type": "alert",
            "title": a.get("title", "Alert"),
            "subtitle": f"{a.get('severity')} • {a.get('status')}",
            "timestamp": a.get("created_at"),
        })
    activity.sort(key=lambda item: str(item.get("timestamp") or ""), reverse=True)

    return {
        "organization": org,
        "users": users,
        "storage_units": units,
        "grain_batches": batches,
        "recent_alerts": alerts,
        "recent_activity": activity[:12],
    }


# ---------------------------------------------------------------------------
# User Management (Platform Admin)
# ---------------------------------------------------------------------------

async def list_users(
    db: SupabaseRestClient,
    *,
    search: Optional[str] = None,
    role: Optional[str] = None,
    is_active: Optional[bool] = None,
    organization_id: Optional[str] = None,
) -> List[Dict[str, Any]]:
    filters: Dict[str, str] = {}
    if role:
        filters["role"] = f"eq.{role}"
    if is_active is not None:
        filters["is_active"] = f"eq.{str(is_active).lower()}"
    if organization_id:
        filters["organization_id"] = f"eq.{organization_id}"

    rows, orgs = await asyncio.gather(
        db.select(
            "profiles",
            columns="id,email,full_name,phone,role,organization_id,is_active,created_at,updated_at",
            filters=filters,
            order="created_at.desc",
            limit=300,
        ),
        db.select("organizations", columns="id,name", limit=300),
    )
    org_map = {o["id"]: o.get("name") for o in orgs}

    if search:
        q = search.strip().lower()
        rows = [
            r
            for r in rows
            if q in str(r.get("email", "")).lower()
            or q in str(r.get("full_name", "")).lower()
        ]
    return [{**r, "organization_name": org_map.get(r.get("organization_id"))} for r in rows]


async def update_user_account(
    user_id: str,
    payload: AdminUserUpdateRequest,
    actor: AuthenticatedUser,
    db: SupabaseRestClient,
) -> Dict[str, Any]:
    target = await db.select_one(
        "profiles",
        columns="*",
        filters={"id": f"eq.{user_id}"},
    )
    if not target:
        raise HTTPException(status_code=404, detail="User not found.")

    if user_id == actor.id:
        if payload.is_active is False:
            raise HTTPException(
                status_code=400, detail="Platform Admin cannot deactivate their own account."
            )
        if payload.role and payload.role != "platform_admin":
            raise HTTPException(
                status_code=400, detail="Platform Admin cannot demote their own role."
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
        action="user_account_updated",
        entity_type="profile",
        entity_id=user_id,
        details={
            "previous": {
                "role": target.get("role"),
                "is_active": target.get("is_active"),
                "organization_id": target.get("organization_id"),
            },
            "updated": updates,
        },
    )
    return updated[0]


# ---------------------------------------------------------------------------
# Storage Oversight (Enriched)
# ---------------------------------------------------------------------------

async def list_all_storage_units(
    db: SupabaseRestClient,
    *,
    owner_id: Optional[str] = None,
    organization_id: Optional[str] = None,
    storage_type: Optional[str] = None,
    status_filter: Optional[str] = None,
    risk_level: Optional[str] = None,
    limit: int = 100,
    offset: int = 0,
) -> List[Dict[str, Any]]:
    filters: Dict[str, str] = {}
    if owner_id:
        filters["owner_id"] = f"eq.{owner_id}"
    if organization_id:
        filters["organization_id"] = f"eq.{organization_id}"
    if storage_type:
        filters["storage_type"] = f"eq.{storage_type}"
    if status_filter:
        filters["status"] = f"eq.{status_filter}"

    units, orgs, batches, readings, assessments, thresholds = await asyncio.gather(
        db.select("storage_units", columns="*", filters=filters, order="created_at.desc", limit=300),
        db.select("organizations", columns="id,name", limit=300),
        db.select("grain_batches", columns="*", order="created_at.desc", limit=500),
        db.select(
            "sensor_readings",
            columns="id,storage_unit_id,batch_id,source,temperature_c,relative_humidity_pct,grain_moisture_pct,co2_ppm,oxygen_pct,recorded_at",
            order="recorded_at.desc",
            limit=500,
        ),
        db.select(
            "risk_assessments",
            columns="id,storage_unit_id,batch_id,model_id,model_version,assessment_method,fungal_risk_level,fungal_risk_score,pest_risk_level,pest_risk_score,anomaly_detected,assessed_at",
            order="assessed_at.desc",
            limit=500,
        ),
        get_cached_threshold_map(db),
    )

    org_map = {o["id"]: o.get("name") for o in orgs}

    batches_by_unit: Dict[str, List[Dict[str, Any]]] = {}
    used_kg_by_unit: Dict[str, float] = {}
    for b in batches:
        uid = b.get("storage_unit_id")
        if not uid:
            continue
        grain = str(b.get("grain_type", "")).lower()
        t_cfg = thresholds.get(grain) or thresholds.get("default") or {}
        enriched_b = {
            **b,
            "safe_moisture_max_pct": t_cfg.get("safe_moisture_max_pct", 13.0),
        }
        batches_by_unit.setdefault(uid, []).append(enriched_b)
        if b.get("status") in ("active", "quarantined"):
            used_kg_by_unit[uid] = used_kg_by_unit.get(uid, 0.0) + float(b.get("quantity_kg", 0) or 0)

    latest_reading_by_unit: Dict[str, Dict[str, Any]] = {}
    for r in readings:
        uid = r.get("storage_unit_id")
        if uid and uid not in latest_reading_by_unit:
            latest_reading_by_unit[uid] = r

    latest_ass_by_unit: Dict[str, Dict[str, Any]] = {}
    for a in assessments:
        uid = a.get("storage_unit_id")
        if uid and uid not in latest_ass_by_unit:
            latest_ass_by_unit[uid] = a

    enriched: List[Dict[str, Any]] = []
    for u in units:
        uid = u["id"]
        cap = float(u.get("capacity_kg", 0) or 0)
        used = round(used_kg_by_unit.get(uid, 0.0), 2)
        util_pct = round((used / cap) * 100.0, 1) if cap > 0 else 0.0
        latest_ass = latest_ass_by_unit.get(uid)
        overall_risk = (
            _max_risk(
                str(latest_ass.get("fungal_risk_level", "Low")),
                str(latest_ass.get("pest_risk_level", "Low")),
            )
            if latest_ass
            else "Unassessed"
        )
        if risk_level and overall_risk.lower() != risk_level.strip().lower():
            continue

        enriched.append({
            **u,
            "organization_name": org_map.get(u.get("organization_id")),
            "current_utilization_kg": used,
            "utilization_pct": util_pct,
            "batches": batches_by_unit.get(uid, []),
            "latest_reading": latest_reading_by_unit.get(uid),
            "latest_assessment": latest_ass,
            "latest_risk_level": overall_risk,
        })

    start = max(0, offset)
    end = start + max(1, min(limit, 200))
    return enriched[start:end]


# ---------------------------------------------------------------------------
# Simulator Oversight
# ---------------------------------------------------------------------------

async def get_simulator_oversight(db: SupabaseRestClient) -> Dict[str, Any]:
    configs, sessions = await asyncio.gather(
        db.select("simulation_configs", columns="*", order="scenario_key.asc"),
        db.select("simulation_sessions", columns="*", order="started_at.desc", limit=100),
    )
    return {"configs": configs, "sessions": sessions}


async def update_simulator_config(
    config_id: str,
    payload: AdminSimulatorConfigUpdate,
    actor: AuthenticatedUser,
    db: SupabaseRestClient,
) -> Dict[str, Any]:
    existing = await db.select_one(
        "simulation_configs", columns="*", filters={"id": f"eq.{config_id}"}
    )
    if not existing:
        raise HTTPException(status_code=404, detail="Simulation configuration not found.")
    updates = payload.model_dump(exclude_none=True)
    updates["updated_by"] = actor.id
    updated = await db.update(
        "simulation_configs", filters={"id": f"eq.{config_id}"}, payload=updates
    )
    await record_audit_log(
        db,
        actor=actor,
        action="simulator_config_updated",
        entity_type="simulation_config",
        entity_id=config_id,
        details={"scenario_key": existing.get("scenario_key"), "updates": updates},
    )
    return updated[0]


async def force_stop_simulation(
    session_id: str,
    actor: AuthenticatedUser,
    db: SupabaseRestClient,
) -> Dict[str, Any]:
    existing = await db.select_one(
        "simulation_sessions", columns="*", filters={"id": f"eq.{session_id}"}
    )
    if not existing:
        raise HTTPException(status_code=404, detail="Simulation session not found.")
    updated = await db.update(
        "simulation_sessions",
        filters={"id": f"eq.{session_id}"},
        payload={"status": "stopped", "stopped_at": datetime.now(timezone.utc).isoformat()},
    )
    await record_audit_log(
        db,
        actor=actor,
        action="simulation_force_stopped",
        entity_type="simulation_session",
        entity_id=session_id,
        details={"scenario_key": existing.get("scenario_key")},
    )
    return updated[0]


# ---------------------------------------------------------------------------
# Alert Management (Cross-Organization)
# ---------------------------------------------------------------------------

async def list_system_alerts(
    db: SupabaseRestClient,
    *,
    organization_id: Optional[str] = None,
    severity: Optional[str] = None,
    status_filter: Optional[str] = None,
    start_date: Optional[date] = None,
    end_date: Optional[date] = None,
    limit: int = 100,
    offset: int = 0,
) -> List[Dict[str, Any]]:
    filters: Dict[str, str] = {}
    if severity:
        filters["severity"] = f"eq.{severity.strip().capitalize()}"
    if status_filter:
        filters["status"] = f"eq.{status_filter.strip().lower()}"

    alerts, units, orgs, batches = await asyncio.gather(
        db.select("alerts", columns="*", filters=filters, order="created_at.desc", limit=300),
        db.select("storage_units", columns="id,name,organization_id", limit=500),
        db.select("organizations", columns="id,name", limit=300),
        db.select("grain_batches", columns="id,batch_code", limit=500),
    )

    unit_map = {u["id"]: u for u in units}
    org_map = {o["id"]: o.get("name") for o in orgs}
    batch_map = {b["id"]: b.get("batch_code") for b in batches}

    enriched: List[Dict[str, Any]] = []
    for a in alerts:
        if not _in_date_range(a.get("created_at"), start_date, end_date):
            continue
        unit = unit_map.get(a.get("storage_unit_id"), {})
        oid = unit.get("organization_id")
        if organization_id and oid != organization_id:
            continue
        enriched.append({
            **a,
            "organization_id": oid,
            "organization_name": org_map.get(oid),
            "storage_unit_name": unit.get("name"),
            "batch_code": batch_map.get(a.get("batch_id")),
        })

    start = max(0, offset)
    end = start + max(1, min(limit, 200))
    return enriched[start:end]


# ---------------------------------------------------------------------------
# ML Model Monitoring (with Dataset Metadata & Live Artifact Verification)
# ---------------------------------------------------------------------------

async def list_models(db: SupabaseRestClient) -> List[Dict[str, Any]]:
    models, datasets = await asyncio.gather(
        db.select("model_registry", columns="*", order="created_at.desc", limit=100),
        db.select("datasets", columns="id,name,version,source_name,validation_status", limit=200),
    )
    ds_map = {d["id"]: d for d in datasets}
    artifact_dir = _resolve_artifact_dir()

    loaded_artifacts = None
    artifacts_load_error: Optional[str] = None
    try:
        loaded_artifacts = get_loaded_artifacts()
    except Exception as exc:
        artifacts_load_error = f"{type(exc).__name__}: {exc}"

    loaded_paths = set()
    if loaded_artifacts is not None:
        loaded_paths = {
            "fungal_risk_model_v1.joblib",
            "pest_risk_model_v1.joblib",
            "temp_forecast_model_v1.joblib",
            "anomaly_detector_v1.joblib",
        }

    enriched: List[Dict[str, Any]] = []
    for m in models:
        ds = ds_map.get(m.get("dataset_id"), {})
        art_path = m.get("artifact_path")
        if not art_path:
            artifact_status = "unregistered"
            artifact_available = False
        else:
            full_path = artifact_dir / str(art_path)
            if not full_path.is_file():
                artifact_status = "missing"
                artifact_available = False
            elif artifacts_load_error:
                artifact_status = "load_failed"
                artifact_available = True
            elif str(art_path) in loaded_paths:
                artifact_status = "loaded"
                artifact_available = True
            else:
                artifact_status = "available"
                artifact_available = True

        enriched.append({
            **m,
            "dataset_name": ds.get("name"),
            "dataset_version": ds.get("version"),
            "dataset_source_name": ds.get("source_name"),
            "dataset_validation_status": ds.get("validation_status"),
            "artifact_available": artifact_available,
            "artifact_status": artifact_status,
            "artifact_error": artifacts_load_error if artifact_status == "load_failed" else None,
        })
    return enriched


async def register_candidate_model(
    payload: AdminModelRegisterRequest,
    actor: AuthenticatedUser,
    db: SupabaseRestClient,
) -> Dict[str, Any]:
    dataset = await db.select_one(
        "datasets", columns="*", filters={"id": f"eq.{payload.dataset_id}"}
    )
    if not dataset:
        raise HTTPException(status_code=404, detail="Referenced dataset not found.")
    if dataset.get("validation_status") != "validated":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Dataset must be validated before registering a model for training/deployment.",
        )

    created = await db.insert(
        "model_registry",
        {
            "model_name": payload.model_name.strip(),
            "version": payload.version.strip(),
            "task_type": payload.task_type,
            "algorithm": payload.algorithm.strip(),
            "dataset_id": payload.dataset_id,
            "artifact_path": payload.artifact_path,
            "metrics_json": payload.metrics_json,
            "feature_names_json": payload.feature_names_json,
            "deployment_status": "candidate",
            "trained_at": datetime.now(timezone.utc).isoformat(),
            "notes": payload.notes,
        },
    )
    await record_audit_log(
        db,
        actor=actor,
        action="model_registered",
        entity_type="model_registry",
        entity_id=created[0]["id"],
        details={"model_name": payload.model_name, "version": payload.version},
    )
    return created[0]


async def validate_model_version(
    model_id: str,
    actor: AuthenticatedUser,
    db: SupabaseRestClient,
) -> Dict[str, Any]:
    model = await db.select_one(
        "model_registry", columns="*", filters={"id": f"eq.{model_id}"}
    )
    if not model:
        raise HTTPException(status_code=404, detail="Model not found.")

    metrics = model.get("metrics_json") or {}
    if not metrics:
        raise HTTPException(
            status_code=400,
            detail="Cannot validate a model without recorded evaluation metrics.",
        )

    if model.get("dataset_id"):
        ds = await db.select_one(
            "datasets", columns="id,validation_status", filters={"id": f"eq.{model['dataset_id']}"}
        )
        if not ds or ds.get("validation_status") != "validated":
            raise HTTPException(
                status_code=400,
                detail="Linked dataset must be in 'validated' status before validating this model.",
            )

    updated = await db.update(
        "model_registry",
        filters={"id": f"eq.{model_id}"},
        payload={"deployment_status": "validated"},
    )
    await record_audit_log(
        db,
        actor=actor,
        action="model_validated",
        entity_type="model_registry",
        entity_id=model_id,
        details={"model_name": model.get("model_name"), "version": model.get("version")},
    )
    return updated[0]


async def approve_and_deploy_model(
    model_id: str,
    actor: AuthenticatedUser,
    db: SupabaseRestClient,
) -> Dict[str, Any]:
    model = await db.select_one(
        "model_registry", columns="*", filters={"id": f"eq.{model_id}"}
    )
    if not model:
        raise HTTPException(status_code=404, detail="Model not found.")
    if model.get("deployment_status") != "validated":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=(
                "Arbitrary model replacement is blocked: model must be 'validated' "
                "with verified dataset & evaluation metrics before deployment."
            ),
        )

    art_path = model.get("artifact_path")
    if art_path and not (_resolve_artifact_dir() / str(art_path)).is_file():
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Artifact file '{art_path}' is missing on disk and cannot be deployed.",
        )

    # Retire previous deployed model(s) for the same task_type
    prev_deployed = await db.select(
        "model_registry",
        columns="id,version",
        filters={"task_type": f"eq.{model['task_type']}", "deployment_status": "eq.deployed"},
    )
    for prev in prev_deployed:
        await db.update(
            "model_registry",
            filters={"id": f"eq.{prev['id']}"},
            payload={"deployment_status": "retired"},
        )

    now_iso = datetime.now(timezone.utc).isoformat()
    deployed = await db.update(
        "model_registry",
        filters={"id": f"eq.{model_id}"},
        payload={
            "deployment_status": "deployed",
            "approved_by": actor.id,
            "deployed_at": now_iso,
        },
    )
    await record_audit_log(
        db,
        actor=actor,
        action="model_deployed",
        entity_type="model_registry",
        entity_id=model_id,
        details={
            "model_name": model.get("model_name"),
            "version": model.get("version"),
            "task_type": model.get("task_type"),
            "retired_previous_ids": [p["id"] for p in prev_deployed],
        },
    )
    return deployed[0]


# ---------------------------------------------------------------------------
# Risk Configuration (Versioned & Validated)
# ---------------------------------------------------------------------------

async def list_risk_configs(db: SupabaseRestClient) -> List[Dict[str, Any]]:
    rows, profiles = await asyncio.gather(
        db.select(
            "system_settings",
            columns="*",
            filters={"category": "eq.risk_threshold"},
            order="setting_key.asc",
        ),
        db.select("profiles", columns="id,email,full_name", limit=300),
    )
    p_map = {p["id"]: p.get("email") or p.get("full_name") for p in profiles}
    return [{**r, "updated_by_email": p_map.get(r.get("updated_by"))} for r in rows]


def _validate_risk_threshold_values(val: Dict[str, Any]) -> None:
    safe_m = val.get("safe_moisture_max_pct")
    warn_m = val.get("warning_moisture_pct")
    crit_m = val.get("critical_moisture_pct")
    if safe_m is not None and (float(safe_m) <= 0 or float(safe_m) >= 50):
        raise HTTPException(status_code=400, detail="safe_moisture_max_pct must be between 0 and 50.")
    if safe_m is not None and warn_m is not None and float(warn_m) < float(safe_m):
        raise HTTPException(status_code=400, detail="warning_moisture_pct must be >= safe_moisture_max_pct.")
    if warn_m is not None and crit_m is not None and float(crit_m) < float(warn_m):
        raise HTTPException(status_code=400, detail="critical_moisture_pct must be >= warning_moisture_pct.")

    safe_rh = val.get("safe_rh_max_pct")
    warn_rh = val.get("warning_rh_pct")
    if safe_rh is not None and warn_rh is not None and float(warn_rh) < float(safe_rh):
        raise HTTPException(status_code=400, detail="warning_rh_pct must be >= safe_rh_max_pct.")

    safe_t = val.get("safe_temp_max_c")
    warn_t = val.get("warning_temp_c")
    if safe_t is not None and warn_t is not None and float(warn_t) < float(safe_t):
        raise HTTPException(status_code=400, detail="warning_temp_c must be >= safe_temp_max_c.")


async def update_risk_config(
    setting_key: str,
    payload: AdminRiskConfigUpdate,
    actor: AuthenticatedUser,
    db: SupabaseRestClient,
) -> Dict[str, Any]:
    existing = await db.select_one(
        "system_settings", columns="*", filters={"setting_key": f"eq.{setting_key}"}
    )
    if not existing:
        raise HTTPException(status_code=404, detail="Risk configuration key not found.")

    _validate_risk_threshold_values(payload.value_json)

    new_version = int(existing.get("version", 1)) + 1
    updates: Dict[str, Any] = {
        "value_json": payload.value_json,
        "version": new_version,
        "updated_by": actor.id,
    }
    if payload.description is not None:
        updates["description"] = payload.description

    updated = await db.update(
        "system_settings",
        filters={"setting_key": f"eq.{setting_key}"},
        payload=updates,
    )
    invalidate_threshold_cache()
    await record_audit_log(
        db,
        actor=actor,
        action="risk_config_updated",
        entity_type="system_settings",
        entity_id=existing["id"],
        details={
            "setting_key": setting_key,
            "previous_version": existing.get("version"),
            "new_version": new_version,
            "previous_value": existing.get("value_json"),
            "new_value": payload.value_json,
        },
    )
    return updated[0]


# ---------------------------------------------------------------------------
# Dataset Management
# ---------------------------------------------------------------------------

async def list_datasets(db: SupabaseRestClient) -> List[Dict[str, Any]]:
    return await db.select("datasets", columns="*", order="created_at.desc", limit=100)


async def register_dataset(
    payload: AdminDatasetCreate,
    actor: AuthenticatedUser,
    db: SupabaseRestClient,
) -> Dict[str, Any]:
    existing = await db.select("datasets", columns="id,name,version", limit=200)
    if any(
        str(d.get("name", "")).strip().lower() == payload.name.strip().lower()
        and str(d.get("version", "")).strip().lower() == payload.version.strip().lower()
        for d in existing
    ):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Dataset '{payload.name}' version '{payload.version}' already exists.",
        )

    created = await db.insert(
        "datasets",
        {
            "name": payload.name.strip(),
            "version": payload.version.strip(),
            "source_name": payload.source_name.strip(),
            "source_url": payload.source_url.strip() if payload.source_url else None,
            "description": payload.description.strip() if payload.description else None,
            "record_count": payload.record_count,
            "features_json": payload.features_json,
            "validation_status": "pending",
            "registered_by": actor.id,
        },
    )
    await record_audit_log(
        db,
        actor=actor,
        action="dataset_registered",
        entity_type="dataset",
        entity_id=created[0]["id"],
        details={"name": payload.name.strip(), "version": payload.version.strip()},
    )
    return created[0]


async def validate_dataset(
    dataset_id: str,
    payload: AdminDatasetValidateRequest,
    actor: AuthenticatedUser,
    db: SupabaseRestClient,
) -> Dict[str, Any]:
    existing = await db.select_one(
        "datasets", columns="*", filters={"id": f"eq.{dataset_id}"}
    )
    if not existing:
        raise HTTPException(status_code=404, detail="Dataset not found.")

    if payload.validation_status == "validated":
        rec_count = existing.get("record_count")
        if rec_count is not None and int(rec_count) <= 0:
            raise HTTPException(
                status_code=400,
                detail="Cannot mark a dataset as validated when record_count is 0.",
            )
        if not str(existing.get("name") or "").strip() or not str(existing.get("source_name") or "").strip():
            raise HTTPException(
                status_code=400,
                detail="Dataset must declare name and source_name before marking validated.",
            )

    updated = await db.update(
        "datasets",
        filters={"id": f"eq.{dataset_id}"},
        payload={
            "validation_status": payload.validation_status,
            "validation_notes": payload.validation_notes,
        },
    )
    await record_audit_log(
        db,
        actor=actor,
        action="dataset_validated",
        entity_type="dataset",
        entity_id=dataset_id,
        details={
            "name": existing.get("name"),
            "validation_status": payload.validation_status,
            "notes": payload.validation_notes,
        },
    )
    return updated[0]


# ---------------------------------------------------------------------------
# Immutable Audit Logs
# ---------------------------------------------------------------------------

async def list_audit_logs(
    db: SupabaseRestClient,
    *,
    search: Optional[str] = None,
    action: Optional[str] = None,
    actor_id: Optional[str] = None,
    start_date: Optional[date] = None,
    end_date: Optional[date] = None,
    limit: int = 50,
    offset: int = 0,
) -> List[Dict[str, Any]]:
    filters: Dict[str, str] = {}
    if action:
        filters["action"] = f"eq.{action}"
    if actor_id:
        filters["actor_id"] = f"eq.{actor_id}"

    logs, profiles = await asyncio.gather(
        db.select("audit_logs", columns="*", filters=filters, order="created_at.desc", limit=300),
        db.select("profiles", columns="id,email,full_name", limit=300),
    )
    actor_map = {p["id"]: p for p in profiles}

    q = search.strip().lower() if search else ""
    filtered: List[Dict[str, Any]] = []
    for log in logs:
        if not _in_date_range(log.get("created_at"), start_date, end_date):
            continue
        actor_prof = actor_map.get(log.get("actor_id"), {})
        enriched = {
            **log,
            "actor_email": actor_prof.get("email"),
            "actor_name": actor_prof.get("full_name"),
        }
        if q:
            haystack = (
                f"{log.get('action', '')} {log.get('entity_type', '')} "
                f"{log.get('entity_id', '')} {actor_prof.get('email', '')} "
                f"{log.get('details_json', '')}"
            ).lower()
            if q not in haystack:
                continue
        filtered.append(enriched)

    start = max(0, offset)
    end = start + max(1, min(limit, 200))
    return filtered[start:end]
