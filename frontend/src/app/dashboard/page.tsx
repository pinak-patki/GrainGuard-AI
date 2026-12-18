"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  AlertTriangle,
  Boxes,
  CheckCircle2,
  Plus,
  RefreshCw,
  Warehouse,
} from "lucide-react";
import { Card } from "@/components/ui/Card";
import { StatusBadge, type BadgeTone } from "@/components/ui/StatusBadge";
import { EnvironmentalTrendsChart } from "@/components/charts/EnvironmentalTrendsChart";
import { RiskDistributionChart } from "@/components/charts/RiskDistributionChart";
import { fetchDashboardSummary, invalidateQueryCache, readCachedQuery } from "@/lib/api-client";
import { useAuthProfile } from "@/lib/use-auth-profile";
import { useWorkspaceLoading } from "@/lib/workspace-loading-context";
import type { DashboardSummary } from "@/types/domain";

const RISK_TONE: Record<string, BadgeTone> = {
  Low: "healthy",
  Moderate: "moderate",
  High: "high",
  Critical: "critical",
};

export default function DashboardPage() {
  const { profile, accessToken, loading: authLoading, error: authError } = useAuthProfile();
  const initialSummary = accessToken
    ? readCachedQuery<DashboardSummary>("/api/v1/dashboard/summary", accessToken)
    : null;
  const [summary, setSummary] = useState<DashboardSummary | null>(initialSummary);
  const [loading, setLoading] = useState(!initialSummary);
  const [error, setError] = useState<string | null>(null);

  useWorkspaceLoading(loading || authLoading);

  const loadDashboard = useCallback(async (background = false) => {
    if (!accessToken) {
      setLoading(false);
      return;
    }
    const cached = readCachedQuery<DashboardSummary>("/api/v1/dashboard/summary", accessToken);
    if (cached && !background) {
      setSummary(cached);
      setLoading(false);
    } else if (!cached) {
      setLoading(true);
    }
    setError(null);
    try {
      const data = await fetchDashboardSummary(accessToken);
      setSummary(data);
    } catch (err) {
      if (!cached) {
        setError(err instanceof Error ? err.message : "Failed to load dashboard data.");
      }
    } finally {
      setLoading(false);
    }
  }, [accessToken]);

  useEffect(() => {
    if (!authLoading && accessToken) {
      void loadDashboard(false);
    } else if (!authLoading && !accessToken) {
      setLoading(false);
    }
  }, [authLoading, accessToken, loadDashboard]);

  return (
      <div className="mx-auto max-w-6xl space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-xl font-bold text-[#143326]">
              Operations Dashboard
            </h2>
            <p className="text-xs text-[#56615b]">
              Active storage health and telemetry for{" "}
              {profile?.full_name || profile?.email || "your storage network"}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/dashboard/storage"
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[#dfe4dc] bg-white px-3 py-2 text-xs font-medium text-[#151f1a] hover:bg-[#e7f3ec]"
            >
              <Plus className="h-3.5 w-3.5" />
              Manage Storage
            </Link>
            <Link
              href="/dashboard/batches"
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-[#1b4332] px-3 py-2 text-xs font-semibold text-white hover:bg-[#143326]"
            >
              <Plus className="h-3.5 w-3.5" />
              Register Batch
            </Link>
            <button
              type="button"
              onClick={() => {
                invalidateQueryCache("/api/v1/dashboard");
                void loadDashboard(true);
              }}
              disabled={loading}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[#dfe4dc] bg-white px-3 py-2 text-xs font-medium text-[#151f1a] hover:bg-[#f6f7f3] disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
              Refresh
            </button>
          </div>
        </div>

        {(authError || error) && (
          <div className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{authError || error}</span>
          </div>
        )}

        {loading || authLoading ? (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {[1, 2, 3, 4].map((idx) => (
              <div
                key={idx}
                className="h-28 animate-pulse rounded-xl border border-[#e2e6df] bg-white p-5"
              />
            ))}
          </div>
        ) : summary ? (
          <>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <Card
                title="Storage Units"
                action={<Warehouse className="h-4 w-4 text-[#2d6a4f]" />}
              >
                <p className="text-3xl font-bold text-[#143326]">
                  {summary.total_storage_units}
                </p>
                <p className="mt-1 text-xs text-[#5b6660]">
                  {summary.healthy_storage_units} healthy •{" "}
                  {summary.attention_storage_units} attention
                </p>
              </Card>

              <Card
                title="Grain Batches"
                action={<Boxes className="h-4 w-4 text-[#2d6a4f]" />}
              >
                <p className="text-3xl font-bold text-[#143326]">
                  {summary.total_grain_batches}
                </p>
                <p className="mt-1 text-xs text-[#5b6660]">Active & tracked batches</p>
              </Card>

              <Card
                title="Healthy Units"
                action={<CheckCircle2 className="h-4 w-4 text-[#2d6a4f]" />}
              >
                <p className="text-3xl font-bold text-[#2d6a4f]">
                  {summary.healthy_storage_units}
                </p>
                <p className="mt-1 text-xs text-[#5b6660]">
                  Within baseline safe thresholds
                </p>
              </Card>

              <Card
                title="High-Risk & Alerts"
                action={<AlertTriangle className="h-4 w-4 text-orange-600" />}
              >
                <p className="text-3xl font-bold text-orange-700">
                  {summary.high_risk_storage_units}
                </p>
                <p className="mt-1 text-xs text-[#5b6660]">
                  {summary.open_alerts_count} open alerts
                </p>
              </Card>
            </div>

            {(summary.total_storage_units === 0 ||
              summary.total_grain_batches === 0 ||
              summary.latest_readings.length === 0) && (
              <Card
                title="Quick Start Workflow"
                subtitle="Complete these steps to start monitoring your grain storage"
              >
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  <Link
                    href="/dashboard/storage"
                    className={`rounded-lg border p-3 text-xs transition ${
                      summary.total_storage_units > 0
                        ? "border-[#b7e4c7] bg-[#e9f5ee] text-[#143326]"
                        : "border-[#1b4332] bg-white hover:bg-[#e9f5ee]"
                    }`}
                  >
                    <p className="font-semibold">1. Add Storage Unit</p>
                    <p className="mt-1 text-[#5b6660]">
                      {summary.total_storage_units > 0
                        ? `${summary.total_storage_units} unit(s) ready`
                        : "Create silo, bay, or hermetic bag"}
                    </p>
                  </Link>
                  <Link
                    href="/dashboard/batches"
                    className={`rounded-lg border p-3 text-xs transition ${
                      summary.total_grain_batches > 0
                        ? "border-[#b7e4c7] bg-[#e9f5ee] text-[#143326]"
                        : "border-[#e2e6df] bg-white hover:bg-[#e9f5ee]"
                    }`}
                  >
                    <p className="font-semibold">2. Register Grain Batch</p>
                    <p className="mt-1 text-[#5b6660]">
                      {summary.total_grain_batches > 0
                        ? `${summary.total_grain_batches} batch(es) active`
                        : "Link wheat, rice, or maize lot"}
                    </p>
                  </Link>
                  <Link
                    href="/dashboard/monitoring"
                    className="rounded-lg border border-[#e2e6df] bg-white p-3 text-xs transition hover:bg-[#e9f5ee]"
                  >
                    <p className="font-semibold">3. Run Simulator / Manual Entry</p>
                    <p className="mt-1 text-[#5b6660]">
                      Generate synthetic scenarios or log sensor checks
                    </p>
                  </Link>
                  <Link
                    href="/dashboard/risk"
                    className="rounded-lg border border-[#e2e6df] bg-white p-3 text-xs transition hover:bg-[#e9f5ee]"
                  >
                    <p className="font-semibold">4. Review Risk & Alerts</p>
                    <p className="mt-1 text-[#5b6660]">
                      Inspect ML predictions & recommendations
                    </p>
                  </Link>
                </div>
              </Card>
            )}

            <div className="grid gap-6 lg:grid-cols-3">
              <Card
                title="Temperature, Moisture & Humidity Trends"
                subtitle="Historical readings across active storage units"
                className="lg:col-span-2"
              >
                <EnvironmentalTrendsChart data={summary.environmental_trends} />
              </Card>

              <Card
                title="Batch Risk Distribution"
                subtitle="Latest risk category per active batch"
              >
                <RiskDistributionChart data={summary.risk_distribution} />
              </Card>
            </div>

            <div className="grid gap-6 lg:grid-cols-2">
              <Card title="Latest Sensor Readings" subtitle="Distinguishes simulated, manual, and IoT telemetry">
                {summary.latest_readings.length === 0 ? (
                  <div className="flex flex-col items-start gap-2 rounded-xl border border-dashed border-[#dfe4dc] bg-[#f6f7f3] p-4">
                    <p className="text-sm text-[#56615b]">
                      No sensor readings recorded yet. Log a manual measurement or run monitoring to view telemetry here.
                    </p>
                    <Link
                      href="/dashboard/monitoring"
                      className="text-xs font-semibold text-[#1b4332] hover:underline"
                    >
                      Open Live Monitoring →
                    </Link>
                  </div>
                ) : (
                  <>
                    <div className="space-y-2.5 md:hidden">
                      {summary.latest_readings.map((r) => (
                        <div
                          key={r.id}
                          className="rounded-xl border border-[#dfe4dc] bg-[#f6f7f3] p-3 text-xs"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-semibold text-[#151f1a]">
                              {r.storage_unit_name} ({r.batch_code})
                            </span>
                            <StatusBadge
                              label={r.source}
                              tone={r.source === "simulated" ? "moderate" : "healthy"}
                            />
                          </div>
                          <div className="mt-2 grid grid-cols-3 gap-2 tabular-nums text-[#56615b]">
                            <div>
                              <span className="block text-[10px]">Temp</span>
                              <span className="font-semibold text-[#151f1a]">{r.temperature_c} °C</span>
                            </div>
                            <div>
                              <span className="block text-[10px]">Moisture</span>
                              <span className="font-semibold text-[#151f1a]">{r.grain_moisture_pct}%</span>
                            </div>
                            <div>
                              <span className="block text-[10px]">CO2</span>
                              <span className="font-semibold text-[#151f1a]">{r.co2_ppm} ppm</span>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                    <div className="hidden overflow-x-auto md:block">
                      <table className="w-full text-left text-xs">
                        <thead>
                          <tr className="border-b border-[#dfe4dc] text-[#56615b]">
                            <th className="py-2 pr-3 font-medium">Unit / Batch</th>
                            <th className="py-2 pr-3 font-medium">Source</th>
                            <th className="py-2 pr-3 font-medium">Temp</th>
                            <th className="py-2 pr-3 font-medium">Moisture</th>
                            <th className="py-2 font-medium">CO2</th>
                          </tr>
                        </thead>
                        <tbody className="tabular-nums">
                          {summary.latest_readings.map((r) => (
                            <tr key={r.id} className="border-b border-[#dfe4dc]/60">
                              <td className="py-2.5 pr-3 font-medium">
                                {r.storage_unit_name} ({r.batch_code})
                              </td>
                              <td className="py-2.5 pr-3">
                                <StatusBadge
                                  label={r.source}
                                  tone={r.source === "simulated" ? "moderate" : "healthy"}
                                />
                              </td>
                              <td className="py-2.5 pr-3">{r.temperature_c} °C</td>
                              <td className="py-2.5 pr-3">{r.grain_moisture_pct}%</td>
                              <td className="py-2.5">{r.co2_ppm} ppm</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </>
                )}
              </Card>

              <div className="space-y-6">
                <Card title="Recent Alerts" subtitle="Threshold & anomaly notifications">
                  {summary.recent_alerts.length === 0 ? (
                    <p className="text-sm text-[#5b6660]">No alerts triggered.</p>
                  ) : (
                    <ul className="space-y-2.5">
                      {summary.recent_alerts.map((alert) => (
                        <li
                          key={alert.id}
                          className="flex items-start justify-between gap-3 rounded-lg border border-[#e2e6df] bg-[#f7f8f5] p-3"
                        >
                          <div>
                            <p className="text-xs font-semibold text-[#18221d]">
                              {alert.title}
                            </p>
                            <p className="mt-0.5 text-xs text-[#5b6660]">{alert.message}</p>
                          </div>
                          <StatusBadge
                            label={alert.severity}
                            tone={RISK_TONE[alert.severity] || "neutral"}
                          />
                        </li>
                      ))}
                    </ul>
                  )}
                </Card>

                <Card title="Recent System Activity" subtitle="Latest storage & batch events">
                  {summary.recent_activity.length === 0 ? (
                    <p className="text-sm text-[#5b6660]">No recent activity recorded.</p>
                  ) : (
                    <ul className="space-y-2.5">
                      {summary.recent_activity.map((act) => (
                        <li
                          key={act.id}
                          className="flex items-center justify-between gap-3 border-b border-[#e2e6df]/60 pb-2 text-xs last:border-b-0"
                        >
                          <div>
                            <p className="font-medium text-[#18221d]">{act.title}</p>
                            <p className="text-[#5b6660]">{act.subtitle}</p>
                          </div>
                          <span className="shrink-0 text-[11px] text-[#5b6660]">
                            {new Date(act.timestamp).toLocaleDateString()}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </Card>
              </div>
            </div>
          </>
        ) : null}
      </div>
  );
}
