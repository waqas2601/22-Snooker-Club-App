"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { FiArchive, FiArrowRight, FiCreditCard, FiEdit2, FiPlusCircle, FiPrinter, FiSliders } from "react-icons/fi";
import PageHeader from "@/components/shell/PageHeader";
import { useApp } from "@/components/shell/AppContext";
import Badge from "@/components/ui/Badge";
import Alert from "@/components/ui/Alert";
import Field from "@/components/ui/Field";
import Modal from "@/components/ui/Modal";
import ConfirmDialog from "@/components/ui/ConfirmDialog";
import StatTile from "@/components/ui/StatTile";
import { EmptyState, ErrorState } from "@/components/ui/States";
import { useToast } from "@/components/ui/Toast";
import { api, useApi } from "@/lib/client/api";
import { formatDate, formatDateTime, formatMoney, formatNumber } from "@/lib/format";
import { formatDuration } from "@/lib/time";
import { MEMBERSHIP_LABELS, PAYMENT_LABELS, TOPUP_METHODS, type Membership, type TopupMethod , methodLabel } from "@/lib/constants";
import { paymentReceiptLabel, receiptLabel, type SessionDTO } from "@/lib/serialize";
import { REPAY_METHODS } from "@/lib/constants";
import CustomerForm from "../CustomerForm";

interface Detail {
  customer: {
    id: string;
    name: string;
    phone: string;
    email: string;
    membership: Membership;
    balance: number;
    debt: number;
    creditLimit: number | null;
    notes: string;
    archived: boolean;
    createdAt: string;
  };
  credit: { oldestUnpaidAt: string | null; ageDays: number; overdue: boolean };
  creditTxns: {
    id: string;
    type: "charge" | "payment" | "reversal" | "adjustment";
    amount: number;
    debtAfter: number;
    method: TopupMethod | null;
    receiptNo: number | null;
    paymentNo: number | null;
    sessionId: string | null;
    note: string;
    by: string | null;
    createdAt: string;
  }[];
  stats: { visits: number; totalSpent: number; hoursPlayed: number; averageBill: number; firstVisit: string | null; lastVisit: string | null; favouriteTable: string | null };
  sessions: SessionDTO[];
  transactions: { id: string; type: string; amount: number; balanceAfter: number; method: TopupMethod | null; note: string; by: string | null; sessionId: string | null; createdAt: string }[];
}

const TXN_LABEL: Record<string, string> = { topup: "Top-up", charge: "Game paid", refund: "Refund", adjustment: "Adjustment" };
const CREDIT_LABEL: Record<string, string> = { charge: "Bill on credit", payment: "Payment received", reversal: "Bill voided", adjustment: "Adjustment" };

