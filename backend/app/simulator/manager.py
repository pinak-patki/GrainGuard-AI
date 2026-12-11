"""Database-backed Virtual Sensor Simulator session manager."""

import asyncio
from datetime import datetime, timezone
import logging
from typing import Any, Dict, List, Optional

from fastapi import HTTPException, status

from app.core.config import get_settings
from app.core.security import AuthenticatedUser
from app.core.supabase_client import SupabaseClientError, SupabaseRestClient, get_supabase_admin_client
from app.schemas.simulator import (
    SimulationScenarioResponse,
    SimulationSessionResponse,
    SimulationStartRequest,
    SimulationStepResponse,
)
from app.services.access_control import (
    get_authorized_batch,
    list_authorized_storage_units,
)
from app.services.reading_pipeline import process_new_reading
from app.simulator import SCENARIO_SPECS
from app.simulator.engine import initial_simulator_state, step_simulator_state

logger = logging.getLogger(__name__)
MAX_CONCURRENT_SESSIONS_PER_USER = 2


def _to_session_response(row: Dict[str, Any]) -> SimulationSessionResponse:
    state = dict(row.get("state_json") or {})
    max_ticks = int(state.get("_max_ticks", 60))
    return SimulationSessionResponse(
        id=row["id"],
        config_id=row["config_id"],
        storage_unit_id=row["storage_unit_id"],
        batch_id=row["batch_id"],
        started_by=row["started_by"],
        scenario_key=row["scenario_key"],
        interval_sec=int(row["interval_sec"]),
        status=row["status"],
        tick_count=int(row.get("tick_count", 0)),
        max_ticks=max_ticks,
        state_json={k: v for k, v in state.items() if not k.startswith("_")},
        started_at=row["started_at"],
        last_tick_at=row.get("last_tick_at"),
        stopped_at=row.get("stopped_at"),
    )


