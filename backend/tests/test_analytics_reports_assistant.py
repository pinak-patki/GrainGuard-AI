"""Tests for Historical Analytics, CSV/PDF Report Exports, and RBAC-grounded AI Assistant."""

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
from app.services import assistant_service


class Phase7TestDB:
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
                    "name": "Silo North",
                    "storage_type": "silo",
                    "is_hermetic": True,
                    "capacity_kg": 10000,
                    "location": "Zone A",
                    "status": "active",
                },
                {
                    "id": "unit-2",
                    "owner_id": "farmer-2",
                    "organization_id": None,
                    "name": "Secret Silo Two",
                    "storage_type": "silo",
                    "is_hermetic": False,
                    "capacity_kg": 8000,
                    "location": "Zone B",
                    "status": "active",
                },
            ],
            "grain_batches": [
                {
                    "id": "batch-1",
                    "storage_unit_id": "unit-1",
                    "created_by": "farmer-1",
                    "batch_code": "WHT-101",
                    "grain_type": "wheat",
                    "quantity_kg": 4000,
                    "storage_date": "2026-11-20",
                    "initial_moisture_pct": 12.2,
                    "status": "active",
                },
                {
                    "id": "batch-2",
                    "storage_unit_id": "unit-2",
                    "created_by": "farmer-2",
                    "batch_code": "SECRET-BATCH",
                    "grain_type": "maize",
                    "quantity_kg": 3000,
                    "storage_date": "2026-11-20",
                    "initial_moisture_pct": 14.0,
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
        return []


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
def phase7_env():
    private_key = ec.generate_private_key(ec.SECP256R1())
    db = Phase7TestDB()
    app = create_app()
    app.dependency_overrides[get_admin_db] = lambda: db
    app.dependency_overrides[get_jwt_verifier] = lambda: LocalVerifier(private_key.public_key())
    app.dependency_overrides[get_settings] = lambda: Settings(
        supabase_url="https://example.supabase.co",
        llm_api_key="",
    )
    return TestClient(app), private_key, db


def test_analytics_csv_and_pdf_exports_include_ml_outputs_and_isolation(phase7_env) -> None:
    client, key, _ = phase7_env
    h1 = {"Authorization": f"Bearer {_token(key, 'farmer-1')}"}
    h2 = {"Authorization": f"Bearer {_token(key, 'farmer-2')}"}

    # Farmer 1 submits a reading (triggers ML assessment + alert)
    client.post(
        "/api/v1/readings/manual",
        headers=h1,
        json={
            "storage_unit_id": "unit-1",
            "batch_id": "batch-1",
            "temperature_c": 30.8,
            "relative_humidity_pct": 79.0,
            "grain_moisture_pct": 16.4,
            "co2_ppm": 2500.0,
        },
    )

    # Farmer 2 submits a reading in Secret Silo Two
    client.post(
        "/api/v1/readings/manual",
        headers=h2,
        json={
            "storage_unit_id": "unit-2",
            "batch_id": "batch-2",
            "temperature_c": 22.0,
            "relative_humidity_pct": 52.0,
            "grain_moisture_pct": 12.1,
            "co2_ppm": 550.0,
        },
    )

    ov1 = client.get("/api/v1/analytics/overview", headers=h1)
    assert ov1.status_code == 200
    body1 = ov1.json()
    assert body1["summary"]["total_readings"] == 1
    assert body1["summary"]["manual_readings"] == 1
    assert body1["summary"]["total_assessments"] == 1
    assert "ensemble-v1.0.0" in body1["model_versions_used"]
    assert len(body1["storage_comparisons"]) == 1
    assert body1["storage_comparisons"][0]["storage_unit_name"] == "Silo North"

    # CSV export includes ML columns and excludes Farmer 2
    csv_res = client.get("/api/v1/analytics/export/csv", headers=h1)
    assert csv_res.status_code == 200
    assert "text/csv" in csv_res.headers["content-type"]
    assert "WHT-101" in csv_res.text
    assert "ensemble-v1.0.0" in csv_res.text
    assert "SECRET-BATCH" not in csv_res.text

    # PDF export produces valid PDF header
    pdf_res = client.get("/api/v1/analytics/export/pdf", headers=h1)
    assert pdf_res.status_code == 200
    assert "application/pdf" in pdf_res.headers["content-type"]
    assert pdf_res.content[:4] == b"%PDF"


def test_assistant_rbac_isolation_and_context_grounding(phase7_env, monkeypatch) -> None:
    client, key, _ = phase7_env
    h1 = {"Authorization": f"Bearer {_token(key, 'farmer-1')}"}

    client.post(
        "/api/v1/readings/manual",
        headers=h1,
        json={
            "storage_unit_id": "unit-1",
            "batch_id": "batch-1",
            "temperature_c": 31.0,
            "relative_humidity_pct": 78.0,
            "grain_moisture_pct": 16.5,
            "co2_ppm": 2400.0,
        },
    )

    # Cannot ask assistant about Farmer 2's unit or batch
    forbidden = client.post(
        "/api/v1/assistant/chat",
        headers=h1,
        json={"question": "What is happening?", "storage_unit_id": "unit-2"},
    )
    assert forbidden.status_code == 403

    # Test fallback when no LLM_API_KEY is set
    res_no_key = client.post(
        "/api/v1/assistant/chat",
        headers=h1,
        json={"question": "Why is WHT-101 showing high risk?"},
    )
    assert res_no_key.status_code == 200
    assert res_no_key.json()["llm_configured"] is False
    assert res_no_key.json()["context_summary"]["authorized_units"] == 1
    assert res_no_key.json()["context_summary"]["assessments_in_context"] == 1

    # Mock LLM call and confirm Farmer 2's data is NEVER in prompt context
    captured_contexts = []

    async def fake_call_llm(*, settings, question, context, history):
        captured_contexts.append(context)
        return "Mocked grounded Gemini response.", "gemini", "gemini-2.5-flash", True

    monkeypatch.setattr(assistant_service, "call_llm_provider", fake_call_llm)
    res_mocked = client.post(
        "/api/v1/assistant/chat",
        headers=h1,
        json={"question": "Summarize my latest alert."},
    )
    assert res_mocked.status_code == 200
    assert res_mocked.json()["llm_configured"] is True
    assert "Secret Silo Two" not in str(captured_contexts[0])
    assert "Silo North" in str(captured_contexts[0])

    # Confirm compact serializer keeps large multi-unit context cleanly under Groq TPM budget
    oversized = {
        "user_role": "platform_admin",
        "storage_units": [{"name": f"Unit {i}"} for i in range(15)],
        "grain_batches": [{"batch_code": f"B-{i}"} for i in range(20)],
        "recent_readings_last_7d": [{"unit": f"Unit {i}", "notes": "x" * 900} for i in range(12)],
        "latest_ml_assessments": [{"unit": f"Unit {i}", "factors": ["y" * 500]} for i in range(8)],
        "open_alerts": [{"title": "z" * 400} for _ in range(10)],
        "recent_recommendations": [{"why": "w" * 400} for _ in range(6)],
    }
    compact_blob = assistant_service._serialize_context_within_budget(oversized, max_chars=9000)
    assert len(compact_blob) <= 9000
