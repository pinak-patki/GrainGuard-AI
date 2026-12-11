# GrainGuard AI — Smart Hermetic Grain Silo & Moisture Monitoring System

An intelligent grain storage monitoring, virtual sensor simulation, ML risk assessment, alerting, and decision-support platform built with **Next.js (TypeScript + Tailwind + Recharts)**, **Python FastAPI**, **Supabase (PostgreSQL + Auth + RLS)**, and **Scikit-learn**.

---

## Key Capabilities
- **Authentication & RBAC:** Supabase Auth (`ES256` JWKS + `HS256`), PostgreSQL Row Level Security across all 15 tables, and FastAPI role enforcement (`farmer`, `warehouse_admin`, `platform_admin`).
- **Storage & Grain Batch Management:** Hermetic/non-hermetic silos, warehouse bays, capacity checks, and crop-specific safe thresholds.
- **Virtual Sensor Simulator & Manual Entry:** 6 realistic time-dependent synthetic scenarios (`normal_storage`, `increasing_moisture`, `temperature_spike`, `fungal_risk`, `pest_activity`, `hermetic_seal_failure`), resource-safe tick caps, and strict `simulated` vs `manual` vs `iot` provenance tracking.
- **AI/ML Risk & Anomaly Engine:** Trained on public-domain USDA Agricultural Data Commons datasets (`28264451`, `31048804`) + Figshare (`30265084`) with strict group/temporal/spatial holdout splits, combined with configurable grain thresholds and `IsolationForest` anomaly detection.
- **Alerts & Contextual Recommendations:** Deduplicated alert generation (`dedup_key`), lifecycle transitions (`unread` → `read` → `acknowledged` → `resolved`), and explainable inspection guidance.
- **Analytics, CSV/PDF Reports & AI Assistant:** Multi-filter historical charts, ReportLab PDF + CSV exports, and a server-side RBAC-grounded AI Assistant (Groq / Gemini / OpenAI).
- **Platform Admin Console (`/admin`):** User management, storage/simulator/alert oversight, validated ML model approval workflow, crop risk config versioning, dataset validation, and audit logs.

---

## Local Development

### 1. Database (Supabase)
Run the SQL migrations in [database/migrations/](database/README.md) in order (`001` → `005`) via **Supabase Dashboard → SQL Editor**.

### 2. Backend (`backend/`)
```powershell
cd backend
.\.venv\Scripts\uvicorn.exe app.main:app --reload --port 8000
```
- API Docs: `http://localhost:8000/docs`
- Tests: `.\.venv\Scripts\python.exe -m pytest -v`

### 3. Frontend (`frontend/`)
```powershell
cd frontend
npm run dev
```
- App: `http://localhost:3000`
- Component Tests: `npm test`
- Typecheck & Build: `npm run typecheck` and `npm run build`
