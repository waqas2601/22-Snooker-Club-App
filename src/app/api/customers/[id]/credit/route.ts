import { z } from "zod";
import { route, parseBody, ok, objectId } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { ApiError } from "@/lib/errors";
import { CreditTxn, Customer } from "@/models";
import { REPAY_METHODS } from "@/lib/constants";
import { recordRepayment } from "@/lib/money";

export const dynamic = "force-dynamic";

const schema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("payment"),
    amount: z.coerce.number().int("must be whole rupees").min(1, "must be more than zero").max(10_000_000, "is too large"),
    method: z.enum(REPAY_METHODS, { message: "Choose how the money was paid" }),
    note: z.string().trim().max(200).optional().default(""),
  }),
  z.object({
    type: z.literal("adjustment"),
    amount: z.coerce
      .number()
      .int("must be whole rupees")
      .refine((v) => v !== 0, "can't be zero")
      .refine((v) => Math.abs(v) <= 10_000_000, "is too large"),
    note: z.string().trim().min(3, "Give a reason for the adjustment").max(200),
  }),
]);

/** Record a repayment (any staff) or adjust / write off what's owed (manager+). */
export const POST = route(async (req, { params }) => {
  const me = await requireUser();
  const id = objectId(params.id, "Customer");
  const data = await parseBody(req, schema);
  if (data.type === "payment") {
    return ok(await recordRepayment(id, data.amount, data.method, data.note, me.id), { status: 201 });
  }
  if (me.role === "staff") throw new ApiError(403, "Only a manager or the owner can adjust or write off credit.");
  const filter: Record<string, unknown> = { _id: id, archived: false };
  if (data.amount < 0) filter.debt = { $gte: -data.amount };
  const u = await Customer.findOneAndUpdate(filter, { $inc: { debt: data.amount } }, { returnDocument: "after" });
  if (!u) {
    if (!(await Customer.exists({ _id: id, archived: false }))) throw new ApiError(404, "Customer not found.");
    throw new ApiError(400, "That would take what they owe below zero.");
  }
  const txn = await CreditTxn.create({ customer: u._id, type: "adjustment", amount: data.amount, debtAfter: u.debt, note: data.note, by: me.id });
  return ok({ id: String(txn._id), debt: u.debt }, { status: 201 });
});
