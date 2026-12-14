"use client";

import React from "react";
import { Activity, Cpu, Database, Server } from "lucide-react";
import { Card } from "@/components/ui/Card";
import { StatusBadge, type BadgeTone } from "@/components/ui/StatusBadge";

interface ServiceItem {
  status?: string;
  detail?: string;
  latency_ms?: number | null;
}

const STATUS_TONE: Record<string, BadgeTone> = {
  healthy: "healthy",
  degraded: "moderate",
  unavailable: "critical",
  unknown: "neutral",
};

const SERVICE_META: { key: string; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { key: "backend_api", label: "Backend API", icon: Server },
  { key: "supabase_database", label: "Supabase / PostgreSQL", icon: Database },
  { key: "ml_services", label: "ML Inference Engine", icon: Cpu },
  { key: "simulator", label: "Virtual Simulator", icon: Activity },
];

export function AdminOverviewSection({ overview }: { overview: Record<string, unknown> }) {
  const services = (overview.services || {}) as Record<string, ServiceItem>;
  const overallStatus = String(overview.system_status || "unknown");
  const checkedAt = overview.checked_at_utc
    ? new Date(String(overview.checked_at_utc)).toLocaleString()
    : "—";

  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card title="Users (Active / Total)">
          <p className="text-2xl font-bold text-[#143326]">
            {String(overview.active_users ?? 0)} / {String(overview.total_users ?? 0)}
          </p>
          <p className="mt-1 text-xs text-[#5b6660]">
            {String(overview.active_organizations ?? 0)} / {String(overview.total_organizations ?? 0)} org(s) active
          </p>
        </Card>
        <Card title="Storage & Batches">
          <p className="text-2xl font-bold text-[#143326]">
            {String(overview.total_storage_units ?? 0)} units
          </p>
          <p className="mt-1 text-xs text-[#5b6660]">
            {String(overview.total_grain_batches ?? 0)} grain batches
          </p>
        </Card>
        <Card title="System Alerts">
          <p className="text-2xl font-bold text-orange-700">
            {String(overview.unresolved_alerts ?? 0)} open
          </p>
          <p className="mt-1 text-xs text-[#5b6660]">
            {String(overview.critical_unresolved_alerts ?? 0)} critical • {String(overview.total_alerts ?? 0)} total
          </p>
        </Card>
        <Card title="Simulator & ML Health">
          <p className="text-2xl font-bold text-[#2d6a4f]">
            {String(overview.running_simulations ?? 0)} running
          </p>
          <p className="mt-1 text-xs text-[#5b6660]">
            {String(overview.deployed_models_count ?? 0)} deployed models •{" "}
            {String(overview.validated_datasets_count ?? 0)} validated datasets
          </p>
        </Card>
      </div>

      <Card
        title="Live System Health Monitoring"
        subtitle={`Last checked: ${checkedAt}`}
        action={
          <StatusBadge
            label={`Overall: ${overallStatus.toUpperCase()}`}
            tone={STATUS_TONE[overallStatus] || "neutral"}
          />
        }
      >
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {SERVICE_META.map((meta) => {
            const Icon = meta.icon;
            const svc = services[meta.key] || { status: "unknown", detail: "Not reported." };
            const st = String(svc.status || "unknown");
            return (
              <div
                key={meta.key}
                className="rounded-xl border border-[#e2e6df] bg-[#f7f8f5] p-3.5 text-xs"
              >
                <div className="mb-2 flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 font-semibold text-[#143326]">
                    <Icon className="h-4 w-4 text-[#2d6a4f]" />
                    {meta.label}
                  </span>
                  <StatusBadge label={st} tone={STATUS_TONE[st] || "neutral"} />
                </div>
                <p className="text-[#5b6660]">{String(svc.detail || "—")}</p>
                {svc.latency_ms !== undefined && svc.latency_ms !== null && (
                  <p className="mt-1 font-mono text-[11px] text-[#18221d]">
                    Latency: {svc.latency_ms} ms
                  </p>
                )}
              </div>
            );
          })}
        </div>
      </Card>
    </div>
  );
}
