"""Unit tests for ES256/HS256 JWT verification, active-user enforcement, and RBAC."""

from datetime import datetime, timedelta, timezone
from typing import Any, Dict, Optional

from cryptography.hazmat.primitives.asymmetric import ec
from fastapi.testclient import TestClient
import jwt
import pytest

from app.core.config import Settings
from app.core.security import SupabaseJWTVerifier, get_admin_db, get_jwt_verifier
from app.main import create_app


class FakeSupabaseDB:
    """In-memory mock of SupabaseRestClient for isolated RBAC tests."""

    def __init__(self, profiles: Dict[str, Dict[str, Any]], orgs: Optional[Dict[str, Dict[str, Any]]] = None):
        self.profiles = profiles
        self.orgs = orgs or {}

    async def select_one(self, table: str, *, columns: str = "*", filters: Dict[str, str]):
        eq_val = filters.get("id", "").removeprefix("eq.")
        if table == "profiles":
            return self.profiles.get(eq_val)
        if table == "organizations":
            return self.orgs.get(eq_val)
        return None

    async def update(self, table: str, *, filters: Dict[str, str], payload: Dict[str, Any]):
        eq_val = filters.get("id", "").removeprefix("eq.")
        if table == "profiles" and eq_val in self.profiles:
            self.profiles[eq_val].update(payload)
            return [self.profiles[eq_val]]
        return []


def _generate_ec_keypair():
    private_key = ec.generate_private_key(ec.SECP256R1())
    public_key = private_key.public_key()
    return private_key, public_key


def _make_es256_token(private_key, sub: str, exp_delta_minutes: int = 30) -> str:
    now = datetime.now(timezone.utc)
    payload = {
        "sub": sub,
        "aud": "authenticated",
        "iat": int(now.timestamp()),
        "exp": int((now + timedelta(minutes=exp_delta_minutes)).timestamp()),
    }
    return jwt.encode(payload, private_key, algorithm="ES256", headers={"kid": "test-ec-key"})


class LocalECVerifier(SupabaseJWTVerifier):
    """Test verifier validating ES256 tokens against an in-memory EC public key."""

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


@pytest.fixture
def auth_test_env():
    private_key, public_key = _generate_ec_keypair()
    profiles = {
        "user-farmer": {
            "id": "user-farmer",
            "email": "farmer@example.com",
            "full_name": "Asha Patel",
            "phone": None,
            "role": "farmer",
            "organization_id": None,
            "is_active": True,
            "created_at": "2026-12-08T00:00:00Z",
        },
        "user-warehouse": {
            "id": "user-warehouse",
            "email": "wh@example.com",
            "full_name": "Ravi Kumar",
            "phone": "+91-9000000000",
            "role": "warehouse_admin",
            "organization_id": "org-1",
            "is_active": True,
            "created_at": "2026-12-08T00:00:00Z",
        },
        "user-admin": {
            "id": "user-admin",
            "email": "admin@example.com",
            "full_name": "Platform Lead",
            "phone": None,
            "role": "platform_admin",
            "organization_id": None,
            "is_active": True,
            "created_at": "2026-12-08T00:00:00Z",
        },
        "user-inactive": {
            "id": "user-inactive",
            "email": "inactive@example.com",
            "full_name": "Disabled User",
            "phone": None,
            "role": "farmer",
            "organization_id": None,
            "is_active": False,
            "created_at": "2026-12-08T00:00:00Z",
        },
    }
    orgs = {
        "org-1": {
            "id": "org-1",
            "name": "GreenHarvest Co-op",
            "region": "Punjab",
            "is_active": True,
        }
    }

    app = create_app()
    fake_db = FakeSupabaseDB(profiles, orgs)
    verifier = LocalECVerifier(public_key)
    app.dependency_overrides[get_admin_db] = lambda: fake_db
    app.dependency_overrides[get_jwt_verifier] = lambda: verifier

    return TestClient(app), private_key


def test_unauthenticated_request_rejected(auth_test_env) -> None:
    client, _ = auth_test_env
    res = client.get("/api/v1/auth/me")
    assert res.status_code == 401


def test_inactive_account_rejected(auth_test_env) -> None:
    client, private_key = auth_test_env
    token = _make_es256_token(private_key, "user-inactive")
    res = client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {token}"})
    assert res.status_code == 403


def test_farmer_profile_and_rbac_isolation(auth_test_env) -> None:
    client, private_key = auth_test_env
    token = _make_es256_token(private_key, "user-farmer")
    headers = {"Authorization": f"Bearer {token}"}

    me = client.get("/api/v1/auth/me", headers=headers)
    assert me.status_code == 200
    assert me.json()["role"] == "farmer"

    assert client.get("/api/v1/auth/rbac-check/farmer", headers=headers).status_code == 200
    assert client.get("/api/v1/auth/rbac-check/warehouse", headers=headers).status_code == 403
    assert client.get("/api/v1/auth/rbac-check/admin", headers=headers).status_code == 403


def test_warehouse_admin_profile_and_rbac_isolation(auth_test_env) -> None:
    client, private_key = auth_test_env
    token = _make_es256_token(private_key, "user-warehouse")
    headers = {"Authorization": f"Bearer {token}"}

    me = client.get("/api/v1/auth/me", headers=headers)
    assert me.status_code == 200
    assert me.json()["organization"]["name"] == "GreenHarvest Co-op"

    assert client.get("/api/v1/auth/rbac-check/farmer", headers=headers).status_code == 200
    assert client.get("/api/v1/auth/rbac-check/warehouse", headers=headers).status_code == 200
    assert client.get("/api/v1/auth/rbac-check/admin", headers=headers).status_code == 403


def test_platform_admin_full_rbac_access_and_profile_update(auth_test_env) -> None:
    client, private_key = auth_test_env
    token = _make_es256_token(private_key, "user-admin")
    headers = {"Authorization": f"Bearer {token}"}

    assert client.get("/api/v1/auth/rbac-check/admin", headers=headers).status_code == 200

    patch = client.patch(
        "/api/v1/auth/me",
        headers=headers,
        json={"full_name": "Lead Admin"},
    )
    assert patch.status_code == 200
    assert patch.json()["full_name"] == "Lead Admin"


def test_hs256_and_expired_token_validation() -> None:
    verifier = SupabaseJWTVerifier(
        Settings(
            supabase_url="https://example.supabase.co",
            supabase_jwt_secret="super-secret-test-key-with-32-bytes-minimum",
        )
    )
    now = datetime.now(timezone.utc)
    expired = jwt.encode(
        {
            "sub": "u1",
            "aud": "authenticated",
            "exp": int((now - timedelta(minutes=5)).timestamp()),
        },
        "super-secret-test-key-with-32-bytes-minimum",
        algorithm="HS256",
    )
    with pytest.raises(Exception) as exc_info:
        verifier.decode_token(expired)
    assert "expired" in str(exc_info.value).lower()


def test_public_register_blocks_platform_admin_and_requires_org_for_warehouse(auth_test_env) -> None:
    client, _ = auth_test_env
    # Attempting to self-register as platform_admin must be rejected (422)
    escalate = client.post(
        "/api/v1/auth/register",
        json={
            "full_name": "Hacker",
            "email": "hacker@example.com",
            "password": "password123",
            "role": "platform_admin",
        },
    )
    assert escalate.status_code == 422

    # Warehouse admin without organization_name rejected (400)
    missing_org = client.post(
        "/api/v1/auth/register",
        json={
            "full_name": "WH Lead",
            "email": "wh2@example.com",
            "password": "password123",
            "role": "warehouse_admin",
        },
    )
    assert missing_org.status_code == 400
