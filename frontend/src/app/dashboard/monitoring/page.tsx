"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  Activity,
  AlertCircle,
  ClipboardPlus,
  Info,
  Loader2,
  Play,
  RefreshCw,
  Square,
  StepForward,
} from "lucide-react";
import { Card } from "@/components/ui/Card";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { EnvironmentalTrendsChart } from "@/components/charts/EnvironmentalTrendsChart";
import {
  fetchGrainBatches,
  fetchReadings,
  fetchSimulationSessions,
  fetchSimulatorScenarios,
  fetchStorageUnits,
  readCachedQuery,
  startSimulation,
  stepSimulation,
  stopSimulation,
  submitManualReading,
} from "@/lib/api-client";
import { useAuthProfile } from "@/lib/use-auth-profile";
import { useWorkspaceLoading } from "@/lib/workspace-loading-context";
import type {
  DashboardTrendPoint,
  GrainBatch,
  ReadingSource,
  ScenarioKey,
  SensorReading,
  SimulationScenario,
  SimulationSession,
  StorageUnit,
} from "@/types/domain";

export default function LiveMonitoringPage() {
  const { accessToken, loading: authLoading } = useAuthProfile();

  const cachedUnits = accessToken
    ? readCachedQuery<{ items: StorageUnit[]; total: number }>(
        "/api/v1/storage-units?include_archived=false",
        accessToken
      )?.items ?? []
    : [];
  const cachedBatches = accessToken
    ? readCachedQuery<{ items: GrainBatch[]; total: number }>("/api/v1/grain-batches", accessToken)
        ?.items ?? []
    : [];
  const cachedScenarios = accessToken
    ? readCachedQuery<SimulationScenario[]>("/api/v1/simulator/scenarios", accessToken) ?? []
    : [];
  const cachedSessions = accessToken
    ? readCachedQuery<SimulationSession[]>("/api/v1/simulator/sessions", accessToken) ?? []
    : [];

  const [units, setUnits] = useState<StorageUnit[]>(cachedUnits);
  const [batches, setBatches] = useState<GrainBatch[]>(cachedBatches);
  const [scenarios, setScenarios] = useState<SimulationScenario[]>(cachedScenarios);
  const [sessions, setSessions] = useState<SimulationSession[]>(cachedSessions);
  const [readings, setReadings] = useState<SensorReading[]>([]);

  const [selectedUnitId, setSelectedUnitId] = useState("");
  const [selectedBatchId, setSelectedBatchId] = useState("");
  const [sourceFilter, setSourceFilter] = useState<ReadingSource | "all">("all");

  // Simulator controls
  const [scenarioKey, setScenarioKey] = useState<ScenarioKey>("normal_storage");
  const [intervalSec, setIntervalSec] = useState("5");
  const [maxTicks, setMaxTicks] = useState("60");
  const [simBusy, setSimBusy] = useState(false);

  // Manual entry controls
  const [tempC, setTempC] = useState("23.5");
  const [rhPct, setRhPct] = useState("58.0");
  const [moisturePct, setMoisturePct] = useState("12.6");
  const [co2Ppm, setCo2Ppm] = useState("620");
  const [oxygenPct, setOxygenPct] = useState("19.5");
  const [manualNotes, setManualNotes] = useState("");
  const [manualBusy, setManualBusy] = useState(false);

  const [loading, setLoading] = useState(
    cachedUnits.length === 0 && cachedBatches.length === 0 && cachedScenarios.length === 0
  );
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useWorkspaceLoading(loading || authLoading);

  const unitBatches = useMemo(
    () => batches.filter((b) => b.storage_unit_id === selectedUnitId && b.status !== "archived"),
    [batches, selectedUnitId]
  );

  const activeRunningSessions = useMemo(
    () => sessions.filter((s) => s.status === "running"),
    [sessions]
  );

  const loadAll = useCallback(async () => {
    if (!accessToken) return;
    setError(null);
    try {
      const [uRes, bRes, scRes, sessRes] = await Promise.all([
        fetchStorageUnits(accessToken, false),
        fetchGrainBatches(accessToken),
        fetchSimulatorScenarios(accessToken),
        fetchSimulationSessions(accessToken),
      ]);
      setUnits(uRes.items);
      setBatches(bRes.items);
      setScenarios(scRes);
      setSessions(sessRes);

      const defaultUnit = selectedUnitId || uRes.items[0]?.id || "";
      if (!selectedUnitId && defaultUnit) setSelectedUnitId(defaultUnit);

      const matchingBatches = bRes.items.filter(
        (b) => b.storage_unit_id === defaultUnit && b.status !== "archived"
      );
      if (!selectedBatchId && matchingBatches[0]) {
        setSelectedBatchId(matchingBatches[0].id);
      }

      const rRes = await fetchReadings(accessToken, {
        batchId: selectedBatchId || matchingBatches[0]?.id,
        source: sourceFilter === "all" ? undefined : sourceFilter,
        limit: 60,
      });
      setReadings(rRes.items);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load monitoring data.");
    } finally {
      setLoading(false);
    }
  }, [accessToken, selectedUnitId, selectedBatchId, sourceFilter]);

  useEffect(() => {
    if (!authLoading && accessToken) {
      void loadAll();
    } else if (!authLoading) {
      setLoading(false);
    }
  }, [authLoading, accessToken, loadAll]);

  // Keep selectedBatchId synchronized when selectedUnitId changes
  useEffect(() => {
    if (unitBatches.length > 0 && !unitBatches.some((b) => b.id === selectedBatchId)) {
      setSelectedBatchId(unitBatches[0].id);
    } else if (unitBatches.length === 0) {
      setSelectedBatchId("");
    }
  }, [unitBatches, selectedBatchId]);

  // Smart resource-saving polling: ONLY poll while at least one simulation is 'running'
  useEffect(() => {
    if (!accessToken || activeRunningSessions.length === 0) return;
    const timer = setInterval(() => {
      void (async () => {
        try {
          const [sessRes, rRes] = await Promise.all([
            fetchSimulationSessions(accessToken),
            fetchReadings(accessToken, {
              batchId: selectedBatchId || undefined,
              source: sourceFilter === "all" ? undefined : sourceFilter,
              limit: 60,
            }),
          ]);
          setSessions(sessRes);
          setReadings(rRes.items);
        } catch {
          // Ignore transient polling error
        }
      })();
    }, 5000);
    return () => clearInterval(timer);
  }, [accessToken, activeRunningSessions.length, selectedBatchId, sourceFilter]);

  const handleStartSimulation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!accessToken || !selectedUnitId || !selectedBatchId) return;
    setSimBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await startSimulation(accessToken, {
        storage_unit_id: selectedUnitId,
        batch_id: selectedBatchId,
        scenario_key: scenarioKey,
        interval_sec: Number(intervalSec),
        max_ticks: Number(maxTicks),
      });
      setNotice(
        `Simulation started (${res.session.scenario_key}) — Tick 1 recorded as synthetic data.`
      );
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to start simulation.");
    } finally {
      setSimBusy(false);
    }
  };

  const handleStopSession = async (sessionId: string) => {
    if (!accessToken) return;
    setSimBusy(true);
    setError(null);
    try {
      await stopSimulation(accessToken, sessionId);
      setNotice("Simulation session stopped.");
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to stop simulation.");
    } finally {
      setSimBusy(false);
    }
  };

  const handleStepSession = async (sessionId: string) => {
    if (!accessToken) return;
    setSimBusy(true);
    setError(null);
    try {
      await stepSimulation(accessToken, sessionId);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to advance simulation.");
    } finally {
      setSimBusy(false);
    }
  };

  const handleManualSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!accessToken || !selectedUnitId || !selectedBatchId) return;
    setManualBusy(true);
    setError(null);
    setNotice(null);
    try {
      await submitManualReading(accessToken, {
        storage_unit_id: selectedUnitId,
        batch_id: selectedBatchId,
        temperature_c: Number(tempC),
        relative_humidity_pct: Number(rhPct),
        grain_moisture_pct: Number(moisturePct),
        co2_ppm: Number(co2Ppm),
        oxygen_pct: oxygenPct.trim() ? Number(oxygenPct) : undefined,
        notes: manualNotes.trim() || undefined,
      });
      setManualNotes("");
      setNotice("Manual sensor measurement saved with source='manual'.");
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save manual reading.");
    } finally {
      setManualBusy(false);
    }
  };

  const trendData: DashboardTrendPoint[] = useMemo(() => {
    const unitName = units.find((u) => u.id === selectedUnitId)?.name || "Unit";
    const batchCode = batches.find((b) => b.id === selectedBatchId)?.batch_code || "Batch";
    return [...readings]
      .reverse()
      .map((r) => ({
        recorded_at: r.recorded_at,
        storage_unit_name: unitName,
        batch_code: batchCode,
        source: r.source,
        temperature_c: Number(r.temperature_c),
        grain_moisture_pct: Number(r.grain_moisture_pct),
        relative_humidity_pct: Number(r.relative_humidity_pct),
        co2_ppm: Number(r.co2_ppm),
      }));
  }, [readings, units, batches, selectedUnitId, selectedBatchId]);

  const currentScenarioDesc = scenarios.find((s) => s.key === scenarioKey)?.description;

  return (
      <div className="mx-auto max-w-6xl space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-xl font-bold text-[#143326]">
              Live Monitoring & Virtual Simulator
            </h2>
            <p className="text-xs text-[#5b6660]">
              Run time-dependent synthetic scenarios or submit validated manual readings
            </p>
          </div>
          <button
            type="button"
            onClick={() => void loadAll()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#e2e6df] bg-white px-3 py-2 text-xs font-medium hover:bg-[#e9f5ee]"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </button>
        </div>

        <div className="flex items-start gap-2.5 rounded-xl border border-[#b7e4c7] bg-[#e9f5ee] p-3.5 text-xs text-[#143326]">
          <Info className="mt-0.5 h-4 w-4 shrink-0" />
          <p>
            <strong>Source Provenance Guarantee:</strong> Simulated readings are synthetic
            software trajectories marked <code>simulated</code> (never physical sensor
            measurements). Manual measurements are marked <code>manual</code>. Active
            simulations automatically cap ticks to protect free-tier database resources.
          </p>
        </div>

        {error && (
          <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-3.5 text-xs text-red-800">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {notice && (
          <div className="rounded-xl border border-[#b7e4c7] bg-white p-3 text-xs font-medium text-[#1b4332]">
            {notice}
          </div>
        )}

        {(loading || authLoading) && units.length === 0 ? (
          <Card title="Loading Live Monitoring...">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="h-24 animate-pulse rounded-xl bg-[#eef1ec]" />
              <div className="h-24 animate-pulse rounded-xl bg-[#eef1ec]" />
            </div>
          </Card>
        ) : units.length === 0 || batches.length === 0 ? (
          <Card title="Storage Unit & Grain Batch Required">
            <p className="text-sm text-[#5b6660]">
              Create an active{" "}
              <Link href="/dashboard/storage" className="font-semibold text-[#1b4332] underline">
                Storage Unit
              </Link>{" "}
              and register a{" "}
              <Link href="/dashboard/batches" className="font-semibold text-[#1b4332] underline">
                Grain Batch
              </Link>{" "}
              before running simulations or recording readings.
            </p>
          </Card>
        ) : (
          <>
            {/* Target Selection */}
            <Card title="Monitoring Target" subtitle="Select storage unit and grain batch">
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium">Storage Unit</label>
                  <select
                    value={selectedUnitId}
                    onChange={(e) => setSelectedUnitId(e.target.value)}
                    className="w-full rounded-lg border border-[#e2e6df] bg-[#f7f8f5] px-3 py-2 text-sm"
                  >
                    {units.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.name} ({u.is_hermetic ? "Hermetic" : "Non-hermetic"})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium">Grain Batch</label>
                  <select
                    value={selectedBatchId}
                    onChange={(e) => setSelectedBatchId(e.target.value)}
                    className="w-full rounded-lg border border-[#e2e6df] bg-[#f7f8f5] px-3 py-2 text-sm"
                  >
                    {unitBatches.length === 0 ? (
                      <option value="">No active batches in this unit</option>
                    ) : (
                      unitBatches.map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.batch_code} — {b.grain_type} ({b.quantity_kg} kg)
                        </option>
                      ))
                    )}
                  </select>
                </div>
              </div>
            </Card>

            <div className="grid gap-6 lg:grid-cols-2">
              {/* Virtual Sensor Simulator */}
              <Card
                title="Virtual Sensor Simulator"
                subtitle="Time-dependent synthetic sensor generator (source = simulated)"
                action={
                  <StatusBadge
                    label={
                      activeRunningSessions.length > 0
                        ? `${activeRunningSessions.length} Running`
                        : "Idle"
                    }
                    tone={activeRunningSessions.length > 0 ? "moderate" : "neutral"}
                  />
                }
              >
                <form onSubmit={handleStartSimulation} className="space-y-3">
                  <div>
                    <label className="mb-1 block text-xs font-medium">Scenario</label>
                    <select
                      value={scenarioKey}
                      onChange={(e) => setScenarioKey(e.target.value as ScenarioKey)}
                      className="w-full rounded-lg border border-[#e2e6df] bg-[#f7f8f5] px-3 py-2 text-sm"
                    >
                      {scenarios.map((s) => (
                        <option key={s.key} value={s.key} disabled={!s.is_enabled}>
                          {s.display_name} {!s.is_enabled ? "(Disabled)" : ""}
                        </option>
                      ))}
                    </select>
                    {currentScenarioDesc && (
                      <p className="mt-1 text-[11px] text-[#5b6660]">{currentScenarioDesc}</p>
                    )}
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="mb-1 block text-xs font-medium">Interval (sec)</label>
                      <input
                        type="number"
                        min={3}
                        max={300}
                        value={intervalSec}
                        onChange={(e) => setIntervalSec(e.target.value)}
                        className="w-full rounded-lg border border-[#e2e6df] bg-[#f7f8f5] px-3 py-2 text-sm"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium">
                        Max Ticks Cap (5–240)
                      </label>
                      <input
                        type="number"
                        min={5}
                        max={240}
                        value={maxTicks}
                        onChange={(e) => setMaxTicks(e.target.value)}
                        className="w-full rounded-lg border border-[#e2e6df] bg-[#f7f8f5] px-3 py-2 text-sm"
                      />
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={simBusy || !selectedBatchId}
                    className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[#1b4332] px-4 py-2 text-xs font-semibold text-white hover:bg-[#143326] disabled:opacity-50"
                  >
                    {simBusy ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Play className="h-3.5 w-3.5" />
                    )}
                    Start Simulation
                  </button>
                </form>

                {sessions.length > 0 && (
                  <div className="mt-4 border-t border-[#e2e6df] pt-3">
                    <p className="mb-2 text-xs font-semibold text-[#18221d]">
                      Recent Simulation Sessions
                    </p>
                    <ul className="space-y-2">
                      {sessions.slice(0, 4).map((sess) => (
                        <li
                          key={sess.id}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#e2e6df] bg-[#f7f8f5] px-3 py-2 text-xs"
                        >
                          <div>
                            <span className="font-medium">{sess.scenario_key}</span>
                            <span className="ml-2 text-[#5b6660]">
                              {sess.tick_count}/{sess.max_ticks} ticks ({sess.interval_sec}s)
                            </span>
                          </div>
                          <div className="flex items-center gap-1.5">
                            <StatusBadge
                              label={sess.status}
                              tone={
                                sess.status === "running"
                                  ? "moderate"
                                  : sess.status === "completed"
                                  ? "healthy"
                                  : "neutral"
                              }
                            />
                            {sess.status === "running" && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => void handleStepSession(sess.id)}
                                  title="Step +1 tick now"
                                  className="rounded border border-[#e2e6df] bg-white p-1 hover:bg-[#e9f5ee]"
                                >
                                  <StepForward className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => void handleStopSession(sess.id)}
                                  title="Stop simulation"
                                  className="rounded border border-red-200 bg-white p-1 text-red-700 hover:bg-red-50"
                                >
                                  <Square className="h-3.5 w-3.5" />
                                </button>
                              </>
                            )}
                          </div>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </Card>

              {/* Manual Data Entry */}
              <Card
                title="Manual Sensor Data Entry"
                subtitle="Record physical handheld or spot-check measurements (source = manual)"
                action={<ClipboardPlus className="h-4 w-4 text-[#2d6a4f]" />}
              >
                <form onSubmit={handleManualSubmit} className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-medium">Temperature (°C)</label>
                    <input
                      type="number"
                      step="0.1"
                      min={-40}
                      max={90}
                      required
                      value={tempC}
                      onChange={(e) => setTempC(e.target.value)}
                      className="w-full rounded-lg border border-[#e2e6df] bg-[#f7f8f5] px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium">
                      Relative Humidity (%)
                    </label>
                    <input
                      type="number"
                      step="0.1"
                      min={0}
                      max={100}
                      required
                      value={rhPct}
                      onChange={(e) => setRhPct(e.target.value)}
                      className="w-full rounded-lg border border-[#e2e6df] bg-[#f7f8f5] px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium">
                      Grain Moisture (%)
                    </label>
                    <input
                      type="number"
                      step="0.1"
                      min={0}
                      max={100}
                      required
                      value={moisturePct}
                      onChange={(e) => setMoisturePct(e.target.value)}
                      className="w-full rounded-lg border border-[#e2e6df] bg-[#f7f8f5] px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium">CO2 (ppm)</label>
                    <input
                      type="number"
                      step="1"
                      min={0}
                      max={1000000}
                      required
                      value={co2Ppm}
                      onChange={(e) => setCo2Ppm(e.target.value)}
                      className="w-full rounded-lg border border-[#e2e6df] bg-[#f7f8f5] px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium">
                      Oxygen (%) — optional
                    </label>
                    <input
                      type="number"
                      step="0.1"
                      min={0}
                      max={100}
                      value={oxygenPct}
                      onChange={(e) => setOxygenPct(e.target.value)}
                      className="w-full rounded-lg border border-[#e2e6df] bg-[#f7f8f5] px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium">Notes</label>
                    <input
                      type="text"
                      value={manualNotes}
                      onChange={(e) => setManualNotes(e.target.value)}
                      placeholder="Probe reading at 1.5m depth"
                      className="w-full rounded-lg border border-[#e2e6df] bg-[#f7f8f5] px-3 py-2 text-sm"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <button
                      type="submit"
                      disabled={manualBusy || !selectedBatchId}
                      className="inline-flex w-full items-center justify-center gap-2 rounded-lg border border-[#1b4332] bg-white px-4 py-2 text-xs font-semibold text-[#1b4332] hover:bg-[#e9f5ee] disabled:opacity-50"
                    >
                      {manualBusy ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Activity className="h-3.5 w-3.5" />
                      )}
                      Submit Manual Measurement
                    </button>
                  </div>
                </form>
              </Card>
            </div>

            <Card
              title="Live Environmental Trajectory"
              subtitle="Auto-refreshes every 5s while a simulation is running"
            >
              <EnvironmentalTrendsChart data={trendData} />
            </Card>

            <Card
              title="Recorded Readings Log"
              subtitle="Filter by provenance source"
              action={
                <select
                  value={sourceFilter}
                  onChange={(e) =>
                    setSourceFilter(e.target.value as ReadingSource | "all")
                  }
                  className="rounded-lg border border-[#e2e6df] bg-[#f7f8f5] px-2.5 py-1 text-xs"
                >
                  <option value="all">All Sources</option>
                  <option value="simulated">Simulated Only</option>
                  <option value="manual">Manual Only</option>
                  <option value="iot">IoT Only</option>
                </select>
              }
            >
              {readings.length === 0 ? (
                <p className="text-sm text-[#5b6660]">
                  No readings yet for the selected batch/filter. Start a simulation or submit a manual measurement above.
                </p>
              ) : (
                <>
                  <div className="space-y-2.5 md:hidden">
                    {readings.map((r) => (
                      <div
                        key={r.id}
                        className="rounded-xl border border-[#dfe4dc] bg-[#f6f7f3] p-3 text-xs space-y-2"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] text-[#56615b]">
                            {new Date(r.recorded_at).toLocaleString()}
                          </span>
                          <StatusBadge
                            label={r.source}
                            tone={r.source === "simulated" ? "moderate" : "healthy"}
                          />
                        </div>
                        <div className="grid grid-cols-3 gap-2 tabular-nums">
                          <div>
                            <span className="block text-[10px] text-[#56615b]">Temp / RH</span>
                            <span className="font-semibold text-[#151f1a]">
                              {r.temperature_c}°C / {r.relative_humidity_pct}%
                            </span>
                          </div>
                          <div>
                            <span className="block text-[10px] text-[#56615b]">Moisture</span>
                            <span className="font-semibold text-[#151f1a]">{r.grain_moisture_pct}%</span>
                          </div>
                          <div>
                            <span className="block text-[10px] text-[#56615b]">CO2 / O2</span>
                            <span className="font-semibold text-[#151f1a]">
                              {r.co2_ppm} ppm{r.oxygen_pct != null ? ` / ${r.oxygen_pct}%` : ""}
                            </span>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                  <div className="hidden overflow-x-auto md:block">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="border-b border-[#dfe4dc] text-[#56615b]">
                          <th className="py-2 pr-3 font-medium">Timestamp</th>
                          <th className="py-2 pr-3 font-medium">Source</th>
                          <th className="py-2 pr-3 font-medium">Temp</th>
                          <th className="py-2 pr-3 font-medium">RH</th>
                          <th className="py-2 pr-3 font-medium">Moisture</th>
                          <th className="py-2 pr-3 font-medium">CO2</th>
                          <th className="py-2 font-medium">O2</th>
                        </tr>
                      </thead>
                      <tbody className="tabular-nums">
                        {readings.map((r) => (
                          <tr key={r.id} className="border-b border-[#dfe4dc]/60">
                            <td className="py-2.5 pr-3 text-[#56615b]">
                              {new Date(r.recorded_at).toLocaleString()}
                            </td>
                            <td className="py-2.5 pr-3">
                              <StatusBadge
                                label={r.source}
                                tone={r.source === "simulated" ? "moderate" : "healthy"}
                              />
                            </td>
                            <td className="py-2.5 pr-3">{r.temperature_c} °C</td>
                            <td className="py-2.5 pr-3">{r.relative_humidity_pct}%</td>
                            <td className="py-2.5 pr-3">{r.grain_moisture_pct}%</td>
                            <td className="py-2.5 pr-3">{r.co2_ppm} ppm</td>
                            <td className="py-2.5">
                              {r.oxygen_pct != null ? `${r.oxygen_pct}%` : "—"}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </>
              )}
            </Card>
          </>
        )}
      </div>
  );
}
