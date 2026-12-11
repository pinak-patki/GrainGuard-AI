"""Tests for alert generation, deduplication, lifecycle transitions, isolation, and recommendations."""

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


class AlertsTestDB:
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
                    "id": "unit-herm",
                    "owner_id": "farmer-1",
                    "organization_id": None,
                    "name": "Hermetic Bag Stack 1",
                    "storage_type": "hermetic_bag",
                    "is_hermetic": True,
                    "capacity_kg": 5000,
                    "location": "Shed A",
                    "status": "active",
                },
                {
                    "id": "unit-open",
                    "owner_id": "farmer-1",
                    "organization_id": None,
                    "name": "Open Warehouse Bay",
                    "storage_type": "warehouse_bay",
                    "is_hermetic": False,
                    "capacity_kg": 10000,
                    "location": "Shed B",
                    "status": "active",
                },
            ],
            "grain_batches": [
                {
                    "id": "batch-herm",
                    "storage_unit_id": "unit-herm",
                    "created_by": "farmer-1",
                    "batch_code": "RICE-HERM-01",
                    "grain_type": "rice",
                    "quantity_kg": 2000,
                    "storage_date": "2026-11-15",
                    "initial_moisture_pct": 12.2,
                    "status": "active",
                },
                {
                    "id": "batch-open",
                    "storage_unit_id": "unit-open",
                    "created_by": "farmer-1",
                    "batch_code": "WHT-OPEN-01",
                    "grain_type": "wheat",
                    "quantity_kg": 3000,
                    "storage_date": "2026-11-15",
                    "initial_moisture_pct": 12.5,
                    "status": "active",
                },
            ],
            "system_settings": [],
            "sensor_readings": [],
            "risk_assessments": [],
            "anomaly_records": [],
            "alerts": [],
            "recommendations": [],
            "model_registry": [],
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
def alerts_env():
    private_key = ec.generate_private_key(ec.SECP256R1())
    db = AlertsTestDB()
    app = create_app()
    app.dependency_overrides[get_admin_db] = lambda: db
    app.dependency_overrides[get_jwt_verifier] = lambda: LocalVerifier(private_key.public_key())
    return TestClient(app), private_key, db


def test_alert_generation_deduplication_and_lifecycle(alerts_env) -> None:
    client, key, _ = alerts_env
    h1 = {"Authorization": f"Bearer {_token(key, 'farmer-1')}"}
    h2 = {"Authorization": f"Bearer {_token(key, 'farmer-2')}"}

    high_risk_payload = {
        "storage_unit_id": "unit-herm",
        "batch_id": "batch-herm",
        "temperature_c": 31.5,
        "relative_humidity_pct": 81.0,
        "grain_moisture_pct": 16.8,
        "co2_ppm": 3200.0,
        "oxygen_pct": 19.2,
    }

    # First submission creates alerts + contextual recommendations
    r1 = client.post("/api/v1/readings/manual", headers=h1, json=high_risk_payload)
    assert r1.status_code == 201

    alerts_1 = client.get("/api/v1/alerts", headers=h1).json()
    assert len(alerts_1) >= 2
    initial_count = len(alerts_1)

    recs = client.get("/api/v1/recommendations", headers=h1).json()
    assert len(recs) >= 2
    assert any("hermetic" in rec["action_title"].lower() or "hermetic" in rec["action_details"].lower() for rec in recs)
    assert all(len(rec["rationale"]) > 15 for rec in recs)

    # Identical repeated reading does NOT create duplicate unresolved alerts
    r2 = client.post("/api/v1/readings/manual", headers=h1, json=high_risk_payload)
    assert r2.status_code == 201
    alerts_2 = client.get("/api/v1/alerts", headers=h1).json()
    assert len(alerts_2) == initial_count

    # Farmer 2 cannot view or acknowledge Farmer 1's alerts
    assert client.get("/api/v1/alerts", headers=h2).json() == []
    first_alert_id = alerts_2[0]["id"]
    assert client.post(f"/api/v1/alerts/{first_alert_id}/acknowledge", headers=h2).status_code == 403

    # Lifecycle transitions: unread -> read -> acknowledged -> resolved
    assert client.post(f"/api/v1/alerts/{first_alert_id}/read", headers=h1).json()["status"] == "read"
    ack = client.post(f"/api/v1/alerts/{first_alert_id}/acknowledge", headers=h1).json()
    assert ack["status"] == "acknowledged"
    assert ack["acknowledged_by"] == "farmer-1"

    res = client.post(f"/api/v1/alerts/{first_alert_id}/resolve", headers=h1).json()
    assert res["status"] == "resolved"
    assert res["resolved_by"] == "farmer-1"

    counts = client.get("/api/v1/alerts/counts", headers=h1).json()
    assert counts["resolved"] == 1


def test_non_hermetic_recommendations_mention_aeration(alerts_env) -> None:
    client, key, _ = alerts_env
    h1 = {"Authorization": f"Bearer {_token(key, 'farmer-1')}"}

    r = client.post(
        "/api/v1/readings/manual",
        headers=h1,
        json={
            "storage_unit_id": "unit-open",
            "batch_id": "batch-open",
            "temperature_c": 31.0,
            "relative_humidity_pct": 78.0,
            "grain_moisture_pct": 16.5,
            "co2_ppm": 2400.0,
        },
    )
    assert r.status_code == 201

    recs = client.get("/api/v1/recommendations?storage_unit_id=unit-open", headers=h1).json()
    assert len(recs) >= 2
    assert any("aeration" in rec["action_title"].lower() or "aeration" in rec["action_details"].lower() for rec in recs)
