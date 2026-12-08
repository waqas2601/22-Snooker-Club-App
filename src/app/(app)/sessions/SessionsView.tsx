"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { FiDownload, FiSearch, FiX, FiClock } from "react-icons/fi";
import PageHeader from "@/components/shell/PageHeader";
import { useApp } from "@/components/shell/AppContext";
import Badge from "@/components/ui/Badge";
import Pagination from "@/components/ui/Pagination";
import { EmptyState, ErrorState, SkeletonRows } from "@/components/ui/States";
import { qs, useApi } from "@/lib/client/api";
import { formatDateTime, formatMoney, formatNumber } from "@/lib/format";
import { addDays, businessDayKey, formatDuration } from "@/lib/time";
import { PAYMENT_LABELS, PAYMENT_METHODS , methodLabel } from "@/lib/constants";
import { receiptLabel, type SessionDTO } from "@/lib/serialize";
import type { FloorTable } from "@/lib/floor";

interface ListResponse {
  sessions: SessionDTO[];
  total: number;
  page: number;
  pageSize: number;
  revenue: number;
  minutes: number;
}

const KEYS = ["from", "to", "table", "method", "pricing", "status", "q", "customer", "page"] as const;

export default function SessionsView() {
  const { settings, can } = useApp();
  const tz = settings.timezone;
  const router = useRouter();
  const pathname = usePathname();
  const sp = useSearchParams();
  const today = businessDayKey(Date.now(), tz, settings.dayStartHour);

  const params = useMemo(() => {
    const p: Record<string, string> = {};
    for (const k of KEYS) {
      const v = sp.get(k);
      if (v) p[k] = v;
    }
    return p;
  }, [sp]);

  const [search, setSearch] = useState(params.q ?? "");
  useEffect(() => setSearch(params.q ?? ""), [params.q]);

  const set = (patch: Record<string, string | undefined>) => {
    const next = { ...params, ...patch };
    if (!("page" in patch)) delete next.page;
    for (const k of Object.keys(next)) if (!next[k]) delete next[k];
    router.replace(`${pathname}${qs(next)}`, { scroll: false });
  };

  const dateError = params.from && params.to && params.from > params.to ? "The start date is after the end date." : null;
  const { data, error, loading, reload } = useApi<ListResponse>(dateError ? null : `/api/sessions${qs({ ...params, pageSize: 25 })}`);
  const { data: floor } = useApi<{ tables: FloorTable[] }>("/api/tables");
  const customerName = params.customer ? data?.sessions.find((s) => s.customer?.id === params.customer)?.customer?.name : null;

  const presets: { label: string; from?: string; to?: string }[] = [
    { label: "Today", from: today, to: today },
    { label: "Yesterday", from: addDays(today, -1), to: addDays(today, -1) },
    { label: "7 days", from: addDays(today, -6), to: today },
    { label: "30 days", from: addDays(today, -29), to: today },
    { label: "All time" },
  ];
  const activePreset = presets.find((p) => p.from === params.from && p.to === params.to)?.label;
  const hasFilters = Object.keys(params).some((k) => k !== "page");

  return (
    <>
      <PageHeader
        title="Sessions"
        description="Every paid game, with filters and export."
        actions={
          can("manager") && (
            <a className="btn btn-secondary" href={`/api/sessions/export${qs({ ...params, page: undefined })}`} download>
              <FiDownload aria-hidden="true" /> Export CSV
            </a>
          )
        }
      />

      <section className="card card-pad mb-4" aria-label="Filters">
        <div className="flex flex-wrap items-center gap-2 mb-4">
          <div className="segmented overflow-x-auto max-w-full" role="group" aria-label="Date range">
            {presets.map((p) => (
              <button key={p.label} type="button" aria-pressed={activePreset === p.label} onClick={() => set({ from: p.from, to: p.to })}>
                {p.label}
              </button>
            ))}
          </div>
        </div>
        <div className="grid gap-3 grid-cols-2 md:grid-cols-4 xl:grid-cols-7">
          <div>
            <label className="label" htmlFor="f-from">
              From
            </label>
            <input id="f-from" type="date" className="input" value={params.from ?? ""} max={today} onChange={(e) => set({ from: e.target.value })} aria-invalid={!!dateError || undefined} />
          </div>
          <div>
            <label className="label" htmlFor="f-to">
              To
            </label>
            <input id="f-to" type="date" className="input" value={params.to ?? ""} max={today} onChange={(e) => set({ to: e.target.value })} aria-invalid={!!dateError || undefined} />
          </div>
          <div>
            <label className="label" htmlFor="f-table">
              Table
            </label>
            <select id="f-table" className="input" value={params.table ?? ""} onChange={(e) => set({ table: e.target.value })}>
              <option value="">All tables</option>
              {floor?.tables.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="label" htmlFor="f-method">
              Payment
            </label>
            <select id="f-method" className="input" value={params.method ?? ""} onChange={(e) => set({ method: e.target.value })}>
              <option value="">All methods</option>
              {PAYMENT_METHODS.map((m) => (
                <option key={m} value={m}>
                  {PAYMENT_LABELS[m]}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="label" htmlFor="f-pricing">
              Pricing
            </label>
            <select id="f-pricing" className="input" value={params.pricing ?? ""} onChange={(e) => set({ pricing: e.target.value })}>
              <option value="">Hourly and per game</option>
              <option value="hourly">Hourly</option>
              <option value="per_game">Per game</option>
            </select>
          </div>
          <div>
            <label className="label" htmlFor="f-status">
              Status
            </label>
            <select id="f-status" className="input" value={params.status ?? "completed"} onChange={(e) => set({ status: e.target.value === "completed" ? undefined : e.target.value })}>
              <option value="completed">Paid</option>
              <option value="void">Voided</option>
              <option value="all">Paid and voided</option>
            </select>
          </div>
          <form
            className="col-span-2 md:col-span-1"
            role="search"
            onSubmit={(e) => {
              e.preventDefault();
              set({ q: search.trim() });
            }}
          >
            <label className="label" htmlFor="f-q">
              Customer, player or receipt
            </label>
            <div className="relative">
              <FiSearch className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-3" aria-hidden="true" />
              <input id="f-q" className="input pl-9" value={search} onChange={(e) => setSearch(e.target.value)} onBlur={() => search.trim() !== (params.q ?? "") && set({ q: search.trim() })} placeholder="Search…" />
            </div>
          </form>
        </div>
        {(dateError || params.customer || hasFilters) && (
          <div className="flex flex-wrap items-center gap-2 mt-3">
            {dateError && <p className="field-error mt-0">{dateError}</p>}
            {params.customer && (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-surface-2 border border-line px-2.5 py-1 text-xs">
                Customer: {customerName ?? "selected"}
                <button type="button" aria-label="Clear customer filter" onClick={() => set({ customer: undefined })}>
                  <FiX />
                </button>
              </span>
            )}
            {hasFilters && (
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => router.replace(pathname)}>
                Clear all filters
              </button>
            )}
          </div>
        )}
      </section>

      {data && (
        <p className="text-sm muted mb-3" aria-live="polite">
          <strong className="text-ink">{formatNumber(data.total)}</strong> {data.total === 1 ? "game" : "games"}
          {params.status !== "void" && (
            <>
              {" "}
              · <strong className="text-ink">{formatMoney(data.revenue)}</strong> income · {formatDuration(data.minutes)} played
            </>
          )}
        </p>
      )}

      <section className="card overflow-hidden" aria-busy={loading}>
        {error && <ErrorState message={error} onRetry={() => reload()} />}
        {!data && !error && !dateError && <SkeletonRows rows={10} />}
        {data && data.sessions.length === 0 && (
          <EmptyState icon={FiClock} title="No games match these filters" action={hasFilters ? <button type="button" className="btn btn-secondary btn-sm" onClick={() => router.replace(pathname)}>Clear filters</button> : undefined}>
            Try a wider date range or a different table.
          </EmptyState>
        )}
        {data && data.sessions.length > 0 && (
          <>
            <div className="overflow-x-auto">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Receipt</th>
                    <th>Ended</th>
                    <th>Table</th>
                    <th>Customer</th>
                    <th className="hidden lg:table-cell">Pricing</th>
                    <th className="hidden lg:table-cell text-right">Played</th>
                    <th className="hidden xl:table-cell text-right">Extras</th>
                    <th className="hidden xl:table-cell text-right">Discount</th>
                    <th className="hidden md:table-cell">Method</th>
                    <th className="text-right">Total</th>
                  </tr>
                </thead>
                <tbody>
                  {data.sessions.map((s) => (
                    <tr key={s.id} className={s.status === "void" ? "opacity-70" : ""}>
                      <td className="whitespace-nowrap">
                        <Link href={`/sessions/${s.id}`} className="font-mono text-xs font-semibold hover:underline">
                          {s.status === "void" && !s.receiptNo ? "View" : receiptLabel(s.receiptNo)}
                        </Link>
                        {s.status === "void" && (
                          <span className="ml-2">
                            <Badge tone="red">Void</Badge>
                          </span>
                        )}
                      </td>
                      <td className="whitespace-nowrap">{s.endedAt ? formatDateTime(s.endedAt, tz) : "—"}</td>
                      <td className="whitespace-nowrap">
                        {Array.from(new Set(s.segments.map((g) => g.tableName))).join(" → ")}
                      </td>
                      <td className="max-w-[200px] truncate">
                        {s.customer ? (
                          <Link href={`/customers/${s.customer.id}`} className="hover:underline">
                            {s.customer.name}
                          </Link>
                        ) : (
                          s.customerName ?? <span className="subtle">Walk-in</span>
                        )}
                      </td>
                      <td className="hidden lg:table-cell whitespace-nowrap">
                        {s.pricing === "per_game" ? (
                          <>
                            Per game
                            <span className="block text-xs subtle">{s.games.filter((g) => g.count > 0).map((g) => `${g.count} ${g.name}`).join(", ")}</span>
                          </>
                        ) : (
                          "Hourly"
                        )}
                      </td>
                      <td className="hidden lg:table-cell num">{formatDuration(s.playedMinutes ?? 0)}</td>
                      <td className="hidden xl:table-cell num">{s.extrasTotal ? formatMoney(s.extrasTotal) : <span className="subtle">—</span>}</td>
                      <td className="hidden xl:table-cell num">{s.discountAmount ? `−${formatMoney(s.discountAmount)}` : <span className="subtle">—</span>}</td>
                      <td className="hidden md:table-cell">
                        {s.paymentMethod ? (
                          <>
                            {methodLabel(s.paymentMethod)}
                            {s.payments.length > 1 && (
                              <span className="block text-xs subtle">{s.payments.map((p) => PAYMENT_LABELS[p.method].split(" ")[0]).join(" + ")}</span>
                            )}
                            {s.payments.length === 1 && s.payments[0].method === "credit" && s.payments[0].customerName && (
                              <span className="block text-xs subtle">{s.payments[0].customerName}</span>
                            )}
                          </>
                        ) : (
                          <span className="subtle">—</span>
                        )}
                      </td>
                      <td className="num font-semibold">{s.status === "void" ? <span className="line-through subtle">{formatMoney(s.total ?? 0)}</span> : formatMoney(s.total ?? 0)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pagination page={data.page} pageSize={data.pageSize} total={data.total} onPage={(p) => set({ page: String(p) })} />
          </>
        )}
      </section>
    </>
  );
}
