import { route, ok } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { getSettings } from "@/lib/settings";
import { outstandingCredit } from "@/lib/credit";

export const dynamic = "force-dynamic";

/** Everyone who owes the club, sorted by amount (default) or by age. */
export const GET = route(async (req) => {
  await requireUser();
  const settings = await getSettings();
  const rows = await outstandingCredit(settings);
  const sort = req.nextUrl.searchParams.get("sort") === "age" ? "age" : "amount";
  rows.sort((a, b) => (sort === "age" ? b.ageDays - a.ageDays || b.debt - a.debt : b.debt - a.debt || b.ageDays - a.ageDays));
  return ok({
    rows,
    total: rows.reduce((a, r) => a + r.debt, 0),
    overdueCount: rows.filter((r) => r.overdue).length,
    overdueTotal: rows.filter((r) => r.overdue).reduce((a, r) => a + r.debt, 0),
    overdueDays: settings.creditOverdueDays,
  });
});
