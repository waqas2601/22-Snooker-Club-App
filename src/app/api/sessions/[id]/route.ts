import { route, ok, objectId } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { ApiError } from "@/lib/errors";
import { Session } from "@/models";
import { sessionDTO, SESSION_POPULATE } from "@/lib/serialize";

export const dynamic = "force-dynamic";

export const GET = route(async (_req, { params }) => {
  await requireUser();
  const s = await Session.findById(objectId(params.id, "Session")).populate(SESSION_POPULATE).lean();
  if (!s) throw new ApiError(404, "Session not found.");
  return ok({ session: sessionDTO(s) });
});
