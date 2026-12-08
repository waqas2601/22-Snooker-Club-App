"use client";

import Link from "next/link";
import { FiActivity, FiAlertCircle, FiArrowRight, FiClock, FiCreditCard, FiDollarSign, FiGrid, FiPieChart } from "react-icons/fi";
import PageHeader from "@/components/shell/PageHeader";
import { useApp } from "@/components/shell/AppContext";
import StatTile from "@/components/ui/StatTile";
import Badge from "@/components/ui/Badge";
import { EmptyState, ErrorState } from "@/components/ui/States";
import { ChartCard, MoneyBars } from "@/components/charts";
import { useApi } from "@/lib/client/api";
import { formatDateTime, formatDayKey, formatMoney, formatNumber, formatTime } from "@/lib/format";
import { businessDayKey, zoned } from "@/lib/time";
import { methodLabel } from "@/lib/constants";
import { receiptLabel, type SessionDTO } from "@/lib/serialize";

interface Dashboard {
  todayKey: string;
  today: { revenue: number; sessions: number; averageBill: number; extras: number; hoursPlayed: number; occupancy: number | null; isOpenNow: boolean };
  live: { tables: number; inUse: number; paused: number; runningTotal: number };
  credit: { total: number; customers: number; overdue: number; overdueAmount: number };
  yesterdayRevenue: number;
  trend: { day: string; revenue: number; sessions: number }[];
  recent: SessionDTO[];
  topCustomers: { id: string; name: string; spent: number; visits: number }[];
}

function greeting(tz: string) {
  const h = zoned(Date.now(), tz).hour;
  return h < 5 ? "Good evening" : h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
}

