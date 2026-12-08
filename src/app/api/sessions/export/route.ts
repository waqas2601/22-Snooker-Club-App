import { route } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { Session } from "@/models";
import { getSettings } from "@/lib/settings";
import { sessionFilter } from "@/lib/sessionQuery";
import { receiptLabel } from "@/lib/serialize";
import { PAYMENT_LABELS, PRICING_LABELS, SPLIT_LABELS, type PaymentMethod, type SplitMode } from "@/lib/constants";
import { businessDayKey, zoned } from "@/lib/time";

export const dynamic = "force-dynamic";

function csvCell(v: unknown): string {
  let s = v == null ? "" : String(v);
  // Stop spreadsheet apps from treating a cell as a formula.
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

type Shareish = { label?: string | null; amount: number; method: string; customerName?: string | null };
function shares(s: { payments?: Shareish[] | null; paymentMethod?: string | null; total?: number | null }): Shareish[] {
  if (s.payments?.length) return s.payments;
  return s.paymentMethod && s.paymentMethod !== "split" ? [{ amount: s.total ?? 0, method: s.paymentMethod }] : [];
}

export const GET = route(async (req) => {
  await requireUser("manager");
  const settings = await getSettings();
  const params = req.nextUrl.searchParams;
  const filter = sessionFilter(params, settings);
  const rows = await Session.find(filter)
    .sort({ endedAt: -1 })
    .limit(50_000)
    .populate([{ path: "endedBy", select: "name" }])
    .lean();

  const tz = settings.timezone;
  const pad = (n: number) => String(n).padStart(2, "0");
  const local = (d: Date) => {
    const z = zoned(d.getTime(), tz);
    return `${z.year}-${pad(z.month)}-${pad(z.day)} ${pad(z.hour)}:${pad(z.minute)}`;
  };

  const header = [
    "Receipt", "Business day", "Started", "Ended", "Status", "Table(s)", "Customer", "Players",
    "Pricing", "Minutes played", "Time charge", "Games detail", "Games charge", "Extras", "Extras detail", "Discount", "Total",
    "Payment method", "Payments detail", "Paid now", "On credit", "Split", "Closed by", "Void reason",
  ];
  const lines = [header.join(",")];
  for (const s of rows) {
    const tables = Array.from(new Set((s.segments ?? []).map((g) => g.tableName))).join(" → ");
    const extras = (s.items ?? []).map((i) => `${i.qty}x ${i.name}`).join("; ");
    lines.push(
      [
        receiptLabel(s.receiptNo),
        s.endedAt ? businessDayKey(new Date(s.endedAt).getTime(), tz, settings.dayStartHour) : "",
        local(new Date(s.startedAt)),
        s.endedAt ? local(new Date(s.endedAt)) : "",
        s.status,
        tables,
        s.customerName ?? "Walk-in",
        (s.players ?? []).join("; "),
        PRICING_LABELS[(s.pricing ?? "hourly") as "hourly" | "per_game"],
        Math.round(s.playedMinutes ?? 0),
        s.timeCharge ?? 0,
        (s.games ?? []).filter((g) => g.count > 0).map((g) => `${g.count}x ${g.name} @ ${g.price}`).join("; "),
        s.gamesTotal ?? 0,
        s.extrasTotal ?? 0,
        extras,
        s.discountAmount ?? 0,
        s.status === "completed" ? s.total ?? 0 : 0,
        s.paymentMethod === "split" ? "Split bill" : s.paymentMethod ? PAYMENT_LABELS[s.paymentMethod as PaymentMethod] : "",
        shares(s)
          .map((p) => `${p.label ? `${p.label}: ` : ""}${PAYMENT_LABELS[p.method as PaymentMethod]}${p.customerName ? ` (${p.customerName})` : ""} ${p.amount}`)
          .join("; "),
        s.status === "completed" ? shares(s).filter((p) => p.method !== "credit").reduce((a, p) => a + p.amount, 0) : 0,
        s.status === "completed" ? shares(s).filter((p) => p.method === "credit").reduce((a, p) => a + p.amount, 0) : 0,
        s.splitMode ? SPLIT_LABELS[s.splitMode as SplitMode] : "",
        (s.endedBy as unknown as { name?: string } | null)?.name ?? "",
        s.voidReason ?? "",
      ]
        .map(csvCell)
        .join(","),
    );
  }
  const from = params.get("from") ?? "all";
  const to = params.get("to") ?? "time";
  return new Response("﻿" + lines.join("\r\n"), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="sessions_${from}_to_${to}.csv"`,
      "Cache-Control": "no-store",
    },
  });
});
