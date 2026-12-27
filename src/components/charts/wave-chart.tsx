"use client";

import { CartesianGrid, LabelList, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { axisTicks } from "@/domain/metrics/ticks";
import { useI18n } from "../i18n-provider";

const TICK = { fill: "var(--color-muted)", fontSize: 13 };

/** Mean score of one unchanging group over time. */
export function WaveChart({ points, min, max, label }: { points: { label: string; mean: number }[]; min: number; max: number; label: string }) {
  const { number } = useI18n();
  const text = (value: unknown) => number(Number(value), 2);
  return (
    <figure>
      <div className="h-56" role="img" aria-label={`${label}: ${points.map((p) => `${p.label} ${text(p.mean)}`).join(", ")}`}>
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={points} margin={{ top: 24, right: 12, bottom: 4, left: 0 }}>
            <CartesianGrid vertical={false} stroke="var(--color-line)" />
            <XAxis dataKey="label" padding={{ left: 48, right: 48 }} tickLine={false} axisLine={{ stroke: "var(--color-field)" }} tick={TICK} interval={0} />
            <YAxis domain={[min, max]} ticks={axisTicks(min, max)} interval={0} width={32} tickLine={false} axisLine={false} tick={TICK} />
            <Tooltip formatter={text} contentStyle={{ borderColor: "var(--color-line)", borderRadius: 6 }} labelStyle={{ fontWeight: 600 }} itemStyle={{ color: "var(--color-ink)" }} />
            <Line
              dataKey="mean"
              name={label}
              type="linear"
              stroke="var(--color-mark-up)"
              strokeWidth={2}
              isAnimationActive={false}
              dot={{ r: 5, fill: "var(--color-mark-up)", stroke: "var(--color-white)", strokeWidth: 2 }}
              activeDot={{ r: 7 }}
            >
              {/* The white edge keeps a number readable where it crosses a grid line. */}
              <LabelList
                dataKey="mean"
                position="top"
                offset={10}
                formatter={text}
                fill="var(--color-ink)"
                fontSize={14}
                fontWeight={700}
                stroke="var(--color-white)"
                strokeWidth={4}
                style={{ paintOrder: "stroke" }}
              />
            </Line>
          </LineChart>
        </ResponsiveContainer>
      </div>
    </figure>
  );
}