/** Record a full or part repayment of credit (any staff). */
function RepayModal({
  open,
  customer,
  onClose,
  onDone,
}: {
  open: boolean;
  customer: Detail["customer"];
  onClose: () => void;
  onDone: (msg: string, paymentId: string) => void;
}) {
  const [amount, setAmount] = useState("");
  const [method, setMethod] = useState<TopupMethod>("cash");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastOpen, setLastOpen] = useState(false);
  if (open !== lastOpen) {
    setLastOpen(open);
    if (open) {
      setAmount(String(customer.debt));
      setMethod("cash");
      setNote("");
      setError(null);
    }
  }
  const presets = [
    { label: "Full", value: customer.debt },
    { label: "75%", value: Math.round(customer.debt * 0.75) },
    { label: "50%", value: Math.round(customer.debt * 0.5) },
    { label: "25%", value: Math.round(customer.debt * 0.25) },
  ].filter((p) => p.value > 0);
  const n = Number(amount);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!Number.isInteger(n) || n <= 0) return setError("Enter a whole number of rupees above zero.");
    if (n > customer.debt) return setError(`${customer.name} only owes ${formatMoney(customer.debt)}.`);
    setBusy(true);
    setError(null);
    try {
      const r = await api<{ id: string; debt: number }>(`/api/customers/${customer.id}/credit`, { body: { type: "payment", amount: n, method, note: note.trim() } });
      onDone(r.debt === 0 ? `${customer.name} has cleared their credit.` : `${formatMoney(n)} received. ${customer.name} still owes ${formatMoney(r.debt)}.`, r.id);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal
      open={open}
      onClose={onClose}
      busy={busy}
      title="Record credit payment"
      description={`${customer.name} owes ${formatMoney(customer.debt)}`}
      footer={
        <>
          <button type="button" className="btn btn-secondary" onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button type="submit" form="repay-form" className="btn btn-primary" disabled={busy}>
            {busy ? "Saving…" : `Collect ${formatMoney(Number.isFinite(n) ? n : 0)}`}
          </button>
        </>
      }
    >
      <form id="repay-form" onSubmit={submit} className="space-y-4" noValidate>
        <div className="segmented" role="group" aria-label="Quick amounts">
          {presets.map((p) => (
            <button key={p.label} type="button" aria-pressed={n === p.value} onClick={() => setAmount(String(p.value))}>
              {p.label}
            </button>
          ))}
        </div>
        <Field label="Amount received (Rs)" hint={n > 0 && n <= customer.debt ? `Still owing after this: ${formatMoney(customer.debt - n)}` : undefined}>
          <input className="input" inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^\d]/g, "").slice(0, 8))} data-autofocus />
        </Field>
        <fieldset>
          <legend className="label">Paid by</legend>
          <div role="radiogroup" className="grid grid-cols-2 gap-2">
            {REPAY_METHODS.map((m) => (
              <button key={m} type="button" role="radio" aria-checked={method === m} className="choice" onClick={() => setMethod(m)}>
                {PAYMENT_LABELS[m]}
              </button>
            ))}
          </div>
        </fieldset>
        <Field label="Note (optional)">
          <input className="input" value={note} maxLength={200} onChange={(e) => setNote(e.target.value)} />
        </Field>
        {error && <Alert>{error}</Alert>}
      </form>
    </Modal>
  );
}

/** Correct or write off credit (manager / owner only). */
function CreditAdjustModal({ open, customer, onClose, onDone }: { open: boolean; customer: Detail["customer"]; onClose: () => void; onDone: (msg: string) => void }) {
  const [amount, setAmount] = useState("");
  const [sign, setSign] = useState<1 | -1>(-1);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const n = Number(amount);
    if (!Number.isInteger(n) || n <= 0) return setError("Enter a whole number of rupees above zero.");
    if (sign < 0 && n > customer.debt) return setError(`${customer.name} only owes ${formatMoney(customer.debt)}.`);
    if (note.trim().length < 3) return setError("Give a reason for the adjustment.");
    setBusy(true);
    setError(null);
    try {
      await api(`/api/customers/${customer.id}/credit`, { body: { type: "adjustment", amount: n * sign, note: note.trim() } });
      setAmount("");
      setNote("");
      onDone(sign < 0 ? "Credit written off." : "Credit added.");
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal
      open={open}
      onClose={onClose}
      busy={busy}
      title="Adjust credit"
      description={`${customer.name} owes ${formatMoney(customer.debt)}. Use this for write-offs and corrections, not payments.`}
      footer={
        <>
          <button type="button" className="btn btn-secondary" onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button type="submit" form="credit-adjust-form" className="btn btn-primary" disabled={busy}>
            {busy ? "Saving…" : "Save adjustment"}
          </button>
        </>
      }
    >
      <form id="credit-adjust-form" onSubmit={submit} className="space-y-4" noValidate>
        <div className="segmented" role="group" aria-label="Direction">
          <button type="button" aria-pressed={sign === -1} onClick={() => setSign(-1)}>
            Write off / reduce
          </button>
          <button type="button" aria-pressed={sign === 1} onClick={() => setSign(1)}>
            Add to what they owe
          </button>
        </div>
        <Field label="Amount (Rs)">
          <input className="input" inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^\d]/g, "").slice(0, 8))} />
        </Field>
        <Field label="Reason">
          <input className="input" value={note} maxLength={200} onChange={(e) => setNote(e.target.value)} />
        </Field>
        {error && <Alert>{error}</Alert>}
      </form>
    </Modal>
  );
}

