// Live actions on one session: pause, resume, move, items, games, checkout, void.
// Every action loads the session, checks its state and saves with an
// optimistic version check, so two staff tapping at the same moment can
// never both succeed (the second gets a clear "changed on another screen").
import { z } from "zod";
import mongoose from "mongoose";
import type { NextRequest } from "next/server";
import { route, ok, objectId, parseBody, zObjectId } from "@/lib/api";
import { requireUser, type CurrentUser } from "@/lib/auth";
import { ApiError } from "@/lib/errors";
import { Customer, GameType, nextSequence, Product, Session, Table } from "@/models";
import { getSettings } from "@/lib/settings";
import { computeBill, discountWithinLimit, sharesProblem } from "@/lib/billing";
import { hasRole, MEMBERSHIP_LABELS, PAYMENT_METHODS, SPLIT_MODES, type Membership } from "@/lib/constants";
import { sessionDTO, SESSION_POPULATE } from "@/lib/serialize";
import { applyCustomerPayments, recordCustomerPayments, reverseCustomerPayments } from "@/lib/money";

export const dynamic = "force-dynamic";

type SessionDocument = InstanceType<typeof Session>;

const moveSchema = z.object({ tableId: zObjectId });
const itemsSchema = z.object({
  items: z
    .array(z.object({ productId: zObjectId, qty: z.number().int().min(1, "must be at least 1").max(99, "is too many") }))
    .max(30, "Too many different items"),
});
const gamesSchema = z.object({
  gameTypeId: zObjectId,
  delta: z.number().int().refine((d) => d !== 0 && Math.abs(d) <= 10, "must be between -10 and 10, not zero"),
});
const discountSchema = z
  .object({
    kind: z.enum(["percent", "amount"]),
    value: z.coerce.number().min(0, "cannot be negative").max(10_000_000),
    reason: z.string().trim().max(120).optional().default(""),
  })
  .refine((d) => d.kind !== "percent" || d.value <= 100, { message: "A percentage can't be over 100", path: ["value"] })
  .nullable()
  .optional();
const shareSchema = z.object({
  label: z.string().trim().max(80, "is too long").optional().default(""),
  amount: z.number().int("must be whole rupees").min(0, "cannot be negative").max(10_000_000),
  method: z.enum(PAYMENT_METHODS, { message: "Choose how this share was paid" }),
  customerId: zObjectId.nullable().optional(),
});
const checkoutSchema = z
  .object({
    endAt: z.coerce.date().optional(),
    /** One method for the whole bill… */
    paymentMethod: z.enum(PAYMENT_METHODS, { message: "Choose how the customer paid" }).optional(),
    /** …or the shares of a split bill. */
    payments: z.array(shareSchema).min(1).max(8, "A bill can be split at most 8 ways").optional(),
    splitMode: z.enum(SPLIT_MODES).optional(),
    discount: discountSchema,
    notes: z.string().trim().max(300, "is too long").optional().default(""),
  })
  .refine((b) => !!b.paymentMethod !== !!b.payments, { message: "Choose how the customer paid" });
const voidSchema = z.object({ reason: z.string().trim().min(3, "Give a short reason").max(200) });

function openSegment(s: SessionDocument) {
  return s.segments.find((g) => g.end == null);
}

async function save(s: SessionDocument) {
  try {
    await s.save();
  } catch (err) {
    if (err instanceof mongoose.Error.VersionError) {
      throw new ApiError(409, "This game was just changed on another screen. The screen has been refreshed — please check and try again.");
    }
    if ((err as { code?: number }).code === 11000) {
      throw new ApiError(409, "That table already has a game running.");
    }
    throw err;
  }
}

function offers(tablePricing: string | null | undefined, sessionPricing: string) {
  const p = tablePricing ?? "hourly";
  return p === "both" || p === sessionPricing;
}

