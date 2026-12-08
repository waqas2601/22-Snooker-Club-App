"use client";

import Link from "next/link";
import { useState } from "react";
import { FiCheckCircle, FiPlus, FiPrinter, FiTrash2 } from "react-icons/fi";
import Modal from "@/components/ui/Modal";
import Alert from "@/components/ui/Alert";
import CustomerPicker, { type PickedCustomer } from "@/components/CustomerPicker";
import { api } from "@/lib/client/api";
import {
  computeBill,
  creditProblem,
  discountPercentOf,
  discountWithinLimit,
  sharesProblem,
  splitAmong,
  splitEqual,
  type DiscountInput,
} from "@/lib/billing";
import { formatDuration } from "@/lib/time";
import { formatMoney, formatTime } from "@/lib/format";
import {
  MEMBERSHIP_LABELS,
  PAYMENT_LABELS,
  PAYMENT_METHODS,
  SPLIT_LABELS,
  SPLIT_MODES,
  methodLabel,
  type Membership,
  type PaymentMethod,
  type SplitMode,
} from "@/lib/constants";
import type { FloorTable } from "@/lib/floor";
import type { SessionDTO } from "@/lib/serialize";
import { useApp } from "@/components/shell/AppContext";

type DiscountMode = "none" | "member" | "percent" | "amount";

interface ShareRow {
  label: string;
  amount: string; // typed by the person in custom mode
  method: PaymentMethod;
  customer: PickedCustomer | null;
  loser: boolean; // for "loser pays" / "losing team pays"
}

const needsCustomer = (m: PaymentMethod) => m === "credit" || m === "account";

/**
 * Stop the clock and take payment — whole, or split between players. The end
 * time is fixed when the dialog opens and sent to the server, so the total
 * shown is exactly the total recorded.
 */