function BalanceModal({
  mode,
  customer,
  onClose,
  onDone,
}: {
  mode: "topup" | "adjustment" | null;
  customer: Detail["customer"];
  onClose: () => void;
  onDone: (msg: string) => void;
}) {
  const [amount, setAmount] = useState("");
  const [sign, setSign] = useState<1 | -1>(1);
  const [method, setMethod] = useState<TopupMethod>("cash");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const close = () => {
    setAmount("");
    setNote("");
    setError(null);
    setSign(1);
    onClose();
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const n = Number(amount);
    if (!Number.isInteger(n) || n <= 0) return setError("Enter a whole number of rupees above zero.");
    if (mode === "adjustment" && note.trim().length < 3) return setError("Give a reason for the adjustment.");
    if (mode === "adjustment" && sign < 0 && n > customer.balance) return setError(`The balance is only ${formatMoney(customer.balance)}.`);
    setBusy(true);
    setError(null);
    try {
      await api(`/api/customers/${customer.id}/balance`, {
        body: mode === "topup" ? { type: "topup", amount: n, method, note: note.trim() } : { type: "adjustment", amount: n * sign, note: note.trim() },
      });
      setAmount("");
      setNote("");
      onDone(mode === "topup" ? `${formatMoney(n)} added to ${customer.name}'s balance.` : "Balance adjusted.");
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={!!mode}
      onClose={close}
      busy={busy}
      title={mode === "topup" ? "Top up prepaid balance" : "Adjust balance"}
      description={`${customer.name} · current balance ${formatMoney(customer.balance)}`}
      footer={
        <>
          <button type="button" className="btn btn-secondary" onClick={close} disabled={busy}>
            Cancel
          </button>
          <button type="submit" form="balance-form" className="btn btn-primary" disabled={busy}>
            {busy ? "Saving…" : mode === "topup" ? "Add to balance" : "Save adjustment"}
          </button>
        </>
      }
    >
      <form id="balance-form" onSubmit={submit} className="space-y-4" noValidate>
        {mode === "adjustment" && (
          <div className="segmented" role="group" aria-label="Direction">
            <button type="button" aria-pressed={sign === 1} onClick={() => setSign(1)}>
              Add
            </button>
            <button type="button" aria-pressed={sign === -1} onClick={() => setSign(-1)}>
              Deduct / refund
            </button>
          </div>
        )}
        <Field label="Amount (Rs)">
          <input className="input" inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^\d]/g, "").slice(0, 7))} data-autofocus />
        </Field>
        {mode === "topup" && (
          <fieldset>
            <legend className="label">Paid by</legend>
            <div role="radiogroup" className="grid grid-cols-2 gap-2">
              {TOPUP_METHODS.map((m) => (
                <button key={m} type="button" role="radio" aria-checked={method === m} className="choice" onClick={() => setMethod(m)}>
                  {PAYMENT_LABELS[m]}
                </button>
              ))}
            </div>
          </fieldset>
        )}
        <Field label={mode === "adjustment" ? "Reason" : "Note (optional)"}>
          <input className="input" value={note} maxLength={200} onChange={(e) => setNote(e.target.value)} />
        </Field>
        {error && <Alert>{error}</Alert>}
      </form>
    </Modal>
  );
}

