"use client";

import React from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

const LEVEL_COLORS: Record<string, string> = {
  Low: "#2d6a4f",
  Moderate: "#d97706",
  High: "#ea580c",
  Critical: "#dc2626",
  Unassessed: "#9ca3af",
};

export function RiskDistributionChart({
  data,
}: {
  data: { level: string; count: number }[];
}) {
  const total = data.reduce((sum, item) => sum + item.count, 0);

  if (total === 0) {
    return (
      <div className="flex h-64 items-center justify-center rounded-lg border border-dashed border-[#e2e6df] bg-[#f7f8f5] text-sm text-[#5b6660]">
        Register grain batches to view risk distribution.
      </div>
    );
  }

  return (
    <div className="h-72 w-full min-w-0">
      <ResponsiveContainer width="100%" height={288} minWidth={0}>
        <BarChart data={data} margin={{ top: 8, right: 16, left: -16, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#e2e6df" />
          <XAxis dataKey="level" tick={{ fontSize: 11, fill: "#5b6660" }} />
          <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: "#5b6660" }} />
          <Tooltip
            contentStyle={{
              backgroundColor: "#ffffff",
              borderColor: "#e2e6df",
              borderRadius: "8px",
              fontSize: "12px",
            }}
          />
          <Bar dataKey="count" name="Batches" radius={[6, 6, 0, 0]} isAnimationActive={false}>
            {data.map((entry) => (
              <Cell
                key={entry.level}
                fill={LEVEL_COLORS[entry.level] || "#6b7280"}
              />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
