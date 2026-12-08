import "server-only";
import { Types } from "mongoose";
import { BalanceTxn, CreditTxn, Session, Table } from "../models";
import { creditSummary } from "./credit";
import type { ClubSettings } from "./settings";
import {
  addDays,
  businessDayKey,
  businessDayStart,
  businessRange,
  daysInclusive,
  hhmmToMinutes,
  tzOffsetMs,
  weekdayOfKey,
  MS_HOUR,
  MS_MIN,
} from "./time";
import { computeBill } from "./billing";
import { sessionDTO, SESSION_POPULATE } from "./serialize";
import type { PaymentMethod } from "./constants";

// ── Opening hours → capacity ─────────────────────────────────────
/** Open interval [start, end) of business day `key`, or null if closed. */
export function openInterval(key: string, s: ClubSettings): [number, number] | null {
  const h = s.openingHours.find((d) => d.day === weekdayOfKey(key));
  if (!h || h.closed) return null;
  const [y, m, d] = key.split("-").map(Number);
  const o = hhmmToMinutes(h.open);
  let c = hhmmToMinutes(h.close);
  if (c <= o) c += 24 * 60;
  const base = Date.UTC(y, m - 1, d);
  const start = base + o * MS_MIN;
  const end = base + c * MS_MIN;
  return [start - tzOffsetMs(start, s.timezone), end - tzOffsetMs(end, s.timezone)];
}

/** Minutes the club is open between two instants. */
export function openMinutesBetween(from: number, to: number, s: ClubSettings): number {
  let total = 0;
  let key = addDays(businessDayKey(from, s.timezone, s.dayStartHour), -1);
  const last = businessDayKey(to, s.timezone, s.dayStartHour);
  while (key <= last) {
    const iv = openInterval(key, s);
    if (iv) total += Math.max(0, Math.min(iv[1], to) - Math.max(iv[0], from)) / MS_MIN;
    key = addDays(key, 1);
  }
  return total;
}

// ── Segment loading ──────────────────────────────────────────────
interface Seg {
  table: string;
  start: number;
  end: number;
  amount: number;
}

/** Play segments (completed + still open games) overlapping [from, to). */
async function loadSegments(from: Date, to: Date, now: number): Promise<Seg[]> {
  const docs = await Session.find(
    {
      status: { $in: ["completed", "active", "paused"] },
      startedAt: { $lt: to },
      $or: [{ endedAt: { $gte: from } }, { open: true }],
    },
    { segments: 1 },
  ).lean();
  const out: Seg[] = [];
  for (const d of docs) {
    for (const g of d.segments ?? []) {
      out.push({
        table: String(g.table),
        start: new Date(g.start).getTime(),
        end: g.end ? new Date(g.end).getTime() : now,
        amount: g.amount ?? 0,
      });
    }
  }
  return out;
}

function overlapMinutes(seg: Seg, from: number, to: number): number {
  return Math.max(0, Math.min(seg.end, to) - Math.max(seg.start, from)) / MS_MIN;
}

