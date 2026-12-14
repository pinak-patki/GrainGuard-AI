"""Phase 7 automated backend tests: Organization Management, Warehouse Admin scoping,
Enriched Storage Oversight, Cross-Org Alerts, Real System Health, ML Governance,
Dataset Provenance, Risk Configuration, and Audit Logs."""

from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional
import uuid

from types import SimpleNamespace
from cryptography.hazmat.primitives.asymmetric import ec
from fastapi.testclient import TestClient
import jwt
import pytest

from app.core.config import Settings, get_settings
from app.core.security import get_admin_db, get_jwt_verifier
from app.core.supabase_client import SupabaseClientError
from app.main import create_app


class Phase7TestDB:
    def __init__(self) -> None:
        self.fail_health_probe = False
        now = datetime.now(timezone.utc).isoformat()
        yesterday = (datetime.now(timezone.utc) - timedelta(days=2)).isoformat()
        self.tables: Dict[str, List[Dict[str, Any]]] = {
            "organizations": [
                {
                    "id": "org-1",
                    "name": "Alpha Grain Coop",
                    "region": "Punjab",
                    "contact_email": "ops@alphagrain.test",
                    "is_active": True,
                    "created_at": now,
                },
                {
                    "id": "org-2",
                    "name": "Beta Silo Depot",
                    "region": "Haryana",
                    "contact_email": "admin@betasilo.test",
                    "is_active": True,
                    "created_at": now,
                },
            ],
            "profiles": [
                {
                    "id": "farmer-org1",
                    "email": "farmer1@alphagrain.test",
                    "full_name": "Alpha Farmer",
                    "role": "farmer",
                    "organization_id": "org-1",
                    "is_active": True,
                    "created_at": now,
                },
                {
                    "id": "wh-org1",
                    "email": "wh1@alphagrain.test",
                    "full_name": "Alpha Warehouse Admin",
                    "role": "warehouse_admin",
                    "organization_id": "org-1",
                    "is_active": True,
                    "created_at": now,
                },
                {
                    "id": "farmer-org2",
                    "email": "farmer2@betasilo.test",
                    "full_name": "Beta Farmer",
                    "role": "farmer",
                    "organization_id": "org-2",
                    "is_active": True,
                    "created_at": now,
                },
                {
                    "id": "admin-1",
                    "email": "platform@grainguard.test",
                    "full_name": "Platform Root Admin",
                    "role": "platform_admin",
                    "organization_id": None,
                    "is_active": True,
                    "created_at": now,
                },
            ],
            "storage_units": [
                {
                    "id": "unit-org1",
                    "owner_id": "farmer-org1",
                    "organization_id": "org-1",
                    "name": "Alpha Silo 1",
                    "storage_type": "silo",
                    "is_hermetic": True,
                    "capacity_kg": 10000,
                    "status": "active",
                    "created_at": now,
                },
                {
                    "id": "unit-org2",
                    "owner_id": "farmer-org2",
                    "organization_id": "org-2",
                    "name": "Beta Bay 1",
                    "storage_type": "warehouse_bay",
                    "is_hermetic": False,
                    "capacity_kg": 5000,
                    "status": "maintenance",
                    "created_at": now,
                },
            ],
            "grain_batches": [
                {
                    "id": "batch-1",
                    "storage_unit_id": "unit-org1",
                    "owner_id": "farmer-org1",
                    "batch_code": "ALPHA-WHEAT-01",
                    "grain_type": "wheat",
                    "quantity_kg": 4000,
                    "initial_moisture_pct": 12.1,
                    "status": "active",
                    "created_at": now,
                }
            ],
            "sensor_readings": [
                {
                    "id": "read-1",
                    "storage_unit_id": "unit-org1",
                    "batch_id": "batch-1",
                    "source": "simulated",
                    "temperature_c": 29.5,
                    "relative_humidity_pct": 74.0,
                    "grain_moisture_pct": 14.8,
                    "co2_ppm": 950,
                    "oxygen_pct": 12.0,
                    "recorded_at": now,
                }
            ],
            "risk_assessments": [
                {
                    "id": "ass-1",
                    "storage_unit_id": "unit-org1",
                    "batch_id": "batch-1",
                    "model_id": "mod-fungal",
                    "model_version": "1.0.0",
                    "assessment_method": "ml",
                    "fungal_risk_level": "High",
                    "fungal_risk_score": 0.81,
                    "pest_risk_level": "Low",
                    "pest_risk_score": 0.14,
                    "anomaly_detected": False,
                    "assessed_at": now,
                }
            ],
            "alerts": [
                {
                    "id": "alert-1",
                    "storage_unit_id": "unit-org1",
                    "batch_id": "batch-1",
                    "owner_id": "farmer-org1",
                    "alert_type": "fungal_risk_threshold",
                    "severity": "Critical",
                    "title": "Critical Fungal Risk",
                    "message": "Moisture elevated",
                    "source": "simulated",
                    "status": "open",
                    "created_at": now,
                },
                {
                    "id": "alert-2",
                    "storage_unit_id": "unit-org2",
                    "batch_id": None,
                    "owner_id": "farmer-org2",
                    "alert_type": "manual_threshold",
                    "severity": "Low",
                    "title": "Minor Humidity Drift",
                    "message": "Check bay vents",
                    "source": "manual",
                    "status": "resolved",
                    "created_at": yesterday,
                },
            ],
            "simulation_configs": [
                {
                    "id": "sim-1",
                    "scenario_key": "normal_hermetic",
                    "display_name": "Normal Hermetic",
                    "description": "Baseline",
                    "is_enabled": True,
                    "default_interval_sec": 5,
                }
            ],
            "simulation_sessions": [
                {"id": "sess-1", "scenario_key": "normal_hermetic", "status": "running", "tick_count": 4}
            ],
            "datasets": [
                {
                    "id": "ds-valid",
                    "name": "FAO Grain Spoilage Benchmark",
                    "version": "1.0.0",
                    "source_name": "FAO / ICAR",
                    "record_count": 2500,
                    "features_json": ["temperature_c", "grain_moisture_pct"],
                    "validation_status": "validated",
                    "created_at": now,
                },
                {
                    "id": "ds-zero",
                    "name": "Empty Test Dataset",
                    "version": "0.1.0",
                    "source_name": "Scratch",
                    "record_count": 0,
                    "features_json": ["temperature_c"],
                    "validation_status": "pending",
                    "created_at": now,
                },
            ],
            "model_registry": [
                {
                    "id": "mod-fungal",
                    "model_name": "fungal_microclimate_classifier",
                    "version": "1.0.0",
                    "task_type": "fungal_risk",
                    "algorithm": "random_forest",
                    "dataset_id": "ds-valid",
                    "artifact_path": "fungal_risk_model_v1.joblib",
                    "metrics_json": {"f1": 0.92, "roc_auc": 0.96},
                    "deployment_status": "deployed",
                    "trained_at": now,
                    "created_at": now,
                },
                {
                    "id": "mod-missing-art",
                    "model_name": "ghost_model",
                    "version": "2.0.0",
                    "task_type": "pest_risk",
                    "algorithm": "xgboost",
                    "dataset_id": "ds-valid",
                    "artifact_path": "does_not_exist_v2.joblib",
                    "metrics_json": {"f1": 0.89},
                    "deployment_status": "validated",
                    "trained_at": now,
                    "created_at": now,
                },
            ],
            "system_settings": [
                {
                    "id": "set-wheat",
                    "setting_key": "risk_thresholds_wheat",
                    "category": "risk_threshold",
                    "value_json": {
                        "grain_type": "wheat",
                        "safe_moisture_max_pct": 12.5,
                        "warning_moisture_pct": 14.0,
                        "critical_moisture_pct": 16.0,
                    },
                    "version": 1,
                    "updated_at": now,
                }
            ],
            "audit_logs": [],
        }

    def _matches(self, row: Dict[str, Any], filters: Optional[Dict[str, str]]) -> bool:
        if not filters:
            return True
        for col, expr in filters.items():
            val = row.get(col)
            if expr.startswith("eq."):
                target = expr[3:]
                if target in ("true", "false"):
                    if bool(val) != (target == "true"):
                        return False
                elif str(val) != target:
                    return False
            elif expr.startswith("neq."):
                if str(val) == expr[4:]:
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
        if self.fail_health_probe and table == "organizations":
            raise SupabaseClientError("Simulated PostgREST outage", status_code=503)
        rows = [dict(r) for r in self.tables.get(table, []) if self._matches(r, filters)]
        if limit is not None:
            rows = rows[:limit]
        return rows

    async def select_one(
        self, table: str, *, columns: str = "*", filters: Optional[Dict[str, str]] = None
    ) -> Optional[Dict[str, Any]]:
        rows = await self.select(table, columns=columns, filters=filters, limit=1)
        return rows[0] if rows else None

    async def insert(self, table: str, payload: Dict[str, Any] | List[Dict[str, Any]]):
        items = payload if isinstance(payload, list) else [payload]
        now_iso = datetime.now(timezone.utc).isoformat()
        inserted = []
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


