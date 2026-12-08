// ================================================================
// MONGOOSE MODELS
// Every collection carries an optional `demo: true` flag so the demo seed
// script can remove exactly what it created and nothing else.
// Money is stored as whole rupees (PKR has no subunit in day-to-day use).
// ================================================================

import mongoose, { Schema, type InferSchemaType, type Types } from "mongoose";
import {
  MEMBERSHIPS,
  PAYMENT_METHODS,
  PRODUCT_CATEGORIES,
  ROLES,
  SESSION_PRICING,
  SESSION_STATUSES,
  TABLE_PRICING,
  TIMEZONES,
  TOPUP_METHODS,
} from "../lib/constants";

// Reuse a compiled model across dev hot reloads, keeping Mongoose's inferred types.

const demo = { type: Boolean, default: undefined, index: { sparse: true } };

// ── Users (staff accounts) ───────────────────────────────────────
const userSchema = new Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 80 },
    email: { type: String, required: true, trim: true, lowercase: true, unique: true, maxlength: 120 },
    passwordHash: { type: String, required: true, select: false },
    role: { type: String, enum: ROLES, required: true, default: "staff" },
    active: { type: Boolean, default: true },
    /** Bumped on password change / deactivation to invalidate existing logins. */
    tokenVersion: { type: Number, default: 0 },
    lastLoginAt: { type: Date },
    demo,
  },
  { timestamps: true },
);
export type UserDoc = InferSchemaType<typeof userSchema> & { _id: Types.ObjectId };
const makeUser = () => mongoose.model("User", userSchema);
export const User = (mongoose.models.User as ReturnType<typeof makeUser>) ?? makeUser();

// ── Club settings (a single document, key = "club") ──────────────
const hoursSchema = new Schema(
  {
    day: { type: Number, min: 0, max: 6, required: true }, // 0 = Sunday
    open: { type: String, default: "12:00" },
    close: { type: String, default: "02:00" }, // earlier than open = after midnight
    closed: { type: Boolean, default: false },
  },
  { _id: false },
);

const settingsSchema = new Schema(
  {
    key: { type: String, default: "club", unique: true },
    clubName: { type: String, default: "My Snooker Club", trim: true, maxlength: 80 },
    address: { type: String, default: "", trim: true, maxlength: 200 },
    phone: { type: String, default: "", trim: true, maxlength: 30 },
    currency: { type: String, default: "PKR" },
    timezone: { type: String, enum: TIMEZONES, default: "Asia/Karachi" },
    dayStartHour: { type: Number, min: 0, max: 12, default: 6 },
    defaultHourlyRate: { type: Number, min: 0, default: 500 },
    minimumMinutes: { type: Number, min: 0, max: 120, default: 15 },
    staffMaxDiscountPercent: { type: Number, min: 0, max: 100, default: 10 },
    memberDiscountPercent: {
      silver: { type: Number, min: 0, max: 100, default: 5 },
      gold: { type: Number, min: 0, max: 100, default: 10 },
    },
    openingHours: { type: [hoursSchema], default: undefined },
    receiptFooter: { type: String, default: "Thank you for playing with us!", maxlength: 200 },
    /** Unpaid credit older than this many days is flagged as overdue. */
    creditOverdueDays: { type: Number, min: 1, max: 365, default: 30 },
    demo,
  },
  { timestamps: true },
);
export type SettingsDoc = InferSchemaType<typeof settingsSchema>;
const makeSettings = () => mongoose.model("Settings", settingsSchema);
export const Settings = (mongoose.models.Settings as ReturnType<typeof makeSettings>) ?? makeSettings();

// ── Tables ───────────────────────────────────────────────────────
const reservationSchema = new Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 80 },
    phone: { type: String, trim: true, maxlength: 30 },
    at: { type: Date, required: true },
    note: { type: String, trim: true, maxlength: 200 },
    customer: { type: Schema.Types.ObjectId, ref: "Customer" },
  },
  { _id: false },
);

const tableSchema = new Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 40 },
    kind: { type: String, enum: ["snooker", "pool"], default: "snooker" },
    hourlyRate: { type: Number, required: true, min: 0, max: 100000 },
    /** hourly = timed, per_game = frames counted, both = staff choose at start. */
    pricing: { type: String, enum: TABLE_PRICING, default: "hourly" },
    /** Game type shown on the card ("Rs 150/frame") for per-game tables. */
    defaultGameType: { type: Schema.Types.ObjectId, ref: "GameType", default: null },
    position: { type: Number, default: 0 },
    archived: { type: Boolean, default: false },
    reservation: { type: reservationSchema, default: null },
    demo,
  },
  { timestamps: true },
);
tableSchema.index({ name: 1 }, { unique: true, partialFilterExpression: { archived: false } });
export type TableDoc = InferSchemaType<typeof tableSchema> & { _id: Types.ObjectId };
const makeTable = () => mongoose.model("Table", tableSchema);
export const Table = (mongoose.models.Table as ReturnType<typeof makeTable>) ?? makeTable();