class SimulatorManager:
    """Runs active DB-persisted simulation sessions with strict resource caps."""

    def __init__(self) -> None:
        self._task: Optional[asyncio.Task] = None
        self._stop_event = asyncio.Event()
        self._wake_event = asyncio.Event()
        self._active_hint = True

    def notify_session_started(self) -> None:
        """Wake the background poller immediately when a simulation starts."""
        self._active_hint = True
        self._wake_event.set()

    async def start_background_loop(self) -> None:
        settings = get_settings()
        if not settings.is_supabase_admin_configured:
            logger.info("Simulator background loop skipped (Supabase service key not configured).")
            return
        if self._task is None or self._task.done():
            self._stop_event.clear()
            self._task = asyncio.create_task(self._poll_loop(), name="grainguard-simulator-loop")
            logger.info("Simulator background loop started.")

    async def stop_background_loop(self) -> None:
        self._stop_event.set()
        self._wake_event.set()
        if self._task and not self._task.done():
            self._task.cancel()
            try:
                await self._task
            except asyncio.CancelledError:
                pass
        self._task = None

    async def _poll_loop(self) -> None:
        db = get_supabase_admin_client()
        while not self._stop_event.is_set():
            self._wake_event.clear()
            try:
                await self.process_due_sessions(db)
            except asyncio.CancelledError:
                break
            except Exception:
                logger.exception("Error during simulator background tick")
            timeout_sec = 2.0 if self._active_hint else 60.0
            stop_task = asyncio.create_task(self._stop_event.wait())
            wake_task = asyncio.create_task(self._wake_event.wait())
            try:
                await asyncio.wait(
                    {stop_task, wake_task},
                    timeout=timeout_sec,
                    return_when=asyncio.FIRST_COMPLETED,
                )
            finally:
                for t in (stop_task, wake_task):
                    if not t.done():
                        t.cancel()

    async def process_due_sessions(self, db: SupabaseRestClient) -> int:
        """Advance any running simulation sessions whose interval has elapsed."""
        running = await db.select(
            "simulation_sessions",
            columns="*",
            filters={"status": "eq.running"},
            limit=20,
        )
        self._active_hint = bool(running)
        now = datetime.now(timezone.utc)
        processed = 0
        for session in running:
            interval = max(3, int(session.get("interval_sec", 5)))
            last_tick_raw = session.get("last_tick_at") or session.get("started_at")
            if last_tick_raw:
                last_tick = datetime.fromisoformat(str(last_tick_raw).replace("Z", "+00:00"))
                if (now - last_tick).total_seconds() < interval:
                    continue
            await self.advance_session_tick(session, db)
            processed += 1
        return processed

    async def advance_session_tick(
        self, session: Dict[str, Any], db: SupabaseRestClient
    ) -> SimulationStepResponse:
        """Generate one synthetic reading for a session and persist state."""
        state = dict(session.get("state_json") or {})
        max_ticks = int(state.get("_max_ticks", 60))
        is_hermetic = bool(state.get("_is_hermetic", True))
        tick_count = int(session.get("tick_count", 0))

        if tick_count >= max_ticks:
            updated = await db.update(
                "simulation_sessions",
                filters={"id": f"eq.{session['id']}"},
                payload={
                    "status": "completed",
                    "stopped_at": datetime.now(timezone.utc).isoformat(),
                },
            )
            return SimulationStepResponse(
                session=_to_session_response(updated[0] if updated else session),
                reading={},
            )

        next_tick = tick_count + 1
        next_env = step_simulator_state(
            session["scenario_key"],
            state,
            tick_index=next_tick,
            is_hermetic=is_hermetic,
        )
        now_iso = datetime.now(timezone.utc).isoformat()

        reading_payload = {
            "storage_unit_id": session["storage_unit_id"],
            "batch_id": session["batch_id"],
            "source": "simulated",
            "simulation_session_id": session["id"],
            "submitted_by": session["started_by"],
            "device_id": None,
            "temperature_c": next_env["temperature_c"],
            "relative_humidity_pct": next_env["relative_humidity_pct"],
            "grain_moisture_pct": next_env["grain_moisture_pct"],
            "co2_ppm": next_env["co2_ppm"],
            "oxygen_pct": next_env["oxygen_pct"],
            "recorded_at": now_iso,
            "metadata_json": {
                "scenario_key": session["scenario_key"],
                "tick": next_tick,
                "synthetic": True,
            },
        }
        inserted_readings = await db.insert("sensor_readings", reading_payload)
        await process_new_reading(reading=inserted_readings[0], batch=None, unit=None, db=db)

        new_state = {**next_env, "_max_ticks": max_ticks, "_is_hermetic": is_hermetic}
        new_status = "completed" if next_tick >= max_ticks else session["status"]
        session_updates: Dict[str, Any] = {
            "tick_count": next_tick,
            "state_json": new_state,
            "last_tick_at": now_iso,
            "status": new_status,
        }
        if new_status == "completed":
            session_updates["stopped_at"] = now_iso

        updated_sessions = await db.update(
            "simulation_sessions",
            filters={"id": f"eq.{session['id']}"},
            payload=session_updates,
        )
        return SimulationStepResponse(
            session=_to_session_response(updated_sessions[0]),
            reading=inserted_readings[0],
        )


simulator_manager = SimulatorManager()


async def list_scenarios(db: SupabaseRestClient) -> List[SimulationScenarioResponse]:
    try:
        rows = await db.select("simulation_configs", columns="*", order="scenario_key.asc")
    except SupabaseClientError:
        rows = []

    if not rows:
        return [
            SimulationScenarioResponse(
                key=spec.key,  # type: ignore[arg-type]
                display_name=spec.display_name,
                description=spec.description,
                default_interval_sec=spec.default_interval_sec,
                is_enabled=True,
            )
            for spec in SCENARIO_SPECS.values()
        ]

    return [
        SimulationScenarioResponse(
            key=r["scenario_key"],
            display_name=r["display_name"],
            description=r["description"],
            default_interval_sec=int(r.get("default_interval_sec", 5)),
            is_enabled=bool(r.get("is_enabled", True)),
        )
        for r in rows
    ]


