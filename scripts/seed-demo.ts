/**
 * Demo data for CueDesk — about six months of believable club activity.
 *
 *   npm run seed:demo            remove old demo data, then create fresh demo data
 *   npm run seed:demo -- --reset remove demo data only
 *
 * Every document created here carries `demo: true`; --reset deletes exactly
 * those and nothing else. Amounts are worked out with the same billing code
 * the app uses, so every total on the dashboard matches the records.
 */
import fs from "node:fs";
import path from "node:path";
import bcrypt from "bcryptjs";
import mongoose, { Types } from "mongoose";
import { BalanceTxn, Counter, CreditTxn, Customer, GameType, Product, Session, Settings, Table, User } from "../src/models";
import { computeBill, splitAmong, splitEqual, type DiscountInput } from "../src/lib/billing";
import { DEFAULT_OPENING_HOURS } from "../src/lib/settings";
import { addDays, businessDayKey, hhmmToMinutes, weekdayOfKey, zonedInstant } from "../src/lib/time";
import type { PaymentMethod, SplitMode, TopupMethod } from "../src/lib/constants";

// ── Environment ──────────────────────────────────────────────────
function loadEnv() {
  for (const file of [".env.local", ".env"]) {
    const p = path.join(process.cwd(), file);
    if (!fs.existsSync(p)) continue;
    for (const line of fs.readFileSync(p, "utf8").split(/\r?\n/)) {
      const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/.exec(line);
      if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
    }
  }
}

