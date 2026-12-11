"""Tests for Virtual Sensor Simulator (6 scenarios, resource caps) and Manual Data Entry."""

from datetime import datetime, timedelta, timezone
import random
from typing import Any, Dict, List, Optional
import uuid

from cryptography.hazmat.primitives.asymmetric import ec
from fastapi.testclient import TestClient
import jwt
import pytest

from app.core.config import Settings
from app.core.security import SupabaseJWTVerifier, get_admin_db, get_jwt_verifier
from app.main import create_app
from app.simulator import SCENARIO_SPECS
from app.simulator.engine import initial_simulator_state, step_simulator_state


class SimulatorTestDB:
    """In-memory DB mock supporting simulator_configs, sessions, units, batches, readings."""

    def __init__(self) -> None:
        self.tables: Dict[str, List[Dict[str, Any]]] = {
            "profiles": [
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
                    "id": "farmer-2",
                    "email": "f2@farm.com",
                    "full_name": "Farmer Two",
                    "phone": None,
                    "role": "farmer",
                    "organization_id": None,
                    "is_active": True,
                },
            ],
            "storage_units": [
                {
                    "id": "unit-1",
                    "owner_id": "farmer-1",
                    "organization_id": None,
                    "name": "Silo 1",
                    "storage_type": "silo",
                    "is_hermetic": True,
                    "capacity_kg": 10000,
                    "location": "Field A",
                    "status": "active",
                },
                {
                    "id": "unit-2",
                    "owner_id": "farmer-1",
                    "organization_id": None,
                    "name": "Silo 2",
                    "storage_type": "silo",
                    "is_hermetic": True,
                    "capacity_kg": 10000,
                    "location": "Field B",
                    "status": "active",
                },
            ],
            "grain_batches": [
                {
                    "id": "batch-1",
                    "storage_unit_id": "unit-1",
                    "created_by": "farmer-1",
                    "batch_code": "WHT-01",
                    "grain_type": "wheat",
                    "quantity_kg": 5000,
                    "storage_date": "2026-12-01",
                    "initial_moisture_pct": 12.3,
                    "status": "active",
                }
            ],
            "simulation_configs": [
                {
                    "id": f"cfg-{key}",
                    "scenario_key": key,
                    "display_name": spec.display_name,
                    "description": spec.description,
                    "default_interval_sec": spec.default_interval_sec,
                    "is_enabled": True,
                }
                for key, spec in SCENARIO_SPECS.items()
            ],
            "simulation_sessions": [],
            "sensor_readings": [],
        }

    def _matches(self, row: Dict[str, Any], filters: Optional[Dict[str, str]]) -> bool:
        if not filters:
            return True
        for key, expr in filters.items():
            if expr.startswith("eq."):
                if str(row.get(key)) != expr[3:]:
                    return False
            elif expr.startswith("neq."):
                if str(row.get(key)) == expr[4:]:
                    return False
            elif expr.startswith("in.(") and expr.endswith(")"):
                vals = set(expr[4:-1].split(","))
                if str(row.get(key)) not in vals:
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

    async def select_one(
        self,
        table: str,
        *,
        columns: str = "*",
        filters: Dict[str, str],
    ) -> Optional[Dict[str, Any]]:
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
            self.tables.setdefault(table, []).append(row)
            inserted.append(dict(row))
        return inserted

    async def update(self, table: str, *, filters: Dict[str, str], payload: Dict[str, Any]):
        updated = []
        for row in self.tables.get(table, []):
            if self._matches(row, filters):
                row.update(payload)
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
        {
            "sub": sub,
            "aud": "authenticated",
            "exp": int((now + timedelta(minutes=30)).timestamp()),
        },
        private_key,
        algorithm="ES256",
    )


@pytest.fixture
def sim_env():
    private_key = ec.generate_private_key(ec.SECP256R1())
    db = SimulatorTestDB()
    app = create_app()
    app.dependency_overrides[get_admin_db] = lambda: db
    app.dependency_overrides[get_jwt_verifier] = lambda: LocalVerifier(private_key.public_key())
    return TestClient(app), private_key, db


def test_all_six_scenarios_produce_realistic_trajectories() -> None:
    rng = random.Random(42)
    trajectories: Dict[str, List[Dict[str, float]]] = {}
    for key in SCENARIO_SPECS:
        state = initial_simulator_state(key, is_hermetic=True, initial_moisture_pct=12.4)
        steps = [state]
        for tick in range(1, 15):
            state = step_simulator_state(key, state, tick_index=tick, is_hermetic=True, rng=rng)
            assert -10 <= state["temperature_c"] <= 65
            assert 5 <= state["relative_humidity_pct"] <= 99
            assert 4 <= state["grain_moisture_pct"] <= 35
            assert 350 <= state["co2_ppm"] <= 25000
            assert 0.5 <= state["oxygen_pct"] <= 21.0
            steps.append(state)
        trajectories[key] = steps

    assert trajectories["increasing_moisture"][-1]["grain_moisture_pct"] > trajectories["increasing_moisture"][0]["grain_moisture_pct"]
    assert trajectories["temperature_spike"][-1]["temperature_c"] > trajectories["temperature_spike"][0]["temperature_c"] + 4.0
    assert trajectories["fungal_risk"][-1]["relative_humidity_pct"] > 72.0
    assert trajectories["pest_activity"][-1]["co2_ppm"] > trajectories["pest_activity"][0]["co2_ppm"] + 800
    assert trajectories["hermetic_seal_failure"][-1]["oxygen_pct"] > trajectories["hermetic_seal_failure"][0]["oxygen_pct"] + 5.0


