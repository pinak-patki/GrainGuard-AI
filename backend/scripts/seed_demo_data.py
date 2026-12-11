"""Seed or remove reversible CEO-demo data for GrainGuard AI.

All created records belong to [DEMO]-prefixed storage units tagged with
notes='CEO_DEMO_SEED' and run through the real simulator + ML risk + alert
pipeline so Dashboard, Monitoring, Risk, Alerts, Analytics, and AI Assistant
display live model-driven outputs.

Usage:
  python scripts/seed_demo_data.py --email pinakpatki123@gmail.com
  python scripts/seed_demo_data.py --email pinakpatki123@gmail.com --cleanup
"""

from __future__ import annotations

import argparse
import asyncio
from datetime import datetime, timedelta, timezone
from pathlib import Path
import sys
from typing import Any, Dict, List

BACKEND_ROOT = Path(__file__).resolve().parents[1]
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

from app.core.supabase_client import close_shared_http_clients, get_supabase_admin_client
from app.services.reading_pipeline import process_new_reading
from app.simulator.engine import initial_simulator_state, step_simulator_state

DEMO_TAG = "CEO_DEMO_SEED"


async def _find_user(db: Any, email: str) -> Dict[str, Any]:
    user = await db.select_one(
        "profiles",
        columns="id,email,full_name,role,organization_id",
        filters={"email": f"eq.{email.strip().lower()}"},
    )
    if not user:
        raise RuntimeError(f"User profile not found for email: {email}")
    return user


async def cleanup_demo_data(db: Any, user_id: str) -> int:
    """Remove all demo storage units and dependent rows cleanly."""
    units = await db.select(
        "storage_units",
        columns="id,name,notes",
        filters={"owner_id": f"eq.{user_id}"},
    )
    demo_units = [
        u for u in units
        if u.get("notes") == DEMO_TAG or str(u.get("name", "")).startswith("[DEMO]")
    ]
    if not demo_units:
        return 0

    for unit in demo_units:
        uid = unit["id"]
        # Delete sensor_readings before storage_units so simulation_session_id
        # ON DELETE SET NULL cannot trip the simulated provenance CHECK constraint.
        await db.delete("alerts", filters={"storage_unit_id": f"eq.{uid}"})
        await db.delete("recommendations", filters={"storage_unit_id": f"eq.{uid}"})
        await db.delete("anomaly_records", filters={"storage_unit_id": f"eq.{uid}"})
        await db.delete("risk_assessments", filters={"storage_unit_id": f"eq.{uid}"})
        await db.delete("sensor_readings", filters={"storage_unit_id": f"eq.{uid}"})
        await db.delete("simulation_sessions", filters={"storage_unit_id": f"eq.{uid}"})
        await db.delete("grain_batches", filters={"storage_unit_id": f"eq.{uid}"})
        await db.delete("storage_units", filters={"id": f"eq.{uid}"})
    return len(demo_units)


