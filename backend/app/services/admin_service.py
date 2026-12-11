"""Business logic for Platform Administration Panel (Module 13)."""

from datetime import datetime, timezone
from typing import Any, Dict, List, Optional
from fastapi import HTTPException, status

from app.core.security import AuthenticatedUser
from app.core.supabase_client import SupabaseClientError, SupabaseRestClient
from app.schemas.admin import (
    AdminDashboardOverview,
    AdminDatasetCreate,
    AdminDatasetValidateRequest,
    AdminModelRegisterRequest,
    AdminRiskConfigUpdate,
    AdminSimulatorConfigUpdate,
    AdminUserUpdateRequest,
)
from app.services.audit_service import record_audit_log


async def get_admin_overview(db: SupabaseRestClient) -> AdminDashboardOverview:
    try:
        profiles = await db.select("profiles", columns="id,is_active", limit=1000)
        orgs = await db.select("organizations", columns="id", limit=1000)
        units = await db.select("storage_units", columns="id", limit=1000)
        batches = await db.select("grain_batches", columns="id", limit=1000)
        alerts = await db.select("alerts", columns="id,status,severity", limit=1000)
        sessions = await db.select("simulation_sessions", columns="id,status", limit=1000)
        models = await db.select("model_registry", columns="id,deployment_status", limit=200)
        datasets = await db.select("datasets", columns="id,validation_status", limit=200)
    except SupabaseClientError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc

    return AdminDashboardOverview(
        total_users=len(profiles),
        active_users=sum(1 for p in profiles if p.get("is_active")),
        total_organizations=len(orgs),
        total_storage_units=len(units),
        total_grain_batches=len(batches),
        total_alerts=len(alerts),
        unresolved_alerts=sum(1 for a in alerts if a.get("status") != "resolved"),
        critical_unresolved_alerts=sum(
            1 for a in alerts if a.get("status") != "resolved" and a.get("severity") == "Critical"
        ),
        running_simulations=sum(1 for s in sessions if s.get("status") == "running"),
        total_simulations=len(sessions),
        deployed_models_count=sum(
            1 for m in models if m.get("deployment_status") == "deployed"
        ),
        validated_datasets_count=sum(
            1 for d in datasets if d.get("validation_status") == "validated"
        ),
        system_status="healthy",
    )


async def list_users(
    db: SupabaseRestClient,
    *,
    search: Optional[str] = None,
    role: Optional[str] = None,
    is_active: Optional[bool] = None,
) -> List[Dict[str, Any]]:
    filters: Dict[str, str] = {}
    if role:
        filters["role"] = f"eq.{role}"
    if is_active is not None:
        filters["is_active"] = f"eq.{str(is_active).lower()}"

    rows = await db.select(
        "profiles",
        columns="id,email,full_name,phone,role,organization_id,is_active,created_at,updated_at",
        filters=filters,
        order="created_at.desc",
        limit=200,
    )
    if search:
        q = search.strip().lower()
        rows = [
            r
            for r in rows
            if q in str(r.get("email", "")).lower()
            or q in str(r.get("full_name", "")).lower()
        ]
    return rows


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
    from app.core.security import invalidate_user_profile_cache
    invalidate_user_profile_cache(user_id)
    await record_audit_log(
        db,
        actor=actor,
        action="user_account_updated",
        entity_type="profile",
        entity_id=user_id,
        details={
            "previous": {"role": target.get("role"), "is_active": target.get("is_active")},
            "updated": updates,
        },
    )
    return updated[0]


async def list_all_storage_units(
    db: SupabaseRestClient,
    *,
    owner_id: Optional[str] = None,
    organization_id: Optional[str] = None,
    status_filter: Optional[str] = None,
) -> List[Dict[str, Any]]:
    filters: Dict[str, str] = {}
    if owner_id:
        filters["owner_id"] = f"eq.{owner_id}"
    if organization_id:
        filters["organization_id"] = f"eq.{organization_id}"
    if status_filter:
        filters["status"] = f"eq.{status_filter}"
    return await db.select(
        "storage_units",
        columns="*",
        filters=filters,
        order="created_at.desc",
        limit=200,
    )


async def get_simulator_oversight(db: SupabaseRestClient) -> Dict[str, Any]:
    configs = await db.select("simulation_configs", columns="*", order="scenario_key.asc")
    sessions = await db.select(
        "simulation_sessions",
        columns="*",
        order="started_at.desc",
        limit=100,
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


async def list_system_alerts(
    db: SupabaseRestClient,
    *,
    severity: Optional[str] = None,
    status_filter: Optional[str] = None,
) -> List[Dict[str, Any]]:
    filters: Dict[str, str] = {}
    if severity:
        filters["severity"] = f"eq.{severity}"
    if status_filter:
        filters["status"] = f"eq.{status_filter}"
    return await db.select(
        "alerts", columns="*", filters=filters, order="created_at.desc", limit=150
    )


async def list_models(db: SupabaseRestClient) -> List[Dict[str, Any]]:
    return await db.select(
        "model_registry", columns="*", order="created_at.desc", limit=100
    )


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


async def list_risk_configs(db: SupabaseRestClient) -> List[Dict[str, Any]]:
    return await db.select(
        "system_settings",
        columns="*",
        filters={"category": "eq.risk_threshold"},
        order="setting_key.asc",
    )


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
    from app.services.risk_service import invalidate_threshold_cache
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


async def list_datasets(db: SupabaseRestClient) -> List[Dict[str, Any]]:
    return await db.select("datasets", columns="*", order="created_at.desc", limit=100)


async def register_dataset(
    payload: AdminDatasetCreate,
    actor: AuthenticatedUser,
    db: SupabaseRestClient,
) -> Dict[str, Any]:
    created = await db.insert(
        "datasets",
        {
            **payload.model_dump(),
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
        details={"name": payload.name, "version": payload.version},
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


async def list_audit_logs(
    db: SupabaseRestClient, *, limit: int = 100
) -> List[Dict[str, Any]]:
    return await db.select(
        "audit_logs",
        columns="*",
        order="created_at.desc",
        limit=max(1, min(limit, 300)),
    )