// ── Customers ────────────────────────────────────────────────────
const customerSchema = new Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 80 },
    phone: { type: String, trim: true, maxlength: 20 },
    email: { type: String, trim: true, lowercase: true, maxlength: 120 },
    membership: { type: String, enum: MEMBERSHIPS, default: "none" },
    balance: { type: Number, default: 0 }, // prepaid money the club holds for them
    /** Unpaid credit (udhaar) the customer owes the club. Never negative. */
    debt: { type: Number, default: 0, min: 0 },
    /** Most they may owe. null = no limit set (only managers/owner can give credit then). */
    creditLimit: { type: Number, default: null, min: 0 },
    notes: { type: String, trim: true, maxlength: 500 },
    archived: { type: Boolean, default: false },
    demo,
  },
  { timestamps: true },
);
customerSchema.index(
  { phone: 1 },
  { unique: true, partialFilterExpression: { archived: false, phone: { $type: "string" } } },
);
customerSchema.index({ name: 1 });
export type CustomerDoc = InferSchemaType<typeof customerSchema> & { _id: Types.ObjectId };
const makeCustomer = () => mongoose.model("Customer", customerSchema);
export const Customer = (mongoose.models.Customer as ReturnType<typeof makeCustomer>) ?? makeCustomer();

// ── Products (canteen) ───────────────────────────────────────────
const productSchema = new Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 60 },
    category: { type: String, enum: PRODUCT_CATEGORIES, default: "drink" },
    price: { type: Number, required: true, min: 0, max: 100000 },
    active: { type: Boolean, default: true },
    demo,
  },
  { timestamps: true },
);
export type ProductDoc = InferSchemaType<typeof productSchema> & { _id: Types.ObjectId };
const makeProduct = () => mongoose.model("Product", productSchema);
export const Product = (mongoose.models.Product as ReturnType<typeof makeProduct>) ?? makeProduct();

// ── Game types (per-frame / per-game pricing) ────────────────────
const gameTypeSchema = new Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 40 },
    /** Word used on cards and receipts: "Rs 150/frame". */
    unit: { type: String, trim: true, maxlength: 20, default: "frame" },
    price: { type: Number, required: true, min: 1, max: 100000 },
    active: { type: Boolean, default: true },
    position: { type: Number, default: 0 },
    demo,
  },
  { timestamps: true },
);
const makeGameType = () => mongoose.model("GameType", gameTypeSchema);
export const GameType = (mongoose.models.GameType as ReturnType<typeof makeGameType>) ?? makeGameType();

// ── Sessions (a game on a table, from start to payment) ──────────
const segmentSchema = new Schema(
  {
    table: { type: Schema.Types.ObjectId, ref: "Table", required: true },
    tableName: { type: String, required: true },
    rate: { type: Number, required: true },
    start: { type: Date, required: true },
    end: { type: Date, default: null },
    amount: { type: Number }, // set at checkout
  },
  { _id: false },
);

const itemSchema = new Schema(
  {
    product: { type: Schema.Types.ObjectId, ref: "Product" },
    name: { type: String, required: true },
    unitPrice: { type: Number, required: true, min: 0 },
    qty: { type: Number, required: true, min: 1, max: 99 },
  },
  { _id: false },
);

/** Frames counted on a per-game session, priced when first added. */
const gameLineSchema = new Schema(
  {
    gameType: { type: Schema.Types.ObjectId, ref: "GameType", required: true },
    name: { type: String, required: true },
    unit: { type: String, default: "frame" },
    price: { type: Number, required: true, min: 0 },
    count: { type: Number, required: true, min: 0, max: 999 },
  },
  { _id: false },
);

/** One share of a bill and how it was paid. A normal bill has one. */
const paymentSchema = new Schema(
  {
    label: { type: String, trim: true, maxlength: 80 },
    amount: { type: Number, required: true, min: 0 },
    method: { type: String, enum: PAYMENT_METHODS, required: true },
    customer: { type: Schema.Types.ObjectId, ref: "Customer", default: null },
    customerName: { type: String, trim: true, maxlength: 80 },
  },
  { _id: false },
);

