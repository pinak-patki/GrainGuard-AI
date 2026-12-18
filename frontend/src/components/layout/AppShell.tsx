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

function getSectionMeta(pathname: string): { title: string; subtitle: string } {
  if (pathname.startsWith("/admin")) {
    return { title: "Platform Administration", subtitle: "Organizations, RBAC & model governance" };
  }
  if (pathname.startsWith("/dashboard/organization")) {
    return { title: "Organization Workspace", subtitle: "Members, storage scope & org alerts" };
  }
  if (pathname.startsWith("/dashboard/storage")) {
    return { title: "Storage Units", subtitle: "Silos, warehouse bays & hermetic capacity" };
  }
  if (pathname.startsWith("/dashboard/batches")) {
    return { title: "Grain Batches", subtitle: "Lot tracking & moisture thresholds" };
  }
  if (pathname.startsWith("/dashboard/monitoring")) {
    return { title: "Live Monitoring", subtitle: "Telemetry streams & manual probe logs" };
  }
  if (pathname.startsWith("/dashboard/risk")) {
    return { title: "Risk Assessments", subtitle: "Fungal, pest & anomaly evaluations" };
  }
  if (pathname.startsWith("/dashboard/alerts")) {
    return { title: "Alerts & Guidance", subtitle: "Spoilage warnings & inspection actions" };
  }
  if (pathname.startsWith("/dashboard/analytics")) {
    return { title: "Analytics & Reports", subtitle: "Trends, source breakdown & exports" };
  }
  if (pathname.startsWith("/dashboard/assistant")) {
    return { title: "GrainGuard Advisor", subtitle: "Context-grounded inspection assistance" };
  }
  return { title: "Operations Overview", subtitle: "Stored grain health & active telemetry" };
}

interface AppShellProps {
  children: React.ReactNode;
  profile?: UserProfile | null;
  accessToken?: string | null;
  isLoading?: boolean;
}

