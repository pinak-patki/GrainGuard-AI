import Link from "next/link";
import {
  ArrowRight,
  BellRing,
  CheckCircle2,
  ShieldCheck,
  Sprout,
  Thermometer,
  Warehouse,
} from "lucide-react";

const WORKFLOW_STEPS = [
  {
    step: "01",
    title: "Register silos & grain lots",
    detail:
      "Track concrete silos, warehouse bays, and hermetic grain bags alongside capacity, variety, initial harvest moisture, and crop-specific safe thresholds.",
  },
  {
    step: "02",
    title: "Monitor moisture & gas dynamics",
    detail:
      "Record manual probe checks, test storage stress scenarios, and inspect temperature, relative humidity, CO2, and oxygen trends with strict source provenance.",
  },
  {
    step: "03",
    title: "Act on early spoilage risk",
    detail:
      "Detect fungal-risk conditions, pest activity, and anomalous spikes before grain spoils, complete with guided aeration and inspection steps.",
  },
];

const ROLES = [
  {
    title: "Farmers & Operators",
    summary:
      "Track personal silos and grain batches, run storage stress simulations, log manual probes, and act on spoilage alerts.",
  },
  {
    title: "Warehouse Teams & Co-ops",
    summary:
      "Coordinate operators inside a warehouse or cooperative with organization-level storage oversight and member management.",
  },
];

