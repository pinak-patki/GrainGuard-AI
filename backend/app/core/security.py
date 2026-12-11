"""Supabase JWT verification (ECC P-256 JWKS + HS256 fallback) and RBAC guards."""

from collections import OrderedDict
from dataclasses import dataclass
from functools import lru_cache
import time
from typing import Any, Callable, Dict, Iterable, List, Optional
import logging

import jwt
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from app.core.config import Settings, get_settings
from app.core.supabase_client import SupabaseClientError, SupabaseRestClient, get_supabase_admin_client
from app.schemas.auth import UserRole

logger = logging.getLogger(__name__)
bearer_scheme = HTTPBearer(auto_error=False)

# Bounded LRU + short-TTL profile cache (~128 entries max) to avoid hitting Supabase
# on every single protected endpoint call while keeping RAM footprint tiny (<64 KB).
_PROFILE_CACHE_TTL_SEC = 20.0
_PROFILE_CACHE_MAX = 128
_PROFILE_CACHE: "OrderedDict[str, tuple[float, AuthenticatedUser]]" = OrderedDict()


def invalidate_user_profile_cache(user_id: Optional[str] = None) -> None:
    """Evict one or all cached authenticated user profiles."""
    if user_id is None:
        _PROFILE_CACHE.clear()
    else:
        _PROFILE_CACHE.pop(user_id, None)


@dataclass(frozen=True)
class AuthenticatedUser:
    """Verified user identity and role resolved from Supabase Auth + profiles."""

    id: str
    email: str
    full_name: str
    phone: Optional[str]
    role: UserRole
    organization_id: Optional[str]
    is_active: bool


ROLE_CAPABILITIES: Dict[UserRole, List[str]] = {
    "farmer": [
        "storage:manage_own",
        "batch:manage_own",
        "reading:manual_entry",
        "simulator:run_own",
        "analytics:view_own",
        "assistant:use",
    ],
    "warehouse_admin": [
        "storage:manage_org",
        "batch:manage_org",
        "reading:manual_entry",
        "simulator:run_org",
        "analytics:compare_org",
        "users:manage_org",
        "assistant:use",
    ],
    "platform_admin": [
        "platform:admin_panel",
        "users:manage_all",
        "storage:oversight_all",
        "simulator:configure",
        "alerts:oversight_all",
        "ml:monitor_and_approve",
        "risk_config:manage",
        "datasets:manage",
        "audit_logs:view",
        "assistant:use",
    ],
}


@lru_cache(maxsize=4)
def _get_jwk_client(jwks_url: str) -> jwt.PyJWKClient:
    return jwt.PyJWKClient(jwks_url, cache_jwk_set=True, lifespan=3600)


class SupabaseJWTVerifier:
    """Verifies Supabase access tokens via JWKS (ES256/RS256) or shared HS256 secret."""

    def __init__(self, settings: Settings) -> None:
        self.settings = settings
        self.jwks_url = (
            f"{settings.supabase_url.rstrip('/')}/auth/v1/.well-known/jwks.json"
            if settings.supabase_url.strip()
            else ""
        )

    def decode_token(self, token: str) -> Dict[str, Any]:
        """Decode and validate a Supabase JWT token."""
        try:
            header = jwt.get_unverified_header(token)
        except jwt.PyJWTError as exc:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Malformed authentication token.",
            ) from exc

        alg = header.get("alg", "")
        options = {"require": ["sub", "exp"]}

        try:
            if alg in ("ES256", "RS256"):
                if not self.jwks_url:
                    raise HTTPException(
                        status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                        detail="Supabase URL is not configured for JWKS verification.",
                    )
                jwk_client = _get_jwk_client(self.jwks_url)
                signing_key = jwk_client.get_signing_key_from_jwt(token)
                return jwt.decode(
                    token,
                    signing_key.key,
                    algorithms=[alg],
                    audience="authenticated",
                    options=options,
                )

            if alg == "HS256":
                secret = self.settings.supabase_jwt_secret.strip()
                if not secret:
                    raise HTTPException(
                        status_code=status.HTTP_401_UNAUTHORIZED,
                        detail="HS256 token received but SUPABASE_JWT_SECRET is not configured.",
                    )
                return jwt.decode(
                    token,
                    secret,
                    algorithms=["HS256"],
                    audience="authenticated",
                    options=options,
                )

            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail=f"Unsupported token signing algorithm: {alg}",
            )
        except HTTPException:
            raise
        except jwt.ExpiredSignatureError as exc:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Authentication token has expired.",
            ) from exc
        except jwt.InvalidTokenError as exc:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Invalid authentication token.",
            ) from exc
        except Exception as exc:
            logger.exception("Unexpected JWT verification failure")
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Could not verify authentication token.",
            ) from exc


