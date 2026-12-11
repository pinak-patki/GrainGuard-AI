"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { AlertCircle, RefreshCw, ShieldAlert, ShieldCheck } from "lucide-react";
import { Card } from "@/components/ui/Card";
import { StatusBadge } from "@/components/ui/StatusBadge";
import {
  adminModelAction,
  fetchAdminAlerts,
  fetchAdminAuditLogs,
  fetchAdminDatasets,
  fetchAdminModels,
  fetchAdminOverview,
  fetchAdminRiskConfigs,
  fetchAdminSimulator,
  fetchAdminStorage,
  fetchAdminUsers,
  readCachedQuery,
  stopAdminSimSession,
  toggleAdminSimConfig,
  updateAdminRiskConfig,
  updateAdminUser,
  validateAdminDataset,
} from "@/lib/api-client";
import { useAuthProfile } from "@/lib/use-auth-profile";
import { useWorkspaceLoading } from "@/lib/workspace-loading-context";

type AdminTab =
  | "overview"
  | "users"
  | "storage"
  | "simulator"
  | "alerts"
  | "models"
  | "risk"
  | "datasets"
  | "audit";

const TABS: { key: AdminTab; label: string }[] = [
  { key: "overview", label: "Overview" },
  { key: "users", label: "Users" },
  { key: "storage", label: "Storage" },
  { key: "simulator", label: "Simulator" },
  { key: "alerts", label: "Alerts" },
  { key: "models", label: "ML Models" },
  { key: "risk", label: "Risk Configs" },
  { key: "datasets", label: "Datasets" },
  { key: "audit", label: "Audit Logs" },
];

