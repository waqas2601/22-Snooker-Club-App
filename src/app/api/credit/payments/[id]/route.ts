import { route, ok, objectId } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { ApiError } from "@/lib/errors";
import { CreditTxn } from "@/models";

export const dynamic = "force-dynamic";

/** One credit repayment, for its printable payment receipt. */
export const GET = route(async (_req, { params }) => {
  await requireUser();
  const t = await CreditTxn.findById(objectId(params.id, "Payment"))
    .populate([{ path: "customer", select: "name phone" }, { path: "by", select: "name" }])
    .lean();
  if (!t || t.type !== "payment") throw new ApiError(404, "Payment not found.");
  const c = t.customer as unknown as { _id: unknown; name: string; phone?: string } | null;
  return ok({
    payment: {
      id: String(t._id),
      paymentNo: t.paymentNo ?? null,
      amount: -t.amount,
      debtBefore: t.debtAfter - t.amount,
      debtAfter: t.debtAfter,
      method: t.method ?? null,
      note: t.note ?? "",
      by: (t.by as unknown as { name?: string } | null)?.name ?? null,
      createdAt: t.createdAt,
      customer: c ? { id: String(c._id), name: c.name, phone: c.phone ?? "" } : null,
    },
  });
});