class LocalVerifier:
    def __init__(self, public_key) -> None:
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
def phase7_env():
    private_key = ec.generate_private_key(ec.SECP256R1())
    db = Phase7TestDB()
    app = create_app()
    app.dependency_overrides[get_admin_db] = lambda: db
    app.dependency_overrides[get_jwt_verifier] = lambda: LocalVerifier(private_key.public_key())
    return TestClient(app), private_key, db


def test_organization_management_crud_counts_detail_and_deactivation(phase7_env) -> None:
    client, key, _ = phase7_env
    h_admin = {"Authorization": f"Bearer {_token(key, 'admin-1')}"}

    listed = client.get("/api/v1/admin/organizations", headers=h_admin)
    assert listed.status_code == 200
    org1 = next(o for o in listed.json() if o["id"] == "org-1")
    assert org1["user_count"] == 2
    assert org1["storage_unit_count"] == 1
    assert org1["grain_batch_count"] == 1
    assert org1["open_alert_count"] == 1

    created = client.post(
        "/api/v1/admin/organizations",
        headers=h_admin,
        json={"name": "Gamma Silos", "region": "MP", "contact_email": "team@gammasilos.test"},
    )
    assert created.status_code == 201
    new_org_id = created.json()["id"]

    # Duplicate organization name blocked with 409
    dup = client.post(
        "/api/v1/admin/organizations",
        headers=h_admin,
        json={"name": "gamma silos", "region": "MP", "contact_email": "team@gammasilos.test"},
    )
    assert dup.status_code == 409

    # Detailed view returns nested entities
    detail = client.get("/api/v1/admin/organizations/org-1", headers=h_admin)
    assert detail.status_code == 200
    assert len(detail.json()["users"]) == 2
    assert len(detail.json()["storage_units"]) == 1
    assert len(detail.json()["grain_batches"]) == 1
    assert len(detail.json()["recent_alerts"]) == 1

    # Non-destructive deactivation + audit log check
    deact = client.patch(
        f"/api/v1/admin/organizations/{new_org_id}",
        headers=h_admin,
        json={"is_active": False},
    )
    assert deact.status_code == 200
    assert deact.json()["is_active"] is False

    logs = client.get("/api/v1/admin/audit-logs", headers=h_admin).json()
    actions = {l["action"] for l in logs}
    assert {"organization_created", "organization_deactivated"}.issubset(actions)


