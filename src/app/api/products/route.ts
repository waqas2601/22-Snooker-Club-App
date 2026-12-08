import { z } from "zod";
import { route, parseBody, ok, zMoney } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { Product } from "@/models";
import { PRODUCT_CATEGORIES } from "@/lib/constants";

export const dynamic = "force-dynamic";

const schema = z.object({
  name: z.string().trim().min(1, "is required").max(60, "is too long"),
  category: z.enum(PRODUCT_CATEGORIES),
  price: zMoney.refine((v) => v > 0, "must be more than zero"),
  active: z.boolean().optional().default(true),
});

export const GET = route(async () => {
  await requireUser();
  const products = await Product.find().sort({ active: -1, category: 1, name: 1 }).lean();
  return ok({
    products: products.map((p) => ({ id: String(p._id), name: p.name, category: p.category, price: p.price, active: p.active })),
  });
});

export const POST = route(async (req) => {
  await requireUser("manager");
  const data = await parseBody(req, schema);
  const p = await Product.create(data);
  return ok({ product: { id: String(p._id) } }, { status: 201 });
});
