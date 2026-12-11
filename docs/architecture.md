# GrainGuard AI — Architecture Overview

## Layered Design
1. **Frontend (`frontend/src/`)** — Next.js App Router + TypeScript + Tailwind CSS + Recharts. Holds only public Supabase keys (`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`) and passes user JWTs via `Authorization: Bearer <token>`.
2. **Backend API (`backend/app/`)** — FastAPI + Pydantic v2. Verifies Supabase ES256 JWKS tokens, enforces role & unit/organization ownership, runs manual validation, simulator sessions, ML inference, deduplicated alerts, recommendations, ReportLab PDF/CSV exports, and server-side LLM calls.
3. **Database (`database/migrations/`)** — 15 normalized PostgreSQL tables in Supabase with Row Level Security (`002_rls_policies.sql`) and explicit role grants (`004_role_grants.sql`).
4. **Virtual Simulator (`backend/app/simulator/`)** — Isolated synthetic environmental physics (`engine.py`, `manager.py`), completely decoupled from ML inference (`backend/app/ml/inference.py`).
5. **AI/ML Training (`backend/ml_training/`)** — Offline leakage-free training & evaluation pipeline producing `.joblib` artifacts and `model_evaluation_report.json` under `backend/app/ml/artifacts/`.
