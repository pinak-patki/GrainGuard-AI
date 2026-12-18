"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { AlertCircle, RefreshCw, ShieldAlert, ShieldCheck } from "lucide-react";
import { Card } from "@/components/ui/Card";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { AdminOverviewSection } from "@/components/admin/AdminOverviewSection";
import { AdminOrganizationsSection } from "@/components/admin/AdminOrganizationsSection";
import { AdminStorageOversightSection } from "@/components/admin/AdminStorageOversightSection";
import {
  AdminAlertsSection,
  AdminAuditLogsSection,
  AdminDatasetsSection,
  AdminModelsSection,
  AdminRiskConfigSection,
} from "@/components/admin/AdminGovernanceSections";
import {
  fetchAdminAlerts,
  fetchAdminAuditLogs,
  fetchAdminDatasets,
  fetchAdminModels,
  fetchAdminOrganizations,
  fetchAdminOverview,
  fetchAdminRiskConfigs,
  fetchAdminSimulator,
  fetchAdminStorage,
  fetchAdminUsers,
  readCachedQuery,
  stopAdminSimSession,
  toggleAdminSimConfig,
  updateAdminUser,
} from "@/lib/api-client";
import { invalidateQueryCache } from "@/lib/data-cache";
import { useAuthProfile } from "@/lib/use-auth-profile";
import { useWorkspaceLoading } from "@/lib/workspace-loading-context";

type AdminTab =
  | "overview"
  | "organizations"
  | "users"
  | "storage"
  | "simulator"
  | "alerts"
  | "models"
  | "datasets"
  | "risk"
  | "audit";

const TABS: { key: AdminTab; label: string }[] = [
  { key: "overview", label: "Overview" },
  { key: "organizations", label: "Organizations" },
  { key: "users", label: "Users" },
  { key: "storage", label: "Storage Oversight" },
  { key: "simulator", label: "Simulator Management" },
  { key: "alerts", label: "Alerts" },
  { key: "models", label: "ML Models" },
  { key: "datasets", label: "Datasets" },
  { key: "risk", label: "Risk Configuration" },
  { key: "audit", label: "Audit Logs" },
];

