import { z } from "zod";
import { route, parseBody, ok, zMoney } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { GameType } from "@/models";
import { listGameTypes } from "@/lib/floor";

export const dynamic = "force-dynamic";

const schema = z.object({
  name: z.string().trim().min(1, "is required").max(40, "is too long"),
  unit: z.string().trim().min(1, "is required").max(20, "is too long").default("frame"),
  price: zMoney.refine((v) => v > 0, "must be more than zero"),
  active: z.boolean().optional().default(true),
});

export const GET = route(async (req) => {
  await requireUser();
  return ok({ gameTypes: await listGameTypes(req.nextUrl.searchParams.get("all") === "1") });
});

export const POST = route(async (req) => {
  await requireUser("manager");
  const data = await parseBody(req, schema);
  const last = await GameType.findOne().sort({ position: -1 }).select("position").lean<{ position: number }>();
  const g = await GameType.create({ ...data, position: (last?.position ?? 0) + 1 });
  return ok({ gameType: { id: String(g._id) } }, { status: 201 });
});
