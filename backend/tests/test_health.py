"""Smoke tests for Phase 1 FastAPI foundation."""

from fastapi.testclient import TestClient

from app.main import create_app


def test_root_endpoint() -> None:
    client = TestClient(create_app())
    response = client.get("/")
    assert response.status_code == 200
    body = response.json()
    assert body["health"] == "/api/v1/health"
    assert body["docs"] == "/docs"


def test_health_endpoint_does_not_leak_secrets() -> None:
    client = TestClient(create_app())
    response = client.get("/api/v1/health")
    assert response.status_code == 200
    body = response.json()
    assert body["status"] == "ok"
    assert "supabase" in body
    assert isinstance(body["supabase"]["url_configured"], bool)
    assert isinstance(body["supabase"]["public_key_configured"], bool)
    assert isinstance(body["supabase"]["service_role_configured"], bool)

    serialized = response.text
    assert "sb_publishable_" not in serialized
    assert "juhpftqzvjkogaaofqtx" not in serialized
