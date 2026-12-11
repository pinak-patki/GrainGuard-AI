import React from "react";

export type BadgeTone = "healthy" | "moderate" | "high" | "critical" | "neutral";

const TONE_STYLES: Record<BadgeTone, string> = {
  healthy: "bg-[#e9f5ee] text-[#1b4332] border-[#b7e4c7]",
  moderate: "bg-amber-50 text-amber-800 border-amber-200",
  high: "bg-orange-50 text-orange-800 border-orange-200",
  critical: "bg-red-50 text-red-800 border-red-200",
  neutral: "bg-neutral-100 text-neutral-700 border-neutral-200",
};

interface StatusBadgeProps {
  label: string;
  tone?: BadgeTone;
}

export function StatusBadge({ label, tone = "neutral" }: StatusBadgeProps) {
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${TONE_STYLES[tone]}`}
    >
      {label}
    </span>
  );
}
