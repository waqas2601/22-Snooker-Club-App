"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { FiDownload } from "react-icons/fi";
import PageHeader from "@/components/shell/PageHeader";
import { useApp } from "@/components/shell/AppContext";
import StatTile from "@/components/ui/StatTile";
import Badge from "@/components/ui/Badge";
import { ErrorState } from "@/components/ui/States";
import { ChartCard, Heatmap, MoneyArea, MoneyBars, RankBars, ShareBar } from "@/components/charts";
import { qs, useApi } from "@/lib/client/api";
import { formatDayKey, formatHour, formatMoney, formatMonthKey, formatNumber } from "@/lib/format";
import { addDays, businessDayKey } from "@/lib/time";
import { MEMBERSHIP_LABELS, PAYMENT_LABELS, PAYMENT_METHODS, ROLE_LABELS, WEEKDAYS, type Membership, type PaymentMethod, type Role } from "@/lib/constants";

interface Summary {
  from: string;
  to: string;
  totals: {
    revenue: number;
    sessions: number;
    averageBill: number;
    timeCharge: number;
    extras: number;
    discounts: number;
    hoursPlayed: number;
    uniqueCustomers: number;
    walkIns: number;
    occupancy: number | null;
    topups: number;
    topupCount: number;
    voids: number;
    gamesCharge: number;
    frames: number;
    splitBills: number;
    creditGiven: number;
    creditCollected: number;
    creditPayments: number;
    creditReversed: number;
    creditWrittenOff: number;
    creditOutstanding: number;
    creditCustomers: number;
    creditOverdue: number;
    creditOverdueAmount: number;
  };
  pricingMix: { pricing: "hourly" | "per_game"; revenue: number; sessions: number }[];
  daily: { day: string; revenue: number; sessions: number }[];
  monthly: { month: string; revenue: number; sessions: number }[];
  paymentMix: { method: PaymentMethod; revenue: number; sessions: number }[];
  topCustomers: { id: string; name: string; membership: Membership; spent: number; visits: number; hours: number }[];
  tables: { id: string; name: string; revenue: number; hours: number; sessions: number; games: number }[];
  products: { name: string; qty: number; revenue: number }[];
  staff: { name: string; role: Role | null; sessions: number; revenue: number }[];
  heatmap: number[][];
  hourly: { hour: number; tables: number }[];
}

