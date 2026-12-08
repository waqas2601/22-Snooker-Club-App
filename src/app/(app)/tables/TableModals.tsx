"use client";

import { useEffect, useMemo, useState } from "react";
import { FiMinus, FiPlus } from "react-icons/fi";
import Modal from "@/components/ui/Modal";
import Field from "@/components/ui/Field";
import Alert from "@/components/ui/Alert";
import { Spinner } from "@/components/ui/States";
import CustomerPicker, { type PickedCustomer } from "@/components/CustomerPicker";
import { api, RequestError, useApi } from "@/lib/client/api";
import { formatMoney } from "@/lib/format";
import { fromLocalInput, toLocalInput } from "@/lib/time";
import { CATEGORY_LABELS, PRODUCT_CATEGORIES, type ProductCategory } from "@/lib/constants";
import type { FloorTable, GameTypeDTO } from "@/lib/floor";
import { tablePriceLabel } from "@/lib/pricing";
import { TABLE_PRICING, TABLE_PRICING_LABELS, type SessionPricing, type TablePricing } from "@/lib/constants";
import { useApp } from "@/components/shell/AppContext";

function Footer({ onClose, busy, label, form }: { onClose: () => void; busy: boolean; label: string; form: string }) {
  return (
    <>
      <button type="button" className="btn btn-secondary" onClick={onClose} disabled={busy}>
        Cancel
      </button>
      <button type="submit" form={form} className="btn btn-primary" disabled={busy}>
        {busy ? "Saving…" : label}
      </button>
    </>
  );
}

// ── Start a game ─────────────────────────────────────────────────
export function StartModal({ table, onClose, onDone }: { table: FloorTable | null; onClose: () => void; onDone: (msg: string) => void }) {
  const [customer, setCustomer] = useState<PickedCustomer | null>(null);
  const [walkIn, setWalkIn] = useState("");
  const [players, setPlayers] = useState("");
  const [pricing, setPricing] = useState<SessionPricing | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (table) {
      setPricing(table.pricing === "both" ? null : table.pricing);
      setCustomer(null);
      setWalkIn(table.reservation?.name ?? "");
      setPlayers("");
      setError(null);
    }
  }, [table]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!table) return;
    const names = players
      .split(",")
      .map((p) => p.trim())
      .filter(Boolean);
    if (names.length > 8) return setError("Up to 8 player names, please.");
    if (names.some((n) => n.length > 40)) return setError("Player names must be 40 characters or fewer.");
    if (!pricing) return setError("Choose how this game is charged: by the hour or per game.");
    setBusy(true);
    setError(null);
    try {
      await api("/api/sessions", {
        body: { tableId: table.id, customerId: customer?.id ?? null, customerName: customer ? "" : walkIn.trim(), players: names, pricing },
      });
      onDone(`Game started on ${table.name}.`);
    } catch (err) {
      setError((err as Error).message);
      if (err instanceof RequestError && err.status === 409) onDone("");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={!!table}
      onClose={onClose}
      busy={busy}
      title={`Start a game on ${table?.name ?? ""}`}
      description={
        table
          ? table.pricing === "per_game"
            ? `Charged per game (${tablePriceLabel(table)}). Count the frames on the table card as they're played.`
            : table.pricing === "hourly"
              ? `${formatMoney(table.hourlyRate)} per hour. The timer starts when you press Start.`
              : "This table can be charged by the hour or per game."
          : undefined
      }
      footer={<Footer onClose={onClose} busy={busy} label="Start timer" form="start-form" />}
    >
      <form id="start-form" onSubmit={submit} className="space-y-4">
        {table?.reservation && (
          <Alert tone="info">
            Reserved for <strong>{table.reservation.name}</strong>. Starting the game clears the reservation.
          </Alert>
        )}
        {table?.pricing === "both" && (
          <fieldset>
            <legend className="label">How is this game charged?</legend>
            <div role="radiogroup" className="grid grid-cols-2 gap-2">
              <button type="button" role="radio" aria-checked={pricing === "hourly"} className="choice" onClick={() => setPricing("hourly")}>
                <span className="block font-semibold">By the hour</span>
                <span className="block text-xs subtle">{formatMoney(table.hourlyRate)}/hr, timed</span>
              </button>
              <button type="button" role="radio" aria-checked={pricing === "per_game"} className="choice" onClick={() => setPricing("per_game")}>
                <span className="block font-semibold">Per game</span>
                <span className="block text-xs subtle">
                  {table.defaultGame ? `${formatMoney(table.defaultGame.price)}/${table.defaultGame.unit}, frames counted` : "Frames counted"}
                </span>
              </button>
            </div>
          </fieldset>
        )}
        <CustomerPicker value={customer} onChange={setCustomer} label="Registered customer (optional)" />
        {!customer && (
          <Field label="Or walk-in name (optional)" hint="Leave both empty for an anonymous walk-in.">
            <input className="input" value={walkIn} maxLength={80} onChange={(e) => setWalkIn(e.target.value)} />
          </Field>
        )}
        <Field label="Players (optional)" hint="Separate names with commas.">
          <input className="input" value={players} onChange={(e) => setPlayers(e.target.value)} placeholder="e.g. Bilal, Hamza" />
        </Field>
        {error && <Alert>{error}</Alert>}
      </form>
    </Modal>
  );
}