const actions: Record<string, (s: SessionDocument, req: NextRequest, me: CurrentUser) => Promise<void>> = {
  async pause(s) {
    if (s.status !== "active") throw new ApiError(409, "This game isn't running, so it can't be paused.");
    const seg = openSegment(s);
    if (seg) seg.end = new Date();
    s.status = "paused";
    await save(s);
  },

  async resume(s) {
    if (s.status !== "paused") throw new ApiError(409, "This game isn't paused.");
    const table = await Table.findOne({ _id: s.table, archived: false });
    if (!table) throw new ApiError(409, "This game's table was removed. Move it to another table first.");
    s.segments.push({ table: table._id, tableName: table.name, rate: table.hourlyRate, start: new Date(), end: null });
    s.status = "active";
    await save(s);
  },

  async move(s, req) {
    if (s.status !== "active" && s.status !== "paused") throw new ApiError(409, "Only a running or paused game can be moved.");
    const { tableId } = await parseBody(req, moveSchema);
    if (String(s.table) === tableId) throw new ApiError(400, "The game is already on that table.");
    const target = await Table.findOne({ _id: tableId, archived: false });
    if (!target) throw new ApiError(404, "That table no longer exists.");
    const pricing = s.pricing ?? "hourly";
    if (!offers(target.pricing, pricing)) {
      throw new ApiError(400, `${target.name} doesn't offer ${pricing === "hourly" ? "hourly" : "per-game"} pricing. Pick a table that does.`);
    }
    if (await Session.exists({ table: target._id, open: true })) {
      throw new ApiError(409, `${target.name} is busy. Pick a free table.`);
    }
    const now = new Date();
    if (s.status === "active") {
      const seg = openSegment(s);
      if (seg) seg.end = now;
      s.segments.push({ table: target._id, tableName: target.name, rate: target.hourlyRate, start: now, end: null });
    }
    s.table = target._id;
    s.tableName = target.name;
    await save(s);
    if (target.reservation) await Table.updateOne({ _id: target._id }, { $set: { reservation: null } });
  },

  async items(s, req) {
    if (s.status !== "active" && s.status !== "paused") throw new ApiError(409, "This game is already closed.");
    const { items } = await parseBody(req, itemsSchema);
    const ids = Array.from(new Set(items.map((i) => i.productId)));
    if (ids.length !== items.length) throw new ApiError(400, "Each item should appear once.");
    const existing = new Map(s.items.map((i) => [String(i.product), i]));
    const products = await Product.find({ _id: { $in: ids } }).lean();
    const byId = new Map(products.map((p) => [String(p._id), p]));
    s.items = items.map((i) => {
      const p = byId.get(i.productId);
      const prev = existing.get(i.productId);
      if (!p && !prev) throw new ApiError(400, "One of the items is no longer on the menu.");
      if (p && !p.active && !prev) throw new ApiError(400, `${p.name} is not available any more.`);
      // Keep the price the item was first added at, even if the menu price changed since.
      return {
        product: p?._id ?? prev!.product,
        name: prev?.name ?? p!.name,
        unitPrice: prev?.unitPrice ?? p!.price,
        qty: i.qty,
      };
    }) as typeof s.items;
    await save(s);
  },

  /** +1 / −1 frame of a game type on a per-game session. Atomic, so fast taps never get lost. */
  async games(s, req) {
    if (s.status !== "active" && s.status !== "paused") throw new ApiError(409, "This game is already closed.");
    if ((s.pricing ?? "hourly") !== "per_game") throw new ApiError(400, "This game is charged by the hour, not per frame.");
    const { gameTypeId, delta } = await parseBody(req, gamesSchema);
    const open = { _id: s._id, status: { $in: ["active", "paused"] } };
    const gid = new mongoose.Types.ObjectId(gameTypeId);
    // Bumping __v makes a checkout that read the old count fail safely and retry.
    let res = await Session.updateOne(
      { ...open, games: { $elemMatch: { gameType: gid, count: { $gte: Math.max(0, -delta) } } } },
      { $inc: { "games.$.count": delta, __v: 1 } },
    );
    if (res.modifiedCount === 0) {
      if (delta < 0) throw new ApiError(400, "There are no frames of that game to take off.");
      const g = await GameType.findOne({ _id: gid, active: true }).lean();
      if (!g) throw new ApiError(400, "That game type isn't available any more.");
      res = await Session.updateOne(
        { ...open, "games.gameType": { $ne: gid } },
        { $push: { games: { gameType: gid, name: g.name, unit: g.unit ?? "frame", price: g.price, count: delta } }, $inc: { __v: 1 } },
      );
      if (res.modifiedCount === 0) {
        // Another tap added the line a moment ago: count on it instead.
        res = await Session.updateOne({ ...open, "games.gameType": gid }, { $inc: { "games.$.count": delta, __v: 1 } });
        if (res.modifiedCount === 0) throw new ApiError(409, "This game was just closed on another screen.");
      }
    }
  },

  async checkout(s, req, me) {
    if (s.status !== "active" && s.status !== "paused") throw new ApiError(409, "This game has already been checked out.");
    const body = await parseBody(req, checkoutSchema);
    const settings = await getSettings();
    const now = Date.now();

    // The bill the person saw was worked out at `endAt`; honour it if recent.
    let end: Date;
    const seg = openSegment(s);
    if (seg) {
      let at = body.endAt ? body.endAt.getTime() : now;
      if (at > now) at = now;
      if (now - at > 30 * 60_000) throw new ApiError(409, "This bill was opened over 30 minutes ago. Close it and check out again.");
      at = Math.max(at, new Date(seg.start).getTime());
      seg.end = new Date(at);
      end = seg.end;
    } else {
      end = new Date(Math.max(...s.segments.map((g) => new Date(g.end ?? g.start).getTime())));
    }

    const pricing = (s.pricing ?? "hourly") as "hourly" | "per_game";
    const games = (s.games ?? []).filter((g) => g.count > 0);
    if (pricing === "per_game" && games.length === 0 && s.items.length === 0) {
      throw new ApiError(400, "No frames have been counted on this game. Add the frames played (or void the game if nobody played).");
    }

    const customer = s.customer ? await Customer.findById(s.customer).select("membership name") : null;
    const discount = body.discount && body.discount.value > 0 ? body.discount : null;
    const bill = computeBill({
      segments: s.segments.map((g) => ({ rate: g.rate, start: g.start, end: g.end })),
      at: end,
      minimumMinutes: settings.minimumMinutes,
      pricing,
      games,
      items: s.items,
      discount,
    });

    if (discount && !hasRole(me.role, "manager")) {
      const member = (customer?.membership ?? "none") as Membership;
      const memberPct = member === "none" ? 0 : settings.memberDiscountPercent[member];
      const limit = Math.max(settings.staffMaxDiscountPercent, memberPct);
      if (!discountWithinLimit(bill.subtotal, discount, limit)) {
        throw new ApiError(403, `Staff can give at most ${limit}% off. Ask a manager for a bigger discount.`);
      }
    }

    // Who pays what. A single method covers the whole bill.
    const shares = (body.payments ?? [{ label: "", amount: bill.total, method: body.paymentMethod!, customerId: null }])
      .map((p) => ({
        ...p,
        customerId: p.customerId ?? (p.method === "account" || p.method === "credit" ? (s.customer ? String(s.customer) : null) : null),
      }))
      .filter((p, _i, all) => p.amount > 0 || all.length === 1);
    const problem = sharesProblem(bill.total, shares);
    if (problem) throw new ApiError(400, problem);
    const names = new Map<string, string>();
    for (const id of new Set(shares.map((p) => p.customerId).filter(Boolean) as string[])) {
      const c = await Customer.findOne({ _id: id, archived: false }).select("name").lean();
      if (!c) throw new ApiError(404, "A customer chosen for payment no longer exists.");
      names.set(id, c.name);
    }

    const { applied, undo } = await applyCustomerPayments(shares, me.role);

    s.segments.forEach((g, i) => {
      g.amount = bill.segments[i].amount;
    });
    s.games = games as typeof s.games;
    s.status = "completed";
    s.open = undefined;
    s.endedAt = end;
    s.playedMinutes = Math.round(bill.playedMinutes * 100) / 100;
    s.timeCharge = bill.timeCharge;
    s.gamesTotal = bill.gamesTotal;
    s.extrasTotal = bill.extrasTotal;
    s.discount = discount
      ? {
          kind: discount.kind,
          value: discount.value,
          reason:
            discount.reason ||
            (customer && customer.membership !== "none" ? `${MEMBERSHIP_LABELS[customer.membership as Membership]} member` : ""),
        }
      : null;
    s.discountAmount = bill.discountAmount;
    s.total = bill.total;
    s.payments = shares.map((p) => ({
      label: p.label || undefined,
      amount: p.amount,
      method: p.method,
      customer: p.customerId ? new mongoose.Types.ObjectId(p.customerId) : null,
      customerName: p.customerId ? names.get(p.customerId) : undefined,
    })) as typeof s.payments;
    s.paymentMethod = shares.length === 1 ? shares[0].method : "split";
    s.splitMode = shares.length > 1 ? body.splitMode ?? "custom" : undefined;
    s.notes = body.notes || undefined;
    s.endedBy = new mongoose.Types.ObjectId(me.id);
    s.receiptNo = await nextSequence("receipt");

    try {
      await save(s);
    } catch (err) {
      await undo();
      throw err;
    }
    await recordCustomerPayments(applied, s._id, s.receiptNo!, me.id);
  },

  async void(s, req, me) {
    if (!hasRole(me.role, "manager")) throw new ApiError(403, "Only a manager or the owner can void a game.");
    if (s.status === "void") throw new ApiError(409, "This game is already void.");
    const { reason } = await parseBody(req, voidSchema);
    const wasPaid = s.status === "completed";
    const shares = wasPaid
      ? s.payments?.length
        ? s.payments.map((p) => ({ amount: p.amount, method: p.method, customer: p.customer ?? null }))
        : [{ amount: s.total ?? 0, method: s.paymentMethod ?? "cash", customer: s.customer ?? null }]
      : [];
    const seg = openSegment(s);
    if (seg) seg.end = new Date();
    if (!s.endedAt) s.endedAt = new Date();
    s.status = "void";
    s.open = undefined;
    s.voidReason = reason;
    s.voidedBy = new mongoose.Types.ObjectId(me.id);
    s.voidedAt = new Date();
    await save(s);
    if (shares.length) await reverseCustomerPayments(shares, s._id, s.receiptNo, reason, me.id);
  },
};

export const POST = route(async (req, { params }) => {
  const me = await requireUser();
  const action = actions[params.action];
  if (!action) throw new ApiError(404, "Unknown action.");
  const s = await Session.findById(objectId(params.id, "Session"));
  if (!s) throw new ApiError(404, "This game no longer exists. The screen has been refreshed.");
  await action(s, req, me);
  const fresh = await Session.findById(s._id).populate(SESSION_POPULATE).lean();
  return ok({ session: sessionDTO(fresh!) });
});
