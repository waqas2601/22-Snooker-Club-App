"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { FiPlus, FiSearch, FiUsers } from "react-icons/fi";
import PageHeader from "@/components/shell/PageHeader";
import { useApp } from "@/components/shell/AppContext";
import Badge from "@/components/ui/Badge";
import Pagination from "@/components/ui/Pagination";
import { EmptyState, ErrorState, SkeletonRows } from "@/components/ui/States";
import { useToast } from "@/components/ui/Toast";
import { qs, useApi } from "@/lib/client/api";
import { formatDate, formatMoney, formatNumber } from "@/lib/format";
import { MEMBERSHIP_LABELS, type Membership } from "@/lib/constants";
import CustomerForm from "./CustomerForm";

interface Row {
  id: string;
  name: string;
  phone: string;
  email: string;
  membership: Membership;
  balance: number;
  debt: number;
  creditLimit: number | null;
  visits: number;
  totalSpent: number;
  lastVisit: string | null;
}

const SORTS = [
  { v: "recent", l: "Last visit" },
  { v: "spent", l: "Total spent" },
  { v: "visits", l: "Most visits" },
  { v: "name", l: "Name (A–Z)" },
  { v: "balance", l: "Prepaid balance" },
  { v: "debt", l: "Owes (credit)" },
];

export default function CustomersView() {
  const { settings } = useApp();
  const tz = settings.timezone;
  const router = useRouter();
  const pathname = usePathname();
  const sp = useSearchParams();
  const toast = useToast();
  const params = useMemo(() => Object.fromEntries(sp.entries()) as Record<string, string>, [sp]);
  const [search, setSearch] = useState(params.q ?? "");
  const [adding, setAdding] = useState(false);

  const set = (patch: Record<string, string | undefined>) => {
    const next: Record<string, string | undefined> = { ...params, ...patch };
    if (!("page" in patch)) delete next.page;
    router.replace(`${pathname}${qs(next)}`, { scroll: false });
  };

  // Search as you type (debounced) — the URL keeps it across refreshes.
  useEffect(() => {
    const t = setTimeout(() => {
      if (search.trim() !== (params.q ?? "")) set({ q: search.trim() || undefined });
    }, 300);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search]);

  const { data, error, loading, reload } = useApi<{ customers: Row[]; total: number; page: number; pageSize: number }>(
    `/api/customers${qs({ ...params, pageSize: 25 })}`,
  );

  return (
    <>
      <PageHeader
        title="Customers"
        description={data ? `${formatNumber(data.total)} ${params.q || params.membership ? "matching" : "registered"} customers` : "Profiles, visit history and balances"}
        actions={
          <button type="button" className="btn btn-primary" onClick={() => setAdding(true)}>
            <FiPlus aria-hidden="true" /> New customer
          </button>
        }
      />

      <div className="flex flex-col sm:flex-row gap-3 mb-4">
        <div className="relative flex-1">
          <label htmlFor="c-search" className="sr-only">
            Search customers
          </label>
          <FiSearch className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-3" aria-hidden="true" />
          <input id="c-search" type="search" className="input pl-9" placeholder="Search by name, phone or email…" value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        <div className="flex gap-3">
          <div>
            <label htmlFor="c-mem" className="sr-only">
              Membership
            </label>
            <select id="c-mem" className="input" value={params.membership ?? ""} onChange={(e) => set({ membership: e.target.value || undefined })}>
              <option value="">All memberships</option>
              <option value="gold">Gold</option>
              <option value="silver">Silver</option>
              <option value="none">No membership</option>
            </select>
          </div>
          <div>
            <label htmlFor="c-sort" className="sr-only">
              Sort by
            </label>
            <select id="c-sort" className="input" value={params.sort ?? "recent"} onChange={(e) => set({ sort: e.target.value })}>
              {SORTS.map((s) => (
                <option key={s.v} value={s.v}>
                  Sort: {s.l}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      <section className="card overflow-hidden" aria-busy={loading}>
        {error && <ErrorState message={error} onRetry={() => reload()} />}
        {!data && !error && <SkeletonRows rows={10} />}
        {data && data.customers.length === 0 && (
          <EmptyState icon={FiUsers} title={params.q || params.membership ? "No customers match" : "No customers yet"} action={<button type="button" className="btn btn-primary btn-sm" onClick={() => setAdding(true)}>Add a customer</button>}>
            {params.q ? `Nobody matches “${params.q}”. Check the spelling or add them as new.` : "Register regulars to track their visits, spending and prepaid balance."}
          </EmptyState>
        )}
        {data && data.customers.length > 0 && (
          <>
            <div className="overflow-x-auto">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Name</th>
                    <th className="hidden md:table-cell">Phone</th>
                    <th className="text-right">Visits</th>
                    <th className="text-right">Total spent</th>
                    <th className="hidden lg:table-cell">Last visit</th>
                    <th className="hidden sm:table-cell text-right">Balance</th>
                    <th className="text-right">Owes</th>
                  </tr>
                </thead>
                <tbody>
                  {data.customers.map((c) => (
                    <tr key={c.id}>
                      <td>
                        <div className="flex items-center gap-2">
                          <Link href={`/customers/${c.id}`} className="font-medium hover:underline">
                            {c.name}
                          </Link>
                          {c.membership !== "none" && <Badge tone={c.membership === "gold" ? "gold" : "gray"}>{MEMBERSHIP_LABELS[c.membership]}</Badge>}
                        </div>
                        <p className="md:hidden text-xs subtle">{c.phone || "No phone"}</p>
                      </td>
                      <td className="hidden md:table-cell whitespace-nowrap tabular-nums">{c.phone || <span className="subtle">—</span>}</td>
                      <td className="num">{formatNumber(c.visits)}</td>
                      <td className="num font-medium">{formatMoney(c.totalSpent)}</td>
                      <td className="hidden lg:table-cell whitespace-nowrap">{c.lastVisit ? formatDate(c.lastVisit, tz) : <span className="subtle">Never played</span>}</td>
                      <td className="hidden sm:table-cell num">{c.balance ? formatMoney(c.balance) : <span className="subtle">—</span>}</td>
                      <td className="num">
                        {c.debt ? <span className="font-semibold text-amber-700 dark:text-amber-400">{formatMoney(c.debt)}</span> : <span className="subtle">—</span>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pagination page={data.page} pageSize={data.pageSize} total={data.total} onPage={(p) => set({ page: String(p) })} />
          </>
        )}
      </section>

      <CustomerForm
        open={adding}
        initial={null}
        onClose={() => setAdding(false)}
        onSaved={(id, name) => {
          setAdding(false);
          toast(`${name} added.`);
          router.push(`/customers/${id}`);
        }}
      />
    </>
  );
}
