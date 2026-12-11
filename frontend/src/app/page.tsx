import Link from "next/link";
import {
  Activity,
  ArrowRight,
  BrainCircuit,
  ShieldCheck,
  Sprout,
  Warehouse,
} from "lucide-react";
import { SystemHealthBanner } from "@/components/domain/SystemHealthBanner";

const CAPABILITIES = [
  {
    icon: Warehouse,
    title: "Hermetic & Silo Tracking",
    description:
      "Manage silos, warehouse bays, and hermetic grain bags with batch-level grain type and moisture metadata.",
  },
  {
    icon: Activity,
    title: "Time-Dependent Virtual Simulator",
    description:
      "Test realistic normal, moisture rise, temperature spike, fungal-risk, pest-indicator, and seal-failure scenarios.",
  },
  {
    icon: BrainCircuit,
    title: "Transparent AI/ML Risk Engine",
    description:
      "Distinguishes simulated vs. manual/IoT sources, detects anomalies, and surfaces explainable risk factors without fabricated claims.",
  },
  {
    icon: ShieldCheck,
    title: "Role-Based Security & Auditability",
    description:
      "Dedicated Farmer, Warehouse Admin, and Platform Admin access enforced with Supabase Auth, RLS, and FastAPI verification.",
  },
];

export default function LandingPage() {
  return (
    <div className="min-h-screen bg-[#f7f8f5] text-[#18221d]">
      <header className="border-b border-[#e2e6df] bg-white/90 backdrop-blur-xs">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#143326] text-[#d8f3dc]">
              <Sprout className="h-5 w-5" />
            </div>
            <span className="text-base font-bold tracking-tight text-[#143326]">
              GrainGuard AI
            </span>
          </div>

          <div className="flex items-center gap-3">
            <Link
              href="/login"
              className="rounded-lg border border-[#e2e6df] px-3.5 py-2 text-sm font-medium text-[#18221d] transition hover:bg-[#e9f5ee]"
            >
              Sign In
            </Link>
            <Link
              href="/register"
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#1b4332] px-4 py-2 text-sm font-medium text-white transition hover:bg-[#143326]"
            >
              Get Started
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-10 px-4 py-10 sm:px-6 sm:py-14">
        <section className="rounded-2xl border border-[#e2e6df] bg-[#143326] p-8 text-white shadow-sm sm:p-10">
          <div className="max-w-3xl space-y-4">
            <span className="inline-block rounded-full border border-[#52b788]/40 bg-[#1b4332] px-3 py-1 text-xs font-medium text-[#d8f3dc]">
              Smart Hermetic Grain Silo & Moisture Monitoring
            </span>
            <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">
              Early Environmental Risk Detection for Stored Grain
            </h1>
            <p className="text-sm leading-relaxed text-[#d8f3dc]/90 sm:text-base">
              Monitor temperature, relative humidity, grain moisture, and CO2 dynamics
              across storage units. Built with strict source provenance, ML anomaly
              detection, and actionable inspection guidance.
            </p>
            <div className="flex flex-wrap items-center gap-3 pt-2">
              <Link
                href="/dashboard"
                className="inline-flex items-center gap-2 rounded-lg bg-white px-5 py-2.5 text-sm font-semibold text-[#143326] transition hover:bg-[#e9f5ee]"
              >
                Open Workspace
                <ArrowRight className="h-4 w-4" />
              </Link>
              <span className="inline-flex items-center gap-1.5 text-xs text-[#b7e4c7]">
                <ShieldCheck className="h-3.5 w-3.5" />
                ML Risk Engine & Virtual Simulator Ready
              </span>
            </div>
          </div>
        </section>

        <SystemHealthBanner />

        <section className="grid gap-4 sm:grid-cols-2">
          {CAPABILITIES.map((cap) => {
            const Icon = cap.icon;
            return (
              <div
                key={cap.title}
                className="rounded-xl border border-[#e2e6df] bg-white p-5 shadow-xs"
              >
                <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-lg bg-[#e9f5ee] text-[#1b4332]">
                  <Icon className="h-5 w-5" />
                </div>
                <h2 className="text-base font-semibold text-[#18221d]">
                  {cap.title}
                </h2>
                <p className="mt-1.5 text-sm leading-relaxed text-[#5b6660]">
                  {cap.description}
                </p>
              </div>
            );
          })}
        </section>
      </main>
    </div>
  );
}
