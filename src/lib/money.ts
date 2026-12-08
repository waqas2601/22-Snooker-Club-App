import "server-only";
// Moving money between a bill and customers' accounts: prepaid balances and
// credit (udhaar). Every change is a single atomic update on the customer
// document with its condition built in (enough balance / within the credit
// limit), followed by a ledger entry, so concurrent bills can't overdraw or
// overshoot a limit.
import { Types } from "mongoose";
import { BalanceTxn, CreditTxn, Customer, nextSequence } from "../models";
import { ApiError } from "./errors";
import { formatMoney } from "./format";
import { hasRole, type Role } from "./constants";

export interface Share {
  label?: string;
  amount: number;
  method: string;
  customerId?: string | null;
}

interface Applied {
  kind: "prepaid" | "credit";
  customer: Types.ObjectId;
  name: string;
  amount: number;
  after: number;
}

/** Totals per customer for one kind of payment. */
function group(shares: Share[], method: string) {
  const m = new Map<string, number>();
  for (const s of shares) if (s.method === method && s.amount > 0) m.set(s.customerId!, (m.get(s.customerId!) ?? 0) + s.amount);
  return m;
}

/**
 * Takes prepaid balance and records credit for a bill's shares. Throws a
 * clear error (and undoes anything already applied) if a customer doesn't
 * have enough balance or would go over their credit limit.
 */
export async function applyCustomerPayments(shares: Share[], role: Role): Promise<{ applied: Applied[]; undo: () => Promise<void> }> {
  const applied: Applied[] = [];
  const undo = async () => {
    for (const a of applied.reverse()) {
      await Customer.updateOne({ _id: a.customer }, { $inc: a.kind === "prepaid" ? { balance: a.amount } : { debt: -a.amount } });
    }
  };
  try {
    for (const [id, amount] of group(shares, "account")) {
      const c = await Customer.findOne({ _id: id, archived: false }).select("name balance");
      if (!c) throw new ApiError(404, "A customer on this bill no longer exists.");
      const updated = await Customer.findOneAndUpdate(
        { _id: id, balance: { $gte: amount } },
        { $inc: { balance: -amount } },
        { returnDocument: "after" },
      );
      if (!updated) {
        throw new ApiError(
          400,
          `${c.name} has ${formatMoney(c.balance)} prepaid, which isn't enough for ${formatMoney(amount)}. Top up first or use another payment method.`,
        );
      }
      applied.push({ kind: "prepaid", customer: updated._id, name: c.name, amount, after: updated.balance });
    }
    for (const [id, amount] of group(shares, "credit")) {
      const c = await Customer.findOne({ _id: id, archived: false }).select("name debt creditLimit");
      if (!c) throw new ApiError(404, "A customer on this bill no longer exists.");
      const noLimitAllowed = hasRole(role, "manager");
      if (c.creditLimit == null && !noLimitAllowed) {
        throw new ApiError(403, `${c.name} has no credit limit set, so staff can't give them credit. Ask a manager to set a limit.`);
      }
      // The limit is checked inside the update itself, so two bills at once can't both squeeze in.
      const updated = await Customer.findOneAndUpdate(
        {
          _id: id,
          archived: false,
          $or: [
            ...(noLimitAllowed ? [{ creditLimit: null }] : []),
            { creditLimit: { $ne: null }, $expr: { $lte: [{ $add: ["$debt", amount] }, "$creditLimit"] } },
          ],
        },
        { $inc: { debt: amount } },
        { returnDocument: "after" },
      );
      if (!updated) {
        const fresh = await Customer.findById(id).select("name debt creditLimit").lean();
        const limit = fresh?.creditLimit ?? 0;
        const owes = fresh?.debt ?? 0;
        throw new ApiError(
          400,
          `Credit limit reached: ${c.name} already owes ${formatMoney(owes)} and their limit is ${formatMoney(limit)}, so ${formatMoney(amount)} more on credit isn't allowed${
            limit - owes > 0 ? ` (at most ${formatMoney(limit - owes)})` : ""
          }. Take another payment method${noLimitAllowed ? " or raise the limit on their profile" : ", or ask a manager to raise the limit"}.`,
        );
      }
      applied.push({ kind: "credit", customer: updated._id, name: c.name, amount, after: updated.debt });
    }
  } catch (err) {
    await undo();
    throw err;
  }
  return { applied, undo };
}

