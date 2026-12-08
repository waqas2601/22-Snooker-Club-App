"use client";

import { useEffect, useId, useRef, useState } from "react";
import { FiPlus, FiSearch, FiX } from "react-icons/fi";
import { api, qs } from "@/lib/client/api";
import { formatMoney } from "@/lib/format";
import { MEMBERSHIP_LABELS, type Membership } from "@/lib/constants";
import Badge from "@/components/ui/Badge";
import { Spinner } from "@/components/ui/States";

export interface PickedCustomer {
  id: string;
  name: string;
  phone?: string;
  membership: Membership;
  balance: number;
  debt?: number;
  creditLimit?: number | null;
}

interface Row extends PickedCustomer {
  visits: number;
}

/**
 * Search-as-you-type customer selector (a WAI-ARIA combobox), with a quick
 * "add new customer" form for first-time visitors.
 */
export default function CustomerPicker({
  value,
  onChange,
  label = "Customer",
}: {
  value: PickedCustomer | null;
  onChange: (c: PickedCustomer | null) => void;
  label?: string;
}) {
  const id = useId();
  const [q, setQ] = useState("");
  const [rows, setRows] = useState<Row[]>([]);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [loading, setLoading] = useState(false);
  const [adding, setAdding] = useState(false);
  const [newC, setNewC] = useState({ name: "", phone: "" });
  const [error, setError] = useState<string | null>(null);
  const reqId = useRef(0);

  useEffect(() => {
    if (!open) return;
    const my = ++reqId.current;
    setLoading(true);
    const t = setTimeout(async () => {
      try {
        const d = await api<{ customers: Row[] }>(`/api/customers${qs({ q, pageSize: 8, sort: q ? "visits" : "recent" })}`);
        if (my === reqId.current) {
          setRows(d.customers);
          setActive(0);
        }
      } catch (e) {
        if (my === reqId.current) setError((e as Error).message);
      } finally {
        if (my === reqId.current) setLoading(false);
      }
    }, 200);
    return () => clearTimeout(t);
  }, [q, open]);

  const pick = (c: PickedCustomer) => {
    onChange({ id: c.id, name: c.name, phone: c.phone, membership: c.membership, balance: c.balance, debt: c.debt ?? 0, creditLimit: c.creditLimit ?? null });
    setOpen(false);
    setQ("");
  };

  const create = async () => {
    setError(null);
    if (!newC.name.trim()) return setError("Enter the customer's name.");
    if (newC.phone && !/^[0-9+\-() ]{7,20}$/.test(newC.phone.trim())) return setError("That phone number doesn't look right.");
    try {
      const d = await api<{ customer: { id: string; name: string } }>("/api/customers", {
        body: { name: newC.name.trim(), phone: newC.phone.trim() },
      });
      pick({ id: d.customer.id, name: d.customer.name, phone: newC.phone.trim(), membership: "none", balance: 0, debt: 0, creditLimit: null });
      setAdding(false);
      setNewC({ name: "", phone: "" });
    } catch (e) {
      setError((e as Error).message);
    }
  };

  if (value) {
    return (
      <div>
        <p className="label">{label}</p>
        <div className="flex items-center gap-3 rounded-xl border border-line-strong px-3 py-2">
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold truncate">{value.name}</p>
            <p className="text-xs subtle truncate">
              {value.phone || "No phone"} · Balance {formatMoney(value.balance)}
              {(value.debt ?? 0) > 0 && ` · Owes ${formatMoney(value.debt!)}`}
            </p>
          </div>
          {value.membership !== "none" && <Badge tone={value.membership === "gold" ? "gold" : "gray"}>{MEMBERSHIP_LABELS[value.membership]}</Badge>}
          <button type="button" className="btn btn-ghost btn-icon h-8 w-8" onClick={() => onChange(null)} aria-label={`Remove ${value.name}`}>
            <FiX />
          </button>
        </div>
      </div>
    );
  }

  if (adding) {
    return (
      <div className="rounded-xl border border-line-strong p-3 space-y-3">
        <p className="text-sm font-semibold">New customer</p>
        <div className="grid sm:grid-cols-2 gap-3">
          <div>
            <label className="label" htmlFor={`${id}-n`}>
              Name
            </label>
            <input id={`${id}-n`} className="input" value={newC.name} maxLength={80} onChange={(e) => setNewC({ ...newC, name: e.target.value })} />
          </div>
          <div>
            <label className="label" htmlFor={`${id}-p`}>
              Phone (optional)
            </label>
            <input
              id={`${id}-p`}
              className="input"
              inputMode="tel"
              value={newC.phone}
              maxLength={20}
              onChange={(e) => setNewC({ ...newC, phone: e.target.value })}
            />
          </div>
        </div>
        {error && <p className="field-error">{error}</p>}
        <div className="flex gap-2 justify-end">
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => setAdding(false)}>
            Cancel
          </button>
          <button type="button" className="btn btn-primary btn-sm" onClick={create}>
            Add customer
          </button>
        </div>
      </div>
    );
  }

  const listId = `${id}-list`;
  return (
    <div className="relative">
      <label className="label" htmlFor={id}>
        {label}
      </label>
      <div className="relative">
        <FiSearch className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-3" aria-hidden="true" />
        <input
          id={id}
          className="input pl-9"
          placeholder="Search by name or phone…"
          role="combobox"
          aria-expanded={open}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={open && rows[active] ? `${listId}-${active}` : undefined}
          value={q}
          onFocus={() => setOpen(true)}
          onBlur={() => setTimeout(() => setOpen(false), 150)}
          onChange={(e) => {
            setQ(e.target.value);
            setOpen(true);
          }}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") {
              e.preventDefault();
              setActive((a) => Math.min(rows.length - 1, a + 1));
            } else if (e.key === "ArrowUp") {
              e.preventDefault();
              setActive((a) => Math.max(0, a - 1));
            } else if (e.key === "Enter" && open && rows[active]) {
              e.preventDefault();
              pick(rows[active]);
            } else if (e.key === "Escape" && open) {
              e.stopPropagation();
              setOpen(false);
            }
          }}
        />
        {loading && open && <Spinner className="absolute right-3 top-3 h-4 w-4 text-ink-3" />}
      </div>
      {open && (
        <ul id={listId} role="listbox" className="absolute z-10 mt-1 w-full max-h-64 overflow-auto rounded-xl border border-line bg-surface shadow-pop py-1">
          {rows.length === 0 && !loading && <li className="px-3 py-2 text-sm subtle">No customers match “{q}”.</li>}
          {rows.map((c, i) => (
            <li
              key={c.id}
              id={`${listId}-${i}`}
              role="option"
              aria-selected={i === active}
              className={`px-3 py-2 cursor-pointer flex items-center justify-between gap-3 ${i === active ? "bg-surface-2" : ""}`}
              onMouseDown={(e) => {
                e.preventDefault();
                pick(c);
              }}
              onMouseEnter={() => setActive(i)}
            >
              <span className="min-w-0">
                <span className="block text-sm font-medium truncate">{c.name}</span>
                <span className="block text-xs subtle">
                  {c.phone || "No phone"} · {c.visits} visit{c.visits === 1 ? "" : "s"}
                </span>
              </span>
              {c.membership !== "none" && <Badge tone={c.membership === "gold" ? "gold" : "gray"}>{MEMBERSHIP_LABELS[c.membership]}</Badge>}
            </li>
          ))}
        </ul>
      )}
      <button type="button" className="mt-2 inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--brand)] hover:underline" onClick={() => setAdding(true)}>
        <FiPlus aria-hidden="true" /> New customer
      </button>
      {error && <p className="field-error">{error}</p>}
    </div>
  );
}