async def seed_demo_data(email: str) -> None:
    db = get_supabase_admin_client()
    try:
        user = await _find_user(db, email)
        removed = await cleanup_demo_data(db, user["id"])
        if removed:
            print(f"Cleaned {removed} previous demo storage unit(s).")

        configs = await db.select("simulation_configs", columns="id,scenario_key")
        config_by_key = {c["scenario_key"]: c["id"] for c in configs}
        now = datetime.now(timezone.utc)

        scenarios_to_seed = [
            {
                "unit": {
                    "name": "[DEMO] Silo North A-1",
                    "code": "DEMO-A1",
                    "storage_type": "silo",
                    "is_hermetic": True,
                    "capacity_kg": 25000,
                    "location": "Karnal Storage Hub",
                    "status": "active",
                    "notes": DEMO_TAG,
                },
                "batch": {
                    "batch_code": "DEMO-WHT-01",
                    "grain_type": "wheat",
                    "variety": "HD-2967",
                    "quantity_kg": 14500,
                    "storage_date": (now - timedelta(days=18)).date().isoformat(),
                    "initial_moisture_pct": 12.1,
                    "status": "active",
                    "notes": "Demo healthy hermetic wheat baseline",
                },
                "scenario_key": "normal_storage",
                "ticks": 5,
                "manual_reading": {
                    "temperature_c": 22.8,
                    "relative_humidity_pct": 54.5,
                    "grain_moisture_pct": 12.1,
                    "co2_ppm": 640.0,
                    "oxygen_pct": 18.4,
                    "notes": "Demo routine manual probe check (healthy)",
                },
            },
            {
                "unit": {
                    "name": "[DEMO] Silo East B-2",
                    "code": "DEMO-B2",
                    "storage_type": "silo",
                    "is_hermetic": True,
                    "capacity_kg": 20000,
                    "location": "Ludhiana Depot",
                    "status": "active",
                    "notes": DEMO_TAG,
                },
                "batch": {
                    "batch_code": "DEMO-RCE-02",
                    "grain_type": "rice",
                    "variety": "Basmati 1121",
                    "quantity_kg": 11800,
                    "storage_date": (now - timedelta(days=32)).date().isoformat(),
                    "initial_moisture_pct": 13.9,
                    "status": "active",
                    "notes": "Demo rising humidity & fungal hotspot watch",
                },
                "scenario_key": "fungal_risk",
                "ticks": 6,
                "manual_reading": None,
            },
            {
                "unit": {
                    "name": "[DEMO] Warehouse Bay C-3",
                    "code": "DEMO-C3",
                    "storage_type": "warehouse_bay",
                    "is_hermetic": False,
                    "capacity_kg": 30000,
                    "location": "Indore Grain Cluster",
                    "status": "active",
                    "notes": DEMO_TAG,
                },
                "batch": {
                    "batch_code": "DEMO-MZE-03",
                    "grain_type": "maize",
                    "variety": "DHM-117",
                    "quantity_kg": 19200,
                    "storage_date": (now - timedelta(days=45)).date().isoformat(),
                    "initial_moisture_pct": 14.8,
                    "status": "active",
                    "notes": "Demo elevated temperature & pest watch",
                },
                "scenario_key": "pest_activity",
                "ticks": 6,
                "manual_reading": {
                    "temperature_c": 34.6,
                    "relative_humidity_pct": 75.8,
                    "grain_moisture_pct": 16.4,
                    "co2_ppm": 2480.0,
                    "oxygen_pct": 20.1,
                    "notes": "Demo manual inspection confirming hotspot in top layer",
                },
            },
        ]

        created_units: List[str] = []
        total_readings = 0
        total_alerts = 0

        for item in scenarios_to_seed:
            unit_payload = {
                **item["unit"],
                "owner_id": user["id"],
                "organization_id": user.get("organization_id"),
            }
            unit = (await db.insert("storage_units", unit_payload))[0]
            created_units.append(unit["name"])

            batch_payload = {
                **item["batch"],
                "storage_unit_id": unit["id"],
                "created_by": user["id"],
            }
            batch = (await db.insert("grain_batches", batch_payload))[0]

            skey = item["scenario_key"]
            cfg_id = config_by_key.get(skey)
            if not cfg_id:
                raise RuntimeError(f"Missing simulation_configs row for {skey}")

            state = initial_simulator_state(
                skey,
                is_hermetic=bool(unit["is_hermetic"]),
                initial_moisture_pct=batch.get("initial_moisture_pct"),
            )
            state["_max_ticks"] = 60
            state["_is_hermetic"] = bool(unit["is_hermetic"])

            session = (
                await db.insert(
                    "simulation_sessions",
                    {
                        "config_id": cfg_id,
                        "storage_unit_id": unit["id"],
                        "batch_id": batch["id"],
                        "started_by": user["id"],
                        "scenario_key": skey,
                        "interval_sec": 5,
                        "status": "stopped",
                        "tick_count": item["ticks"],
                        "state_json": state,
                        "started_at": (now - timedelta(hours=8)).isoformat(),
                        "stopped_at": (now - timedelta(hours=1)).isoformat(),
                    },
                )
            )[0]

            for tick in range(1, item["ticks"] + 1):
                env = step_simulator_state(
                    skey,
                    state,
                    tick_index=tick,
                    is_hermetic=bool(unit["is_hermetic"]),
                )
                state = {**env, "_max_ticks": 60, "_is_hermetic": bool(unit["is_hermetic"])}
                recorded_at = (now - timedelta(hours=max(1, 8 - tick))).isoformat()
                reading = (
                    await db.insert(
                        "sensor_readings",
                        {
                            "storage_unit_id": unit["id"],
                            "batch_id": batch["id"],
                            "source": "simulated",
                            "simulation_session_id": session["id"],
                            "submitted_by": user["id"],
                            "temperature_c": env["temperature_c"],
                            "relative_humidity_pct": env["relative_humidity_pct"],
                            "grain_moisture_pct": env["grain_moisture_pct"],
                            "co2_ppm": env["co2_ppm"],
                            "oxygen_pct": env.get("oxygen_pct"),
                            "recorded_at": recorded_at,
                            "metadata_json": {"scenario": skey, "tick": tick, "demo": True},
                        },
                    )
                )[0]
                total_readings += 1
                res = await process_new_reading(reading=reading, batch=batch, unit=unit, db=db)
                if res:
                    total_alerts += len(res.get("created_alerts") or [])

            await db.update(
                "simulation_sessions",
                filters={"id": f"eq.{session['id']}"},
                payload={"state_json": state, "last_tick_at": (now - timedelta(hours=1)).isoformat()},
            )

            manual = item["manual_reading"]
            if manual:
                m_reading = (
                    await db.insert(
                        "sensor_readings",
                        {
                            "storage_unit_id": unit["id"],
                            "batch_id": batch["id"],
                            "source": "manual",
                            "submitted_by": user["id"],
                            "temperature_c": manual["temperature_c"],
                            "relative_humidity_pct": manual["relative_humidity_pct"],
                            "grain_moisture_pct": manual["grain_moisture_pct"],
                            "co2_ppm": manual["co2_ppm"],
                            "oxygen_pct": manual.get("oxygen_pct"),
                            "recorded_at": (now - timedelta(minutes=25)).isoformat(),
                            "metadata_json": {"notes": manual["notes"], "demo": True},
                        },
                    )
                )[0]
                total_readings += 1
                res = await process_new_reading(reading=m_reading, batch=batch, unit=unit, db=db)
                if res:
                    total_alerts += len(res.get("created_alerts") or [])

        print(
            f"Seeded {len(created_units)} demo storage units ({', '.join(created_units)}), "
            f"{total_readings} readings scored via ML pipeline, {total_alerts} alert(s) created."
        )
    finally:
        await close_shared_http_clients()


async def main() -> None:
    parser = argparse.ArgumentParser(description="Seed or clean GrainGuard AI CEO demo data.")
    parser.add_argument("--email", required=True, help="Target user email for demo ownership.")
    parser.add_argument(
        "--cleanup",
        action="store_true",
        help="Remove all [DEMO] / CEO_DEMO_SEED data for the target user.",
    )
    args = parser.parse_args()

    if args.cleanup:
        db = get_supabase_admin_client()
        try:
            user = await _find_user(db, args.email)
            count = await cleanup_demo_data(db, user["id"])
            print(f"Removed {count} demo storage unit(s) and all linked demo records.")
        finally:
            await close_shared_http_clients()
    else:
        await seed_demo_data(args.email)


if __name__ == "__main__":
    asyncio.run(main())
