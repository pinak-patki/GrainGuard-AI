"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  AlertCircle,
  Bell,
  Check,
  CheckCheck,
  Eye,
  Lightbulb,
  RefreshCw,
} from "lucide-react";
import { Card } from "@/components/ui/Card";
import { StatusBadge, type BadgeTone } from "@/components/ui/StatusBadge";
import {
  fetchAlertCounts,
  fetchAlerts,
  fetchRecommendations,
  invalidateQueryCache,
  readCachedQuery,
  transitionAlert,
} from "@/lib/api-client";
import { useAuthProfile } from "@/lib/use-auth-profile";
import { useWorkspaceLoading } from "@/lib/workspace-loading-context";
import type {
  AlertCounts,
  AlertRecord,
  AlertStatus,
  ReadingSource,
  RecommendationRecord,
  RiskLevel,
} from "@/types/domain";

const RISK_TONE: Record<RiskLevel, BadgeTone> = {
  Low: "healthy",
  Moderate: "moderate",
  High: "high",
  Critical: "critical",
};

const STATUS_TONE: Record<AlertStatus, BadgeTone> = {
  unread: "critical",
  read: "moderate",
  acknowledged: "high",
  resolved: "healthy",
};

export default function AlertsAndRecommendationsPage() {
  const { accessToken, loading: authLoading } = useAuthProfile();
  const cachedAlerts = accessToken
    ? readCachedQuery<AlertRecord[]>("/api/v1/alerts", accessToken) ?? []
    : [];
  const cachedCounts = accessToken
    ? readCachedQuery<AlertCounts>("/api/v1/alerts/counts", accessToken)
    : null;
  const cachedRecs = accessToken
    ? readCachedQuery<RecommendationRecord[]>("/api/v1/recommendations?limit=25", accessToken) ?? []
    : [];

  const [alerts, setAlerts] = useState<AlertRecord[]>(cachedAlerts);
  const [counts, setCounts] = useState<AlertCounts | null>(cachedCounts);
  const [recommendations, setRecommendations] = useState<RecommendationRecord[]>(cachedRecs);

  const [statusFilter, setStatusFilter] = useState<AlertStatus | "all">("all");
  const [severityFilter, setSeverityFilter] = useState<RiskLevel | "all">("all");
  const [sourceFilter, setSourceFilter] = useState<ReadingSource | "all">("all");

  const [loading, setLoading] = useState(!cachedCounts && cachedAlerts.length === 0);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useWorkspaceLoading(loading || authLoading);

  const loadData = useCallback(async () => {
    if (!accessToken) return;
    const hasCached = readCachedQuery("/api/v1/alerts/counts", accessToken) !== null;
    if (!hasCached) setLoading(true);
    setError(null);
    try {
      const [alertRes, countRes, recRes] = await Promise.all([
        fetchAlerts(accessToken, {
          status: statusFilter === "all" ? undefined : statusFilter,
          severity: severityFilter === "all" ? undefined : severityFilter,
          source: sourceFilter === "all" ? undefined : sourceFilter,
        }),
        fetchAlertCounts(accessToken),
        fetchRecommendations(accessToken, 25),
      ]);
      setAlerts(alertRes);
      setCounts(countRes);
      setRecommendations(recRes);
    } catch (err) {
      if (!hasCached) {
        setError(err instanceof Error ? err.message : "Failed to load alerts.");
      }
    } finally {
      setLoading(false);
    }
  }, [accessToken, statusFilter, severityFilter, sourceFilter]);

  useEffect(() => {
    if (!authLoading && accessToken) {
      void loadData();
    } else if (!authLoading) {
      setLoading(false);
    }
  }, [authLoading, accessToken, loadData]);

  const handleAction = async (
    alertId: string,
    action: "read" | "acknowledge" | "resolve"
  ) => {
    if (!accessToken) return;
    setBusyId(alertId);
    setError(null);
    try {
      await transitionAlert(accessToken, alertId, action);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update alert.");
    } finally {
      setBusyId(null);
    }
  };

  return (
      <div className="mx-auto max-w-6xl space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-xl font-bold text-[#143326]">
              Alerts & Contextual Recommendations
            </h2>
            <p className="text-xs text-[#5b6660]">
              Deduplicated threshold & anomaly alerts paired with explainable inspection guidance
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              invalidateQueryCache("/api/v1/alerts");
              invalidateQueryCache("/api/v1/recommendations");
              void loadData();
            }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#e2e6df] bg-white px-3 py-2 text-xs font-medium hover:bg-[#e9f5ee]"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </button>
        </div>

        {counts && (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Card title="Unread Alerts">
              <p className="text-2xl font-bold text-red-700">{counts.unread}</p>
            </Card>
            <Card title="Acknowledged">
              <p className="text-2xl font-bold text-amber-700">{counts.acknowledged}</p>
            </Card>
            <Card title="Open Critical / High">
              <p className="text-2xl font-bold text-orange-700">
                {counts.critical_open + counts.high_open}
              </p>
            </Card>
            <Card title="Resolved History">
              <p className="text-2xl font-bold text-[#2d6a4f]">{counts.resolved}</p>
            </Card>
          </div>
        )}

        {error && (
          <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-3.5 text-xs text-red-800">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {/* Filters */}
        <Card title="Alert Queue & History" action={<Bell className="h-4 w-4 text-[#2d6a4f]" />}>
          <div className="mb-4 grid grid-cols-1 gap-2.5 sm:flex sm:flex-wrap sm:gap-3">
            <select
              id="alert-status-filter"
              name="alert_status_filter"
              aria-label="Filter alerts by status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as AlertStatus | "all")}
              className="min-h-[40px] rounded-lg border border-[#dfe4dc] bg-[#f6f7f3] px-3 py-2 text-xs sm:min-h-[36px] sm:py-1.5"
            >
              <option value="all">All Statuses</option>
              <option value="unread">Unread</option>
              <option value="read">Read</option>
              <option value="acknowledged">Acknowledged</option>
              <option value="resolved">Resolved</option>
            </select>
            <select
              id="alert-severity-filter"
              name="alert_severity_filter"
              aria-label="Filter alerts by severity"
              value={severityFilter}
              onChange={(e) => setSeverityFilter(e.target.value as RiskLevel | "all")}
              className="rounded-lg border border-[#e2e6df] bg-[#f7f8f5] px-3 py-1.5 text-xs"
            >
              <option value="all">All Severities</option>
              <option value="Critical">Critical</option>
              <option value="High">High</option>
              <option value="Moderate">Moderate</option>
              <option value="Low">Low</option>
            </select>
            <select
              id="alert-source-filter"
              name="alert_source_filter"
              aria-label="Filter alerts by source"
              value={sourceFilter}
              onChange={(e) => setSourceFilter(e.target.value as ReadingSource | "all")}
              className="rounded-lg border border-[#e2e6df] bg-[#f7f8f5] px-3 py-1.5 text-xs"
            >
              <option value="all">All Sources</option>
              <option value="simulated">Simulated</option>
              <option value="manual">Manual</option>
              <option value="iot">IoT</option>
            </select>
          </div>

          {loading || authLoading ? (
            <p className="text-sm text-[#5b6660]">Loading alerts...</p>
          ) : alerts.length === 0 ? (
            <p className="text-sm text-[#5b6660]">
              No alerts match the selected filters.
            </p>
          ) : (
            <div className="space-y-3">
              {alerts.map((alert) => (
                <div
                  key={alert.id}
                  className="rounded-xl border border-[#e2e6df] bg-[#f7f8f5] p-4"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <StatusBadge
                          label={alert.severity}
                          tone={RISK_TONE[alert.severity]}
                        />
                        <StatusBadge
                          label={alert.status}
                          tone={STATUS_TONE[alert.status]}
                        />
                        <StatusBadge
                          label={`source: ${alert.source}`}
                          tone={alert.source === "simulated" ? "moderate" : "healthy"}
                        />
                        <span className="text-[11px] text-[#5b6660]">
                          {new Date(alert.created_at).toLocaleString()}
                        </span>
                      </div>
                      <h3 className="text-sm font-semibold text-[#18221d]">
                        {alert.title}
                      </h3>
                      <p className="text-xs text-[#5b6660]">{alert.message}</p>
                    </div>

                    <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
                      {alert.status === "unread" && (
                        <button
                          type="button"
                          disabled={busyId === alert.id}
                          onClick={() => void handleAction(alert.id, "read")}
                          className="inline-flex min-h-[38px] items-center gap-1 rounded-lg border border-[#dfe4dc] bg-white px-3 py-1.5 text-xs font-medium hover:bg-[#e7f3ec] sm:min-h-[34px]"
                        >
                          <Eye className="h-3.5 w-3.5" />
                          Mark Read
                        </button>
                      )}
                      {(alert.status === "unread" || alert.status === "read") && (
                        <button
                          type="button"
                          disabled={busyId === alert.id}
                          onClick={() => void handleAction(alert.id, "acknowledge")}
                          className="inline-flex min-h-[38px] items-center gap-1 rounded-lg border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-medium text-amber-900 hover:bg-amber-100 sm:min-h-[34px]"
                        >
                          <Check className="h-3.5 w-3.5" />
                          Acknowledge
                        </button>
                      )}
                      {alert.status !== "resolved" && (
                        <button
                          type="button"
                          disabled={busyId === alert.id}
                          onClick={() => void handleAction(alert.id, "resolve")}
                          className="inline-flex min-h-[38px] items-center gap-1 rounded-lg bg-[#1b4332] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#143326] sm:min-h-[34px]"
                        >
                          <CheckCheck className="h-3.5 w-3.5" />
                          Resolve
                        </button>
                      )}
                    </div>
                  </div>

                  {alert.recommendations.length > 0 && (
                    <div className="mt-3 space-y-2 border-t border-[#e2e6df] pt-3">
                      {alert.recommendations.map((rec) => (
                        <div
                          key={rec.id}
                          className="rounded-lg border border-[#b7e4c7] bg-white p-3 text-xs"
                        >
                          <p className="font-semibold text-[#143326]">
                            Recommended: {rec.action_title}
                          </p>
                          <p className="mt-1 text-[#18221d]">{rec.action_details}</p>
                          <p className="mt-1 text-[11px] text-[#5b6660]">
                            <strong>Why:</strong> {rec.rationale}
                          </p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </Card>

        <Card
          title="Recent Contextual Recommendations"
          subtitle="Guidance adapts to grain type, hermetic vs. non-hermetic unit, and sensor anomalies (advisory only)"
          action={<Lightbulb className="h-4 w-4 text-[#2d6a4f]" />}
        >
          {recommendations.length === 0 ? (
            <p className="text-sm text-[#5b6660]">
              No recommendations generated yet. They appear automatically when elevated risk or anomalies trigger alerts.
            </p>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2">
              {recommendations.map((rec) => (
                <div
                  key={rec.id}
                  className="rounded-xl border border-[#e2e6df] bg-[#f7f8f5] p-4 text-xs"
                >
                  <div className="mb-1.5 flex items-center justify-between gap-2">
                    <span className="font-semibold text-[#143326]">
                      {rec.storage_unit_name || "Unit"} • {rec.batch_code || "Batch"}
                    </span>
                    <StatusBadge label={rec.priority} tone={RISK_TONE[rec.priority]} />
                  </div>
                  <p className="font-semibold text-[#18221d]">{rec.action_title}</p>
                  <p className="mt-1 text-[#5b6660]">{rec.action_details}</p>
                  <p className="mt-2 rounded bg-white p-2 text-[11px] text-[#18221d]">
                    <strong>Reason:</strong> {rec.rationale}
                  </p>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>
  );
}
