"""Tests for Platform Admin Panel RBAC, model approval gate, risk config versioning, and audit logs."""

from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Optional
import uuid

from cryptography.hazmat.primitives.asymmetric import ec
from fastapi.testclient import TestClient
import jwt
import pytest

from app.core.config import Settings
from app.core.security import SupabaseJWTVerifier, get_admin_db, get_jwt_verifier
from app.main import create_app


class AdminTestDB:
    def __init__(self) -> None:
        self.tables: Dict[str, List[Dict[str, Any]]] = {
            "profiles": [
                {
                    "id": "admin-1",
                    "email": "admin@grainguard.ai",
                    "full_name": "Platform Admin",
                    "phone": None,
                    "role": "platform_admin",
                    "organization_id": None,
                    "is_active": True,
                },
                {
                    "id": "farmer-1",
                    "email": "f1@farm.com",
                    "full_name": "Farmer One",
                    "phone": None,
                    "role": "farmer",
                    "organization_id": None,
                    "is_active": True,
                },
                {
                    "id": "wh-1",
                    "email": "wh@coop.com",
                    "full_name": "Warehouse Admin",
                    "phone": None,
                    "role": "warehouse_admin",
                    "organization_id": "org-1",
                    "is_active": True,
                },
            ],
            "organizations": [{"id": "org-1", "name": "Coop One", "is_active": True}],
            "storage_units": [
                {
                    "id": "unit-1",
                    "owner_id": "farmer-1",
                    "organization_id": None,
                    "name": "Silo 1",
                    "storage_type": "silo",
                    "is_hermetic": True,
                    "capacity_kg": 10000,
                    "status": "active",
                }
            ],
            "grain_batches": [],
            "alerts": [],
            "simulation_configs": [
                {
                    "id": "cfg-1",
                    "scenario_key": "normal_storage",
                    "display_name": "Normal Storage",
                    "default_interval_sec": 5,
                    "is_enabled": True,
                }
            ],
            "simulation_sessions": [
                {
                    "id": "sess-1",
                    "scenario_key": "normal_storage",
                    "status": "running",
                    "tick_count": 3,
                }
            ],
            "datasets": [
                {
                    "id": "ds-pending",
                    "name": "Pending Dataset",
                    "version": "v1",
                    "source_name": "Test",
                    "validation_status": "pending",
                }
            ],
            "model_registry": [
                {
                    "id": "mod-old",
                    "model_name": "fungal_microclimate_classifier",
                    "version": "1.0.0",
                    "task_type": "fungal_risk",
                    "algorithm": "logistic_regression",
                    "dataset_id": "ds-pending",
                    "metrics_json": {"roc_auc": 0.99},
                    "deployment_status": "deployed",
                }
            ],
            "system_settings": [
                {
                    "id": "set-wheat",
                    "setting_key": "risk_thresholds_wheat",
                    "category": "risk_threshold",
                    "value_json": {"grain_type": "wheat", "safe_moisture_max_pct": 13.0},
                    "version": 1,
                }
            ],
            "audit_logs": [],
        }

    def _matches(self, row: Dict[str, Any], filters: Optional[Dict[str, str]]) -> bool:
        if not filters:
            return True
        for key, expr in filters.items():
            if expr.startswith("eq.") and str(row.get(key)).lower() != expr[3:].lower():
                return False
            if expr.startswith("neq.") and str(row.get(key)).lower() == expr[4:].lower():
                return False
        return True

    async def select(
        self,
        table: str,
        *,
        columns: str = "*",
        filters: Optional[Dict[str, str]] = None,
        order: Optional[str] = None,
        limit: Optional[int] = None,
    ) -> List[Dict[str, Any]]:
        rows = [dict(r) for r in self.tables.get(table, []) if self._matches(r, filters)]
        if limit is not None:
            rows = rows[:limit]
        return rows

    async def select_one(self, table: str, *, columns: str = "*", filters: Dict[str, str]):
        rows = await self.select(table, columns=columns, filters=filters, limit=1)
        return rows[0] if rows else None

    async def insert(self, table: str, payload: Dict[str, Any] | List[Dict[str, Any]]):
        items = payload if isinstance(payload, list) else [payload]
        inserted = []
        now_iso = datetime.now(timezone.utc).isoformat()
        for item in items:
            row = dict(item)
            row.setdefault("id", str(uuid.uuid4()))
            row.setdefault("created_at", now_iso)
            row.setdefault("updated_at", now_iso)
            self.tables.setdefault(table, []).append(row)
            inserted.append(dict(row))
        return inserted

    async def update(self, table: str, *, filters: Dict[str, str], payload: Dict[str, Any]):
        updated = []
        for row in self.tables.get(table, []):
            if self._matches(row, filters):
                row.update(payload)
                row["updated_at"] = datetime.now(timezone.utc).isoformat()
                updated.append(dict(row))
        return updated


class LocalVerifier(SupabaseJWTVerifier):
    def __init__(self, public_key):
        super().__init__(Settings(supabase_url="https://example.supabase.co"))
        self.public_key = public_key

    def decode_token(self, token: str) -> Dict[str, Any]:
        return jwt.decode(
            token,
            self.public_key,
            algorithms=["ES256"],
            audience="authenticated",
            options={"require": ["sub", "exp"]},
        )


