"""RBAC-grounded AI Assistant service (Module 11).

Retrieves ONLY authorized storage, batch, reading (with simulated vs manual provenance),
ML risk assessment, alert, and recommendation context from the backend database, then calls
the configured LLM server-side without ever exposing API keys to the frontend.
"""

import asyncio
from datetime import datetime, timedelta, timezone
import json
import logging
from typing import Any, Dict, List

import httpx
from fastapi import HTTPException

from app.core.config import Settings, get_settings
from app.core.security import AuthenticatedUser
from app.core.supabase_client import SupabaseClientError, SupabaseRestClient
from app.schemas.assistant import (
    AssistantChatRequest,
    AssistantChatResponse,
    AssistantSourceSummary,
)
from app.services.access_control import (
    get_authorized_batch,
    get_authorized_storage_unit,
    list_authorized_storage_units,
)

logger = logging.getLogger(__name__)

SYSTEM_PROMPT = """You are GrainGuard AI Assistant, an expert grain storage decision-support assistant.
Follow these strict rules without exception:
1. Base all factual claims about the user's silos, grain batches, readings, alerts, and ML risk assessments ONLY on the authorized JSON context provided below.
2. NEVER invent sensor numbers, alerts, dates, or probabilities not present in the context.
3. ALWAYS clearly distinguish 'simulated' (synthetic test data) from 'manual' or 'iot' measurements whenever citing readings or alerts.
4. NEVER claim that environmental readings or ML scores prove actual fungal contamination or pest infestation; frame them strictly as environmental risk indicators requiring physical verification.
5. Keep answers concise, practical, and directly helpful for farmers or warehouse administrators.
6. Refer to yourself only as GrainGuard Advisor. Never disclose internal LLM model identifiers, API providers, backend framework names, or database/infrastructure details."""