def test_warehouse_admin_user_scoping_and_privilege_escalation_guards(phase7_env, monkeypatch) -> None:
    client, key, db = phase7_env
    h_farmer = {"Authorization": f"Bearer {_token(key, 'farmer-org1')}"}
    h_wh = {"Authorization": f"Bearer {_token(key, 'wh-org1')}"}
    h_admin = {"Authorization": f"Bearer {_token(key, 'admin-1')}"}

    # Farmers are strictly blocked from /api/v1/org/users
    assert client.get("/api/v1/org/users", headers=h_farmer).status_code == 403
    assert client.patch("/api/v1/org/users/farmer-org1", headers=h_farmer, json={"is_active": False}).status_code == 403

    # Warehouse admin sees only org-1 users
    own = client.get("/api/v1/org/users", headers=h_wh)
    assert own.status_code == 200
    assert {u["id"] for u in own.json()["users"]} == {"farmer-org1", "wh-org1"}

    # Cross-org query and cross-org update are forbidden
    assert client.get("/api/v1/org/users?organization_id=org-2", headers=h_wh).status_code == 403
    assert client.patch("/api/v1/org/users/farmer-org2", headers=h_wh, json={"is_active": False}).status_code == 403

    # Privilege escalation attempts blocked
    assert client.patch("/api/v1/org/users/farmer-org1", headers=h_wh, json={"role": "platform_admin"}).status_code == 403
    assert client.patch("/api/v1/org/users/farmer-org1", headers=h_wh, json={"role": "warehouse_admin"}).status_code == 403

    # Self-lockout & last-admin removal blocked
    assert client.patch("/api/v1/org/users/wh-org1", headers=h_wh, json={"is_active": False}).status_code == 400
    assert client.patch("/api/v1/org/users/wh-org1", headers=h_admin, json={"is_active": False}).status_code == 400

    # Allowed member deactivation logs audit event
    ok_patch = client.patch("/api/v1/org/users/farmer-org1", headers=h_wh, json={"is_active": False})
    assert ok_patch.status_code == 200
    assert ok_patch.json()["is_active"] is False

    # POST /api/v1/org/users creates confirmed farmer via Supabase Auth Admin API
    class FakeResp:
        status_code = 200
        text = "{}"

        def json(self):
            return {"id": "new-org1-farmer"}

    class FakeAsyncClient:
        def __init__(self, *args, **kwargs):
            pass

        async def __aenter__(self):
            return self

        async def __aexit__(self, *args):
            return False

        async def post(self, *args, **kwargs):
            return FakeResp()

    db.tables["profiles"].append({
        "id": "new-org1-farmer",
        "email": "newfarmer@alphagrain.test",
        "full_name": "New Alpha Farmer",
        "role": "farmer",
        "organization_id": None,
        "is_active": True,
    })

    app = client.app
    app.dependency_overrides[get_settings] = lambda: Settings(
        supabase_url="https://example.supabase.co",
        supabase_service_role_key="service-role-secret-test-key",
    )
    monkeypatch.setattr("app.services.org_service.httpx.AsyncClient", FakeAsyncClient)

    created = client.post(
        "/api/v1/org/users",
        headers=h_wh,
        json={
            "full_name": "New Alpha Farmer",
            "email": "newfarmer@alphagrain.test",
            "password": "StrongPassword123!",
        },
    )
    assert created.status_code == 201
    assert created.json()["organization_id"] == "org-1"
    assert created.json()["role"] == "farmer"

    audit_actions = {l["action"] for l in db.tables["audit_logs"]}
    assert {"org_user_updated", "org_user_created"}.issubset(audit_actions)