// ── Dashboard ────────────────────────────────────────────────────
export async function dashboardData(s: ClubSettings) {
  const now = Date.now();
  const tz = s.timezone;
  const todayKey = businessDayKey(now, tz, s.dayStartHour);
  const todayStart = new Date(businessDayStart(todayKey, tz, s.dayStartHour));
  const trendFromKey = addDays(todayKey, -13);
  const trendStart = new Date(businessDayStart(trendFromKey, tz, s.dayStartHour));
  const monthKey = todayKey.slice(0, 7);
  const monthStart = new Date(businessDayStart(`${monthKey}-01`, tz, s.dayStartHour));

  const dayExpr = (field: string) => ({
    $dateToString: { format: "%Y-%m-%d", date: { $subtract: [field, s.dayStartHour * MS_HOUR] }, timezone: tz },
  });

  const [tables, open, today, trend, recent, topCustomers, segs, credit] = await Promise.all([
    Table.countDocuments({ archived: false }),
    Session.find({ open: true }).lean(),
    Session.aggregate([
      { $match: { status: "completed", endedAt: { $gte: todayStart } } },
      {
        $group: {
          _id: null,
          revenue: { $sum: "$total" },
          sessions: { $sum: 1 },
          extras: { $sum: "$extrasTotal" },
          minutes: { $sum: "$playedMinutes" },
        },
      },
    ]),
    Session.aggregate([
      { $match: { status: "completed", endedAt: { $gte: trendStart } } },
      { $group: { _id: dayExpr("$endedAt"), revenue: { $sum: "$total" }, sessions: { $sum: 1 } } },
    ]),
    Session.find({ status: "completed" }).sort({ endedAt: -1 }).limit(8).populate(SESSION_POPULATE).lean(),
    Session.aggregate([
      { $match: { status: "completed", endedAt: { $gte: monthStart }, customer: { $ne: null } } },
      { $group: { _id: "$customer", name: { $last: "$customerName" }, spent: { $sum: "$total" }, visits: { $sum: 1 } } },
      { $sort: { spent: -1 } },
      { $limit: 5 },
    ]),
    loadSegments(todayStart, new Date(now), now),
    creditSummary(s),
  ]);

  const tdy = today[0] ?? { revenue: 0, sessions: 0, extras: 0, minutes: 0 };
  const running = open.reduce(
    (a, o) =>
      a +
      computeBill({
        segments: (o.segments ?? []).map((g) => ({ rate: g.rate, start: g.start, end: g.end })),
        at: now,
        minimumMinutes: s.minimumMinutes,
        pricing: (o.pricing ?? "hourly") as "hourly" | "per_game",
        games: o.games,
        items: o.items,
      }).subtotal,
    0,
  );
  const playedToday = segs.reduce((a, g) => a + overlapMinutes(g, todayStart.getTime(), now), 0);
  const capacityToday = openMinutesBetween(todayStart.getTime(), now, s) * tables;

  const trendMap = new Map(trend.map((t) => [t._id as string, t]));
  const series = Array.from({ length: 14 }, (_, i) => {
    const key = addDays(trendFromKey, i);
    const t = trendMap.get(key);
    return { day: key, revenue: Math.round(t?.revenue ?? 0), sessions: t?.sessions ?? 0 };
  });

  return {
    todayKey,
    today: {
      revenue: Math.round(tdy.revenue),
      sessions: tdy.sessions,
      averageBill: tdy.sessions ? Math.round(tdy.revenue / tdy.sessions) : 0,
      extras: Math.round(tdy.extras),
      hoursPlayed: Math.round((playedToday / 60) * 10) / 10,
      occupancy: capacityToday > 0 ? Math.min(100, (playedToday / capacityToday) * 100) : null,
      isOpenNow: openMinutesBetween(now - MS_MIN, now, s) > 0,
    },
    live: {
      tables,
      inUse: open.filter((o) => o.status === "active").length,
      paused: open.filter((o) => o.status === "paused").length,
      runningTotal: running,
    },
    credit,
    yesterdayRevenue: series[12]?.revenue ?? 0,
    trend: series,
    recent: recent.map(sessionDTO),
    topCustomers: topCustomers.map((c) => ({
      id: String(c._id),
      name: c.name,
      spent: Math.round(c.spent),
      visits: c.visits,
    })),
  };
}

