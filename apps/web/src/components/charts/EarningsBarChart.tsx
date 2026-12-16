"use client";

import React from "react";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from "recharts";
import { formatUsd } from "@/lib/utils";

export default function EarningsBarChart({
  data,
}: {
  data: Array<{ date: string; amountUsd: number }>;
}) {
  return (
    <div className="h-60 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data}>
          <CartesianGrid stroke="#2C313C" strokeDasharray="3 3" vertical={false} />
          <XAxis
            dataKey="date"
            tick={{ fill: "#949BA8", fontSize: 11 }}
            axisLine={{ stroke: "#2C313C" }}
            tickLine={false}
          />
          <YAxis
            tick={{ fill: "#949BA8", fontSize: 11 }}
            axisLine={false}
            tickLine={false}
            tickFormatter={(v) => `$${v}`}
          />
          <Tooltip
            contentStyle={{
              backgroundColor: "#111318",
              borderColor: "#2C313C",
              borderRadius: "6px",
              fontSize: "12px",
              color: "#F5F5F0",
            }}
            formatter={(val: number) => [formatUsd(val), "Earned"]}
          />
          <Bar
            dataKey="amountUsd"
            fill="#B7F34A"
            radius={[4, 4, 0, 0]}
            maxBarSize={44}
          />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