/** Writes ledger entries for payments applied to a finished bill. */
export async function recordCustomerPayments(applied: Applied[], sessionId: Types.ObjectId, receiptNo: number, by: string) {
  const note = `Receipt R-${String(receiptNo).padStart(6, "0")}`;
  for (const a of applied) {
    if (a.kind === "prepaid") {
      await BalanceTxn.create({ customer: a.customer, type: "charge", amount: -a.amount, balanceAfter: a.after, session: sessionId, by, note });
    } else {
      await CreditTxn.create({ customer: a.customer, type: "charge", amount: a.amount, debtAfter: a.after, session: sessionId, receiptNo, by, note });
    }
  }
}

/**
 * Undoes a voided bill's customer payments: prepaid is refunded; credit is
 * taken off what they owe. If they had already repaid that credit, the
 * repaid part goes to their prepaid balance so nothing is lost.
 */
export async function reverseCustomerPayments(
  shares: { amount: number; method: string; customer: Types.ObjectId | null }[],
  sessionId: Types.ObjectId,
  receiptNo: number | null | undefined,
  reason: string,
  by: string,
) {
  const label = receiptNo ? `R-${String(receiptNo).padStart(6, "0")}` : "bill";
  const refund = async (customer: Types.ObjectId, amount: number, note: string) => {
    const u = await Customer.findByIdAndUpdate(customer, { $inc: { balance: amount } }, { returnDocument: "after" });
    if (u) await BalanceTxn.create({ customer, type: "refund", amount, balanceAfter: u.balance, session: sessionId, by, note });
  };
  for (const s of shares) {
    if (!s.customer || !(s.amount > 0)) continue;
    if (s.method === "account") {
      await refund(s.customer, s.amount, `Voided ${label}: ${reason}`);
    } else if (s.method === "credit") {
      const c = await Customer.findById(s.customer).select("debt");
      if (!c) continue;
      const off = Math.min(c.debt, s.amount);
      if (off > 0) {
        const u = await Customer.findOneAndUpdate({ _id: s.customer, debt: { $gte: off } }, { $inc: { debt: -off } }, { returnDocument: "after" });
        if (u) {
          await CreditTxn.create({
            customer: s.customer,
            type: "reversal",
            amount: -off,
            debtAfter: u.debt,
            session: sessionId,
            receiptNo: receiptNo ?? undefined,
            by,
            note: `Voided ${label}: ${reason}`,
          });
        }
      }
      if (s.amount - off > 0) await refund(s.customer, s.amount - off, `Voided ${label} had already been repaid`);
    }
  }
}

/** Records a credit repayment (any staff) and returns its payment receipt number. */
export async function recordRepayment(customerId: string, amount: number, method: string, note: string, by: string) {
  const c = await Customer.findOne({ _id: customerId, archived: false }).select("name debt");
  if (!c) throw new ApiError(404, "Customer not found.");
  if (c.debt <= 0) throw new ApiError(400, `${c.name} doesn't owe anything.`);
  if (amount > c.debt) throw new ApiError(400, `${c.name} only owes ${formatMoney(c.debt)}. Enter that amount or less.`);
  const u = await Customer.findOneAndUpdate({ _id: customerId, debt: { $gte: amount } }, { $inc: { debt: -amount } }, { returnDocument: "after" });
  if (!u) throw new ApiError(409, "The amount owed just changed on another screen. Please check and try again.");
  const paymentNo = await nextSequence("payment");
  const txn = await CreditTxn.create({
    customer: u._id,
    type: "payment",
    amount: -amount,
    debtAfter: u.debt,
    method,
    paymentNo,
    note: note || undefined,
    by,
  });
  return { id: String(txn._id), paymentNo, debt: u.debt };
}
