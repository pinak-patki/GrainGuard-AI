"""Contextual Recommendation Engine (Module 10).

Generates actionable, explainable inspection and mitigation guidance based on
risk levels, sensor readings, grain type, storage type (hermetic vs non-hermetic),
and detected anomalies. Never presents guidance as a guaranteed treatment or
confirmed biological diagnosis.
"""

from typing import Any, Dict, List, Optional
from fastapi import HTTPException

from app.core.security import AuthenticatedUser
from app.core.supabase_client import SupabaseClientError, SupabaseRestClient
from app.schemas.alert import RecommendationResponse
from app.services.access_control import list_authorized_storage_units

RISK_RANK = {"Low": 1, "Moderate": 2, "High": 3, "Critical": 4}


def build_contextual_recommendations(
    *,
    reading: Dict[str, Any],
    assessment: Dict[str, Any],
    anomalies: List[Dict[str, Any]],
    batch: Dict[str, Any],
    unit: Dict[str, Any],
    primary_alert_id: Optional[str] = None,
) -> List[Dict[str, Any]]:
    """Build contextual recommendation records with explicit rationales."""
    grain = str(batch.get("grain_type", "grain")).lower()
    batch_code = batch.get("batch_code", "Batch")
    is_hermetic = bool(unit.get("is_hermetic", True))
    storage_type = unit.get("storage_type", "silo")

    moisture = float(reading["grain_moisture_pct"])
    rh = float(reading["relative_humidity_pct"])
    temp = float(reading["temperature_c"])
    co2 = float(reading["co2_ppm"])
    oxygen = float(reading["oxygen_pct"]) if reading.get("oxygen_pct") is not None else None

    fungal_level = assessment.get("fungal_risk_level", "Low")
    pest_level = assessment.get("pest_risk_level", "Low")
    anomaly_types = {a.get("anomaly_type") for a in anomalies}

    recs: List[Dict[str, Any]] = []

    # 1. Moisture verification & drying guidance
    if fungal_level in ("Moderate", "High", "Critical") or moisture >= 14.0 or "unexpected_moisture_increase" in anomaly_types:
        priority = fungal_level if fungal_level in ("High", "Critical") else "Moderate"
        recs.append({
            "priority": priority,
            "action_title": f"Verify {grain} moisture content with calibrated meter",
            "action_details": (
                f"Collect representative samples from upper and mid-grain layers of {batch_code} "
                "and verify moisture independently. If verified above safe storage limits, plan "
                "controlled drying before prolonged storage (guidance only, not a confirmed mold diagnosis)."
            ),
            "rationale": (
                f"Observed grain moisture ({moisture}%) and interstitial RH ({rh}%) elevate "
                f"fungal-growth suitability ({fungal_level}) for stored {grain}."
            ),
        })

    # 2. Hermetic vs Non-hermetic ventilation/sealing guidance
    if "hermetic_seal_oxygen_rebound" in anomaly_types or (
        is_hermetic and oxygen is not None and oxygen >= 18.5 and co2 < 1000.0 and fungal_level != "Low"
    ):
        recs.append({
            "priority": "High",
            "action_title": "Inspect hermetic gaskets, hatches, and liner integrity",
            "action_details": (
                f"Because {unit.get('name', 'this unit')} is configured as hermetic ({storage_type}), "
                "check valve seals, zip/clamp closures, and liner seams for air leaks before opening."
            ),
            "rationale": (
                f"Oxygen level ({oxygen}%) in a hermetic unit indicates potential seal loss or "
                "incomplete oxygen depletion."
            ),
        })
    elif not is_hermetic and (temp >= 28.0 or rh >= 70.0 or fungal_level in ("High", "Critical")):
        recs.append({
            "priority": "High" if fungal_level in ("High", "Critical") else "Moderate",
            "action_title": "Evaluate controlled aeration during cool, dry ambient hours",
            "action_details": (
                "Check outside ambient temperature and relative humidity; run aeration fans only "
                "when outside air equilibrium moisture is lower than current grain moisture."
            ),
            "rationale": (
                f"Non-hermetic {storage_type} shows {temp}°C and {rh}% RH; unconditioned warm/humid "
                "air could worsen moisture condensation if vented indiscriminately."
            ),
        })
    elif is_hermetic and (fungal_level in ("High", "Critical") or "sudden_temperature_change" in anomaly_types):
        recs.append({
            "priority": "High",
            "action_title": "Inspect storage exterior and thermal hotspots before unsealing",
            "action_details": (
                "Avoid breaking the hermetic seal unnecessarily unless physical probing or drying "
                "is required; check for roof/wall water ingress or external solar heating."
            ),
            "rationale": (
                f"Temperature ({temp}°C) or sudden thermal shift in a hermetic {storage_type} "
                "warrants non-destructive inspection first to preserve low-oxygen suppression."
            ),
        })

    # 3. Pest activity physical inspection guidance
    if pest_level in ("Moderate", "High", "Critical") or "unusual_co2_elevation" in anomaly_types:
        recs.append({
            "priority": pest_level if pest_level in ("High", "Critical") else "Moderate",
            "action_title": f"Physically inspect {batch_code} grain samples and traps for pest signs",
            "action_details": (
                "Sieve surface and probe grain samples, inspect pitfall/probe traps, and check "
                "for webbing, heat pockets, or damaged kernels. Environmental indicators do not "
                "confirm infestation on their own."
            ),
            "rationale": (
                f"CO2 ({co2} ppm) and temperature ({temp}°C) align with elevated metabolic or "
                f"pest thermal suitability ({pest_level})."
            ),
        })

    return [
        {
            "storage_unit_id": unit["id"],
            "batch_id": batch["id"],
            "assessment_id": assessment["id"],
            "alert_id": primary_alert_id,
            **rec,
        }
        for rec in recs
    ]


