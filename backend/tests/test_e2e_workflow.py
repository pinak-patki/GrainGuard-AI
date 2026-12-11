"""End-to-end workflow test: Unit -> Batch -> Simulator -> ML -> Alerts -> Recs -> Dashboard -> Reports -> Admin."""

from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Optional
import uuid

from cryptography.hazmat.primitives.asymmetric import ec
from fastapi.testclient import TestClient
import jwt
import pytest

from app.core.config import Settings, get_settings
from app.core.security import SupabaseJWTVerifier, get_admin_db, get_jwt_verifier
from app.main import create_app
from app.simulator import SCENARIO_SPECS


class FullSystemInMemoryDB:
    def __init__(self) -> None:
        self.tables: Dict[str, List[Dict[str, Any]]] = {
            "profiles": [
                {
                    "id": "farmer-1",
                    "email": "farmer1@grain.test",
                    "full_name": "Farmer One",
                    "phone": None,
                    "role": "farmer",
                    "organization_id": None,
                    "is_active": True,
                },
                {
                    "id": "farmer-2",
                    "email": "farmer2@grain.test",
                    "full_name": "Farmer Two",
                    "phone": None,
                    "role": "farmer",
                    "organization_id": None,
                    "is_active": True,
                },
                {
                    "id": "admin-1",
                    "email": "admin@grain.test",
                    "full_name": "Platform Lead",
                    "phone": None,
                    "role": "platform_admin",
                    "organization_id": None,
                    "is_active": True,
                },
            ],
            "organizations": [],
            "storage_units": [],
            "grain_batches": [],
            "simulation_configs": [
                {
                    "id": f"cfg-{k}",
                    "scenario_key": k,
                    "display_name": v.display_name,
                    "description": v.description,
                    "default_interval_sec": 5,
                    "is_enabled": True,
                }
                for k, v in SCENARIO_SPECS.items()
            ],
            "simulation_sessions": [],
            "sensor_readings": [],
            "risk_assessments": [],
            "anomaly_records": [],
            "alerts": [],
            "recommendations": [],
            "model_registry": [
                {
                    "id": "mod-1",
                    "model_name": "fungal_microclimate_classifier",
                    "version": "1.0.0",
                    "task_type": "fungal_risk",
                    "algorithm": "logistic_regression",
                    "metrics_json": {"roc_auc": 0.9992},
                    "deployment_status": "deployed",
                }
            ],
            "datasets": [
                {
                    "id": "ds-1",
                    "name": "USDA ADC 28264451",
                    "version": "v1",
                    "source_name": "USDA ADC",
                    "validation_status": "validated",
                }
            ],
            "system_settings": [
                {
                    "id": "set-wheat",
                    "setting_key": "risk_thresholds_wheat",
                    "category": "risk_threshold",
                    "value_json": {
                        "grain_type": "wheat",
                        "safe_moisture_max_pct": 13.0,
                        "warning_moisture_pct": 14.5,
                        "critical_moisture_pct": 16.0,
                        "safe_rh_max_pct": 65.0,
                        "warning_rh_pct": 72.0,
                        "safe_temp_max_c": 25.0,
                        "warning_temp_c": 30.0,
                    },
                    "version": 1,
                }
            ],
            "audit_logs": [],
        }

    def _matches(self, row: Dict[str, Any], filters: Optional[Dict[str, str]]) -> bool:
        if not filters:
            return True
        for key, expr in filters.items():
            if expr.startswith("eq.") and str(row.get(key)) != expr[3:]:
                return False
            if expr.startswith("neq.") and str(row.get(key)) == expr[4:]:
                return False
            if expr.startswith("in.(") and expr.endswith(")"):
                if str(row.get(key)) not in set(expr[4:-1].split(",")):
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
        if order and ".desc" in order:
            col = order.split(".")[0]
            rows.sort(key=lambda r: str(r.get(col, "")), reverse=True)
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
            row.setdefault("started_at", now_iso)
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