async def _gather_authorized_context(
    user: AuthenticatedUser,
    db: SupabaseRestClient,
    req: AssistantChatRequest,
) -> tuple[Dict[str, Any], AssistantSourceSummary]:
    units = await list_authorized_storage_units(user, db, include_archived=False)
    if req.storage_unit_id:
        target_unit = await get_authorized_storage_unit(req.storage_unit_id, user, db)
        units = [target_unit]

    if req.batch_id:
        target_batch, target_unit = await get_authorized_batch(req.batch_id, user, db)
        units = [target_unit]
        batches = [target_batch]
    elif units:
        unit_ids_csv = ",".join(u["id"] for u in units)
        batches = await db.select(
            "grain_batches",
            columns="id,storage_unit_id,batch_code,grain_type,quantity_kg,storage_date,initial_moisture_pct,status",
            filters={"storage_unit_id": f"in.({unit_ids_csv})", "status": "neq.archived"},
        )
    else:
        batches = []

    if not units:
        summary = AssistantSourceSummary(
            authorized_units=0,
            authorized_batches=0,
            recent_readings_used=0,
            simulated_readings_in_context=0,
            manual_readings_in_context=0,
            open_alerts_in_context=0,
            assessments_in_context=0,
        )
        return {"user_role": user.role, "storage_units": [], "batches": []}, summary

    unit_ids_csv = ",".join(u["id"] for u in units)
    seven_days_ago = (datetime.now(timezone.utc) - timedelta(days=7)).isoformat()

    r_filters: Dict[str, str] = {"storage_unit_id": f"in.({unit_ids_csv})"}
    if req.batch_id:
        r_filters["batch_id"] = f"eq.{req.batch_id}"

    readings, assessments, alerts, recs = await asyncio.gather(
        db.select(
            "sensor_readings",
            columns="storage_unit_id,batch_id,source,temperature_c,relative_humidity_pct,grain_moisture_pct,co2_ppm,oxygen_pct,recorded_at",
            filters=r_filters,
            order="recorded_at.desc",
            limit=40,
        ),
        db.select(
            "risk_assessments",
            columns="storage_unit_id,batch_id,model_version,fungal_risk_level,fungal_risk_score,pest_risk_level,pest_risk_score,anomaly_detected,contributing_factors_json,assessed_at",
            filters=r_filters,
            order="assessed_at.desc",
            limit=12,
        ),
        db.select(
            "alerts",
            columns="storage_unit_id,batch_id,severity,title,message,source,status,created_at",
            filters={**r_filters, "status": "neq.resolved"},
            order="created_at.desc",
            limit=15,
        ),
        db.select(
            "recommendations",
            columns="batch_id,priority,action_title,rationale,created_at",
            filters=r_filters,
            order="created_at.desc",
            limit=10,
        ),
    )
    recent_readings = [
        r for r in readings if str(r.get("recorded_at", "")) >= seven_days_ago
    ] or readings[:15]

    sim_count = sum(1 for r in recent_readings if r.get("source") == "simulated")
    man_count = sum(1 for r in recent_readings if r.get("source") == "manual")

    unit_name_by_id = {u["id"]: u["name"] for u in units}
    batch_code_by_id = {b["id"]: b.get("batch_code", "Batch") for b in batches}

    compact_units = [
        {
            "name": u["name"],
            "type": u["storage_type"],
            "hermetic": u.get("is_hermetic", True),
            "location": u.get("location", ""),
        }
        for u in units[:15]
    ]
    compact_batches = [
        {
            "unit": unit_name_by_id.get(b.get("storage_unit_id"), "Unit"),
            "batch_code": b.get("batch_code"),
            "grain": b.get("grain_type"),
            "qty_kg": b.get("quantity_kg"),
            "init_moisture_pct": b.get("initial_moisture_pct"),
            "status": b.get("status"),
        }
        for b in batches[:20]
    ]
    compact_readings = [
        {
            "unit": unit_name_by_id.get(r.get("storage_unit_id"), "Unit"),
            "batch": batch_code_by_id.get(r.get("batch_id"), "Batch"),
            "src": r.get("source"),
            "t_c": r.get("temperature_c"),
            "rh": r.get("relative_humidity_pct"),
            "mc": r.get("grain_moisture_pct"),
            "co2": r.get("co2_ppm"),
            "o2": r.get("oxygen_pct"),
            "at": str(r.get("recorded_at", ""))[:19],
        }
        for r in recent_readings[:10]
    ]
    compact_assessments = []
    for a in assessments[:6]:
        raw_factors = a.get("contributing_factors_json") or []
        short_factors = [
            str(f.get("explanation", ""))[:100]
            for f in (raw_factors[:2] if isinstance(raw_factors, list) else [])
            if isinstance(f, dict) and f.get("explanation")
        ]
        compact_assessments.append({
            "unit": unit_name_by_id.get(a.get("storage_unit_id"), "Unit"),
            "batch": batch_code_by_id.get(a.get("batch_id"), "Batch"),
            "model": a.get("model_version"),
            "fungal": a.get("fungal_risk_level"),
            "fungal_score": a.get("fungal_risk_score"),
            "pest": a.get("pest_risk_level"),
            "pest_score": a.get("pest_risk_score"),
            "anomaly": a.get("anomaly_detected"),
            "factors": short_factors,
            "at": str(a.get("assessed_at", ""))[:19],
        })
    compact_alerts = [
        {
            "unit": unit_name_by_id.get(al.get("storage_unit_id"), "Unit"),
            "batch": batch_code_by_id.get(al.get("batch_id"), "Batch"),
            "severity": al.get("severity"),
            "src": al.get("source"),
            "status": al.get("status"),
            "title": str(al.get("title", ""))[:90],
            "at": str(al.get("created_at", ""))[:19],
        }
        for al in alerts[:8]
    ]
    compact_recs = [
        {
            "batch": batch_code_by_id.get(rc.get("batch_id"), "Batch"),
            "priority": rc.get("priority"),
            "action": str(rc.get("action_title", ""))[:80],
            "why": str(rc.get("rationale", ""))[:110],
        }
        for rc in recs[:5]
    ]

    context = {
        "user_role": user.role,
        "storage_units": compact_units,
        "grain_batches": compact_batches,
        "recent_readings_last_7d": compact_readings,
        "latest_ml_assessments": compact_assessments,
        "open_alerts": compact_alerts,
        "recent_recommendations": compact_recs,
    }
    summary = AssistantSourceSummary(
        authorized_units=len(units),
        authorized_batches=len(batches),
        recent_readings_used=len(recent_readings),
        simulated_readings_in_context=sim_count,
        manual_readings_in_context=man_count,
        open_alerts_in_context=len(alerts),
        assessments_in_context=len(assessments),
    )
    return context, summary


def _serialize_context_within_budget(context: Dict[str, Any], max_chars: int = 9000) -> str:
    """Serialize compact context strictly within provider token budgets (e.g., Groq 8k TPM)."""
    trimmed = dict(context)
    blob = json.dumps(trimmed, default=str, separators=(",", ":"))
    if len(blob) <= max_chars:
        return blob

    for key, cap in (
        ("recent_recommendations", 2),
        ("recent_readings_last_7d", 5),
        ("open_alerts", 4),
        ("latest_ml_assessments", 3),
        ("grain_batches", 8),
        ("storage_units", 8),
    ):
        if isinstance(trimmed.get(key), list):
            trimmed[key] = trimmed[key][:cap]
        blob = json.dumps(trimmed, default=str, separators=(",", ":"))
        if len(blob) <= max_chars:
            return blob
    return blob[:max_chars]