def test_simulator_lifecycle_source_tagging_and_caps(sim_env) -> None:
    client, key, _ = sim_env
    h1 = {"Authorization": f"Bearer {_token(key, 'farmer-1')}"}
    h2 = {"Authorization": f"Bearer {_token(key, 'farmer-2')}"}

    scenarios = client.get("/api/v1/simulator/scenarios", headers=h1)
    assert scenarios.status_code == 200
    assert len(scenarios.json()) == 6

    # Start session with max_ticks=5
    start = client.post(
        "/api/v1/simulator/sessions/start",
        headers=h1,
        json={
            "storage_unit_id": "unit-1",
            "batch_id": "batch-1",
            "scenario_key": "fungal_risk",
            "interval_sec": 5,
            "max_ticks": 5,
        },
    )
    assert start.status_code == 201
    session_id = start.json()["session"]["id"]
    assert start.json()["session"]["tick_count"] == 1
    assert start.json()["reading"]["source"] == "simulated"
    assert start.json()["reading"]["simulation_session_id"] == session_id

    # Step to max_ticks=5 and verify auto-completion
    for _ in range(4):
        step = client.post(f"/api/v1/simulator/sessions/{session_id}/step", headers=h1)
        assert step.status_code == 200
    assert step.json()["session"]["status"] == "completed"
    assert step.json()["session"]["tick_count"] == 5

    # Concurrent session cap (max 2 running per user)
    for _ in range(2):
        r = client.post(
            "/api/v1/simulator/sessions/start",
            headers=h1,
            json={
                "storage_unit_id": "unit-1",
                "batch_id": "batch-1",
                "scenario_key": "normal_storage",
                "interval_sec": 5,
                "max_ticks": 20,
            },
        )
        assert r.status_code == 201

    third = client.post(
        "/api/v1/simulator/sessions/start",
        headers=h1,
        json={
            "storage_unit_id": "unit-1",
            "batch_id": "batch-1",
            "scenario_key": "normal_storage",
            "interval_sec": 5,
            "max_ticks": 20,
        },
    )
    assert third.status_code == 429

    # Cross-user stop attempt blocked
    assert (
        client.post(f"/api/v1/simulator/sessions/{r.json()['session']['id']}/stop", headers=h2).status_code
        == 403
    )


def test_manual_reading_validation_and_provenance(sim_env) -> None:
    client, key, _ = sim_env
    h1 = {"Authorization": f"Bearer {_token(key, 'farmer-1')}"}
    h2 = {"Authorization": f"Bearer {_token(key, 'farmer-2')}"}

    # Valid manual reading
    ok = client.post(
        "/api/v1/readings/manual",
        headers=h1,
        json={
            "storage_unit_id": "unit-1",
            "batch_id": "batch-1",
            "temperature_c": 23.4,
            "relative_humidity_pct": 58.0,
            "grain_moisture_pct": 12.6,
            "co2_ppm": 610.0,
            "oxygen_pct": 19.8,
            "notes": "Handheld moisture meter check",
        },
    )
    assert ok.status_code == 201
    assert ok.json()["source"] == "manual"
    assert ok.json()["simulation_session_id"] is None

    # Invalid range (>100% humidity) rejected
    bad_range = client.post(
        "/api/v1/readings/manual",
        headers=h1,
        json={
            "storage_unit_id": "unit-1",
            "batch_id": "batch-1",
            "temperature_c": 23.4,
            "relative_humidity_pct": 140.0,
            "grain_moisture_pct": 12.6,
            "co2_ppm": 610.0,
        },
    )
    assert bad_range.status_code == 422

    # Future timestamp rejected
    future_ts = (datetime.now(timezone.utc) + timedelta(hours=2)).isoformat()
    bad_time = client.post(
        "/api/v1/readings/manual",
        headers=h1,
        json={
            "storage_unit_id": "unit-1",
            "batch_id": "batch-1",
            "temperature_c": 23.4,
            "relative_humidity_pct": 58.0,
            "grain_moisture_pct": 12.6,
            "co2_ppm": 610.0,
            "recorded_at": future_ts,
        },
    )
    assert bad_time.status_code == 422

    # Mismatched storage_unit_id rejected
    mismatch = client.post(
        "/api/v1/readings/manual",
        headers=h1,
        json={
            "storage_unit_id": "unit-2",
            "batch_id": "batch-1",
            "temperature_c": 23.4,
            "relative_humidity_pct": 58.0,
            "grain_moisture_pct": 12.6,
            "co2_ppm": 610.0,
        },
    )
    assert mismatch.status_code == 400

    # Unauthorized user rejected
    unauth = client.post(
        "/api/v1/readings/manual",
        headers=h2,
        json={
            "storage_unit_id": "unit-1",
            "batch_id": "batch-1",
            "temperature_c": 23.4,
            "relative_humidity_pct": 58.0,
            "grain_moisture_pct": 12.6,
            "co2_ppm": 610.0,
        },
    )
    assert unauth.status_code == 403