def _token(private_key, sub: str) -> str:
    now = datetime.now(timezone.utc)
    return jwt.encode(
        {"sub": sub, "aud": "authenticated", "exp": int((now + timedelta(minutes=30)).timestamp())},
        private_key,
        algorithm="ES256",
    )


@pytest.fixture
def admin_env():
    private_key = ec.generate_private_key(ec.SECP256R1())
    db = AdminTestDB()
    app = create_app()
    app.dependency_overrides[get_admin_db] = lambda: db
    app.dependency_overrides[get_jwt_verifier] = lambda: LocalVerifier(private_key.public_key())
    return TestClient(app), private_key, db


def test_non_admin_roles_blocked_from_admin_panel(admin_env) -> None:
    client, key, _ = admin_env
    h_farmer = {"Authorization": f"Bearer {_token(key, 'farmer-1')}"}
    h_wh = {"Authorization": f"Bearer {_token(key, 'wh-1')}"}

    for headers in (h_farmer, h_wh):
        assert client.get("/api/v1/admin/overview", headers=headers).status_code == 403
        assert client.get("/api/v1/admin/users", headers=headers).status_code == 403
        assert client.get("/api/v1/admin/audit-logs", headers=headers).status_code == 403


def test_admin_user_management_risk_config_and_model_approval_gate(admin_env) -> None:
    client, key, db = admin_env
    h_admin = {"Authorization": f"Bearer {_token(key, 'admin-1')}"}

    ov = client.get("/api/v1/admin/overview", headers=h_admin)
    assert ov.status_code == 200
    assert ov.json()["total_users"] == 3
    assert ov.json()["running_simulations"] == 1

    # Self-deactivation blocked
    self_deact = client.patch(
        "/api/v1/admin/users/admin-1", headers=h_admin, json={"is_active": False}
    )
    assert self_deact.status_code == 400

    # Deactivate farmer-1 + audit log created
    deact = client.patch(
        "/api/v1/admin/users/farmer-1", headers=h_admin, json={"is_active": False}
    )
    assert deact.status_code == 200
    assert deact.json()["is_active"] is False

    # Cannot register model referencing unvalidated dataset
    bad_mod = client.post(
        "/api/v1/admin/models",
        headers=h_admin,
        json={
            "model_name": "fungal_microclimate_classifier",
            "version": "1.1.0",
            "task_type": "fungal_risk",
            "algorithm": "random_forest",
            "dataset_id": "ds-pending",
            "metrics_json": {"roc_auc": 0.91},
        },
    )
    assert bad_mod.status_code == 400

    # Validate dataset -> register candidate -> validate model -> approve-deploy
    val_ds = client.post(
        "/api/v1/admin/datasets/ds-pending/validate",
        headers=h_admin,
        json={"validation_status": "validated", "validation_notes": "Checked clean"},
    )
    assert val_ds.status_code == 200

    new_mod = client.post(
        "/api/v1/admin/models",
        headers=h_admin,
        json={
            "model_name": "fungal_microclimate_classifier",
            "version": "1.1.0",
            "task_type": "fungal_risk",
            "algorithm": "random_forest",
            "dataset_id": "ds-pending",
            "metrics_json": {"roc_auc": 0.91},
        },
    )
    assert new_mod.status_code == 201
    new_mod_id = new_mod.json()["id"]

    # Arbitrary deploy of 'candidate' blocked!
    blocked_deploy = client.post(
        f"/api/v1/admin/models/{new_mod_id}/approve-deploy", headers=h_admin
    )
    assert blocked_deploy.status_code == 400

    # Validate then approve-deploy succeeds & retires mod-old
    assert (
        client.post(f"/api/v1/admin/models/{new_mod_id}/validate", headers=h_admin).status_code
        == 200
    )
    deployed = client.post(
        f"/api/v1/admin/models/{new_mod_id}/approve-deploy", headers=h_admin
    )
    assert deployed.status_code == 200
    assert deployed.json()["deployment_status"] == "deployed"
    old_row = next(m for m in db.tables["model_registry"] if m["id"] == "mod-old")
    assert old_row["deployment_status"] == "retired"

    # Risk config update increments version & writes audit log
    rc = client.patch(
        "/api/v1/admin/risk-configs/risk_thresholds_wheat",
        headers=h_admin,
        json={"value_json": {"grain_type": "wheat", "safe_moisture_max_pct": 12.8}},
    )
    assert rc.status_code == 200
    assert rc.json()["version"] == 2

    # Force stop simulator session
    stop_res = client.post("/api/v1/admin/simulator/sessions/sess-1/stop", headers=h_admin)
    assert stop_res.status_code == 200
    assert stop_res.json()["status"] == "stopped"

    # Audit logs recorded every admin action
    logs = client.get("/api/v1/admin/audit-logs", headers=h_admin).json()
    actions = {l["action"] for l in logs}
    assert {
        "user_account_updated",
        "dataset_validated",
        "model_registered",
        "model_validated",
        "model_deployed",
        "risk_config_updated",
        "simulation_force_stopped",
    }.issubset(actions)