export default function LandingPage() {
  return (
    <div className="min-h-screen bg-[#f6f7f3] text-[#151f1a]">
      <header className="sticky top-0 z-30 border-b border-[#dfe4dc] bg-white/95 backdrop-blur-xs">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-3 px-4 sm:px-6">
          <Link href="/" className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#143326] text-[#d8f3dc]">
              <Sprout className="h-5 w-5" />
            </div>
            <span className="font-display text-base font-bold tracking-tight text-[#143326]">
              GrainGuard AI
            </span>
          </Link>

          <div className="flex items-center gap-2 sm:gap-3">
            <Link
              href="/login"
              className="inline-flex min-h-[40px] items-center rounded-lg border border-[#dfe4dc] bg-white px-3.5 py-2 text-xs font-medium text-[#151f1a] transition hover:bg-[#e7f3ec] sm:text-sm"
            >
              Sign In
            </Link>
            <Link
              href="/register"
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-[#1b4332] px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-[#143326] sm:px-4 sm:text-sm"
            >
              Get Started
              <ArrowRight className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-12 px-4 py-8 sm:space-y-16 sm:px-6 sm:py-14">
        <section className="grid items-center gap-8 rounded-2xl border border-[#1b4332] bg-[#143326] p-6 text-white shadow-sm sm:p-10 lg:grid-cols-12 lg:gap-10">
          <div className="space-y-5 lg:col-span-7">
            <p className="font-mono text-xs uppercase tracking-wider text-[#b7e4c7]">
              Post-Harvest Storage Telemetry
            </p>
            <h1 className="font-display text-3xl font-bold leading-tight tracking-tight sm:text-4xl lg:text-[42px]">
              Catch stored-grain spoilage before moisture spreads.
            </h1>
            <p className="max-w-2xl text-sm leading-relaxed text-[#d8f3dc]/90 sm:text-base">
              Monitor temperature, grain moisture, relative humidity, and CO2 levels across
              hermetic bags, warehouse bays, and bulk silos—with early fungal and pest risk
              scoring backed by guided inspection alerts.
            </p>
            <div className="flex flex-col gap-3 pt-1 sm:flex-row sm:items-center">
              <Link
                href="/dashboard"
                className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-white px-5 py-2.5 text-sm font-semibold text-[#143326] transition hover:bg-[#e7f3ec]"
              >
                Open Workspace
                <ArrowRight className="h-4 w-4" />
              </Link>
              <Link
                href="/register"
                className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-white/20 bg-white/10 px-5 py-2.5 text-sm font-medium text-white transition hover:bg-white/15"
              >
                Create Account
              </Link>
            </div>
          </div>

          <div className="lg:col-span-5">
            <div className="rounded-xl border border-white/15 bg-[#0f291e] p-5 shadow-lg">
              <div className="flex items-center justify-between border-b border-white/10 pb-3">
                <div className="flex items-center gap-2">
                  <Warehouse className="h-4 w-4 text-[#b7e4c7]" />
                  <div>
                    <p className="text-xs font-semibold text-white">Silo North · Wheat</p>
                    <p className="text-[11px] text-[#b7e4c7]/75">Illustrative Telemetry Preview</p>
                  </div>
                </div>
                <span className="rounded-full bg-amber-500/20 px-2.5 py-0.5 text-[11px] font-medium text-amber-200">
                  Moderate Risk
                </span>
              </div>

              <div className="mt-4 grid grid-cols-2 gap-3">
                <div className="rounded-lg border border-white/10 bg-white/5 p-3">
                  <p className="text-[11px] text-[#b7e4c7]/75">Grain Moisture</p>
                  <p className="mt-1 font-mono text-lg font-semibold tabular-nums text-white">
                    14.2%
                  </p>
                  <p className="text-[11px] text-amber-300">Safe max 13.0%</p>
                </div>
                <div className="rounded-lg border border-white/10 bg-white/5 p-3">
                  <p className="text-[11px] text-[#b7e4c7]/75">Core Temp</p>
                  <p className="mt-1 font-mono text-lg font-semibold tabular-nums text-white">
                    28.4 °C
                  </p>
                  <p className="text-[11px] text-[#b7e4c7]/75">RH 68.5%</p>
                </div>
                <div className="rounded-lg border border-white/10 bg-white/5 p-3">
                  <p className="text-[11px] text-[#b7e4c7]/75">CO2 Concentration</p>
                  <p className="mt-1 font-mono text-lg font-semibold tabular-nums text-white">
                    940 ppm
                  </p>
                  <p className="text-[11px] text-[#b7e4c7]/75">Hermetic seal check</p>
                </div>
                <div className="rounded-lg border border-white/10 bg-white/5 p-3">
                  <p className="text-[11px] text-[#b7e4c7]/75">Source Tracking</p>
                  <p className="mt-1 text-xs font-semibold text-white">Probe & Simulator</p>
                  <p className="text-[11px] text-[#b7e4c7]/75">Separated logs</p>
                </div>
              </div>

              <div className="mt-4 flex items-start gap-2.5 rounded-lg border border-amber-400/25 bg-amber-500/10 p-3 text-xs text-amber-100">
                <BellRing className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" />
                <span>
                  Inspection notice: moisture rose +1.2% above safe baseline; schedule grain
                  sampling or aeration cycle.
                </span>
              </div>
            </div>
          </div>
        </section>

        <section className="space-y-5">
          <div>
            <h2 className="font-display text-xl font-bold tracking-tight text-[#143326] sm:text-2xl">
              How storage monitoring works
            </h2>
            <p className="mt-1 text-sm text-[#56615b]">
              From bin registration to actionable spoilage alerts in three steps.
            </p>
          </div>
          <div className="grid gap-4 md:grid-cols-3">
            {WORKFLOW_STEPS.map((item) => (
              <div
                key={item.step}
                className="rounded-2xl border border-[#dfe4dc] bg-white p-5 shadow-[0_1px_2px_rgba(20,51,38,0.04)]"
              >
                <span className="font-mono text-xs font-semibold text-[#2d6a4f]">
                  STEP {item.step}
                </span>
                <h3 className="mt-2 font-display text-base font-semibold text-[#151f1a]">
                  {item.title}
                </h3>
                <p className="mt-1.5 text-sm leading-relaxed text-[#56615b]">
                  {item.detail}
                </p>
              </div>
            ))}
          </div>
        </section>

        <section className="rounded-2xl border border-[#dfe4dc] bg-white p-6 shadow-[0_1px_2px_rgba(20,51,38,0.04)] sm:p-8">
          <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-xl font-bold tracking-tight text-[#143326]">
                Role-scoped access for every team
              </h2>
              <p className="mt-1 text-sm text-[#56615b]">
              Built for independent grain farms and cooperative warehouse teams.
            </p>
            </div>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#badec8] bg-[#e7f3ec] px-3 py-1 text-xs font-medium text-[#143326]">
              <ShieldCheck className="h-3.5 w-3.5" />
              Private Storage Isolation
            </span>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            {ROLES.map((r) => (
              <div
                key={r.title}
                className="rounded-xl border border-[#dfe4dc] bg-[#f6f7f3] p-4"
              >
                <div className="flex items-center gap-2 text-sm font-semibold text-[#143326]">
                  <CheckCircle2 className="h-4 w-4 text-[#2d6a4f]" />
                  {r.title}
                </div>
                <p className="mt-2 text-xs leading-relaxed text-[#56615b]">{r.summary}</p>
              </div>
            ))}
          </div>
        </section>
      </main>

      <footer className="border-t border-[#dfe4dc] bg-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-6 text-xs text-[#56615b] sm:px-6">
          <span className="flex items-center gap-2 font-medium text-[#143326]">
            <Thermometer className="h-3.5 w-3.5 text-[#2d6a4f]" />
            GrainGuard AI · Post-Harvest Storage Protection
          </span>
          <div className="flex items-center gap-4">
            <Link href="/login" className="hover:text-[#143326]">
              Sign In
            </Link>
            <Link href="/register" className="hover:text-[#143326]">
              Create Account
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
