import "server-only";
import { isValidObjectId, Types } from "mongoose";
import { PAYMENT_METHODS, SESSION_PRICING } from "./constants";
import { ApiError } from "./errors";
import { businessRange, isDayKey } from "./time";
import type { ClubSettings } from "./settings";

/** Builds the MongoDB filter for the history page and CSV export from URL params. */
export function sessionFilter(params: URLSearchParams, settings: ClubSettings) {
  const filter: Record<string, unknown> = {};
  const and: Record<string, unknown>[] = [];
  const status = params.get("status") ?? "completed";
  if (status === "completed" || status === "void") filter.status = status;
  else if (status === "all") filter.status = { $in: ["completed", "void"] };
  else throw new ApiError(400, "Unknown status filter.");

  const from = params.get("from");
  const to = params.get("to");
  if (from || to) {
    if ((from && !isDayKey(from)) || (to && !isDayKey(to))) throw new ApiError(400, "Dates must look like 2026-01-31.");
    if (from && to && from > to) throw new ApiError(400, "The start date is after the end date.");
    const range = businessRange(from ?? "2000-01-01", to ?? "2999-12-31", settings.timezone, settings.dayStartHour);
    filter.endedAt = { $gte: range.start, $lt: range.end };
  }

  const table = params.get("table");
  if (table) {
    if (!isValidObjectId(table)) throw new ApiError(400, "Unknown table.");
    // A game counts for a table if any part of it was played there.
    filter["segments.table"] = new Types.ObjectId(table);
  }

  const customer = params.get("customer");
  if (customer) {
    if (!isValidObjectId(customer)) throw new ApiError(400, "Unknown customer.");
    const cid = new Types.ObjectId(customer);
    and.push({ $or: [{ customer: cid }, { "payments.customer": cid }] });
  }

  const method = params.get("method");
  if (method) {
    if (!(PAYMENT_METHODS as readonly string[]).includes(method)) throw new ApiError(400, "Unknown payment method.");
    // A split bill matches if any of its shares used the method.
    and.push({ $or: [{ "payments.method": method }, { paymentMethod: method }] });
  }

  const pricing = params.get("pricing");
  if (pricing) {
    if (!(SESSION_PRICING as readonly string[]).includes(pricing)) throw new ApiError(400, "Unknown pricing filter.");
    filter.pricing = pricing === "hourly" ? { $ne: "per_game" } : "per_game";
  }
  if (params.get("split") === "1") filter.paymentMethod = "split";

  const q = params.get("q")?.trim();
  if (q) {
    const receipt = q.replace(/^R-?/i, "");
    const or: Record<string, unknown>[] = [
      { customerName: { $regex: escapeRegex(q), $options: "i" } },
      { players: { $regex: escapeRegex(q), $options: "i" } },
      { "payments.label": { $regex: escapeRegex(q), $options: "i" } },
      { "payments.customerName": { $regex: escapeRegex(q), $options: "i" } },
    ];
    if (/^\d{1,9}$/.test(receipt)) or.push({ receiptNo: Number(receipt) });
    and.push({ $or: or });
  }
  if (and.length) filter.$and = and;
  return filter;
}

export function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").slice(0, 80);
}
