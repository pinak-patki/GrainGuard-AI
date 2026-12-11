"use client";

import React from "react";
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { DashboardTrendPoint } from "@/types/domain";

export function EnvironmentalTrendsChart({ data }: { data: DashboardTrendPoint[] }) {
  if (data.length === 0) {
    return (
      <div className="flex h-64 items-center justify-center rounded-lg border border-dashed border-[#e2e6df] bg-[#f7f8f5] text-sm text-[#5b6660]">
        No environmental readings recorded yet. Sensor & simulator trends will appear here once Phase 4 readings arrive.
      </div>
    );
  }

  const formatted = data.map((point) => ({
    ...point,
    timeLabel: new Date(point.recorded_at).toLocaleTimeString([], {
      hour: "2-digit",
      minute: "2-digit",
    }),
  }));

  return (
    <div className="h-72 w-full min-w-0">
      <ResponsiveContainer width="100%" height={288} minWidth={0}>
        <LineChart data={formatted} margin={{ top: 8, right: 16, left: -12, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#e2e6df" />
          <XAxis dataKey="timeLabel" tick={{ fontSize: 11, fill: "#5b6660" }} />
          <YAxis tick={{ fontSize: 11, fill: "#5b6660" }} />
          <Tooltip
            contentStyle={{
              backgroundColor: "#ffffff",
              borderColor: "#e2e6df",
              borderRadius: "8px",
              fontSize: "12px",
            }}
          />
          <Legend wrapperStyle={{ fontSize: "12px" }} />
          <Line
            type="monotone"
            dataKey="temperature_c"
            name="Temp (°C)"
            stroke="#dc2626"
            strokeWidth={2}
            dot={{ r: 2 }}
            isAnimationActive={false}
          />
          <Line
            type="monotone"
            dataKey="grain_moisture_pct"
            name="Moisture (%)"
            stroke="#1b4332"
            strokeWidth={2}
            dot={{ r: 2 }}
            isAnimationActive={false}
          />
          <Line
            type="monotone"
            dataKey="relative_humidity_pct"
            name="Humidity (%)"
            stroke="#2563eb"
            strokeWidth={2}
            dot={{ r: 2 }}
            isAnimationActive={false}
          />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}
