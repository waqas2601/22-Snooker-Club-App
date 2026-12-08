import { z } from "zod";
import { Types } from "mongoose";
import { route, parseBody, ok, objectId, zName, zPhone } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { ApiError } from "@/lib/errors";
import { BalanceTxn, CreditTxn, Customer, Session } from "@/models";
import { getSettings } from "@/lib/settings";
import { outstandingCredit } from "@/lib/credit";
import { MEMBERSHIPS } from "@/lib/constants";
import { sessionDTO, SESSION_POPULATE } from "@/lib/serialize";

export const dynamic = "force-dynamic";

const patchSchema = z.object({
  name: zName.optional(),
  phone: zPhone.min(7, "looks too short").optional().or(z.literal("")),
  email: z.string().trim().toLowerCase().email("is not a valid email").optional().or(z.literal("")),
  membership: z.enum(MEMBERSHIPS).optional(),
  notes: z.string().trim().max(500).optional(),
  creditLimit: z.coerce.number().int("must be whole rupees").min(0, "cannot be negative").max(10_000_000).nullable().optional(),
});

export const GET = route(async (_req, { params }) => {
  await requireUser();
  const id = objectId(params.id, "Customer");
  const c = await Customer.findById(id).lean();
  if (!c) throw new ApiError(404, "Customer not found.");
  const oid = new Types.ObjectId(id);

  const [stats, sessions, txns, favTable, creditTxns, aging] = await Promise.all([
    Session.aggregate([
      { $match: { customer: oid, status: "completed" } },
      {
        $group: {
          _id: null,
          visits: { $sum: 1 },
          spent: { $sum: "$total" },
          minutes: { $sum: "$playedMinutes" },
          first: { $min: "$endedAt" },
          last: { $max: "$endedAt" },
        },
      },
    ]),
    Session.find({ $or: [{ customer: oid }, { "payments.customer": oid }], status: { $in: ["completed", "void", "active", "paused"] } })
      .sort({ startedAt: -1 })
      .limit(100)
      .populate(SESSION_POPULATE)
      .lean(),
    BalanceTxn.find({ customer: oid }).sort({ createdAt: -1, _id: -1 }).limit(100).populate("by", "name").lean(),
    Session.aggregate([
      { $match: { customer: oid, status: "completed" } },
      { $group: { _id: "$tableName", n: { $sum: 1 } } },
      { $sort: { n: -1 } },
      { $limit: 1 },
    ]),
    CreditTxn.find({ customer: oid }).sort({ createdAt: -1, _id: -1 }).limit(200).populate("by", "name").lean(),
    getSettings().then((st) => outstandingCredit(st, id)),
  ]);
  const st = stats[0] ?? { visits: 0, spent: 0, minutes: 0, first: null, last: null };

  return ok({
    customer: {
      id,
      name: c.name,
      phone: c.phone ?? "",
      email: c.email ?? "",
      membership: c.membership ?? "none",
      balance: c.balance ?? 0,
      debt: c.debt ?? 0,
      creditLimit: c.creditLimit ?? null,
      notes: c.notes ?? "",
      archived: !!c.archived,
      createdAt: c.createdAt,
    },
    stats: {
      visits: st.visits,
      totalSpent: Math.round(st.spent),
      hoursPlayed: Math.round((st.minutes / 60) * 10) / 10,
      averageBill: st.visits ? Math.round(st.spent / st.visits) : 0,
      firstVisit: st.first,
      lastVisit: st.last,
      favouriteTable: favTable[0]?._id ?? null,
    },
    sessions: sessions.map(sessionDTO),
    transactions: txns.map((t) => ({
      id: String(t._id),
      type: t.type,
      amount: t.amount,
      balanceAfter: t.balanceAfter,
      method: t.method ?? null,
      note: t.note ?? "",
      by: (t.by as unknown as { name?: string } | null)?.name ?? null,
      sessionId: t.session ? String(t.session) : null,
      createdAt: t.createdAt,
    })),
    credit: {
      oldestUnpaidAt: aging[0]?.oldestUnpaidAt ?? null,
      ageDays: aging[0]?.ageDays ?? 0,
      overdue: aging[0]?.overdue ?? false,
    },
    creditTxns: creditTxns.map((t) => ({
      id: String(t._id),
      type: t.type,
      amount: t.amount,
      debtAfter: t.debtAfter,
      method: t.method ?? null,
      receiptNo: t.receiptNo ?? null,
      paymentNo: t.paymentNo ?? null,
      sessionId: t.session ? String(t.session) : null,
      note: t.note ?? "",
      by: (t.by as unknown as { name?: string } | null)?.name ?? null,
      createdAt: t.createdAt,
    })),
  });
});

export const PATCH = route(async (req, { params }) => {
  const me = await requireUser();
  const id = objectId(params.id, "Customer");
  const data = await parseBody(req, patchSchema);
  const c = await Customer.findOne({ _id: id, archived: false });
  if (!c) throw new ApiError(404, "Customer not found.");
  if (data.membership && data.membership !== c.membership && me.role === "staff") {
    throw new ApiError(403, "Only a manager or the owner can change a membership.");
  }
  if (data.creditLimit !== undefined && data.creditLimit !== (c.creditLimit ?? null) && me.role === "staff") {
    throw new ApiError(403, "Only a manager or the owner can set or change a credit limit.");
  }
  const $set: Record<string, unknown> = {};
  const $unset: Record<string, 1> = {};
  for (const [k, v] of Object.entries(data)) {
    if (v === undefined) continue;
    if (v === "" && (k === "phone" || k === "email")) $unset[k] = 1;
    else if (k === "creditLimit") $set.creditLimit = v;
    else $set[k] = v;
  }
  await Customer.updateOne({ _id: id }, { $set, ...(Object.keys($unset).length ? { $unset } : {}) }, { runValidators: true });
  if ($set.name) {
    // Keep the name on open games in step; finished receipts keep the old name.
    await Session.updateMany({ customer: c._id, open: true }, { $set: { customerName: $set.name } });
  }
  return ok({ ok: true });
});

export const DELETE = route(async (_req, { params }) => {
  await requireUser("manager");
  const id = objectId(params.id, "Customer");
  const c = await Customer.findOne({ _id: id, archived: false });
  if (!c) throw new ApiError(404, "Customer not found.");
  if ((c.debt ?? 0) > 0) {
    throw new ApiError(409, "This customer still owes money on credit. Record the repayment or write it off first.");
  }
  if (c.balance !== 0) {
    throw new ApiError(409, "This customer still has a prepaid balance. Refund or adjust it to zero first.");
  }
  if (await Session.exists({ customer: c._id, open: true })) {
    throw new ApiError(409, "This customer has a game in progress.");
  }
  // Archive rather than delete so past receipts and reports stay correct.
  c.archived = true;
  await c.save();
  return ok({ ok: true });
});