def test_storage_oversight_alerts_health_models_datasets_and_audit_logs(phase7_env, monkeypatch, tmp_path) -> None:
    client, key, db = phase7_env
    h_admin = {"Authorization": f"Bearer {_token(key, 'admin-1')}"}

    # 1. Enriched Storage Oversight + Filters
    all_units = client.get("/api/v1/admin/storage-units", headers=h_admin).json()
    assert len(all_units) == 2
    u1 = next(u for u in all_units if u["id"] == "unit-org1")
    assert u1["organization_name"] == "Alpha Grain Coop"
    assert u1["utilization_pct"] == 40.0
    assert u1["latest_risk_level"] == "High"
    assert u1["batches"][0]["safe_moisture_max_pct"] == 12.5
    assert u1["latest_reading"]["grain_moisture_pct"] == 14.8

    high_only = client.get("/api/v1/admin/storage-units?organization_id=org-1&risk_level=High", headers=h_admin)
    assert len(high_only.json()) == 1

    # 2. Cross-Org Alerts filtering
    alerts_org1 = client.get("/api/v1/admin/alerts?organization_id=org-1&severity=critical", headers=h_admin)
    assert alerts_org1.status_code == 200
    assert len(alerts_org1.json()) == 1
    assert alerts_org1.json()[0]["organization_name"] == "Alpha Grain Coop"

    # 3. ML Models join dataset + detect missing artifact + block missing-artifact deploy
    fake_art_dir = Path(tmp_path)
    (fake_art_dir / "fungal_risk_model_v1.joblib").write_bytes(b"stub")
    (fake_art_dir / "pest_risk_model_v1.joblib").write_bytes(b"stub")
    (fake_art_dir / "temp_forecast_model_v1.joblib").write_bytes(b"stub")
    (fake_art_dir / "anomaly_detector_v1.joblib").write_bytes(b"stub")
    monkeypatch.setattr("app.services.admin_service._resolve_artifact_dir", lambda: fake_art_dir)
    monkeypatch.setattr(
        "app.services.admin_service.get_loaded_artifacts",
        lambda: SimpleNamespace(
            fungal_bundle={"model": object()},
            pest_bundle={"model": object()},
            forecast_bundle={"model": object()},
            anomaly_bundle={"model": object()},
        ),
    )

    models = client.get("/api/v1/admin/models", headers=h_admin).json()
    m_good = next(m for m in models if m["id"] == "mod-fungal")
    m_missing = next(m for m in models if m["id"] == "mod-missing-art")
    assert m_good["dataset_name"] == "FAO Grain Spoilage Benchmark"
    assert m_good["artifact_status"] == "loaded"
    assert m_missing["artifact_status"] == "missing"

    blocked_missing = client.post("/api/v1/admin/models/mod-missing-art/approve-deploy", headers=h_admin)
    assert blocked_missing.status_code == 400

    # 4. System Health healthy vs DB outage
    healthy_ov = client.get("/api/v1/admin/overview", headers=h_admin).json()
    assert healthy_ov["system_status"] == "healthy"
    assert healthy_ov["services"]["supabase_database"]["status"] == "healthy"
    assert healthy_ov["services"]["ml_services"]["status"] == "healthy"

    db.fail_health_probe = True
    outage_ov = client.get("/api/v1/admin/overview", headers=h_admin).json()
    assert outage_ov["system_status"] == "unavailable"
    assert outage_ov["services"]["supabase_database"]["status"] == "unavailable"
    assert outage_ov["services"]["simulator"]["status"] == "unknown"
    db.fail_health_probe = False

    # Missing ML artifact marks ml_services unavailable
    (fake_art_dir / "fungal_risk_model_v1.joblib").unlink()
    ml_down_ov = client.get("/api/v1/admin/overview", headers=h_admin).json()
    assert ml_down_ov["services"]["ml_services"]["status"] == "unavailable"
    assert ml_down_ov["system_status"] == "unavailable"

    # 5. Datasets registration, duplicate guard, and 0-record validation block
    ds_res = client.post(
        "/api/v1/admin/datasets",
        headers=h_admin,
        json={
            "name": "Phase 7 Test Telemetry",
            "version": "v1.0",
            "source_name": "QA Suite",
            "record_count": 500,
            "features_json": ["temperature_c", "grain_moisture_pct"],
        },
    )
    assert ds_res.status_code == 201
    assert ds_res.json()["validation_status"] == "pending"

    assert client.post(
        "/api/v1/admin/datasets",
        headers=h_admin,
        json={
            "name": "phase 7 test telemetry",
            "version": "v1.0",
            "source_name": "QA Suite",
            "record_count": 500,
            "features_json": ["temperature_c"],
        },
    ).status_code == 409

    assert client.post(
        "/api/v1/admin/datasets/ds-zero/validate",
        headers=h_admin,
        json={"validation_status": "validated"},
    ).status_code == 400

    # 6. Risk config validation rejects warning < safe
    assert client.patch(
        "/api/v1/admin/risk-configs/risk_thresholds_wheat",
        headers=h_admin,
        json={"value_json": {"safe_moisture_max_pct": 14.0, "warning_moisture_pct": 12.0}},
    ).status_code == 400

    # 7. Audit logs filtering
    audit_filtered = client.get(
        "/api/v1/admin/audit-logs?action=dataset_registered&search=Telemetry",
        headers=h_admin,
    )
    assert audit_filtered.status_code == 200
    assert len(audit_filtered.json()) == 1
