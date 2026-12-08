import { z } from "zod";
import { route, parseBody, ok, objectId, zMoney } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { ApiError } from "@/lib/errors";
import { GameType, Session, Table } from "@/models";

export const dynamic = "force-dynamic";

const schema = z.object({
  name: z.string().trim().min(1, "is required").max(40, "is too long").optional(),
  unit: z.string().trim().min(1, "is required").max(20, "is too long").optional(),
  price: zMoney.refine((v) => v > 0, "must be more than zero").optional(),
  active: z.boolean().optional(),
});

// Price changes apply to frames added from now on; frames already counted keep their price.
export const PATCH = route(async (req, { params }) => {
  await requireUser("manager");
  const id = objectId(params.id, "Game type");
  const data = await parseBody(req, schema);
  if (data.active === false && (await GameType.countDocuments({ active: true, _id: { $ne: id } })) === 0 &&
      (await Table.exists({ archived: false, pricing: { $in: ["per_game", "both"] } }))) {
    throw new ApiError(409, "Some tables use per-game pricing, so at least one game type must stay available.");
  }
  const g = await GameType.findByIdAndUpdate(id, { $set: data }, { returnDocument: "after", runValidators: true });
  if (!g) throw new ApiError(404, "Game type not found.");
  if (data.active === false) await Table.updateMany({ defaultGameType: g._id }, { $set: { defaultGameType: null } });
  return ok({ ok: true });
});

export const DELETE = route(async (_req, { params }) => {
  await requireUser("manager");
  const id = objectId(params.id, "Game type");
  if (await Session.exists({ "games.gameType": id })) {
    throw new ApiError(409, "Frames of this game type have been played, so it can't be deleted (old bills need it). Mark it unavailable instead.");
  }
  if ((await GameType.countDocuments({ active: true, _id: { $ne: id } })) === 0 &&
      (await Table.exists({ archived: false, pricing: { $in: ["per_game", "both"] } }))) {
    throw new ApiError(409, "Some tables use per-game pricing, so at least one game type must stay available.");
  }
  const g = await GameType.findByIdAndDelete(id);
  if (!g) throw new ApiError(404, "Game type not found.");
  await Table.updateMany({ defaultGameType: g._id }, { $set: { defaultGameType: null } });
  return ok({ ok: true });
});
