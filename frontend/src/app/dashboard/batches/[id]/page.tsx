"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { AlertCircle, ArrowLeft } from "lucide-react";
import { Card } from "@/components/ui/Card";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { fetchBatchHistory, readCachedQuery } from "@/lib/api-client";
import { useAuthProfile } from "@/lib/use-auth-profile";
import { useWorkspaceLoading } from "@/lib/workspace-loading-context";
import type { BatchHistory } from "@/types/domain";

export default function BatchDetailPage() {
  const params = useParams<{ id: string }>();
  const batchId = params?.id;
  const { accessToken, loading: authLoading } = useAuthProfile();

  const cachedHistory =
    accessToken && batchId
      ? readCachedQuery<BatchHistory>(`/api/v1/grain-batches/${batchId}/history`, accessToken)
      : null;

  const [history, setHistory] = useState<BatchHistory | null>(cachedHistory);
  const [loading, setLoading] = useState(!cachedHistory);
  const [error, setError] = useState<string | null>(null);

  useWorkspaceLoading(loading || authLoading);

  useEffect(() => {
    if (authLoading || !accessToken || !batchId) return;
    const load = async () => {
      setLoading(true);
      setError(null);
      try {
        const data = await fetchBatchHistory(accessToken, batchId);
        setHistory(data);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to load batch history.");
      } finally {
        setLoading(false);
      }
    };
    void load();
  }, [authLoading, accessToken, batchId]);

  return (
      <div className="mx-auto max-w-5xl space-y-6">
        <Link
          href="/dashboard/batches"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-[#1b4332] hover:underline"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Grain Batches
        </Link>

        {error && (
          <div className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 p-4 text-xs text-red-800">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {loading || authLoading ? (
          <Card title="Loading batch history...">
            <p className="text-sm text-[#5b6660]">Fetching monitoring history...</p>
          </Card>
        ) : history ? (
          <>
            <Card
              title={`Batch ${history.batch.batch_code}`}
              subtitle={`${history.batch.grain_type.toUpperCase()} • ${
                history.batch.storage_unit_name || "Storage Unit"
              }`}
              action={<StatusBadge label={history.batch.status} tone="healthy" />}
            >
              <div className="grid gap-4 sm:grid-cols-4">
                <div className="rounded-lg border border-[#e2e6df] bg-[#f7f8f5] p-3">
                  <p className="text-xs text-[#5b6660]">Quantity</p>
                  <p className="mt-1 text-sm font-semibold">
                    {history.batch.quantity_kg.toLocaleString()} kg
                  </p>
                </div>
                <div className="rounded-lg border border-[#e2e6df] bg-[#f7f8f5] p-3">
                  <p className="text-xs text-[#5b6660]">Storage Date</p>
                  <p className="mt-1 text-sm font-semibold">{history.batch.storage_date}</p>
                </div>
                <div className="rounded-lg border border-[#e2e6df] bg-[#f7f8f5] p-3">
                  <p className="text-xs text-[#5b6660]">Initial Moisture</p>
                  <p className="mt-1 text-sm font-semibold">
                    {history.batch.initial_moisture_pct != null
                      ? `${history.batch.initial_moisture_pct}%`
                      : "Not recorded"}
                  </p>
                </div>
                <div className="rounded-lg border border-[#e2e6df] bg-[#f7f8f5] p-3">
                  <p className="text-xs text-[#5b6660]">Safe Moisture Limit</p>
                  <p className="mt-1 text-sm font-semibold text-[#1b4332]">
                    {history.batch.risk_thresholds?.safe_moisture_max_pct != null
                      ? `≤ ${history.batch.risk_thresholds.safe_moisture_max_pct}%`
                      : "Default"}
                  </p>
                </div>
              </div>
            </Card>

            <Card
              title="Monitoring History"
              subtitle={`${history.readings.length} readings • ${history.assessments.length} assessments • ${history.alerts.length} alerts`}
            >
              {history.readings.length === 0 ? (
                <p className="text-sm text-[#5b6660]">
                  No sensor or manual readings recorded for this batch yet.{" "}
                  <Link href="/dashboard/monitoring" className="font-semibold text-[#1b4332] underline">
                    Open Live Monitoring
                  </Link>{" "}
                  to run a simulation or submit a manual measurement.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-[#e2e6df] text-[#5b6660]">
                        <th className="py-2 pr-3 font-medium">Recorded</th>
                        <th className="py-2 pr-3 font-medium">Source</th>
                        <th className="py-2 pr-3 font-medium">Temp</th>
                        <th className="py-2 pr-3 font-medium">RH</th>
                        <th className="py-2 pr-3 font-medium">Moisture</th>
                        <th className="py-2 font-medium">CO2</th>
                      </tr>
                    </thead>
                    <tbody>
                      {history.readings.slice(0, 25).map((r, idx) => (
                        <tr key={String(r.id || idx)} className="border-b border-[#e2e6df]/60">
                          <td className="py-2 pr-3 text-[#5b6660]">
                            {new Date(String(r.recorded_at)).toLocaleString()}
                          </td>
                          <td className="py-2 pr-3">
                            <StatusBadge
                              label={String(r.source)}
                              tone={r.source === "simulated" ? "moderate" : "healthy"}
                            />
                          </td>
                          <td className="py-2 pr-3">{String(r.temperature_c)} °C</td>
                          <td className="py-2 pr-3">{String(r.relative_humidity_pct)}%</td>
                          <td className="py-2 pr-3">{String(r.grain_moisture_pct)}%</td>
                          <td className="py-2">{String(r.co2_ppm)} ppm</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Card>
          </>
        ) : null}
      </div>
  );
}