// ── Deterministic randomness (same data every run, relative to now) ─
let seed = 20260608;
function rand() {
  seed |= 0;
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const between = (a: number, b: number) => a + rand() * (b - a);
const int = (a: number, b: number) => Math.floor(between(a, b + 1));
const chance = (p: number) => rand() < p;
const pick = <T,>(arr: readonly T[]) => arr[Math.floor(rand() * arr.length)];
function weighted<T>(items: readonly T[], weight: (t: T) => number): T {
  const total = items.reduce((a, i) => a + weight(i), 0);
  let r = rand() * total;
  for (const i of items) {
    r -= weight(i);
    if (r <= 0) return i;
  }
  return items[items.length - 1];
}
function normal() {
  return Math.sqrt(-2 * Math.log(1 - rand())) * Math.cos(2 * Math.PI * rand());
}

// ── Reference data (all invented) ────────────────────────────────
const TZ = "Asia/Karachi";
const DAY_START = 6;
const MIN_MINUTES = 15;
const MIN = 60_000;

const FIRST = [
  "Ahmed", "Ali", "Usman", "Bilal", "Hamza", "Hassan", "Hussain", "Imran", "Kamran", "Faisal", "Asad", "Saad", "Zain",
  "Talha", "Umair", "Waqar", "Shahid", "Adeel", "Danish", "Fahad", "Junaid", "Nabeel", "Owais", "Rizwan", "Salman",
  "Shoaib", "Tariq", "Yasir", "Zeeshan", "Haris", "Arslan", "Babar", "Farhan", "Ghulam", "Irfan", "Jawad", "Kashif",
  "Mohsin", "Naveed", "Obaid", "Qasim", "Rehan", "Sohail", "Taimoor", "Waleed", "Yousaf", "Zubair", "Abdullah",
  "Ehsan", "Moiz", "Ayesha", "Sana", "Hira", "Mehwish", "Zara",
];
const LAST = [
  "Khan", "Ahmed", "Malik", "Qureshi", "Sheikh", "Butt", "Chaudhry", "Raza", "Siddiqui", "Hashmi", "Mirza", "Abbasi",
  "Akhtar", "Baig", "Bhatti", "Cheema", "Gill", "Iqbal", "Javed", "Kazmi", "Lodhi", "Mughal", "Niazi", "Rana",
  "Rizvi", "Saleem", "Tahir", "Warraich", "Zaidi", "Aslam", "Farooq", "Haider", "Jamil", "Nawaz", "Shah", "Yousafzai",
];

const PRODUCTS = [
  { name: "Mineral water (small)", category: "drink", price: 70 },
  { name: "Soft drink can", category: "drink", price: 120 },
  { name: "Soft drink 1.5L", category: "drink", price: 260 },
  { name: "Energy drink", category: "drink", price: 450 },
  { name: "Doodh patti chai", category: "drink", price: 90 },
  { name: "Green tea", category: "drink", price: 80 },
  { name: "Cold coffee", category: "drink", price: 350 },
  { name: "Fresh lime", category: "drink", price: 180 },
  { name: "Crisps", category: "snack", price: 100 },
  { name: "Samosa (2 pcs)", category: "snack", price: 120 },
  { name: "Club sandwich", category: "snack", price: 480 },
  { name: "Chicken roll", category: "snack", price: 350 },
  { name: "Fries", category: "snack", price: 300 },
  { name: "Chocolate bar", category: "snack", price: 150 },
] as const;

// Per-game prices (2026 Lahore club rates). 1-Ball is on the list but switched off.
const GAME_TYPES = [
  { name: "Frame", unit: "frame", price: 150, active: true },
  { name: "6-Ball", unit: "game", price: 80, active: true },
  { name: "3-Ball", unit: "game", price: 50, active: true },
  { name: "Pool rack", unit: "rack", price: 100, active: true },
  { name: "1-Ball", unit: "game", price: 30, active: false },
] as const;

type Pricing = "hourly" | "per_game" | "both";
const TABLES: readonly { name: string; kind: "snooker" | "pool"; hourlyRate: number; weight: number; pricing: Pricing; game: number }[] = [
  { name: "Table 1", kind: "snooker", hourlyRate: 500, weight: 1.15, pricing: "hourly", game: 0 },
  { name: "Table 2", kind: "snooker", hourlyRate: 500, weight: 1.1, pricing: "hourly", game: 0 },
  { name: "Table 3", kind: "snooker", hourlyRate: 500, weight: 1.05, pricing: "hourly", game: 0 },
  { name: "Table 4", kind: "snooker", hourlyRate: 500, weight: 1.0, pricing: "both", game: 0 },
  { name: "Table 5", kind: "snooker", hourlyRate: 500, weight: 1.05, pricing: "per_game", game: 0 },
  { name: "Table 6", kind: "snooker", hourlyRate: 500, weight: 1.0, pricing: "per_game", game: 0 },
  { name: "Table 7", kind: "snooker", hourlyRate: 600, weight: 1.0, pricing: "hourly", game: 0 },
  { name: "Table 8", kind: "snooker", hourlyRate: 600, weight: 0.95, pricing: "hourly", game: 0 },
  { name: "VIP 1", kind: "snooker", hourlyRate: 900, weight: 0.45, pricing: "hourly", game: 0 },
  { name: "VIP 2", kind: "snooker", hourlyRate: 900, weight: 0.35, pricing: "hourly", game: 0 },
  { name: "Pool 1", kind: "pool", hourlyRate: 400, weight: 0.7, pricing: "per_game", game: 3 },
];

/** Frames played in a per-game session of `minutes` length on table `t`. */
function sampleGames(t: number, minutes: number): { g: number; count: number }[] {
  if (TABLES[t].kind === "pool") return [{ g: 3, count: Math.max(1, Math.round(minutes / between(11, 16))) }];
  const r = rand();
  if (r < 0.62) return [{ g: 0, count: Math.max(1, Math.round(minutes / between(20, 30))) }];
  if (r < 0.82) return [{ g: 1, count: Math.max(1, Math.round(minutes / between(8, 12))) }];
  if (r < 0.9) return [{ g: 2, count: Math.max(1, Math.round(minutes / between(5, 8))) }];
  const frames = Math.max(1, Math.round((minutes * 0.6) / between(20, 30)));
  return [{ g: 0, count: frames }, { g: 1, count: Math.max(1, Math.round((minutes * 0.4) / between(8, 12))) }];
}

const STAFF = [
  { name: "Imran Qureshi", email: "owner@demo.club", role: "owner", password: "Owner2026!" },
  { name: "Sana Malik", email: "manager@demo.club", role: "manager", password: "Manager2026!" },
  { name: "Bilal Ahmed", email: "staff@demo.club", role: "staff", password: "Staff2026!" },
] as const;

const DEMO_SETTINGS = {
  key: "club",
  clubName: "Baize & Break Snooker Club",
  address: "Shop 12, Block C, Example Plaza, Lahore",
  phone: "042-0000000",
  currency: "PKR",
  timezone: TZ,
  dayStartHour: DAY_START,
  defaultHourlyRate: 500,
  minimumMinutes: MIN_MINUTES,
  staffMaxDiscountPercent: 10,
  memberDiscountPercent: { silver: 5, gold: 10 },
  openingHours: DEFAULT_OPENING_HOURS,
  receiptFooter: "Thank you for playing at Baize & Break! Book a table: 042-0000000",
  creditOverdueDays: 30,
};

// Hour-of-day demand (club time). Evenings dominate.
const HOUR_WEIGHT: Record<number, number> = {
  12: 1.2, 13: 1.4, 14: 1.6, 15: 1.9, 16: 2.6, 17: 3.6, 18: 5.2, 19: 6.8, 20: 7.6, 21: 7.4, 22: 6.0, 23: 4.2, 0: 2.2, 1: 0.8,
};
const DAY_BASE = [13, 8, 8, 9, 10, 15.5, 16]; // Sun..Sat
const SLOW_DAYS: Record<string, number> = { "2026-06-25": 0.25, "2026-06-26": 0.15, "2026-08-14": 1.35 }; // Ashura, Independence Day

// ── Helpers ──────────────────────────────────────────────────────
type Busy = Map<string, [number, number][]>;
const isFree = (busy: Busy, table: string, a: number, b: number) =>
  !(busy.get(table) ?? []).some(([x, y]) => a < y + 4 * MIN && b + 4 * MIN > x);
const occupy = (busy: Busy, table: string, a: number, b: number) => {
  const list = busy.get(table) ?? [];
  list.push([a, b]);
  busy.set(table, list);
};

function sampleDuration(evening: boolean): number {
  const r = rand();
  let m: number;
  if (r < 0.3) m = between(30, 60);
  else if (r < 0.78) m = between(60, 120);
  else m = between(120, 180);
  if (evening && chance(0.15)) m = Math.min(180, m + 25);
  return Math.round(m * 60 + between(0, 59)) * 1000;
}

interface Plan {
  _id: Types.ObjectId;
  pricing: "hourly" | "per_game";
  games: { g: number; count: number }[];
  start: number;
  end: number;
  segments: { table: number; start: number; end: number }[];
  linked: boolean;
  customer?: number;
  walkInName?: string;
  players: string[];
  items: { p: number; qty: number }[];
  voidReason?: string;
  staffStart: number;
  staffEnd: number;
}

// ── Main ─────────────────────────────────────────────────────────
async function removeDemo() {
  // Games played in the app on demo tables are real records (not tagged), so
  // they are kept — but say so, because they will point at removed tables.
  const [demoTables, demoCustomers] = await Promise.all([Table.find({ demo: true }).distinct("_id"), Customer.find({ demo: true }).distinct("_id")]);
  const linked = await Session.countDocuments({
    demo: { $ne: true },
    $or: [{ "segments.table": { $in: demoTables } }, { customer: { $in: demoCustomers } }],
  });
  if (linked > 0) {
    console.warn(
      `Note: ${linked} game(s) recorded in the app used demo tables or demo customers. They are not demo data, so they were kept.`,
    );
  }
  const models = [Session, BalanceTxn, CreditTxn, Customer, Table, Product, GameType, User, Settings] as const;
  const counts: Record<string, number> = {};
  for (const m of models) {
    const r = await (m as unknown as mongoose.Model<unknown>).deleteMany({ demo: true });
    counts[m.modelName] = r.deletedCount ?? 0;
  }
  return counts;
}

async function main() {
  loadEnv();
  const uri = process.env.MONGODB_URI;
  if (!uri) throw new Error("MONGODB_URI is not set (see .env.example).");
  const reset = process.argv.includes("--reset");
  await mongoose.connect(uri);
  for (const m of [User, Settings, Table, Customer, Product, GameType, Session, BalanceTxn, CreditTxn, Counter]) await m.init();

  const removed = await removeDemo();
  const removedTotal = Object.values(removed).reduce((a, b) => a + b, 0);
  console.log(`Removed ${removedTotal} existing demo documents`, removed);
  if (reset) {
    console.log("Demo data reset complete. Real (non-demo) data was not touched.");
    return;
  }

  // Refuse to collide with real records.
  const emailClash = await User.findOne({ email: { $in: STAFF.map((s) => s.email) } }).lean();
  if (emailClash) throw new Error(`A real account already uses ${emailClash.email}. Rename it before seeding.`);
  const tableClash = await Table.findOne({ archived: false, name: { $in: TABLES.map((t) => t.name) } }).lean();
  if (tableClash) throw new Error(`A real table named "${tableClash.name}" exists. Rename it before seeding.`);
  const phoneClash = await Customer.findOne({ archived: false, phone: /^0300-0000\d{3}$/ }).lean();
  if (phoneClash) throw new Error(`A real customer uses the demo phone range (${phoneClash.phone}).`);

  const now = Date.now();
  const todayKey = businessDayKey(now, TZ, DAY_START);
  const firstKey = addDays(todayKey, -182);

  // Settings: only if the club hasn't configured its own.
  if (!(await Settings.exists({ key: "club" }))) {
    await Settings.collection.insertOne({ ...DEMO_SETTINGS, demo: true, createdAt: new Date(now), updatedAt: new Date(now) });
  } else {
    console.log("Club settings already exist — leaving them as they are.");
  }

  // Staff
  const staffIds = STAFF.map(() => new Types.ObjectId());
  const staffSince = new Date(zonedInstant(+firstKey.slice(0, 4), +firstKey.slice(5, 7), +firstKey.slice(8, 10), 11, TZ) - 40 * 86_400_000);
  await User.collection.insertMany(
    STAFF.map((s, i) => ({
      _id: staffIds[i],
      name: s.name,
      email: s.email,
      role: s.role,
      passwordHash: bcrypt.hashSync(s.password, 10),
      active: true,
      tokenVersion: 0,
      lastLoginAt: new Date(now - int(1, 20) * 3_600_000),
      demo: true,
      createdAt: staffSince,
      updatedAt: staffSince,
      __v: 0,
    })),
  );

  // Products
  const productIds = PRODUCTS.map(() => new Types.ObjectId());
  await Product.collection.insertMany(
    PRODUCTS.map((p, i) => ({ _id: productIds[i], ...p, active: true, demo: true, createdAt: staffSince, updatedAt: staffSince, __v: 0 })),
  );

  // Game types
  const gameIds = GAME_TYPES.map(() => new Types.ObjectId());
  await GameType.collection.insertMany(
    GAME_TYPES.map((g, i) => ({ _id: gameIds[i], ...g, position: i + 1, demo: true, createdAt: staffSince, updatedAt: staffSince, __v: 0 })),
  );

  // Tables
  const tableIds = TABLES.map(() => new Types.ObjectId());
  const tableDocs = TABLES.map((t, i) => ({
    _id: tableIds[i],
    name: t.name,
    kind: t.kind,
    hourlyRate: t.hourlyRate,
    pricing: t.pricing,
    defaultGameType: t.pricing === "hourly" ? null : gameIds[t.game],
    position: i + 1,
    archived: false,
    reservation: null as null | Record<string, unknown>,
    demo: true,
    createdAt: staffSince,
    updatedAt: staffSince,
    __v: 0,
  }));

  // Customers: 32 regulars, 58 occasional, 48 one-timers, 12 registered but not yet played.
  const names = new Set<string>();
  const customers = Array.from({ length: 150 }, (_, i) => {
    let name = "";
    do name = `${pick(FIRST)} ${pick(LAST)}`;
    while (names.has(name));
    names.add(name);
    const tier = i < 32 ? "regular" : i < 90 ? "occasional" : i < 138 ? "once" : "none";
    const membership = [2, 9, 17].includes(i) ? "gold" : [4, 12, 21, 40, 55, 70].includes(i) ? "silver" : "none";
    return {
      _id: new Types.ObjectId(),
      name,
      phone: `0300-${String(i).padStart(7, "0")}`,
      email: chance(0.25) ? `${name.toLowerCase().replace(/[^a-z]+/g, ".")}@example.com` : undefined,
      membership,
      tier,
      balance: 0,
      weight: tier === "regular" ? between(6, 16) : tier === "occasional" ? between(0.6, 2.2) : 0,
      firstVisit: Infinity,
      lastTxn: 0,
      debt: 0,
      creditLimit: null as number | null,
      creditTier: "none" as "none" | "normal" | "overdue",
      visits: 0,
    };
  });

  // Credit (udhaar): 22 trusted non-member regulars/occasional players get a
  // limit; 3 of them have stopped paying back lately (they show as overdue),
  // 3 more have a limit set but never used it.
  const creditPool = customers.filter((c) => c.membership === "none" && (c.tier === "regular" || c.tier === "occasional"));
  creditPool.slice(0, 29).forEach((c, k) => {
    c.creditLimit = k < 3 ? 5000 : pick([3000, 5000, 5000, 8000, 10000, 15000]);
    c.creditTier = k < 3 ? "overdue" : k < 26 ? "normal" : "none";
  });

  const busy: Busy = new Map();
  const plans: Plan[] = [];
  const staffFor = (startMs: number) => {
    const h = new Date(startMs + 5 * 3_600_000).getUTCHours();
    return weighted([0, 1, 2], (s) => (s === 0 ? 0.12 : s === 1 ? (h >= 18 || h < 2 ? 0.38 : 0.2) : 0.6));
  };

  // ── Live floor right now (planned first so history works around it) ─
  const live = {
    inUse: [
      { table: 0, startAgo: 26, customer: 3, walkIn: undefined, players: ["Usman", "Hamza"], items: [{ p: 1, qty: 2 }] },
      { table: 5, startAgo: 52, customer: undefined, walkIn: "Waleed", players: ["Waleed", "Moiz"], items: [], games: [{ g: 0, count: 2 }] },
      { table: 7, startAgo: 118, customer: 12, walkIn: undefined, players: ["Rehan", "Talha", "Zain"], items: [{ p: 4, qty: 3 }, { p: 9, qty: 1 }] },
      { table: 3, startAgo: 9, customer: 20, walkIn: undefined, players: [], items: [] },
    ],
    moved: { from: 2, to: 8, startAgo: 95, movedAgo: 40, customer: 1, players: ["Kamran", "Asad"], items: [{ p: 6, qty: 2 }] },
    paused: { table: 4, startAgo: 74, pausedAgo: 11, customer: 30, players: ["Faisal", "Junaid"], items: [{ p: 0, qty: 2 }], games: [{ g: 0, count: 2 }, { g: 1, count: 1 }] },
    reserved: { table: 9, inMin: 45, name: "Hamza Sheikh", phone: "0300-0000901", note: "4 players, birthday" },
  };
  for (const l of live.inUse) occupy(busy, String(l.table), now - l.startAgo * MIN, now + 3 * 3_600_000);
  occupy(busy, String(live.moved.from), now - live.moved.startAgo * MIN, now - live.moved.movedAgo * MIN);
  occupy(busy, String(live.moved.to), now - live.moved.movedAgo * MIN, now + 3 * 3_600_000);
  occupy(busy, String(live.paused.table), now - live.paused.startAgo * MIN, now + 3 * 3_600_000);
  occupy(busy, String(live.reserved.table), now, now + 3 * 3_600_000);

  // ── Six months of history ──────────────────────────────────────
  for (let key = firstKey; key <= todayKey; key = addDays(key, 1)) {
    const wd = weekdayOfKey(key);
    const hours = DEFAULT_OPENING_HOURS[wd];
    const [y, m, d] = key.split("-").map(Number);
    const openAt = zonedInstant(y, m, d, 0, TZ) + hhmmToMinutes(hours.open) * MIN;
    let closeAt = zonedInstant(y, m, d, 0, TZ) + hhmmToMinutes(hours.close) * MIN;
    if (closeAt <= openAt) closeAt += 86_400_000;

    const progress = (Date.parse(key) - Date.parse(firstKey)) / (182 * 86_400_000);
    let expected = DAY_BASE[wd] * (0.88 + 0.22 * progress) * Math.exp(normal() * 0.22);
    if (SLOW_DAYS[key]) expected *= SLOW_DAYS[key];
    else if (chance(0.05)) expected *= between(0.3, 0.55); // load-shedding, rain, cricket on TV…
    const count = Math.max(0, Math.round(expected));

    const openHour = Math.floor(hhmmToMinutes(hours.open) / 60);
    const hourList = Object.keys(HOUR_WEIGHT)
      .map(Number)
      .filter((h) => (h >= openHour && h <= 23) || h < 2);

    for (let n = 0; n < count; n++) {
      const h = weighted(hourList, (x) => HOUR_WEIGHT[x] * (wd === 5 || wd === 6 ? (x >= 21 || x < 2 ? 1.3 : 1) : 1));
      const dayOffset = h < 6 ? 1 : 0;
      const start = zonedInstant(y, m, d + dayOffset, h, TZ) + int(0, 59) * MIN + int(0, 59) * 1000;
      if (start < openAt || start > closeAt - 30 * MIN) continue;
      const evening = h >= 18 || h < 2;
      let dur = sampleDuration(evening);
      const end0 = Math.min(start + dur, closeAt + 20 * MIN);
      dur = end0 - start;
      if (dur < 25 * MIN) continue;
      // ~7% took a break (prayer, food) mid-game; the table stays held meanwhile.
      let end = end0;
      let pause: [number, number] | null = null;
      if (chance(0.07) && dur > 50 * MIN) {
        const pauseAt = start + Math.round(dur * between(0.3, 0.6));
        const pauseEnd = pauseAt + int(5, 20) * MIN;
        const withPause = Math.min(end0 + (pauseEnd - pauseAt), closeAt + 30 * MIN);
        if (withPause > pauseEnd + 10 * MIN) {
          pause = [pauseAt, pauseEnd];
          end = withPause;
        }
      }
      if (end > now - 2 * MIN) continue; // still running → belongs to the live floor

      // Choose a free table; VIPs mostly on weekend evenings.
      let table = -1;
      for (let attempt = 0; attempt < 10 && table < 0; attempt++) {
        const t = weighted(
          TABLES.map((_, i) => i),
          (i) => TABLES[i].weight * (TABLES[i].name.startsWith("VIP") && evening && (wd === 5 || wd === 6) ? 2.2 : 1),
        );
        if (isFree(busy, String(t), start, end)) table = t;
      }
      if (table < 0) continue;

      const tp = TABLES[table].pricing;
      const pricing: "hourly" | "per_game" = tp === "both" ? (chance(0.45) ? "per_game" : "hourly") : tp;
      const segments: Plan["segments"] = [];
      // ~2% moved to another table halfway (e.g. lights, a cushion, or a VIP upgrade).
      if (!pause && pricing === "hourly" && chance(0.02)) {
        const mid = start + Math.round(dur * between(0.35, 0.65));
        const to = TABLES.findIndex((_, i) => i !== table && TABLES[i].pricing !== "per_game" && isFree(busy, String(i), mid, end0));
        if (to >= 0) {
          segments.push({ table, start, end: mid }, { table: to, start: mid, end: end0 });
          occupy(busy, String(table), start, mid);
          occupy(busy, String(to), mid, end0);
        }
      }
      if (!segments.length) {
        if (pause) {
          segments.push({ table, start, end: pause[0] }, { table, start: pause[1], end });
        } else {
          segments.push({ table, start, end });
        }
        occupy(busy, String(table), start, end);
      }

      const items: Plan["items"] = [];
      if (chance(evening ? 0.52 : 0.36)) {
        const lines = weighted([1, 2, 3, 4], (k) => [0.5, 0.3, 0.14, 0.06][k - 1]);
        const used = new Set<number>();
        for (let k = 0; k < lines; k++) {
          const p = weighted(
            PRODUCTS.map((_, i) => i),
            (i) => [1.2, 3, 0.8, 0.7, 3.2, 0.8, 0.9, 0.9, 1.6, 1.4, 0.5, 0.8, 0.9, 0.7][i],
          );
          if (used.has(p)) continue;
          used.add(p);
          items.push({ p, qty: weighted([1, 2, 3, 4], (q) => [0.45, 0.35, 0.12, 0.08][q - 1]) });
        }
      }

      const nPlayers = weighted([0, 2, 3, 4], (k) => (k === 0 ? 0.45 : k === 2 ? 0.4 : k === 3 ? 0.1 : 0.05));
      const players = Array.from({ length: nPlayers }, () => pick(FIRST));
      const sStart = staffFor(start);
      const playMinutes = (end - start - (pause ? pause[1] - pause[0] : 0)) / MIN;
      plans.push({
        _id: new Types.ObjectId(),
        pricing,
        games: pricing === "per_game" ? sampleGames(table, playMinutes) : [],
        start,
        end,
        segments,
        linked: chance(0.72),
        walkInName: chance(0.4) ? pick(FIRST) : undefined,
        players: Array.from(new Set(players)),
        items,
        staffStart: sStart,
        staffEnd: chance(0.8) ? sStart : staffFor(end),
      });
    }
  }

  // A handful of games voided right after starting (wrong table, double tap).
  const voidable = plans.filter((p) => p.segments.length === 1);
  for (let i = 0; i < 9; i++) {
    const p = pick(voidable);
    if (p.voidReason) continue;
    p.voidReason = pick(["Started on the wrong table", "Customer left before playing", "Started twice by mistake", "Table light fault — moved to another club table"]);
    p.end = p.start + int(2, 6) * MIN;
    p.segments = [{ table: p.segments[0].table, start: p.start, end: p.end }];
    p.items = [];
    p.games = [];
    p.linked = false;
  }

  // Assign customers: one-timers get exactly one linked game, the rest go to regulars/occasional.
  plans.sort((a, b) => a.start - b.start);
  const linked = plans.filter((p) => p.linked && !p.voidReason);
  const onceCustomers = customers.map((c, i) => ({ c, i })).filter((x) => x.c.tier === "once");
  const shuffled = [...linked].sort(() => rand() - 0.5);
  onceCustomers.forEach((x, k) => {
    if (shuffled[k]) shuffled[k].customer = x.i;
  });
  const custBusy = new Map<number, [number, number][]>();
  const busyFor = (i: number) => custBusy.get(i) ?? [];
  const hold = (i: number, a: number, b: number) => custBusy.set(i, [...busyFor(i), [a, b]]);
  for (const l of [...live.inUse, live.moved, live.paused]) {
    if (l.customer !== undefined) hold(l.customer, now - l.startAgo * MIN, now + 3 * 3_600_000);
  }
  for (const p of linked) if (p.customer !== undefined) hold(p.customer, p.start, p.end);
  const pool = customers.map((c, i) => ({ c, i })).filter((x) => x.c.weight > 0);
  for (const p of linked) {
    if (p.customer !== undefined) continue;
    for (let attempt = 0; attempt < 8 && p.customer === undefined; attempt++) {
      const i = weighted(pool, (x) => x.c.weight).i;
      if (!busyFor(i).some(([a, b]) => p.start < b + 15 * MIN && p.end + 15 * MIN > a)) {
        p.customer = i;
        hold(i, p.start, p.end);
      }
    }
    if (p.customer === undefined) p.linked = false;
  }

  // ── Build sessions with the real billing rules ─────────────────
  const sessionDocs: Record<string, unknown>[] = [];
  const txns: Record<string, unknown>[] = [];
  const completed = plans.filter((p) => !p.voidReason).sort((a, b) => a.end - b.end);
  // Continue numbering after the highest receipt still on file, so re-running
  // the seed doesn't leave ever-growing gaps.
  const highest = await Session.findOne({ receiptNo: { $gt: 0 } }).sort({ receiptNo: -1 }).select("receiptNo").lean();
  const firstReceipt = (highest?.receiptNo ?? 0) + 1;
  await Counter.updateOne({ _id: "receipt" }, { $set: { seq: firstReceipt + completed.length - 1 } }, { upsert: true });
  let receipt = firstReceipt;

  // Credit ledger, built in time order. Repayments are scheduled when credit
  // is given and applied just before any later bill, so limits hold.
  const creditTxns: Record<string, unknown>[] = [];
  const pending: { at: number; c: (typeof customers)[number]; full: boolean; by: number }[] = [];
  const creditEntry = (c: (typeof customers)[number], type: string, amount: number, at: number, extra: Record<string, unknown>) => {
    c.debt += amount;
    creditTxns.push({ _id: new Types.ObjectId(), customer: c._id, type, amount, debtAfter: c.debt, demo: true, createdAt: new Date(at), updatedAt: new Date(at), __v: 0, ...extra });
  };
  const flush = (until: number) => {
    pending.sort((a, b) => a.at - b.at);
    while (pending.length && pending[0].at <= until) {
      const r = pending.shift()!;
      if (r.c.debt <= 0) continue;
      const amount = r.full ? r.c.debt : Math.min(r.c.debt, Math.max(100, Math.round((r.c.debt * between(0.3, 0.7)) / 100) * 100));
      creditEntry(r.c, "payment", -amount, r.at, {
        method: weighted(["cash", "wallet", "bank_transfer"] as const, (x) => ({ cash: 0.6, wallet: 0.3, bank_transfer: 0.1 })[x]),
        by: staffIds[r.by],
        note: r.full ? "Cleared in full" : "Part payment",
      });
    }
  };
  const giveCredit = (c: (typeof customers)[number], amount: number, p: Plan, receiptNo: number) => {
    creditEntry(c, "charge", amount, p.end, { session: p._id, receiptNo, by: staffIds[p.staffEnd], note: `Receipt R-${String(receiptNo).padStart(6, "0")}` });
    const stopsPaying = c.creditTier === "overdue" && p.end > now - 80 * 86_400_000;
    if (!stopsPaying) {
      pending.push({ at: p.end + int(2, 18) * 86_400_000 + int(-4, 4) * 3_600_000, c, full: chance(0.72), by: chance(0.7) ? 2 : 1 });
    }
  };
  let creditVoided = 0;
  let splitCount = 0;

  for (const p of [...plans].sort((a, b) => a.end - b.end)) {
    flush(p.end);
    const c = p.customer !== undefined ? customers[p.customer] : null;
    const games = p.games.map((x) => ({ gameType: gameIds[x.g], name: GAME_TYPES[x.g].name, unit: GAME_TYPES[x.g].unit, price: GAME_TYPES[x.g].price, count: x.count }));
    const segs = p.segments.map((g) => ({ table: tableIds[g.table], tableName: TABLES[g.table].name, rate: TABLES[g.table].hourlyRate, start: new Date(g.start), end: new Date(g.end) }));
    const items = p.items.map((i) => ({ product: productIds[i.p], name: PRODUCTS[i.p].name, unitPrice: PRODUCTS[i.p].price, qty: i.qty }));
    const base = {
      _id: p._id,
      table: segs[segs.length - 1].table,
      tableName: segs[segs.length - 1].tableName,
      customer: c?._id ?? null,
      customerName: c?.name ?? p.walkInName,
      players: p.players,
      pricing: p.pricing,
      games,
      items,
      startedAt: new Date(p.start),
      endedAt: new Date(p.end),
      startedBy: staffIds[p.staffStart],
      demo: true,
      createdAt: new Date(p.start),
      __v: 0,
    };

    if (p.voidReason) {
      sessionDocs.push({ ...base, status: "void", segments: segs, voidReason: p.voidReason, voidedBy: staffIds[1], voidedAt: new Date(p.end), updatedAt: new Date(p.end) });
      continue;
    }

    let discount: (DiscountInput & { reason: string }) | null = null;
    if (c && c.membership !== "none" && chance(0.85)) {
      discount = { kind: "percent", value: c.membership === "gold" ? 10 : 5, reason: `${c.membership === "gold" ? "Gold" : "Silver"} member` };
    } else if (chance(0.018)) {
      discount = pick([
        { kind: "amount", value: 100, reason: "Regular customer" } as const,
        { kind: "percent", value: 10, reason: "Cushion issue on table" } as const,
        { kind: "amount", value: 200, reason: "Waited for a table" } as const,
        { kind: "percent", value: 20, reason: "Owner's guest" } as const,
      ]);
    }
    const bill = computeBill({ segments: segs, at: p.end, minimumMinutes: MIN_MINUTES, pricing: p.pricing, games, items, discount });
    const thisReceipt = receipt;

    let method: PaymentMethod;
    const canCredit = (cu: typeof c, amount: number) => !!cu && cu.creditTier !== "none" && cu.creditLimit != null && cu.debt + amount <= cu.creditLimit;
    if (c && c.membership !== "none" && chance(0.4)) method = "account";
    else if (c && c.creditTier !== "none" && chance(c.creditTier === "overdue" ? 0.4 : 0.22) && canCredit(c, bill.total)) method = "credit";
    else method = weighted(["cash", "wallet", "card", "bank_transfer"] as const, (x) => ({ cash: 0.58, wallet: 0.22, card: 0.13, bank_transfer: 0.07 })[x]);

    // A few bills are split between the players.
    let payments: Record<string, unknown>[] = [
      { amount: bill.total, method, customer: method === "account" || method === "credit" ? c!._id : null, customerName: method === "account" || method === "credit" ? c!.name : undefined },
    ];
    let splitMode: SplitMode | undefined;
    if (method !== "account" && method !== "credit" && p.players.length >= 2 && bill.total >= 300 && chance(0.028)) {
      const n = p.players.length;
      const mode: SplitMode = n >= 3 && chance(0.25) ? "teams" : chance(0.3) ? "custom" : "equal";
      let amounts: number[];
      if (mode === "equal") amounts = splitEqual(bill.total, n);
      else if (mode === "teams") amounts = splitAmong(bill.total, n, [0, 1]);
      else {
        const first = Math.round((bill.total * between(0.3, 0.7)) / 50) * 50;
        amounts = [first, ...splitEqual(bill.total - first, n - 1)];
      }
      const labels = [...p.players];
      if (c) labels[0] = c.name;
      payments = amounts
        .map((amount, i) => {
          const credit = i === 0 && c && chance(0.5) && canCredit(c, amount);
          return {
            label: labels[i],
            amount,
            method: credit ? "credit" : weighted(["cash", "wallet", "card"] as const, (x) => ({ cash: 0.6, wallet: 0.3, card: 0.1 })[x]),
            customer: credit ? c!._id : null,
            customerName: credit ? c!.name : undefined,
          };
        })
        .filter((x) => x.amount > 0);
      if (payments.length > 1) {
        splitMode = mode;
        splitCount++;
      } else {
        payments = [{ ...payments[0], label: undefined }];
      }
    }
    for (const pay of payments) {
      if (pay.method === "credit" && c) giveCredit(c, pay.amount as number, p, thisReceipt);
    }

    if (method === "account" && c) {
      if (c.balance < bill.total) {
        const amount = [3000, 5000, 10000].find((a) => c.balance + a >= bill.total) ?? Math.ceil(bill.total / 1000) * 1000;
        c.balance += amount;
        const at = Math.max(c.lastTxn + MIN, p.start - int(1, 30) * MIN);
        c.lastTxn = at;
        txns.push({
          _id: new Types.ObjectId(),
          customer: c._id,
          type: "topup",
          amount,
          balanceAfter: c.balance,
          method: weighted(["cash", "wallet", "bank_transfer", "card"] as const, (x) => ({ cash: 0.5, wallet: 0.3, bank_transfer: 0.15, card: 0.05 })[x as TopupMethod]),
          by: staffIds[p.staffStart],
          demo: true,
          createdAt: new Date(at),
          updatedAt: new Date(at),
          __v: 0,
        });
      }
      c.balance -= bill.total;
      c.lastTxn = Math.max(c.lastTxn + MIN, p.end);
      txns.push({
        _id: new Types.ObjectId(),
        customer: c._id,
        type: "charge",
        amount: -bill.total,
        balanceAfter: c.balance,
        session: p._id,
        by: staffIds[p.staffEnd],
        note: `Receipt R-${String(receipt).padStart(6, "0")}`,
        demo: true,
        createdAt: new Date(p.end),
        updatedAt: new Date(p.end),
        __v: 0,
      });
    }

    if (c) {
      c.visits++;
      c.firstVisit = Math.min(c.firstVisit, p.start);
    }

    sessionDocs.push({
      ...base,
      status: "completed",
      segments: segs.map((g, i) => ({ ...g, amount: bill.segments[i].amount })),
      playedMinutes: Math.round(bill.playedMinutes * 100) / 100,
      timeCharge: bill.timeCharge,
      extrasTotal: bill.extrasTotal,
      discount,
      discountAmount: bill.discountAmount,
      total: bill.total,
      gamesTotal: bill.gamesTotal,
      paymentMethod: payments.length > 1 ? "split" : method,
      payments,
      ...(splitMode ? { splitMode } : {}),
      receiptNo: receipt++,
      endedBy: staffIds[p.staffEnd],
      updatedAt: new Date(p.end),
    });

    // One recent credit bill was voided afterwards (wrong customer) — its credit is reversed.
    const doc = sessionDocs[sessionDocs.length - 1];
    if (!creditVoided && method === "credit" && c && p.end > now - 20 * 86_400_000 && p.end < now - 2 * 86_400_000) {
      creditVoided++;
      const voidAt = p.end + 40 * MIN;
      Object.assign(doc, { status: "void", voidReason: "Put on the wrong customer's credit", voidedBy: staffIds[1], voidedAt: new Date(voidAt) });
      c.visits--;
      const off = Math.min(c.debt, bill.total);
      creditEntry(c, "reversal", -off, voidAt, { session: p._id, receiptNo: thisReceipt, by: staffIds[1], note: `Voided R-${String(thisReceipt).padStart(6, "0")}: Put on the wrong customer's credit` });
    }
  }
  flush(now - 30 * MIN);

  // Payment receipt numbers, in time order, continuing after any real ones.
  const highestPay = await CreditTxn.findOne({ paymentNo: { $gt: 0 } }).sort({ paymentNo: -1 }).select("paymentNo").lean();
  let paymentNo = (highestPay?.paymentNo ?? 0) + 1;
  const repayments = creditTxns.filter((t) => t.type === "payment").sort((a, b) => +(a.createdAt as Date) - +(b.createdAt as Date));
  for (const t of repayments) t.paymentNo = paymentNo++;
  await Counter.updateOne({ _id: "payment" }, { $set: { seq: paymentNo - 1 } }, { upsert: true });

  // A few members topped up ahead without spending it all yet.
  for (const c of customers.filter((x) => x.membership !== "none").slice(0, 8)) {
    if (!chance(0.6)) continue;
    const amount = pick([2000, 3000, 5000]);
    c.balance += amount;
    const at = Math.min(now - 30 * MIN, Math.max(c.lastTxn + 3_600_000, now - int(1, 6) * 86_400_000));
    c.lastTxn = at;
    txns.push({
      _id: new Types.ObjectId(),
      customer: c._id,
      type: "topup",
      amount,
      balanceAfter: c.balance,
      method: pick(["cash", "wallet"] as const),
      by: staffIds[2],
      note: "Advance for next visits",
      demo: true,
      createdAt: new Date(at),
      updatedAt: new Date(at),
      __v: 0,
    });
  }

  // ── Live sessions ──────────────────────────────────────────────
  const liveDoc = (o: {
    status: "active" | "paused";
    segments: { table: number; start: number; end: number | null }[];
    customer?: number;
    walkIn?: string;
    players: string[];
    items: { p: number; qty: number }[];
    games?: { g: number; count: number }[];
  }) => {
    const c = o.customer !== undefined ? customers[o.customer] : null;
    const last = o.segments[o.segments.length - 1];
    if (c) c.firstVisit = Math.min(c.firstVisit, o.segments[0].start);
    return {
      _id: new Types.ObjectId(),
      status: o.status,
      open: true,
      table: tableIds[last.table],
      tableName: TABLES[last.table].name,
      customer: c?._id ?? null,
      customerName: c?.name ?? o.walkIn,
      players: o.players,
      pricing: o.games ? "per_game" : "hourly",
      games: (o.games ?? []).map((x) => ({ gameType: gameIds[x.g], name: GAME_TYPES[x.g].name, unit: GAME_TYPES[x.g].unit, price: GAME_TYPES[x.g].price, count: x.count })),
      segments: o.segments.map((g) => ({ table: tableIds[g.table], tableName: TABLES[g.table].name, rate: TABLES[g.table].hourlyRate, start: new Date(g.start), end: g.end ? new Date(g.end) : null })),
      items: o.items.map((i) => ({ product: productIds[i.p], name: PRODUCTS[i.p].name, unitPrice: PRODUCTS[i.p].price, qty: i.qty })),
      startedAt: new Date(o.segments[0].start),
      startedBy: staffIds[2],
      demo: true,
      createdAt: new Date(o.segments[0].start),
      updatedAt: new Date(now),
      __v: 0,
    };
  };
  for (const l of live.inUse) {
    sessionDocs.push(
      liveDoc({ status: "active", segments: [{ table: l.table, start: now - l.startAgo * MIN, end: null }], customer: l.customer, walkIn: l.walkIn, players: l.players, items: l.items, games: "games" in l ? l.games : undefined }),
    );
  }
  const mv = live.moved;
  sessionDocs.push(
    liveDoc({
      status: "active",
      segments: [
        { table: mv.from, start: now - mv.startAgo * MIN, end: now - mv.movedAgo * MIN },
        { table: mv.to, start: now - mv.movedAgo * MIN, end: null },
      ],
      customer: mv.customer,
      players: mv.players,
      items: mv.items,
    }),
  );
  const pz = live.paused;
  sessionDocs.push(
    liveDoc({ status: "paused", segments: [{ table: pz.table, start: now - pz.startAgo * MIN, end: now - pz.pausedAgo * MIN }], customer: pz.customer, players: pz.players, items: pz.items, games: pz.games }),
  );
  tableDocs[live.reserved.table].reservation = {
    name: live.reserved.name,
    phone: live.reserved.phone,
    at: new Date(Math.ceil((now + live.reserved.inMin * MIN) / (5 * MIN)) * 5 * MIN),
    note: live.reserved.note,
  };

  // ── Write everything ───────────────────────────────────────────
  await Table.collection.insertMany(tableDocs);
  await Customer.collection.insertMany(
    customers.map((c) => {
      const joined = Number.isFinite(c.firstVisit)
        ? c.firstVisit - (c.tier === "regular" ? int(20, 300) : int(0, 2)) * 86_400_000 - int(0, 600) * MIN
        : now - int(2, 60) * 86_400_000;
      return {
        _id: c._id,
        name: c.name,
        phone: c.phone,
        ...(c.email ? { email: c.email } : {}),
        membership: c.membership,
        balance: c.balance,
        debt: c.debt,
        creditLimit: c.creditLimit,
        archived: false,
        ...(c.tier === "regular" && chance(0.3) ? { notes: pick(["Prefers Table 7", "Plays league on Thursdays", "Likes doodh patti, less sugar", "Brings own cue"]) } : {}),
        demo: true,
        createdAt: new Date(joined),
        updatedAt: new Date(now),
        __v: 0,
      };
    }),
  );
  for (let i = 0; i < sessionDocs.length; i += 1000) await Session.collection.insertMany(sessionDocs.slice(i, i + 1000));
  if (txns.length) await BalanceTxn.collection.insertMany(txns);
  if (creditTxns.length) await CreditTxn.collection.insertMany(creditTxns);

  // ── Report ─────────────────────────────────────────────────────
  const done = sessionDocs.filter((s) => s.status === "completed");
  const revenue = done.reduce((a, s) => a + (s.total as number), 0);
  console.log(`
Demo data created (${firstKey} → ${todayKey}, club time):
  tables      ${tableDocs.length}  (4 in use, 1 moved & in use, 1 paused, 1 reserved, rest free)
  customers   ${customers.length}  (${customers.filter((c) => c.visits >= 10).length} with 10+ visits, ${customers.filter((c) => c.visits === 1).length} one-time, ${customers.filter((c) => c.visits === 0).length} not yet played)
  sessions    ${done.length} completed, ${sessionDocs.filter((s) => s.status === "void").length} voided, ${sessionDocs.filter((s) => s.open).length} live
  revenue     Rs ${revenue.toLocaleString("en-PK")}
  per-game    ${done.filter((x) => x.pricing === "per_game").length} sessions, ${done.reduce((a, x) => a + ((x.games as { count: number }[]) ?? []).reduce((b, g) => b + g.count, 0), 0)} frames/games counted
  split bills ${splitCount}
  credit      ${customers.filter((c) => c.debt > 0).length} customers owe Rs ${customers.reduce((a, c) => a + c.debt, 0).toLocaleString("en-PK")}; ${customers.filter((c) => c.creditLimit != null).length} have a credit limit; ${creditTxns.filter((t) => t.type === "payment").length} repayments
  products    ${PRODUCTS.length}
  balance txns ${txns.length}

Demo logins:
${STAFF.map((s) => `  ${s.role.padEnd(8)} ${s.email.padEnd(20)} ${s.password}`).join("\n")}
`);
}

main()
  .catch((err) => {
    console.error("Seed failed:", err instanceof Error ? err.message : err);
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());
