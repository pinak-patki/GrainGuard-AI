"use client";

import React, { useState } from "react";
import { ChevronDown, ChevronUp, Loader2, Thermometer, Warehouse } from "lucide-react";
import { Card } from "@/components/ui/Card";
import { StatusBadge, type BadgeTone } from "@/components/ui/StatusBadge";
import { fetchAdminStorage } from "@/lib/api-client";

interface StorageOversightProps {
  accessToken: string;
  initialStorage: Record<string, unknown>[];
  organizations: Record<string, unknown>[];
  onError: (msg: string | null) => void;
}

function statusToTone(val: string): BadgeTone {
  const s = val.toLowerCase();
  if (s === "active" || s === "low" || s === "healthy") return "healthy";
  if (s === "moderate" || s === "maintenance") return "moderate";
  if (s === "high") return "high";
  if (s === "critical" || s === "quarantined") return "critical";
  return "neutral";
}

export function AdminStorageOversightSection({
  accessToken,
  initialStorage,
  organizations,
  onError,
}: StorageOversightProps) {
  const [units, setUnits] = useState<Record<string, unknown>[]>(initialStorage);
  const [orgFilter, setOrgFilter] = useState("");
  const [typeFilter, setTypeFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [riskFilter, setRiskFilter] = useState("");
  const [offset, setOffset] = useState(0);
  const limit = 25;
  const [loading, setLoading] = useState(false);
  const [expandedUnitId, setExpandedUnitId] = useState<string | null>(null);

  React.useEffect(() => {
    if (!orgFilter && !typeFilter && !statusFilter && !riskFilter && offset === 0) {
      setUnits(initialStorage);
    }
  }, [initialStorage, orgFilter, typeFilter, statusFilter, riskFilter, offset]);

  const loadFiltered = async (
    nextOffset: number,
    overrides?: {
      org?: string;
      type?: string;
      status?: string;
      risk?: string;
    }
  ) => {
    setLoading(true);
    onError(null);
    const orgVal = overrides?.org !== undefined ? overrides.org : orgFilter;
    const typeVal = overrides?.type !== undefined ? overrides.type : typeFilter;
    const statusVal = overrides?.status !== undefined ? overrides.status : statusFilter;
    const riskVal = overrides?.risk !== undefined ? overrides.risk : riskFilter;
    try {
      const data = await fetchAdminStorage(accessToken, {
        organizationId: orgVal || undefined,
        storageType: typeVal || undefined,
        status: statusVal || undefined,
        riskLevel: riskVal || undefined,
        limit,
        offset: nextOffset,
      });
      setUnits(data);
      setOffset(nextOffset);
    } catch (err) {
      onError(err instanceof Error ? err.message : "Failed to load storage oversight.");
    } finally {
      setLoading(false);
    }
  };

  const resetFilters = async () => {
    setOrgFilter("");
    setTypeFilter("");
    setStatusFilter("");
    setRiskFilter("");
    await loadFiltered(0, { org: "", type: "", status: "", risk: "" });
  };

  return (
    <div className="space-y-4">
      <Card
        title="Platform Storage Oversight"
        subtitle="Filter storage units by organization, type, status, or risk level and inspect batches, latest telemetry, and ML risk assessments"
      >
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <div>
            <label htmlFor="storage-org-filter" className="block text-xs font-medium text-[#5b6660]">
              Organization
            </label>
            <select
              id="storage-org-filter"
              name="storage-org-filter"
              aria-label="Filter by organization"
              value={orgFilter}
              onChange={(e) => setOrgFilter(e.target.value)}
              className="mt-1 w-full rounded-lg border border-[#e2e6df] bg-[#f7f8f5] px-2.5 py-2 text-xs text-[#143326]"
            >
              <option value="">All organizations</option>
              {organizations.map((org) => (
                <option key={String(org.id)} value={String(org.id)}>
                  {String(org.name)}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="storage-type-filter" className="block text-xs font-medium text-[#5b6660]">
              Storage Type
            </label>
            <select
              id="storage-type-filter"
              name="storage-type-filter"
              aria-label="Filter by storage type"
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value)}
              className="mt-1 w-full rounded-lg border border-[#e2e6df] bg-[#f7f8f5] px-2.5 py-2 text-xs text-[#143326]"
            >
              <option value="">All types</option>
              <option value="silo">Silo</option>
              <option value="warehouse_bay">Warehouse Bay</option>
              <option value="hermetic_bag">Hermetic Bag</option>
              <option value="cold_storage">Cold Storage</option>
              <option value="bin">Bin</option>
            </select>
          </div>
          <div>
            <label htmlFor="storage-status-filter" className="block text-xs font-medium text-[#5b6660]">
              Unit Status
            </label>
            <select
              id="storage-status-filter"
              name="storage-status-filter"
              aria-label="Filter by unit status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="mt-1 w-full rounded-lg border border-[#e2e6df] bg-[#f7f8f5] px-2.5 py-2 text-xs text-[#143326]"
            >
              <option value="">All statuses</option>
              <option value="active">Active</option>
              <option value="maintenance">Maintenance</option>
              <option value="archived">Archived</option>
            </select>
          </div>
          <div>
            <label htmlFor="storage-risk-filter" className="block text-xs font-medium text-[#5b6660]">
              Latest Risk Level
            </label>
            <select
              id="storage-risk-filter"
              name="storage-risk-filter"
              aria-label="Filter by latest risk level"
              value={riskFilter}
              onChange={(e) => setRiskFilter(e.target.value)}
              className="mt-1 w-full rounded-lg border border-[#e2e6df] bg-[#f7f8f5] px-2.5 py-2 text-xs text-[#143326]"
            >
              <option value="">All risk levels</option>
              <option value="Critical">Critical</option>
              <option value="High">High</option>
              <option value="Moderate">Moderate</option>
              <option value="Low">Low</option>
              <option value="Unassessed">Unassessed</option>
            </select>
          </div>
          <div className="flex items-end gap-2">
            <button
              type="button"
              onClick={() => void loadFiltered(0)}
              disabled={loading}
              className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg bg-[#1b4332] px-3 py-2 text-xs font-semibold text-white hover:bg-[#143326] disabled:opacity-60"
            >
              {loading && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Apply Filters
            </button>
            <button
              type="button"
              onClick={() => void resetFilters()}
              disabled={loading}
              className="rounded-lg border border-[#e2e6df] bg-white px-2.5 py-2 text-xs font-semibold text-[#143326] hover:bg-[#f7f8f5]"
            >
              Reset
            </button>
          </div>
        </div>
      </Card>

      <Card
        title={`Storage Units (${units.length})`}
        subtitle={`Showing records starting at #${offset + 1}. Select any unit to inspect associated batches, latest reading, and risk assessment.`}
      >
        {units.length === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-[#e2e6df] py-8 text-center">
            <Warehouse className="h-7 w-7 text-[#5b6660]" />
            <p className="mt-2 text-sm font-medium text-[#143326]">No storage units match the selected filters</p>
            <p className="text-xs text-[#5b6660]">Adjust your filter selections or reset filters above.</p>
          </div>
        ) : (
          <div className="space-y-3">
            {units.map((u) => {
              const uid = String(u.id);
              const isExpanded = expandedUnitId === uid;
              const batches = Array.isArray(u.batches) ? (u.batches as Record<string, unknown>[]) : [];
              const latestReading = (u.latest_reading as Record<string, unknown> | null) || null;
              const latestAssessment = (u.latest_assessment as Record<string, unknown> | null) || null;
              const riskLabel = String(u.latest_risk_level || "Unassessed");
              const unitStatus = String(u.status || "active");
              const utilPct = Number(u.utilization_pct || 0);
              const usedKg = Number(u.current_utilization_kg || 0);
              const capKg = Number(u.capacity_kg || 0);

              return (
                <div key={uid} className="rounded-xl border border-[#e2e6df] bg-white">
                  <div className="flex flex-col gap-3 p-4 md:flex-row md:items-center md:justify-between">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-semibold text-[#143326]">{String(u.name || "Unit")}</span>
                        <StatusBadge label={unitStatus} tone={statusToTone(unitStatus)} />
                        <StatusBadge label={`Risk: ${riskLabel}`} tone={statusToTone(riskLabel)} />
                        <span className="rounded bg-[#e9f5ee] px-2 py-0.5 text-[11px] font-medium text-[#1b4332]">
                          {u.is_hermetic ? "Hermetic" : "Non-hermetic"}
                        </span>
                      </div>
                      <p className="text-xs text-[#5b6660]">
                        Org: <span className="font-medium text-[#143326]">{String(u.organization_name || "Independent / Unassigned")}</span>{" "}
                        • Type: {String(u.storage_type || "—")} • Batches: {batches.length}
                      </p>
                      <div className="flex items-center gap-3 pt-1 text-xs text-[#5b6660]">
                        <span>
                          Utilization: {usedKg.toLocaleString()} / {capKg.toLocaleString()} kg ({utilPct}%)
                        </span>
                        <div className="h-1.5 w-28 overflow-hidden rounded-full bg-[#e2e6df]">
                          <div
                            className="h-full rounded-full bg-[#2d6a4f]"
                            style={{ width: `${Math.min(100, Math.max(0, utilPct))}%` }}
                          />
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-3">
                      {latestReading && (
                        <div className="rounded-lg bg-[#f7f8f5] px-3 py-1.5 text-right text-xs">
                          <p className="font-medium text-[#143326]">
                            {Number(latestReading.temperature_c ?? 0).toFixed(1)}°C •{" "}
                            {Number(latestReading.grain_moisture_pct ?? 0).toFixed(1)}% M
                          </p>
                          <p className="text-[11px] text-[#5b6660]">
                            Source: {String(latestReading.source || "—")}
                          </p>
                        </div>
                      )}
                      <button
                        type="button"
                        onClick={() => setExpandedUnitId(isExpanded ? null : uid)}
                        className="inline-flex items-center gap-1 rounded-lg border border-[#e2e6df] px-3 py-1.5 text-xs font-semibold text-[#143326] hover:bg-[#f7f8f5]"
                      >
                        {isExpanded ? (
                          <>
                            Hide Details <ChevronUp className="h-3.5 w-3.5" />
                          </>
                        ) : (
                          <>
                            Inspect Details <ChevronDown className="h-3.5 w-3.5" />
                          </>
                        )}
                      </button>
                    </div>
                  </div>

                  {isExpanded && (
                    <div className="space-y-4 border-t border-[#e2e6df] bg-[#f7f8f5] p-4">
                      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                        <div className="rounded-lg border border-[#e2e6df] bg-white p-3">
                          <h4 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-[#5b6660]">
                            <Thermometer className="h-3.5 w-3.5 text-[#2d6a4f]" /> Latest Sensor Reading
                          </h4>
                          {latestReading ? (
                            <dl className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1.5 text-xs">
                              <div>
                                <dt className="text-[#5b6660]">Temperature</dt>
                                <dd className="font-semibold text-[#143326]">
                                  {Number(latestReading.temperature_c ?? 0).toFixed(2)} °C
                                </dd>
                              </div>
                              <div>
                                <dt className="text-[#5b6660]">Relative Humidity</dt>
                                <dd className="font-semibold text-[#143326]">
                                  {Number(latestReading.relative_humidity_pct ?? 0).toFixed(1)} %
                                </dd>
                              </div>
                              <div>
                                <dt className="text-[#5b6660]">Grain Moisture</dt>
                                <dd className="font-semibold text-[#143326]">
                                  {Number(latestReading.grain_moisture_pct ?? 0).toFixed(2)} %
                                </dd>
                              </div>
                              <div>
                                <dt className="text-[#5b6660]">CO2 / O2</dt>
                                <dd className="font-semibold text-[#143326]">
                                  {Number(latestReading.co2_ppm ?? 0).toFixed(0)} ppm
                                  {latestReading.oxygen_pct !== null && latestReading.oxygen_pct !== undefined
                                    ? ` / ${Number(latestReading.oxygen_pct).toFixed(1)}%`
                                    : ""}
                                </dd>
                              </div>
                              <div className="col-span-2 text-[11px] text-[#5b6660]">
                                Recorded: {new Date(String(latestReading.recorded_at)).toLocaleString()} • Source:{" "}
                                <span className="font-medium text-[#143326]">{String(latestReading.source)}</span>
                              </div>
                            </dl>
                          ) : (
                            <p className="mt-2 text-xs text-[#5b6660]">No readings recorded for this unit yet.</p>
                          )}
                        </div>

                        <div className="rounded-lg border border-[#e2e6df] bg-white p-3">
                          <h4 className="text-xs font-semibold uppercase tracking-wide text-[#5b6660]">
                            Latest ML Risk Assessment
                          </h4>
                          {latestAssessment ? (
                            <dl className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1.5 text-xs">
                              <div>
                                <dt className="text-[#5b6660]">Fungal Risk</dt>
                                <dd className="mt-0.5 flex items-center gap-1.5 font-semibold">
                                  <StatusBadge
                                    label={String(latestAssessment.fungal_risk_level || "Low")}
                                    tone={statusToTone(String(latestAssessment.fungal_risk_level || "Low"))}
                                  />
                                  <span>({Number(latestAssessment.fungal_risk_score ?? 0).toFixed(2)})</span>
                                </dd>
                              </div>
                              <div>
                                <dt className="text-[#5b6660]">Pest Risk</dt>
                                <dd className="mt-0.5 flex items-center gap-1.5 font-semibold">
                                  <StatusBadge
                                    label={String(latestAssessment.pest_risk_level || "Low")}
                                    tone={statusToTone(String(latestAssessment.pest_risk_level || "Low"))}
                                  />
                                  <span>({Number(latestAssessment.pest_risk_score ?? 0).toFixed(2)})</span>
                                </dd>
                              </div>
                              <div>
                                <dt className="text-[#5b6660]">Anomaly Detected</dt>
                                <dd className="font-semibold text-[#143326]">
                                  {latestAssessment.anomaly_detected ? "Yes" : "No"}
                                </dd>
                              </div>
                              <div>
                                <dt className="text-[#5b6660]">Model & Method</dt>
                                <dd className="font-mono text-[11px] text-[#143326]">
                                  {String(latestAssessment.model_version || "N/A")} ({String(latestAssessment.assessment_method || "—")})
                                </dd>
                              </div>
                              <div className="col-span-2 text-[11px] text-[#5b6660]">
                                Assessed: {new Date(String(latestAssessment.assessed_at)).toLocaleString()}
                              </div>
                            </dl>
                          ) : (
                            <p className="mt-2 text-xs text-[#5b6660]">No risk assessments recorded yet.</p>
                          )}
                        </div>
                      </div>

                      <div className="rounded-lg border border-[#e2e6df] bg-white p-3">
                        <h4 className="text-xs font-semibold uppercase tracking-wide text-[#5b6660]">
                          Associated Grain Batches ({batches.length})
                        </h4>
                        {batches.length === 0 ? (
                          <p className="mt-2 text-xs text-[#5b6660]">No grain batches registered in this unit.</p>
                        ) : (
                          <div className="mt-2 overflow-x-auto">
                            <table className="w-full text-left text-xs">
                              <thead>
                                <tr className="border-b border-[#e2e6df] text-[#5b6660]">
                                  <th className="py-1.5 pr-3">Batch Code</th>
                                  <th className="py-1.5 pr-3">Grain Type</th>
                                  <th className="py-1.5 pr-3">Quantity (kg)</th>
                                  <th className="py-1.5 pr-3">Initial Moisture</th>
                                  <th className="py-1.5 pr-3">Safe Max Moisture</th>
                                  <th className="py-1.5">Status</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-[#e2e6df]/60">
                                {batches.map((b) => {
                                  const bStatus = String(b.status || "active");
                                  return (
                                    <tr key={String(b.id)}>
                                      <td className="py-1.5 pr-3 font-medium text-[#143326]">{String(b.batch_code)}</td>
                                      <td className="py-1.5 pr-3 capitalize">{String(b.grain_type)}</td>
                                      <td className="py-1.5 pr-3">{Number(b.quantity_kg || 0).toLocaleString()}</td>
                                      <td className="py-1.5 pr-3">{Number(b.initial_moisture_pct || 0).toFixed(1)}%</td>
                                      <td className="py-1.5 pr-3 font-medium text-[#2d6a4f]">
                                        {Number(b.safe_moisture_max_pct || 13.0).toFixed(1)}%
                                      </td>
                                      <td className="py-1.5">
                                        <StatusBadge label={bStatus} tone={statusToTone(bStatus)} />
                                      </td>
                                    </tr>
                                  );
                                })}
                              </tbody>
                            </table>
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        <div className="mt-4 flex items-center justify-between border-t border-[#e2e6df] pt-3">
          <p className="text-xs text-[#5b6660]">
            Showing {units.length === 0 ? 0 : offset + 1}–{offset + units.length}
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
              disabled={loading || units.length < limit}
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
