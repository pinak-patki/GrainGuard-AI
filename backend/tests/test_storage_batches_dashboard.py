"""Tests for Storage Unit CRUD, Grain Batch capacity & thresholds, Dashboard, and Isolation."""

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


class InMemorySupabaseDB:
    """In-memory PostgREST simulator supporting basic eq/neq/in/or filters."""

    def __init__(self) -> None:
        self.tables: Dict[str, List[Dict[str, Any]]] = {
            "profiles": [
                {
                    "id": "farmer-a",
                    "email": "a@farm.com",
                    "full_name": "Farmer A",
                    "phone": None,
                    "role": "farmer",
                    "organization_id": None,
                    "is_active": True,
                },
                {
                    "id": "farmer-b",
                    "email": "b@farm.com",
                    "full_name": "Farmer B",
                    "phone": None,
                    "role": "farmer",
                    "organization_id": None,
                    "is_active": True,
                },
                {
                    "id": "wh-org1",
                    "email": "wh@coop.com",
                    "full_name": "Warehouse Lead",
                    "phone": None,
                    "role": "warehouse_admin",
                    "organization_id": "org-1",
                    "is_active": True,
                },
            ],
            "organizations": [
                {"id": "org-1", "name": "Coop One", "region": "North", "is_active": True}
            ],
            "storage_units": [],
            "grain_batches": [],
            "sensor_readings": [],
            "risk_assessments": [],
            "alerts": [],
            "system_settings": [
                {
                    "id": "set-1",
                    "setting_key": "risk_thresholds_wheat",
                    "category": "risk_threshold",
                    "value_json": {
                        "grain_type": "wheat",
                        "safe_moisture_max_pct": 13.0,
                        "warning_moisture_pct": 14.5,
                    },
                }
            ],
        }

    def _matches(self, row: Dict[str, Any], filters: Optional[Dict[str, str]]) -> bool:
        if not filters:
            return True
        for key, expr in filters.items():
            if key == "or" and expr.startswith("(") and expr.endswith(")"):
                clauses = expr[1:-1].split(",")
                if not any(
                    str(row.get(c.split(".")[0])) == c.split(".eq.")[1]
                    for c in clauses
                    if ".eq." in c
                ):
                    return False
                continue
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


class TestVerifier(SupabaseJWTVerifier):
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
def env():
    private_key = ec.generate_private_key(ec.SECP256R1())
    db = InMemorySupabaseDB()
    app = create_app()
    app.dependency_overrides[get_admin_db] = lambda: db
    app.dependency_overrides[get_jwt_verifier] = lambda: TestVerifier(private_key.public_key())
    return TestClient(app), private_key, db


def test_storage_and_batch_crud_capacity_and_isolation(env) -> None:
    client, key, _ = env
    h_a = {"Authorization": f"Bearer {_token(key, 'farmer-a')}"}
    h_b = {"Authorization": f"Bearer {_token(key, 'farmer-b')}"}

    # 1. Farmer A creates a 10,000 kg hermetic silo
    res = client.post(
        "/api/v1/storage-units",
        headers=h_a,
        json={
            "name": "North Hermetic Silo 1",
            "storage_type": "silo",
            "is_hermetic": True,
            "capacity_kg": 10000,
            "location": "Ludhiana Plot 4",
        },
    )
    assert res.status_code == 201
    unit_id = res.json()["id"]

    # 2. Farmer B cannot see or edit Farmer A's silo
    assert client.get("/api/v1/storage-units", headers=h_b).json()["total"] == 0
    assert client.get(f"/api/v1/storage-units/{unit_id}", headers=h_b).status_code == 403
    assert (
        client.patch(
            f"/api/v1/storage-units/{unit_id}",
            headers=h_b,
            json={"name": "Hijacked"},
        ).status_code
        == 403
    )

    # 3. Farmer A creates a wheat batch within capacity
    batch_res = client.post(
        "/api/v1/grain-batches",
        headers=h_a,
        json={
            "storage_unit_id": unit_id,
            "batch_code": "WHT-2026-01",
            "grain_type": "wheat",
            "quantity_kg": 6000,
            "storage_date": "2026-12-01",
            "initial_moisture_pct": 12.4,
        },
    )
    assert batch_res.status_code == 201
    batch_data = batch_res.json()
    assert batch_data["risk_thresholds"]["safe_moisture_max_pct"] == 13.0

    # 4. Capacity enforcement blocks exceeding remaining 4,000 kg
    over_res = client.post(
        "/api/v1/grain-batches",
        headers=h_a,
        json={
            "storage_unit_id": unit_id,
            "batch_code": "WHT-2026-02",
            "grain_type": "wheat",
            "quantity_kg": 5000,
            "storage_date": "2026-12-02",
        },
    )
    assert over_res.status_code == 400
    assert "exceeds remaining storage capacity" in over_res.json()["detail"]

    # 5. Farmer B cannot register a batch into Farmer A's silo
    cross_batch = client.post(
        "/api/v1/grain-batches",
        headers=h_b,
        json={
            "storage_unit_id": unit_id,
            "batch_code": "HACK-01",
            "grain_type": "rice",
            "quantity_kg": 100,
            "storage_date": "2026-12-02",
        },
    )
    assert cross_batch.status_code == 403

    # 6. Dashboard reflects Farmer A's real counts and Farmer B's empty state
    dash_a = client.get("/api/v1/dashboard/summary", headers=h_a).json()
    assert dash_a["total_storage_units"] == 1
    assert dash_a["total_grain_batches"] == 1
    assert dash_a["healthy_storage_units"] == 1

    dash_b = client.get("/api/v1/dashboard/summary", headers=h_b).json()
    assert dash_b["total_storage_units"] == 0
    assert dash_b["total_grain_batches"] == 0

    # 7. Archive silo
    arch = client.post(f"/api/v1/storage-units/{unit_id}/archive", headers=h_a)
    assert arch.status_code == 200
    assert arch.json()["status"] == "archived"