export default function AdminPage() {
  const { profile, accessToken, loading: authLoading } = useAuthProfile();
  const [tab, setTab] = useState<AdminTab>("overview");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const cachedOverview = accessToken
    ? readCachedQuery<Record<string, number | string>>("/api/v1/admin/overview", accessToken)
    : null;
  const [overview, setOverview] = useState<Record<string, number | string> | null>(cachedOverview);
  const [users, setUsers] = useState<Record<string, unknown>[]>([]);
  const [userSearch, setUserSearch] = useState("");
  const [storage, setStorage] = useState<Record<string, unknown>[]>([]);
  const [simData, setSimData] = useState<{
    configs: Record<string, unknown>[];
    sessions: Record<string, unknown>[];
  } | null>(null);
  const [alerts, setAlerts] = useState<Record<string, unknown>[]>([]);
  const [models, setModels] = useState<Record<string, unknown>[]>([]);
  const [riskConfigs, setRiskConfigs] = useState<Record<string, unknown>[]>([]);
  const [datasets, setDatasets] = useState<Record<string, unknown>[]>([]);
  const [auditLogs, setAuditLogs] = useState<Record<string, unknown>[]>([]);

  useWorkspaceLoading(loading || authLoading);

  const loadTabData = useCallback(async () => {
    if (!accessToken || profile?.role !== "platform_admin") return;
    setLoading(true);
    setError(null);
    try {
      if (tab === "overview") setOverview(await fetchAdminOverview(accessToken));
      else if (tab === "users") setUsers(await fetchAdminUsers(accessToken, userSearch));
      else if (tab === "storage") setStorage(await fetchAdminStorage(accessToken));
      else if (tab === "simulator") setSimData(await fetchAdminSimulator(accessToken));
      else if (tab === "alerts") setAlerts(await fetchAdminAlerts(accessToken));
      else if (tab === "models") setModels(await fetchAdminModels(accessToken));
      else if (tab === "risk") setRiskConfigs(await fetchAdminRiskConfigs(accessToken));
      else if (tab === "datasets") setDatasets(await fetchAdminDatasets(accessToken));
      else if (tab === "audit") setAuditLogs(await fetchAdminAuditLogs(accessToken));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load admin data.");
    } finally {
      setLoading(false);
    }
  }, [accessToken, profile?.role, tab, userSearch]);

  useEffect(() => {
    if (!authLoading && profile?.role === "platform_admin") {
      void loadTabData();
    }
  }, [authLoading, profile?.role, loadTabData]);

  const runAction = async (fn: () => Promise<unknown>, successMsg: string) => {
    setError(null);
    setNotice(null);
    try {
      await fn();
      setNotice(successMsg);
      await loadTabData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Action failed.");
    }
  };

  return (
      <div className="mx-auto max-w-6xl space-y-6">
        {authLoading ? (
          <Card title="Checking Platform Admin Authorization...">
            <p className="text-sm text-[#5b6660]">Verifying permissions...</p>
          </Card>
        ) : profile?.role !== "platform_admin" ? (
          <Card
            title="Access Restricted"
            action={<StatusBadge label="403 Forbidden" tone="critical" />}
          >
            <div className="flex items-start gap-3 text-sm text-[#5b6660]">
              <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-red-600" />
              <div className="space-y-3">
                <p>
                  This console is restricted to <strong>Platform Administrators</strong>. Your
                  current role is{" "}
                  <span className="font-mono font-semibold text-[#18221d]">
                    {profile?.role || "unauthorized"}
                  </span>
                  .
                </p>
                <Link
                  href="/dashboard"
                  className="inline-block rounded-lg bg-[#1b4332] px-4 py-2 text-xs font-semibold text-white"
                >
                  Return to Dashboard
                </Link>
              </div>
            </div>
          </Card>
        ) : (
          <>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <ShieldCheck className="h-6 w-6 text-[#143326]" />
                <div>
                  <h2 className="text-xl font-bold text-[#143326]">
                    Platform Administration Console
                  </h2>
                  <p className="text-xs text-[#5b6660]">
                    System oversight, user roles, ML model governance, risk configs & audit logs
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => void loadTabData()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#e2e6df] bg-white px-3 py-2 text-xs font-medium hover:bg-[#e9f5ee]"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
                Refresh
              </button>
            </div>

            <div className="flex flex-wrap gap-1.5 border-b border-[#e2e6df] pb-3">
              {TABS.map((t) => (
                <button
                  key={t.key}
                  type="button"
                  onClick={() => setTab(t.key)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                    tab === t.key
                      ? "bg-[#143326] text-white"
                      : "bg-white text-[#5b6660] hover:bg-[#e9f5ee] hover:text-[#143326]"
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            {error && (
              <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-3.5 text-xs text-red-800">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}
            {notice && (
              <div className="rounded-xl border border-[#b7e4c7] bg-[#e9f5ee] p-3 text-xs font-medium text-[#143326]">
                {notice}
              </div>
            )}

            {tab === "overview" && overview && (
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <Card title="Users (Active / Total)">
                  <p className="text-2xl font-bold text-[#143326]">
                    {overview.active_users} / {overview.total_users}
                  </p>
                  <p className="mt-1 text-xs text-[#5b6660]">
                    {overview.total_organizations} organization(s)
                  </p>
                </Card>
                <Card title="Storage & Batches">
                  <p className="text-2xl font-bold text-[#143326]">
                    {overview.total_storage_units} units
                  </p>
                  <p className="mt-1 text-xs text-[#5b6660]">
                    {overview.total_grain_batches} grain batches
                  </p>
                </Card>
                <Card title="System Alerts">
                  <p className="text-2xl font-bold text-orange-700">
                    {overview.unresolved_alerts} open
                  </p>
                  <p className="mt-1 text-xs text-[#5b6660]">
                    {overview.critical_unresolved_alerts} critical • {overview.total_alerts} total
                  </p>
                </Card>
                <Card title="Simulator & ML Health">
                  <p className="text-2xl font-bold text-[#2d6a4f]">
                    {overview.running_simulations} running
                  </p>
                  <p className="mt-1 text-xs text-[#5b6660]">
                    {overview.deployed_models_count} deployed models •{" "}
                    {overview.validated_datasets_count} validated datasets
                  </p>
                </Card>
              </div>
            )}

            {tab === "users" && (
              <Card
                title="User Management"
                action={
                  <input
                    type="text"
                    value={userSearch}
                    onChange={(e) => setUserSearch(e.target.value)}
                    placeholder="Search email or name..."
                    className="rounded-lg border border-[#e2e6df] bg-[#f7f8f5] px-3 py-1.5 text-xs"
                  />
                }
              >
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-[#e2e6df] text-[#5b6660]">
                        <th className="py-2 pr-3">Name</th>
                        <th className="py-2 pr-3">Email</th>
                        <th className="py-2 pr-3">Role</th>
                        <th className="py-2 pr-3">Status</th>
                        <th className="py-2">Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      {users.map((u) => {
                        const uid = String(u.id);
                        const active = Boolean(u.is_active);
                        return (
                          <tr key={uid} className="border-b border-[#e2e6df]/60">
                            <td className="py-2.5 pr-3 font-medium">{String(u.full_name || "—")}</td>
                            <td className="py-2.5 pr-3">{String(u.email)}</td>
                            <td className="py-2.5 pr-3">
                              <select
                                value={String(u.role)}
                                onChange={(e) =>
                                  void runAction(
                                    () => updateAdminUser(accessToken!, uid, { role: e.target.value }),
                                    "User role updated and logged."
                                  )
                                }
                                className="rounded border border-[#e2e6df] bg-[#f7f8f5] px-2 py-1 text-xs"
                              >
                                <option value="farmer">farmer</option>
                                <option value="warehouse_admin">warehouse_admin</option>
                                <option value="platform_admin">platform_admin</option>
                              </select>
                            </td>
                            <td className="py-2.5 pr-3">
                              <StatusBadge
                                label={active ? "active" : "deactivated"}
                                tone={active ? "healthy" : "critical"}
                              />
                            </td>
                            <td className="py-2.5">
                              <button
                                type="button"
                                onClick={() =>
                                  void runAction(
                                    () => updateAdminUser(accessToken!, uid, { is_active: !active }),
                                    `User ${active ? "deactivated" : "activated"}.`
                                  )
                                }
                                className="rounded border border-[#e2e6df] px-2.5 py-1 hover:bg-[#e9f5ee]"
                              >
                                {active ? "Deactivate" : "Activate"}
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </Card>
            )}

            {tab === "storage" && (
              <Card title="Platform Storage Oversight" subtitle={`${storage.length} unit(s)`}>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-[#e2e6df] text-[#5b6660]">
                        <th className="py-2 pr-3">Name</th>
                        <th className="py-2 pr-3">Type</th>
                        <th className="py-2 pr-3">Hermetic</th>
                        <th className="py-2 pr-3">Capacity</th>
                        <th className="py-2">Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {storage.map((s) => (
                        <tr key={String(s.id)} className="border-b border-[#e2e6df]/60">
                          <td className="py-2 pr-3 font-medium">{String(s.name)}</td>
                          <td className="py-2 pr-3">{String(s.storage_type)}</td>
                          <td className="py-2 pr-3">{s.is_hermetic ? "Yes" : "No"}</td>
                          <td className="py-2 pr-3">{String(s.capacity_kg)} kg</td>
                          <td className="py-2">{String(s.status)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </Card>
            )}

            {tab === "simulator" && simData && (
              <div className="space-y-6">
                <Card title="Approved Simulator Scenarios">
                  <div className="space-y-2 text-xs">
                    {simData.configs.map((c) => (
                      <div
                        key={String(c.id)}
                        className="flex items-center justify-between rounded-lg border border-[#e2e6df] bg-[#f7f8f5] p-3"
                      >
                        <div>
                          <p className="font-semibold">{String(c.display_name)}</p>
                          <p className="text-[#5b6660]">{String(c.description)}</p>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            void runAction(
                              () =>
                                toggleAdminSimConfig(accessToken!, String(c.id), {
                                  is_enabled: !c.is_enabled,
                                }),
                              "Scenario config updated."
                            )
                          }
                          className="rounded border border-[#e2e6df] bg-white px-3 py-1.5 font-medium"
                        >
                          {c.is_enabled ? "Enabled (Click to Disable)" : "Disabled (Enable)"}
                        </button>
                      </div>
                    ))}
                  </div>
                </Card>

                <Card title="Simulation Sessions">
                  <div className="space-y-2 text-xs">
                    {simData.sessions.map((s) => (
                      <div
                        key={String(s.id)}
                        className="flex items-center justify-between rounded-lg border border-[#e2e6df] p-3"
                      >
                        <span>
                          <strong>{String(s.scenario_key)}</strong> — {String(s.tick_count)} ticks ({String(s.status)})
                        </span>
                        {s.status === "running" && (
                          <button
                            type="button"
                            onClick={() =>
                              void runAction(
                                () => stopAdminSimSession(accessToken!, String(s.id)),
                                "Simulation force-stopped."
                              )
                            }
                            className="rounded border border-red-200 bg-red-50 px-2.5 py-1 text-red-700"
                          >
                            Force Stop
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                </Card>
              </div>
            )}

            {tab === "alerts" && (
              <Card title="System-Wide Alerts" subtitle={`${alerts.length} alert(s)`}>
                <div className="space-y-2 text-xs">
                  {alerts.map((a) => (
                    <div
                      key={String(a.id)}
                      className="flex items-center justify-between rounded-lg border border-[#e2e6df] bg-[#f7f8f5] p-3"
                    >
                      <div>
                        <p className="font-semibold">{String(a.title)}</p>
                        <p className="text-[#5b6660]">{String(a.message)}</p>
                      </div>
                      <StatusBadge
                        label={`${String(a.severity)} / ${String(a.status)}`}
                        tone={a.status === "resolved" ? "healthy" : "high"}
                      />
                    </div>
                  ))}
                </div>
              </Card>
            )}

            {tab === "models" && (
              <Card
                title="ML Model Registry & Validated Approval Workflow"
                subtitle="Only validated models linked to validated datasets and real evaluation metrics can be deployed"
              >
                {models.length === 0 ? (
                  <p className="text-sm text-[#5b6660]">
                    No rows in <code>model_registry</code> yet. Run{" "}
                    <code>database/migrations/005_seed_ml_registry.sql</code> in Supabase SQL Editor.
                  </p>
                ) : (
                  <div className="space-y-3 text-xs">
                    {models.map((m) => {
                      const mid = String(m.id);
                      const status = String(m.deployment_status);
                      return (
                        <div
                          key={mid}
                          className="rounded-xl border border-[#e2e6df] bg-[#f7f8f5] p-4"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div>
                              <p className="font-semibold text-[#143326]">
                                {String(m.model_name)} v{String(m.version)} ({String(m.algorithm)})
                              </p>
                              <p className="text-[#5b6660]">
                                Task: {String(m.task_type)} • Trained:{" "}
                                {m.trained_at ? new Date(String(m.trained_at)).toLocaleString() : "—"} •
                                Last Inference:{" "}
                                {m.last_inference_at
                                  ? new Date(String(m.last_inference_at)).toLocaleString()
                                  : "—"}
                              </p>
                            </div>
                            <div className="flex items-center gap-2">
                              <StatusBadge
                                label={status}
                                tone={status === "deployed" ? "healthy" : "moderate"}
                              />
                              {status === "candidate" && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    void runAction(
                                      () => adminModelAction(accessToken!, mid, "validate"),
                                      "Model validated."
                                    )
                                  }
                                  className="rounded border border-[#e2e6df] bg-white px-2.5 py-1"
                                >
                                  Validate
                                </button>
                              )}
                              {status === "validated" && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    void runAction(
                                      () => adminModelAction(accessToken!, mid, "approve-deploy"),
                                      "Model approved & deployed."
                                    )
                                  }
                                  className="rounded bg-[#1b4332] px-2.5 py-1 font-semibold text-white"
                                >
                                  Approve & Deploy
                                </button>
                              )}
                            </div>
                          </div>
                          <pre className="mt-2 overflow-x-auto rounded bg-white p-2 text-[11px]">
                            {JSON.stringify(m.metrics_json)}
                          </pre>
                        </div>
                      );
                    })}
                  </div>
                )}
              </Card>
            )}

            {tab === "risk" && (
              <Card
                title="Crop-Specific Risk Configurations"
                subtitle="Changes increment version and write to audit_logs"
              >
                <div className="space-y-3 text-xs">
                  {riskConfigs.map((rc) => {
                    const key = String(rc.setting_key);
                    const val = (rc.value_json || {}) as Record<string, unknown>;
                    return (
                      <div
                        key={key}
                        className="rounded-xl border border-[#e2e6df] bg-[#f7f8f5] p-4"
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-semibold text-[#143326]">
                            {key} (v{String(rc.version)})
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              const nextSafe = Number(val.safe_moisture_max_pct ?? 13.0);
                              const input = window.prompt(
                                `Set safe_moisture_max_pct for ${key}:`,
                                String(nextSafe)
                              );
                              if (input !== null && !Number.isNaN(Number(input))) {
                                void runAction(
                                  () =>
                                    updateAdminRiskConfig(accessToken!, key, {
                                      ...val,
                                      safe_moisture_max_pct: Number(input),
                                    }),
                                  `Updated ${key} threshold.`
                                );
                              }
                            }}
                            className="rounded border border-[#e2e6df] bg-white px-3 py-1 font-medium hover:bg-[#e9f5ee]"
                          >
                            Edit Safe Moisture Limit
                          </button>
                        </div>
                        <pre className="mt-2 overflow-x-auto rounded bg-white p-2 text-[11px]">
                          {JSON.stringify(val)}
                        </pre>
                      </div>
                    );
                  })}
                </div>
              </Card>
            )}

            {tab === "datasets" && (
              <Card title="Registered Training Datasets">
                {datasets.length === 0 ? (
                  <p className="text-sm text-[#5b6660]">
                    No datasets registered in DB yet. Run{" "}
                    <code>database/migrations/005_seed_ml_registry.sql</code> in Supabase SQL Editor.
                  </p>
                ) : (
                  <div className="space-y-3 text-xs">
                    {datasets.map((d) => {
                      const did = String(d.id);
                      const status = String(d.validation_status);
                      return (
                        <div
                          key={did}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#e2e6df] bg-[#f7f8f5] p-4"
                        >
                          <div>
                            <p className="font-semibold">
                              {String(d.name)} ({String(d.version)})
                            </p>
                            <p className="text-[#5b6660]">
                              {String(d.source_name)} • {String(d.record_count ?? "—")} rows
                            </p>
                          </div>
                          <div className="flex items-center gap-2">
                            <StatusBadge
                              label={status}
                              tone={status === "validated" ? "healthy" : "moderate"}
                            />
                            {status !== "validated" && (
                              <button
                                type="button"
                                onClick={() =>
                                  void runAction(
                                    () => validateAdminDataset(accessToken!, did, "validated"),
                                    "Dataset validated."
                                  )
                                }
                                className="rounded bg-[#1b4332] px-2.5 py-1 text-white"
                              >
                                Validate
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </Card>
            )}

            {tab === "audit" && (
              <Card title="Administrative Audit Logs">
                {auditLogs.length === 0 ? (
                  <p className="text-sm text-[#5b6660]">No audit log events recorded yet.</p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="border-b border-[#e2e6df] text-[#5b6660]">
                          <th className="py-2 pr-3">Timestamp</th>
                          <th className="py-2 pr-3">Action</th>
                          <th className="py-2 pr-3">Entity</th>
                          <th className="py-2">Details</th>
                        </tr>
                      </thead>
                      <tbody>
                        {auditLogs.map((l) => (
                          <tr key={String(l.id)} className="border-b border-[#e2e6df]/60">
                            <td className="py-2 pr-3 text-[#5b6660]">
                              {new Date(String(l.created_at)).toLocaleString()}
                            </td>
                            <td className="py-2 pr-3 font-semibold">{String(l.action)}</td>
                            <td className="py-2 pr-3">
                              {String(l.entity_type)} ({String(l.entity_id || "—").slice(0, 8)})
                            </td>
                            <td className="py-2 font-mono text-[11px]">
                              {JSON.stringify(l.details_json)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </Card>
            )}
          </>
        )}
      </div>
  );
}
