import { route, ok } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { ApiError } from "@/lib/errors";
import { getSettings } from "@/lib/settings";
import { summaryData } from "@/lib/reports";
import { daysInclusive, isDayKey } from "@/lib/time";

export const dynamic = "force-dynamic";

export const GET = route(async (req) => {
  await requireUser("manager");
  const from = req.nextUrl.searchParams.get("from");
  const to = req.nextUrl.searchParams.get("to");
  if (!isDayKey(from) || !isDayKey(to)) throw new ApiError(400, "Choose a start and end date.");
  if (from > to) throw new ApiError(400, "The start date is after the end date.");
  if (daysInclusive(from, to) > 731) throw new ApiError(400, "Please pick a range of two years or less.");
  return ok(await summaryData(from, to, await getSettings()));
});