export default function AdminPage() {
  const { profile, accessToken, loading: authLoading } = useAuthProfile();
  const [tab, setTab] = useState<AdminTab>("overview");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const cachedOverview = accessToken
    ? readCachedQuery<Record<string, unknown>>("/api/v1/admin/overview", accessToken)
    : null;
  const [overview, setOverview] = useState<Record<string, unknown> | null>(cachedOverview);
  const [organizations, setOrganizations] = useState<Record<string, unknown>[]>([]);
  const [users, setUsers] = useState<Record<string, unknown>[]>([]);
  const [userSearch, setUserSearch] = useState("");
  const [userRoleFilter, setUserRoleFilter] = useState("");
  const [userStatusFilter, setUserStatusFilter] = useState("");
  const [userOrgFilter, setUserOrgFilter] = useState("");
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

  const [pendingConfirm, setPendingConfirm] = useState<{
    title: string;
    description: string;
    confirmLabel: string;
    danger?: boolean;
    onConfirm: () => Promise<void>;
  } | null>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);

  useWorkspaceLoading(loading || authLoading);

  const loadTabData = useCallback(async () => {
    if (!accessToken || profile?.role !== "platform_admin") return;
    setLoading(true);
    setError(null);
    try {
      if (tab === "overview") {
        setOverview(await fetchAdminOverview(accessToken));
      } else if (tab === "organizations") {
        setOrganizations(await fetchAdminOrganizations(accessToken));
      } else if (tab === "users") {
        const [userList, orgList] = await Promise.all([
          fetchAdminUsers(accessToken, {
            search: userSearch.trim() || undefined,
            role: userRoleFilter || undefined,
            isActive:
              userStatusFilter === "active"
                ? true
                : userStatusFilter === "inactive"
                  ? false
                  : undefined,
            organizationId: userOrgFilter || undefined,
          }),
          organizations.length === 0 ? fetchAdminOrganizations(accessToken) : Promise.resolve(null),
        ]);
        setUsers(userList);
        if (orgList) setOrganizations(orgList);
      } else if (tab === "storage") {
        const [unitList, orgList] = await Promise.all([
          fetchAdminStorage(accessToken, { limit: 25, offset: 0 }),
          organizations.length === 0 ? fetchAdminOrganizations(accessToken) : Promise.resolve(null),
        ]);
        setStorage(unitList);
        if (orgList) setOrganizations(orgList);
      } else if (tab === "simulator") {
        setSimData(await fetchAdminSimulator(accessToken));
      } else if (tab === "alerts") {
        const [alertList, orgList] = await Promise.all([
          fetchAdminAlerts(accessToken, { limit: 25, offset: 0 }),
          organizations.length === 0 ? fetchAdminOrganizations(accessToken) : Promise.resolve(null),
        ]);
        setAlerts(alertList);
        if (orgList) setOrganizations(orgList);
      } else if (tab === "models") {
        setModels(await fetchAdminModels(accessToken));
      } else if (tab === "datasets") {
        setDatasets(await fetchAdminDatasets(accessToken));
      } else if (tab === "risk") {
        setRiskConfigs(await fetchAdminRiskConfigs(accessToken));
      } else if (tab === "audit") {
        const [logList, userList] = await Promise.all([
          fetchAdminAuditLogs(accessToken, { limit: 30, offset: 0 }),
          users.length === 0 ? fetchAdminUsers(accessToken) : Promise.resolve(null),
        ]);
        setAuditLogs(logList);
        if (userList) setUsers(userList);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load admin data.");
    } finally {
      setLoading(false);
    }
  }, [
    accessToken,
    organizations.length,
    profile?.role,
    tab,
    userOrgFilter,
    userRoleFilter,
    userSearch,
    userStatusFilter,
    users.length,
  ]);

  useEffect(() => {
    if (!authLoading && profile?.role === "platform_admin") {
      void loadTabData();
    }
  }, [authLoading, profile?.role, loadTabData]);

  const executeConfirmedAction = async () => {
    if (!pendingConfirm) return;
    setConfirmBusy(true);
    setError(null);
    setNotice(null);
    try {
      await pendingConfirm.onConfirm();
      setPendingConfirm(null);
      await loadTabData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Administrative action failed.");
      setPendingConfirm(null);
    } finally {
      setConfirmBusy(false);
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
                This console is restricted to <strong>Platform Administrators</strong>. Your current
                role is{" "}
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
                  Organization oversight, RBAC governance, ML model approval, risk configs & audit logs
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                invalidateQueryCache("/api/v1/admin/");
                void loadTabData();
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#e2e6df] bg-white px-3 py-2 text-xs font-medium hover:bg-[#e9f5ee]"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
              Refresh
            </button>
          </div>

          <div
            className="flex gap-1.5 overflow-x-auto border-b border-[#dfe4dc] pb-3 sm:flex-wrap sm:overflow-visible"
            role="tablist"
          >
            {TABS.map((t) => (
              <button
                key={t.key}
                type="button"
                role="tab"
                aria-selected={tab === t.key}
                onClick={() => {
                  setError(null);
                  setNotice(null);
                  setTab(t.key);
                }}
                className={`min-h-[36px] shrink-0 whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                  tab === t.key
                    ? "bg-[#143326] text-white"
                    : "bg-white text-[#56615b] hover:bg-[#e7f3ec] hover:text-[#143326]"
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          {error && (
            <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-3.5 text-xs text-red-800">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <p>{error}</p>
            </div>
          )}
          {notice && (
            <div className="rounded-xl border border-[#b7e4c7] bg-[#e9f5ee] p-3.5 text-xs text-[#1b4332]">
              {notice}
            </div>
          )}

          {tab === "overview" && overview && <AdminOverviewSection overview={overview} />}

          {tab === "organizations" && accessToken && (
            <AdminOrganizationsSection
              accessToken={accessToken}
              organizations={organizations}
              onReload={loadTabData}
              onError={setError}
              onNotice={setNotice}
            />
          )}

          {tab === "users" && accessToken && (
            <div className="space-y-4">
              <Card title="Filter Registered Accounts">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  <div>
                    <label htmlFor="admin-user-search" className="block text-xs font-medium text-[#5b6660]">
                      Search Email / Name
                    </label>
                    <input
                      id="admin-user-search"
                      name="admin-user-search"
                      type="text"
                      value={userSearch}
                      onChange={(e) => setUserSearch(e.target.value)}
                      placeholder="Search email or name..."
                      className="mt-1 w-full rounded-lg border border-[#e2e6df] bg-[#f7f8f5] px-3 py-2 text-xs"
                    />
                  </div>
                  <div>
                    <label htmlFor="admin-user-role" className="block text-xs font-medium text-[#5b6660]">
                      Role
                    </label>
                    <select
                      id="admin-user-role"
                      name="admin-user-role"
                      value={userRoleFilter}
                      onChange={(e) => setUserRoleFilter(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-[#e2e6df] bg-[#f7f8f5] px-2.5 py-2 text-xs"
                    >
                      <option value="">All roles</option>
                      <option value="farmer">farmer</option>
                      <option value="warehouse_admin">warehouse_admin</option>
                      <option value="platform_admin">platform_admin</option>
                    </select>
                  </div>
                  <div>
                    <label htmlFor="admin-user-status" className="block text-xs font-medium text-[#5b6660]">
                      Status
                    </label>
                    <select
                      id="admin-user-status"
                      name="admin-user-status"
                      value={userStatusFilter}
                      onChange={(e) => setUserStatusFilter(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-[#e2e6df] bg-[#f7f8f5] px-2.5 py-2 text-xs"
                    >
                      <option value="">All statuses</option>
                      <option value="active">Active</option>
                      <option value="inactive">Deactivated</option>
                    </select>
                  </div>
                  <div>
                    <label htmlFor="admin-user-org" className="block text-xs font-medium text-[#5b6660]">
                      Organization
                    </label>
                    <select
                      id="admin-user-org"
                      name="admin-user-org"
                      value={userOrgFilter}
                      onChange={(e) => setUserOrgFilter(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-[#e2e6df] bg-[#f7f8f5] px-2.5 py-2 text-xs"
                    >
                      <option value="">All organizations</option>
                      {organizations.map((org) => (
                        <option key={String(org.id)} value={String(org.id)}>
                          {String(org.name)}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </Card>

              <Card title="Registered Accounts" subtitle={`${users.length} account(s)`}>
                <div className="space-y-3 md:hidden">
                  {users.map((u) => {
                    const uid = String(u.id);
                    const active = Boolean(u.is_active);
                    const email = String(u.email);
                    const currentRole = String(u.role);
                    return (
                      <div
                        key={uid}
                        className="rounded-xl border border-[#dfe4dc] bg-[#f6f7f3] p-3.5 text-xs space-y-2.5"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="truncate font-semibold text-[#151f1a]">
                              {String(u.full_name || "—")}
                            </p>
                            <p className="truncate text-[11px] text-[#56615b]">{email}</p>
                          </div>
                          <StatusBadge
                            label={active ? "active" : "deactivated"}
                            tone={active ? "healthy" : "critical"}
                          />
                        </div>
                        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                          <select
                            aria-label={`Assign organization mobile for ${email}`}
                            value={String(u.organization_id || "")}
                            onChange={(e) => {
                              const nextOrgId = e.target.value;
                              setPendingConfirm({
                                title: "Reassign User Organization",
                                description: `Assign ${email} to ${
                                  nextOrgId
                                    ? organizations.find((o) => String(o.id) === nextOrgId)?.name || nextOrgId
                                    : "no organization"
                                }?`,
                                confirmLabel: "Update Organization",
                                onConfirm: async () => {
                                  await updateAdminUser(accessToken, uid, {
                                    organization_id: nextOrgId || "",
                                  });
                                  setNotice(`Updated organization for ${email} and logged to audit_logs.`);
                                },
                              });
                            }}
                            className="min-h-[38px] rounded-lg border border-[#dfe4dc] bg-white px-2.5 py-1.5 text-xs"
                          >
                            <option value="">Independent</option>
                            {organizations.map((org) => (
                              <option key={String(org.id)} value={String(org.id)}>
                                {String(org.name)}
                              </option>
                            ))}
                          </select>
                          <select
                            aria-label={`Role mobile for ${email}`}
                            value={currentRole}
                            onChange={(e) => {
                              const nextRole = e.target.value;
                              setPendingConfirm({
                                title: "Confirm Role Change",
                                description: `Change role of ${email} from '${currentRole}' to '${nextRole}'? This action is recorded in audit logs.`,
                                confirmLabel: "Update Role",
                                danger: nextRole === "platform_admin",
                                onConfirm: async () => {
                                  await updateAdminUser(accessToken, uid, { role: nextRole });
                                  setNotice(`Updated ${email} role to ${nextRole} and logged.`);
                                },
                              });
                            }}
                            className="min-h-[38px] rounded-lg border border-[#dfe4dc] bg-white px-2.5 py-1.5 text-xs"
                          >
                            <option value="farmer">farmer</option>
                            <option value="warehouse_admin">warehouse_admin</option>
                            <option value="platform_admin">platform_admin</option>
                          </select>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            setPendingConfirm({
                              title: active ? "Deactivate User Account" : "Activate User Account",
                              description: `${active ? "Deactivate" : "Reactivate"} account for ${email}?`,
                              confirmLabel: active ? "Deactivate" : "Activate",
                              danger: active,
                              onConfirm: async () => {
                                await updateAdminUser(accessToken, uid, { is_active: !active });
                                setNotice(`User ${email} ${active ? "deactivated" : "activated"} and audited.`);
                              },
                            })
                          }
                          className="min-h-[38px] w-full rounded-lg border border-[#dfe4dc] bg-white px-3 py-1.5 font-medium hover:bg-[#e7f3ec]"
                        >
                          {active ? "Deactivate Account" : "Activate Account"}
                        </button>
                      </div>
                    );
                  })}
                </div>
                <div className="hidden overflow-x-auto md:block">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-[#e2e6df] text-[#5b6660]">
                        <th className="py-2 pr-3">Name</th>
                        <th className="py-2 pr-3">Email</th>
                        <th className="py-2 pr-3">Organization</th>
                        <th className="py-2 pr-3">Role</th>
                        <th className="py-2 pr-3">Status</th>
                        <th className="py-2">Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      {users.map((u) => {
                        const uid = String(u.id);
                        const active = Boolean(u.is_active);
                        const email = String(u.email);
                        const currentRole = String(u.role);
                        return (
                          <tr key={uid} className="border-b border-[#e2e6df]/60">
                            <td className="py-2.5 pr-3 font-medium">{String(u.full_name || "—")}</td>
                            <td className="py-2.5 pr-3">{email}</td>
                            <td className="py-2.5 pr-3">
                              <select
                                aria-label={`Assign organization for ${email}`}
                                value={String(u.organization_id || "")}
                                onChange={(e) => {
                                  const nextOrgId = e.target.value;
                                  setPendingConfirm({
                                    title: "Reassign User Organization",
                                    description: `Assign ${email} to ${
                                      nextOrgId
                                        ? organizations.find((o) => String(o.id) === nextOrgId)?.name || nextOrgId
                                        : "no organization"
                                    }?`,
                                    confirmLabel: "Update Organization",
                                    onConfirm: async () => {
                                      await updateAdminUser(accessToken, uid, {
                                        organization_id: nextOrgId || "",
                                      });
                                      setNotice(`Updated organization for ${email} and logged to audit_logs.`);
                                    },
                                  });
                                }}
                                className="rounded border border-[#e2e6df] bg-[#f7f8f5] px-2 py-1 text-xs"
                              >
                                <option value="">Independent</option>
                                {organizations.map((org) => (
                                  <option key={String(org.id)} value={String(org.id)}>
                                    {String(org.name)}
                                  </option>
                                ))}
                              </select>
                            </td>
                            <td className="py-2.5 pr-3">
                              <select
                                aria-label={`Role for ${email}`}
                                value={currentRole}
                                onChange={(e) => {
                                  const nextRole = e.target.value;
                                  setPendingConfirm({
                                    title: "Confirm Role Change",
                                    description: `Change role of ${email} from '${currentRole}' to '${nextRole}'? This action is recorded in audit logs.`,
                                    confirmLabel: "Update Role",
                                    danger: nextRole === "platform_admin",
                                    onConfirm: async () => {
                                      await updateAdminUser(accessToken, uid, { role: nextRole });
                                      setNotice(`Updated ${email} role to ${nextRole} and logged.`);
                                    },
                                  });
                                }}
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
                                  setPendingConfirm({
                                    title: active ? "Deactivate User Account" : "Activate User Account",
                                    description: `${
                                      active ? "Deactivate" : "Reactivate"
                                    } account for ${email}?`,
                                    confirmLabel: active ? "Deactivate" : "Activate",
                                    danger: active,
                                    onConfirm: async () => {
                                      await updateAdminUser(accessToken, uid, { is_active: !active });
                                      setNotice(
                                        `User ${email} ${active ? "deactivated" : "activated"} and audited.`
                                      );
                                    },
                                  })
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
            </div>
          )}

          {tab === "storage" && accessToken && (
            <AdminStorageOversightSection
              accessToken={accessToken}
              initialStorage={storage}
              organizations={organizations}
              onError={setError}
            />
          )}

          {tab === "simulator" && simData && accessToken && (
            <div className="space-y-6">
              <Card title="Approved Simulator Scenarios" subtitle="Configure platform-wide scenario availability (audit-logged)">
                <div className="space-y-2 text-xs">
                  {simData.configs.map((c) => {
                    const enabled = Boolean(c.is_enabled);
                    return (
                      <div
                        key={String(c.id)}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#e2e6df] bg-[#f7f8f5] p-3"
                      >
                        <div>
                          <p className="font-semibold text-[#143326]">{String(c.display_name)}</p>
                          <p className="text-[#5b6660]">{String(c.description)}</p>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            setPendingConfirm({
                              title: enabled ? "Disable Simulator Scenario" : "Enable Simulator Scenario",
                              description: `${
                                enabled ? "Disable" : "Enable"
                              } scenario '${String(c.display_name)}' across the platform?`,
                              confirmLabel: enabled ? "Disable" : "Enable",
                              danger: enabled,
                              onConfirm: async () => {
                                await toggleAdminSimConfig(accessToken, String(c.id), {
                                  is_enabled: !enabled,
                                });
                                setNotice(`Scenario '${String(c.display_name)}' updated and logged.`);
                              },
                            })
                          }
                          className="rounded border border-[#e2e6df] bg-white px-3 py-1.5 font-medium hover:bg-[#e9f5ee]"
                        >
                          {enabled ? "Enabled (Click to Disable)" : "Disabled (Click to Enable)"}
                        </button>
                      </div>
                    );
                  })}
                </div>
              </Card>

              <Card title="Simulation Sessions" subtitle="Monitor active and recent virtual simulation runs">
                <div className="space-y-2 text-xs">
                  {simData.sessions.length === 0 ? (
                    <p className="text-[#5b6660]">No simulation sessions recorded.</p>
                  ) : (
                    simData.sessions.map((s) => (
                      <div
                        key={String(s.id)}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#e2e6df] p-3"
                      >
                        <span>
                          <strong>{String(s.scenario_key)}</strong> — {String(s.tick_count)} ticks (
                          {String(s.status)})
                        </span>
                        {s.status === "running" && (
                          <button
                            type="button"
                            onClick={() =>
                              setPendingConfirm({
                                title: "Force-Stop Simulation Session",
                                description: `Stop running '${String(
                                  s.scenario_key
                                )}' session (${String(s.id).slice(0, 8)})?`,
                                confirmLabel: "Force Stop",
                                danger: true,
                                onConfirm: async () => {
                                  await stopAdminSimSession(accessToken, String(s.id));
                                  setNotice("Simulation session force-stopped and audited.");
                                },
                              })
                            }
                            className="rounded border border-red-200 bg-red-50 px-2.5 py-1 font-semibold text-red-700 hover:bg-red-100"
                          >
                            Force Stop
                          </button>
                        )}
                      </div>
                    ))
                  )}
                </div>
              </Card>
            </div>
          )}

          {tab === "alerts" && accessToken && (
            <AdminAlertsSection
              accessToken={accessToken}
              initialAlerts={alerts}
              organizations={organizations}
              onError={setError}
            />
          )}

          {tab === "models" && accessToken && (
            <AdminModelsSection
              accessToken={accessToken}
              models={models}
              onReload={loadTabData}
              onError={setError}
              onNotice={setNotice}
            />
          )}

          {tab === "datasets" && accessToken && (
            <AdminDatasetsSection
              accessToken={accessToken}
              datasets={datasets}
              onReload={loadTabData}
              onError={setError}
              onNotice={setNotice}
            />
          )}

          {tab === "risk" && accessToken && (
            <AdminRiskConfigSection
              accessToken={accessToken}
              riskConfigs={riskConfigs}
              onReload={loadTabData}
              onError={setError}
              onNotice={setNotice}
            />
          )}

          {tab === "audit" && accessToken && (
            <AdminAuditLogsSection
              accessToken={accessToken}
              initialLogs={auditLogs}
              users={users}
              onError={setError}
            />
          )}

          <ConfirmDialog
            open={Boolean(pendingConfirm)}
            title={pendingConfirm?.title || ""}
            description={pendingConfirm?.description || ""}
            confirmLabel={pendingConfirm?.confirmLabel || "Confirm"}
            tone={pendingConfirm?.danger ? "danger" : "primary"}
            busy={confirmBusy}
            onCancel={() => setPendingConfirm(null)}
            onConfirm={() => void executeConfirmedAction()}
          />
        </>
      )}
    </div>
  );
}