const sessionSchema = new Schema(
  {
    status: { type: String, enum: SESSION_STATUSES, required: true, default: "active" },
    /** true while active or paused; removed at checkout. Backs the one-session-per-table index. */
    open: { type: Boolean },
    table: { type: Schema.Types.ObjectId, ref: "Table", required: true },
    tableName: { type: String, required: true },
    customer: { type: Schema.Types.ObjectId, ref: "Customer", default: null },
    customerName: { type: String, trim: true, maxlength: 80 },
    players: { type: [String], default: [] },
    pricing: { type: String, enum: SESSION_PRICING, default: "hourly" },
    games: { type: [gameLineSchema], default: [] },
    segments: { type: [segmentSchema], default: [] },
    items: { type: [itemSchema], default: [] },
    startedAt: { type: Date, required: true },
    endedAt: { type: Date },
    playedMinutes: { type: Number },
    timeCharge: { type: Number },
    gamesTotal: { type: Number },
    extrasTotal: { type: Number },
    discount: {
      type: new Schema(
        {
          kind: { type: String, enum: ["percent", "amount"], required: true },
          value: { type: Number, required: true, min: 0 },
          reason: { type: String, trim: true, maxlength: 120 },
        },
        { _id: false },
      ),
      default: null,
    },
    discountAmount: { type: Number },
    total: { type: Number },
    /** The single method, or "split" when the bill was shared. */
    paymentMethod: { type: String, enum: [...PAYMENT_METHODS, "split"] },
    payments: { type: [paymentSchema], default: undefined },
    splitMode: { type: String, enum: ["equal", "loser", "teams", "custom"] },
    receiptNo: { type: Number },
    notes: { type: String, trim: true, maxlength: 300 },
    startedBy: { type: Schema.Types.ObjectId, ref: "User" },
    endedBy: { type: Schema.Types.ObjectId, ref: "User" },
    voidReason: { type: String, trim: true, maxlength: 200 },
    voidedBy: { type: Schema.Types.ObjectId, ref: "User" },
    voidedAt: { type: Date },
    demo,
  },
  { timestamps: true, optimisticConcurrency: true },
);
sessionSchema.index({ table: 1 }, { unique: true, partialFilterExpression: { open: true } });
sessionSchema.index({ status: 1, endedAt: -1 });
sessionSchema.index({ customer: 1, endedAt: -1 });
sessionSchema.index({ "payments.customer": 1 });
sessionSchema.index({ receiptNo: 1 }, { unique: true, partialFilterExpression: { receiptNo: { $type: "number" } } });
export type SessionDoc = InferSchemaType<typeof sessionSchema> & { _id: Types.ObjectId };
const makeSession = () => mongoose.model("Session", sessionSchema);
export const Session = (mongoose.models.Session as ReturnType<typeof makeSession>) ?? makeSession();

// ── Prepaid balance ledger ───────────────────────────────────────
const balanceTxnSchema = new Schema(
  {
    customer: { type: Schema.Types.ObjectId, ref: "Customer", required: true, index: true },
    type: { type: String, enum: ["topup", "charge", "refund", "adjustment"], required: true },
    amount: { type: Number, required: true }, // signed: + adds to balance, − takes from it
    balanceAfter: { type: Number, required: true },
    method: { type: String, enum: TOPUP_METHODS },
    session: { type: Schema.Types.ObjectId, ref: "Session" },
    note: { type: String, trim: true, maxlength: 200 },
    by: { type: Schema.Types.ObjectId, ref: "User" },
    demo,
  },
  { timestamps: true },
);
balanceTxnSchema.index({ type: 1, createdAt: -1 });
const makeBalanceTxn = () => mongoose.model("BalanceTxn", balanceTxnSchema);
export const BalanceTxn = (mongoose.models.BalanceTxn as ReturnType<typeof makeBalanceTxn>) ?? makeBalanceTxn();

// ── Credit (udhaar) ledger ───────────────────────────────────────
const creditTxnSchema = new Schema(
  {
    customer: { type: Schema.Types.ObjectId, ref: "Customer", required: true, index: true },
    /** charge = bill put on credit, payment = money received, reversal = voided bill, adjustment = write-off/correction */
    type: { type: String, enum: ["charge", "payment", "reversal", "adjustment"], required: true },
    amount: { type: Number, required: true }, // signed: + adds to what they owe, − reduces it
    debtAfter: { type: Number, required: true },
    method: { type: String, enum: TOPUP_METHODS },
    session: { type: Schema.Types.ObjectId, ref: "Session" },
    receiptNo: { type: Number }, // bill receipt for charges/reversals
    paymentNo: { type: Number }, // payment receipt for repayments
    note: { type: String, trim: true, maxlength: 200 },
    by: { type: Schema.Types.ObjectId, ref: "User" },
    demo,
  },
  { timestamps: true },
);
creditTxnSchema.index({ type: 1, createdAt: -1 });
creditTxnSchema.index({ paymentNo: 1 }, { unique: true, partialFilterExpression: { paymentNo: { $type: "number" } } });
const makeCreditTxn = () => mongoose.model("CreditTxn", creditTxnSchema);
export const CreditTxn = (mongoose.models.CreditTxn as ReturnType<typeof makeCreditTxn>) ?? makeCreditTxn();

// ── Counters (receipt numbers) ───────────────────────────────────
const counterSchema = new Schema({ _id: { type: String }, seq: { type: Number, default: 0 } });
const makeCounter = () => mongoose.model("Counter", counterSchema);
export const Counter = (mongoose.models.Counter as ReturnType<typeof makeCounter>) ?? makeCounter();

export async function nextSequence(name: string, by = 1): Promise<number> {
  const doc = await Counter.findOneAndUpdate(
    { _id: name },
    { $inc: { seq: by } },
    { upsert: true, returnDocument: "after" },
  ).lean<{ seq: number }>();
  return doc!.seq;
}
