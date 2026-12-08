import { z } from "zod";
import { route, ok, objectId, zMoney, zPhone } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { ApiError } from "@/lib/errors";
import { Session, Table } from "@/models";
import { checkTablePricing } from "@/lib/tablePricing";
import { TABLE_PRICING } from "@/lib/constants";

export const dynamic = "force-dynamic";

const patchSchema = z.object({
  name: z.string().trim().min(1, "is required").max(40, "is too long").optional(),
  kind: z.enum(["snooker", "pool"]).optional(),
  hourlyRate: zMoney.optional(),
  pricing: z.enum(TABLE_PRICING).optional(),
  defaultGameType: z.string().nullable().optional(),
  position: z.number().int().min(0).max(1000).optional(),
});

const reserveSchema = z.object({
  reservation: z
    .object({
      name: z.string().trim().min(1, "is required").max(80),
      phone: zPhone.optional().default(""),
      at: z.coerce.date({ message: "must be a valid date and time" }),
      note: z.string().trim().max(200).optional().default(""),
    })
    .nullable(),
});

// PATCH edits a table (manager+) or sets/clears its reservation (any staff).
export const PATCH = route(async (req, { params }) => {
  const id = objectId(params.id, "Table");
  const body = await req.json().catch(() => {
    throw new ApiError(400, "Request body must be valid JSON.");
  });

  if (body && typeof body === "object" && "reservation" in body) {
    await requireUser("staff");
    const { reservation } = reserveSchema.parse(body);
    if (reservation && reservation.at.getTime() < Date.now() - 60 * 60 * 1000) {
      throw new ApiError(400, "Reservation time is in the past.");
    }
    const table = await Table.findOneAndUpdate(
      { _id: id, archived: false },
      { $set: { reservation } },
      { returnDocument: "after" },
    );
    if (!table) throw new ApiError(404, "Table not found.");
    return ok({ ok: true });
  }

  await requireUser("manager");
  const data = patchSchema.parse(body);
  const current = await Table.findOne({ _id: id, archived: false });
  if (!current) throw new ApiError(404, "Table not found.");
  const pricing = data.pricing ?? current.pricing ?? "hourly";
  data.defaultGameType = await checkTablePricing(
    pricing,
    data.hourlyRate ?? current.hourlyRate,
    data.defaultGameType !== undefined ? data.defaultGameType : current.defaultGameType ? String(current.defaultGameType) : null,
  );
  // A running game keeps its pricing; it just can't be moved onto a table that no longer offers it.
  const table = await Table.findOneAndUpdate({ _id: id, archived: false }, { $set: data }, { returnDocument: "after", runValidators: true });
  if (!table) throw new ApiError(404, "Table not found.");
  // A running game keeps the rate it started on; the new rate applies from the next start/resume.
  return ok({ ok: true });
});

// Tables with history are archived, not deleted, so old receipts stay intact.
export const DELETE = route(async (_req, { params }) => {
  await requireUser("manager");
  const id = objectId(params.id, "Table");
  if (await Session.exists({ table: id, open: true })) {
    throw new ApiError(409, "This table has a game in progress. Stop or move it first.");
  }
  const table = await Table.findOneAndUpdate({ _id: id, archived: false }, { $set: { archived: true, reservation: null } });
  if (!table) throw new ApiError(404, "Table not found.");
  return ok({ ok: true });
});
