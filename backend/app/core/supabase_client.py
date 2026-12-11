"""Lightweight, async-ready Supabase PostgREST client with persistent HTTP keep-alive pooling."""

import asyncio
from typing import Any, Dict, List, Optional
import httpx

from app.core.config import Settings, get_settings


class SupabaseClientError(Exception):
    """Raised when a Supabase REST operation fails."""

    def __init__(self, message: str, status_code: int = 500) -> None:
        super().__init__(message)
        self.status_code = status_code


# Per-event-loop shared AsyncClient pool to reuse TLS connections across requests
_LOOP_CLIENTS: Dict[int, httpx.AsyncClient] = {}


def _get_shared_http_client() -> httpx.AsyncClient:
    loop = asyncio.get_running_loop()
    loop_id = id(loop)
    client = _LOOP_CLIENTS.get(loop_id)
    if client is None or client.is_closed:
        client = httpx.AsyncClient(
            timeout=15.0,
            limits=httpx.Limits(max_keepalive_connections=20, max_connections=50),
        )
        _LOOP_CLIENTS[loop_id] = client
    return client


async def close_shared_http_clients() -> None:
    """Close any open pooled AsyncClient instances on server shutdown."""
    for client in list(_LOOP_CLIENTS.values()):
        if not client.is_closed:
            await client.aclose()
    _LOOP_CLIENTS.clear()


class SupabaseRestClient:
    """Thin wrapper over Supabase PostgREST using service-role credentials."""

    def __init__(self, supabase_url: str, service_role_key: str) -> None:
        self.base_url = supabase_url.rstrip("/")
        self.rest_url = f"{self.base_url}/rest/v1"
        self.service_role_key = service_role_key.strip()

    def _headers(self, prefer: Optional[str] = None) -> Dict[str, str]:
        if not self.base_url or not self.service_role_key:
            raise SupabaseClientError(
                "Supabase service credentials are not configured on the backend.",
                status_code=503,
            )

        headers: Dict[str, str] = {
            "apikey": self.service_role_key,
            "Content-Type": "application/json",
        }
        # Legacy JWT service_role keys require Authorization Bearer;
        # new sb_secret_... keys authenticate directly via the apikey header.
        if self.service_role_key.startswith("eyJ"):
            headers["Authorization"] = f"Bearer {self.service_role_key}"
        if prefer:
            headers["Prefer"] = prefer
        return headers

    async def select(
        self,
        table: str,
        *,
        columns: str = "*",
        filters: Optional[Dict[str, str]] = None,
        order: Optional[str] = None,
        limit: Optional[int] = None,
    ) -> List[Dict[str, Any]]:
        params: Dict[str, str] = {"select": columns}
        if filters:
            params.update(filters)
        if order:
            params["order"] = order
        if limit is not None:
            params["limit"] = str(limit)

        client = _get_shared_http_client()
        resp = await client.get(
            f"{self.rest_url}/{table}",
            headers=self._headers(),
            params=params,
        )
        if resp.status_code >= 400:
            raise SupabaseClientError(resp.text, status_code=resp.status_code)
        return resp.json()

    async def select_one(
        self,
        table: str,
        *,
        columns: str = "*",
        filters: Dict[str, str],
    ) -> Optional[Dict[str, Any]]:
        rows = await self.select(table, columns=columns, filters=filters, limit=1)
        return rows[0] if rows else None

    async def insert(
        self,
        table: str,
        payload: Dict[str, Any] | List[Dict[str, Any]],
    ) -> List[Dict[str, Any]]:
        client = _get_shared_http_client()
        resp = await client.post(
            f"{self.rest_url}/{table}",
            headers=self._headers(prefer="return=representation"),
            json=payload,
        )
        if resp.status_code >= 400:
            raise SupabaseClientError(resp.text, status_code=resp.status_code)
        return resp.json()

    async def update(
        self,
        table: str,
        *,
        filters: Dict[str, str],
        payload: Dict[str, Any],
    ) -> List[Dict[str, Any]]:
        client = _get_shared_http_client()
        resp = await client.patch(
            f"{self.rest_url}/{table}",
            headers=self._headers(prefer="return=representation"),
            params=filters,
            json=payload,
        )
        if resp.status_code >= 400:
            raise SupabaseClientError(resp.text, status_code=resp.status_code)
        return resp.json()

    async def delete(
        self,
        table: str,
        *,
        filters: Dict[str, str],
    ) -> List[Dict[str, Any]]:
        client = _get_shared_http_client()
        resp = await client.delete(
            f"{self.rest_url}/{table}",
            headers=self._headers(prefer="return=representation"),
            params=filters,
        )
        if resp.status_code >= 400:
            raise SupabaseClientError(resp.text, status_code=resp.status_code)
        return resp.json()


def get_supabase_admin_client(settings: Optional[Settings] = None) -> SupabaseRestClient:
    """Return a SupabaseRestClient bound to runtime settings."""
    cfg = settings or get_settings()
    return SupabaseRestClient(
        supabase_url=cfg.supabase_url,
        service_role_key=cfg.supabase_service_role_key,
    )
