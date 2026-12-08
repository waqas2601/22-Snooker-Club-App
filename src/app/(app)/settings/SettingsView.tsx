"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { FiEdit2, FiPlus, FiTrash2 } from "react-icons/fi";
import PageHeader from "@/components/shell/PageHeader";
import { useApp } from "@/components/shell/AppContext";
import Field from "@/components/ui/Field";
import Alert from "@/components/ui/Alert";
import Badge from "@/components/ui/Badge";
import Modal from "@/components/ui/Modal";
import ConfirmDialog from "@/components/ui/ConfirmDialog";
import { EmptyState, ErrorState, SkeletonRows } from "@/components/ui/States";
import { useToast } from "@/components/ui/Toast";
import { api, RequestError, useApi } from "@/lib/client/api";
import { formatHour, formatMoney } from "@/lib/format";
import { CATEGORY_LABELS, PRODUCT_CATEGORIES, TIMEZONES, WEEKDAYS, type ProductCategory } from "@/lib/constants";
import type { ClubSettings } from "@/lib/settings";

// ── Club settings ────────────────────────────────────────────────
function ClubSettingsForm() {
  const { settings, can } = useApp();
  const router = useRouter();
  const toast = useToast();
  const editable = can("owner");
  const [f, setF] = useState<ClubSettings>(settings);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fields, setFields] = useState<Record<string, string>>({});

  const num = (k: keyof ClubSettings) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value === "" ? ("" as unknown as number) : Number(e.target.value.replace(/[^\d]/g, "")) });

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const errs: Record<string, string> = {};
    if (f.clubName.trim().length < 2) errs.clubName = "Enter the club's name.";
    if (!(Number(f.defaultHourlyRate) > 0)) errs.defaultHourlyRate = "Enter a rate above zero.";
    if (!(Number(f.minimumMinutes) >= 0 && Number(f.minimumMinutes) <= 120)) errs.minimumMinutes = "Between 0 and 120 minutes.";
    if (!(Number(f.staffMaxDiscountPercent) >= 0 && Number(f.staffMaxDiscountPercent) <= 100)) errs.staffMaxDiscountPercent = "Between 0 and 100.";
    for (const k of ["silver", "gold"] as const) {
      const v = Number(f.memberDiscountPercent[k]);
      if (!(v >= 0 && v <= 100)) errs[`member.${k}`] = "Between 0 and 100.";
    }
    if (!(Number(f.creditOverdueDays) >= 1 && Number(f.creditOverdueDays) <= 365)) errs.creditOverdueDays = "Between 1 and 365 days.";
    f.openingHours.forEach((h) => {
      if (!h.closed && h.open === h.close) errs[`day${h.day}`] = "Opening and closing time can't be the same.";
    });
    setFields(errs);
    if (Object.keys(errs).length) return setError("Please fix the highlighted fields.");
    setBusy(true);
    setError(null);
    try {
      await api("/api/settings", { method: "PUT", body: { ...f, clubName: f.clubName.trim() } });
      toast("Settings saved.");
      router.refresh();
    } catch (err) {
      setError((err as Error).message);
      if (err instanceof RequestError && err.fields) setFields(err.fields);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} noValidate className="space-y-4 sm:space-y-6">
      {!editable && <Alert tone="info">Only the owner can change these settings. You can view them here.</Alert>}
      <fieldset disabled={!editable || busy} className="space-y-4 sm:space-y-6">
        <section className="card card-pad">
          <h2 className="section-title mb-4">Club details</h2>
          <div className="grid gap-4 md:grid-cols-2">
            <Field label="Club name" error={fields.clubName} hint="Shown in the header and on receipts.">
              <input className="input" value={f.clubName} maxLength={80} onChange={(e) => setF({ ...f, clubName: e.target.value })} />
            </Field>
            <Field label="Phone">
              <input className="input" value={f.phone} maxLength={30} onChange={(e) => setF({ ...f, phone: e.target.value })} />
            </Field>
            <Field label="Address" className="md:col-span-2">
              <input className="input" value={f.address} maxLength={200} onChange={(e) => setF({ ...f, address: e.target.value })} />
            </Field>
            <Field label="Receipt footer" className="md:col-span-2">
              <input className="input" value={f.receiptFooter} maxLength={200} onChange={(e) => setF({ ...f, receiptFooter: e.target.value })} />
            </Field>
          </div>
        </section>

        <section className="card card-pad">
          <h2 className="section-title mb-4">Billing</h2>
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            <Field label="Currency" hint="All amounts are whole Pakistani rupees.">
              <input className="input" value="PKR (Rs)" disabled />
            </Field>
            <Field label="Default rate for new tables (Rs/hour)" error={fields.defaultHourlyRate} hint="Each table has its own rate on the Tables page.">
              <input className="input" inputMode="numeric" value={f.defaultHourlyRate} onChange={num("defaultHourlyRate")} />
            </Field>
            <Field label="Minimum charge (minutes)" error={fields.minimumMinutes} hint="Short games are charged at least this long.">
              <input className="input" inputMode="numeric" value={f.minimumMinutes} onChange={num("minimumMinutes")} />
            </Field>
            <Field label="Staff discount limit (%)" error={fields.staffMaxDiscountPercent} hint="Managers and the owner have no limit.">
              <input className="input" inputMode="numeric" value={f.staffMaxDiscountPercent} onChange={num("staffMaxDiscountPercent")} />
            </Field>
            <Field label="Silver member discount (%)" error={fields["member.silver"]}>
              <input
                className="input"
                inputMode="numeric"
                value={f.memberDiscountPercent.silver}
                onChange={(e) => setF({ ...f, memberDiscountPercent: { ...f.memberDiscountPercent, silver: Number(e.target.value.replace(/[^\d]/g, "")) } })}
              />
            </Field>
            <Field label="Credit overdue after (days)" error={fields.creditOverdueDays} hint="Unpaid credit older than this is marked overdue.">
              <input className="input" inputMode="numeric" value={f.creditOverdueDays} onChange={num("creditOverdueDays")} />
            </Field>
            <Field label="Gold member discount (%)" error={fields["member.gold"]}>
              <input
                className="input"
                inputMode="numeric"
                value={f.memberDiscountPercent.gold}
                onChange={(e) => setF({ ...f, memberDiscountPercent: { ...f.memberDiscountPercent, gold: Number(e.target.value.replace(/[^\d]/g, "")) } })}
              />
            </Field>
          </div>
        </section>

        <section className="card card-pad">
          <h2 className="section-title mb-1">Opening hours</h2>
          <p className="text-xs subtle mb-4">A closing time earlier than the opening time means after midnight. Used for occupancy figures.</p>
          <div className="grid gap-4 md:grid-cols-2 mb-5">
            <Field label="Timezone">
              <select className="input" value={f.timezone} onChange={(e) => setF({ ...f, timezone: e.target.value })}>
                {TIMEZONES.map((z) => (
                  <option key={z} value={z}>
                    {z === "Asia/Karachi" ? "Pakistan (Asia/Karachi)" : z}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Business day starts at" hint="Games that end before this hour count towards the previous day.">
              <select className="input" value={f.dayStartHour} onChange={(e) => setF({ ...f, dayStartHour: Number(e.target.value) })}>
                {Array.from({ length: 13 }, (_, h) => (
                  <option key={h} value={h}>
                    {formatHour(h)}
                  </option>
                ))}
              </select>
            </Field>
          </div>
          <div className="divide-y divide-[var(--border)] rounded-xl border border-line">
            {[1, 2, 3, 4, 5, 6, 0].map((d) => {
              const h = f.openingHours.find((x) => x.day === d)!;
              const upd = (patch: Partial<typeof h>) => setF({ ...f, openingHours: f.openingHours.map((x) => (x.day === d ? { ...x, ...patch } : x)) });
              return (
                <div key={d} className="flex flex-wrap items-center gap-3 px-3 py-2.5">
                  <span className="w-24 text-sm font-medium">{WEEKDAYS[d]}</span>
                  <label className="flex items-center gap-2 text-sm">
                    <input type="checkbox" checked={!h.closed} onChange={(e) => upd({ closed: !e.target.checked })} className="h-4 w-4 accent-[var(--brand)]" />
                    Open
                  </label>
                  {!h.closed && (
                    <div className="flex items-center gap-2">
                      <input type="time" className="input w-32" value={h.open} onChange={(e) => upd({ open: e.target.value })} aria-label={`${WEEKDAYS[d]} opening time`} />
                      <span className="subtle">to</span>
                      <input type="time" className="input w-32" value={h.close} onChange={(e) => upd({ close: e.target.value })} aria-label={`${WEEKDAYS[d]} closing time`} />
                    </div>
                  )}
                  {h.closed && <span className="text-sm subtle">Closed</span>}
                  {fields[`day${d}`] && <p className="field-error w-full">{fields[`day${d}`]}</p>}
                </div>
              );
            })}
          </div>
        </section>
      </fieldset>
      {error && <Alert>{error}</Alert>}
      {editable && (
        <div className="flex justify-end gap-2">
          <button type="button" className="btn btn-secondary" onClick={() => setF(settings)} disabled={busy}>
            Discard changes
          </button>
          <button type="submit" className="btn btn-primary" disabled={busy}>
            {busy ? "Saving…" : "Save settings"}
          </button>
        </div>
      )}
    </form>
  );
}

// ── Canteen menu ─────────────────────────────────────────────────
interface Product {
  id: string;
  name: string;
  category: ProductCategory;
  price: number;
  active: boolean;
}

function ProductForm({ product, open, onClose, onDone }: { product: Product | null; open: boolean; onClose: () => void; onDone: (m: string) => void }) {
  const [f, setF] = useState({ name: "", category: "drink" as ProductCategory, price: "", active: true });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastOpen, setLastOpen] = useState(false);
  if (open !== lastOpen) {
    setLastOpen(open);
    if (open) {
      setF(product ? { name: product.name, category: product.category, price: String(product.price), active: product.active } : { name: "", category: "drink", price: "", active: true });
      setError(null);
    }
  }

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!f.name.trim()) return setError("Enter the item's name.");
    const price = Number(f.price);
    if (!Number.isInteger(price) || price <= 0) return setError("Enter a price in whole rupees above zero.");
    setBusy(true);
    setError(null);
    try {
      const body = { name: f.name.trim(), category: f.category, price, active: f.active };
      if (product) await api(`/api/products/${product.id}`, { method: "PATCH", body });
      else await api("/api/products", { body });
      onDone(product ? "Item updated." : `${body.name} added to the menu.`);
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
      title={product ? `Edit ${product.name}` : "Add menu item"}
      description={product ? "Price changes apply to new sales only; past bills keep their price." : undefined}
      footer={
        <>
          <button type="button" className="btn btn-secondary" onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button type="submit" form="product-form" className="btn btn-primary" disabled={busy}>
            {busy ? "Saving…" : "Save item"}
          </button>
        </>
      }
    >
      <form id="product-form" onSubmit={submit} noValidate className="space-y-4">
        <Field label="Name">
          <input className="input" value={f.name} maxLength={60} onChange={(e) => setF({ ...f, name: e.target.value })} />
        </Field>
        <div className="grid grid-cols-2 gap-4">
          <Field label="Category">
            <select className="input" value={f.category} onChange={(e) => setF({ ...f, category: e.target.value as ProductCategory })}>
              {PRODUCT_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {CATEGORY_LABELS[c]}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Price (Rs)">
            <input className="input" inputMode="numeric" value={f.price} onChange={(e) => setF({ ...f, price: e.target.value.replace(/[^\d]/g, "").slice(0, 6) })} />
          </Field>
        </div>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" className="h-4 w-4 accent-[var(--brand)]" checked={f.active} onChange={(e) => setF({ ...f, active: e.target.checked })} />
          Available to add to bills
        </label>
        {error && <Alert>{error}</Alert>}
      </form>
    </Modal>
  );
}

