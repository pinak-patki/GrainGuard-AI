"use client";

import React, { useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Cpu,
  Database,
  FileText,
  Loader2,
  Plus,
  ShieldAlert,
  SlidersHorizontal,
} from "lucide-react";
import { Card } from "@/components/ui/Card";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { StatusBadge, type BadgeTone } from "@/components/ui/StatusBadge";
import {
  adminModelAction,
  fetchAdminAlerts,
  fetchAdminAuditLogs,
  registerAdminDataset,
  updateAdminRiskConfig,
  validateAdminDataset,
} from "@/lib/api-client";

function riskTone(val: string): BadgeTone {
  const s = val.toLowerCase();
  if (s === "low" || s === "resolved" || s === "deployed" || s === "validated" || s === "loaded")
    return "healthy";
  if (s === "moderate" || s === "acknowledged" || s === "candidate" || s === "available" || s === "pending")
    return "moderate";
  if (s === "high" || s === "retired") return "high";
  if (s === "critical" || s === "open" || s === "rejected" || s === "missing" || s === "load_failed")
    return "critical";
  return "neutral";
}

// ---------------------------------------------------------------------------
// 1. Platform Alerts Section
// ---------------------------------------------------------------------------

export function AdminAlertsSection({
  accessToken,
  initialAlerts,
  organizations,
  onError,
}: {
  accessToken: string;
  initialAlerts: Record<string, unknown>[];
  organizations: Record<string, unknown>[];
  onError: (msg: string | null) => void;
}) {
  const [alerts, setAlerts] = useState<Record<string, unknown>[]>(initialAlerts);
  const [orgFilter, setOrgFilter] = useState("");
  const [severityFilter, setSeverityFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [offset, setOffset] = useState(0);
  const limit = 25;
  const [loading, setLoading] = useState(false);

  React.useEffect(() => {
    if (!orgFilter && !severityFilter && !statusFilter && !startDate && !endDate && offset === 0) {
      setAlerts(initialAlerts);
    }
  }, [initialAlerts, orgFilter, severityFilter, statusFilter, startDate, endDate, offset]);

  const loadFiltered = async (
    nextOffset: number,
    overrides?: { org?: string; sev?: string; st?: string; start?: string; end?: string }
  ) => {
    setLoading(true);
    onError(null);
    const orgVal = overrides?.org !== undefined ? overrides.org : orgFilter;
    const sevVal = overrides?.sev !== undefined ? overrides.sev : severityFilter;
    const stVal = overrides?.st !== undefined ? overrides.st : statusFilter;
    const startVal = overrides?.start !== undefined ? overrides.start : startDate;
    const endVal = overrides?.end !== undefined ? overrides.end : endDate;
    try {
      const data = await fetchAdminAlerts(accessToken, {
        organizationId: orgVal || undefined,
        severity: sevVal || undefined,
        status: stVal || undefined,
        startDate: startVal || undefined,
        endDate: endVal || undefined,
        limit,
        offset: nextOffset,
      });
      setAlerts(data);
      setOffset(nextOffset);
    } catch (err) {
      onError(err instanceof Error ? err.message : "Failed to load alerts.");
    } finally {
      setLoading(false);
    }
  };

  const reset = async () => {
    setOrgFilter("");
    setSeverityFilter("");
    setStatusFilter("");
    setStartDate("");
    setEndDate("");
    await loadFiltered(0, { org: "", sev: "", st: "", start: "", end: "" });
  };

  return (
    <div className="space-y-4">
      <Card
        title="Platform Alert Filters"
        subtitle="Inspect platform-wide alerts across organizations without altering operational records"
      >
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-6">
          <div>
            <label htmlFor="admin-alert-org" className="block text-xs font-medium text-[#5b6660]">
              Organization
            </label>
            <select
              id="admin-alert-org"
              name="admin-alert-org"
              value={orgFilter}
              onChange={(e) => setOrgFilter(e.target.value)}
              className="mt-1 w-full rounded-lg border border-[#e2e6df] bg-[#f7f8f5] px-2.5 py-2 text-xs text-[#143326]"
            >
              <option value="">All organizations</option>
              {organizations.map((o) => (
                <option key={String(o.id)} value={String(o.id)}>
                  {String(o.name)}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="admin-alert-severity" className="block text-xs font-medium text-[#5b6660]">
              Severity
            </label>
            <select
              id="admin-alert-severity"
              name="admin-alert-severity"
              value={severityFilter}
              onChange={(e) => setSeverityFilter(e.target.value)}
              className="mt-1 w-full rounded-lg border border-[#e2e6df] bg-[#f7f8f5] px-2.5 py-2 text-xs text-[#143326]"
            >
              <option value="">All severities</option>
              <option value="Critical">Critical</option>
              <option value="High">High</option>
              <option value="Moderate">Moderate</option>
              <option value="Low">Low</option>
            </select>
          </div>
          <div>
            <label htmlFor="admin-alert-status" className="block text-xs font-medium text-[#5b6660]">
              Status
            </label>
            <select
              id="admin-alert-status"
              name="admin-alert-status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="mt-1 w-full rounded-lg border border-[#e2e6df] bg-[#f7f8f5] px-2.5 py-2 text-xs text-[#143326]"
            >
              <option value="">All statuses</option>
              <option value="open">Open</option>
              <option value="acknowledged">Acknowledged</option>
              <option value="resolved">Resolved</option>
            </select>
          </div>
          <div>
            <label htmlFor="admin-alert-start" className="block text-xs font-medium text-[#5b6660]">
              Start Date
            </label>
            <input
              id="admin-alert-start"
              name="admin-alert-start"
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="mt-1 w-full rounded-lg border border-[#e2e6df] bg-[#f7f8f5] px-2.5 py-2 text-xs text-[#143326]"
            />
          </div>
          <div>
            <label htmlFor="admin-alert-end" className="block text-xs font-medium text-[#5b6660]">
              End Date
            </label>
            <input
              id="admin-alert-end"
              name="admin-alert-end"
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="mt-1 w-full rounded-lg border border-[#e2e6df] bg-[#f7f8f5] px-2.5 py-2 text-xs text-[#143326]"
            />
          </div>
          <div className="flex items-end gap-2">
            <button
              type="button"
              onClick={() => void loadFiltered(0)}
              disabled={loading}
              className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg bg-[#1b4332] px-3 py-2 text-xs font-semibold text-white hover:bg-[#143326] disabled:opacity-60"
            >
              {loading && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Filter
            </button>
            <button
              type="button"
              onClick={() => void reset()}
              disabled={loading}
              className="rounded-lg border border-[#e2e6df] bg-white px-2.5 py-2 text-xs font-semibold text-[#143326] hover:bg-[#f7f8f5]"
            >
              Reset
            </button>
          </div>
        </div>
      </Card>

      <Card
        title={`Platform-Wide Alerts (${alerts.length})`}
        subtitle="Read-only administrative oversight. Alert resolution stays within operational owner / warehouse scopes."
        action={<AlertTriangle className="h-4 w-4 text-orange-600" />}
      >
        {alerts.length === 0 ? (
          <p className="text-sm text-[#56615b]">No alerts found for the current filters.</p>
        ) : (
          <>
            <div className="space-y-3 md:hidden">
              {alerts.map((a) => {
                const sev = String(a.severity || "moderate");
                const st = String(a.status || "open");
                return (
                  <div
                    key={String(a.id)}
                    className="rounded-xl border border-[#dfe4dc] bg-[#f6f7f3] p-3.5 text-xs space-y-2"
                  >
                    <div className="flex flex-wrap items-center gap-1.5">
                      <StatusBadge label={sev} tone={riskTone(sev)} />
                      <StatusBadge label={st} tone={riskTone(st)} />
                      <span className="ml-auto text-[11px] tabular-nums text-[#56615b]">
                        {a.created_at ? new Date(String(a.created_at)).toLocaleDateString() : "—"}
                      </span>
                    </div>
                    <p className="font-semibold text-[#143326]">{String(a.title || a.alert_type || "Alert")}</p>
                    {a.message ? (
                      <p className="text-[11px] text-[#56615b]">{String(a.message)}</p>
                    ) : null}
                    <div className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-[#56615b]">
                      <span>Org: {String(a.organization_name || "Independent")}</span>
                      <span>Unit: {String(a.storage_unit_name || "—")}</span>
                      <span>Batch: {String(a.batch_code || "—")}</span>
                    </div>
                  </div>
                );
              })}
            </div>
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[#dfe4dc] text-[#56615b]">
                    <th className="py-2 pr-3">Alert Title</th>
                    <th className="py-2 pr-3">Organization</th>
                    <th className="py-2 pr-3">Unit / Batch</th>
                    <th className="py-2 pr-3">Severity</th>
                    <th className="py-2 pr-3">Source</th>
                    <th className="py-2 pr-3">Created</th>
                    <th className="py-2">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#dfe4dc]/60">
                  {alerts.map((a) => {
                    const sev = String(a.severity || "moderate");
                    const st = String(a.status || "open");
                    return (
                      <tr key={String(a.id)}>
                        <td className="py-2.5 pr-3 font-medium text-[#143326]">
                          <div>{String(a.title || a.alert_type || "Alert")}</div>
                          {a.message ? (
                            <div className="max-w-xs truncate text-[11px] font-normal text-[#56615b]">
                              {String(a.message)}
                            </div>
                          ) : null}
                        </td>
                        <td className="py-2.5 pr-3">{String(a.organization_name || "Independent")}</td>
                        <td className="py-2.5 pr-3">
                          <div className="text-[#143326]">{String(a.storage_unit_name || "—")}</div>
                          <div className="text-[11px] text-[#56615b]">Batch: {String(a.batch_code || "—")}</div>
                        </td>
                        <td className="py-2.5 pr-3">
                          <StatusBadge label={sev} tone={riskTone(sev)} />
                        </td>
                        <td className="py-2.5 pr-3 capitalize">{String(a.source || "—")}</td>
                        <td className="py-2.5 pr-3 tabular-nums text-[#56615b]">
                          {a.created_at ? new Date(String(a.created_at)).toLocaleString() : "—"}
                        </td>
                        <td className="py-2.5">
                          <StatusBadge label={st} tone={riskTone(st)} />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
        <div className="mt-4 flex items-center justify-between border-t border-[#e2e6df] pt-3">
          <p className="text-xs text-[#5b6660]">
            Showing {alerts.length === 0 ? 0 : offset + 1}–{offset + alerts.length}
          </p>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => void loadFiltered(Math.max(0, offset - limit))}
              disabled={loading || offset === 0}
              className="rounded-lg border border-[#e2e6df] px-3 py-1 text-xs font-semibold text-[#143326] hover:bg-[#f7f8f5] disabled:opacity-50"
            >
              Previous
            </button>
            <button
              type="button"
              onClick={() => void loadFiltered(offset + limit)}
              disabled={loading || alerts.length < limit}
              className="rounded-lg border border-[#e2e6df] px-3 py-1 text-xs font-semibold text-[#143326] hover:bg-[#f7f8f5] disabled:opacity-50"
            >
              Next
            </button>
          </div>
        </div>
      </Card>
    </div>
  );
}

// ---------------------------------------------------------------------------
// 2. ML Models Monitoring Section
// ---------------------------------------------------------------------------

export function AdminModelsSection({
  accessToken,
  models,
  onReload,
  onError,
  onNotice,
}: {
  accessToken: string;
  models: Record<string, unknown>[];
  onReload: () => Promise<void>;
  onError: (msg: string | null) => void;
  onNotice: (msg: string | null) => void;
}) {
  const [pendingAction, setPendingAction] = useState<{
    model: Record<string, unknown>;
    action: "validate" | "approve-deploy";
  } | null>(null);
  const [busy, setBusy] = useState(false);

  const runModelAction = async () => {
    if (!pendingAction) return;
    setBusy(true);
    onError(null);
    onNotice(null);
    try {
      await adminModelAction(accessToken, String(pendingAction.model.id), pendingAction.action);
      onNotice(
        `Executed '${pendingAction.action}' on ${String(pendingAction.model.model_name)} ${String(
          pendingAction.model.version
        )}.`
      );
      setPendingAction(null);
      await onReload();
    } catch (err) {
      onError(err instanceof Error ? err.message : "Model lifecycle action failed.");
      setPendingAction(null);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <Card
        title="ML Model Registry & Live Artifact Health"
        subtitle="Controlled deployment lifecycle (candidate → validated → deployed) with dataset provenance and on-disk artifact verification"
        action={<Cpu className="h-4 w-4 text-[#2d6a4f]" />}
      >
        {models.length === 0 ? (
          <p className="text-sm text-[#5b6660]">No models registered in model_registry.</p>
        ) : (
          <div className="space-y-3">
            {models.map((m) => {
              const deployStatus = String(m.deployment_status || "candidate");
              const artStatus = String(m.artifact_status || "unknown");
              const metrics = (m.metrics_json || {}) as Record<string, unknown>;
              return (
                <div key={String(m.id)} className="rounded-xl border border-[#e2e6df] bg-white p-4">
                  <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
                    <div className="space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-semibold text-[#143326]">
                          {String(m.model_name)} ({String(m.version)})
                        </span>
                        <StatusBadge label={`Deploy: ${deployStatus}`} tone={riskTone(deployStatus)} />
                        <StatusBadge label={`Artifact: ${artStatus}`} tone={riskTone(artStatus)} />
                      </div>
                      <p className="text-xs text-[#5b6660]">
                        Task: <span className="font-medium text-[#143326]">{String(m.task_type)}</span> • Algorithm:{" "}
                        {String(m.algorithm || "—")}
                      </p>
                      <p className="text-xs text-[#5b6660]">
                        Training Dataset:{" "}
                        <span className="font-medium text-[#143326]">
                          {m.dataset_name ? `${String(m.dataset_name)} (${String(m.dataset_version || "v1")})` : "Not linked"}
                        </span>
                        {m.dataset_validation_status ? ` • Validation: ${String(m.dataset_validation_status)}` : ""}
                      </p>
                      {m.artifact_error ? (
                        <p className="text-xs font-medium text-red-700">
                          Load Error: {String(m.artifact_error)}
                        </p>
                      ) : null}
                      <div className="flex flex-wrap gap-3 text-[11px] text-[#5b6660]">
                        <span>
                          Trained: {m.trained_at ? new Date(String(m.trained_at)).toLocaleString() : "—"}
                        </span>
                        <span>
                          Deployed: {m.deployed_at ? new Date(String(m.deployed_at)).toLocaleString() : "Not deployed"}
                        </span>
                        <span>
                          Last Inference:{" "}
                          {m.last_inference_at ? new Date(String(m.last_inference_at)).toLocaleString() : "—"}
                        </span>
                      </div>
                      {Object.keys(metrics).length > 0 && (
                        <div className="mt-2 flex flex-wrap gap-2">
                          {Object.entries(metrics).map(([k, v]) => (
                            <span
                              key={k}
                              className="rounded border border-[#e2e6df] bg-[#f7f8f5] px-2 py-0.5 text-[11px] font-medium text-[#143326]"
                            >
                              {k}: {typeof v === "number" ? Number(v).toFixed(4) : String(v)}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>

                    <div className="flex shrink-0 gap-2">
                      {deployStatus === "candidate" && (
                        <button
                          type="button"
                          onClick={() => setPendingAction({ model: m, action: "validate" })}
                          className="rounded-lg border border-[#2d6a4f] px-3 py-1.5 text-xs font-semibold text-[#1b4332] hover:bg-[#e9f5ee]"
                        >
                          Validate Metrics
                        </button>
                      )}
                      {deployStatus === "validated" && (
                        <button
                          type="button"
                          onClick={() => setPendingAction({ model: m, action: "approve-deploy" })}
                          disabled={!m.artifact_available}
                          title={!m.artifact_available ? "Cannot deploy when artifact file is missing" : undefined}
                          className="rounded-lg bg-[#1b4332] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#143326] disabled:opacity-50"
                        >
                          Approve & Deploy
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </Card>

      <ConfirmDialog
        open={Boolean(pendingAction)}
        title={
          pendingAction?.action === "approve-deploy"
            ? "Approve & Deploy ML Model"
            : "Validate Candidate ML Model"
        }
        description={
          pendingAction
            ? pendingAction.action === "approve-deploy"
              ? `Promote ${String(pendingAction.model.model_name)} ${String(
                  pendingAction.model.version
                )} to active production deployment? Any previously deployed model for '${String(
                  pendingAction.model.task_type
                )}' will be retired.`
              : `Mark ${String(pendingAction.model.model_name)} ${String(
                  pendingAction.model.version
                )} as validated after checking dataset provenance and evaluation metrics?`
            : ""
        }
        confirmLabel={pendingAction?.action === "approve-deploy" ? "Approve & Deploy" : "Confirm Validation"}
        busy={busy}
        onCancel={() => setPendingAction(null)}
        onConfirm={() => void runModelAction()}
      />
    </div>
  );
}

// ---------------------------------------------------------------------------
// 3. Dataset Management Section
// ---------------------------------------------------------------------------

export function AdminDatasetsSection({
  accessToken,
  datasets,
  onReload,
  onError,
  onNotice,
}: {
  accessToken: string;
  datasets: Record<string, unknown>[];
  onReload: () => Promise<void>;
  onError: (msg: string | null) => void;
  onNotice: (msg: string | null) => void;
}) {
  const [showCreate, setShowCreate] = useState(false);
  const [name, setName] = useState("");
  const [version, setVersion] = useState("v1.0");
  const [sourceName, setSourceName] = useState("");
  const [sourceUrl, setSourceUrl] = useState("");
  const [description, setDescription] = useState("");
  const [recordCount, setRecordCount] = useState("1000");
  const [featuresText, setFeaturesText] = useState(
    "temperature_c, relative_humidity_pct, grain_moisture_pct, co2_ppm"
  );
  const [submitting, setSubmitting] = useState(false);

  const [validatingDs, setValidatingDs] = useState<Record<string, unknown> | null>(null);
  const [validationTargetStatus, setValidationTargetStatus] = useState<"validated" | "rejected">(
    "validated"
  );
  const [validationNotes, setValidationNotes] = useState("");
  const [validatingBusy, setValidatingBusy] = useState(false);

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    onError(null);
    onNotice(null);
    const featuresList = featuresText
      .split(",")
      .map((f) => f.trim())
      .filter(Boolean);
    if (featuresList.length === 0) {
      onError("Please specify at least one feature column.");
      return;
    }
    setSubmitting(true);
    try {
      await registerAdminDataset(accessToken, {
        name: name.trim(),
        version: version.trim(),
        source_name: sourceName.trim(),
        source_url: sourceUrl.trim() || undefined,
        description: description.trim() || undefined,
        record_count: recordCount.trim() ? Number(recordCount) : undefined,
        features_json: featuresList,
      });
      onNotice(`Registered dataset '${name.trim()} (${version.trim()})' with status 'pending'.`);
      setShowCreate(false);
      setName("");
      setSourceName("");
      setSourceUrl("");
      setDescription("");
      await onReload();
    } catch (err) {
      onError(err instanceof Error ? err.message : "Failed to register dataset.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleValidateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!validatingDs) return;
    setValidatingBusy(true);
    onError(null);
    onNotice(null);
    try {
      await validateAdminDataset(
        accessToken,
        String(validatingDs.id),
        validationTargetStatus,
        validationNotes.trim() || undefined
      );
      onNotice(
        `Dataset '${String(validatingDs.name)}' marked as '${validationTargetStatus}' and audited.`
      );
      setValidatingDs(null);
      setValidationNotes("");
      await onReload();
    } catch (err) {
      onError(err instanceof Error ? err.message : "Dataset validation failed.");
    } finally {
      setValidatingBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-[#5b6660]">
          Datasets start as <span className="font-semibold">pending</span> until explicitly validated. Note: Raw CSV/Parquet file upload is not yet enabled; metadata registration preserves provenance and versions.
        </p>
        <button
          type="button"
          onClick={() => setShowCreate((prev) => !prev)}
          className="inline-flex items-center gap-1.5 rounded-lg bg-[#1b4332] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#143326]"
        >
          <Plus className="h-3.5 w-3.5" /> {showCreate ? "Close Form" : "Register Dataset"}
        </button>
      </div>

      {showCreate && (
        <Card
          title="Register Dataset Metadata"
          subtitle="Immutable versioned provenance entry; requires separate validation before model linkage"
        >
          <form onSubmit={(e) => void handleRegister(e)} className="grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="ds-name" className="block text-xs font-medium text-[#5b6660]">
                Dataset Name
              </label>
              <input
                id="ds-name"
                name="ds-name"
                type="text"
                required
                minLength={3}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Post-Harvest Hermetic Maize Telemetry"
                className="mt-1 w-full rounded-lg border border-[#e2e6df] bg-[#f7f8f5] px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label htmlFor="ds-version" className="block text-xs font-medium text-[#5b6660]">
                Dataset Version
              </label>
              <input
                id="ds-version"
                name="ds-version"
                type="text"
                required
                value={version}
                onChange={(e) => setVersion(e.target.value)}
                placeholder="v1.0"
                className="mt-1 w-full rounded-lg border border-[#e2e6df] bg-[#f7f8f5] px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label htmlFor="ds-source" className="block text-xs font-medium text-[#5b6660]">
                Source Organization / Citation
              </label>
              <input
                id="ds-source"
                name="ds-source"
                type="text"
                required
                value={sourceName}
                onChange={(e) => setSourceName(e.target.value)}
                placeholder="e.g. ICAR / USDA / Purdue PICS"
                className="mt-1 w-full rounded-lg border border-[#e2e6df] bg-[#f7f8f5] px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label htmlFor="ds-records" className="block text-xs font-medium text-[#5b6660]">
                Record Count
              </label>
              <input
                id="ds-records"
                name="ds-records"
                type="number"
                min={1}
                value={recordCount}
                onChange={(e) => setRecordCount(e.target.value)}
                className="mt-1 w-full rounded-lg border border-[#e2e6df] bg-[#f7f8f5] px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label htmlFor="ds-url" className="block text-xs font-medium text-[#5b6660]">
                Source URL (optional)
              </label>
              <input
                id="ds-url"
                name="ds-url"
                type="url"
                value={sourceUrl}
                onChange={(e) => setSourceUrl(e.target.value)}
                placeholder="https://..."
                className="mt-1 w-full rounded-lg border border-[#e2e6df] bg-[#f7f8f5] px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label htmlFor="ds-features" className="block text-xs font-medium text-[#5b6660]">
                Features (comma-separated)
              </label>
              <input
                id="ds-features"
                name="ds-features"
                type="text"
                required
                value={featuresText}
                onChange={(e) => setFeaturesText(e.target.value)}
                className="mt-1 w-full rounded-lg border border-[#e2e6df] bg-[#f7f8f5] px-3 py-2 text-xs"
              />
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="ds-desc" className="block text-xs font-medium text-[#5b6660]">
                Description & Provenance Notes
              </label>
              <textarea
                id="ds-desc"
                name="ds-desc"
                rows={2}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Scope, collection protocol, and grain coverage..."
                className="mt-1 w-full rounded-lg border border-[#e2e6df] bg-[#f7f8f5] px-3 py-2 text-xs"
              />
            </div>
            <div className="sm:col-span-2 flex justify-end">
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#1b4332] px-4 py-2 text-xs font-semibold text-white hover:bg-[#143326] disabled:opacity-50"
              >
                {submitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Save Dataset Metadata
              </button>
            </div>
          </form>
        </Card>
      )}

      <Card
        title={`Training Datasets (${datasets.length})`}
        subtitle="Validate datasets before linking models; rejected or 0-record datasets are blocked from training/deployment"
        action={<Database className="h-4 w-4 text-[#2d6a4f]" />}
      >
        {datasets.length === 0 ? (
          <p className="text-sm text-[#56615b]">No datasets registered yet.</p>
        ) : (
          <>
            <div className="space-y-3 md:hidden">
              {datasets.map((d) => {
                const st = String(d.validation_status || "pending");
                return (
                  <div
                    key={String(d.id)}
                    className="rounded-xl border border-[#dfe4dc] bg-[#f6f7f3] p-3.5 text-xs space-y-2.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-semibold text-[#143326]">
                          {String(d.name)} ({String(d.version || "v1")})
                        </p>
                        <p className="text-[11px] text-[#56615b]">Source: {String(d.source_name || "—")}</p>
                      </div>
                      <StatusBadge label={st} tone={riskTone(st)} />
                    </div>
                    <div className="flex items-center justify-between text-[11px] tabular-nums text-[#56615b]">
                      <span>
                        Records:{" "}
                        {d.record_count !== null && d.record_count !== undefined
                          ? Number(d.record_count).toLocaleString()
                          : "—"}
                      </span>
                      <span>
                        {d.created_at ? new Date(String(d.created_at)).toLocaleDateString() : "—"}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setValidatingDs(d);
                        setValidationTargetStatus(st === "validated" ? "rejected" : "validated");
                        setValidationNotes(String(d.validation_notes || ""));
                      }}
                      className="min-h-[36px] w-full rounded-lg border border-[#dfe4dc] bg-white px-3 py-1.5 text-[11px] font-semibold text-[#143326] hover:bg-[#e7f3ec]"
                    >
                      Review Validation
                    </button>
                  </div>
                );
              })}
            </div>
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[#dfe4dc] text-[#56615b]">
                    <th className="py-2 pr-3">Name & Version</th>
                    <th className="py-2 pr-3">Source</th>
                    <th className="py-2 pr-3">Records</th>
                    <th className="py-2 pr-3">Validation</th>
                    <th className="py-2 pr-3">Created</th>
                    <th className="py-2">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#dfe4dc]/60">
                  {datasets.map((d) => {
                    const st = String(d.validation_status || "pending");
                    return (
                      <tr key={String(d.id)}>
                        <td className="py-2.5 pr-3">
                          <div className="font-semibold text-[#143326]">
                            {String(d.name)} ({String(d.version || "v1")})
                          </div>
                          {d.description ? (
                            <div className="max-w-xs truncate text-[11px] text-[#56615b]">
                              {String(d.description)}
                            </div>
                          ) : null}
                        </td>
                        <td className="py-2.5 pr-3">{String(d.source_name || "—")}</td>
                        <td className="py-2.5 pr-3 tabular-nums">
                          {d.record_count !== null && d.record_count !== undefined
                            ? Number(d.record_count).toLocaleString()
                            : "—"}
                        </td>
                        <td className="py-2.5 pr-3">
                          <StatusBadge label={st} tone={riskTone(st)} />
                          {d.validation_notes ? (
                            <div className="mt-0.5 max-w-[180px] truncate text-[10px] text-[#56615b]">
                              {String(d.validation_notes)}
                            </div>
                          ) : null}
                        </td>
                        <td className="py-2.5 pr-3 tabular-nums text-[#56615b]">
                          {d.created_at ? new Date(String(d.created_at)).toLocaleDateString() : "—"}
                        </td>
                        <td className="py-2.5">
                          <button
                            type="button"
                            onClick={() => {
                              setValidatingDs(d);
                              setValidationTargetStatus(st === "validated" ? "rejected" : "validated");
                              setValidationNotes(String(d.validation_notes || ""));
                            }}
                            className="rounded-lg border border-[#dfe4dc] px-2.5 py-1 text-[11px] font-semibold text-[#143326] hover:bg-[#f6f7f3]"
                          >
                            Review Validation
                          </button>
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

      {validatingDs && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={(e) => void handleValidateSubmit(e)}
            className="w-full max-w-md rounded-xl border border-[#e2e6df] bg-white p-5 shadow-xl space-y-4"
          >
            <div className="flex items-center gap-2">
              <CheckCircle2 className="h-5 w-5 text-[#2d6a4f]" />
              <h3 className="text-sm font-semibold text-[#143326]">
                Validate Dataset: {String(validatingDs.name)}
              </h3>
            </div>
            <div>
              <label htmlFor="ds-val-status" className="block text-xs font-medium text-[#5b6660]">
                Validation Decision
              </label>
              <select
                id="ds-val-status"
                name="ds-val-status"
                value={validationTargetStatus}
                onChange={(e) => setValidationTargetStatus(e.target.value as "validated" | "rejected")}
                className="mt-1 w-full rounded-lg border border-[#e2e6df] bg-[#f7f8f5] px-3 py-2 text-xs"
              >
                <option value="validated">Validated (eligible for model linkage)</option>
                <option value="rejected">Rejected (blocked from deployment)</option>
              </select>
            </div>
            <div>
              <label htmlFor="ds-val-notes" className="block text-xs font-medium text-[#5b6660]">
                Validation Notes / Audit Rationale
              </label>
              <textarea
                id="ds-val-notes"
                name="ds-val-notes"
                rows={3}
                value={validationNotes}
                onChange={(e) => setValidationNotes(e.target.value)}
                placeholder="Schema, missing-value check, or rejection reason..."
                className="mt-1 w-full rounded-lg border border-[#e2e6df] bg-[#f7f8f5] px-3 py-2 text-xs"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setValidatingDs(null)}
                disabled={validatingBusy}
                className="rounded-lg border border-[#e2e6df] px-3 py-1.5 text-xs font-semibold text-[#143326]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={validatingBusy}
                className="inline-flex items-center gap-1 rounded-lg bg-[#1b4332] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#143326] disabled:opacity-50"
              >
                {validatingBusy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Save Validation
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// 4. Risk Threshold Configuration Section (Modal Form, Versioned & Audited)
// ---------------------------------------------------------------------------

export function AdminRiskConfigSection({
  accessToken,
  riskConfigs,
  onReload,
  onError,
  onNotice,
}: {
  accessToken: string;
  riskConfigs: Record<string, unknown>[];
  onReload: () => Promise<void>;
  onError: (msg: string | null) => void;
  onNotice: (msg: string | null) => void;
}) {
  const [editingCfg, setEditingCfg] = useState<Record<string, unknown> | null>(null);
  const [safeMoisture, setSafeMoisture] = useState("");
  const [warnMoisture, setWarnMoisture] = useState("");
  const [critMoisture, setCritMoisture] = useState("");
  const [safeRh, setSafeRh] = useState("");
  const [warnRh, setWarnRh] = useState("");
  const [safeTemp, setSafeTemp] = useState("");
  const [warnTemp, setWarnTemp] = useState("");
  const [desc, setDesc] = useState("");
  const [saving, setSaving] = useState(false);

  const openEditor = (cfg: Record<string, unknown>) => {
    const vj = (cfg.value_json || {}) as Record<string, unknown>;
    setEditingCfg(cfg);
    setSafeMoisture(String(vj.safe_moisture_max_pct ?? ""));
    setWarnMoisture(String(vj.warning_moisture_pct ?? ""));
    setCritMoisture(String(vj.critical_moisture_pct ?? ""));
    setSafeRh(String(vj.safe_rh_max_pct ?? ""));
    setWarnRh(String(vj.warning_rh_pct ?? ""));
    setSafeTemp(String(vj.safe_temp_max_c ?? ""));
    setWarnTemp(String(vj.warning_temp_c ?? ""));
    setDesc(String(cfg.description || ""));
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingCfg) return;
    setSaving(true);
    onError(null);
    onNotice(null);

    const existingJson = (editingCfg.value_json || {}) as Record<string, unknown>;
    const updatedJson: Record<string, unknown> = { ...existingJson };
    const maybeNum = (val: string, key: string) => {
      if (val.trim() !== "") updatedJson[key] = Number(val);
    };
    maybeNum(safeMoisture, "safe_moisture_max_pct");
    maybeNum(warnMoisture, "warning_moisture_pct");
    maybeNum(critMoisture, "critical_moisture_pct");
    maybeNum(safeRh, "safe_rh_max_pct");
    maybeNum(warnRh, "warning_rh_pct");
    maybeNum(safeTemp, "safe_temp_max_c");
    maybeNum(warnTemp, "warning_temp_c");

    try {
      await updateAdminRiskConfig(
        accessToken,
        String(editingCfg.setting_key),
        updatedJson,
        desc.trim() || undefined
      );
      onNotice(
        `Updated '${String(editingCfg.setting_key)}' (version incremented) and recorded in audit_logs.`
      );
      setEditingCfg(null);
      await onReload();
    } catch (err) {
      onError(err instanceof Error ? err.message : "Failed to save threshold configuration.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      <Card
        title="Crop Risk Threshold Configurations"
        subtitle="Versioned risk thresholds evaluated during ML assessments and alert evaluation. Changes require validation and are audit-logged."
        action={<SlidersHorizontal className="h-4 w-4 text-[#2d6a4f]" />}
      >
        {riskConfigs.length === 0 ? (
          <p className="text-sm text-[#5b6660]">No risk configurations found.</p>
        ) : (
          <div className="space-y-3">
            {riskConfigs.map((cfg) => {
              const vj = (cfg.value_json || {}) as Record<string, unknown>;
              return (
                <div
                  key={String(cfg.setting_key)}
                  className="flex flex-col gap-3 rounded-xl border border-[#e2e6df] bg-white p-4 md:flex-row md:items-center md:justify-between"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs font-semibold text-[#143326]">
                        {String(cfg.setting_key)}
                      </span>
                      <StatusBadge label={`v${String(cfg.version ?? 1)}`} tone="healthy" />
                    </div>
                    {cfg.description ? (
                      <p className="text-xs text-[#5b6660]">{String(cfg.description)}</p>
                    ) : null}
                    <div className="flex flex-wrap gap-2 pt-1">
                      {Object.entries(vj).map(([k, v]) => (
                        <span
                          key={k}
                          className="rounded border border-[#e2e6df] bg-[#f7f8f5] px-2 py-0.5 text-[11px] text-[#143326]"
                        >
                          {k}: <span className="font-semibold">{String(v)}</span>
                        </span>
                      ))}
                    </div>
                    <p className="text-[11px] text-[#5b6660]">
                      Updated:{" "}
                      {cfg.updated_at ? new Date(String(cfg.updated_at)).toLocaleString() : "—"} • By:{" "}
                      {String(cfg.updated_by_email || cfg.updated_by || "System Seed")}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => openEditor(cfg)}
                    className="shrink-0 rounded-lg border border-[#2d6a4f] px-3 py-1.5 text-xs font-semibold text-[#1b4332] hover:bg-[#e9f5ee]"
                  >
                    Edit Thresholds
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </Card>

      {editingCfg && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={(e) => void handleSave(e)}
            className="w-full max-w-lg rounded-xl border border-[#e2e6df] bg-white p-5 shadow-xl space-y-4"
          >
            <h3 className="text-sm font-semibold text-[#143326]">
              Edit Thresholds: <span className="font-mono">{String(editingCfg.setting_key)}</span> (v
              {String(editingCfg.version ?? 1)})
            </h3>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div>
                <label htmlFor="rc-safe-m" className="block text-xs font-medium text-[#5b6660]">
                  Safe Moisture Max (%)
                </label>
                <input
                  id="rc-safe-m"
                  type="number"
                  step="0.1"
                  required
                  value={safeMoisture}
                  onChange={(e) => setSafeMoisture(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-[#e2e6df] bg-[#f7f8f5] px-2.5 py-2 text-xs"
                />
              </div>
              <div>
                <label htmlFor="rc-warn-m" className="block text-xs font-medium text-[#5b6660]">
                  Warning Moisture (%)
                </label>
                <input
                  id="rc-warn-m"
                  type="number"
                  step="0.1"
                  value={warnMoisture}
                  onChange={(e) => setWarnMoisture(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-[#e2e6df] bg-[#f7f8f5] px-2.5 py-2 text-xs"
                />
              </div>
              <div>
                <label htmlFor="rc-crit-m" className="block text-xs font-medium text-[#5b6660]">
                  Critical Moisture (%)
                </label>
                <input
                  id="rc-crit-m"
                  type="number"
                  step="0.1"
                  value={critMoisture}
                  onChange={(e) => setCritMoisture(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-[#e2e6df] bg-[#f7f8f5] px-2.5 py-2 text-xs"
                />
              </div>
              <div>
                <label htmlFor="rc-safe-rh" className="block text-xs font-medium text-[#5b6660]">
                  Safe RH Max (%)
                </label>
                <input
                  id="rc-safe-rh"
                  type="number"
                  step="0.5"
                  value={safeRh}
                  onChange={(e) => setSafeRh(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-[#e2e6df] bg-[#f7f8f5] px-2.5 py-2 text-xs"
                />
              </div>
              <div>
                <label htmlFor="rc-warn-rh" className="block text-xs font-medium text-[#5b6660]">
                  Warning RH (%)
                </label>
                <input
                  id="rc-warn-rh"
                  type="number"
                  step="0.5"
                  value={warnRh}
                  onChange={(e) => setWarnRh(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-[#e2e6df] bg-[#f7f8f5] px-2.5 py-2 text-xs"
                />
              </div>
              <div>
                <label htmlFor="rc-safe-t" className="block text-xs font-medium text-[#5b6660]">
                  Safe Temp Max (°C)
                </label>
                <input
                  id="rc-safe-t"
                  type="number"
                  step="0.5"
                  value={safeTemp}
                  onChange={(e) => setSafeTemp(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-[#e2e6df] bg-[#f7f8f5] px-2.5 py-2 text-xs"
                />
              </div>
              <div>
                <label htmlFor="rc-warn-t" className="block text-xs font-medium text-[#5b6660]">
                  Warning Temp (°C)
                </label>
                <input
                  id="rc-warn-t"
                  type="number"
                  step="0.5"
                  value={warnTemp}
                  onChange={(e) => setWarnTemp(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-[#e2e6df] bg-[#f7f8f5] px-2.5 py-2 text-xs"
                />
              </div>
              <div className="sm:col-span-2">
                <label htmlFor="rc-desc" className="block text-xs font-medium text-[#5b6660]">
                  Change Description
                </label>
                <input
                  id="rc-desc"
                  type="text"
                  value={desc}
                  onChange={(e) => setDesc(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-[#e2e6df] bg-[#f7f8f5] px-2.5 py-2 text-xs"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingCfg(null)}
                disabled={saving}
                className="rounded-lg border border-[#e2e6df] px-3 py-1.5 text-xs font-semibold text-[#143326]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-1 rounded-lg bg-[#1b4332] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#143326] disabled:opacity-50"
              >
                {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Save & Bump Version
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// 5. Immutable Audit Logs Section
// ---------------------------------------------------------------------------

export function AdminAuditLogsSection({
  accessToken,
  initialLogs,
  users,
  onError,
}: {
  accessToken: string;
  initialLogs: Record<string, unknown>[];
  users: Record<string, unknown>[];
  onError: (msg: string | null) => void;
}) {
  const [logs, setLogs] = useState<Record<string, unknown>[]>(initialLogs);
  const [search, setSearch] = useState("");
  const [actionFilter, setActionFilter] = useState("");
  const [actorFilter, setActorFilter] = useState("");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [offset, setOffset] = useState(0);
  const limit = 30;
  const [loading, setLoading] = useState(false);

  React.useEffect(() => {
    if (!search && !actionFilter && !actorFilter && !startDate && !endDate && offset === 0) {
      setLogs(initialLogs);
    }
  }, [initialLogs, search, actionFilter, actorFilter, startDate, endDate, offset]);

  const loadLogs = async (
    nextOffset: number,
    overrides?: { q?: string; act?: string; actor?: string; start?: string; end?: string }
  ) => {
    setLoading(true);
    onError(null);
    const qVal = overrides?.q !== undefined ? overrides.q : search;
    const actVal = overrides?.act !== undefined ? overrides.act : actionFilter;
    const actorVal = overrides?.actor !== undefined ? overrides.actor : actorFilter;
    const startVal = overrides?.start !== undefined ? overrides.start : startDate;
    const endVal = overrides?.end !== undefined ? overrides.end : endDate;
    try {
      const data = await fetchAdminAuditLogs(accessToken, {
        search: qVal.trim() || undefined,
        action: actVal.trim() || undefined,
        actorId: actorVal || undefined,
        startDate: startVal || undefined,
        endDate: endVal || undefined,
        limit,
        offset: nextOffset,
      });
      setLogs(data);
      setOffset(nextOffset);
    } catch (err) {
      onError(err instanceof Error ? err.message : "Failed to load audit logs.");
    } finally {
      setLoading(false);
    }
  };

  const reset = async () => {
    setSearch("");
    setActionFilter("");
    setActorFilter("");
    setStartDate("");
    setEndDate("");
    await loadLogs(0, { q: "", act: "", actor: "", start: "", end: "" });
  };

  return (
    <div className="space-y-4">
      <Card
        title="Audit Log Search & Filters"
        subtitle="Append-only security & administrative audit trail; records cannot be modified or deleted from the console"
        action={<ShieldAlert className="h-4 w-4 text-[#2d6a4f]" />}
      >
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-6">
          <div>
            <label htmlFor="audit-search" className="block text-xs font-medium text-[#5b6660]">
              Keyword Search
            </label>
            <input
              id="audit-search"
              name="audit-search"
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="entity, email, details..."
              className="mt-1 w-full rounded-lg border border-[#e2e6df] bg-[#f7f8f5] px-2.5 py-2 text-xs"
            />
          </div>
          <div>
            <label htmlFor="audit-action" className="block text-xs font-medium text-[#5b6660]">
              Action Type
            </label>
            <select
              id="audit-action"
              name="audit-action"
              value={actionFilter}
              onChange={(e) => setActionFilter(e.target.value)}
              className="mt-1 w-full rounded-lg border border-[#e2e6df] bg-[#f7f8f5] px-2.5 py-2 text-xs"
            >
              <option value="">All actions</option>
              <option value="organization_created">organization_created</option>
              <option value="organization_updated">organization_updated</option>
              <option value="organization_deactivated">organization_deactivated</option>
              <option value="org_user_created">org_user_created</option>
              <option value="org_user_updated">org_user_updated</option>
              <option value="user_account_updated">user_account_updated</option>
              <option value="risk_config_updated">risk_config_updated</option>
              <option value="dataset_registered">dataset_registered</option>
              <option value="dataset_validated">dataset_validated</option>
              <option value="model_validated">model_validated</option>
              <option value="model_deployed">model_deployed</option>
              <option value="simulator_config_updated">simulator_config_updated</option>
              <option value="simulation_force_stopped">simulation_force_stopped</option>
            </select>
          </div>
          <div>
            <label htmlFor="audit-actor" className="block text-xs font-medium text-[#5b6660]">
              Actor
            </label>
            <select
              id="audit-actor"
              name="audit-actor"
              value={actorFilter}
              onChange={(e) => setActorFilter(e.target.value)}
              className="mt-1 w-full rounded-lg border border-[#e2e6df] bg-[#f7f8f5] px-2.5 py-2 text-xs"
            >
              <option value="">All actors</option>
              {users.map((u) => (
                <option key={String(u.id)} value={String(u.id)}>
                  {String(u.email)}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="audit-start" className="block text-xs font-medium text-[#5b6660]">
              Start Date
            </label>
            <input
              id="audit-start"
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="mt-1 w-full rounded-lg border border-[#e2e6df] bg-[#f7f8f5] px-2.5 py-2 text-xs"
            />
          </div>
          <div>
            <label htmlFor="audit-end" className="block text-xs font-medium text-[#5b6660]">
              End Date
            </label>
            <input
              id="audit-end"
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="mt-1 w-full rounded-lg border border-[#e2e6df] bg-[#f7f8f5] px-2.5 py-2 text-xs"
            />
          </div>
          <div className="flex items-end gap-2">
            <button
              type="button"
              onClick={() => void loadLogs(0)}
              disabled={loading}
              className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg bg-[#1b4332] px-3 py-2 text-xs font-semibold text-white hover:bg-[#143326] disabled:opacity-60"
            >
              {loading && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Search
            </button>
            <button
              type="button"
              onClick={() => void reset()}
              disabled={loading}
              className="rounded-lg border border-[#e2e6df] bg-white px-2.5 py-2 text-xs font-semibold text-[#143326]"
            >
              Reset
            </button>
          </div>
        </div>
      </Card>

      <Card
        title={`Audit Trail (${logs.length})`}
        subtitle={`Showing entries #${offset + 1}–${offset + logs.length}`}
        action={<FileText className="h-4 w-4 text-[#2d6a4f]" />}
      >
        {logs.length === 0 ? (
          <p className="text-sm text-[#56615b]">No audit log entries match your criteria.</p>
        ) : (
          <>
            <div className="space-y-2.5 md:hidden">
              {logs.map((l) => (
                <div
                  key={String(l.id)}
                  className="rounded-xl border border-[#dfe4dc] bg-[#f6f7f3] p-3 text-xs space-y-1.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="rounded bg-[#e7f3ec] px-2 py-0.5 font-mono text-[11px] font-medium text-[#1b4332]">
                      {String(l.action)}
                    </span>
                    <span className="text-[10px] tabular-nums text-[#56615b]">
                      {l.created_at ? new Date(String(l.created_at)).toLocaleString() : "—"}
                    </span>
                  </div>
                  <p className="font-medium text-[#143326]">
                    {String(l.actor_email || l.actor_id || "System")} ·{" "}
                    <span className="text-[#56615b]">{String(l.actor_role || "—")}</span>
                  </p>
                  <p className="text-[11px] text-[#56615b]">
                    Target: <span className="font-medium text-[#151f1a]">{String(l.entity_type)}</span>
                    {l.entity_id ? ` (${String(l.entity_id).slice(0, 14)})` : ""}
                  </p>
                </div>
              ))}
            </div>
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[#dfe4dc] text-[#56615b]">
                    <th className="py-2 pr-3">Timestamp</th>
                    <th className="py-2 pr-3">Actor</th>
                    <th className="py-2 pr-3">Action</th>
                    <th className="py-2 pr-3">Target Entity</th>
                    <th className="py-2">Metadata</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#dfe4dc]/60">
                  {logs.map((l) => (
                    <tr key={String(l.id)}>
                      <td className="py-2.5 pr-3 whitespace-nowrap tabular-nums text-[#56615b]">
                        {l.created_at ? new Date(String(l.created_at)).toLocaleString() : "—"}
                      </td>
                      <td className="py-2.5 pr-3">
                        <div className="font-medium text-[#143326]">
                          {String(l.actor_email || l.actor_id || "System")}
                        </div>
                        <div className="text-[10px] text-[#56615b]">{String(l.actor_role || "—")}</div>
                      </td>
                      <td className="py-2.5 pr-3">
                        <span className="rounded bg-[#e7f3ec] px-2 py-0.5 font-mono text-[11px] font-medium text-[#1b4332]">
                          {String(l.action)}
                        </span>
                      </td>
                      <td className="py-2.5 pr-3">
                        <span className="font-medium text-[#143326]">{String(l.entity_type)}</span>
                        {l.entity_id ? (
                          <div className="font-mono text-[10px] text-[#56615b]">
                            {String(l.entity_id).slice(0, 14)}
                          </div>
                        ) : null}
                      </td>
                      <td className="py-2.5 font-mono text-[11px] text-[#56615b]">
                        <div className="max-w-md truncate">
                          {l.details_json ? JSON.stringify(l.details_json) : "{}"}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
        <div className="mt-4 flex items-center justify-between border-t border-[#e2e6df] pt-3">
          <p className="text-xs text-[#5b6660]">
            Showing {logs.length === 0 ? 0 : offset + 1}–{offset + logs.length}
          </p>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => void loadLogs(Math.max(0, offset - limit))}
              disabled={loading || offset === 0}
              className="rounded-lg border border-[#e2e6df] px-3 py-1 text-xs font-semibold text-[#143326] disabled:opacity-50"
            >
              Previous
            </button>
            <button
              type="button"
              onClick={() => void loadLogs(offset + limit)}
              disabled={loading || logs.length < limit}
              className="rounded-lg border border-[#e2e6df] px-3 py-1 text-xs font-semibold text-[#143326] disabled:opacity-50"
            >
              Next
            </button>
          </div>
        </div>
      </Card>
    </div>
  );
}