export default function ReportsView() {
  const { settings } = useApp();
  const router = useRouter();
  const pathname = usePathname();
  const sp = useSearchParams();
  const today = businessDayKey(Date.now(), settings.timezone, settings.dayStartHour);
  const monthStart = `${today.slice(0, 7)}-01`;
  const lastMonthEnd = addDays(monthStart, -1);
  const lastMonthStart = `${lastMonthEnd.slice(0, 7)}-01`;

  const presets = [
    { label: "This month", from: monthStart, to: today },
    { label: "Last month", from: lastMonthStart, to: lastMonthEnd },
    { label: "30 days", from: addDays(today, -29), to: today },
    { label: "90 days", from: addDays(today, -89), to: today },
    { label: "6 months", from: addDays(today, -182), to: today },
  ];
  const from = sp.get("from") ?? presets[2].from;
  const to = sp.get("to") ?? presets[2].to;
  const invalid = from > to;
  const set = (f: string, t: string) => router.replace(`${pathname}${qs({ from: f, to: t })}`, { scroll: false });

  const { data, error, loading, reload } = useApi<Summary>(invalid ? null : `/api/reports/summary${qs({ from, to })}`);
  const days = data?.daily.length ?? 0;
  const t = data?.totals;

  // Hours of the business day (from the day-start hour) that saw any play.
  const order = Array.from({ length: 24 }, (_, i) => (settings.dayStartHour + i) % 24);
  const active = data ? order.filter((h) => data.heatmap.some((row) => row[h] > 0.02)) : [];
  const hours = active.length ? order.slice(order.indexOf(active[0]), order.indexOf(active[active.length - 1]) + 1) : [];
  const busiest = data ? [...data.hourly].sort((a, b) => b.tables - a.tables)[0] : null;
  let busiestDay = { d: 0, v: 0 };
  data?.heatmap.forEach((row, d) => {
    const v = row.reduce((a, b) => a + b, 0);
    if (v > busiestDay.v) busiestDay = { d, v };
  });

  return (
    <>
      <PageHeader
        title="Reports"
        description={`${formatDayKey(from, true)} – ${formatDayKey(to, true)} · business days start at ${formatHour(settings.dayStartHour)}`}
        actions={
          <a className="btn btn-secondary" href={`/api/sessions/export${qs({ from, to })}`} download>
            <FiDownload aria-hidden="true" /> Export CSV
          </a>
        }
      />

      <section className="card card-pad mb-4 sm:mb-6 flex flex-col lg:flex-row lg:items-end gap-3" aria-label="Date range">
        <div className="segmented overflow-x-auto max-w-full" role="group" aria-label="Quick ranges">
          {presets.map((p) => (
            <button key={p.label} type="button" aria-pressed={p.from === from && p.to === to} onClick={() => set(p.from, p.to)}>
              {p.label}
            </button>
          ))}
        </div>
        <div className="flex gap-3 lg:ml-auto">
          <div>
            <label className="label" htmlFor="r-from">
              From
            </label>
            <input id="r-from" type="date" className="input" value={from} max={today} onChange={(e) => e.target.value && set(e.target.value, to)} aria-invalid={invalid || undefined} />
          </div>
          <div>
            <label className="label" htmlFor="r-to">
              To
            </label>
            <input id="r-to" type="date" className="input" value={to} max={today} onChange={(e) => e.target.value && set(from, e.target.value)} aria-invalid={invalid || undefined} />
          </div>
        </div>
        {invalid && <p className="field-error">The start date is after the end date.</p>}
      </section>

      {error && (
        <div className="card">
          <ErrorState message={error} onRetry={() => reload()} />
        </div>
      )}
      {!data && !error && !invalid && (
        <div className="space-y-4" aria-busy="true">
          <div className="grid grid-cols-2 xl:grid-cols-4 gap-4">
            {Array.from({ length: 8 }, (_, i) => (
              <div key={i} className="skeleton h-28 rounded-2xl" />
            ))}
          </div>
          <div className="skeleton h-80 rounded-2xl" />
        </div>
      )}

      {data && t && (
        <div className={`space-y-4 sm:space-y-6 transition-opacity ${loading ? "opacity-60" : ""}`}>
          <div className="grid gap-3 sm:gap-4 grid-cols-2 xl:grid-cols-4">
            <StatTile label="Income" value={formatMoney(t.revenue)} sub={`${formatMoney(Math.round(t.revenue / Math.max(1, days)))} per day on average`} />
            <StatTile label="Games" value={formatNumber(t.sessions)} sub={`Average bill ${formatMoney(t.averageBill)}`} />
            <StatTile label="Occupancy" value={t.occupancy == null ? "—" : `${t.occupancy.toFixed(0)}%`} sub={`${formatNumber(t.hoursPlayed)} table-hours during opening hours`} />
            <StatTile label="Customers" value={formatNumber(t.uniqueCustomers)} sub={`registered · plus ${formatNumber(t.walkIns)} walk-in games`} />
            <StatTile label="Hourly table time" value={formatMoney(t.timeCharge)} sub="Timed games, before discounts" />
            <StatTile label="Per-game charges" value={formatMoney(t.gamesCharge)} sub={`${formatNumber(t.frames)} frames and games counted`} />
            <StatTile label="Canteen sales" value={formatMoney(t.extras)} sub="Drinks and snacks on bills" />
            <StatTile label="Discounts given" value={formatMoney(t.discounts)} sub={`${t.voids} game${t.voids === 1 ? "" : "s"} voided`} />
            <StatTile label="Prepaid top-ups" value={formatMoney(t.topups)} sub={`${t.topupCount} top-up${t.topupCount === 1 ? "" : "s"} collected`} />
            <StatTile label="Credit given" value={formatMoney(t.creditGiven)} sub={`Bills put on credit · ${formatNumber(t.splitBills)} split bills`} />
            <StatTile
              label="Credit collected"
              value={formatMoney(t.creditCollected)}
              sub={`${t.creditPayments} repayment${t.creditPayments === 1 ? "" : "s"}${t.creditReversed ? ` · ${formatMoney(t.creditReversed)} reversed by voids` : ""}${
                t.creditWrittenOff ? ` · ${formatMoney(t.creditWrittenOff)} written off` : ""
              }`}
            />
            <StatTile
              label="Credit outstanding now"
              value={formatMoney(t.creditOutstanding)}
              sub={`${t.creditCustomers} customers · ${t.creditOverdue} overdue (${formatMoney(t.creditOverdueAmount)})`}
            />
          </div>

          <ChartCard
            title="Daily income"
            description="Paid bills per business day"
            table={{ head: ["Day", "Games", "Income"], rows: data.daily.map((d) => [formatDayKey(d.day, true), d.sessions, formatMoney(d.revenue)]) }}
          >
            {days > 45 ? (
              <MoneyArea data={data.daily} xFormat={(d) => formatDayKey(d)} height={260} />
            ) : (
              <MoneyBars data={data.daily} xKey="day" xFormat={(d) => formatDayKey(d)} height={260} />
            )}
          </ChartCard>

          <div className="grid gap-4 sm:gap-6 xl:grid-cols-2">
            <ChartCard
              title="Monthly income"
              description={data.monthly.length > 1 ? "First and last month may be partial" : "Only one month in this range"}
              table={{ head: ["Month", "Games", "Income"], rows: data.monthly.map((m) => [formatMonthKey(m.month), m.sessions, formatMoney(m.revenue)]) }}
            >
              <MoneyBars data={data.monthly} xKey="month" xFormat={formatMonthKey} height={240} />
            </ChartCard>
            <ChartCard title="How customers paid" description="Share of income by payment method (split bills counted per share)">
              {data.paymentMix.length ? (
                <ShareBar
                  parts={PAYMENT_METHODS.map((m, i) => ({
                    label: PAYMENT_LABELS[m],
                    value: data.paymentMix.find((p) => p.method === m)?.revenue ?? 0,
                    slot: i + 1,
                  })).filter((p) => p.value > 0)}
                />
              ) : (
                <p className="text-sm muted">No payments in this range.</p>
              )}
            </ChartCard>
          </div>

          <ChartCard
            title="Hourly vs per-game"
            description="Income by how games were charged"
            table={{ head: ["Pricing", "Games", "Income"], rows: data.pricingMix.map((p) => [p.pricing === "per_game" ? "Per game" : "Hourly", p.sessions, formatMoney(p.revenue)]) }}
          >
            {data.pricingMix.length ? (
              <ShareBar
                parts={(["hourly", "per_game"] as const)
                  .map((k, i) => {
                    const p = data.pricingMix.find((x) => x.pricing === k);
                    return { label: `${k === "hourly" ? "Hourly" : "Per game"} · ${formatNumber(p?.sessions ?? 0)} games`, value: p?.revenue ?? 0, slot: i + 1 };
                  })
                  .filter((x) => x.value > 0)}
              />
            ) : (
              <p className="text-sm muted">No games in this range.</p>
            )}
          </ChartCard>

          <ChartCard
            title="Busiest hours"
            description={
              busiest && busiest.tables > 0
                ? `Average tables in use. Peak: ${WEEKDAYS[busiestDay.d]}s, around ${formatHour(busiest.hour)} (${busiest.tables.toFixed(1)} tables on an average day).`
                : "Average tables in use by weekday and hour"
            }
            table={{
              head: ["Hour", ...[1, 2, 3, 4, 5, 6, 0].map((d) => WEEKDAYS[d].slice(0, 3))],
              rows: hours.map((h) => [formatHour(h), ...[1, 2, 3, 4, 5, 6, 0].map((d) => data.heatmap[d][h].toFixed(1))]),
            }}
          >
            {hours.length ? <Heatmap grid={data.heatmap} hours={hours} maxTables={data.tables.length} /> : <p className="text-sm muted">No play in this range.</p>}
          </ChartCard>

          <div className="grid gap-4 sm:gap-6 xl:grid-cols-2">
            <ChartCard
              title="Revenue per table"
              description="Hourly time + per-game charges, before extras and discounts"
              table={{ head: ["Table", "Games", "Hours", "Per-game part", "Revenue"], rows: data.tables.map((x) => [x.name, x.sessions, x.hours, formatMoney(x.games), formatMoney(x.revenue)]) }}
            >
              {data.tables.length ? (
                <RankBars
                  rows={data.tables.map((x) => ({
                    label: x.name,
                    value: x.revenue,
                    sub: `${formatNumber(x.sessions)} games · ${formatNumber(x.hours)} h${x.games ? ` · ${formatMoney(x.games)} per-game` : ""}`,
                  }))}
                />
              ) : (
                <p className="text-sm muted">No games in this range.</p>
              )}
            </ChartCard>

            <section className="card overflow-hidden" aria-labelledby="topc">
              <div className="px-4 sm:px-5 pt-4 pb-3">
                <h2 id="topc" className="section-title">
                  Top customers
                </h2>
                <p className="text-xs subtle mt-0.5">By amount spent in this range</p>
              </div>
              {data.topCustomers.length === 0 ? (
                <p className="px-5 pb-5 text-sm muted">No registered customers played in this range.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>#</th>
                        <th>Customer</th>
                        <th className="text-right">Visits</th>
                        <th className="text-right hidden sm:table-cell">Hours</th>
                        <th className="text-right">Spent</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.topCustomers.map((c, i) => (
                        <tr key={c.id}>
                          <td className="subtle tabular-nums">{i + 1}</td>
                          <td>
                            <Link href={`/customers/${c.id}`} className="font-medium hover:underline">
                              {c.name}
                            </Link>{" "}
                            {c.membership !== "none" && <Badge tone={c.membership === "gold" ? "gold" : "gray"}>{MEMBERSHIP_LABELS[c.membership]}</Badge>}
                          </td>
                          <td className="num">{c.visits}</td>
                          <td className="num hidden sm:table-cell">{c.hours}</td>
                          <td className="num font-semibold">{formatMoney(c.spent)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </div>

          <div className="grid gap-4 sm:gap-6 xl:grid-cols-2">
            <ChartCard
              title="Best-selling extras"
              table={{ head: ["Item", "Sold", "Revenue"], rows: data.products.map((p) => [p.name, p.qty, formatMoney(p.revenue)]) }}
            >
              {data.products.length ? (
                <RankBars rows={data.products.map((p) => ({ label: p.name, value: p.revenue, sub: `${formatNumber(p.qty)} sold` }))} colorVar="var(--series-3)" />
              ) : (
                <p className="text-sm muted">No extras sold in this range.</p>
              )}
            </ChartCard>
            <section className="card overflow-hidden" aria-labelledby="staff-h">
              <div className="px-4 sm:px-5 pt-4 pb-3">
                <h2 id="staff-h" className="section-title">
                  Bills closed by staff
                </h2>
              </div>
              <div className="overflow-x-auto">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Staff member</th>
                      <th className="text-right">Bills</th>
                      <th className="text-right">Taken</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.staff.map((s) => (
                      <tr key={s.name}>
                        <td>
                          {s.name} {s.role && <span className="text-xs subtle">· {ROLE_LABELS[s.role]}</span>}
                        </td>
                        <td className="num">{formatNumber(s.sessions)}</td>
                        <td className="num font-medium">{formatMoney(s.revenue)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          </div>
        </div>
      )}
    </>
  );
}
