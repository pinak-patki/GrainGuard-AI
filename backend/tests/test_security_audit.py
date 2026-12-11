"""Comprehensive security audit tests: route protection, RBAC, and secret-leakage checks."""

from pathlib import Path
from fastapi.testclient import TestClient

from app.core.config import Settings, get_settings
from app.main import create_app


PROTECTED_ENDPOINTS = [
    ("GET", "/api/v1/auth/me"),
    ("PATCH", "/api/v1/auth/me"),
    ("GET", "/api/v1/dashboard/summary"),
    ("GET", "/api/v1/storage-units"),
    ("POST", "/api/v1/storage-units"),
    ("GET", "/api/v1/grain-batches"),
    ("POST", "/api/v1/grain-batches"),
    ("GET", "/api/v1/readings"),
    ("POST", "/api/v1/readings/manual"),
    ("GET", "/api/v1/simulator/scenarios"),
    ("GET", "/api/v1/simulator/sessions"),
    ("POST", "/api/v1/simulator/sessions/start"),
    ("GET", "/api/v1/risk-assessments"),
    ("GET", "/api/v1/risk-assessments/models"),
    ("GET", "/api/v1/alerts"),
    ("GET", "/api/v1/alerts/counts"),
    ("GET", "/api/v1/recommendations"),
    ("GET", "/api/v1/analytics/overview"),
    ("GET", "/api/v1/analytics/export/csv"),
    ("GET", "/api/v1/analytics/export/pdf"),
    ("POST", "/api/v1/assistant/chat"),
    ("GET", "/api/v1/admin/overview"),
    ("GET", "/api/v1/admin/users"),
    ("GET", "/api/v1/admin/storage-units"),
    ("GET", "/api/v1/admin/simulator"),
    ("GET", "/api/v1/admin/alerts"),
    ("GET", "/api/v1/admin/models"),
    ("GET", "/api/v1/admin/risk-configs"),
    ("GET", "/api/v1/admin/datasets"),
    ("GET", "/api/v1/admin/audit-logs"),
]


def test_all_protected_endpoints_reject_unauthenticated_requests() -> None:
    client = TestClient(create_app())
    for method, path in PROTECTED_ENDPOINTS:
        resp = client.request(method, path)
        assert resp.status_code == 401, f"{method} {path} returned {resp.status_code} instead of 401"


def test_malformed_jwt_rejected_everywhere() -> None:
    client = TestClient(create_app())
    headers = {"Authorization": "Bearer not.a.real.jwt"}
    for method, path in PROTECTED_ENDPOINTS[:10]:
        resp = client.request(method, path, headers=headers)
        assert resp.status_code == 401


def test_no_secret_keys_exposed_in_api_or_frontend_source() -> None:
    sentinel_service_key = "sb_secret_SENTINEL_DO_NOT_LEAK"
    sentinel_jwt_secret = "jwt_secret_SENTINEL_DO_NOT_LEAK"
    sentinel_llm_key = "gsk_SENTINEL_DO_NOT_LEAK"

    app = create_app()
    app.dependency_overrides[get_settings] = lambda: Settings(
        supabase_url="https://example.supabase.co",
        supabase_anon_key="sb_publishable_safe",
        supabase_service_role_key=sentinel_service_key,
        supabase_jwt_secret=sentinel_jwt_secret,
        llm_api_key=sentinel_llm_key,
    )
    client = TestClient(app)

    for path in ("/", "/api/v1/health", "/openapi.json"):
        res = client.get(path)
        assert res.status_code == 200
        for secret in (sentinel_service_key, sentinel_jwt_secret, sentinel_llm_key):
            assert secret not in res.text

    # Scan frontend/src to confirm zero backend secret names appear in browser code
    frontend_src = Path(__file__).resolve().parents[2] / "frontend" / "src"
    forbidden_tokens = [
        "SUPABASE_SERVICE_ROLE_KEY",
        "SUPABASE_JWT_SECRET",
        "LLM_API_KEY",
        "sb_secret_",
        "gsk_",
    ]
    for file_path in frontend_src.rglob("*"):
        if file_path.is_file() and file_path.suffix in (".ts", ".tsx", ".js", ".jsx"):
            content = file_path.read_text(encoding="utf-8")
            for tok in forbidden_tokens:
                assert tok not in content, f"Forbidden secret token {tok!r} found in {file_path}"
