"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { AlertCircle, Boxes, Loader2, Plus } from "lucide-react";
import { Card } from "@/components/ui/Card";
import { StatusBadge } from "@/components/ui/StatusBadge";
import {
  createGrainBatch,
  fetchGrainBatches,
  fetchStorageUnits,
  readCachedQuery,
  updateGrainBatch,
} from "@/lib/api-client";
import { useAuthProfile } from "@/lib/use-auth-profile";
import { useWorkspaceLoading } from "@/lib/workspace-loading-context";
import type { BatchStatus, GrainBatch, GrainType, StorageUnit } from "@/types/domain";

const GRAIN_TYPES: GrainType[] = [
  "wheat",
  "rice",
  "maize",
  "barley",
  "sorghum",
  "soybean",
  "other",
];

export default function GrainBatchesPage() {
  const { accessToken, loading: authLoading } = useAuthProfile();
  const cachedBatches = accessToken
    ? readCachedQuery<{ items: GrainBatch[]; total: number }>("/api/v1/grain-batches", accessToken)?.items ?? []
    : [];
  const cachedUnits = accessToken
    ? readCachedQuery<{ items: StorageUnit[]; total: number }>(
        "/api/v1/storage-units?include_archived=false",
        accessToken
      )?.items ?? []
    : [];
  const [batches, setBatches] = useState<GrainBatch[]>(cachedBatches);
  const [units, setUnits] = useState<StorageUnit[]>(cachedUnits);
  const [loading, setLoading] = useState(cachedBatches.length === 0 && cachedUnits.length === 0);
  const [error, setError] = useState<string | null>(null);

  useWorkspaceLoading(loading || authLoading);

  const [showForm, setShowForm] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [storageUnitId, setStorageUnitId] = useState(cachedUnits[0]?.id ?? "");
  const [batchCode, setBatchCode] = useState("");
  const [grainType, setGrainType] = useState<GrainType>("wheat");
  const [variety, setVariety] = useState("");
  const [quantityKg, setQuantityKg] = useState("2500");
  const [storageDate, setStorageDate] = useState(
    new Date().toISOString().slice(0, 10)
  );
  const [initialMoisture, setInitialMoisture] = useState("12.5");
  const [notes, setNotes] = useState("");

  const loadData = useCallback(async () => {
    if (!accessToken) return;
    const cBatches = readCachedQuery<{ items: GrainBatch[]; total: number }>(
      "/api/v1/grain-batches",
      accessToken
    );
    const cUnits = readCachedQuery<{ items: StorageUnit[]; total: number }>(
      "/api/v1/storage-units?include_archived=false",
      accessToken
    );
    if (cBatches && cUnits) {
      setBatches(cBatches.items);
      setUnits(cUnits.items);
      setLoading(false);
    } else {
      setLoading(true);
    }
    setError(null);
    try {
      const [batchRes, unitRes] = await Promise.all([
        fetchGrainBatches(accessToken),
        fetchStorageUnits(accessToken, false),
      ]);
      setBatches(batchRes.items);
      setUnits(unitRes.items);
      if (unitRes.items.length > 0 && !storageUnitId) {
        setStorageUnitId(unitRes.items[0].id);
      }
    } catch (err) {
      if (!cBatches || !cUnits) {
        setError(err instanceof Error ? err.message : "Failed to load grain batches.");
      }
    } finally {
      setLoading(false);
    }
  }, [accessToken, storageUnitId]);

  useEffect(() => {
    if (!authLoading && accessToken) {
      void loadData();
    } else if (!authLoading) {
      setLoading(false);
    }
  }, [authLoading, accessToken, loadData]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!accessToken) return;
    setSubmitting(true);
    setError(null);
    try {
      await createGrainBatch(accessToken, {
        storage_unit_id: storageUnitId,
        batch_code: batchCode.trim(),
        grain_type: grainType,
        variety: variety.trim() || undefined,
        quantity_kg: Number(quantityKg),
        storage_date: storageDate,
        initial_moisture_pct: initialMoisture ? Number(initialMoisture) : undefined,
        notes: notes.trim() || undefined,
      });
      setBatchCode("");
      setVariety("");
      setNotes("");
      setShowForm(false);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to register batch.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleStatusChange = async (batchId: string, status: BatchStatus) => {
    if (!accessToken) return;
    setError(null);
    try {
      await updateGrainBatch(accessToken, batchId, { status });
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update batch status.");
    }
  };

  return (
      <div className="mx-auto max-w-6xl space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-xl font-bold text-[#143326]">Grain Batches</h2>
            <p className="text-xs text-[#5b6660]">
              Track grain lots, varieties, initial moisture, and grain-specific safe thresholds
            </p>
          </div>
          <button
            type="button"
            disabled={units.length === 0}
            onClick={() => setShowForm((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#1b4332] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#143326] disabled:opacity-50"
          >
            <Plus className="h-4 w-4" />
            {showForm ? "Cancel" : "Register Batch"}
          </button>
        </div>

        {error && (
          <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-3.5 text-xs text-red-800">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {units.length === 0 && !loading && (
          <Card title="Storage Unit Required First">
            <p className="text-sm text-[#5b6660]">
              Create an active storage unit before registering a grain batch.{" "}
              <Link href="/dashboard/storage" className="font-semibold text-[#1b4332] underline">
                Go to Storage Units
              </Link>
            </p>
          </Card>
        )}

        {showForm && units.length > 0 && (
          <Card title="Register New Grain Batch" subtitle="Links directly to an authorized storage unit">
            <form onSubmit={handleCreate} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <div>
                <label className="mb-1 block text-xs font-medium">Storage Unit *</label>
                <select
                  required
                  value={storageUnitId}
                  onChange={(e) => setStorageUnitId(e.target.value)}
                  className="w-full rounded-lg border border-[#e2e6df] bg-[#f7f8f5] px-3 py-2 text-sm"
                >
                  {units.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name} ({Math.max(0, u.capacity_kg - u.utilized_kg).toLocaleString()} kg free)
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">Batch Code *</label>
                <input
                  type="text"
                  required
                  minLength={2}
                  value={batchCode}
                  onChange={(e) => setBatchCode(e.target.value)}
                  placeholder="WHT-2026-01"
                  className="w-full rounded-lg border border-[#e2e6df] bg-[#f7f8f5] px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">Grain Type *</label>
                <select
                  value={grainType}
                  onChange={(e) => setGrainType(e.target.value as GrainType)}
                  className="w-full rounded-lg border border-[#e2e6df] bg-[#f7f8f5] px-3 py-2 text-sm capitalize"
                >
                  {GRAIN_TYPES.map((g) => (
                    <option key={g} value={g}>
                      {g}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">Variety (optional)</label>
                <input
                  type="text"
                  value={variety}
                  onChange={(e) => setVariety(e.target.value)}
                  placeholder="HD-2967"
                  className="w-full rounded-lg border border-[#e2e6df] bg-[#f7f8f5] px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">Quantity (kg) *</label>
                <input
                  type="number"
                  required
                  min={1}
                  step="any"
                  value={quantityKg}
                  onChange={(e) => setQuantityKg(e.target.value)}
                  className="w-full rounded-lg border border-[#e2e6df] bg-[#f7f8f5] px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">Storage Date *</label>
                <input
                  type="date"
                  required
                  value={storageDate}
                  onChange={(e) => setStorageDate(e.target.value)}
                  className="w-full rounded-lg border border-[#e2e6df] bg-[#f7f8f5] px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">Initial Moisture (%)</label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  step="0.1"
                  value={initialMoisture}
                  onChange={(e) => setInitialMoisture(e.target.value)}
                  className="w-full rounded-lg border border-[#e2e6df] bg-[#f7f8f5] px-3 py-2 text-sm"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-medium">Notes</label>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Harvest source or pre-drying notes"
                  className="w-full rounded-lg border border-[#e2e6df] bg-[#f7f8f5] px-3 py-2 text-sm"
                />
              </div>
              <div className="flex justify-end gap-2 sm:col-span-2 lg:col-span-3">
                <button
                  type="button"
                  onClick={() => setShowForm(false)}
                  className="rounded-lg border border-[#e2e6df] px-4 py-2 text-xs font-medium"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#1b4332] px-4 py-2 text-xs font-semibold text-white hover:bg-[#143326]"
                >
                  {submitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  Save Batch
                </button>
              </div>
            </form>
          </Card>
        )}

        {loading || authLoading ? (
          <Card title="Loading grain batches...">
            <p className="text-sm text-[#5b6660]">Fetching batches and thresholds...</p>
          </Card>
        ) : batches.length === 0 ? (
          <Card title="No Grain Batches Registered">
            <p className="text-sm text-[#5b6660]">
              Register a batch above to begin tracking grain-specific safe thresholds and monitoring history.
            </p>
          </Card>
        ) : (
          <Card title="Registered Grain Batches" subtitle={`${batches.length} total batch(es)`}>
            <div className="space-y-3 md:hidden">
              {batches.map((b) => (
                <div
                  key={b.id}
                  className="rounded-xl border border-[#dfe4dc] bg-[#f6f7f3] p-3.5 text-xs space-y-2.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <Link
                        href={`/dashboard/batches/${b.id}`}
                        className="inline-flex items-center gap-1.5 font-semibold text-[#1b4332] hover:underline"
                      >
                        <Boxes className="h-3.5 w-3.5" />
                        {b.batch_code}
                      </Link>
                      <p className="mt-0.5 text-[11px] text-[#56615b]">
                        {b.storage_unit_name || "—"} · <span className="capitalize">{b.grain_type}</span>
                        {b.variety ? ` (${b.variety})` : ""}
                      </p>
                    </div>
                    {b.risk_thresholds?.safe_moisture_max_pct != null && (
                      <StatusBadge
                        label={`Safe ≤ ${b.risk_thresholds.safe_moisture_max_pct}%`}
                        tone="healthy"
                      />
                    )}
                  </div>
                  <div className="grid grid-cols-2 gap-2 tabular-nums text-[#56615b]">
                    <div>
                      <span className="block text-[10px]">Quantity</span>
                      <span className="font-semibold text-[#151f1a]">{b.quantity_kg.toLocaleString()} kg</span>
                    </div>
                    <div>
                      <span className="block text-[10px]">Initial Moisture</span>
                      <span className="font-semibold text-[#151f1a]">
                        {b.initial_moisture_pct != null ? `${b.initial_moisture_pct}%` : "—"}
                      </span>
                    </div>
                  </div>
                  <select
                    aria-label={`Batch status for ${b.batch_code}`}
                    value={b.status}
                    onChange={(e) =>
                      void handleStatusChange(b.id, e.target.value as BatchStatus)
                    }
                    className="min-h-[38px] w-full rounded-lg border border-[#dfe4dc] bg-white px-2.5 py-1.5 text-xs font-medium"
                  >
                    <option value="active">active</option>
                    <option value="quarantined">quarantined</option>
                    <option value="dispatched">dispatched</option>
                    <option value="archived">archived</option>
                  </select>
                </div>
              ))}
            </div>
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[#dfe4dc] text-[#56615b]">
                    <th className="py-2 pr-3 font-medium">Batch Code</th>
                    <th className="py-2 pr-3 font-medium">Storage Unit</th>
                    <th className="py-2 pr-3 font-medium">Grain</th>
                    <th className="py-2 pr-3 font-medium">Quantity</th>
                    <th className="py-2 pr-3 font-medium">Initial Moisture</th>
                    <th className="py-2 pr-3 font-medium">Safe Moisture Max</th>
                    <th className="py-2 font-medium">Status</th>
                  </tr>
                </thead>
                <tbody className="tabular-nums">
                  {batches.map((b) => (
                    <tr key={b.id} className="border-b border-[#dfe4dc]/60">
                      <td className="py-3 pr-3 font-semibold text-[#1b4332]">
                        <Link
                          href={`/dashboard/batches/${b.id}`}
                          className="inline-flex items-center gap-1 hover:underline"
                        >
                          <Boxes className="h-3.5 w-3.5" />
                          {b.batch_code}
                        </Link>
                      </td>
                      <td className="py-3 pr-3">{b.storage_unit_name || "—"}</td>
                      <td className="py-3 pr-3 capitalize">
                        {b.grain_type}
                        {b.variety ? ` (${b.variety})` : ""}
                      </td>
                      <td className="py-3 pr-3">{b.quantity_kg.toLocaleString()} kg</td>
                      <td className="py-3 pr-3">
                        {b.initial_moisture_pct != null ? `${b.initial_moisture_pct}%` : "—"}
                      </td>
                      <td className="py-3 pr-3">
                        {b.risk_thresholds?.safe_moisture_max_pct != null ? (
                          <StatusBadge
                            label={`≤ ${b.risk_thresholds.safe_moisture_max_pct}%`}
                            tone="healthy"
                          />
                        ) : (
                          "—"
                        )}
                      </td>
                      <td className="py-3">
                        <select
                          aria-label={`Batch status for ${b.batch_code}`}
                          value={b.status}
                          onChange={(e) =>
                            void handleStatusChange(b.id, e.target.value as BatchStatus)
                          }
                          className="rounded-lg border border-[#dfe4dc] bg-[#f6f7f3] px-2 py-1 text-xs"
                        >
                          <option value="active">active</option>
                          <option value="quarantined">quarantined</option>
                          <option value="dispatched">dispatched</option>
                          <option value="archived">archived</option>
                        </select>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        )}
      </div>
  );
}
