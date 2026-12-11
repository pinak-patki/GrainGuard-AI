"""Extensible notification dispatcher (in-app active, email channel ready)."""

import logging
from typing import Any, Dict, Protocol

logger = logging.getLogger(__name__)


class NotificationChannel(Protocol):
    async def send(self, alert: Dict[str, Any]) -> None: ...


class InAppNotificationChannel:
    """In-app notifications are persisted directly in the alerts table."""

    async def send(self, alert: Dict[str, Any]) -> None:
        logger.info(
            "In-app alert queued: [%s] %s (source=%s, batch=%s)",
            alert.get("severity"),
            alert.get("title"),
            alert.get("source"),
            alert.get("batch_id"),
        )


class EmailNotificationChannelStub:
    """Placeholder email notification channel ready for SMTP/Resend/SES integration."""

    def __init__(self, enabled: bool = False) -> None:
        self.enabled = enabled

    async def send(self, alert: Dict[str, Any]) -> None:
        if not self.enabled:
            return
        logger.info("Email notification stub triggered for alert %s", alert.get("id"))


class NotificationDispatcher:
    def __init__(self) -> None:
        self.channels = [
            InAppNotificationChannel(),
            EmailNotificationChannelStub(enabled=False),
        ]

    async def dispatch(self, alert: Dict[str, Any]) -> None:
        for channel in self.channels:
            try:
                await channel.send(alert)
            except Exception:
                logger.exception("Notification channel failed for alert %s", alert.get("id"))


notification_dispatcher = NotificationDispatcher()
