"use client";

import React, { useEffect, useState } from "react";
import { Activity, AlertTriangle, CheckCircle2, RefreshCw } from "lucide-react";
import { fetchBackendHealth, HealthResponse } from "@/lib/api-client";
import { StatusBadge } from "@/components/ui/StatusBadge";

export function SystemHealthBanner() {
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState<boolean>(true);

  const loadHealth = async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchBackendHealth();
      setHealth(data);
    } catch (err) {
      setHealth(null);
      setError(err instanceof Error ? err.message : "Backend API unreachable");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadHealth();
  }, []);

  return (
    <div className="rounded-xl border border-[#e2e6df] bg-white p-4 shadow-xs">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#e9f5ee] text-[#1b4332]">
            <Activity className="h-5 w-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-sm font-semibold text-[#18221d]">
                Backend API Connection
              </span>
              {loading ? (
                <StatusBadge label="Checking..." tone="neutral" />
              ) : health ? (
                <StatusBadge label="Connected" tone="healthy" />
              ) : (
                <StatusBadge label="Offline" tone="critical" />
              )}
            </div>
            <p className="mt-0.5 text-xs text-[#5b6660]">
              {loading && "Querying FastAPI /api/v1/health..."}
              {!loading &&
                health &&
                `${health.service} v${health.version} (${health.environment}) — Supabase URL ${
                  health.supabase.url_configured ? "configured" : "pending"
                }, Service Role ${
                  health.supabase.service_role_configured ? "configured" : "pending (Phase 2)"
                }`}
              {!loading && error && `Could not reach FastAPI backend: ${error}`}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {health ? (
            <CheckCircle2 className="h-4 w-4 text-[#2d6a4f]" />
          ) : (
            !loading && <AlertTriangle className="h-4 w-4 text-red-600" />
          )}
          <button
            type="button"
            onClick={() => void loadHealth()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#e2e6df] bg-[#f7f8f5] px-3 py-1.5 text-xs font-medium text-[#18221d] transition hover:bg-[#e9f5ee] disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            Recheck
          </button>
        </div>
      </div>
    </div>
  );
}
