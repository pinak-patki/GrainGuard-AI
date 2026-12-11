"""Supabase connectivity status and helper utilities."""

from dataclasses import dataclass

from app.core.config import Settings


@dataclass(frozen=True)
class DatabaseReadiness:
    """Non-sensitive readiness status for Supabase integration."""

    supabase_url_configured: bool
    supabase_public_key_configured: bool
    supabase_service_role_configured: bool


def get_database_readiness(settings: Settings) -> DatabaseReadiness:
    """Return boolean readiness flags without exposing any secret values."""
    return DatabaseReadiness(
        supabase_url_configured=bool(settings.supabase_url.strip()),
        supabase_public_key_configured=bool(settings.supabase_anon_key.strip()),
        supabase_service_role_configured=bool(settings.supabase_service_role_key.strip()),
    )
