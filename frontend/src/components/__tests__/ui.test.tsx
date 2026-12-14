import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { Card } from "@/components/ui/Card";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { AdminOverviewSection } from "@/components/admin/AdminOverviewSection";
import { AppShell } from "@/components/layout/AppShell";
import {
  getInflightRequest,
  invalidateQueryCache,
  readCachedQuery,
  setInflightRequest,
  writeCachedQuery,
} from "@/lib/data-cache";
import type { UserProfile } from "@/types/auth";

vi.mock("next/navigation", () => ({
  usePathname: () => "/dashboard",
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() }),
}));

vi.mock("@/lib/supabase/client", () => ({
  createClient: () => ({
    auth: { signOut: vi.fn() },
  }),
}));

const makeProfile = (role: UserProfile["role"]): UserProfile => ({
  id: "u1",
  email: `${role}@grainguard.test`,
  full_name: `Test ${role}`,
  role,
  is_active: true,
  capabilities: [],
});

describe("GrainGuard UI Components", () => {
  afterEach(() => {
    cleanup();
  });

  it("renders StatusBadge with accessible text", () => {
    render(<StatusBadge label="Critical" tone="critical" />);
    expect(screen.getByText("Critical")).toBeInTheDocument();
  });

  it("renders Card title, subtitle, and children", () => {
    render(
      <Card title="Silo North" subtitle="Wheat Lot 1">
        <p>12.4% moisture</p>
      </Card>
    );
    expect(screen.getByText("Silo North")).toBeInTheDocument();
    expect(screen.getByText("Wheat Lot 1")).toBeInTheDocument();
    expect(screen.getByText("12.4% moisture")).toBeInTheDocument();
  });

  it("hides Platform Admin link for farmer role and shows it for platform_admin", () => {
    const { rerender } = render(
      <AppShell profile={makeProfile("farmer")}>
        <div>Dashboard Content</div>
      </AppShell>
    );
    expect(screen.queryByRole("link", { name: "Platform Admin" })).not.toBeInTheDocument();

    rerender(
      <AppShell profile={makeProfile("platform_admin")}>
        <div>Dashboard Content</div>
      </AppShell>
    );
    expect(screen.getByRole("link", { name: "Platform Admin" })).toBeInTheDocument();
  });

  it("renders browser-style top loading bar strictly inside main content pane when isLoading is true", () => {
    const { container } = render(
      <AppShell profile={makeProfile("farmer")} isLoading={true}>
        <div>Dashboard Content</div>
      </AppShell>
    );
    const bar = screen.getByRole("progressbar", { name: "Loading page data" });
    expect(bar).toBeInTheDocument();
    expect(bar.closest("aside")).toBeNull();
    expect(bar.parentElement?.querySelector("main")).not.toBeNull();
    const sidebar = container.querySelector("aside");
    expect(sidebar?.className).toContain("lg:sticky");
    expect(sidebar?.className).toContain("lg:h-screen");
  });

  it("caches GET responses in browser RAM per user token and clears cleanly", () => {
    invalidateQueryCache();
    writeCachedQuery("/api/v1/dashboard/summary", { total: 3 }, "token-user-a");
    writeCachedQuery("/api/v1/dashboard/summary", { total: 9 }, "token-user-b");

    expect(
      readCachedQuery<{ total: number }>("/api/v1/dashboard/summary", "token-user-a")
    ).toEqual({ total: 3 });
    expect(
      readCachedQuery<{ total: number }>("/api/v1/dashboard/summary", "token-user-b")
    ).toEqual({ total: 9 });

    invalidateQueryCache("/api/v1/dashboard");
    expect(readCachedQuery("/api/v1/dashboard/summary", "token-user-a")).toBeNull();
  });

  it("controls Organization and Platform Admin navigation links by role", () => {
    const { rerender } = render(
      <AppShell profile={makeProfile("farmer")}>
        <div>Content</div>
      </AppShell>
    );
    expect(screen.queryByRole("link", { name: "Organization" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Platform Admin" })).not.toBeInTheDocument();

    rerender(
      <AppShell profile={makeProfile("warehouse_admin")}>
        <div>Content</div>
      </AppShell>
    );
    expect(screen.getByRole("link", { name: "Organization" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Platform Admin" })).not.toBeInTheDocument();

    rerender(
      <AppShell profile={makeProfile("platform_admin")}>
        <div>Content</div>
      </AppShell>
    );
    expect(screen.getByRole("link", { name: "Organization" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Platform Admin" })).toBeInTheDocument();
  });

  it("renders ConfirmDialog cleanly and invokes callbacks", () => {
    const onConfirm = vi.fn();
    const onCancel = vi.fn();
    render(
      <ConfirmDialog
        open={true}
        title="Deactivate Member"
        description="Confirm deactivation?"
        confirmLabel="Deactivate"
        tone="danger"
        onConfirm={onConfirm}
        onCancel={onCancel}
      />
    );
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Deactivate" }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it("renders AdminOverviewSection live service statuses without hardcoded defaults", () => {
    render(
      <AdminOverviewSection
        overview={{
          active_users: 4,
          total_users: 5,
          active_organizations: 2,
          total_organizations: 2,
          total_storage_units: 6,
          total_grain_batches: 8,
          unresolved_alerts: 2,
          critical_unresolved_alerts: 1,
          total_alerts: 10,
          running_simulations: 1,
          deployed_models_count: 4,
          validated_datasets_count: 3,
          system_status: "degraded",
          checked_at_utc: "2026-12-14T08:00:00Z",
          services: {
            backend_api: { status: "healthy", detail: "Responsive", latency_ms: 0.2 },
            supabase_database: { status: "unavailable", detail: "Timeout", latency_ms: 5000.1 },
            ml_services: { status: "healthy", detail: "4/4 loaded", latency_ms: 1.5 },
            simulator: { status: "unknown", detail: "DB offline", latency_ms: null },
          },
        }}
      />
    );
    expect(screen.getByText("Overall: DEGRADED")).toBeInTheDocument();
    expect(screen.getByText("unavailable")).toBeInTheDocument();
    expect(screen.getByText("unknown")).toBeInTheDocument();
    expect(screen.getByText("Timeout")).toBeInTheDocument();
  });

  it("cleans up inflight cache entry cleanly when promise rejects without spawning unhandled rejection", async () => {
    const key = "tok:/api/v1/auth/me";
    const failing = Promise.reject(new Error("Invalid authentication token."));
    setInflightRequest(key, failing);
    expect(getInflightRequest(key)).toBe(failing);
    await expect(failing).rejects.toThrow("Invalid authentication token.");
    await new Promise((r) => setTimeout(r, 0));
    expect(getInflightRequest(key)).toBeUndefined();
  });
});
