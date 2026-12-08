import "server-only";
import { Types } from "mongoose";
import { CreditTxn, Customer } from "../models";
import type { ClubSettings } from "./settings";

const DAY = 86_400_000;

export interface CreditRow {
  id: string;
  name: string;
  phone: string;
  membership: string;
  debt: number;
  creditLimit: number | null;
  /** When the oldest still-unpaid credit was given (payments settle the oldest first). */
  oldestUnpaidAt: string | null;
  ageDays: number;
  overdue: boolean;
  lastPaymentAt: string | null;
}

/**
 * Everyone who owes the club, with how old their unpaid credit is.
 * Repayments and reversals are applied to the oldest credit first.
 */
export async function outstandingCredit(settings: ClubSettings, onlyCustomer?: string): Promise<CreditRow[]> {
  const match: Record<string, unknown> = { debt: { $gt: 0 } };
  if (onlyCustomer) match._id = new Types.ObjectId(onlyCustomer);
  const customers = await Customer.find(match).select("name phone membership debt creditLimit").lean();
  if (!customers.length) return [];
  const txns = await CreditTxn.find({ customer: { $in: customers.map((c) => c._id) } })
    .sort({ createdAt: 1, _id: 1 })
    .select("customer type amount createdAt")
    .lean();
  const byCustomer = new Map<string, typeof txns>();
  for (const t of txns) {
    const k = String(t.customer);
    if (!byCustomer.has(k)) byCustomer.set(k, []);
    byCustomer.get(k)!.push(t);
  }
  const now = Date.now();
  return customers.map((c) => {
    const queue: { at: number; left: number }[] = [];
    let lastPayment: number | null = null;
    for (const t of byCustomer.get(String(c._id)) ?? []) {
      const at = new Date(t.createdAt).getTime();
      if (t.amount > 0) queue.push({ at, left: t.amount });
      else {
        let pay = -t.amount;
        while (pay > 0 && queue.length) {
          const take = Math.min(pay, queue[0].left);
          queue[0].left -= take;
          pay -= take;
          if (queue[0].left === 0) queue.shift();
        }
        if (t.type === "payment") lastPayment = at;
      }
    }
    const oldest = queue[0]?.at ?? null;
    const ageDays = oldest ? Math.floor((now - oldest) / DAY) : 0;
    return {
      id: String(c._id),
      name: c.name,
      phone: c.phone ?? "",
      membership: c.membership ?? "none",
      debt: c.debt,
      creditLimit: c.creditLimit ?? null,
      oldestUnpaidAt: oldest ? new Date(oldest).toISOString() : null,
      ageDays,
      overdue: oldest != null && ageDays >= settings.creditOverdueDays,
      lastPaymentAt: lastPayment ? new Date(lastPayment).toISOString() : null,
    };
  });
}

export async function creditSummary(settings: ClubSettings) {
  const rows = await outstandingCredit(settings);
  return {
    total: rows.reduce((a, r) => a + r.debt, 0),
    customers: rows.length,
    overdue: rows.filter((r) => r.overdue).length,
    overdueAmount: rows.filter((r) => r.overdue).reduce((a, r) => a + r.debt, 0),
  };
}