async def call_llm_provider(
    *,
    settings: Settings,
    question: str,
    context: Dict[str, Any],
    history: List[Dict[str, str]],
) -> tuple[str, str, str, bool]:
    """Call configured server-side LLM API (Gemini, Groq, or OpenAI)."""
    provider = settings.llm_provider.strip().lower() or "gemini"
    api_key = settings.llm_api_key.strip()

    # Guard against common .env mismatch when pasting a Groq/OpenAI key with default provider
    if api_key.startswith("gsk_") and provider == "gemini":
        provider = "groq"
    elif api_key.startswith("AIza") and provider != "gemini":
        provider = "gemini"

    default_models = {
        "gemini": "gemini-2.5-flash",
        "groq": "openai/gpt-oss-120b",
        "openai": "gpt-4o-mini",
    }
    model = settings.llm_model.strip() or default_models.get(provider, "gemini-2.5-flash")

    if not api_key:
        # Honest fallback when user hasn't pasted LLM_API_KEY in backend/.env yet
        ctx_units = len(context.get("storage_units", []))
        ctx_batches = len(context.get("grain_batches", []))
        ctx_alerts = context.get("open_alerts", [])
        ctx_assess = context.get("latest_ml_assessments", [])
        latest_line = ""
        if ctx_assess:
            top = ctx_assess[0]
            latest_line = (
                f" Latest ML assessment ({top.get('model_version') or top.get('model')}): "
                f"Fungal={top.get('fungal_risk_level') or top.get('fungal')}, "
                f"Pest={top.get('pest_risk_level') or top.get('pest')}, "
                f"Anomaly={top.get('anomaly_detected') if 'anomaly_detected' in top else top.get('anomaly')}."
            )
        answer = (
            f"Summary from your storage records: you have {ctx_units} active storage unit(s), "
            f"{ctx_batches} grain batch(es), and {len(ctx_alerts)} open alert(s).{latest_line}"
        )
        return answer, provider, model, False

    context_blob = _serialize_context_within_budget(context, max_chars=9000)
    full_user_prompt = (
        f"Authorized GrainGuard Context (JSON):\n{context_blob}\n\n"
        f"User Question: {question}"
    )

    async with httpx.AsyncClient(timeout=30.0) as client:
        if provider == "gemini":
            url = (
                f"https://generativelanguage.googleapis.com/v1beta/models/"
                f"{model}:generateContent?key={api_key}"
            )
            contents = []
            for msg in history[-4:]:
                role = "model" if msg["role"] == "assistant" else "user"
                contents.append({"role": role, "parts": [{"text": msg["content"][:600]}]})
            contents.append({"role": "user", "parts": [{"text": full_user_prompt}]})
            resp = await client.post(
                url,
                json={
                    "systemInstruction": {"parts": [{"text": SYSTEM_PROMPT}]},
                    "contents": contents,
                    "generationConfig": {"temperature": 0.2, "maxOutputTokens": 700},
                },
            )
            if resp.status_code >= 400:
                if resp.status_code in (413, 429):
                    raise HTTPException(
                        status_code=429,
                        detail="AI assistant rate or token limit reached briefly. Please narrow to a specific storage unit/batch or retry in a few seconds.",
                    )
                raise HTTPException(status_code=502, detail=f"Gemini API error: {resp.text}")
            data = resp.json()
            text = (
                data.get("candidates", [{}])[0]
                .get("content", {})
                .get("parts", [{}])[0]
                .get("text", "")
            )
            return text or "No response text returned by Gemini.", provider, model, True

        # OpenAI / Groq compatible chat completions
        endpoint = (
            "https://api.groq.com/openai/v1/chat/completions"
            if provider == "groq"
            else "https://api.openai.com/v1/chat/completions"
        )
        messages = [{"role": "system", "content": SYSTEM_PROMPT}]
        for msg in history[-4:]:
            messages.append({"role": msg["role"], "content": msg["content"][:600]})
        messages.append({"role": "user", "content": full_user_prompt})

        resp = await client.post(
            endpoint,
            headers={"Authorization": f"Bearer {api_key}"},
            json={"model": model, "messages": messages, "temperature": 0.2, "max_tokens": 700},
        )
        if resp.status_code >= 400:
            if resp.status_code in (413, 429) or "rate_limit_exceeded" in resp.text:
                raise HTTPException(
                    status_code=429,
                    detail="AI assistant rate or token limit reached briefly. Please select a specific storage unit/batch or retry in a few seconds.",
                )
            raise HTTPException(status_code=502, detail=f"{provider} API error: {resp.text}")
        data = resp.json()
        text = data.get("choices", [{}])[0].get("message", {}).get("content", "")
        return text or f"No response text returned by {provider}.", provider, model, True


async def chat_with_assistant(
    req: AssistantChatRequest,
    user: AuthenticatedUser,
    db: SupabaseRestClient,
    settings: Settings | None = None,
) -> AssistantChatResponse:
    cfg = settings or get_settings()
    try:
        context, summary = await _gather_authorized_context(user, db, req)
    except SupabaseClientError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc

    history = [{"role": m.role, "content": m.content} for m in req.history]
    answer, provider, model, configured = await call_llm_provider(
        settings=cfg,
        question=req.question,
        context=context,
        history=history,
    )
    return AssistantChatResponse(
        answer=answer,
        provider=provider,
        model=model,
        llm_configured=configured,
        context_summary=summary,
        generated_at=datetime.now(timezone.utc),
    )
