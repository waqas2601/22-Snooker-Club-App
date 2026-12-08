import { z } from "zod";
import { route, parseBody, ok } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { getSettings } from "@/lib/settings";
import { Settings } from "@/models";
import { TIMEZONES } from "@/lib/constants";

export const dynamic = "force-dynamic";

const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "must be a time like 14:00");
const pct = z.coerce.number().min(0, "cannot be negative").max(100, "cannot be over 100");

const schema = z.object({
  clubName: z.string().trim().min(2, "is required").max(80),
  address: z.string().trim().max(200).default(""),
  phone: z.string().trim().max(30).default(""),
  timezone: z.enum(TIMEZONES),
  dayStartHour: z.coerce.number().int().min(0).max(12),
  defaultHourlyRate: z.coerce.number().int("must be whole rupees").min(0).max(100000),
  minimumMinutes: z.coerce.number().int().min(0).max(120),
  staffMaxDiscountPercent: pct,
  memberDiscountPercent: z.object({ silver: pct, gold: pct }),
  openingHours: z
    .array(z.object({ day: z.number().int().min(0).max(6), open: hhmm, close: hhmm, closed: z.boolean() }))
    .length(7)
    .refine((a) => new Set(a.map((d) => d.day)).size === 7, "needs one entry per weekday")
    .refine((a) => a.every((d) => d.closed || d.open !== d.close), "opening and closing time can't be the same"),
  receiptFooter: z.string().trim().max(200).default(""),
  creditOverdueDays: z.coerce.number().int("must be whole days").min(1, "must be at least 1 day").max(365, "can be at most 365 days"),
});

export const GET = route(async () => {
  await requireUser();
  return ok({ settings: await getSettings() });
});

export const PUT = route(async (req) => {
  await requireUser("owner");
  const data = await parseBody(req, schema);
  await Settings.findOneAndUpdate({ key: "club" }, { $set: data }, { upsert: true, runValidators: true });
  return ok({ settings: await getSettings() });
});
