"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { AlertCircle, ArrowLeft, Boxes } from "lucide-react";
import { Card } from "@/components/ui/Card";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { fetchGrainBatches, fetchStorageUnit, readCachedQuery } from "@/lib/api-client";
import { useAuthProfile } from "@/lib/use-auth-profile";
import { useWorkspaceLoading } from "@/lib/workspace-loading-context";
import type { GrainBatch, StorageUnit } from "@/types/domain";

export default function StorageUnitDetailPage() {
  const params = useParams<{ id: string }>();
  const unitId = params?.id;
  const { accessToken, loading: authLoading } = useAuthProfile();

  const cachedUnit =
    accessToken && unitId
      ? readCachedQuery<StorageUnit>(`/api/v1/storage-units/${unitId}`, accessToken)
      : null;
  const cachedBatches =
    accessToken && unitId
      ? readCachedQuery<{ items: GrainBatch[]; total: number }>(
          `/api/v1/grain-batches?storage_unit_id=${encodeURIComponent(unitId)}`,
          accessToken
        )?.items ?? []
      : [];

  const [unit, setUnit] = useState<StorageUnit | null>(cachedUnit);
  const [batches, setBatches] = useState<GrainBatch[]>(cachedBatches);
  const [loading, setLoading] = useState(!cachedUnit);
  const [error, setError] = useState<string | null>(null);

  useWorkspaceLoading(loading || authLoading);

  useEffect(() => {
    if (authLoading || !accessToken || !unitId) return;
    const load = async () => {
      setLoading(true);
      setError(null);
      try {
        const [unitData, batchData] = await Promise.all([
          fetchStorageUnit(accessToken, unitId),
          fetchGrainBatches(accessToken, unitId),
        ]);
        setUnit(unitData);
        setBatches(batchData.items);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to load storage unit.");
      } finally {
        setLoading(false);
      }
    };
    void load();
  }, [authLoading, accessToken, unitId]);

  return (
      <div className="mx-auto max-w-5xl space-y-6">
        <Link
          href="/dashboard/storage"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-[#1b4332] hover:underline"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Storage Units
        </Link>

        {error && (
          <div className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 p-4 text-xs text-red-800">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {loading || authLoading ? (
          <Card title="Loading storage unit...">
            <p className="text-sm text-[#5b6660]">Fetching storage specifications...</p>
          </Card>
        ) : unit ? (
          <>
            <Card
              title={unit.name}
              subtitle={`${unit.storage_type} • ${unit.location || "No location specified"}`}
              action={
                <StatusBadge
                  label={unit.is_hermetic ? "Hermetic" : "Non-hermetic"}
                  tone={unit.is_hermetic ? "healthy" : "neutral"}
                />
              }
            >
              <div className="grid gap-4 sm:grid-cols-4">
                <div className="rounded-lg border border-[#e2e6df] bg-[#f7f8f5] p-3">
                  <p className="text-xs text-[#5b6660]">Status</p>
                  <p className="mt-1 text-sm font-semibold capitalize">{unit.status}</p>
                </div>
                <div className="rounded-lg border border-[#e2e6df] bg-[#f7f8f5] p-3">
                  <p className="text-xs text-[#5b6660]">Capacity</p>
                  <p className="mt-1 text-sm font-semibold">
                    {unit.capacity_kg.toLocaleString()} kg
                  </p>
                </div>
                <div className="rounded-lg border border-[#e2e6df] bg-[#f7f8f5] p-3">
                  <p className="text-xs text-[#5b6660]">Utilized</p>
                  <p className="mt-1 text-sm font-semibold">
                    {unit.utilized_kg.toLocaleString()} kg ({unit.utilization_pct}%)
                  </p>
                </div>
                <div className="rounded-lg border border-[#e2e6df] bg-[#f7f8f5] p-3">
                  <p className="text-xs text-[#5b6660]">Active Batches</p>
                  <p className="mt-1 text-sm font-semibold">{unit.active_batches_count}</p>
                </div>
              </div>
              {unit.notes && (
                <p className="mt-4 text-xs text-[#5b6660]">Notes: {unit.notes}</p>
              )}
            </Card>

            <Card
              title="Linked Grain Batches"
              action={
                <Link
                  href="/dashboard/batches"
                  className="inline-flex items-center gap-1 rounded-lg bg-[#1b4332] px-3 py-1.5 text-xs font-semibold text-white"
                >
                  <Boxes className="h-3.5 w-3.5" />
                  Manage Batches
                </Link>
              }
            >
              {batches.length === 0 ? (
                <p className="text-sm text-[#5b6660]">
                  No grain batches assigned to this storage unit yet.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-[#e2e6df] text-[#5b6660]">
                        <th className="py-2 pr-3 font-medium">Batch Code</th>
                        <th className="py-2 pr-3 font-medium">Grain</th>
                        <th className="py-2 pr-3 font-medium">Quantity</th>
                        <th className="py-2 pr-3 font-medium">Stored Date</th>
                        <th className="py-2 font-medium">Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {batches.map((b) => (
                        <tr key={b.id} className="border-b border-[#e2e6df]/60">
                          <td className="py-2.5 pr-3 font-semibold text-[#1b4332]">
                            <Link href={`/dashboard/batches/${b.id}`} className="hover:underline">
                              {b.batch_code}
                            </Link>
                          </td>
                          <td className="py-2.5 pr-3 capitalize">{b.grain_type}</td>
                          <td className="py-2.5 pr-3">{b.quantity_kg.toLocaleString()} kg</td>
                          <td className="py-2.5 pr-3">{b.storage_date}</td>
                          <td className="py-2.5">
                            <StatusBadge label={b.status} tone="healthy" />
                          </td>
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
