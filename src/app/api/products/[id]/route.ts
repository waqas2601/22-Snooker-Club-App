import { z } from "zod";
import { route, parseBody, ok, objectId, zMoney } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { ApiError } from "@/lib/errors";
import { Product, Session } from "@/models";
import { PRODUCT_CATEGORIES } from "@/lib/constants";

export const dynamic = "force-dynamic";

const schema = z.object({
  name: z.string().trim().min(1, "is required").max(60, "is too long").optional(),
  category: z.enum(PRODUCT_CATEGORIES).optional(),
  price: zMoney.refine((v) => v > 0, "must be more than zero").optional(),
  active: z.boolean().optional(),
});

export const PATCH = route(async (req, { params }) => {
  await requireUser("manager");
  const data = await parseBody(req, schema);
  const p = await Product.findByIdAndUpdate(objectId(params.id, "Item"), { $set: data }, { returnDocument: "after", runValidators: true });
  if (!p) throw new ApiError(404, "Item not found.");
  return ok({ ok: true });
});

export const DELETE = route(async (_req, { params }) => {
  await requireUser("manager");
  const id = objectId(params.id, "Item");
  if (await Session.exists({ "items.product": id })) {
    throw new ApiError(409, "This item has been sold before, so it can't be deleted. Mark it as unavailable instead.");
  }
  const p = await Product.findByIdAndDelete(id);
  if (!p) throw new ApiError(404, "Item not found.");
  return ok({ ok: true });
});
