// Converts database documents into the plain JSON shapes the browser uses.
import type { PaymentMethod, SessionPricing, SessionStatus, SplitMode } from "./constants";

export interface SegmentDTO {
  tableId: string;
  tableName: string;
  rate: number;
  start: string;
  end: string | null;
  amount?: number;
}

export interface ItemDTO {
  productId: string | null;
  name: string;
  unitPrice: number;
  qty: number;
}

export interface GameLineDTO {
  gameTypeId: string;
  name: string;
  unit: string;
  price: number;
  count: number;
}

export interface PaymentDTO {
  label: string | null;
  amount: number;
  method: PaymentMethod;
  customerId: string | null;
  customerName: string | null;
}

export interface SessionDTO {
  id: string;
  status: SessionStatus;
  tableId: string;
  tableName: string;
  customer: { id: string; name: string; phone?: string; membership: string; balance: number; debt: number; creditLimit: number | null } | null;
  customerName: string | null;
  players: string[];
  pricing: SessionPricing;
  games: GameLineDTO[];
  segments: SegmentDTO[];
  items: ItemDTO[];
  startedAt: string;
  endedAt: string | null;
  playedMinutes: number | null;
  timeCharge: number | null;
  gamesTotal: number | null;
  extrasTotal: number | null;
  discount: { kind: "percent" | "amount"; value: number; reason?: string } | null;
  discountAmount: number | null;
  total: number | null;
  /** Single method, or "split". */
  paymentMethod: PaymentMethod | "split" | null;
  payments: PaymentDTO[];
  splitMode: SplitMode | null;
  receiptNo: number | null;
  notes: string | null;
  startedBy: string | null;
  endedBy: string | null;
  voidReason: string | null;
  voidedBy: string | null;
  voidedAt: string | null;
}

type AnyDoc = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

const iso = (d: unknown) => (d ? new Date(d as string).toISOString() : null);
const idOf = (v: unknown) => (v && typeof v === "object" && "_id" in v ? String((v as AnyDoc)._id) : v ? String(v) : null);
const nameOf = (v: unknown) => (v && typeof v === "object" && "name" in v ? String((v as AnyDoc).name) : null);

export function sessionDTO(s: AnyDoc): SessionDTO {
  const c = s.customer && typeof s.customer === "object" && "name" in s.customer ? s.customer : null;
  return {
    id: String(s._id),
    status: s.status,
    tableId: idOf(s.table)!,
    tableName: s.tableName,
    customer: c
      ? {
          id: String(c._id),
          name: c.name,
          phone: c.phone ?? undefined,
          membership: c.membership ?? "none",
          balance: c.balance ?? 0,
          debt: c.debt ?? 0,
          creditLimit: c.creditLimit ?? null,
        }
      : null,
    customerName: s.customerName ?? c?.name ?? null,
    players: s.players ?? [],
    pricing: s.pricing ?? "hourly",
    games: (s.games ?? []).map((g: AnyDoc) => ({
      gameTypeId: String(g.gameType),
      name: g.name,
      unit: g.unit ?? "frame",
      price: g.price,
      count: g.count,
    })),
    segments: (s.segments ?? []).map((g: AnyDoc) => ({
      tableId: String(g.table),
      tableName: g.tableName,
      rate: g.rate,
      start: iso(g.start)!,
      end: iso(g.end),
      amount: g.amount ?? undefined,
    })),
    items: (s.items ?? []).map((i: AnyDoc) => ({
      productId: i.product ? String(i.product) : null,
      name: i.name,
      unitPrice: i.unitPrice,
      qty: i.qty,
    })),
    startedAt: iso(s.startedAt)!,
    endedAt: iso(s.endedAt),
    playedMinutes: s.playedMinutes ?? null,
    timeCharge: s.timeCharge ?? null,
    gamesTotal: s.gamesTotal ?? (s.status === "completed" || s.status === "void" ? 0 : null),
    extrasTotal: s.extrasTotal ?? null,
    discount: s.discount ? { kind: s.discount.kind, value: s.discount.value, reason: s.discount.reason ?? undefined } : null,
    discountAmount: s.discountAmount ?? null,
    total: s.total ?? null,
    paymentMethod: s.paymentMethod ?? null,
    payments: paymentsOf(s),
    splitMode: s.splitMode ?? null,
    receiptNo: s.receiptNo ?? null,
    notes: s.notes ?? null,
    startedBy: nameOf(s.startedBy),
    endedBy: nameOf(s.endedBy),
    voidReason: s.voidReason ?? null,
    voidedBy: nameOf(s.voidedBy),
    voidedAt: iso(s.voidedAt),
  };
}

/** Payment shares, falling back to the single method for older records. */
function paymentsOf(s: AnyDoc): PaymentDTO[] {
  if (Array.isArray(s.payments) && s.payments.length) {
    return s.payments.map((p: AnyDoc) => ({
      label: p.label ?? null,
      amount: p.amount,
      method: p.method,
      customerId: p.customer ? String(p.customer) : null,
      customerName: p.customerName ?? null,
    }));
  }
  if (s.paymentMethod && s.paymentMethod !== "split" && s.total != null) {
    return [{ label: null, amount: s.total, method: s.paymentMethod, customerId: null, customerName: null }];
  }
  return [];
}

export const SESSION_POPULATE = [
  { path: "customer", select: "name phone membership balance debt creditLimit" },
  { path: "startedBy", select: "name" },
  { path: "endedBy", select: "name" },
  { path: "voidedBy", select: "name" },
];

export function receiptLabel(n: number | null | undefined): string {
  return n ? `R-${String(n).padStart(6, "0")}` : "—";
}

export function paymentReceiptLabel(n: number | null | undefined): string {
  return n ? `P-${String(n).padStart(6, "0")}` : "—";
}

/** "Rs 150/frame" style label for a game type. */
export function perGameLabel(price: number, unit: string): string {
  return `Rs ${price.toLocaleString("en-PK")}/${unit}`;
}
