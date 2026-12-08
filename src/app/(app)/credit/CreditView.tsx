"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { FiCreditCard } from "react-icons/fi";
import PageHeader from "@/components/shell/PageHeader";
import { useApp } from "@/components/shell/AppContext";
import StatTile from "@/components/ui/StatTile";
import Badge from "@/components/ui/Badge";
import { EmptyState, ErrorState, SkeletonRows } from "@/components/ui/States";
import { useApi } from "@/lib/client/api";
import { formatDate, formatMoney, formatNumber } from "@/lib/format";
import type { CreditRow } from "@/lib/credit";

interface CreditList {
  rows: CreditRow[];
  total: number;
  overdueCount: number;
  overdueTotal: number;
  overdueDays: number;
}

export default function CreditView() {
  const { settings } = useApp();
  const tz = settings.timezone;
  const router = useRouter();
  const pathname = usePathname();
  const sort = useSearchParams().get("sort") === "age" ? "age" : "amount";
  const { data, error, reload } = useApi<CreditList>(`/api/credit?sort=${sort}`, { refreshMs: 60_000 });

  return (
    <>
      <PageHeader title="Outstanding credit" description="Customers who owe the club for bills put on credit (udhaar)." />

      {error && (
        <div className="card">
          <ErrorState message={error} onRetry={() => reload()} />
        </div>
      )}
      {!data && !error && (
        <div className="card">
          <SkeletonRows rows={8} />
        </div>
      )}
      {data && (
        <>
          <div className="grid gap-3 sm:gap-4 grid-cols-2 lg:grid-cols-3 mb-4 sm:mb-6">
            <StatTile label="Total owed" value={formatMoney(data.total)} sub={`${formatNumber(data.rows.length)} customer${data.rows.length === 1 ? "" : "s"}`} />
            <StatTile label="Overdue" value={formatMoney(data.overdueTotal)} sub={`${data.overdueCount} customer${data.overdueCount === 1 ? "" : "s"} with credit older than ${data.overdueDays} days`} />
            <StatTile
              label="Average owed"
              value={formatMoney(data.rows.length ? Math.round(data.total / data.rows.length) : 0)}
              sub="Per customer with credit"
            />
          </div>

          <section className="card overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-3 px-4 sm:px-5 pt-4 pb-3">
              <h2 className="section-title">Who owes what</h2>
              <div className="segmented" role="group" aria-label="Sort by">
                <button type="button" aria-pressed={sort === "amount"} onClick={() => router.replace(`${pathname}?sort=amount`, { scroll: false })}>
                  Largest first
                </button>
                <button type="button" aria-pressed={sort === "age"} onClick={() => router.replace(`${pathname}?sort=age`, { scroll: false })}>
                  Oldest first
                </button>
              </div>
            </div>
            {data.rows.length === 0 ? (
              <EmptyState icon={FiCreditCard} title="Nobody owes anything">
                Bills put on “Pay later (credit)” will appear here until they&apos;re paid.
              </EmptyState>
            ) : (
              <div className="overflow-x-auto">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Customer</th>
                      <th className="text-right">Owes</th>
                      <th className="hidden sm:table-cell text-right">Limit</th>
                      <th>Oldest unpaid</th>
                      <th className="hidden md:table-cell">Last payment</th>
                      <th className="text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.rows.map((r) => (
                      <tr key={r.id}>
                        <td>
                          <Link href={`/customers/${r.id}`} className="font-medium hover:underline">
                            {r.name}
                          </Link>
                          <p className="text-xs subtle">{r.phone || "No phone"}</p>
                        </td>
                        <td className="num font-semibold">{formatMoney(r.debt)}</td>
                        <td className="hidden sm:table-cell num">
                          {r.creditLimit != null ? (
                            <>
                              {formatMoney(r.creditLimit)}
                              {r.debt >= r.creditLimit && <span className="block text-[11px] text-amber-700 dark:text-amber-400">at limit</span>}
                            </>
                          ) : (
                            <span className="subtle">No limit</span>
                          )}
                        </td>
                        <td className="whitespace-nowrap">
                          {r.oldestUnpaidAt ? (
                            <span className="inline-flex flex-wrap items-center gap-2">
                              {formatDate(r.oldestUnpaidAt, tz)}
                              <span className="text-xs subtle">
                                {r.ageDays} day{r.ageDays === 1 ? "" : "s"}
                              </span>
                              {r.overdue && <Badge tone="red">Overdue</Badge>}
                            </span>
                          ) : (
                            "—"
                          )}
                        </td>
                        <td className="hidden md:table-cell whitespace-nowrap">{r.lastPaymentAt ? formatDate(r.lastPaymentAt, tz) : <span className="subtle">Never</span>}</td>
                        <td className="text-right">
                          <Link href={`/customers/${r.id}`} className="btn btn-secondary btn-sm">
                            Collect
                          </Link>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr>
                      <td className="font-semibold">Total</td>
                      <td className="num font-bold">{formatMoney(data.total)}</td>
                      <td colSpan={4} />
                    </tr>
                  </tfoot>
                </table>
              </div>
            )}
          </section>
        </>
      )}
    </>
  );
}
