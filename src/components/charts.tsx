"use client";

// Chart building blocks. Colours come from CSS variables (validated palette,
// separate light and dark steps), marks are thin with rounded data ends, the
// grid is recessive, every chart has a hover tooltip and a table view.
import { useState } from "react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,

} from "recharts";
import { formatHour, formatMoney, formatNumber } from "@/lib/format";
import { WEEKDAYS } from "@/lib/constants";

const AXIS = { fontSize: 11, fill: "var(--text-3)" };

export function compactMoney(v: number): string {
  if (v >= 1_000_000) return `${(v / 1_000_000).toFixed(v >= 10_000_000 ? 0 : 1)}M`;
  if (v >= 1_000) return `${Math.round(v / 1_000)}k`;
  return String(v);
}

function TipBox({ title, rows }: { title: string; rows: [string, string][] }) {
  return (
    <div className="rounded-xl border border-line bg-surface shadow-pop px-3 py-2 text-xs">
      <p className="font-semibold text-ink mb-1">{title}</p>
      {rows.map(([k, v]) => (
        <p key={k} className="flex justify-between gap-4">
          <span className="muted">{k}</span>
          <span className="tabular-nums text-ink font-medium">{v}</span>
        </p>
      ))}
    </div>
  );
}

export function ChartCard({
  title,
  description,
  children,
  table,
  action,
}: {
  title: string;
  description?: string;
  children: React.ReactNode;
  table?: { head: string[]; rows: (string | number)[][] };
  action?: React.ReactNode;
}) {
  const [showTable, setShowTable] = useState(false);
  return (
    <section className="card card-pad min-w-0" aria-label={title}>
      <div className="flex items-start justify-between gap-3 mb-3">
        <div>
          <h2 className="section-title">{title}</h2>
          {description && <p className="text-xs subtle mt-0.5">{description}</p>}
        </div>
        <div className="flex items-center gap-2">
          {action}
          {table && (
            <button type="button" className="btn btn-ghost btn-sm" aria-pressed={showTable} onClick={() => setShowTable((s) => !s)}>
              {showTable ? "Chart" : "Table"}
            </button>
          )}
        </div>
      </div>
      {showTable && table ? (
        <div className="max-h-80 overflow-auto rounded-xl border border-line">
          <table className="data-table">
            <thead>
              <tr>
                {table.head.map((h, i) => (
                  <th key={h} className={i > 0 ? "text-right" : ""}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {table.rows.map((r, i) => (
                <tr key={i}>
                  {r.map((c, j) => (
                    <td key={j} className={j > 0 ? "num" : ""}>
                      {c}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        children
      )}
    </section>
  );
}

/** Single-series vertical bars (e.g. income per day / month). */
export function MoneyBars({
  data,
  xKey,
  xFormat,
  height = 240,
  highlightLast,
}: {
  data: { revenue: number; sessions: number; [k: string]: string | number }[];
  xKey: string;
  xFormat: (v: string) => string;
  height?: number;
  highlightLast?: boolean;
}) {
  return (
    <div style={{ height }} role="img" aria-label="Bar chart of income">
      <ResponsiveContainer width="100%" height="100%" minWidth={0} initialDimension={{ width: 600, height }}>
        <BarChart data={data} margin={{ top: 4, right: 4, left: -8, bottom: 0 }} barCategoryGap="22%">
          <CartesianGrid vertical={false} stroke="var(--grid)" />
          <XAxis dataKey={xKey} tickFormatter={xFormat} tick={AXIS} tickLine={false} axisLine={{ stroke: "var(--border)" }} interval="preserveStartEnd" minTickGap={14} />
          <YAxis tickFormatter={compactMoney} tick={AXIS} tickLine={false} axisLine={false} width={44} />
          <Tooltip
            cursor={{ fill: "var(--surface-3)", opacity: 0.6 }}
            content={({ active, payload }) =>
              active && payload?.length ? (
                <TipBox
                  title={xFormat(String(payload[0].payload[xKey]))}
                  rows={[
                    ["Income", formatMoney(payload[0].payload.revenue)],
                    ["Games", formatNumber(payload[0].payload.sessions)],
                  ]}
                />
              ) : null
            }
          />
          <Bar
            dataKey="revenue"
            fill="var(--series-1)"
            radius={[4, 4, 0, 0]}
            maxBarSize={36}
            shape={
              highlightLast
                ? (props: unknown) => {
                    const p = props as { x: number; y: number; width: number; height: number; index: number };
                    const last = p.index === data.length - 1;
                    return (
                      <rect
                        x={p.x}
                        y={p.y}
                        width={p.width}
                        height={Math.max(0, p.height)}
                        rx={4}
                        fill="var(--series-1)"
                        fillOpacity={last ? 0.45 : 1}
                      />
                    );
                  }
                : undefined
            }
          />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

/** Single-series area over time, for long daily ranges. */
export function MoneyArea({ data, xFormat, height = 240 }: { data: { day: string; revenue: number; sessions: number }[]; xFormat: (v: string) => string; height?: number }) {
  return (
    <div style={{ height }} role="img" aria-label="Line chart of daily income">
      <ResponsiveContainer width="100%" height="100%" minWidth={0} initialDimension={{ width: 600, height }}>
        <AreaChart data={data} margin={{ top: 4, right: 4, left: -8, bottom: 0 }}>
          <defs>
            <linearGradient id="areaFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--series-1)" stopOpacity={0.25} />
              <stop offset="100%" stopColor="var(--series-1)" stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid vertical={false} stroke="var(--grid)" />
          <XAxis dataKey="day" tickFormatter={xFormat} tick={AXIS} tickLine={false} axisLine={{ stroke: "var(--border)" }} minTickGap={28} />
          <YAxis tickFormatter={compactMoney} tick={AXIS} tickLine={false} axisLine={false} width={44} />
          <Tooltip
            cursor={{ stroke: "var(--text-3)", strokeDasharray: "3 3" }}
            content={({ active, payload }) =>
              active && payload?.length ? (
                <TipBox
                  title={xFormat(payload[0].payload.day)}
                  rows={[
                    ["Income", formatMoney(payload[0].payload.revenue)],
                    ["Games", formatNumber(payload[0].payload.sessions)],
                  ]}
                />
              ) : null
            }
          />
          <Area type="monotone" dataKey="revenue" stroke="var(--series-1)" strokeWidth={2} fill="url(#areaFill)" activeDot={{ r: 4, strokeWidth: 2, stroke: "var(--surface)" }} />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

/** Horizontal ranked bars with direct value labels (tables, products…). */
export function RankBars({
  rows,
  format = formatMoney,
  colorVar = "var(--series-1)",
}: {
  rows: { label: string; value: number; sub?: string }[];
  format?: (v: number) => string;
  colorVar?: string;
}) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <ul className="space-y-2.5">
      {rows.map((r) => (
        <li key={r.label} className="group" title={r.sub ? `${r.label}: ${format(r.value)} · ${r.sub}` : undefined}>
          <div className="flex items-baseline justify-between gap-3 text-sm">
            <span className="truncate text-ink">{r.label}</span>
            <span className="tabular-nums font-medium text-ink shrink-0">{format(r.value)}</span>
          </div>
          <div className="mt-1 h-2 rounded-full bg-surface-2 overflow-hidden">
            <div className="h-full rounded-full transition-[width]" style={{ width: `${(r.value / max) * 100}%`, background: colorVar }} />
          </div>
          {r.sub && <p className="text-[11px] subtle mt-0.5">{r.sub}</p>}
        </li>
      ))}
    </ul>
  );
}

/** Part-to-whole as one stacked bar + legend (payment methods). Fixed slot order. */
export function ShareBar({ parts }: { parts: { label: string; value: number; slot: number }[] }) {
  const total = parts.reduce((a, p) => a + p.value, 0) || 1;
  return (
    <div>
      <div className="flex h-4 w-full gap-[2px] overflow-hidden rounded-full" role="img" aria-label="Share of income by payment method">
        {parts.map((p) =>
          p.value > 0 ? <div key={p.label} title={`${p.label}: ${formatMoney(p.value)}`} style={{ width: `${(p.value / total) * 100}%`, background: `var(--series-${p.slot})` }} /> : null,
        )}
      </div>
      <ul className="mt-4 space-y-2">
        {parts.map((p) => (
          <li key={p.label} className="flex items-center gap-2.5 text-sm">
            <span className="h-2.5 w-2.5 rounded-sm shrink-0" style={{ background: `var(--series-${p.slot})` }} aria-hidden="true" />
            <span className="flex-1 text-ink">{p.label}</span>
            <span className="tabular-nums muted w-12 text-right">{((p.value / total) * 100).toFixed(0)}%</span>
            <span className="tabular-nums font-medium text-ink w-28 text-right">{formatMoney(p.value)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Weekday × hour heatmap of average tables in use (one-hue sequential). */
export function Heatmap({ grid, hours, maxTables }: { grid: number[][]; hours: number[]; maxTables: number }) {
  const max = Math.max(0.01, ...grid.flat());
  const order = [1, 2, 3, 4, 5, 6, 0]; // Mon..Sun
  return (
    <div className="overflow-x-auto">
      <table className="border-separate" style={{ borderSpacing: 2 }} aria-label="Average tables in use by weekday and hour">
        <thead>
          <tr>
            <th className="sr-only">Day</th>
            {hours.map((h) => (
              <th key={h} scope="col" className="text-[10px] font-medium subtle px-0.5 text-center">
                {h % 2 === 0 ? formatHour(h) : <span className="sr-only">{formatHour(h)}</span>}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {order.map((d) => (
            <tr key={d}>
              <th scope="row" className="text-[11px] font-medium muted pr-2 text-left whitespace-nowrap">
                {WEEKDAYS[d].slice(0, 3)}
              </th>
              {hours.map((h) => {
                const v = grid[d][h];
                const t = v / max;
                return (
                  <td
                    key={h}
                    title={`${WEEKDAYS[d]} ${formatHour(h)}: ${v.toFixed(1)} of ${maxTables} tables in use on average`}
                    className="h-7 min-w-[26px] rounded-[4px] text-center"
                    style={{
                      background: v > 0.05 ? `color-mix(in oklab, var(--series-1) ${Math.round(12 + t * 88)}%, var(--surface-2))` : "var(--surface-2)",
                    }}
                  >
                    <span className="sr-only">{v.toFixed(1)}</span>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
      <div className="mt-3 flex items-center gap-2 text-[11px] subtle">
        <span>Quiet</span>
        <span className="h-2 w-28 rounded-full" style={{ background: "linear-gradient(90deg, color-mix(in oklab, var(--series-1) 12%, var(--surface-2)), var(--series-1))" }} />
        <span>Busy ({max.toFixed(1)} tables)</span>
      </div>
    </div>
  );
}