function MenuSection() {
  const toast = useToast();
  const { data, error, reload } = useApi<{ products: Product[] }>("/api/products");
  const [editing, setEditing] = useState<{ product: Product | null } | null>(null);
  const [removing, setRemoving] = useState<Product | null>(null);

  return (
    <section className="card overflow-hidden">
      <div className="flex items-center justify-between px-4 sm:px-5 pt-4 pb-3">
        <div>
          <h2 className="section-title">Canteen menu</h2>
          <p className="text-xs subtle mt-0.5">Drinks and snacks staff can add to a game&apos;s bill.</p>
        </div>
        <button type="button" className="btn btn-primary btn-sm" onClick={() => setEditing({ product: null })}>
          <FiPlus aria-hidden="true" /> Add item
        </button>
      </div>
      {error && <ErrorState message={error} onRetry={() => reload()} />}
      {!data && !error && <SkeletonRows rows={5} />}
      {data && data.products.length === 0 && <EmptyState title="No menu items yet">Add drinks and snacks so staff can put them on bills.</EmptyState>}
      {data && data.products.length > 0 && (
        <div className="overflow-x-auto">
          <table className="data-table">
            <thead>
              <tr>
                <th>Item</th>
                <th className="hidden sm:table-cell">Category</th>
                <th className="text-right">Price</th>
                <th className="text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {data.products.map((p) => (
                <tr key={p.id} className={p.active ? "" : "opacity-60"}>
                  <td>
                    {p.name} {!p.active && <Badge>Unavailable</Badge>}
                  </td>
                  <td className="hidden sm:table-cell">{CATEGORY_LABELS[p.category]}</td>
                  <td className="num">{formatMoney(p.price)}</td>
                  <td>
                    <div className="flex justify-end gap-1">
                      <button type="button" className="btn btn-ghost btn-sm" onClick={() => setEditing({ product: p })} aria-label={`Edit ${p.name}`}>
                        <FiEdit2 aria-hidden="true" />
                      </button>
                      <button type="button" className="btn btn-ghost btn-sm text-red-600" onClick={() => setRemoving(p)} aria-label={`Delete ${p.name}`}>
                        <FiTrash2 aria-hidden="true" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <ProductForm
        open={!!editing}
        product={editing?.product ?? null}
        onClose={() => setEditing(null)}
        onDone={(m) => {
          setEditing(null);
          toast(m);
          reload(true);
        }}
      />
      <ConfirmDialog
        open={!!removing}
        onClose={() => setRemoving(null)}
        title={`Delete ${removing?.name ?? ""}?`}
        message="Items that have been sold before can't be deleted; mark them unavailable instead so old bills stay correct."
        confirmLabel="Delete"
        onConfirm={async () => {
          await api(`/api/products/${removing!.id}`, { method: "DELETE" });
          toast("Item deleted.");
          reload(true);
        }}
      />
    </section>
  );
}

// ── Game types (per-frame / per-game pricing) ───────────────────
interface GameTypeRow {
  id: string;
  name: string;
  unit: string;
  price: number;
  active: boolean;
}

function GameTypeForm({ item, open, onClose, onDone }: { item: GameTypeRow | null; open: boolean; onClose: () => void; onDone: (m: string) => void }) {
  const [f, setF] = useState({ name: "", unit: "frame", price: "", active: true });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastOpen, setLastOpen] = useState(false);
  if (open !== lastOpen) {
    setLastOpen(open);
    if (open) {
      setF(item ? { name: item.name, unit: item.unit, price: String(item.price), active: item.active } : { name: "", unit: "frame", price: "", active: true });
      setError(null);
    }
  }
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!f.name.trim()) return setError("Enter a name, for example Frame or 6-Ball.");
    if (!f.unit.trim()) return setError("Enter what one game is called, for example frame or game.");
    const price = Number(f.price);
    if (!Number.isInteger(price) || price <= 0) return setError("Enter a price in whole rupees above zero.");
    setBusy(true);
    setError(null);
    try {
      const body = { name: f.name.trim(), unit: f.unit.trim().toLowerCase(), price, active: f.active };
      if (item) await api(`/api/game-types/${item.id}`, { method: "PATCH", body });
      else await api("/api/game-types", { body });
      onDone(item ? "Game type updated." : `${body.name} added.`);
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
      title={item ? `Edit ${item.name}` : "Add game type"}
      description="Frames already counted on running games keep the price they were counted at."
      footer={
        <>
          <button type="button" className="btn btn-secondary" onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button type="submit" form="game-form" className="btn btn-primary" disabled={busy}>
            {busy ? "Saving…" : "Save game type"}
          </button>
        </>
      }
    >
      <form id="game-form" onSubmit={submit} noValidate className="space-y-4">
        <Field label="Name">
          <input className="input" value={f.name} maxLength={40} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="e.g. Frame, 6-Ball" />
        </Field>
        <div className="grid grid-cols-2 gap-4">
          <Field label="Price (Rs)">
            <input className="input" inputMode="numeric" value={f.price} onChange={(e) => setF({ ...f, price: e.target.value.replace(/[^\d]/g, "").slice(0, 6) })} />
          </Field>
          <Field label="Charged per" hint={`Shows as "Rs ${f.price || "150"}/${f.unit || "frame"}"`}>
            <input className="input" value={f.unit} maxLength={20} onChange={(e) => setF({ ...f, unit: e.target.value })} />
          </Field>
        </div>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" className="h-4 w-4 accent-[var(--brand)]" checked={f.active} onChange={(e) => setF({ ...f, active: e.target.checked })} />
          Available to count on tables
        </label>
        {error && <Alert>{error}</Alert>}
      </form>
    </Modal>
  );
}

