import { route, ok } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { getSettings } from "@/lib/settings";
import { dashboardData } from "@/lib/reports";

export const dynamic = "force-dynamic";

export const GET = route(async () => {
  await requireUser();
  return ok(await dashboardData(await getSettings()));
});
