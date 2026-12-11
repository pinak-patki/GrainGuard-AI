# GrainGuard AI — Database Schema & Migrations

## Execution Order (Supabase SQL Editor)
Run the migration files in strict numerical order inside **Supabase Dashboard → SQL Editor**:
1. `migrations/001_initial_schema.sql` — 15 normalized tables, constraints, indexes, and privilege protection triggers.
2. `migrations/002_rls_policies.sql` — Signup auto-profile trigger (`handle_new_user`), non-recursive `SECURITY DEFINER` helpers, and Row Level Security policies on all tables.
3. `migrations/003_seed_defaults.sql` — 6 simulator scenarios (`simulation_configs`) and default grain threshold settings (`system_settings`).
4. `migrations/004_role_grants.sql` — Explicit PostgreSQL role grants for `service_role` and `authenticated` (while revoking `anon` table access).

## Core Relationships
- `auth.users` 1:1 `profiles` (`role`: `farmer` | `warehouse_admin` | `platform_admin`)
- `organizations` 1:N `profiles` and 1:N `storage_units`
- `storage_units` 1:N `grain_batches`
- `grain_batches` 1:N `sensor_readings` (`source`: `simulated` | `manual` | `iot`)
- `simulation_configs` 1:N `simulation_sessions` 1:N `sensor_readings`
- `datasets` 1:N `model_registry`
- `sensor_readings` 1:N `risk_assessments` & `anomaly_records`
- `risk_assessments` / `anomaly_records` 1:N `alerts` & `recommendations`
- `profiles` 1:N `system_settings` (updated_by) & `audit_logs` (actor_id)