def get_jwt_verifier(settings: Settings = Depends(get_settings)) -> SupabaseJWTVerifier:
    return SupabaseJWTVerifier(settings)


def get_admin_db(settings: Settings = Depends(get_settings)) -> SupabaseRestClient:
    return get_supabase_admin_client(settings)


async def get_current_user(
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(bearer_scheme),
    verifier: SupabaseJWTVerifier = Depends(get_jwt_verifier),
    db: SupabaseRestClient = Depends(get_admin_db),
) -> AuthenticatedUser:
    """Authenticate Bearer JWT and resolve the active profile from PostgreSQL."""
    if not credentials or credentials.scheme.lower() != "bearer":
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Missing Bearer authentication token.",
        )

    claims = verifier.decode_token(credentials.credentials)
    user_id = str(claims.get("sub", "")).strip()
    if not user_id:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Token subject is missing.",
        )

    use_cache = type(db) is SupabaseRestClient and db.base_url.startswith("http")
    now = time.monotonic()
    if use_cache:
        cached = _PROFILE_CACHE.get(user_id)
        if cached is not None:
            expires_at, auth_user = cached
            if now < expires_at:
                _PROFILE_CACHE.move_to_end(user_id)
                return auth_user
            _PROFILE_CACHE.pop(user_id, None)

    try:
        profile = await db.select_one(
            "profiles",
            columns="id,email,full_name,phone,role,organization_id,is_active",
            filters={"id": f"eq.{user_id}"},
        )
    except SupabaseClientError as exc:
        logger.error("Failed to fetch profile for %s: %s", user_id, exc)
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Unable to verify user profile.",
        ) from exc

    if not profile:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="User profile does not exist. Ensure database migrations are applied.",
        )

    if not profile.get("is_active", False):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="User account is deactivated.",
        )

    role = profile.get("role", "farmer")
    if role not in ("farmer", "warehouse_admin", "platform_admin"):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="User role is invalid.",
        )

    auth_user = AuthenticatedUser(
        id=profile["id"],
        email=profile.get("email", ""),
        full_name=profile.get("full_name", ""),
        phone=profile.get("phone"),
        role=role,
        organization_id=profile.get("organization_id"),
        is_active=bool(profile.get("is_active", False)),
    )
    if use_cache:
        if len(_PROFILE_CACHE) >= _PROFILE_CACHE_MAX:
            _PROFILE_CACHE.popitem(last=False)
        _PROFILE_CACHE[user_id] = (now + _PROFILE_CACHE_TTL_SEC, auth_user)
    return auth_user


def require_roles(*allowed_roles: UserRole) -> Callable[..., AuthenticatedUser]:
    """Dependency enforcing that the authenticated user holds one of allowed_roles."""
    allowed_set = set(allowed_roles)

    async def _role_guard(
        user: AuthenticatedUser = Depends(get_current_user),
    ) -> AuthenticatedUser:
        if user.role not in allowed_set:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"Role '{user.role}' is not authorized for this resource.",
            )
        return user

    return _role_guard


def get_capabilities_for_role(role: UserRole) -> List[str]:
    """Return UI/API capability identifiers for a role."""
    return list(ROLE_CAPABILITIES.get(role, []))
