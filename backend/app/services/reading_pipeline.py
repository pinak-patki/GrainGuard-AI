"""Post-ingestion pipeline for newly recorded sensor readings (ML + Alerts + Recommendations)."""

import logging
from typing import Any, Dict, Optional

from app.core.supabase_client import SupabaseRestClient
from app.services.alert_service import generate_alerts_for_assessment
from app.services.recommendation_service import generate_recommendations_if_needed
from app.services.risk_service import assess_reading_and_persist

logger = logging.getLogger(__name__)


async def process_new_reading(
    *,
    reading: Dict[str, Any],
    batch: Optional[Dict[str, Any]],
    unit: Optional[Dict[str, Any]],
    db: SupabaseRestClient,
) -> Optional[Dict[str, Any]]:
    """Run ML risk assessment, deduplicated alert creation, and recommendations."""
    try:
        if batch is None:
            batch = await db.select_one(
                "grain_batches",
                columns="*",
                filters={"id": f"eq.{reading['batch_id']}"},
            )
        if unit is None:
            unit = await db.select_one(
                "storage_units",
                columns="*",
                filters={"id": f"eq.{reading['storage_unit_id']}"},
            )
        if not batch or not unit:
            return None

        assessment = await assess_reading_and_persist(
            reading=reading,
            batch=batch,
            unit=unit,
            db=db,
        )
        anomalies = list(assessment.get("anomalies") or [])

        created_alerts = await generate_alerts_for_assessment(
            reading=reading,
            assessment=assessment,
            anomalies=anomalies,
            batch=batch,
            unit=unit,
            db=db,
        )
        recommendations = await generate_recommendations_if_needed(
            reading=reading,
            assessment=assessment,
            anomalies=anomalies,
            created_alerts=created_alerts,
            batch=batch,
            unit=unit,
            db=db,
        )

        assessment["created_alerts"] = created_alerts
        assessment["created_recommendations"] = recommendations
        return assessment
    except Exception:
        logger.exception("Post-ingestion pipeline failed for reading %s", reading.get("id"))
        return None