export default function CheckoutModal({
  table,
  serverOffset,
  onClose,
  onDone,
  onEditExtras,
}: {
  table: FloorTable | null;
  serverOffset: number;
  onClose: () => void;
  onDone: (msg: string) => void;
  onEditExtras: () => void;
}) {
  const { settings, user, can } = useApp();
  const tz = settings.timezone;
  const s = table?.session ?? null;
  const member = (s?.customer?.membership ?? "none") as Membership;
  const memberPct = member === "silver" || member === "gold" ? settings.memberDiscountPercent[member] : 0;
  const sessionCustomer: PickedCustomer | null = s?.customer ? { ...s.customer, membership: s.customer.membership as Membership } : null;
  // Mounted fresh for each bill (keyed by table), so these start clean.
  const [endAt] = useState(() => Date.now() + serverOffset);
  const [mode, setMode] = useState<DiscountMode>(memberPct > 0 ? "member" : "none");
  const [value, setValue] = useState("");
  const [reason, setReason] = useState("");
  const [split, setSplit] = useState(false);
  const [method, setMethod] = useState<PaymentMethod | null>(null);
  const [payer, setPayer] = useState<PickedCustomer | null>(sessionCustomer);
  const [splitMode, setSplitMode] = useState<SplitMode>("equal");
  const [rows, setRows] = useState<ShareRow[]>(() => {
    const names = s?.players.length ? [...s.players] : [s?.customer?.name ?? s?.customerName ?? "Player 1"];
    if (names.length < 2) names.push("Player 2");
    return names.slice(0, 8).map((label, i) => ({
      label,
      amount: "",
      method: "cash" as PaymentMethod,
      customer: i === 0 ? sessionCustomer : null,
      loser: i === 0,
    }));
  });
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<SessionDTO | null>(null);

  if (!table) return null;

  if (done) {
    const credit = done.payments.filter((p) => p.method === "credit");
    return (
      <Modal
        open
        onClose={() => onDone("")}
        title="Payment recorded"
        size="sm"
        footer={
          <>
            <button type="button" className="btn btn-secondary" onClick={() => onDone("")}>
              Done
            </button>
            <Link href={`/sessions/${done.id}?print=1`} className="btn btn-primary">
              <FiPrinter aria-hidden="true" /> Print receipt
            </Link>
          </>
        }
      >
        <div className="text-center py-2">
          <FiCheckCircle className="mx-auto text-4xl text-emerald-600" aria-hidden="true" />
          <p className="mt-3 text-2xl font-bold tabular-nums">{formatMoney(done.total ?? 0)}</p>
          <p className="text-sm muted">
            {methodLabel(done.paymentMethod)} · {table.name} is free again
          </p>
          {credit.map((c, i) => (
            <p key={i} className="text-sm mt-2">
              {formatMoney(c.amount)} added to <strong>{c.customerName}</strong>&apos;s credit.
            </p>
          ))}
        </div>
      </Modal>
    );
  }

  if (!s) return null;

  let discount: DiscountInput | null = null;
  const v = Number(value);
  if (mode === "member" && memberPct > 0) discount = { kind: "percent", value: memberPct };
  if (mode === "percent" && v > 0) discount = { kind: "percent", value: Math.min(100, v) };
  if (mode === "amount" && v > 0) discount = { kind: "amount", value: v };

  const isPaused = s.status === "paused";
  const at = isPaused ? Date.now() : endAt;
  const perGame = s.pricing === "per_game";
  const bill = computeBill({
    segments: s.segments,
    at,
    minimumMinutes: settings.minimumMinutes,
    pricing: s.pricing,
    games: s.games,
    items: s.items,
    discount,
  });
  const pct = discountPercentOf(bill.subtotal, bill.discountAmount);
  const limit = Math.max(settings.staffMaxDiscountPercent, memberPct);
  const overLimit = !can("manager") && !discountWithinLimit(bill.subtotal, discount, limit);
  const nothingCounted = perGame && s.games.every((g) => g.count === 0) && s.items.length === 0;

  // ── Shares ─────────────────────────────────────────────────────
  const n = rows.length;
  const losers = rows.map((r, i) => (r.loser ? i : -1)).filter((i) => i >= 0);
  const computed: number[] =
    splitMode === "equal"
      ? splitEqual(bill.total, n)
      : splitMode === "loser" || splitMode === "teams"
        ? splitAmong(bill.total, n, losers)
        : rows.map((r) => (r.amount === "" ? 0 : Number(r.amount)));
  const shares = split
    ? rows.map((r, i) => ({ label: r.label.trim(), amount: computed[i], method: r.method, customer: r.customer }))
    : [{ label: "", amount: bill.total, method: method ?? ("cash" as PaymentMethod), customer: payer }];
  const paying = split ? shares.filter((x) => x.amount > 0) : shares;
  const sum = computed.reduce((a, b) => a + (Number.isFinite(b) ? b : 0), 0);

  // Problems with the way it's being paid, checked live (the server checks again).
  const payProblem = (() => {
    if (!split && !method) return "Choose how the customer is paying.";
    if (split && (splitMode === "loser" || splitMode === "teams") && losers.length === 0) {
      return `Tick who ${splitMode === "loser" ? "lost" : "is in the losing team"}.`;
    }
    const p = sharesProblem(
      bill.total,
      paying.map((x) => ({ amount: x.amount, method: x.method, customerId: x.customer?.id ?? null })),
    );
    if (p) return p;
    const credit = new Map<string, { c: PickedCustomer; amount: number }>();
    const prepaid = new Map<string, { c: PickedCustomer; amount: number }>();
    for (const x of paying) {
      if (!x.customer) continue;
      const m = x.method === "credit" ? credit : x.method === "account" ? prepaid : null;
      if (!m) continue;
      const e = m.get(x.customer.id) ?? { c: x.customer, amount: 0 };
      e.amount += x.amount;
      m.set(x.customer.id, e);
    }
    for (const { c, amount } of Array.from(credit.values())) {
      const cp = creditProblem(c, amount, can("manager"));
      if (cp) return cp;
    }
    for (const { c, amount } of Array.from(prepaid.values())) {
      if (c.balance < amount) return `${c.name} has ${formatMoney(c.balance)} prepaid — not enough for ${formatMoney(amount)}.`;
    }
    return null;
  })();

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (nothingCounted) return setError("Count the frames played on the table card first.");
    if ((mode === "percent" || mode === "amount") && !(v > 0)) return setError("Enter the discount, or choose No discount.");
    if (mode === "percent" && v > 100) return setError("A percentage discount can't be over 100%.");
    if (overLimit) return setError(`Staff can give up to ${limit}% off. Ask a manager for more.`);
    if (payProblem) return setError(payProblem);
    setBusy(true);
    setError(null);
    try {
      const res = await api<{ session: SessionDTO }>(`/api/sessions/${s.id}/checkout`, {
        body: {
          endAt: isPaused ? undefined : new Date(endAt).toISOString(),
          payments: paying.map((x) => ({
            label: x.label,
            amount: x.amount,
            method: x.method,
            customerId: needsCustomer(x.method) ? x.customer?.id ?? null : null,
          })),
          splitMode: split ? splitMode : undefined,
          discount: discount ? { ...discount, reason: reason.trim() || (mode === "member" ? `${MEMBERSHIP_LABELS[member]} member` : "") } : null,
          notes: notes.trim(),
        },
      });
      setDone(res.session);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const setRow = (i: number, patch: Partial<ShareRow>) => setRows((r) => r.map((x, k) => (k === i ? { ...x, ...patch } : x)));
  const segRows = s.segments.map((g, i) => ({ ...g, ...bill.segments[i] }));
  const leftover = bill.total % n;

  return (
    <Modal
      open
      onClose={onClose}
      busy={busy}
      size="xl"
      title={`Bill · ${table.name}`}
      description={`${s.customer?.name ?? s.customerName ?? "Walk-in"} · ${perGame ? "per game" : "hourly"} · started ${formatTime(s.startedAt, tz)}${
        isPaused ? " · paused" : ` · stopped ${formatTime(endAt, tz)}`
      }`}
      footer={
        <>
          <button type="button" className="btn btn-secondary" onClick={onClose} disabled={busy}>
            Keep playing
          </button>
          <button type="submit" form="checkout-form" className="btn btn-primary" disabled={busy || nothingCounted}>
            {busy ? "Recording…" : `Take ${formatMoney(bill.total)}`}
          </button>
        </>
      }
    >
      <form id="checkout-form" onSubmit={submit} className="space-y-5">
        {/* Itemised bill */}
        <div className="rounded-xl border border-line overflow-hidden">
          <table className="w-full text-sm">
            <tbody>
              {!perGame &&
                segRows.map((g, i) => (
                  <tr key={i} className="border-b border-line">
                    <td className="px-3 py-2">
                      {g.tableName}
                      <span className="block text-xs subtle">
                        {formatDuration(g.minutes)} at {formatMoney(g.rate)}/hr
                        {i === 0 && bill.playedMinutes < settings.minimumMinutes && ` · minimum ${settings.minimumMinutes} min`}
                      </span>
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums">{formatMoney(g.amount)}</td>
                  </tr>
                ))}
              {perGame &&
                s.games
                  .filter((g) => g.count > 0)
                  .map((g) => (
                    <tr key={g.gameTypeId} className="border-b border-line">
                      <td className="px-3 py-2">
                        {g.count} × {g.name}
                        <span className="block text-xs subtle">
                          {formatMoney(g.price)}/{g.unit}
                        </span>
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums">{formatMoney(g.price * g.count)}</td>
                    </tr>
                  ))}
              {perGame && (
                <tr className="border-b border-line">
                  <td className="px-3 py-2 text-xs subtle" colSpan={2}>
                    {formatDuration(bill.playedMinutes)} on the table — time isn&apos;t charged on per-game pricing.
                  </td>
                </tr>
              )}
              {s.items.map((it) => (
                <tr key={it.name} className="border-b border-line">
                  <td className="px-3 py-2">
                    {it.qty} × {it.name}
                    <span className="block text-xs subtle">{formatMoney(it.unitPrice)} each</span>
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums">{formatMoney(it.unitPrice * it.qty)}</td>
                </tr>
              ))}
              <tr className="border-b border-line">
                <td className="px-3 py-2" colSpan={2}>
                  <button type="button" className="text-xs font-semibold text-[var(--brand)] hover:underline" onClick={onEditExtras}>
                    {s.items.length ? "Edit extras" : "+ Add drinks or snacks"}
                  </button>
                </td>
              </tr>
              {bill.discountAmount > 0 && (
                <tr className="border-b border-line">
                  <td className="px-3 py-2">Discount ({discount?.kind === "percent" ? `${discount.value}%` : `${pct.toFixed(1)}% of bill`})</td>
                  <td className="px-3 py-2 text-right tabular-nums">−{formatMoney(bill.discountAmount)}</td>
                </tr>
              )}
              <tr className="bg-surface-2">
                <td className="px-3 py-3 font-semibold">Total</td>
                <td className="px-3 py-3 text-right text-lg font-bold tabular-nums">{formatMoney(bill.total)}</td>
              </tr>
            </tbody>
          </table>
        </div>
        {nothingCounted && <Alert tone="warning">No frames have been counted yet. Use + on the table card to count the frames played.</Alert>}

        {/* Discount */}
        <fieldset>
          <legend className="label">Discount</legend>
          <div className="segmented flex-wrap" role="group" aria-label="Discount type">
            {(["none", ...(memberPct > 0 ? ["member"] : []), "percent", "amount"] as DiscountMode[]).map((m) => (
              <button key={m} type="button" aria-pressed={mode === m} onClick={() => setMode(m)}>
                {m === "none" ? "No discount" : m === "member" ? `${MEMBERSHIP_LABELS[member]} ${memberPct}%` : m === "percent" ? "Percent" : "Amount"}
              </button>
            ))}
          </div>
          {(mode === "percent" || mode === "amount") && (
            <div className="grid sm:grid-cols-2 gap-3 mt-3">
              <div>
                <label className="label" htmlFor="disc-v">
                  {mode === "percent" ? "Percent off" : "Rupees off"}
                </label>
                <input
                  id="disc-v"
                  className="input"
                  inputMode="numeric"
                  value={value}
                  onChange={(e) => setValue(e.target.value.replace(/[^\d]/g, "").slice(0, 7))}
                  aria-invalid={overLimit || undefined}
                />
                {!can("manager") && <p className={overLimit ? "field-error" : "hint"}>Staff limit: {limit}% of the bill.</p>}
              </div>
              <div>
                <label className="label" htmlFor="disc-r">
                  Reason
                </label>
                <input id="disc-r" className="input" value={reason} maxLength={120} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Regular, table issue" />
              </div>
            </div>
          )}
        </fieldset>

        {/* Payment */}
        <fieldset>
          <legend className="label">Payment</legend>
          <div className="segmented mb-3" role="group" aria-label="Whole bill or split">
            <button type="button" aria-pressed={!split} onClick={() => setSplit(false)}>
              One payment
            </button>
            <button type="button" aria-pressed={split} onClick={() => setSplit(true)}>
              Split the bill
            </button>
          </div>

          {!split && (
            <>
              <div role="radiogroup" aria-label="Payment method" className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {PAYMENT_METHODS.map((m) => (
                  <button key={m} type="button" role="radio" aria-checked={method === m} className="choice" onClick={() => setMethod(m)}>
                    <span className="block">{PAYMENT_LABELS[m]}</span>
                    {m === "account" && payer && <span className="block text-[11px] subtle">Balance {formatMoney(payer.balance)}</span>}
                    {m === "credit" && payer && (
                      <span className="block text-[11px] subtle">
                        Owes {formatMoney(payer.debt ?? 0)}
                        {payer.creditLimit != null ? ` / limit ${formatMoney(payer.creditLimit)}` : " · no limit set"}
                      </span>
                    )}
                  </button>
                ))}
              </div>
              {method && needsCustomer(method) && (
                <div className="mt-3">
                  <CustomerPicker value={payer} onChange={setPayer} label={method === "credit" ? "Customer taking the credit" : "Customer paying from balance"} />
                </div>
              )}
            </>
          )}

          {split && (
            <div className="space-y-3">
              <div className="segmented flex-wrap" role="group" aria-label="How to split">
                {SPLIT_MODES.filter((m) => m !== "teams" || n >= 3).map((m) => (
                  <button key={m} type="button" aria-pressed={splitMode === m} onClick={() => setSplitMode(m)}>
                    {SPLIT_LABELS[m]}
                  </button>
                ))}
              </div>
              <ul className="space-y-2">
                {rows.map((r, i) => (
                  <li key={i} className="rounded-xl border border-line p-3 space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        className="input flex-1 min-w-[120px]"
                        value={r.label}
                        maxLength={80}
                        onChange={(e) => setRow(i, { label: e.target.value })}
                        aria-label={`Share ${i + 1} name`}
                      />
                      {(splitMode === "loser" || splitMode === "teams") && (
                        <label className="flex items-center gap-1.5 text-sm">
                          <input
                            type={splitMode === "loser" ? "radio" : "checkbox"}
                            name="loser"
                            className="h-4 w-4 accent-[var(--brand)]"
                            checked={r.loser}
                            onChange={() =>
                              setRows((all) =>
                                all.map((x, k) => (splitMode === "loser" ? { ...x, loser: k === i } : k === i ? { ...x, loser: !x.loser } : x)),
                              )
                            }
                          />
                          {splitMode === "loser" ? "Lost" : "Losing team"}
                        </label>
                      )}
                      <div className="w-32">
                        {splitMode === "custom" ? (
                          <input
                            className="input text-right tabular-nums"
                            inputMode="numeric"
                            value={r.amount}
                            placeholder="0"
                            onChange={(e) => setRow(i, { amount: e.target.value.replace(/[^\d]/g, "").slice(0, 7) })}
                            aria-label={`Amount for ${r.label || `share ${i + 1}`}`}
                          />
                        ) : (
                          <p className="text-right font-semibold tabular-nums px-1" aria-label={`Amount for ${r.label || `share ${i + 1}`}`}>
                            {formatMoney(computed[i])}
                          </p>
                        )}
                      </div>
                      <select
                        className="input w-auto"
                        value={r.method}
                        onChange={(e) => setRow(i, { method: e.target.value as PaymentMethod })}
                        disabled={computed[i] === 0 && splitMode !== "custom"}
                        aria-label={`How ${r.label || `share ${i + 1}`} pays`}
                      >
                        {PAYMENT_METHODS.map((m) => (
                          <option key={m} value={m}>
                            {PAYMENT_LABELS[m]}
                          </option>
                        ))}
                      </select>
                      {n > 2 && (
                        <button
                          type="button"
                          className="btn btn-ghost btn-icon"
                          onClick={() => setRows((all) => all.filter((_, k) => k !== i))}
                          aria-label={`Remove ${r.label || `share ${i + 1}`}`}
                        >
                          <FiTrash2 />
                        </button>
                      )}
                    </div>
                    {needsCustomer(r.method) && computed[i] > 0 && (
                      <CustomerPicker
                        value={r.customer}
                        onChange={(c) => setRow(i, { customer: c })}
                        label={r.method === "credit" ? `Customer taking ${r.label || "this share"} on credit` : `Prepaid balance paying for ${r.label || "this share"}`}
                      />
                    )}
                  </li>
                ))}
              </ul>
              <div className="flex flex-wrap items-center justify-between gap-2">
                {n < 8 ? (
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => setRows((all) => [...all, { label: `Player ${all.length + 1}`, amount: "", method: "cash", customer: null, loser: false }])}
                  >
                    <FiPlus aria-hidden="true" /> Add a person
                  </button>
                ) : (
                  <span />
                )}
                <p className={`text-sm tabular-nums ${sum === bill.total ? "text-emerald-700 dark:text-emerald-400" : "text-red-600 dark:text-red-400"}`} aria-live="polite">
                  Shares {formatMoney(sum)} of {formatMoney(bill.total)}
                  {sum !== bill.total && ` · ${sum < bill.total ? `${formatMoney(bill.total - sum)} short` : `${formatMoney(sum - bill.total)} too much`}`}
                </p>
              </div>
              {splitMode === "equal" && leftover !== 0 && (
                <p className="hint">
                  The extra rupee{leftover > 1 ? "s go" : " goes"} to the first {leftover === 1 ? "person" : `${leftover} people`} so the shares add up exactly.
                </p>
              )}
            </div>
          )}
          {payProblem && (split || method) && <p className="field-error mt-2">{payProblem}</p>}
        </fieldset>

        <div>
          <label className="label" htmlFor="co-notes">
            Note on receipt (optional)
          </label>
          <input id="co-notes" className="input" value={notes} maxLength={300} onChange={(e) => setNotes(e.target.value)} />
        </div>

        {error && <Alert>{error}</Alert>}
        <p className="text-xs subtle">Signed in as {user.name}. The game ends and the table frees when you take payment.</p>
      </form>
    </Modal>
  );
}
