"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Activity,
  BarChart3,
  Bell,
  Bot,
  Boxes,
  Building2,
  LayoutDashboard,
  Loader2,
  LogOut,
  Menu,
  ShieldCheck,
  Sprout,
  Warehouse,
  X,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { clearAuthProfileCache } from "@/lib/use-auth-profile";
import type { UserProfile, UserRole } from "@/types/auth";
import { StatusBadge } from "@/components/ui/StatusBadge";

interface NavItem {
  label: string;
  href: string;
  icon: React.ComponentType<{ className?: string }>;
  roles?: UserRole[];
  phaseNote?: string;
}

const NAV_ITEMS: NavItem[] = [
  { label: "Dashboard", href: "/dashboard", icon: LayoutDashboard },
  { label: "Storage Units", href: "/dashboard/storage", icon: Warehouse },
  { label: "Grain Batches", href: "/dashboard/batches", icon: Boxes },
  { label: "Live Monitoring", href: "/dashboard/monitoring", icon: Activity },
  { label: "Risk Assessments", href: "/dashboard/risk", icon: ShieldCheck },
  { label: "Alerts", href: "/dashboard/alerts", icon: Bell },
  { label: "Analytics", href: "/dashboard/analytics", icon: BarChart3 },
  { label: "AI Assistant", href: "/dashboard/assistant", icon: Bot },
  {
    label: "Organization",
    href: "/dashboard/organization",
    icon: Building2,
    roles: ["warehouse_admin", "platform_admin"],
  },
  {
    label: "Platform Admin",
    href: "/admin",
    icon: ShieldCheck,
    roles: ["platform_admin"],
  },
];

const ROLE_LABELS: Record<UserRole, string> = {
  farmer: "Farmer / Owner",
  warehouse_admin: "Warehouse Admin",
  platform_admin: "Platform Admin",
};

interface AppShellProps {
  children: React.ReactNode;
  profile?: UserProfile | null;
  accessToken?: string | null;
  isLoading?: boolean;
}