// ── Reserve a table ──────────────────────────────────────────────
export function ReserveModal({ table, onClose, onDone }: { table: FloorTable | null; onClose: () => void; onDone: (msg: string) => void }) {
  const { settings } = useApp();
  const tz = settings.timezone;
  const [form, setForm] = useState({ name: "", phone: "", at: "", note: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!table) return;
    const r = table.reservation;
    const nextHalfHour = Math.ceil((Date.now() + 30 * 60_000) / (30 * 60_000)) * 30 * 60_000;
    setForm({
      name: r?.name ?? "",
      phone: r?.phone ?? "",
      at: toLocalInput(r ? new Date(r.at).getTime() : nextHalfHour, tz),
      note: r?.note ?? "",
    });
    setError(null);
  }, [table, tz]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!table) return;
    if (!form.name.trim()) return setError("Enter who the table is for.");
    const at = fromLocalInput(form.at, tz);
    if (!at) return setError("Choose a date and time.");
    if (at < Date.now() - 60 * 60_000) return setError("That time has already passed.");
    if (form.phone && !/^[0-9+\-() ]{7,20}$/.test(form.phone.trim())) return setError("That phone number doesn't look right.");
    setBusy(true);
    setError(null);
    try {
      await api(`/api/tables/${table.id}`, {
        method: "PATCH",
        body: { reservation: { name: form.name.trim(), phone: form.phone.trim(), at: new Date(at).toISOString(), note: form.note.trim() } },
      });
      onDone(`${table.name} reserved for ${form.name.trim()}.`);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={!!table}
      onClose={onClose}
      busy={busy}
      title={`${table?.reservation ? "Edit reservation" : "Reserve"} · ${table?.name ?? ""}`}
      footer={<Footer onClose={onClose} busy={busy} label="Save reservation" form="reserve-form" />}
    >
      <form id="reserve-form" onSubmit={submit} className="space-y-4">
        <Field label="Name">
          <input className="input" value={form.name} maxLength={80} onChange={(e) => setForm({ ...form, name: e.target.value })} data-autofocus />
        </Field>
        <div className="grid sm:grid-cols-2 gap-4">
          <Field label="Phone (optional)">
            <input className="input" inputMode="tel" value={form.phone} maxLength={20} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
          </Field>
          <Field label="Arriving at" hint={`Club time (${tz.replace("_", " ")})`}>
            <input className="input" type="datetime-local" value={form.at} onChange={(e) => setForm({ ...form, at: e.target.value })} />
          </Field>
        </div>
        <Field label="Note (optional)">
          <input className="input" value={form.note} maxLength={200} onChange={(e) => setForm({ ...form, note: e.target.value })} placeholder="e.g. 4 players, birthday" />
        </Field>
        {error && <Alert>{error}</Alert>}
      </form>
    </Modal>
  );
}

// ── Extras (canteen items) ───────────────────────────────────────
interface Product {
  id: string;
  name: string;
  category: ProductCategory;
  price: number;
  active: boolean;
}