export function AppShell({
  children,
  profile,
  isLoading = false,
}: AppShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [navigatingTo, setNavigatingTo] = useState<string | null>(null);

  useEffect(() => {
    setNavigatingTo(null);
    setMobileOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!mobileOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMobileOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [mobileOpen]);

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
  const sectionMeta = getSectionMeta(pathname);

  const renderNavLinks = (mobile = false) =>
    visibleItems.map((item) => {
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
          className={`flex items-center justify-between rounded-xl px-3 text-sm transition ${
            mobile ? "min-h-[44px] py-2.5" : "py-2"
          } ${
            active || pending
              ? "bg-[#2d6a4f] font-medium text-white shadow-xs"
              : "text-[#d8f3dc]/85 hover:bg-white/10 hover:text-white"
          }`}
        >
          <span className="flex items-center gap-2.5">
            {pending ? (
              <Loader2 className="h-4 w-4 shrink-0 animate-spin" />
            ) : (
              <Icon className="h-4 w-4 shrink-0" />
            )}
            <span className="truncate">{item.label}</span>
          </span>
        </Link>
      );
    });

  const renderUserFooter = (showMobileSignOut = false) => (
    <div className="shrink-0 border-t border-white/10 p-4 text-xs text-[#b7e4c7]/90">
      {profile ? (
        <div className="space-y-1">
          <p className="truncate font-semibold text-white">
            {profile.full_name || profile.email}
          </p>
          <p className="truncate text-[11px] text-[#b7e4c7]/80">{profile.email}</p>
          <p className="pt-0.5 text-[11px] font-medium text-[#d8f3dc]">
            {ROLE_LABELS[profile.role]}
            {profile.organization ? ` · ${profile.organization.name}` : ""}
          </p>
        </div>
      ) : (
        <p className="text-[11px] text-[#b7e4c7]/80">Active session</p>
      )}
      {showMobileSignOut && (
        <button
          type="button"
          onClick={() => void handleSignOut()}
          disabled={signingOut}
          className="mt-3 flex min-h-[40px] w-full items-center justify-center gap-2 rounded-lg border border-white/15 bg-white/10 px-3 text-xs font-medium text-white transition hover:bg-white/20 disabled:opacity-50"
        >
          <LogOut className="h-3.5 w-3.5" />
          {signingOut ? "Signing out..." : "Sign Out"}
        </button>
      )}
    </div>
  );

  return (
    <div className="flex min-h-screen bg-[#f6f7f3] text-[#151f1a]">
      {/* Desktop Sidebar */}
      <aside className="hidden w-64 shrink-0 flex-col border-r border-[#dfe4dc] bg-[#143326] text-white lg:sticky lg:top-0 lg:flex lg:h-screen">
        <div className="flex h-16 shrink-0 items-center gap-2.5 border-b border-white/10 px-5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#2d6a4f]">
            <Sprout className="h-5 w-5 text-[#d8f3dc]" />
          </div>
          <div>
            <p className="font-display text-sm font-semibold tracking-tight">GrainGuard AI</p>
            <p className="text-[11px] text-[#b7e4c7]/80">Stored Grain Monitor</p>
          </div>
        </div>

        <nav className="flex-1 space-y-1 overflow-y-auto p-3">{renderNavLinks(false)}</nav>

        {renderUserFooter(false)}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-[#0f291e]/50 backdrop-blur-[2px]"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="relative z-10 flex w-72 max-w-[85vw] flex-col bg-[#143326] text-white shadow-2xl">
            <div className="flex h-16 shrink-0 items-center justify-between border-b border-white/10 px-4">
              <div className="flex items-center gap-2.5">
                <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#2d6a4f]">
                  <Sprout className="h-4 w-4 text-[#d8f3dc]" />
                </div>
                <span className="font-display text-sm font-semibold">GrainGuard AI</span>
              </div>
              <button
                type="button"
                onClick={() => setMobileOpen(false)}
                aria-label="Close navigation"
                className="flex h-10 w-10 items-center justify-center rounded-lg text-[#d8f3dc] hover:bg-white/10"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <nav className="flex-1 space-y-1 overflow-y-auto p-3">{renderNavLinks(true)}</nav>
            {renderUserFooter(true)}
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
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-3 border-b border-[#dfe4dc] bg-white/95 px-3 backdrop-blur-xs sm:px-6">
          <div className="flex min-w-0 items-center gap-2.5 sm:gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation"
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-[#dfe4dc] text-[#151f1a] hover:bg-[#f6f7f3] lg:hidden"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="min-w-0">
              <h1 className="truncate font-display text-sm font-semibold tracking-tight text-[#151f1a] sm:text-base">
                {sectionMeta.title}
              </h1>
              <p className="hidden truncate text-xs text-[#56615b] sm:block">
                {sectionMeta.subtitle}
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            {showTopBar && (
              <span className="hidden items-center gap-1.5 rounded-full bg-[#e7f3ec] px-2.5 py-1 text-xs font-medium text-[#143326] sm:inline-flex">
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                {isTransitioning ? "Switching..." : "Syncing..."}
              </span>
            )}
            {profile && (
              <span className="hidden sm:inline-flex">
                <StatusBadge label={ROLE_LABELS[profile.role]} tone="healthy" />
              </span>
            )}
            <button
              type="button"
              onClick={() => void handleSignOut()}
              disabled={signingOut}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-[#dfe4dc] bg-white px-2.5 py-1.5 text-xs font-medium text-[#151f1a] transition hover:border-red-200 hover:bg-red-50 hover:text-red-700 disabled:opacity-50 sm:px-3"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">{signingOut ? "Signing out..." : "Sign Out"}</span>
            </button>
          </div>
        </header>

        <main className="flex-1 p-3 sm:p-6">
          {isTransitioning ? (
            <div className="mx-auto max-w-6xl space-y-6">
              <div className="flex items-center gap-3 rounded-xl border border-[#badec8] bg-[#e7f3ec] px-4 py-3 text-xs font-medium text-[#143326]">
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>Opening view...</span>
              </div>
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                {[1, 2, 3, 4].map((i) => (
                  <div
                    key={i}
                    className="h-28 animate-pulse rounded-2xl border border-[#dfe4dc] bg-white p-5"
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
