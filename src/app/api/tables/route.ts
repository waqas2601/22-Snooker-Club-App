import { z } from "zod";
import { route, parseBody, ok, zMoney } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { Table } from "@/models";
import { getFloor } from "@/lib/floor";
import { checkTablePricing } from "@/lib/tablePricing";
import { TABLE_PRICING } from "@/lib/constants";

export const dynamic = "force-dynamic";

const tableSchema = z.object({
  name: z.string().trim().min(1, "is required").max(40, "is too long"),
  kind: z.enum(["snooker", "pool"]),
  hourlyRate: zMoney,
  pricing: z.enum(TABLE_PRICING).default("hourly"),
  defaultGameType: z.string().nullable().optional(),
});

/** The live floor: every table with its current state and open session. */
export const GET = route(async () => {
  await requireUser();
  return ok(await getFloor());
});

export const POST = route(async (req) => {
  await requireUser("manager");
  const data = await parseBody(req, tableSchema);
  data.defaultGameType = await checkTablePricing(data.pricing, data.hourlyRate, data.defaultGameType);
  const last = await Table.findOne({ archived: false }).sort({ position: -1 }).select("position").lean<{ position: number }>();
  const table = await Table.create({ ...data, position: (last?.position ?? 0) + 1 });
  return ok({ table: { id: String(table._id), name: table.name } }, { status: 201 });
});