export function ExtrasModal({ table, onClose, onDone }: { table: FloorTable | null; onClose: () => void; onDone: (msg: string) => void }) {
  const { data, error: loadError, loading } = useApi<{ products: Product[] }>(table ? "/api/products" : null);
  const [qty, setQty] = useState<Record<string, number>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const session = table?.session;

  useEffect(() => {
    if (!session) return;
    const q: Record<string, number> = {};
    for (const i of session.items) if (i.productId) q[i.productId] = i.qty;
    setQty(q);
    setError(null);
  }, [session]);

  // Items already on the bill keep their original price.
  const priceOf = useMemo(() => {
    const m = new Map<string, number>();
    for (const i of session?.items ?? []) if (i.productId) m.set(i.productId, i.unitPrice);
    return (p: Product) => m.get(p.id) ?? p.price;
  }, [session]);

  const products = (data?.products ?? []).filter((p) => p.active || qty[p.id]);
  const total = products.reduce((a, p) => a + (qty[p.id] ?? 0) * priceOf(p), 0);
  const change = (id: string, d: number) => setQty((q) => ({ ...q, [id]: Math.max(0, Math.min(99, (q[id] ?? 0) + d)) }));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!session || !table) return;
    setBusy(true);
    setError(null);
    try {
      const items = Object.entries(qty)
        .filter(([, n]) => n > 0)
        .map(([productId, n]) => ({ productId, qty: n }));
      await api(`/api/sessions/${session.id}/items`, { body: { items } });
      onDone(`Extras updated for ${table.name}.`);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={!!table}
      onClose={onClose}
      busy={busy}
      size="lg"
      title={`Extras · ${table?.name ?? ""}`}
      description="Drinks and snacks are added to this game's bill."
      footer={
        <>
          <p className="sm:mr-auto self-center text-sm">
            Extras total <strong className="tabular-nums">{formatMoney(total)}</strong>
          </p>
          <Footer onClose={onClose} busy={busy} label="Save extras" form="extras-form" />
        </>
      }
    >
      <form id="extras-form" onSubmit={submit}>
        {loading && (
          <div className="py-8 flex justify-center">
            <Spinner className="h-6 w-6 text-ink-3" />
          </div>
        )}
        {loadError && <Alert>{loadError}</Alert>}
        {data && products.length === 0 && <p className="text-sm muted py-6 text-center">No items on the menu yet. A manager can add them in Settings.</p>}
        {PRODUCT_CATEGORIES.map((cat) => {
          const list = products.filter((p) => p.category === cat);
          if (!list.length) return null;
          return (
            <fieldset key={cat} className="mb-4">
              <legend className="text-xs font-semibold uppercase tracking-wide subtle mb-2">{CATEGORY_LABELS[cat]}</legend>
              <ul className="divide-y divide-[var(--border)] rounded-xl border border-line">
                {list.map((p) => {
                  const n = qty[p.id] ?? 0;
                  return (
                    <li key={p.id} className="flex items-center gap-3 px-3 py-2">
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium truncate">{p.name}</p>
                        <p className="text-xs subtle tabular-nums">{formatMoney(priceOf(p))}</p>
                      </div>
                      <div className="flex items-center gap-1">
                        <button type="button" className="btn btn-secondary btn-icon h-8 w-8" onClick={() => change(p.id, -1)} disabled={n === 0} aria-label={`One less ${p.name}`}>
                          <FiMinus />
                        </button>
                        <span className="w-8 text-center tabular-nums font-semibold" aria-live="polite" aria-label={`${n} ${p.name}`}>
                          {n}
                        </span>
                        <button type="button" className="btn btn-secondary btn-icon h-8 w-8" onClick={() => change(p.id, 1)} aria-label={`One more ${p.name}`}>
                          <FiPlus />
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </fieldset>
          );
        })}
        {error && <Alert>{error}</Alert>}
      </form>
    </Modal>
  );
}

// ── Move a game ──────────────────────────────────────────────────
export function MoveModal({
  table,
  tables,
  onClose,
  onDone,
}: {
  table: FloorTable | null;
  tables: FloorTable[];
  onClose: () => void;
  onDone: (msg: string) => void;
}) {
  const [target, setTarget] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const pricing = table?.session?.pricing ?? "hourly";
  const options = tables.filter((t) => t.id !== table?.id && !t.session && (t.pricing === "both" || t.pricing === pricing));

  useEffect(() => {
    setTarget(null);
    setError(null);
  }, [table]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!table?.session) return;
    if (!target) return setError("Pick the table to move to.");
    setBusy(true);
    setError(null);
    try {
      await api(`/api/sessions/${table.session.id}/move`, { body: { tableId: target } });
      onDone(`Game moved from ${table.name} to ${tables.find((t) => t.id === target)?.name}.`);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={!!table}
      onClose={onClose}
      busy={busy}
      title={`Move game from ${table?.name ?? ""}`}
      description={
        pricing === "per_game"
          ? "Frames counted so far stay on the bill. Only tables that offer per-game pricing are listed."
          : "Time so far stays charged at this table's rate; from now on the new table's rate applies."
      }
      footer={<Footer onClose={onClose} busy={busy} label="Move game" form="move-form" />}
    >
      <form id="move-form" onSubmit={submit}>
        {options.length === 0 ? (
          <p className="text-sm muted py-4">No other free table offers {pricing === "per_game" ? "per-game" : "hourly"} pricing right now.</p>
        ) : (
          <div role="radiogroup" aria-label="Move to" className="grid sm:grid-cols-2 gap-2">
            {options.map((t) => (
              <button
                key={t.id}
                type="button"
                role="radio"
                aria-checked={target === t.id}
                className="choice"
                onClick={() => setTarget(t.id)}
              >
                <span className="block font-semibold">{t.name}</span>
                <span className="block text-xs subtle">
                  {tablePriceLabel(t)}
                  {t.reservation ? ` · reserved for ${t.reservation.name}` : ""}
                </span>
              </button>
            ))}
          </div>
        )}
        {error && <Alert className="mt-4">{error}</Alert>}
      </form>
    </Modal>
  );
}

// ── Add / edit a table ───────────────────────────────────────────
export function TableFormModal({
  open,
  table,
  gameTypes,
  onClose,
  onDone,
}: {
  open: boolean;
  table: FloorTable | null;
  gameTypes: GameTypeDTO[];
  onClose: () => void;
  onDone: (msg: string) => void;
}) {
  const { settings } = useApp();
  const [form, setForm] = useState({ name: "", kind: "snooker", hourlyRate: "", pricing: "hourly" as TablePricing, defaultGameType: "" });
  const [fields, setFields] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setForm(
      table
        ? { name: table.name, kind: table.kind, hourlyRate: String(table.hourlyRate), pricing: table.pricing, defaultGameType: table.defaultGame ? (table.defaultGame as GameTypeDTO).id ?? "" : "" }
        : { name: "", kind: "snooker", hourlyRate: String(settings.defaultHourlyRate), pricing: "hourly", defaultGameType: gameTypes[0]?.id ?? "" },
    );
    setFields({});
    setError(null);
  }, [open, table, settings.defaultHourlyRate, gameTypes]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const f: Record<string, string> = {};
    if (!form.name.trim()) f.name = "Give the table a name.";
    const rate = Number(form.hourlyRate);
    if (form.pricing !== "per_game" && (!Number.isInteger(rate) || rate <= 0)) f.hourlyRate = "Enter a whole number of rupees above zero.";
    if (form.pricing !== "hourly" && gameTypes.length === 0) f.pricing = "Add a game type in Settings → Game types first.";
    setFields(f);
    if (Object.keys(f).length) return;
    setBusy(true);
    setError(null);
    try {
      const body = {
        name: form.name.trim(),
        kind: form.kind,
        hourlyRate: Number.isInteger(rate) && rate > 0 ? rate : table?.hourlyRate ?? settings.defaultHourlyRate,
        pricing: form.pricing,
        defaultGameType: form.pricing === "hourly" ? null : form.defaultGameType || null,
      };
      if (table) await api(`/api/tables/${table.id}`, { method: "PATCH", body });
      else await api("/api/tables", { body });
      onDone(table ? `${body.name} updated.` : `${body.name} added.`);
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
      title={table ? `Edit ${table.name}` : "Add a table"}
      footer={<Footer onClose={onClose} busy={busy} label={table ? "Save changes" : "Add table"} form="table-form" />}
    >
      <form id="table-form" onSubmit={submit} className="space-y-4" noValidate>
        <Field label="Name" error={fields.name}>
          <input className="input" value={form.name} maxLength={40} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="e.g. Table 9" />
        </Field>
        <div className="grid sm:grid-cols-2 gap-4">
          <Field label="Type">
            <select className="input" value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value })}>
              <option value="snooker">Snooker</option>
              <option value="pool">Pool</option>
            </select>
          </Field>
          <Field label="Pricing" error={fields.pricing}>
            <select className="input" value={form.pricing} onChange={(e) => setForm({ ...form, pricing: e.target.value as TablePricing })}>
              {TABLE_PRICING.map((p) => (
                <option key={p} value={p}>
                  {TABLE_PRICING_LABELS[p]}
                </option>
              ))}
            </select>
          </Field>
        </div>
        <div className="grid sm:grid-cols-2 gap-4">
          {form.pricing !== "per_game" && (
          <Field
            label="Rate per hour (Rs)"
            error={fields.hourlyRate}
            hint={table?.session ? "The running game keeps its current rate until it is paused or moved." : undefined}
          >
            <input className="input" inputMode="numeric" value={form.hourlyRate} onChange={(e) => setForm({ ...form, hourlyRate: e.target.value.replace(/[^\d]/g, "") })} />
          </Field>
          )}
          {form.pricing !== "hourly" && (
            <Field label="Shown on the card" hint="Staff can count any game type; prices are set in Settings → Game types.">
              <select className="input" value={form.defaultGameType} onChange={(e) => setForm({ ...form, defaultGameType: e.target.value })}>
                {gameTypes.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name} — {formatMoney(g.price)}/{g.unit}
                  </option>
                ))}
              </select>
            </Field>
          )}
        </div>
        {error && <Alert>{error}</Alert>}
      </form>
    </Modal>
  );
}
