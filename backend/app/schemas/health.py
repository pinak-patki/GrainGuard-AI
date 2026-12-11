"""Pydantic schemas for health and service readiness endpoints."""

from datetime import datetime
from pydantic import BaseModel


class SupabaseStatusSchema(BaseModel):
    """Non-sensitive Supabase configuration flags."""

    url_configured: bool
    public_key_configured: bool
    service_role_configured: bool


class HealthResponseSchema(BaseModel):
    """Response payload for API health checks."""

    status: str
    service: str
    version: str
    environment: str
    timestamp_utc: datetime
    supabase: SupabaseStatusSchema
