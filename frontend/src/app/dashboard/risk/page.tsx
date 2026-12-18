"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  AlertTriangle,
  BrainCircuit,
  Info,
  Loader2,
  RefreshCw,
} from "lucide-react";
import { Card } from "@/components/ui/Card";
import { StatusBadge, type BadgeTone } from "@/components/ui/StatusBadge";
import {
  evaluateBatchLatest,
  fetchDeployedModelsReport,
  fetchGrainBatches,
  fetchRiskAssessments,
  invalidateQueryCache,
  readCachedQuery,
} from "@/lib/api-client";
import { useAuthProfile } from "@/lib/use-auth-profile";
import { useWorkspaceLoading } from "@/lib/workspace-loading-context";
import type { GrainBatch, RiskAssessment, RiskLevel } from "@/types/domain";

const RISK_TONE: Record<RiskLevel, BadgeTone> = {
  Low: "healthy",
  Moderate: "moderate",
  High: "high",
  Critical: "critical",
};

export default function RiskAssessmentsPage() {
  const { accessToken, loading: authLoading } = useAuthProfile();
  const cachedRisks = accessToken
    ? readCachedQuery<RiskAssessment[]>("/api/v1/risk-assessments?limit=30", accessToken) ?? []
    : [];
  const cachedBatches = accessToken
    ? readCachedQuery<{ items: GrainBatch[]; total: number }>("/api/v1/grain-batches", accessToken)
        ?.items ?? []
    : [];
  const cachedModels = accessToken
    ? readCachedQuery<{ trained_at_utc?: string; models?: Record<string, unknown>[] }>(
        "/api/v1/risk-assessments/models",
        accessToken
      )
    : null;

  const [assessments, setAssessments] = useState<RiskAssessment[]>(cachedRisks);
  const [batches, setBatches] = useState<GrainBatch[]>(cachedBatches);
  const [modelsReport, setModelsReport] = useState<{
    trained_at_utc?: string;
    models?: Record<string, unknown>[];
  } | null>(cachedModels);
  const [selectedBatchId, setSelectedBatchId] = useState("");
  const [loading, setLoading] = useState(cachedRisks.length === 0 && !cachedModels);
  const [evaluating, setEvaluating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useWorkspaceLoading(loading || authLoading || evaluating);

  const loadData = useCallback(async () => {
    if (!accessToken) return;
    const riskPath = selectedBatchId
      ? `/api/v1/risk-assessments?batch_id=${encodeURIComponent(selectedBatchId)}&limit=30`
      : "/api/v1/risk-assessments?limit=30";
    const hasCached = readCachedQuery(riskPath, accessToken) !== null;
    if (!hasCached) setLoading(true);
    setError(null);
    try {
      const [riskRes, batchRes, modelRes] = await Promise.all([
        fetchRiskAssessments(accessToken, {
          batchId: selectedBatchId || undefined,
          limit: 30,
        }),
        fetchGrainBatches(accessToken),
        fetchDeployedModelsReport(accessToken),
      ]);
      setAssessments(riskRes);
      setBatches(batchRes.items);
      setModelsReport(modelRes);
    } catch (err) {
      if (!hasCached) {
        setError(err instanceof Error ? err.message : "Failed to load risk assessments.");
      }
    } finally {
      setLoading(false);
    }
  }, [accessToken, selectedBatchId]);

  useEffect(() => {
    if (!authLoading && accessToken) {
      void loadData();
    } else if (!authLoading) {
      setLoading(false);
    }
  }, [authLoading, accessToken, loadData]);

  const handleEvaluateLatest = async () => {
    if (!accessToken || !selectedBatchId) return;
    setEvaluating(true);
    setError(null);
    try {
      await evaluateBatchLatest(accessToken, selectedBatchId);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to evaluate latest reading.");
    } finally {
      setEvaluating(false);
    }
  };

  return (
      <div className="mx-auto max-w-6xl space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-xl font-bold text-[#143326]">
              AI/ML Risk Assessments & Anomalies
            </h2>
            <p className="text-xs text-[#5b6660]">
              Explainable fungal-growth & pest-activity indicators trained on USDA open datasets
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              id="risk-batch-filter"
              name="risk_batch_filter"
              aria-label="Filter risk assessments by grain batch"
              value={selectedBatchId}
              onChange={(e) => setSelectedBatchId(e.target.value)}
              className="rounded-lg border border-[#e2e6df] bg-white px-3 py-2 text-xs"
            >
              <option value="">All Grain Batches</option>
              {batches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.batch_code} ({b.grain_type})
                </option>
              ))}
            </select>
            {selectedBatchId && (
              <button
                type="button"
                disabled={evaluating}
                onClick={() => void handleEvaluateLatest()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#1b4332] px-3 py-2 text-xs font-semibold text-white hover:bg-[#143326] disabled:opacity-50"
              >
                {evaluating ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <BrainCircuit className="h-3.5 w-3.5" />
                )}
                Re-Evaluate Latest Reading
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                invalidateQueryCache("/api/v1/risk-assessments");
                void loadData();
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#e2e6df] bg-white px-3 py-2 text-xs font-medium hover:bg-[#e9f5ee]"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Refresh
            </button>
          </div>
        </div>

        <div className="flex items-start gap-2.5 rounded-xl border border-[#b7e4c7] bg-[#e9f5ee] p-3.5 text-xs text-[#143326]">
          <Info className="mt-0.5 h-4 w-4 shrink-0" />
          <p>
            <strong>Scientific Disclaimer:</strong> ML risk scores and thresholds identify
            environmental conditions associated with elevated fungal or pest risk. They are{" "}
            <strong>potential risk indicators only</strong> and never confirm biological
            contamination or active infestation without physical grain inspection.
          </p>
        </div>

        {error && (
          <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-3.5 text-xs text-red-800">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {loading || authLoading ? (
          <Card title="Loading risk assessments...">
            <p className="text-sm text-[#5b6660]">Fetching latest ML inference records...</p>
          </Card>
        ) : error && assessments.length === 0 ? null : assessments.length === 0 ? (
          <Card title="No Risk Assessments Yet">
            <p className="text-sm text-[#5b6660]">
              Assessments run automatically whenever a reading is generated or entered in{" "}
              <Link href="/dashboard/monitoring" className="font-semibold text-[#1b4332] underline">
                Live Monitoring
              </Link>
              .
            </p>
          </Card>
        ) : (
          <div className="space-y-4">
            {assessments.map((a) => (
              <Card
                key={a.id}
                title={`${a.storage_unit_name || "Storage Unit"} — Batch ${a.batch_code || a.batch_id}`}
                subtitle={`${(a.grain_type || "grain").toUpperCase()} • Assessed ${new Date(
                  a.assessed_at
                ).toLocaleString()} • Model: ${a.model_version} (${a.assessment_method})`}
                action={
                  <div className="flex flex-wrap items-center gap-2">
                    {a.reading_source && (
                      <StatusBadge
                        label={`source: ${a.reading_source}`}
                        tone={a.reading_source === "simulated" ? "moderate" : "healthy"}
                      />
                    )}
                    {a.anomaly_detected && (
                      <StatusBadge label="Anomaly Detected" tone="critical" />
                    )}
                  </div>
                }
              >
                <div className="grid gap-4 sm:grid-cols-3">
                  <div className="rounded-lg border border-[#e2e6df] bg-[#f7f8f5] p-3">
                    <p className="text-xs text-[#5b6660]">Fungal Growth Risk</p>
                    <div className="mt-1.5 flex items-center justify-between">
                      <StatusBadge
                        label={a.fungal_risk_level}
                        tone={RISK_TONE[a.fungal_risk_level]}
                      />
                      {a.fungal_risk_score != null && (
                        <span className="font-mono text-xs font-semibold tabular-nums text-[#151f1a]">
                          {(a.fungal_risk_score * 100).toFixed(0)}%
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="rounded-lg border border-[#e2e6df] bg-[#f7f8f5] p-3">
                    <p className="text-xs text-[#5b6660]">
                      Pest Activity Indicator (Potential)
                    </p>
                    <div className="mt-1.5 flex items-center justify-between">
                      <StatusBadge
                        label={a.pest_risk_level}
                        tone={RISK_TONE[a.pest_risk_level]}
                      />
                      {a.pest_risk_score != null && (
                        <span className="font-mono text-xs font-semibold tabular-nums text-[#151f1a]">
                          {(a.pest_risk_score * 100).toFixed(0)}%
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="rounded-lg border border-[#e2e6df] bg-[#f7f8f5] p-3 text-xs">
                    <p className="text-[#5b6660]">Reading Snapshot</p>
                    {a.reading_snapshot ? (
                      <p className="mt-1.5 font-medium text-[#18221d]">
                        {String(a.reading_snapshot.temperature_c)}°C •{" "}
                        {String(a.reading_snapshot.relative_humidity_pct)}% RH •{" "}
                        {String(a.reading_snapshot.grain_moisture_pct)}% MC •{" "}
                        {String(a.reading_snapshot.co2_ppm)} ppm CO2
                      </p>
                    ) : (
                      <p className="mt-1.5 text-[#5b6660]">—</p>
                    )}
                  </div>
                </div>

                {a.contributing_factors_json.length > 0 && (
                  <div className="mt-4 space-y-1.5">
                    <p className="text-xs font-semibold text-[#18221d]">
                      Contributing Factors
                    </p>
                    <ul className="space-y-1 text-xs text-[#5b6660]">
                      {a.contributing_factors_json.map((f, idx) => (
                        <li key={idx} className="flex items-start gap-2">
                          <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-[#2d6a4f]" />
                          <span>{f.explanation}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {a.anomalies.length > 0 && (
                  <div className="mt-4 rounded-lg border border-orange-200 bg-orange-50 p-3">
                    <p className="mb-1 flex items-center gap-1.5 text-xs font-semibold text-orange-900">
                      <AlertTriangle className="h-3.5 w-3.5" />
                      Detected Anomalies ({a.anomalies.length})
                    </p>
                    <ul className="space-y-1 text-xs text-orange-800">
                      {a.anomalies.map((an) => (
                        <li key={an.id}>
                          <strong>{an.anomaly_type}</strong> ({an.severity}) via{" "}
                          <code>{an.detector_name}</code>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </Card>
            ))}
          </div>
        )}

        {modelsReport?.models && (
          <Card
            title="Risk Model Calibration & Performance"
            subtitle={`Last calibrated: ${
              modelsReport.trained_at_utc
                ? new Date(modelsReport.trained_at_utc).toLocaleString()
                : "—"
            }`}
          >
            <div className="grid gap-3 sm:grid-cols-2">
              {modelsReport.models.map((m, i) => {
                const ds = (m.dataset || {}) as Record<string, unknown>;
                const metrics = (m.test_metrics || {}) as Record<string, unknown>;
                return (
                  <div
                    key={i}
                    className="rounded-lg border border-[#e2e6df] bg-[#f7f8f5] p-3 text-xs"
                  >
                    <p className="font-semibold text-[#143326]">
                      {String(m.model_name)} v{String(m.version)} ({String(m.algorithm)})
                    </p>
                    <p className="mt-0.5 text-[#5b6660]">
                      Dataset: {String(ds.name || "—")}
                    </p>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {Object.entries(metrics)
                        .filter(([k]) => k !== "confusion_matrix")
                        .map(([k, v]) => (
                          <span
                            key={k}
                            className="rounded border border-[#dfe4dc] bg-white px-2 py-0.5 font-mono text-[11px] tabular-nums text-[#151f1a]"
                          >
                            {k}: {typeof v === "number" ? Number(v).toFixed(3) : String(v)}
                          </span>
                        ))}
                    </div>
                  </div>
                );
              })}
            </div>
          </Card>
        )}
      </div>
  );
}
