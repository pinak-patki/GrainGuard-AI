"use client";

import React, { useState } from "react";
import { Building2, Eye, Loader2, Pencil, Plus } from "lucide-react";
import { Card } from "@/components/ui/Card";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { StatusBadge } from "@/components/ui/StatusBadge";
import {
  createAdminOrganization,
  fetchAdminOrganizationDetail,
  updateAdminOrganization,
} from "@/lib/api-client";

interface OrgDetailData {
  organization: Record<string, unknown>;
  users: Record<string, unknown>[];
  storage_units: Record<string, unknown>[];
  grain_batches: Record<string, unknown>[];
  recent_alerts: Record<string, unknown>[];
  recent_activity: Record<string, unknown>[];
}

export function AdminOrganizationsSection({
  accessToken,
  organizations,
  onReload,
  onError,
  onNotice,
}: {
  accessToken: string;
  organizations: Record<string, unknown>[];
  onReload: () => Promise<void>;
  onError: (msg: string | null) => void;
  onNotice: (msg: string | null) => void;
}) {
  const [showForm, setShowForm] = useState(false);
  const [editingOrg, setEditingOrg] = useState<Record<string, unknown> | null>(null);
  const [name, setName] = useState("");
  const [region, setRegion] = useState("");
  const [contactEmail, setContactEmail] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const [detail, setDetail] = useState<OrgDetailData | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [confirmToggle, setConfirmToggle] = useState<Record<string, unknown> | null>(null);
  const [toggling, setToggling] = useState(false);

  const resetForm = () => {
    setShowForm(false);
    setEditingOrg(null);
    setName("");
    setRegion("");
    setContactEmail("");
  };

  const startEdit = (org: Record<string, unknown>) => {
    setEditingOrg(org);
    setName(String(org.name || ""));
    setRegion(String(org.region || ""));
    setContactEmail(String(org.contact_email || ""));
    setShowForm(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    onError(null);
    onNotice(null);
    setSubmitting(true);
    try {
      if (editingOrg) {
        await updateAdminOrganization(accessToken, String(editingOrg.id), {
          name: name.trim(),
          region: region.trim() || undefined,
          contact_email: contactEmail.trim(),
        });
        onNotice(`Updated organization '${name.trim()}' and logged to audit trail.`);
      } else {
        await createAdminOrganization(accessToken, {
          name: name.trim(),
          region: region.trim() || undefined,
          contact_email: contactEmail.trim(),
        });
        onNotice(`Created organization '${name.trim()}' and logged to audit trail.`);
      }
      resetForm();
      await onReload();
    } catch (err) {
      onError(err instanceof Error ? err.message : "Organization save failed.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleInspect = async (orgId: string) => {
    setLoadingDetail(true);
    onError(null);
    try {
      const res = await fetchAdminOrganizationDetail(accessToken, orgId);
      setDetail(res);
    } catch (err) {
      onError(err instanceof Error ? err.message : "Failed to load organization details.");
    } finally {
      setLoadingDetail(false);
    }
  };

  const handleConfirmToggle = async () => {
    if (!confirmToggle) return;
    setToggling(true);
    onError(null);
    onNotice(null);
    try {
      const nextActive = !Boolean(confirmToggle.is_active);
      await updateAdminOrganization(accessToken, String(confirmToggle.id), {
        is_active: nextActive,
      });
      onNotice(
        `Organization '${String(confirmToggle.name)}' ${nextActive ? "activated" : "deactivated"}.`
      );
      setConfirmToggle(null);
      await onReload();
      if (detail && String(detail.organization.id) === String(confirmToggle.id)) {
        await handleInspect(String(confirmToggle.id));
      }
    } catch (err) {
      onError(err instanceof Error ? err.message : "Failed to update organization status.");
    } finally {
      setToggling(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-[#5b6660]">
          Deactivate organizations rather than deleting historical records. All edits are audited.
        </p>
        <button
          type="button"
          onClick={() => (showForm ? resetForm() : setShowForm(true))}
          className="inline-flex items-center gap-1.5 rounded-lg bg-[#1b4332] px-3 py-2 text-xs font-semibold text-white hover:bg-[#143326]"
        >
          <Plus className="h-3.5 w-3.5" />
          {showForm ? "Cancel" : "Create Organization"}
        </button>
      </div>

      {showForm && (
        <Card
          title={editingOrg ? `Edit ${String(editingOrg.name)}` : "Register New Organization"}
          subtitle="Validates name and contact email and writes to immutable audit_logs"
        >
          <form onSubmit={(e) => void handleSubmit(e)} className="grid gap-3 sm:grid-cols-3">
            <input
              id="admin-org-name"
              name="org_name"
              type="text"
              required
              minLength={2}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Organization name"
              className="rounded-lg border border-[#e2e6df] bg-[#f7f8f5] px-3 py-2 text-xs"
            />
            <input
              id="admin-org-region"
              name="org_region"
              type="text"
              value={region}
              onChange={(e) => setRegion(e.target.value)}
              placeholder="Region (e.g. Punjab / Karnal)"
              className="rounded-lg border border-[#e2e6df] bg-[#f7f8f5] px-3 py-2 text-xs"
            />
            <input
              id="admin-org-email"
              name="org_contact_email"
              type="email"
              required
              value={contactEmail}
              onChange={(e) => setContactEmail(e.target.value)}
              placeholder="ops@organization.com"
              className="rounded-lg border border-[#e2e6df] bg-[#f7f8f5] px-3 py-2 text-xs"
            />
            <div className="sm:col-span-3 flex justify-end gap-2">
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#1b4332] px-4 py-2 text-xs font-semibold text-white hover:bg-[#143326] disabled:opacity-50"
              >
                {submitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                {editingOrg ? "Save Changes" : "Create Organization"}
              </button>
            </div>
          </form>
        </Card>
      )}

      <Card
        title="Registered Organizations"
        subtitle={`${organizations.length} organization(s)`}
        action={<Building2 className="h-4 w-4 text-[#2d6a4f]" />}
      >
        {organizations.length === 0 ? (
          <p className="text-sm text-[#56615b]">No organizations registered yet.</p>
        ) : (
          <>
            <div className="space-y-3 md:hidden">
              {organizations.map((org) => {
                const oid = String(org.id);
                const active = Boolean(org.is_active);
                return (
                  <div
                    key={oid}
                    className="rounded-xl border border-[#dfe4dc] bg-[#f6f7f3] p-3.5 text-xs space-y-2.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate font-semibold text-[#143326]">{String(org.name)}</p>
                        <p className="truncate text-[11px] text-[#56615b]">
                          {String(org.region || "—")} · {String(org.contact_email || "—")}
                        </p>
                      </div>
                      <StatusBadge
                        label={active ? "active" : "inactive"}
                        tone={active ? "healthy" : "critical"}
                      />
                    </div>
                    <div className="grid grid-cols-3 gap-2 tabular-nums text-[#56615b]">
                      <div>
                        <span className="block text-[10px]">Users</span>
                        <span className="font-semibold text-[#151f1a]">{String(org.user_count ?? 0)}</span>
                      </div>
                      <div>
                        <span className="block text-[10px]">Units</span>
                        <span className="font-semibold text-[#151f1a]">
                          {String(org.storage_unit_count ?? 0)}
                        </span>
                      </div>
                      <div>
                        <span className="block text-[10px]">Batches</span>
                        <span className="font-semibold text-[#151f1a]">
                          {String(org.grain_batch_count ?? 0)}
                        </span>
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => void handleInspect(oid)}
                        className="inline-flex min-h-[36px] flex-1 items-center justify-center gap-1 rounded-lg border border-[#dfe4dc] bg-white px-2.5 py-1.5 font-medium hover:bg-[#e7f3ec]"
                      >
                        <Eye className="h-3.5 w-3.5" />
                        Inspect
                      </button>
                      <button
                        type="button"
                        onClick={() => startEdit(org)}
                        className="inline-flex min-h-[36px] flex-1 items-center justify-center gap-1 rounded-lg border border-[#dfe4dc] bg-white px-2.5 py-1.5 font-medium hover:bg-[#e7f3ec]"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmToggle(org)}
                        className="min-h-[36px] flex-1 rounded-lg border border-[#dfe4dc] bg-white px-2.5 py-1.5 font-medium hover:bg-amber-50"
                      >
                        {active ? "Deactivate" : "Activate"}
                      </button>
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
                    <th className="py-2 pr-3">Region</th>
                    <th className="py-2 pr-3">Contact Email</th>
                    <th className="py-2 pr-3">Users</th>
                    <th className="py-2 pr-3">Units</th>
                    <th className="py-2 pr-3">Batches</th>
                    <th className="py-2 pr-3">Status</th>
                    <th className="py-2">Actions</th>
                  </tr>
                </thead>
                <tbody className="tabular-nums">
                  {organizations.map((org) => {
                    const oid = String(org.id);
                    const active = Boolean(org.is_active);
                    return (
                      <tr key={oid} className="border-b border-[#dfe4dc]/60">
                        <td className="py-2.5 pr-3 font-semibold text-[#143326]">
                          {String(org.name)}
                        </td>
                        <td className="py-2.5 pr-3">{String(org.region || "—")}</td>
                        <td className="py-2.5 pr-3">{String(org.contact_email || "—")}</td>
                        <td className="py-2.5 pr-3">{String(org.user_count ?? 0)}</td>
                        <td className="py-2.5 pr-3">{String(org.storage_unit_count ?? 0)}</td>
                        <td className="py-2.5 pr-3">{String(org.grain_batch_count ?? 0)}</td>
                        <td className="py-2.5 pr-3">
                          <StatusBadge
                            label={active ? "active" : "inactive"}
                            tone={active ? "healthy" : "critical"}
                          />
                        </td>
                        <td className="py-2.5">
                          <div className="flex flex-wrap gap-1.5">
                            <button
                              type="button"
                              onClick={() => void handleInspect(oid)}
                              className="inline-flex items-center gap-1 rounded border border-[#dfe4dc] bg-white px-2 py-1 hover:bg-[#e7f3ec]"
                            >
                              <Eye className="h-3 w-3" />
                              Inspect
                            </button>
                            <button
                              type="button"
                              onClick={() => startEdit(org)}
                              className="inline-flex items-center gap-1 rounded border border-[#dfe4dc] bg-white px-2 py-1 hover:bg-[#e7f3ec]"
                            >
                              <Pencil className="h-3 w-3" />
                              Edit
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmToggle(org)}
                              className="rounded border border-[#dfe4dc] bg-white px-2 py-1 hover:bg-amber-50"
                            >
                              {active ? "Deactivate" : "Activate"}
                            </button>
                          </div>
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

      {loadingDetail && (
        <Card title="Loading organization details...">
          <p className="text-xs text-[#5b6660]">Fetching users, units, batches, and alerts...</p>
        </Card>
      )}

      {detail && !loadingDetail && (
        <Card
          title={`Organization Detail: ${String(detail.organization.name)}`}
          subtitle={`${String(detail.organization.region || "No region")} • ${String(
            detail.organization.contact_email || "No email"
          )}`}
          action={
            <button
              type="button"
              onClick={() => setDetail(null)}
              className="rounded border border-[#e2e6df] px-2.5 py-1 text-xs"
            >
              Close
            </button>
          }
        >
          <div className="grid gap-4 lg:grid-cols-2 text-xs">
            <div className="rounded-xl border border-[#e2e6df] bg-[#f7f8f5] p-3.5">
              <p className="mb-2 font-semibold text-[#143326]">
                Associated Users ({detail.users.length})
              </p>
              {detail.users.length === 0 ? (
                <p className="text-[#5b6660]">No users assigned.</p>
              ) : (
                <ul className="space-y-1.5">
                  {detail.users.map((u) => (
                    <li key={String(u.id)} className="flex justify-between">
                      <span>
                        {String(u.full_name || u.email)} ({String(u.role)})
                      </span>
                      <StatusBadge
                        label={u.is_active ? "active" : "inactive"}
                        tone={u.is_active ? "healthy" : "critical"}
                      />
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="rounded-xl border border-[#e2e6df] bg-[#f7f8f5] p-3.5">
              <p className="mb-2 font-semibold text-[#143326]">
                Storage Units ({detail.storage_units.length}) & Batches ({detail.grain_batches.length})
              </p>
              {detail.storage_units.length === 0 ? (
                <p className="text-[#5b6660]">No storage units in this organization.</p>
              ) : (
                <ul className="space-y-1.5">
                  {detail.storage_units.map((u) => (
                    <li key={String(u.id)} className="flex justify-between">
                      <span>
                        {String(u.name)} ({String(u.storage_type)})
                      </span>
                      <span>{String(u.capacity_kg)} kg</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="rounded-xl border border-[#e2e6df] bg-[#f7f8f5] p-3.5">
              <p className="mb-2 font-semibold text-[#143326]">
                Recent Alerts ({detail.recent_alerts.length})
              </p>
              {detail.recent_alerts.length === 0 ? (
                <p className="text-[#5b6660]">No alerts for this organization.</p>
              ) : (
                <ul className="space-y-1.5">
                  {detail.recent_alerts.slice(0, 5).map((a) => (
                    <li key={String(a.id)} className="flex justify-between gap-2">
                      <span className="truncate">{String(a.title)}</span>
                      <StatusBadge label={String(a.severity)} tone="high" />
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="rounded-xl border border-[#e2e6df] bg-[#f7f8f5] p-3.5">
              <p className="mb-2 font-semibold text-[#143326]">Recent Operational Activity</p>
              {detail.recent_activity.length === 0 ? (
                <p className="text-[#5b6660]">No recent activity recorded.</p>
              ) : (
                <ul className="space-y-1.5">
                  {detail.recent_activity.slice(0, 5).map((act, idx) => (
                    <li key={idx} className="flex justify-between gap-2">
                      <span className="truncate">
                        {String(act.title)} — {String(act.subtitle)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </Card>
      )}

      <ConfirmDialog
        open={confirmToggle !== null}
        title={
          confirmToggle?.is_active ? "Deactivate Organization" : "Activate Organization"
        }
        description={
          confirmToggle?.is_active
            ? `Deactivate '${String(confirmToggle?.name)}'? Historical units, batches, and readings remain preserved.`
            : `Re-activate '${String(confirmToggle?.name)}'?`
        }
        confirmLabel={confirmToggle?.is_active ? "Deactivate" : "Activate"}
        tone={confirmToggle?.is_active ? "danger" : "primary"}
        busy={toggling}
        onConfirm={() => void handleConfirmToggle()}
        onCancel={() => setConfirmToggle(null)}
      />
    </div>
  );
}