async def generate_recommendations_if_needed(
    *,
    reading: Dict[str, Any],
    assessment: Dict[str, Any],
    anomalies: List[Dict[str, Any]],
    created_alerts: List[Dict[str, Any]],
    batch: Dict[str, Any],
    unit: Dict[str, Any],
    db: SupabaseRestClient,
) -> List[Dict[str, Any]]:
    """Persist contextual recommendations when a new alert fires (avoids tick-spam)."""
    if not created_alerts:
        return []

    primary_alert_id = created_alerts[0].get("id")
    rows = build_contextual_recommendations(
        reading=reading,
        assessment=assessment,
        anomalies=anomalies,
        batch=batch,
        unit=unit,
        primary_alert_id=primary_alert_id,
    )
    if not rows:
        return []
    return await db.insert("recommendations", rows)


async def list_recommendations(
    user: AuthenticatedUser,
    db: SupabaseRestClient,
    *,
    storage_unit_id: Optional[str] = None,
    batch_id: Optional[str] = None,
    limit: int = 40,
) -> List[RecommendationResponse]:
    units = await list_authorized_storage_units(user, db)
    if not units:
        return []
    unit_map = {u["id"]: u for u in units}

    filters: Dict[str, str] = {}
    if storage_unit_id:
        if storage_unit_id not in unit_map:
            raise HTTPException(status_code=403, detail="Unauthorized storage unit.")
        filters["storage_unit_id"] = f"eq.{storage_unit_id}"
    else:
        filters["storage_unit_id"] = f"in.({','.join(unit_map.keys())})"

    if batch_id:
        filters["batch_id"] = f"eq.{batch_id}"

    try:
        rows = await db.select(
            "recommendations",
            columns="*",
            filters=filters,
            order="created_at.desc",
            limit=max(1, min(limit, 100)),
        )
        if not rows:
            return []
        batch_ids = ",".join({r["batch_id"] for r in rows})
        batches = await db.select(
            "grain_batches",
            columns="id,batch_code",
            filters={"id": f"in.({batch_ids})"},
        )
        batch_map = {b["id"]: b["batch_code"] for b in batches}
    except SupabaseClientError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc

    return [
        RecommendationResponse(
            **r,
            storage_unit_name=unit_map.get(r["storage_unit_id"], {}).get("name"),
            batch_code=batch_map.get(r["batch_id"]),
        )
        for r in rows
    ]
