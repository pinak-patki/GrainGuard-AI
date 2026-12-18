"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  AlertCircle,
  Download,
  FileSpreadsheet,
  FileText,
  RefreshCw,
} from "lucide-react";
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Card } from "@/components/ui/Card";
import { StatusBadge, type BadgeTone } from "@/components/ui/StatusBadge";
import { EnvironmentalTrendsChart } from "@/components/charts/EnvironmentalTrendsChart";
import {
  downloadAnalyticsReport,
  fetchAnalyticsOverview,
  fetchGrainBatches,
  fetchStorageUnits,
  invalidateQueryCache,
  readCachedQuery,
} from "@/lib/api-client";
import { useAuthProfile } from "@/lib/use-auth-profile";
import { useWorkspaceLoading } from "@/lib/workspace-loading-context";
import type {
  AnalyticsOverview,
  GrainBatch,
  ReadingSource,
  StorageUnit,
} from "@/types/domain";

const RISK_TONE: Record<string, BadgeTone> = {
  Low: "healthy",
  Moderate: "moderate",
  High: "high",
  Critical: "critical",
};

export default function AnalyticsPage() {
  const { accessToken, loading: authLoading } = useAuthProfile();

  const cachedUnits = accessToken
    ? readCachedQuery<{ items: StorageUnit[]; total: number }>(
        "/api/v1/storage-units?include_archived=true",
        accessToken
      )?.items ?? []
    : [];
  const cachedBatches = accessToken
    ? readCachedQuery<{ items: GrainBatch[]; total: number }>("/api/v1/grain-batches", accessToken)
        ?.items ?? []
    : [];
  const cachedOverview = accessToken
    ? readCachedQuery<AnalyticsOverview>("/api/v1/analytics/overview", accessToken)
    : null;

  const [units, setUnits] = useState<StorageUnit[]>(cachedUnits);
  const [batches, setBatches] = useState<GrainBatch[]>(cachedBatches);
  const [overview, setOverview] = useState<AnalyticsOverview | null>(cachedOverview);

  const [unitId, setUnitId] = useState("");
  const [batchId, setBatchId] = useState("");
  const [source, setSource] = useState<ReadingSource | "">("");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");

  const [loading, setLoading] = useState(!cachedOverview);
  const [exporting, setExporting] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useWorkspaceLoading(loading || authLoading);

  const loadAnalytics = useCallback(async () => {
    if (!accessToken) return;
    const hasDefaultCache =
      !unitId &&
      !batchId &&
      !source &&
      !startDate &&
      !endDate &&
      readCachedQuery("/api/v1/analytics/overview", accessToken) !== null;
    if (!hasDefaultCache) setLoading(true);
    setError(null);
    try {
      const [uRes, bRes, ovRes] = await Promise.all([
        fetchStorageUnits(accessToken, true),
        fetchGrainBatches(accessToken),
        fetchAnalyticsOverview(accessToken, {
          storageUnitId: unitId || undefined,
          batchId: batchId || undefined,
          source: (source || undefined) as ReadingSource | undefined,
          startDate: startDate || undefined,
          endDate: endDate || undefined,
        }),
      ]);
      setUnits(uRes.items);
      setBatches(bRes.items);
      setOverview(ovRes);
    } catch (err) {
      if (!hasDefaultCache) {
        setError(err instanceof Error ? err.message : "Failed to load analytics.");
      }
    } finally {
      setLoading(false);
    }
  }, [accessToken, unitId, batchId, source, startDate, endDate]);

  useEffect(() => {
    if (!authLoading && accessToken) {
      void loadAnalytics();
    } else if (!authLoading) {
      setLoading(false);
    }
  }, [authLoading, accessToken, loadAnalytics]);

  const handleExport = async (format: "csv" | "pdf") => {
    if (!accessToken) return;
    setExporting(format);
    setError(null);
    try {
      await downloadAnalyticsReport(accessToken, format, {
        storageUnitId: unitId || undefined,
        batchId: batchId || undefined,
        source: (source || undefined) as ReadingSource | undefined,
        startDate: startDate || undefined,
        endDate: endDate || undefined,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Export failed.");
    } finally {
      setExporting(null);
    }
  };

  const riskChartData = (overview?.time_series || []).map((pt) => ({
    timeLabel: new Date(pt.recorded_at).toLocaleTimeString([], {
      hour: "2-digit",
      minute: "2-digit",
    }),
    fungalPct: pt.fungal_risk_score != null ? Math.round(pt.fungal_risk_score * 100) : null,
    pestPct: pt.pest_risk_score != null ? Math.round(pt.pest_risk_score * 100) : null,
    co2_ppm: pt.co2_ppm,
  }));

  return (
      <div className="mx-auto max-w-6xl space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-xl font-bold text-[#143326]">
              Historical Analytics & Reports
            </h2>
            <p className="text-xs text-[#5b6660]">
              Environmental history, trained ML risk trajectories, unit comparisons, and CSV/PDF export
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={exporting !== null}
              onClick={() => void handleExport("csv")}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#e2e6df] bg-white px-3 py-2 text-xs font-medium hover:bg-[#e9f5ee] disabled:opacity-50"
            >
              <FileSpreadsheet className="h-3.5 w-3.5 text-[#1b4332]" />
              {exporting === "csv" ? "Exporting..." : "Export CSV"}
            </button>
            <button
              type="button"
              disabled={exporting !== null}
              onClick={() => void handleExport("pdf")}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#1b4332] px-3 py-2 text-xs font-semibold text-white hover:bg-[#143326] disabled:opacity-50"
            >
              <FileText className="h-3.5 w-3.5" />
              {exporting === "pdf" ? "Generating PDF..." : "Export PDF"}
            </button>
            <button
              type="button"
              onClick={() => {
                invalidateQueryCache("/api/v1/analytics");
                void loadAnalytics();
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#e2e6df] bg-white px-3 py-2 text-xs font-medium hover:bg-[#f7f8f5]"
            >
              <RefreshCw className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {/* Filters */}
        <Card title="Report & Chart Filters">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <select
              value={unitId}
              onChange={(e) => setUnitId(e.target.value)}
              className="rounded-lg border border-[#e2e6df] bg-[#f7f8f5] px-3 py-2 text-xs"
            >
              <option value="">All Storage Units</option>
              {units.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name}
                </option>
              ))}
            </select>
            <select
              value={batchId}
              onChange={(e) => setBatchId(e.target.value)}
              className="rounded-lg border border-[#e2e6df] bg-[#f7f8f5] px-3 py-2 text-xs"
            >
              <option value="">All Grain Batches</option>
              {batches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.batch_code} ({b.grain_type})
                </option>
              ))}
            </select>
            <select
              value={source}
              onChange={(e) => setSource(e.target.value as ReadingSource | "")}
              className="rounded-lg border border-[#e2e6df] bg-[#f7f8f5] px-3 py-2 text-xs"
            >
              <option value="">All Sources</option>
              <option value="simulated">Simulated</option>
              <option value="manual">Manual</option>
              <option value="iot">IoT</option>
            </select>
            <input
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              aria-label="Start date"
              className="rounded-lg border border-[#e2e6df] bg-[#f7f8f5] px-3 py-2 text-xs"
            />
            <input
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              aria-label="End date"
              className="rounded-lg border border-[#e2e6df] bg-[#f7f8f5] px-3 py-2 text-xs"
            />
          </div>
        </Card>

        {error && (
          <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-3.5 text-xs text-red-800">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {loading || authLoading ? (
          <Card title="Loading analytics...">
            <p className="text-sm text-[#5b6660]">Aggregating readings and ML model assessments...</p>
          </Card>
        ) : overview ? (
          <>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <Card title="Total Readings">
                <p className="text-2xl font-bold text-[#143326]">
                  {overview.summary.total_readings}
                </p>
                <p className="mt-1 text-xs text-[#5b6660]">
                  {overview.summary.simulated_readings} simulated •{" "}
                  {overview.summary.manual_readings} manual
                </p>
              </Card>
              <Card title="ML Assessments & Anomalies">
                <p className="text-2xl font-bold text-[#143326]">
                  {overview.summary.total_assessments}
                </p>
                <p className="mt-1 text-xs text-[#5b6660]">
                  {overview.summary.total_anomalies} anomalies •{" "}
                  {overview.model_versions_used.join(", ") || "ensemble-v1.0.0"}
                </p>
              </Card>
              <Card title="Avg / Max Moisture">
                <p className="text-2xl font-bold text-[#1b4332]">
                  {overview.summary.avg_moisture_pct ?? "—"}%
                </p>
                <p className="mt-1 text-xs text-[#5b6660]">
                  Peak: {overview.summary.max_moisture_pct ?? "—"}%
                </p>
              </Card>
              <Card title="Avg / Max CO2">
                <p className="text-2xl font-bold text-[#143326]">
                  {overview.summary.avg_co2_ppm ?? "—"} ppm
                </p>
                <p className="mt-1 text-xs text-[#5b6660]">
                  Peak: {overview.summary.max_co2_ppm ?? "—"} ppm •{" "}
                  {overview.summary.open_alerts} open alerts
                </p>
              </Card>
            </div>

            <div className="grid gap-6 lg:grid-cols-2">
              <Card
                title="Temperature, Moisture & Humidity History"
                subtitle="Filtered environmental readings"
              >
                <EnvironmentalTrendsChart data={overview.time_series} />
              </Card>

              <Card
                title="ML Risk Score Trajectory (%)"
                subtitle="Fungal & potential pest risk scores computed by deployed models"
              >
                {riskChartData.length === 0 ? (
                  <div className="flex h-64 items-center justify-center rounded-lg border border-dashed border-[#e2e6df] bg-[#f7f8f5] text-sm text-[#5b6660]">
                    No ML assessment timeline available for current filters.
                  </div>
                ) : (
                  <div className="h-72 w-full min-w-0">
                    <ResponsiveContainer width="100%" height={288} minWidth={0}>
                      <LineChart
                        data={riskChartData}
                        margin={{ top: 8, right: 16, left: -12, bottom: 0 }}
                      >
                        <CartesianGrid strokeDasharray="3 3" stroke="#e2e6df" />
                        <XAxis dataKey="timeLabel" tick={{ fontSize: 11, fill: "#5b6660" }} />
                        <YAxis domain={[0, 100]} tick={{ fontSize: 11, fill: "#5b6660" }} />
                        <Tooltip />
                        <Legend wrapperStyle={{ fontSize: "12px" }} />
                        <Line
                          type="monotone"
                          dataKey="fungalPct"
                          name="Fungal Risk (%)"
                          stroke="#ea580c"
                          strokeWidth={2}
                          dot={{ r: 2 }}
                          isAnimationActive={false}
                        />
                        <Line
                          type="monotone"
                          dataKey="pestPct"
                          name="Pest Suitability (%)"
                          stroke="#b45309"
                          strokeWidth={2}
                          dot={{ r: 2 }}
                          isAnimationActive={false}
                        />
                      </LineChart>
                    </ResponsiveContainer>
                  </div>
                )}
              </Card>
            </div>

            <Card
              title="Storage Unit Comparison"
              subtitle="Side-by-side comparison of conditions, ML risk levels, and open alerts"
              action={<Download className="h-4 w-4 text-[#2d6a4f]" />}
            >
              {overview.storage_comparisons.length === 0 ? (
                <p className="text-sm text-[#5b6660]">No storage units to compare.</p>
              ) : (
                <>
                  <div className="space-y-3 md:hidden">
                    {overview.storage_comparisons.map((c) => (
                      <div
                        key={c.storage_unit_id}
                        className="rounded-xl border border-[#dfe4dc] bg-[#f6f7f3] p-3.5 text-xs space-y-2"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <p className="font-semibold text-[#151f1a]">{c.storage_unit_name}</p>
                            <p className="text-[11px] text-[#56615b]">
                              {c.is_hermetic ? "Hermetic" : "Non-hermetic"} ({c.storage_type}) · {c.readings_count} reading(s)
                            </p>
                          </div>
                          <span className="rounded-full bg-white px-2 py-0.5 text-[11px] font-semibold text-[#151f1a]">
                            {c.open_alerts_count} open alerts
                          </span>
                        </div>
                        <div className="grid grid-cols-3 gap-2 tabular-nums">
                          <div>
                            <span className="block text-[10px] text-[#56615b]">Avg Temp</span>
                            <span className="font-semibold">{c.avg_temp_c != null ? `${c.avg_temp_c}°C` : "—"}</span>
                          </div>
                          <div>
                            <span className="block text-[10px] text-[#56615b]">Max Moisture</span>
                            <span className="font-semibold">{c.max_moisture_pct != null ? `${c.max_moisture_pct}%` : "—"}</span>
                          </div>
                          <div>
                            <span className="block text-[10px] text-[#56615b]">Max CO2</span>
                            <span className="font-semibold">{c.max_co2_ppm != null ? `${c.max_co2_ppm} ppm` : "—"}</span>
                          </div>
                        </div>
                        <div className="flex flex-wrap gap-2 pt-1">
                          {c.latest_fungal_risk && (
                            <StatusBadge
                              label={`Fungal: ${c.latest_fungal_risk}`}
                              tone={RISK_TONE[c.latest_fungal_risk] || "neutral"}
                            />
                          )}
                          {c.latest_pest_risk && (
                            <StatusBadge
                              label={`Pest: ${c.latest_pest_risk}`}
                              tone={RISK_TONE[c.latest_pest_risk] || "neutral"}
                            />
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                  <div className="hidden overflow-x-auto md:block">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="border-b border-[#dfe4dc] text-[#56615b]">
                          <th className="py-2 pr-3 font-medium">Storage Unit</th>
                          <th className="py-2 pr-3 font-medium">Type</th>
                          <th className="py-2 pr-3 font-medium">Readings</th>
                          <th className="py-2 pr-3 font-medium">Avg Temp</th>
                          <th className="py-2 pr-3 font-medium">Max Moisture</th>
                          <th className="py-2 pr-3 font-medium">Max CO2</th>
                          <th className="py-2 pr-3 font-medium">Fungal Risk</th>
                          <th className="py-2 pr-3 font-medium">Pest Risk</th>
                          <th className="py-2 font-medium">Open Alerts</th>
                        </tr>
                      </thead>
                      <tbody className="tabular-nums">
                        {overview.storage_comparisons.map((c) => (
                          <tr key={c.storage_unit_id} className="border-b border-[#dfe4dc]/60">
                            <td className="py-2.5 pr-3 font-semibold text-[#151f1a]">
                              {c.storage_unit_name}
                            </td>
                            <td className="py-2.5 pr-3">
                              {c.is_hermetic ? "Hermetic" : "Non-hermetic"} ({c.storage_type})
                            </td>
                            <td className="py-2.5 pr-3">{c.readings_count}</td>
                            <td className="py-2.5 pr-3">
                              {c.avg_temp_c != null ? `${c.avg_temp_c} °C` : "—"}
                            </td>
                            <td className="py-2.5 pr-3">
                              {c.max_moisture_pct != null ? `${c.max_moisture_pct}%` : "—"}
                            </td>
                            <td className="py-2.5 pr-3">
                              {c.max_co2_ppm != null ? `${c.max_co2_ppm} ppm` : "—"}
                            </td>
                            <td className="py-2.5 pr-3">
                              {c.latest_fungal_risk ? (
                                <StatusBadge
                                  label={c.latest_fungal_risk}
                                  tone={RISK_TONE[c.latest_fungal_risk] || "neutral"}
                                />
                              ) : (
                                "—"
                              )}
                            </td>
                            <td className="py-2.5 pr-3">
                              {c.latest_pest_risk ? (
                                <StatusBadge
                                  label={c.latest_pest_risk}
                                  tone={RISK_TONE[c.latest_pest_risk] || "neutral"}
                                />
                              ) : (
                                "—"
                              )}
                            </td>
                            <td className="py-2.5 font-semibold">{c.open_alerts_count}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </>
              )}
            </Card>
          </>
        ) : null}
      </div>
  );
}
