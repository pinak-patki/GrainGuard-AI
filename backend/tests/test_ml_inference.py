"""Tests for ML risk inference, anomaly detection, and post-reading assessment persistence."""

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
from app.ml.inference import run_inference


def test_ml_inference_normal_vs_high_risk_and_anomaly() -> None:
    unit = {"id": "u1", "is_hermetic": True}
    batch = {"id": "b1", "grain_type": "wheat", "storage_date": "2026-11-20"}

    safe_reading = {
        "id": "r1",
        "temperature_c": 21.5,
        "relative_humidity_pct": 54.0,
        "grain_moisture_pct": 12.1,
        "co2_ppm": 580.0,
        "oxygen_pct": 17.5,
        "recorded_at": "2026-12-08T10:00:00Z",
    }
    safe_res = run_inference(
        reading=safe_reading,
        recent_history=[],
        batch=batch,
        unit=unit,
    )
    assert safe_res["fungal_risk_level"] == "Low"
    assert safe_res["anomaly_detected"] is False
    assert "do not confirm" in safe_res["uncertainty_note"].lower()

    # High fungal/pest stress + sudden temperature/CO2 jump
    stressed_reading = {
        "id": "r2",
        "temperature_c": 32.5,
        "relative_humidity_pct": 81.5,
        "grain_moisture_pct": 17.2,
        "co2_ppm": 3400.0,
        "oxygen_pct": 13.0,
        "recorded_at": "2026-12-08T10:05:00Z",
    }
    stressed_res = run_inference(
        reading=stressed_reading,
        recent_history=[safe_reading],
        batch=batch,
        unit=unit,
    )
    assert stressed_res["fungal_risk_level"] in ("High", "Critical")
    assert stressed_res["pest_risk_level"] in ("Moderate", "High", "Critical")
    assert stressed_res["anomaly_detected"] is True
    assert len(stressed_res["anomalies"]) >= 1
    assert len(stressed_res["contributing_factors"]) >= 2


class MLTestDB:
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
                }
            ],
            "storage_units": [
                {
                    "id": "unit-1",
                    "owner_id": "farmer-1",
                    "organization_id": None,
                    "name": "Silo Alpha",
                    "storage_type": "silo",
                    "is_hermetic": True,
                    "capacity_kg": 10000,
                    "location": "Depot 1",
                    "status": "active",
                }
            ],
            "grain_batches": [
                {
                    "id": "batch-1",
                    "storage_unit_id": "unit-1",
                    "created_by": "farmer-1",
                    "batch_code": "WHT-ML-01",
                    "grain_type": "wheat",
                    "quantity_kg": 4000,
                    "storage_date": "2026-11-15",
                    "initial_moisture_pct": 12.2,
                    "status": "active",
                }
            ],
            "system_settings": [],
            "sensor_readings": [],
            "risk_assessments": [],
            "anomaly_records": [],
            "model_registry": [],
        }

    def _matches(self, row: Dict[str, Any], filters: Optional[Dict[str, str]]) -> bool:
        if not filters:
            return True
        for key, expr in filters.items():
            if expr.startswith("eq.") and str(row.get(key)) != expr[3:]:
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


def test_manual_reading_triggers_automatic_risk_assessment_api() -> None:
    private_key = ec.generate_private_key(ec.SECP256R1())
    db = MLTestDB()
    app = create_app()
    app.dependency_overrides[get_admin_db] = lambda: db
    app.dependency_overrides[get_jwt_verifier] = lambda: LocalVerifier(private_key.public_key())
    client = TestClient(app)

    now = datetime.now(timezone.utc)
    tok = jwt.encode(
        {"sub": "farmer-1", "aud": "authenticated", "exp": int((now + timedelta(minutes=30)).timestamp())},
        private_key,
        algorithm="ES256",
    )
    headers = {"Authorization": f"Bearer {tok}"}

    res = client.post(
        "/api/v1/readings/manual",
        headers=headers,
        json={
            "storage_unit_id": "unit-1",
            "batch_id": "batch-1",
            "temperature_c": 31.2,
            "relative_humidity_pct": 80.0,
            "grain_moisture_pct": 16.9,
            "co2_ppm": 3200.0,
            "oxygen_pct": 14.5,
        },
    )
    assert res.status_code == 201

    assessments = client.get("/api/v1/risk-assessments", headers=headers)
    assert assessments.status_code == 200
    items = assessments.json()
    assert len(items) == 1
    assert items[0]["fungal_risk_level"] in ("High", "Critical")
    assert items[0]["anomaly_detected"] is True
    assert items[0]["model_version"] == "ensemble-v1.0.0"

    models_res = client.get("/api/v1/risk-assessments/models", headers=headers)
    assert models_res.status_code == 200
    assert len(models_res.json()["models"]) == 4
