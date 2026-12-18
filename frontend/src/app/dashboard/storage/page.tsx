"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  Archive,
  Edit3,
  Loader2,
  MapPin,
  Plus,
  ShieldCheck,
  Warehouse,
} from "lucide-react";
import { Card } from "@/components/ui/Card";
import { StatusBadge, type BadgeTone } from "@/components/ui/StatusBadge";
import {
  archiveStorageUnit,
  createStorageUnit,
  fetchStorageUnits,
  readCachedQuery,
  updateStorageUnit,
} from "@/lib/api-client";
import { useAuthProfile } from "@/lib/use-auth-profile";
import { useWorkspaceLoading } from "@/lib/workspace-loading-context";
import type { StorageStatus, StorageType, StorageUnit } from "@/types/domain";

const STORAGE_TYPE_LABELS: Record<StorageType, string> = {
  silo: "Metal / Concrete Silo",
  warehouse_bay: "Warehouse Bay",
  hermetic_bag: "Hermetic Bag Stack",
  bin: "Storage Bin",
  other: "Other",
};

const RISK_TONE: Record<string, BadgeTone> = {
  Low: "healthy",
  Moderate: "moderate",
  High: "high",
  Critical: "critical",
};

export default function StorageUnitsPage() {
  const { accessToken, loading: authLoading } = useAuthProfile();
  const [showArchived, setShowArchived] = useState(false);
  const initialUnits = accessToken
    ? readCachedQuery<{ items: StorageUnit[]; total: number }>(
        "/api/v1/storage-units?include_archived=false",
        accessToken
      )?.items ?? []
    : [];
  const [units, setUnits] = useState<StorageUnit[]>(initialUnits);
  const [loading, setLoading] = useState(initialUnits.length === 0);
  const [error, setError] = useState<string | null>(null);

  useWorkspaceLoading(loading || authLoading);

  const [showForm, setShowForm] = useState(false);
  const [editingUnit, setEditingUnit] = useState<StorageUnit | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [storageType, setStorageType] = useState<StorageType>("silo");
  const [isHermetic, setIsHermetic] = useState(true);
  const [capacityKg, setCapacityKg] = useState("10000");
  const [location, setLocation] = useState("");
  const [status, setStatus] = useState<StorageStatus>("active");
  const [notes, setNotes] = useState("");

  const loadUnits = useCallback(async () => {
    if (!accessToken) return;
    const cached = readCachedQuery<{ items: StorageUnit[]; total: number }>(
      `/api/v1/storage-units?include_archived=${showArchived}`,
      accessToken
    );
    if (cached) {
      setUnits(cached.items);
      setLoading(false);
    } else {
      setLoading(true);
    }
    setError(null);
    try {
      const res = await fetchStorageUnits(accessToken, showArchived);
      setUnits(res.items);
    } catch (err) {
      if (!cached) {
        setError(err instanceof Error ? err.message : "Failed to load storage units.");
      }
    } finally {
      setLoading(false);
    }
  }, [accessToken, showArchived]);

  useEffect(() => {
    if (!authLoading && accessToken) {
      void loadUnits();
    } else if (!authLoading) {
      setLoading(false);
    }
  }, [authLoading, accessToken, loadUnits]);

  const resetForm = () => {
    setEditingUnit(null);
    setName("");
    setCode("");
    setStorageType("silo");
    setIsHermetic(true);
    setCapacityKg("10000");
    setLocation("");
    setStatus("active");
    setNotes("");
    setShowForm(false);
  };

  const startEdit = (unit: StorageUnit) => {
    setEditingUnit(unit);
    setName(unit.name);
    setCode(unit.code || "");
    setStorageType(unit.storage_type);
    setIsHermetic(unit.is_hermetic);
    setCapacityKg(String(unit.capacity_kg));
    setLocation(unit.location);
    setStatus(unit.status);
    setNotes(unit.notes || "");
    setShowForm(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!accessToken) return;
    setSubmitting(true);
    setError(null);
    try {
      if (editingUnit) {
        await updateStorageUnit(accessToken, editingUnit.id, {
          name: name.trim(),
          code: code.trim() || undefined,
          storage_type: storageType,
          is_hermetic: isHermetic,
          capacity_kg: Number(capacityKg),
          location: location.trim(),
          status,
          notes: notes.trim() || undefined,
        });
      } else {
        await createStorageUnit(accessToken, {
          name: name.trim(),
          code: code.trim() || undefined,
          storage_type: storageType,
          is_hermetic: isHermetic,
          capacity_kg: Number(capacityKg),
          location: location.trim(),
          notes: notes.trim() || undefined,
        });
      }
      resetForm();
      await loadUnits();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save storage unit.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleArchive = async (unit: StorageUnit) => {
    if (!accessToken) return;
    setError(null);
    try {
      await archiveStorageUnit(accessToken, unit.id);
      await loadUnits();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to archive storage unit.");
    }
  };

  return (
      <div className="mx-auto max-w-6xl space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-xl font-bold text-[#143326]">Storage Units</h2>
            <p className="text-xs text-[#5b6660]">
              Manage silos, warehouse bays, hermetic bags, and storage capacities
            </p>
          </div>
          <div className="flex items-center gap-3">
            <label className="flex items-center gap-1.5 text-xs text-[#5b6660]">
              <input
                type="checkbox"
                checked={showArchived}
                onChange={(e) => setShowArchived(e.target.checked)}
                className="rounded border-[#e2e6df]"
              />
              Show archived
            </label>
            <button
              type="button"
              onClick={() => {
                if (showForm) resetForm();
                else setShowForm(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#1b4332] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#143326]"
            >
              <Plus className="h-4 w-4" />
              {showForm ? "Cancel" : "Add Storage Unit"}
            </button>
          </div>
        </div>

        {error && (
          <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-3.5 text-xs text-red-800">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {showForm && (
          <Card
            title={editingUnit ? `Edit ${editingUnit.name}` : "Create Storage Unit"}
            subtitle="Configure physical characteristics and hermetic seal status"
          >
            <form onSubmit={handleSubmit} className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium">Unit Name *</label>
                <input
                  type="text"
                  required
                  minLength={2}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="North Hermetic Silo 1"
                  className="w-full rounded-lg border border-[#e2e6df] bg-[#f7f8f5] px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">Unit Code</label>
                <input
                  type="text"
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  placeholder="SILO-N1"
                  className="w-full rounded-lg border border-[#e2e6df] bg-[#f7f8f5] px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">Storage Type *</label>
                <select
                  value={storageType}
                  onChange={(e) => setStorageType(e.target.value as StorageType)}
                  className="w-full rounded-lg border border-[#e2e6df] bg-[#f7f8f5] px-3 py-2 text-sm"
                >
                  {Object.entries(STORAGE_TYPE_LABELS).map(([k, label]) => (
                    <option key={k} value={k}>
                      {label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">Capacity (kg) *</label>
                <input
                  type="number"
                  required
                  min={1}
                  step="any"
                  value={capacityKg}
                  onChange={(e) => setCapacityKg(e.target.value)}
                  className="w-full rounded-lg border border-[#e2e6df] bg-[#f7f8f5] px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">Location</label>
                <input
                  type="text"
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  placeholder="Block A, Central Depot"
                  className="w-full rounded-lg border border-[#e2e6df] bg-[#f7f8f5] px-3 py-2 text-sm"
                />
              </div>
              <div className="flex items-end gap-4 pb-2">
                <label className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={isHermetic}
                    onChange={(e) => setIsHermetic(e.target.checked)}
                  />
                  Hermetic (airtight) storage
                </label>
                {editingUnit && (
                  <select
                    value={status}
                    onChange={(e) => setStatus(e.target.value as StorageStatus)}
                    className="rounded-lg border border-[#e2e6df] bg-[#f7f8f5] px-2.5 py-1.5 text-xs"
                  >
                    <option value="active">Active</option>
                    <option value="maintenance">Maintenance</option>
                    <option value="archived">Archived</option>
                  </select>
                )}
              </div>
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-medium">Notes</label>
                <textarea
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Optional inspection or structural notes..."
                  className="w-full rounded-lg border border-[#e2e6df] bg-[#f7f8f5] px-3 py-2 text-sm"
                />
              </div>
              <div className="flex justify-end gap-2 sm:col-span-2">
                <button
                  type="button"
                  onClick={resetForm}
                  className="rounded-lg border border-[#e2e6df] px-4 py-2 text-xs font-medium"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#1b4332] px-4 py-2 text-xs font-semibold text-white hover:bg-[#143326] disabled:opacity-60"
                >
                  {submitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  {editingUnit ? "Save Changes" : "Create Unit"}
                </button>
              </div>
            </form>
          </Card>
        )}

        {loading || authLoading ? (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {[1, 2, 3].map((i) => (
              <div
                key={i}
                className="h-44 animate-pulse rounded-xl border border-[#e2e6df] bg-white"
              />
            ))}
          </div>
        ) : units.length === 0 ? (
          <Card title="No Storage Units Found">
            <p className="text-sm text-[#5b6660]">
              Create your first storage unit above to start registering grain batches.
            </p>
          </Card>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {units.map((unit) => (
              <Card
                key={unit.id}
                title={unit.name}
                subtitle={STORAGE_TYPE_LABELS[unit.storage_type]}
                action={
                  <StatusBadge
                    label={unit.latest_risk_level || unit.status}
                    tone={
                      unit.latest_risk_level
                        ? RISK_TONE[unit.latest_risk_level] || "neutral"
                        : unit.status === "active"
                        ? "healthy"
                        : "neutral"
                    }
                  />
                }
              >
                <div className="space-y-3 text-xs text-[#5b6660]">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1 rounded bg-[#f7f8f5] px-2 py-0.5 text-[#18221d]">
                      <ShieldCheck className="h-3.5 w-3.5 text-[#2d6a4f]" />
                      {unit.is_hermetic ? "Hermetic" : "Non-hermetic"}
                    </span>
                    {unit.location && (
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="h-3.5 w-3.5" />
                        {unit.location}
                      </span>
                    )}
                  </div>

                  <div>
                    <div className="mb-1 flex justify-between">
                      <span>Capacity Utilization</span>
                      <span className="font-medium text-[#18221d]">
                        {unit.utilized_kg.toLocaleString()} /{" "}
                        {unit.capacity_kg.toLocaleString()} kg ({unit.utilization_pct}%)
                      </span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-[#e2e6df]">
                      <div
                        className="h-full bg-[#2d6a4f]"
                        style={{ width: `${Math.min(100, unit.utilization_pct)}%` }}
                      />
                    </div>
                  </div>

                  <div className="flex items-center justify-between border-t border-[#e2e6df] pt-3">
                    <Link
                      href={`/dashboard/storage/${unit.id}`}
                      className="inline-flex items-center gap-1 font-semibold text-[#1b4332] hover:underline"
                    >
                      <Warehouse className="h-3.5 w-3.5" />
                      Details ({unit.active_batches_count} batches)
                    </Link>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => startEdit(unit)}
                        title="Edit storage unit"
                        aria-label={`Edit ${unit.name}`}
                        className="flex min-h-[36px] min-w-[36px] items-center justify-center rounded-lg border border-transparent p-2 hover:border-[#badec8] hover:bg-[#e7f3ec] hover:text-[#143326]"
                      >
                        <Edit3 className="h-4 w-4" />
                      </button>
                      {unit.status !== "archived" && (
                        <button
                          type="button"
                          onClick={() => void handleArchive(unit)}
                          title="Archive storage unit"
                          aria-label={`Archive ${unit.name}`}
                          className="flex min-h-[36px] min-w-[36px] items-center justify-center rounded-lg border border-transparent p-2 hover:border-amber-200 hover:bg-amber-50 hover:text-amber-700"
                        >
                          <Archive className="h-4 w-4" />
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </Card>
            ))}
          </div>
        )}
      </div>
  );
}
