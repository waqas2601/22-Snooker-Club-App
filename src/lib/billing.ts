// ================================================================
// BILLING — the single source of truth for every amount in the app.
// Used by the live table timers in the browser AND by the server when a
// session is checked out, so the figure on screen is the figure charged.
//
// Rules
//  • Time is charged per segment at that segment's table rate, to the second.
//    A segment is one stretch of play on one table; pausing ends a segment
//    and resuming starts a new one, moving tables does the same.
//  • Each segment amount is rounded to whole rupees; the time charge is the
//    sum of those, so per-table revenue always adds up to the time charge.
//  • If total play is shorter than the club's minimum, the first segment is
//    topped up to the minimum at its own rate.
//  • Per-game sessions charge counted frames × price instead of time
//    (time is still recorded, but not charged and no minimum applies).
//  • Discounts apply to time/games + extras and can never exceed the subtotal.
//  • A split bill's shares must add up to the total exactly, to the rupee.
// ================================================================

export interface BillSegmentInput {
  rate: number; // PKR per hour
  start: Date | string | number;
  end?: Date | string | number | null;
}

export interface BillItemInput {
  unitPrice: number;
  qty: number;
}

export interface BillGameInput {
  price: number;
  count: number;
}

export interface DiscountInput {
  kind: "percent" | "amount";
  value: number;
}

export interface BillSegmentResult {
  minutes: number; // exact, fractional
  amount: number; // whole rupees
}

export interface Bill {
  segments: BillSegmentResult[];
  playedMinutes: number; // exact minutes of play (excludes pauses)
  billedMinutes: number; // after the minimum, rounded to a whole minute
  timeCharge: number;
  gamesTotal: number;
  extrasTotal: number;
  subtotal: number;
  discountAmount: number;
  total: number;
}

const toMs = (v: Date | string | number) => (v instanceof Date ? v.getTime() : new Date(v).getTime());

export function discountAmountFor(subtotal: number, discount?: DiscountInput | null): number {
  if (!discount || !(discount.value > 0) || subtotal <= 0) return 0;
  const raw = discount.kind === "percent" ? (subtotal * Math.min(discount.value, 100)) / 100 : discount.value;
  return Math.min(subtotal, Math.max(0, Math.round(raw)));
}

export function computeBill(opts: {
  segments: BillSegmentInput[];
  /** Used as the end of the still-open segment, if any. */
  at: Date | number;
  minimumMinutes?: number;
  /** "per_game" charges frames instead of time. Default "hourly". */
  pricing?: "hourly" | "per_game";
  games?: BillGameInput[];
  items?: BillItemInput[];
  discount?: DiscountInput | null;
}): Bill {
  const at = typeof opts.at === "number" ? opts.at : opts.at.getTime();
  const perGame = opts.pricing === "per_game";
  const segs = opts.segments.map((s) => {
    const start = toMs(s.start);
    const end = s.end != null ? toMs(s.end) : at;
    const minutes = Math.max(0, end - start) / 60_000;
    return { rate: s.rate, minutes, exact: perGame ? 0 : (minutes * s.rate) / 60 };
  });

  const playedMinutes = segs.reduce((a, s) => a + s.minutes, 0);
  const minimum = perGame ? 0 : Math.max(0, opts.minimumMinutes ?? 0);
  if (segs.length > 0 && playedMinutes < minimum) {
    segs[0].exact += ((minimum - playedMinutes) * segs[0].rate) / 60;
  }

  const segments = segs.map((s) => ({ minutes: s.minutes, amount: Math.round(s.exact) }));
  const timeCharge = segments.reduce((a, s) => a + s.amount, 0);
  const gamesTotal = perGame ? (opts.games ?? []).reduce((a, g) => a + Math.round(g.price) * g.count, 0) : 0;
  const extrasTotal = (opts.items ?? []).reduce((a, i) => a + Math.round(i.unitPrice) * i.qty, 0);
  const subtotal = timeCharge + gamesTotal + extrasTotal;
  const discountAmount = discountAmountFor(subtotal, opts.discount);

  return {
    segments,
    playedMinutes,
    billedMinutes: Math.round(Math.max(playedMinutes, segs.length ? minimum : 0)),
    timeCharge,
    gamesTotal,
    extrasTotal,
    subtotal,
    discountAmount,
    total: subtotal - discountAmount,
  };
}