// ── Reports for a date range ─────────────────────────────────────
export async function summaryData(from: string, to: string, s: ClubSettings) {
  const tz = s.timezone;
  const now = Date.now();
  const { start, end } = businessRange(from, to, tz, s.dayStartHour);
  const match = { status: "completed", endedAt: { $gte: start, $lt: end } };
  const dayExpr = {
    $dateToString: { format: "%Y-%m-%d", date: { $subtract: ["$endedAt", s.dayStartHour * MS_HOUR] }, timezone: tz },
  };

  // Shares of each bill; older single-method bills count as one share.
  const sharesStage = {
    $ifNull: ["$payments", [{ method: "$paymentMethod", amount: "$total", customer: "$customer" }]],
  };
  const [totals, daily, methods, top, tables, products, staff, topups, voids, segs, tableList, gamesByTable, pricingMix, creditMoves, credit] = await Promise.all([
    Session.aggregate([
      { $match: match },
      {
        $group: {
          _id: null,
          revenue: { $sum: "$total" },
          sessions: { $sum: 1 },
          timeCharge: { $sum: "$timeCharge" },
          games: { $sum: { $ifNull: ["$gamesTotal", 0] } },
          frames: { $sum: { $sum: { $ifNull: ["$games.count", []] } } },
          splits: { $sum: { $cond: [{ $eq: ["$paymentMethod", "split"] }, 1, 0] } },
          extras: { $sum: "$extrasTotal" },
          discounts: { $sum: "$discountAmount" },
          minutes: { $sum: "$playedMinutes" },
          customers: { $addToSet: "$customer" },
          walkIns: { $sum: { $cond: [{ $eq: ["$customer", null] }, 1, 0] } },
        },
      },
    ]),
    Session.aggregate([
      { $match: match },
      { $group: { _id: dayExpr, revenue: { $sum: "$total" }, sessions: { $sum: 1 } } },
    ]),
    Session.aggregate([
      { $match: match },
      { $project: { shares: sharesStage } },
      { $unwind: "$shares" },
      { $group: { _id: "$shares.method", revenue: { $sum: "$shares.amount" }, sessions: { $sum: 1 } } },
    ]),
    Session.aggregate([
      { $match: { ...match, customer: { $ne: null } } },
      { $group: { _id: "$customer", spent: { $sum: "$total" }, visits: { $sum: 1 }, minutes: { $sum: "$playedMinutes" } } },
      { $sort: { spent: -1 } },
      { $limit: 10 },
      { $lookup: { from: "customers", localField: "_id", foreignField: "_id", as: "c" } },
      { $project: { spent: 1, visits: 1, minutes: 1, name: { $first: "$c.name" }, membership: { $first: "$c.membership" } } },
    ]),
    Session.aggregate([
      { $match: match },
      { $unwind: "$segments" },
      {
        $group: {
          _id: "$segments.table",
          name: { $last: "$segments.tableName" },
          revenue: { $sum: "$segments.amount" },
          minutes: {
            $sum: { $divide: [{ $subtract: ["$segments.end", "$segments.start"] }, MS_MIN] },
          },
          sessions: { $addToSet: "$_id" },
        },
      },
      { $project: { name: 1, revenue: 1, minutes: 1, sessions: { $size: "$sessions" } } },
      { $sort: { revenue: -1 } },
    ]),
    Session.aggregate([
      { $match: match },
      { $unwind: "$items" },
      {
        $group: {
          _id: "$items.name",
          qty: { $sum: "$items.qty" },
          revenue: { $sum: { $multiply: ["$items.qty", "$items.unitPrice"] } },
        },
      },
      { $sort: { revenue: -1 } },
      { $limit: 8 },
    ]),
    Session.aggregate([
      { $match: match },
      { $group: { _id: "$endedBy", sessions: { $sum: 1 }, revenue: { $sum: "$total" } } },
      { $lookup: { from: "users", localField: "_id", foreignField: "_id", as: "u" } },
      { $project: { sessions: 1, revenue: 1, name: { $first: "$u.name" }, role: { $first: "$u.role" } } },
      { $sort: { sessions: -1 } },
    ]),
    BalanceTxn.aggregate([
      { $match: { type: "topup", createdAt: { $gte: start, $lt: end } } },
      { $group: { _id: null, amount: { $sum: "$amount" }, count: { $sum: 1 } } },
    ]),
    Session.countDocuments({ status: "void", endedAt: { $gte: start, $lt: end } }),
    loadSegments(start, end, now),
    Table.find({ archived: false }).select("name").lean(),
    // Per-game charges count for the table the game finished on.
    Session.aggregate([
      { $match: { ...match, pricing: "per_game" } },
      { $group: { _id: "$table", name: { $last: "$tableName" }, revenue: { $sum: "$gamesTotal" } } },
    ]),
    Session.aggregate([
      { $match: match },
      { $group: { _id: { $ifNull: ["$pricing", "hourly"] }, revenue: { $sum: "$total" }, sessions: { $sum: 1 } } },
    ]),
    CreditTxn.aggregate([
      { $match: { createdAt: { $gte: start, $lt: end } } },
      { $group: { _id: "$type", amount: { $sum: "$amount" }, count: { $sum: 1 } } },
    ]),
    creditSummary(s),
  ]);

  // Daily series with zero-filled gaps, and months rolled up from it.
  const dayMap = new Map(daily.map((d) => [d._id as string, d]));
  const nDays = daysInclusive(from, to);
  const days = Array.from({ length: nDays }, (_, i) => {
    const key = addDays(from, i);
    const d = dayMap.get(key);
    return { day: key, revenue: Math.round(d?.revenue ?? 0), sessions: d?.sessions ?? 0 };
  });
  const monthMap = new Map<string, { month: string; revenue: number; sessions: number }>();
  for (const d of days) {
    const m = d.day.slice(0, 7);
    const e = monthMap.get(m) ?? { month: m, revenue: 0, sessions: 0 };
    e.revenue += d.revenue;
    e.sessions += d.sessions;
    monthMap.set(m, e);
  }

  // Busiest hours: average number of tables in use, by weekday × hour.
  const rangeEnd = Math.min(end.getTime(), now);
  const heat = Array.from({ length: 7 }, () => new Array<number>(24).fill(0));
  let playedInRange = 0;
  for (const g of segs) {
    const a = Math.max(g.start, start.getTime());
    const b = Math.min(g.end, rangeEnd);
    if (b <= a) continue;
    playedInRange += (b - a) / MS_MIN;
    const off = tzOffsetMs(a, tz);
    let t = a;
    while (t < b) {
      const local = new Date(t + off);
      const nextHour = Math.floor((t + off) / MS_HOUR) * MS_HOUR + MS_HOUR - off;
      const stop = Math.min(b, nextHour);
      heat[local.getUTCDay()][local.getUTCHours()] += (stop - t) / MS_MIN;
      t = stop;
    }
  }
  // How many of each weekday the range contains (calendar days in the club's timezone).
  const weekdayCount = new Array<number>(7).fill(0);
  for (let i = 0; i < nDays; i++) weekdayCount[weekdayOfKey(addDays(from, i))]++;
  const heatmap = heat.map((row, wd) => row.map((mins) => (weekdayCount[wd] ? mins / 60 / weekdayCount[wd] : 0)));
  const hourly = Array.from({ length: 24 }, (_, h) => {
    const mins = heat.reduce((a, row) => a + row[h], 0);
    return { hour: h, tables: nDays ? mins / 60 / nDays : 0 };
  });

  const capacity = openMinutesBetween(start.getTime(), rangeEnd, s) * tableList.length;
  const t = totals[0] ?? { revenue: 0, sessions: 0, timeCharge: 0, games: 0, frames: 0, splits: 0, extras: 0, discounts: 0, minutes: 0, customers: [], walkIns: 0 };
  const creditGiven = Math.round(methods.find((m) => m._id === "credit")?.revenue ?? 0);
  const moved = (type: string) => creditMoves.find((m) => m._id === type);

  // Per-table revenue: time charges on each table + per-game charges on the finishing table.
  const tableMap = new Map<string, { id: string; name: string; revenue: number; hours: number; sessions: number; games: number }>();
  for (const x of tables) {
    tableMap.set(String(x._id), { id: String(x._id), name: x.name, revenue: Math.round(x.revenue), hours: Math.round((x.minutes / 60) * 10) / 10, sessions: x.sessions, games: 0 });
  }
  for (const g of gamesByTable) {
    const e = tableMap.get(String(g._id)) ?? { id: String(g._id), name: g.name, revenue: 0, hours: 0, sessions: 0, games: 0 };
    e.games = Math.round(g.revenue);
    e.revenue += e.games;
    tableMap.set(String(g._id), e);
  }

  return {
    from,
    to,
    totals: {
      revenue: Math.round(t.revenue),
      sessions: t.sessions,
      averageBill: t.sessions ? Math.round(t.revenue / t.sessions) : 0,
      timeCharge: Math.round(t.timeCharge),
      gamesCharge: Math.round(t.games),
      frames: t.frames,
      splitBills: t.splits,
      extras: Math.round(t.extras),
      discounts: Math.round(t.discounts),
      hoursPlayed: Math.round((t.minutes / 60) * 10) / 10,
      uniqueCustomers: (t.customers as (Types.ObjectId | null)[]).filter(Boolean).length,
      walkIns: t.walkIns,
      occupancy: capacity > 0 ? Math.min(100, (playedInRange / capacity) * 100) : null,
      topups: Math.round(topups[0]?.amount ?? 0),
      topupCount: topups[0]?.count ?? 0,
      voids,
      creditGiven,
      creditCollected: Math.round(-(moved("payment")?.amount ?? 0)),
      creditPayments: moved("payment")?.count ?? 0,
      creditReversed: Math.round(-(moved("reversal")?.amount ?? 0)),
      creditWrittenOff: Math.round(-Math.min(0, moved("adjustment")?.amount ?? 0)),
      creditOutstanding: credit.total,
      creditCustomers: credit.customers,
      creditOverdue: credit.overdue,
      creditOverdueAmount: credit.overdueAmount,
    },
    pricingMix: pricingMix.map((p) => ({ pricing: p._id as "hourly" | "per_game", revenue: Math.round(p.revenue), sessions: p.sessions })),
    daily: days,
    monthly: Array.from(monthMap.values()),
    paymentMix: methods
      .map((m) => ({ method: m._id as PaymentMethod, revenue: Math.round(m.revenue), sessions: m.sessions }))
      .sort((a, b) => b.revenue - a.revenue),
    topCustomers: top.map((c) => ({
      id: String(c._id),
      name: c.name ?? "Removed customer",
      membership: c.membership ?? "none",
      spent: Math.round(c.spent),
      visits: c.visits,
      hours: Math.round((c.minutes / 60) * 10) / 10,
    })),
    tables: Array.from(tableMap.values()).sort((a, b) => b.revenue - a.revenue),
    products: products.map((p) => ({ name: p._id as string, qty: p.qty, revenue: Math.round(p.revenue) })),
    staff: staff.map((x) => ({ name: x.name ?? "Unknown", role: x.role ?? null, sessions: x.sessions, revenue: Math.round(x.revenue) })),
    heatmap,
    hourly,
  };
}