function GameTypesSection() {
  const toast = useToast();
  const { data, error, reload } = useApi<{ gameTypes: GameTypeRow[] }>("/api/game-types?all=1");
  const [editing, setEditing] = useState<{ item: GameTypeRow | null } | null>(null);
  const [removing, setRemoving] = useState<GameTypeRow | null>(null);
  return (
    <section className="card overflow-hidden">
      <div className="flex items-center justify-between px-4 sm:px-5 pt-4 pb-3">
        <div>
          <h2 className="section-title">Game types</h2>
          <p className="text-xs subtle mt-0.5">Prices for per-game tables. Staff count each frame or game with +1 / −1 on the table card.</p>
        </div>
        <button type="button" className="btn btn-primary btn-sm" onClick={() => setEditing({ item: null })}>
          <FiPlus aria-hidden="true" /> Add game type
        </button>
      </div>
      {error && <ErrorState message={error} onRetry={() => reload()} />}
      {!data && !error && <SkeletonRows rows={4} />}
      {data && data.gameTypes.length === 0 && <EmptyState title="No game types yet">Add Frame, 6-Ball and so on to use per-game pricing on tables.</EmptyState>}
      {data && data.gameTypes.length > 0 && (
        <div className="overflow-x-auto">
          <table className="data-table">
            <thead>
              <tr>
                <th>Game type</th>
                <th className="text-right">Price</th>
                <th className="text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {data.gameTypes.map((g) => (
                <tr key={g.id} className={g.active ? "" : "opacity-60"}>
                  <td>
                    {g.name} {!g.active && <Badge>Unavailable</Badge>}
                  </td>
                  <td className="num">
                    {formatMoney(g.price)}/{g.unit}
                  </td>
                  <td>
                    <div className="flex justify-end gap-1">
                      <button type="button" className="btn btn-ghost btn-sm" onClick={() => setEditing({ item: g })} aria-label={`Edit ${g.name}`}>
                        <FiEdit2 aria-hidden="true" />
                      </button>
                      <button type="button" className="btn btn-ghost btn-sm text-red-600" onClick={() => setRemoving(g)} aria-label={`Delete ${g.name}`}>
                        <FiTrash2 aria-hidden="true" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <GameTypeForm
        open={!!editing}
        item={editing?.item ?? null}
        onClose={() => setEditing(null)}
        onDone={(m) => {
          setEditing(null);
          toast(m);
          reload(true);
        }}
      />
      <ConfirmDialog
        open={!!removing}
        onClose={() => setRemoving(null)}
        title={`Delete ${removing?.name ?? ""}?`}
        message="Game types that have been played can't be deleted (old bills use them) — mark them unavailable instead."
        confirmLabel="Delete"
        onConfirm={async () => {
          await api(`/api/game-types/${removing!.id}`, { method: "DELETE" });
          toast("Game type deleted.");
          reload(true);
        }}
      />
    </section>
  );
}

export default function SettingsView() {
  const [tab, setTab] = useState<"club" | "games" | "menu">("club");
  return (
    <>
      <PageHeader title="Settings" description="Club details, billing rules, opening hours, game prices and the canteen menu." />
      <div className="segmented mb-4 sm:mb-6" role="tablist" aria-label="Settings sections">
        <button type="button" role="tab" aria-selected={tab === "club"} onClick={() => setTab("club")}>
          Club &amp; billing
        </button>
        <button type="button" role="tab" aria-selected={tab === "games"} onClick={() => setTab("games")}>
          Game types
        </button>
        <button type="button" role="tab" aria-selected={tab === "menu"} onClick={() => setTab("menu")}>
          Canteen menu
        </button>
      </div>
      <div role="tabpanel">{tab === "club" ? <ClubSettingsForm /> : tab === "games" ? <GameTypesSection /> : <MenuSection />}</div>
    </>
  );
}
