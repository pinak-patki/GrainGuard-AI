"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  Bell,
  Building2,
  Loader2,
  Plus,
  RefreshCw,
  ShieldAlert,
  Users,
  Warehouse,
} from "lucide-react";
import { Card } from "@/components/ui/Card";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { StatusBadge } from "@/components/ui/StatusBadge";
import {
  createOrgMember,
  fetchAdminOrganizations,
  fetchAlerts,
  fetchOrgUsers,
  fetchStorageUnits,
  invalidateQueryCache,
  updateOrgMember,
} from "@/lib/api-client";
import { useAuthProfile } from "@/lib/use-auth-profile";
import { useWorkspaceLoading } from "@/lib/workspace-loading-context";
import type { AlertRecord, StorageUnit } from "@/types/domain";

export default function OrganizationManagementPage() {
  const { profile, accessToken, loading: authLoading } = useAuthProfile();
  const [organization, setOrganization] = useState<Record<string, unknown> | null>(null);
  const [availableOrgs, setAvailableOrgs] = useState<Record<string, unknown>[]>([]);
  const [selectedOrgId, setSelectedOrgId] = useState<string>("");
  const [members, setMembers] = useState<Record<string, unknown>[]>([]);
  const [units, setUnits] = useState<StorageUnit[]>([]);
  const [alerts, setAlerts] = useState<AlertRecord[]>([]);

  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");

  const [showAddForm, setShowAddForm] = useState(false);
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const [confirmTarget, setConfirmTarget] = useState<{
    id: string;
    name: string;
    nextActive: boolean;
  } | null>(null);

  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useWorkspaceLoading(loading || authLoading || submitting || busy);

  const isAllowed =
    profile?.role === "warehouse_admin" || profile?.role === "platform_admin";
  const isPlatformAdmin = profile?.role === "platform_admin";

  const loadOrganizationData = useCallback(async () => {
    if (!accessToken || !isAllowed) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      let targetOrgId = selectedOrgId || profile?.organization_id || "";

      if (isPlatformAdmin) {
        const orgList = await fetchAdminOrganizations(accessToken);
        setAvailableOrgs(orgList);
        if (!targetOrgId && orgList.length > 0) {
          targetOrgId = String(orgList[0].id);
          setSelectedOrgId(targetOrgId);
        }
        if (!targetOrgId) {
          setOrganization(null);
          setMembers([]);
          setUnits([]);
          setAlerts([]);
          return;
        }
      }

      const [orgRes, unitsRes, alertsRes] = await Promise.all([
        fetchOrgUsers(accessToken, {
          organizationId: isPlatformAdmin ? targetOrgId : undefined,
          search: search || undefined,
          role: roleFilter || undefined,
          isActive: statusFilter === "" ? undefined : statusFilter === "active",
        }),
        fetchStorageUnits(accessToken, false),
        fetchAlerts(accessToken),
      ]);
      setOrganization(orgRes.organization);
      setMembers(orgRes.users);
      setUnits(unitsRes.items);
      setAlerts(alertsRes.slice(0, 8));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load organization workspace.");
    } finally {
      setLoading(false);
    }
  }, [accessToken, isAllowed, isPlatformAdmin, profile?.organization_id, roleFilter, search, selectedOrgId, statusFilter]);

  useEffect(() => {
    if (!authLoading) {
      void loadOrganizationData();
    }
  }, [authLoading, loadOrganizationData]);

  const handleAddMember = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!accessToken) return;
    setSubmitting(true);
    setError(null);
    setNotice(null);
    try {
      await createOrgMember(accessToken, {
        full_name: fullName.trim(),
        email: email.trim(),
        password,
        organization_id: isPlatformAdmin && organization ? String(organization.id) : undefined,
      });
      setFullName("");
      setEmail("");
      setPassword("");
      setShowAddForm(false);
      setNotice("Organization member account created and linked cleanly.");
      await loadOrganizationData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create member.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleMemberStatus = async () => {
    if (!accessToken || !confirmTarget) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await updateOrgMember(accessToken, confirmTarget.id, {
        is_active: confirmTarget.nextActive,
      });
      setNotice(
        `Member ${confirmTarget.name} ${confirmTarget.nextActive ? "activated" : "deactivated"}.`
      );
      setConfirmTarget(null);
      await loadOrganizationData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update member status.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      {authLoading ? (
        <Card title="Checking Organization Access...">
          <p className="text-sm text-[#5b6660]">Verifying warehouse permissions...</p>
        </Card>
      ) : !isAllowed ? (
        <Card
          title="Organization Access Restricted"
          action={<StatusBadge label="403 Forbidden" tone="critical" />}
        >
          <div className="flex items-start gap-3 text-sm text-[#5b6660]">
            <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-red-600" />
            <div className="space-y-3">
              <p>
                Organization user management is restricted to{" "}
                <strong>Warehouse Administrators</strong> and{" "}
                <strong>Platform Administrators</strong>.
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
              <Building2 className="h-6 w-6 text-[#143326]" />
              <div>
                <h2 className="text-xl font-bold text-[#143326]">
                  {organization ? String(organization.name) : "Organization Management"}
                </h2>
                <p className="text-xs text-[#5b6660]">
                  {organization?.region ? `${String(organization.region)} • ` : ""}
                  Manage members, storage units, and alerts within your organization
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {isPlatformAdmin && availableOrgs.length > 0 && (
                <select
                  aria-label="Select organization to view"
                  value={selectedOrgId || (organization ? String(organization.id) : "")}
                  onChange={(e) => setSelectedOrgId(e.target.value)}
                  className="rounded-lg border border-[#e2e6df] bg-white px-3 py-2 text-xs font-medium text-[#143326]"
                >
                  {availableOrgs.map((o) => (
                    <option key={String(o.id)} value={String(o.id)}>
                      {String(o.name)}
                    </option>
                  ))}
                </select>
              )}
              <button
                type="button"
                disabled={isPlatformAdmin && !organization}
                onClick={() => setShowAddForm((prev) => !prev)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#1b4332] px-3 py-2 text-xs font-semibold text-white hover:bg-[#143326] disabled:opacity-50"
              >
                <Plus className="h-3.5 w-3.5" />
                {showAddForm ? "Close Form" : "Add Organization Member"}
              </button>
              <button
                type="button"
                onClick={() => {
                  invalidateQueryCache("/api/v1/org");
                  void loadOrganizationData();
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#e2e6df] bg-white px-3 py-2 text-xs font-medium hover:bg-[#e9f5ee]"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
                Refresh
              </button>
            </div>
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

          {isPlatformAdmin && !loading && !organization && !error && (
            <Card
              title="No Client Organizations Created Yet"
              subtitle="Platform Admins can inspect or manage members of any organization once at least one organization is registered."
            >
              <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-[#5b6660]">
                <p>
                  Create your first warehouse or cooperative organization inside the{" "}
                  <strong>Platform Admin → Organizations</strong> tab.
                </p>
                <Link
                  href="/admin"
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#1b4332] px-3 py-2 font-semibold text-white hover:bg-[#143326]"
                >
                  Open Platform Admin
                </Link>
              </div>
            </Card>
          )}

          <div className="grid gap-4 sm:grid-cols-3">
            <Card title="Organization Members" action={<Users className="h-4 w-4 text-[#2d6a4f]" />}>
              <p className="text-2xl font-bold text-[#143326]">{members.length}</p>
              <p className="mt-1 text-xs text-[#5b6660]">
                {members.filter((m) => Boolean(m.is_active)).length} active account(s)
              </p>
            </Card>
            <Card title="Org Storage Units" action={<Warehouse className="h-4 w-4 text-[#2d6a4f]" />}>
              <p className="text-2xl font-bold text-[#143326]">{units.length}</p>
              <p className="mt-1 text-xs text-[#5b6660]">Active silos, bays & bags</p>
            </Card>
            <Card title="Recent Org Alerts" action={<Bell className="h-4 w-4 text-orange-600" />}>
              <p className="text-2xl font-bold text-orange-700">
                {alerts.filter((a) => a.status !== "resolved").length}
              </p>
              <p className="mt-1 text-xs text-[#5b6660]">Open alerts in organization</p>
            </Card>
          </div>

          {showAddForm && (
            <Card
              title="Add Organization Farmer Account"
              subtitle="Creates a member login scoped strictly to your organization"
            >
              <form onSubmit={(e) => void handleAddMember(e)} className="grid gap-3 sm:grid-cols-3">
                <input
                  id="org-member-name"
                  name="full_name"
                  type="text"
                  required
                  minLength={2}
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Full name"
                  className="rounded-lg border border-[#e2e6df] bg-[#f7f8f5] px-3 py-2 text-xs"
                />
                <input
                  id="org-member-email"
                  name="email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="member@company.com"
                  className="rounded-lg border border-[#e2e6df] bg-[#f7f8f5] px-3 py-2 text-xs"
                />
                <input
                  id="org-member-password"
                  name="password"
                  type="password"
                  required
                  minLength={8}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Temporary password (min 8 chars)"
                  className="rounded-lg border border-[#e2e6df] bg-[#f7f8f5] px-3 py-2 text-xs"
                />
                <div className="sm:col-span-3 flex justify-end">
                  <button
                    type="submit"
                    disabled={submitting}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#1b4332] px-4 py-2 text-xs font-semibold text-white hover:bg-[#143326] disabled:opacity-50"
                  >
                    {submitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                    Create Organization Member
                  </button>
                </div>
              </form>
            </Card>
          )}

          <Card
            title="Organization Members"
            subtitle="Search, filter, and manage active status for members in your organization"
          >
            <div className="mb-4 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
              <input
                id="org-user-search"
                name="org_user_search"
                aria-label="Search organization members"
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search name or email..."
                className="min-h-[40px] rounded-lg border border-[#dfe4dc] bg-[#f6f7f3] px-3 py-2 text-xs"
              />
              <select
                id="org-role-filter"
                name="org_role_filter"
                aria-label="Filter by role"
                value={roleFilter}
                onChange={(e) => setRoleFilter(e.target.value)}
                className="min-h-[40px] rounded-lg border border-[#dfe4dc] bg-[#f6f7f3] px-3 py-2 text-xs"
              >
                <option value="">All Roles</option>
                <option value="farmer">Farmer / Owner</option>
                <option value="warehouse_admin">Warehouse Admin</option>
              </select>
              <select
                id="org-status-filter"
                name="org_status_filter"
                aria-label="Filter by account status"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="min-h-[40px] rounded-lg border border-[#dfe4dc] bg-[#f6f7f3] px-3 py-2 text-xs"
              >
                <option value="">All Statuses</option>
                <option value="active">Active</option>
                <option value="inactive">Deactivated</option>
              </select>
            </div>

            {members.length === 0 ? (
              <p className="text-sm text-[#56615b]">No organization members match current filters.</p>
            ) : (
              <>
                <div className="space-y-3 md:hidden">
                  {members.map((m) => {
                    const uid = String(m.id);
                    const isActive = Boolean(m.is_active);
                    const isSelf = uid === profile?.id;
                    return (
                      <div
                        key={uid}
                        className="rounded-xl border border-[#dfe4dc] bg-[#f6f7f3] p-3.5 text-xs space-y-2.5"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="truncate font-semibold text-[#151f1a]">
                              {String(m.full_name || "—")}
                            </p>
                            <p className="truncate text-[11px] text-[#56615b]">{String(m.email)}</p>
                          </div>
                          <StatusBadge
                            label={isActive ? "active" : "deactivated"}
                            tone={isActive ? "healthy" : "critical"}
                          />
                        </div>
                        <div className="flex items-center justify-between pt-1">
                          <span className="font-mono text-[11px] text-[#56615b]">
                            Role: {String(m.role)}
                          </span>
                          {isSelf ? (
                            <span className="text-[11px] text-[#56615b]">Current user</span>
                          ) : (
                            <button
                              type="button"
                              onClick={() =>
                                setConfirmTarget({
                                  id: uid,
                                  name: String(m.full_name || m.email),
                                  nextActive: !isActive,
                                })
                              }
                              className="min-h-[36px] rounded-lg border border-[#dfe4dc] bg-white px-3 py-1.5 font-medium text-[#151f1a] hover:bg-[#e7f3ec]"
                            >
                              {isActive ? "Deactivate" : "Activate"}
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
                <div className="hidden overflow-x-auto md:block">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-[#dfe4dc] text-[#56615b]">
                        <th className="py-2 pr-3">Name</th>
                        <th className="py-2 pr-3">Email</th>
                        <th className="py-2 pr-3">Role</th>
                        <th className="py-2 pr-3">Status</th>
                        <th className="py-2">Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {members.map((m) => {
                        const uid = String(m.id);
                        const isActive = Boolean(m.is_active);
                        const isSelf = uid === profile?.id;
                        return (
                          <tr key={uid} className="border-b border-[#dfe4dc]/60">
                            <td className="py-2.5 pr-3 font-medium">
                              {String(m.full_name || "—")}
                            </td>
                            <td className="py-2.5 pr-3">{String(m.email)}</td>
                            <td className="py-2.5 pr-3 font-mono">{String(m.role)}</td>
                            <td className="py-2.5 pr-3">
                              <StatusBadge
                                label={isActive ? "active" : "deactivated"}
                                tone={isActive ? "healthy" : "critical"}
                              />
                            </td>
                            <td className="py-2.5">
                              {isSelf ? (
                                <span className="text-[11px] text-[#56615b]">Current user</span>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setConfirmTarget({
                                      id: uid,
                                      name: String(m.full_name || m.email),
                                      nextActive: !isActive,
                                    })
                                  }
                                  className="rounded border border-[#dfe4dc] bg-white px-2.5 py-1 hover:bg-[#e7f3ec]"
                                >
                                  {isActive ? "Deactivate" : "Activate"}
                                </button>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </Card>

          <ConfirmDialog
            open={confirmTarget !== null}
            title={
              confirmTarget?.nextActive
                ? "Activate Organization Member"
                : "Deactivate Organization Member"
            }
            description={
              confirmTarget?.nextActive
                ? `Restore API and workspace access for ${confirmTarget?.name}?`
                : `Deactivate ${confirmTarget?.name}? They will immediately lose API access and the action will be logged.`
            }
            confirmLabel={confirmTarget?.nextActive ? "Activate" : "Deactivate"}
            tone={confirmTarget?.nextActive ? "primary" : "danger"}
            busy={busy}
            onConfirm={() => void handleToggleMemberStatus()}
            onCancel={() => setConfirmTarget(null)}
          />
        </>
      )}
    </div>
  );
}