export function AppShell({
  children,
  profile,
  accessToken,
  isLoading = false,
}: AppShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [navigatingTo, setNavigatingTo] = useState<string | null>(null);

  useEffect(() => {
    setNavigatingTo(null);
  }, [pathname]);

  const visibleItems = NAV_ITEMS.filter(
    (item) => !item.roles || (profile && item.roles.includes(profile.role))
  );

  const handleNavIntent = (href: string) => {
    if (href !== pathname) {
      router.prefetch(href);
    }
  };

  const handleNavClick = (href: string) => {
    if (href !== pathname) {
      setNavigatingTo(href);
    }
    setMobileOpen(false);
  };

  const handleSignOut = async () => {
    setSigningOut(true);
    try {
      clearAuthProfileCache();
      const supabase = createClient();
      await supabase.auth.signOut();
      router.push("/login");
      router.refresh();
    } finally {
      setSigningOut(false);
    }
  };

  const isTransitioning = navigatingTo !== null && navigatingTo !== pathname;
  const showTopBar = isTransitioning || isLoading;

  return (
    <div className="flex min-h-screen bg-[#f7f8f5] text-[#18221d]">
      {/* Desktop Sidebar */}
      <aside className="hidden w-64 shrink-0 flex-col border-r border-[#e2e6df] bg-[#143326] text-white lg:sticky lg:top-0 lg:flex lg:h-screen">
        <div className="flex h-16 shrink-0 items-center gap-2.5 border-b border-white/10 px-5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#2d6a4f]">
            <Sprout className="h-5 w-5 text-[#d8f3dc]" />
          </div>
          <div>
            <p className="text-sm font-semibold tracking-tight">GrainGuard AI</p>
            <p className="text-[11px] text-[#b7e4c7]/80">Hermetic Silo Monitor</p>
          </div>
        </div>

        <nav className="flex-1 space-y-1 overflow-y-auto p-3">
          {visibleItems.map((item) => {
            const Icon = item.icon;
            const active =
              pathname === item.href ||
              (item.href !== "/dashboard" &&
                item.href !== "/admin" &&
                pathname.startsWith(`${item.href}/`));
            const pending = navigatingTo === item.href;
            return (
              <Link
                key={item.label}
                href={item.href}
                onMouseEnter={() => handleNavIntent(item.href)}
                onFocus={() => handleNavIntent(item.href)}
                onClick={() => handleNavClick(item.href)}
                className={`flex items-center justify-between rounded-lg px-3 py-2 text-sm transition ${
                  active || pending
                    ? "bg-[#2d6a4f] font-medium text-white"
                    : "text-[#d8f3dc]/85 hover:bg-white/10 hover:text-white"
                }`}
              >
                <span className="flex items-center gap-2.5">
                  {pending ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Icon className="h-4 w-4" />
                  )}
                  {item.label}
                </span>
                {item.phaseNote && (
                  <span className="rounded bg-white/10 px-1.5 py-0.5 text-[10px] text-[#d8f3dc]">
                    {item.phaseNote}
                  </span>
                )}
              </Link>
            );
          })}
        </nav>

        <div className="shrink-0 border-t border-white/10 p-4 text-xs text-[#b7e4c7]/90">
          {profile ? (
            <div className="space-y-1">
              <p className="truncate font-semibold text-white">
                {profile.full_name || profile.email}
              </p>
              <p className="truncate text-[11px] text-[#b7e4c7]/80">{profile.email}</p>
              <p className="pt-1 text-[11px] font-medium text-[#d8f3dc]">
                {ROLE_LABELS[profile.role]}
                {profile.organization ? ` • ${profile.organization.name}` : ""}
              </p>
            </div>
          ) : (
            <p className="text-[11px] text-[#b7e4c7]/80">Authenticated session</p>
          )}
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-black/40"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="relative z-10 flex w-64 flex-col bg-[#143326] text-white">
            <div className="flex h-16 items-center justify-between border-b border-white/10 px-5">
              <span className="text-sm font-semibold">GrainGuard AI</span>
              <button
                type="button"
                onClick={() => setMobileOpen(false)}
                aria-label="Close navigation"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <nav className="flex-1 space-y-1 overflow-y-auto p-3">
              {visibleItems.map((item) => {
                const Icon = item.icon;
                const pending = navigatingTo === item.href;
                return (
                  <Link
                    key={item.label}
                    href={item.href}
                    onMouseEnter={() => handleNavIntent(item.href)}
                    onFocus={() => handleNavIntent(item.href)}
                    onClick={() => handleNavClick(item.href)}
                    className="flex items-center justify-between rounded-lg px-3 py-2 text-sm text-[#d8f3dc]/90 hover:bg-white/10"
                  >
                    <span className="flex items-center gap-2.5">
                      {pending ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <Icon className="h-4 w-4" />
                      )}
                      {item.label}
                    </span>
                    {item.phaseNote && (
                      <span className="rounded bg-white/10 px-1.5 py-0.5 text-[10px]">
                        {item.phaseNote}
                      </span>
                    )}
                  </Link>
                );
              })}
            </nav>
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="relative flex min-w-0 flex-1 flex-col">
        {showTopBar && (
          <div
            role="progressbar"
            aria-label="Loading page data"
            data-testid="content-loading-bar"
            className="pointer-events-none sticky top-0 z-40 h-1 w-full overflow-hidden bg-[#d8f3dc]"
          >
            <div className="gg-loading-bar h-full w-2/5 rounded-r-full bg-[#1b4332]" />
          </div>
        )}
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between border-b border-[#e2e6df] bg-white px-4 sm:px-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation"
              className="rounded-lg border border-[#e2e6df] p-2 text-[#18221d] lg:hidden"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div>
              <h1 className="text-sm font-semibold text-[#18221d] sm:text-base">
                Grain Storage Operations
              </h1>
              <p className="text-xs text-[#5b6660]">
                Software-based monitoring, virtual simulation & ML risk platform
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            {showTopBar && (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-[#e9f5ee] px-2.5 py-1 text-xs font-medium text-[#143326]">
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                {isTransitioning ? "Loading view..." : "Loading..."}
              </span>
            )}
            {profile && <StatusBadge label={ROLE_LABELS[profile.role]} tone="healthy" />}
            <button
              type="button"
              onClick={() => void handleSignOut()}
              disabled={signingOut}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#e2e6df] px-3 py-1.5 text-xs font-medium text-[#18221d] transition hover:bg-red-50 hover:text-red-700 disabled:opacity-50"
            >
              <LogOut className="h-3.5 w-3.5" />
              {signingOut ? "Signing out..." : "Sign Out"}
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6">
          {isTransitioning ? (
            <div className="mx-auto max-w-6xl space-y-6">
              <div className="flex items-center gap-3 rounded-xl border border-[#b7e4c7] bg-[#e9f5ee] px-4 py-3 text-xs font-medium text-[#143326]">
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>Opening selected view...</span>
              </div>
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                {[1, 2, 3, 4].map((i) => (
                  <div
                    key={i}
                    className="h-28 animate-pulse rounded-xl border border-[#e2e6df] bg-white p-5"
                  />
                ))}
              </div>
            </div>
          ) : (
            children
          )}
        </main>
      </div>
    </div>
  );
}
