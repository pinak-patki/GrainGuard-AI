"""Centralized audit log writer for administrative and governance actions."""

import logging
from typing import Any, Dict, Optional

from app.core.security import AuthenticatedUser
from app.core.supabase_client import SupabaseRestClient

logger = logging.getLogger(__name__)


async def record_audit_log(
    db: SupabaseRestClient,
    *,
    actor: AuthenticatedUser,
    action: str,
    entity_type: str,
    entity_id: Optional[str] = None,
    details: Optional[Dict[str, Any]] = None,
) -> None:
    """Persist an immutable audit log entry."""
    try:
        await db.insert(
            "audit_logs",
            {
                "actor_id": actor.id,
                "actor_role": actor.role,
                "action": action,
                "entity_type": entity_type,
                "entity_id": entity_id,
                "details_json": details or {},
            },
        )
    except Exception:
        logger.exception("Failed to write audit log: action=%s entity=%s", action, entity_type)
