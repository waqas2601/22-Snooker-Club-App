import { z } from "zod";
import { route, parseBody, ok, zObjectId } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { ApiError } from "@/lib/errors";
import { Customer, GameType, Session, Table } from "@/models";
import { SESSION_PRICING } from "@/lib/constants";
import { getSettings } from "@/lib/settings";
import { sessionFilter } from "@/lib/sessionQuery";
import { sessionDTO, SESSION_POPULATE } from "@/lib/serialize";

export const dynamic = "force-dynamic";

const startSchema = z.object({
  tableId: zObjectId,
  customerId: zObjectId.optional().nullable(),
  customerName: z.string().trim().max(80, "is too long").optional().default(""),
  players: z.array(z.string().trim().min(1).max(40)).max(8, "can't have more than 8 names").optional().default([]),
  pricing: z.enum(SESSION_PRICING).optional(),
});

/** Start a game on a free (or reserved) table. */
export const POST = route(async (req) => {
  const me = await requireUser();
  const data = await parseBody(req, startSchema);

  const table = await Table.findOne({ _id: data.tableId, archived: false });
  if (!table) throw new ApiError(404, "That table no longer exists.");

  // The table decides the pricing, unless it offers both — then the person starting chooses.
  const tablePricing = table.pricing ?? "hourly";
  let pricing: "hourly" | "per_game";
  if (tablePricing === "both") {
    if (!data.pricing) throw new ApiError(400, "Choose hourly or per-game pricing for this game.");
    pricing = data.pricing;
  } else {
    if (data.pricing && data.pricing !== tablePricing) {
      throw new ApiError(400, `${table.name} only offers ${tablePricing === "hourly" ? "hourly" : "per-game"} pricing.`);
    }
    pricing = tablePricing;
  }
  if (pricing === "per_game" && !(await GameType.exists({ active: true }))) {
    throw new ApiError(400, "There are no game types to count yet. A manager can add them in Settings.");
  }

  let customer = null;
  if (data.customerId) {
    customer = await Customer.findOne({ _id: data.customerId, archived: false }).select("name");
    if (!customer) throw new ApiError(404, "That customer no longer exists.");
  }

  const now = new Date();
  try {
    const session = await Session.create({
      status: "active",
      open: true,
      table: table._id,
      tableName: table.name,
      customer: customer?._id ?? null,
      customerName: customer?.name ?? (data.customerName || undefined),
      players: data.players,
      pricing,
      games: [],
      segments: [{ table: table._id, tableName: table.name, rate: table.hourlyRate, start: now, end: null }],
      startedAt: now,
      startedBy: me.id,
    });
    // The guest has arrived: their reservation is used up.
    if (table.reservation) await Table.updateOne({ _id: table._id }, { $set: { reservation: null } });
    return ok({ id: String(session._id) }, { status: 201 });
  } catch (err) {
    if ((err as { code?: number }).code === 11000) {
      throw new ApiError(409, `${table.name} already has a game running. The screen has been refreshed.`);
    }
    throw err;
  }
});

/** Finished (or voided) sessions with filters, paging and totals. */
export const GET = route(async (req) => {
  await requireUser();
  const params = req.nextUrl.searchParams;
  const settings = await getSettings();
  const filter = sessionFilter(params, settings);

  const pageSize = Math.min(100, Math.max(5, Number(params.get("pageSize")) || 25));
  const page = Math.max(1, Number(params.get("page")) || 1);

  const [rows, totals] = await Promise.all([
    Session.find(filter)
      .sort({ endedAt: -1, _id: -1 })
      .skip((page - 1) * pageSize)
      .limit(pageSize)
      .populate(SESSION_POPULATE)
      .lean(),
    Session.aggregate([
      { $match: filter },
      {
        $group: {
          _id: null,
          count: { $sum: 1 },
          revenue: { $sum: { $cond: [{ $eq: ["$status", "completed"] }, "$total", 0] } },
          minutes: { $sum: { $cond: [{ $eq: ["$status", "completed"] }, "$playedMinutes", 0] } },
        },
      },
    ]),
  ]);

  const t = totals[0] ?? { count: 0, revenue: 0, minutes: 0 };
  // With a payment-method filter, count only the shares paid that way.
  const method = params.get("method");
  if (method && t.count) {
    const [m] = await Session.aggregate([
      { $match: { ...filter, status: "completed" } },
      { $unwind: "$payments" },
      { $match: { "payments.method": method } },
      { $group: { _id: null, amount: { $sum: "$payments.amount" } } },
    ]);
    t.revenue = m?.amount ?? 0;
  }
  return ok({
    sessions: rows.map(sessionDTO),
    page,
    pageSize,
    total: t.count,
    revenue: Math.round(t.revenue),
    minutes: Math.round(t.minutes),
  });
});
