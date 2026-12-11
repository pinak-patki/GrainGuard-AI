import React from "react";
import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { Card } from "@/components/ui/Card";
import { AppShell } from "@/components/layout/AppShell";
import {
  invalidateQueryCache,
  readCachedQuery,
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
});
