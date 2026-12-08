import { z } from "zod";
import { route, parseBody, ok, objectId } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { ApiError } from "@/lib/errors";
import { BalanceTxn, Customer } from "@/models";
import { TOPUP_METHODS } from "@/lib/constants";

export const dynamic = "force-dynamic";

const schema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("topup"),
    amount: z.coerce.number().int("must be whole rupees").min(1, "must be more than zero").max(1_000_000, "is too large"),
    method: z.enum(TOPUP_METHODS, { message: "Choose how the money was paid" }),
    note: z.string().trim().max(200).optional().default(""),
  }),
  z.object({
    type: z.literal("adjustment"),
    amount: z.coerce
      .number()
      .int("must be whole rupees")
      .refine((v) => v !== 0, "can't be zero")
      .refine((v) => Math.abs(v) <= 1_000_000, "is too large"),
    note: z.string().trim().min(3, "Give a reason for the adjustment").max(200),
  }),
]);

/** Top up (any staff) or adjust (manager+) a customer's prepaid balance. */
export const POST = route(async (req, { params }) => {
  const me = await requireUser();
  const id = objectId(params.id, "Customer");
  const data = await parseBody(req, schema);
  if (data.type === "adjustment" && me.role === "staff") {
    throw new ApiError(403, "Only a manager or the owner can adjust a balance.");
  }
  const filter: Record<string, unknown> = { _id: id, archived: false };
  if (data.amount < 0) filter.balance = { $gte: -data.amount };
  const updated = await Customer.findOneAndUpdate(filter, { $inc: { balance: data.amount } }, { returnDocument: "after" });
  if (!updated) {
    if (!(await Customer.exists({ _id: id, archived: false }))) throw new ApiError(404, "Customer not found.");
    throw new ApiError(400, "That would take the balance below zero.");
  }
  await BalanceTxn.create({
    customer: updated._id,
    type: data.type,
    amount: data.amount,
    balanceAfter: updated.balance,
    method: data.type === "topup" ? data.method : undefined,
    note: data.note || undefined,
    by: me.id,
  });
  return ok({ balance: updated.balance });
});