async def list_sessions(
    user: AuthenticatedUser, db: SupabaseRestClient
) -> List[SimulationSessionResponse]:
    units = await list_authorized_storage_units(user, db)
    if not units:
        return []
    unit_ids = ",".join(u["id"] for u in units)
    rows = await db.select(
        "simulation_sessions",
        columns="*",
        filters={"storage_unit_id": f"in.({unit_ids})"},
        order="started_at.desc",
        limit=25,
    )
    return [_to_session_response(r) for r in rows]


async def start_simulation(
    payload: SimulationStartRequest,
    user: AuthenticatedUser,
    db: SupabaseRestClient,
) -> SimulationStepResponse:
    batch, unit = await get_authorized_batch(payload.batch_id, user, db)
    if batch["storage_unit_id"] != payload.storage_unit_id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Grain batch does not belong to the selected storage unit.",
        )

    active_user_sessions = await db.select(
        "simulation_sessions",
        columns="id",
        filters={"started_by": f"eq.{user.id}", "status": "eq.running"},
    )
    if len(active_user_sessions) >= MAX_CONCURRENT_SESSIONS_PER_USER:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=(
                f"Maximum {MAX_CONCURRENT_SESSIONS_PER_USER} concurrent simulations allowed "
                "to conserve resources. Stop an active session first."
            ),
        )

    config = await db.select_one(
        "simulation_configs",
        columns="id,is_enabled",
        filters={"scenario_key": f"eq.{payload.scenario_key}"},
    )
    if not config:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Simulation scenario configuration not found in database.",
        )
    if not config.get("is_enabled", True):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="This simulation scenario is currently disabled by Platform Admin.",
        )

    is_hermetic = bool(unit.get("is_hermetic", True))
    init_state = initial_simulator_state(
        payload.scenario_key,
        is_hermetic=is_hermetic,
        initial_moisture_pct=batch.get("initial_moisture_pct"),
    )
    init_state["_max_ticks"] = payload.max_ticks
    init_state["_is_hermetic"] = is_hermetic

    session_row = {
        "config_id": config["id"],
        "storage_unit_id": payload.storage_unit_id,
        "batch_id": payload.batch_id,
        "started_by": user.id,
        "scenario_key": payload.scenario_key,
        "interval_sec": payload.interval_sec,
        "status": "running",
        "tick_count": 0,
        "state_json": init_state,
    }
    created = await db.insert("simulation_sessions", session_row)
    simulator_manager.notify_session_started()
    # Generate Tick 1 immediately so the UI shows instant feedback
    return await simulator_manager.advance_session_tick(created[0], db)


async def stop_simulation(
    session_id: str,
    user: AuthenticatedUser,
    db: SupabaseRestClient,
) -> SimulationSessionResponse:
    session = await db.select_one(
        "simulation_sessions",
        columns="*",
        filters={"id": f"eq.{session_id}"},
    )
    if not session:
        raise HTTPException(status_code=404, detail="Simulation session not found.")
    await get_authorized_batch(session["batch_id"], user, db)

    if session["status"] != "running":
        return _to_session_response(session)

    updated = await db.update(
        "simulation_sessions",
        filters={"id": f"eq.{session_id}"},
        payload={
            "status": "stopped",
            "stopped_at": datetime.now(timezone.utc).isoformat(),
        },
    )
    return _to_session_response(updated[0])


async def step_simulation_once(
    session_id: str,
    user: AuthenticatedUser,
    db: SupabaseRestClient,
) -> SimulationStepResponse:
    session = await db.select_one(
        "simulation_sessions",
        columns="*",
        filters={"id": f"eq.{session_id}"},
    )
    if not session:
        raise HTTPException(status_code=404, detail="Simulation session not found.")
    await get_authorized_batch(session["batch_id"], user, db)
    if session["status"] not in ("running", "paused"):
        raise HTTPException(
            status_code=400,
            detail=f"Cannot step a session with status '{session['status']}'.",
        )
    return await simulator_manager.advance_session_tick(session, db)
