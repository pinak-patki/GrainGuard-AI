import React from "react";

export type BadgeTone = "healthy" | "moderate" | "high" | "critical" | "neutral";

const TONE_STYLES: Record<BadgeTone, string> = {
  healthy: "bg-[#e7f3ec] text-[#143326] border-[#badec8]",
  moderate: "bg-amber-50 text-amber-900 border-amber-200/90",
  high: "bg-orange-50 text-orange-900 border-orange-200/90",
  critical: "bg-red-50 text-red-900 border-red-200/90",
  neutral: "bg-[#f0f2ec] text-[#3d4741] border-[#dfe4dc]",
};

const DOT_STYLES: Record<BadgeTone, string> = {
  healthy: "bg-[#2d6a4f]",
  moderate: "bg-amber-500",
  high: "bg-orange-500",
  critical: "bg-red-600",
  neutral: "bg-[#6c7871]",
};

interface StatusBadgeProps {
  label: string;
  tone?: BadgeTone;
}

export function StatusBadge({ label, tone = "neutral" }: StatusBadgeProps) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-0.5 text-[11px] font-medium tracking-tight ${TONE_STYLES[tone]}`}
    >
      <span aria-hidden="true" className={`h-1.5 w-1.5 rounded-full ${DOT_STYLES[tone]}`} />
      {label}
    </span>
  );
}