def test_complete_e2e_grainguard_workflow() -> None:
    private_key = ec.generate_private_key(ec.SECP256R1())
    db = FullSystemInMemoryDB()
    app = create_app()
    app.dependency_overrides[get_admin_db] = lambda: db
    app.dependency_overrides[get_jwt_verifier] = lambda: LocalVerifier(private_key.public_key())
    app.dependency_overrides[get_settings] = lambda: Settings(
        supabase_url="https://example.supabase.co", llm_api_key=""
    )
    client = TestClient(app)

    h_f1 = {"Authorization": f"Bearer {_token(private_key, 'farmer-1')}"}
    h_f2 = {"Authorization": f"Bearer {_token(private_key, 'farmer-2')}"}
    h_admin = {"Authorization": f"Bearer {_token(private_key, 'admin-1')}"}

    # 1. Create storage unit & batch
    u_res = client.post(
        "/api/v1/storage-units",
        headers=h_f1,
        json={
            "name": "Hermetic Silo E2E",
            "storage_type": "silo",
            "is_hermetic": True,
            "capacity_kg": 15000,
            "location": "Punjab Depot",
        },
    )
    assert u_res.status_code == 201
    unit_id = u_res.json()["id"]

    b_res = client.post(
        "/api/v1/grain-batches",
        headers=h_f1,
        json={
            "storage_unit_id": unit_id,
            "batch_code": "WHT-E2E-01",
            "grain_type": "wheat",
            "quantity_kg": 8000,
            "storage_date": "2026-11-15",
            "initial_moisture_pct": 14.0,
        },
    )
    assert b_res.status_code == 201
    batch_id = b_res.json()["id"]

    # 2. Run fungal_risk simulation for 8 ticks
    sim_start = client.post(
        "/api/v1/simulator/sessions/start",
        headers=h_f1,
        json={
            "storage_unit_id": unit_id,
            "batch_id": batch_id,
            "scenario_key": "fungal_risk",
            "interval_sec": 5,
            "max_ticks": 8,
        },
    )
    assert sim_start.status_code == 201
    sess_id = sim_start.json()["session"]["id"]

    for _ in range(7):
        step = client.post(f"/api/v1/simulator/sessions/{sess_id}/step", headers=h_f1)
        assert step.status_code == 200
    assert step.json()["session"]["status"] == "completed"

    # 3. Also submit 1 manual reading
    man = client.post(
        "/api/v1/readings/manual",
        headers=h_f1,
        json={
            "storage_unit_id": unit_id,
            "batch_id": batch_id,
            "temperature_c": 22.0,
            "relative_humidity_pct": 54.0,
            "grain_moisture_pct": 12.2,
            "co2_ppm": 580.0,
        },
    )
    assert man.status_code == 201

    # 4. Verify readings provenance separation (8 simulated + 1 manual)
    readings = client.get(f"/api/v1/readings?batch_id={batch_id}", headers=h_f1).json()["items"]
    assert len(readings) == 9
    assert sum(1 for r in readings if r["source"] == "simulated") == 8
    assert sum(1 for r in readings if r["source"] == "manual") == 1

    # 5. Verify ML assessments, alerts & contextual recommendations were generated
    assessments = client.get(f"/api/v1/risk-assessments?batch_id={batch_id}", headers=h_f1).json()
    assert len(assessments) == 9
    assert any(a["fungal_risk_level"] in ("Moderate", "High", "Critical") for a in assessments)

    alerts = client.get(f"/api/v1/alerts?batch_id={batch_id}", headers=h_f1).json()
    assert len(alerts) >= 1
    assert any(al["source"] == "simulated" for al in alerts)
    recs = client.get(f"/api/v1/recommendations?batch_id={batch_id}", headers=h_f1).json()
    assert len(recs) >= 1

    # 6. Acknowledge and resolve first alert
    aid = alerts[0]["id"]
    assert client.post(f"/api/v1/alerts/{aid}/acknowledge", headers=h_f1).json()["status"] == "acknowledged"
    assert client.post(f"/api/v1/alerts/{aid}/resolve", headers=h_f1).json()["status"] == "resolved"

    # 7. Dashboard & Analytics reflect real data; CSV/PDF exports work
    dash = client.get("/api/v1/dashboard/summary", headers=h_f1).json()
    assert dash["total_storage_units"] == 1
    assert dash["total_grain_batches"] == 1
    assert len(dash["latest_readings"]) == 9

    ov = client.get("/api/v1/analytics/overview", headers=h_f1).json()
    assert ov["summary"]["simulated_readings"] == 8
    assert ov["summary"]["manual_readings"] == 1
    assert "ensemble-v1.0.0" in ov["model_versions_used"]

    assert client.get("/api/v1/analytics/export/csv", headers=h_f1).status_code == 200
    pdf = client.get("/api/v1/analytics/export/pdf", headers=h_f1)
    assert pdf.status_code == 200 and pdf.content[:4] == b"%PDF"

    # 8. Cross-user isolation: Farmer 2 sees nothing
    assert client.get("/api/v1/storage-units", headers=h_f2).json()["total"] == 0
    assert client.get("/api/v1/alerts", headers=h_f2).json() == []
    assert client.get("/api/v1/dashboard/summary", headers=h_f2).json()["total_storage_units"] == 0

    # 9. Platform Admin sees platform-wide overview
    adm = client.get("/api/v1/admin/overview", headers=h_admin).json()
    assert adm["total_storage_units"] == 1
    assert adm["total_grain_batches"] == 1
    assert adm["total_simulations"] == 1