export default function DashboardView() {
  const { user, settings, can } = useApp();
  const tz = settings.timezone;
  const { data, error, reload } = useApi<Dashboard>("/api/reports/dashboard", { refreshMs: 30_000 });

  const dateLabel = data ? formatDayKey(data.todayKey, true) : "";
  const weekday = data ? new Date(`${data.todayKey}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "long", timeZone: "UTC" }) : "";

  return (
    <>
      <PageHeader
        title={`${greeting(tz)}, ${user.name.split(" ")[0]}`}
        description={data ? `${weekday}, ${dateLabel} · ${data.today.isOpenNow ? "the club is open" : "the club is closed right now"}` : "Today at the club"}
        actions={
          <Link href="/tables" className="btn btn-primary">
            <FiGrid aria-hidden="true" /> Go to tables
          </Link>
        }
      />

      {error && !data && (
        <div className="card">
          <ErrorState message={error} onRetry={() => reload()} />
        </div>
      )}

      {!data && !error && (
        <div className="space-y-4" aria-busy="true">
          <div className="grid gap-4 grid-cols-2 xl:grid-cols-4">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="skeleton h-28 rounded-2xl" />
            ))}
          </div>
          <div className="skeleton h-80 rounded-2xl" />
        </div>
      )}

      {data && (
        <div className="space-y-4 sm:space-y-6">
          <div className="grid gap-3 sm:gap-4 grid-cols-2 xl:grid-cols-4">
            <StatTile
              label="Today's income"
              icon={FiDollarSign}
              value={formatMoney(data.today.revenue)}
              sub={`Yesterday ${formatMoney(data.yesterdayRevenue)} · ${formatMoney(data.live.runningTotal)} on open tables`}
            />
            <StatTile
              label="Games paid today"
              icon={FiActivity}
              value={formatNumber(data.today.sessions)}
              sub={data.today.sessions ? `Average bill ${formatMoney(data.today.averageBill)}` : "No games paid yet today"}
            />
            <StatTile
              label="Tables in use"
              icon={FiGrid}
              value={
                <>
                  {data.live.inUse}
                  <span className="text-base font-semibold subtle"> / {data.live.tables}</span>
                </>
              }
              sub={`${data.live.paused} paused · ${data.live.tables - data.live.inUse - data.live.paused} not playing`}
            />
            <StatTile
              label="Occupancy today"
              icon={FiPieChart}
              value={data.today.occupancy == null ? "—" : `${Math.round(data.today.occupancy)}%`}
              sub={`${data.today.hoursPlayed} table-hours played since opening`}
            />
          </div>

          {data.credit.customers > 0 && (
            <Link
              href="/credit"
              className="card card-pad flex flex-wrap items-center gap-x-6 gap-y-2 hover:border-[var(--border-strong)] transition-colors"
              aria-label={`Outstanding credit ${formatMoney(data.credit.total)}, ${data.credit.customers} customers, ${data.credit.overdue} overdue. Open the credit list.`}
            >
              <span className="flex items-center gap-2 text-sm font-semibold">
                <FiCreditCard aria-hidden="true" className="text-amber-600" /> Outstanding credit
              </span>
              <span className="text-xl font-bold tabular-nums">{formatMoney(data.credit.total)}</span>
              <span className="text-sm muted">
                {data.credit.customers} customer{data.credit.customers === 1 ? "" : "s"}
              </span>
              {data.credit.overdue > 0 && (
                <span className="inline-flex items-center gap-1.5 text-sm text-red-700 dark:text-red-400">
                  <FiAlertCircle aria-hidden="true" /> {data.credit.overdue} overdue ({formatMoney(data.credit.overdueAmount)})
                </span>
              )}
              <span className="ml-auto text-sm font-semibold text-[var(--brand)] inline-flex items-center gap-1">
                View list <FiArrowRight aria-hidden="true" />
              </span>
            </Link>
          )}

          <div className="grid gap-4 sm:gap-6 xl:grid-cols-3">
            <div className="xl:col-span-2">
              <ChartCard
                title="Income, last 14 days"
                description="Paid bills per business day. Today (lighter) is still in progress."
                table={{ head: ["Day", "Games", "Income"], rows: data.trend.map((d) => [formatDayKey(d.day), d.sessions, formatMoney(d.revenue)]) }}
                action={
                  can("manager") ? (
                    <Link href="/reports" className="btn btn-ghost btn-sm">
                      Reports <FiArrowRight aria-hidden="true" />
                    </Link>
                  ) : undefined
                }
              >
                <MoneyBars data={data.trend} xKey="day" xFormat={(d) => formatDayKey(d)} highlightLast />
              </ChartCard>
            </div>

            <section className="card card-pad" aria-labelledby="top-c">
              <h2 id="top-c" className="section-title">
                Top customers this month
              </h2>
              {data.topCustomers.length === 0 ? (
                <p className="text-sm muted mt-6">No registered customers have played this month yet.</p>
              ) : (
                <ol className="mt-3 divide-y divide-[var(--border)]">
                  {data.topCustomers.map((c, i) => (
                    <li key={c.id} className="flex items-center gap-3 py-2.5">
                      <span className="w-5 text-xs font-bold subtle tabular-nums">{i + 1}</span>
                      <Link href={`/customers/${c.id}`} className="flex-1 min-w-0 text-sm font-medium truncate hover:underline">
                        {c.name}
                      </Link>
                      <span className="text-xs subtle tabular-nums">{c.visits} visits</span>
                      <span className="text-sm font-semibold tabular-nums w-24 text-right">{formatMoney(c.spent)}</span>
                    </li>
                  ))}
                </ol>
              )}
            </section>
          </div>

          <section className="card overflow-hidden" aria-labelledby="recent-h">
            <div className="flex items-center justify-between px-4 sm:px-5 pt-4 pb-3">
              <h2 id="recent-h" className="section-title">
                Latest payments
              </h2>
              <Link href="/sessions" className="btn btn-ghost btn-sm">
                All sessions <FiArrowRight aria-hidden="true" />
              </Link>
            </div>
            {data.recent.length === 0 ? (
              <EmptyState icon={FiClock} title="No payments yet">
                Finished games will appear here.
              </EmptyState>
            ) : (
              <div className="overflow-x-auto">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Receipt</th>
                      <th>Time</th>
                      <th>Table</th>
                      <th className="hidden sm:table-cell">Customer</th>
                      <th className="hidden md:table-cell">Method</th>
                      <th className="text-right">Total</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.recent.map((s) => (
                      <tr key={s.id}>
                        <td>
                          <Link href={`/sessions/${s.id}`} className="font-mono text-xs hover:underline">
                            {receiptLabel(s.receiptNo)}
                          </Link>
                        </td>
                        <td className="whitespace-nowrap">
                          {businessDayKey(new Date(s.endedAt!).getTime(), tz, settings.dayStartHour) === data.todayKey
                            ? formatTime(s.endedAt!, tz)
                            : formatDateTime(s.endedAt!, tz)}
                        </td>
                        <td className="whitespace-nowrap">{s.tableName}</td>
                        <td className="hidden sm:table-cell truncate max-w-[180px]">{s.customer?.name ?? s.customerName ?? <span className="subtle">Walk-in</span>}</td>
                        <td className="hidden md:table-cell">
                          <Badge tone={s.paymentMethod === "account" ? "violet" : "gray"}>{methodLabel(s.paymentMethod)}</Badge>
                        </td>
                        <td className="num font-semibold">{formatMoney(s.total ?? 0)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      )}
    </>
  );
}