/**
 * Whether a discount stays within a % limit. Percentages are compared as
 * entered (so "10%" is always within a 10% limit despite rupee rounding);
 * fixed amounts may be at most the limit's value, rounded to whole rupees.
 */
export function discountWithinLimit(subtotal: number, discount: DiscountInput | null | undefined, limitPercent: number): boolean {
  if (!discount || !(discount.value > 0)) return true;
  if (discount.kind === "percent") return discount.value <= limitPercent;
  return discount.value <= Math.round((subtotal * limitPercent) / 100);
}

/** Discount as a % of subtotal, for display. */
export function discountPercentOf(subtotal: number, discountAmount: number): number {
  return subtotal > 0 ? (discountAmount / subtotal) * 100 : 0;
}

// ── Splitting a bill ─────────────────────────────────────────────

/**
 * Splits `total` into `n` whole-rupee shares that add up exactly.
 * Leftover rupees go to the first shares: 1001 / 3 → 334, 334, 333.
 */
export function splitEqual(total: number, n: number): number[] {
  if (n <= 0) return [];
  const base = Math.floor(total / n);
  const extra = total - base * n;
  return Array.from({ length: n }, (_, i) => base + (i < extra ? 1 : 0));
}

/** Shares for "the losers pay": the losing players split equally, winners pay 0. */
export function splitAmong(total: number, n: number, payers: number[]): number[] {
  const valid = payers.filter((i) => i >= 0 && i < n);
  const parts = splitEqual(total, valid.length);
  const out = new Array<number>(n).fill(0);
  valid.forEach((p, k) => (out[p] = parts[k]));
  return out;
}

export interface ShareInput {
  amount: number;
  method: string;
  customerId?: string | null;
}

/** Problems with a set of shares, or null if they can be saved. */
export function sharesProblem(total: number, shares: ShareInput[]): string | null {
  if (shares.length === 0) return "Add at least one payment.";
  for (const s of shares) {
    if (!Number.isInteger(s.amount) || s.amount < 0) return "Each share must be a whole number of rupees, zero or more.";
    if ((s.method === "credit" || s.method === "account") && !s.customerId) {
      return s.method === "credit" ? "Choose which customer is taking the credit." : "Choose whose prepaid balance pays.";
    }
  }
  const sum = shares.reduce((a, s) => a + s.amount, 0);
  if (sum !== total) {
    const diff = total - sum;
    return diff > 0
      ? `The shares add up to Rs ${sum}, which is Rs ${diff} short of the bill (Rs ${total}).`
      : `The shares add up to Rs ${sum}, which is Rs ${-diff} more than the bill (Rs ${total}).`;
  }
  return null;
}

/** Why a customer can't take `amount` more on credit, or null if they can. Mirrors the server rule. */
export function creditProblem(
  c: { name: string; debt?: number; creditLimit?: number | null } | null | undefined,
  amount: number,
  isManager: boolean,
): string | null {
  if (!c) return "Choose which registered customer is taking the credit.";
  const debt = c.debt ?? 0;
  if (c.creditLimit == null) {
    return isManager ? null : `${c.name} has no credit limit set, so staff can't give them credit. Ask a manager to set one.`;
  }
  if (debt + amount > c.creditLimit) {
    const room = Math.max(0, c.creditLimit - debt);
    return `Credit limit reached: ${c.name} owes Rs ${debt.toLocaleString("en-PK")} of a Rs ${c.creditLimit.toLocaleString("en-PK")} limit${room > 0 ? ` (Rs ${room.toLocaleString("en-PK")} left)` : ""}.`;
  }
  return null;
}