export default function CustomerDetail({ id }: { id: string }) {
  const { settings, can } = useApp();
  const tz = settings.timezone;
  const toast = useToast();
  const router = useRouter();
  const { data, error, reload } = useApi<Detail>(`/api/customers/${id}`);
  const [editing, setEditing] = useState(false);
  const [balanceMode, setBalanceMode] = useState<"topup" | "adjustment" | null>(null);
  const [archiving, setArchiving] = useState(false);
  const [repaying, setRepaying] = useState(false);
  const [adjustingCredit, setAdjustingCredit] = useState(false);

  if (error) {
    return (
      <div className="card">
        <ErrorState message={error} onRetry={() => reload()} />
      </div>
    );
  }
  if (!data) {
    return (
      <div className="space-y-4" aria-busy="true">
        <div className="skeleton h-12 w-64" />
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="skeleton h-28 rounded-2xl" />
          ))}
        </div>
        <div className="skeleton h-96 rounded-2xl" />
      </div>
    );
  }

  const { customer: c, stats } = data;

  return (
    <>
      <PageHeader
        title={
          <span className="inline-flex flex-wrap items-center gap-2">
            {c.name}
            {c.membership !== "none" && <Badge tone={c.membership === "gold" ? "gold" : "gray"}>{MEMBERSHIP_LABELS[c.membership]} member</Badge>}
            {c.archived && <Badge tone="red">Archived</Badge>}
          </span>
        }
        description={`${c.phone || "No phone"}${c.email ? ` · ${c.email}` : ""} · customer since ${formatDate(c.createdAt, tz)}`}
        actions={
          !c.archived && (
            <>
              <button type="button" className="btn btn-secondary" onClick={() => setEditing(true)}>
                <FiEdit2 aria-hidden="true" /> Edit
              </button>
              {c.debt > 0 && (
                <button type="button" className="btn btn-primary" onClick={() => setRepaying(true)}>
                  <FiCreditCard aria-hidden="true" /> Record credit payment
                </button>
              )}
              <button type="button" className={`btn ${c.debt > 0 ? "btn-secondary" : "btn-primary"}`} onClick={() => setBalanceMode("topup")}>
                <FiPlusCircle aria-hidden="true" /> Top up
              </button>
              {can("manager") && (
                <>
                  <button type="button" className="btn btn-secondary" onClick={() => setBalanceMode("adjustment")}>
                    <FiSliders aria-hidden="true" /> Adjust
                  </button>
                  <button type="button" className="btn btn-ghost text-red-600" onClick={() => setArchiving(true)} aria-label="Archive customer">
                    <FiArchive aria-hidden="true" />
                  </button>
                </>
              )}
            </>
          )
        }
      />

      <div className="grid gap-3 sm:gap-4 grid-cols-2 lg:grid-cols-5 mb-4 sm:mb-6">
        <StatTile label="Visits" value={formatNumber(stats.visits)} sub={stats.lastVisit ? `Last on ${formatDate(stats.lastVisit, tz)}` : "Hasn't played yet"} />
        <StatTile label="Total spent" value={formatMoney(stats.totalSpent)} sub={stats.visits ? `Average bill ${formatMoney(stats.averageBill)}` : undefined} />
        <StatTile label="Hours played" value={formatNumber(stats.hoursPlayed)} sub={stats.favouriteTable ? `Usually on ${stats.favouriteTable}` : undefined} />
        <StatTile label="Prepaid balance" value={formatMoney(c.balance)} sub={c.balance > 0 ? "Can pay games from balance" : "Top up to pay from balance"} />
        <StatTile
          label="Owes (credit)"
          value={formatMoney(c.debt)}
          sub={
            <>
              {data.credit.overdue && (
                <span className="mr-1.5">
                  <Badge tone="red">Overdue</Badge>
                </span>
              )}
              {c.creditLimit != null ? `Limit ${formatMoney(c.creditLimit)}` : "No credit limit set"}
              {c.debt > 0 && data.credit.oldestUnpaidAt ? ` · oldest unpaid ${data.credit.ageDays} day${data.credit.ageDays === 1 ? "" : "s"}` : ""}
            </>
          }
        />
      </div>

      {c.notes && (
        <Alert tone="info" className="mb-4 sm:mb-6">
          {c.notes}
        </Alert>
      )}

      <div className="grid gap-4 sm:gap-6 xl:grid-cols-5">
        <section className="card overflow-hidden xl:col-span-3" aria-labelledby="visits-h">
          <div className="flex items-center justify-between px-4 sm:px-5 pt-4 pb-3">
            <h2 id="visits-h" className="section-title">
              Visit history
            </h2>
            {stats.visits > 0 && (
              <Link href={`/sessions?customer=${c.id}`} className="btn btn-ghost btn-sm">
                Filter in Sessions <FiArrowRight aria-hidden="true" />
              </Link>
            )}
          </div>
          {data.sessions.length === 0 ? (
            <EmptyState title="No visits yet">Games billed to {c.name} will show here.</EmptyState>
          ) : (
            <div className="overflow-x-auto max-h-[560px]">
              <table className="data-table">
                <thead className="sticky top-0">
                  <tr>
                    <th>Date</th>
                    <th>Table</th>
                    <th className="hidden sm:table-cell text-right">Played</th>
                    <th className="hidden md:table-cell">Paid by</th>
                    <th className="text-right">Total</th>
                  </tr>
                </thead>
                <tbody>
                  {data.sessions.map((s) => (
                    <tr key={s.id}>
                      <td className="whitespace-nowrap">
                        <Link href={`/sessions/${s.id}`} className="hover:underline">
                          {formatDateTime(s.endedAt ?? s.startedAt, tz)}
                        </Link>
                        {s.status !== "completed" && (
                          <span className="ml-2">
                            <Badge tone={s.status === "void" ? "red" : "blue"}>{s.status === "void" ? "Void" : "Playing now"}</Badge>
                          </span>
                        )}
                      </td>
                      <td className="whitespace-nowrap">{Array.from(new Set(s.segments.map((g) => g.tableName))).join(" → ")}</td>
                      <td className="hidden sm:table-cell num">{s.playedMinutes != null ? formatDuration(s.playedMinutes) : "—"}</td>
                      <td className="hidden md:table-cell whitespace-nowrap">{s.paymentMethod ? methodLabel(s.paymentMethod) : "—"}</td>
                      <td className="num font-medium">{s.total != null ? formatMoney(s.total) : "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className="card overflow-hidden xl:col-span-2" aria-labelledby="ledger-h">
          <div className="px-4 sm:px-5 pt-4 pb-3">
            <h2 id="ledger-h" className="section-title">
              Prepaid balance history
            </h2>
          </div>
          {data.transactions.length === 0 ? (
            <EmptyState title="No balance activity">Top-ups and games paid from balance appear here.</EmptyState>
          ) : (
            <ul className="divide-y divide-[var(--border)] max-h-[560px] overflow-auto">
              {data.transactions.map((t) => (
                <li key={t.id} className="flex items-start gap-3 px-4 sm:px-5 py-3">
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium">
                      {TXN_LABEL[t.type]}
                      {t.method && <span className="subtle font-normal"> · {PAYMENT_LABELS[t.method]}</span>}
                    </p>
                    <p className="text-xs subtle truncate">
                      {formatDateTime(t.createdAt, tz)}
                      {t.by && ` · ${t.by}`}
                      {t.note && ` · ${t.note}`}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className={`text-sm font-semibold tabular-nums ${t.amount > 0 ? "text-emerald-700 dark:text-emerald-400" : "text-ink"}`}>
                      {t.amount > 0 ? "+" : ""}
                      {formatMoney(t.amount)}
                    </p>
                    <p className="text-[11px] subtle tabular-nums">Bal. {formatMoney(t.balanceAfter)}</p>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <section className="card overflow-hidden mt-4 sm:mt-6" aria-labelledby="credit-h">
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 sm:px-5 pt-4 pb-3">
          <div>
            <h2 id="credit-h" className="section-title">
              Credit (udhaar) ledger
            </h2>
            <p className="text-xs subtle mt-0.5">Every bill put on credit and every payment towards it.</p>
          </div>
          {can("manager") && !c.archived && (
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setAdjustingCredit(true)}>
              <FiSliders aria-hidden="true" /> Adjust / write off
            </button>
          )}
        </div>
        {data.creditTxns.length === 0 ? (
          <EmptyState title="No credit history">Bills paid with “Pay later (credit)” and repayments appear here.</EmptyState>
        ) : (
          <div className="overflow-x-auto max-h-[480px]">
            <table className="data-table">
              <thead className="sticky top-0">
                <tr>
                  <th>Date</th>
                  <th>Entry</th>
                  <th>Receipt</th>
                  <th className="hidden md:table-cell">Recorded by</th>
                  <th className="text-right">Amount</th>
                  <th className="text-right">Owes after</th>
                </tr>
              </thead>
              <tbody>
                {data.creditTxns.map((t) => (
                  <tr key={t.id}>
                    <td className="whitespace-nowrap">{formatDateTime(t.createdAt, tz)}</td>
                    <td>
                      {CREDIT_LABEL[t.type]}
                      {t.method && <span className="subtle"> · {PAYMENT_LABELS[t.method]}</span>}
                      {t.note && t.type !== "charge" && <span className="block text-xs subtle">{t.note}</span>}
                    </td>
                    <td className="whitespace-nowrap">
                      {t.paymentNo ? (
                        <Link href={`/credit/payments/${t.id}`} className="font-mono text-xs hover:underline inline-flex items-center gap-1">
                          {paymentReceiptLabel(t.paymentNo)} <FiPrinter aria-hidden="true" />
                        </Link>
                      ) : t.sessionId ? (
                        <Link href={`/sessions/${t.sessionId}`} className="font-mono text-xs hover:underline">
                          {receiptLabel(t.receiptNo)}
                        </Link>
                      ) : (
                        <span className="subtle">—</span>
                      )}
                    </td>
                    <td className="hidden md:table-cell">{t.by ?? "—"}</td>
                    <td className={`num font-semibold ${t.amount < 0 ? "text-emerald-700 dark:text-emerald-400" : "text-amber-700 dark:text-amber-400"}`}>
                      {t.amount > 0 ? "+" : "−"}
                      {formatMoney(Math.abs(t.amount))}
                    </td>
                    <td className="num">{formatMoney(t.debtAfter)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <RepayModal
        open={repaying}
        customer={c}
        onClose={() => setRepaying(false)}
        onDone={(msg, id) => {
          setRepaying(false);
          toast(msg);
          router.push(`/credit/payments/${id}`);
        }}
      />
      <CreditAdjustModal
        open={adjustingCredit}
        customer={c}
        onClose={() => setAdjustingCredit(false)}
        onDone={(msg) => {
          setAdjustingCredit(false);
          toast(msg);
          reload(true);
        }}
      />
      <CustomerForm
        open={editing}
        initial={{
          id: c.id,
          name: c.name,
          phone: c.phone,
          email: c.email,
          membership: c.membership,
          notes: c.notes,
          creditLimit: c.creditLimit == null ? "" : String(c.creditLimit),
        }}
        onClose={() => setEditing(false)}
        onSaved={() => {
          setEditing(false);
          toast("Customer updated.");
          reload(true);
        }}
      />
      <BalanceModal
        mode={balanceMode}
        customer={c}
        onClose={() => setBalanceMode(null)}
        onDone={(msg) => {
          setBalanceMode(null);
          toast(msg);
          reload(true);
        }}
      />
      <ConfirmDialog
        open={archiving}
        onClose={() => setArchiving(false)}
        title={`Archive ${c.name}?`}
        message="They disappear from the customer list and search. Their past games stay in history and reports. Customers with a prepaid balance or unpaid credit can't be archived."
        confirmLabel="Archive"
        onConfirm={async () => {
          await api(`/api/customers/${c.id}`, { method: "DELETE" });
          toast(`${c.name} archived.`);
          router.push("/customers");
        }}
      />
    </>
  );
}
