import { z } from "zod";
import { route, parseBody, ok, zName, zPhone } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { Customer } from "@/models";
import { MEMBERSHIPS } from "@/lib/constants";
import { escapeRegex } from "@/lib/sessionQuery";
import { ApiError } from "@/lib/errors";

export const dynamic = "force-dynamic";

const createSchema = z.object({
  name: zName,
  phone: zPhone.min(7, "looks too short").optional().or(z.literal("")),
  email: z.string().trim().toLowerCase().email("is not a valid email").optional().or(z.literal("")),
  membership: z.enum(MEMBERSHIPS).default("none"),
  notes: z.string().trim().max(500).optional().default(""),
  creditLimit: z.coerce.number().int("must be whole rupees").min(0, "cannot be negative").max(10_000_000).nullable().optional(),
});

const SORTS: Record<string, Record<string, 1 | -1>> = {
  name: { name: 1 },
  spent: { totalSpent: -1, name: 1 },
  visits: { visits: -1, name: 1 },
  recent: { lastVisit: -1, name: 1 },
  balance: { balance: -1, name: 1 },
  debt: { debt: -1, name: 1 },
};

/**
 * Customer list with visit stats computed from the sessions themselves, so
 * "total spent" and "visits" always match the history page.
 */
export const GET = route(async (req) => {
  await requireUser();
  const p = req.nextUrl.searchParams;
  const q = p.get("q")?.trim();
  const membership = p.get("membership");
  const sort = SORTS[p.get("sort") ?? "recent"] ?? SORTS.recent;
  const pageSize = Math.min(200, Math.max(5, Number(p.get("pageSize")) || 25));
  const page = Math.max(1, Number(p.get("page")) || 1);

  const match: Record<string, unknown> = { archived: false };
  if (q) {
    const rx = { $regex: escapeRegex(q), $options: "i" };
    const digits = q.replace(/\D/g, "");
    match.$or = [{ name: rx }, { email: rx }, ...(digits.length >= 3 ? [{ phone: { $regex: digits.split("").join("[^0-9]*") } }] : [])];
  }
  if (membership && (MEMBERSHIPS as readonly string[]).includes(membership)) match.membership = membership;

  const [result] = await Customer.aggregate([
    { $match: match },
    {
      $lookup: {
        from: "sessions",
        let: { cid: "$_id" },
        pipeline: [
          { $match: { $expr: { $eq: ["$customer", "$$cid"] }, status: "completed" } },
          { $group: { _id: null, visits: { $sum: 1 }, spent: { $sum: "$total" }, last: { $max: "$endedAt" } } },
        ],
        as: "stats",
      },
    },
    {
      $addFields: {
        visits: { $ifNull: [{ $first: "$stats.visits" }, 0] },
        totalSpent: { $ifNull: [{ $first: "$stats.spent" }, 0] },
        lastVisit: { $first: "$stats.last" },
      },
    },
    { $sort: { ...sort, _id: 1 } },
    {
      $facet: {
        rows: [{ $skip: (page - 1) * pageSize }, { $limit: pageSize }],
        count: [{ $count: "n" }],
      },
    },
  ]);

  return ok({
    customers: result.rows.map((c: Record<string, unknown>) => ({
      id: String(c._id),
      name: c.name,
      phone: c.phone ?? "",
      email: c.email ?? "",
      membership: c.membership ?? "none",
      balance: c.balance ?? 0,
      debt: c.debt ?? 0,
      creditLimit: c.creditLimit ?? null,
      visits: c.visits,
      totalSpent: c.totalSpent,
      lastVisit: c.lastVisit ?? null,
      createdAt: c.createdAt,
    })),
    total: result.count[0]?.n ?? 0,
    page,
    pageSize,
  });
});

export const POST = route(async (req) => {
  const me = await requireUser();
  const data = await parseBody(req, createSchema);
  if (data.membership !== "none" && me.role === "staff") {
    throw new ApiError(403, "Only a manager or the owner can give a membership.");
  }
  if (data.creditLimit != null && me.role === "staff") {
    throw new ApiError(403, "Only a manager or the owner can set a credit limit.");
  }
  const c = await Customer.create({ ...data, creditLimit: data.creditLimit ?? null, phone: data.phone || undefined, email: data.email || undefined });
  return ok({ customer: { id: String(c._id), name: c.name } }, { status: 201 });
});
