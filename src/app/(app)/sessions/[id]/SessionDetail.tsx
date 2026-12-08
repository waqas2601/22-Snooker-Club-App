"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { FiArrowLeft, FiPrinter, FiXCircle } from "react-icons/fi";
import PageHeader from "@/components/shell/PageHeader";
import { useApp } from "@/components/shell/AppContext";
import Badge from "@/components/ui/Badge";
import Alert from "@/components/ui/Alert";
import ConfirmDialog from "@/components/ui/ConfirmDialog";
import { ErrorState } from "@/components/ui/States";
import { useToast } from "@/components/ui/Toast";
import { LogoMark } from "@/components/Logo";
import { api, useApi } from "@/lib/client/api";
import { formatDateTime, formatMoney, formatTime } from "@/lib/format";
import { formatDuration } from "@/lib/time";
import { PAYMENT_LABELS, PRICING_LABELS, SPLIT_LABELS, methodLabel } from "@/lib/constants";
import { receiptLabel, type SessionDTO } from "@/lib/serialize";

export default function SessionDetail({ id, autoPrint }: { id: string; autoPrint: boolean }) {
  const { settings, can } = useApp();
  const tz = settings.timezone;
  const toast = useToast();
  const router = useRouter();
  const { data, error, reload } = useApi<{ session: SessionDTO }>(`/api/sessions/${id}`);
  const [voidOpen, setVoidOpen] = useState(false);
  const printed = useRef(false);
  const s = data?.session;

  useEffect(() => {
    if (autoPrint && s?.status === "completed" && !printed.current) {
      printed.current = true;
      setTimeout(() => window.print(), 300);
    }
  }, [autoPrint, s]);

  if (error) {
    return (
      <div className="card">
        <ErrorState message={error} onRetry={() => reload()} />
      </div>
    );
  }
  if (!s) return <div className="skeleton h-[480px] max-w-md rounded-2xl" aria-busy="true" />;

  const open = s.status === "active" || s.status === "paused";
  const minutesLine = (g: SessionDTO["segments"][number]) => {
    const mins = ((g.end ? new Date(g.end).getTime() : Date.now()) - new Date(g.start).getTime()) / 60_000;
    return `${formatTime(g.start, tz)}–${g.end ? formatTime(g.end, tz) : "now"} · ${formatDuration(mins)} @ ${formatMoney(g.rate)}/hr`;
  };

  return (
    <>
      <PageHeader
        title={s.receiptNo ? `Receipt ${receiptLabel(s.receiptNo)}` : `Game on ${s.tableName}`}
        description={
          <span className="inline-flex flex-wrap items-center gap-2">
            {s.status === "completed" && <Badge tone="green">Paid</Badge>}
            {s.status === "void" && <Badge tone="red">Void</Badge>}
            {open && <Badge tone="blue">{s.status === "paused" ? "Paused" : "In progress"}</Badge>}
            <span>Started {formatDateTime(s.startedAt, tz)}</span>
          </span>
        }
        actions={
          <>
            <button type="button" className="btn btn-secondary" onClick={() => router.back()}>
              <FiArrowLeft aria-hidden="true" /> Back
            </button>
            {s.status === "completed" && (
              <button type="button" className="btn btn-primary" onClick={() => window.print()}>
                <FiPrinter aria-hidden="true" /> Print
              </button>
            )}
            {can("manager") && s.status !== "void" && (
              <button type="button" className="btn btn-secondary text-red-600" onClick={() => setVoidOpen(true)}>
                <FiXCircle aria-hidden="true" /> Void
              </button>
            )}
          </>
        }
      />

      <div className="grid gap-6 lg:grid-cols-[minmax(0,420px)_1fr] items-start">
        {/* Receipt (this is what prints) */}
        <article className="print-area card p-6 font-mono text-[13px] leading-relaxed" aria-label="Receipt">
          <div className="text-center">
            <div className="flex justify-center no-print">
              <LogoMark className="h-10 w-10" />
            </div>
            <p className="mt-2 text-base font-bold font-sans">{settings.clubName}</p>
            {settings.address && <p className="text-xs">{settings.address}</p>}
            {settings.phone && <p className="text-xs">Tel {settings.phone}</p>}
          </div>
          <hr className="my-3 border-dashed border-line-strong" />
          <div className="flex justify-between">
            <span>Receipt</span>
            <span>{receiptLabel(s.receiptNo)}</span>
          </div>
          <div className="flex justify-between">
            <span>Date</span>
            <span>{formatDateTime(s.endedAt ?? s.startedAt, tz)}</span>
          </div>
          <div className="flex justify-between gap-4">
            <span>Customer</span>
            <span className="text-right truncate">{s.customer?.name ?? s.customerName ?? "Walk-in"}</span>
          </div>
          {s.players.length > 0 && (
            <div className="flex justify-between gap-4">
              <span>Players</span>
              <span className="text-right">{s.players.join(", ")}</span>
            </div>
          )}
          <div className="flex justify-between">
            <span>Pricing</span>
            <span>{PRICING_LABELS[s.pricing]}</span>
          </div>
          <hr className="my-3 border-dashed border-line-strong" />
          {s.pricing === "per_game" &&
            s.games
              .filter((g) => g.count > 0)
              .map((g) => (
                <div key={g.gameTypeId} className="mb-1.5">
                  <div className="flex justify-between gap-4">
                    <span>
                      {g.count} × {g.name}
                    </span>
                    <span>{formatMoney(g.count * g.price)}</span>
                  </div>
                  <p className="text-[11px] opacity-75">
                    @ {formatMoney(g.price)}/{g.unit}
                  </p>
                </div>
              ))}
          {s.pricing === "per_game" && (
            <p className="text-[11px] opacity-75 mb-1.5">
              {Array.from(new Set(s.segments.map((g) => g.tableName))).join(" → ")} · time on table not charged
            </p>
          )}
          {s.pricing !== "per_game" && s.segments.map((g, i) => (
            <div key={i} className="mb-1.5">
              <div className="flex justify-between gap-4">
                <span>{g.tableName}</span>
                <span>{g.amount != null ? formatMoney(g.amount) : "—"}</span>
              </div>
              <p className="text-[11px] opacity-75">{minutesLine(g)}</p>
            </div>
          ))}
          {s.items.map((it) => (
            <div key={it.name} className="flex justify-between gap-4">
              <span>
                {it.qty} × {it.name}
              </span>
              <span>{formatMoney(it.qty * it.unitPrice)}</span>
            </div>
          ))}
          {s.status !== "active" && s.status !== "paused" && s.total != null && (
            <>
              <hr className="my-3 border-dashed border-line-strong" />
              <div className="flex justify-between">
                <span>Subtotal</span>
                <span>{formatMoney((s.timeCharge ?? 0) + (s.gamesTotal ?? 0) + (s.extrasTotal ?? 0))}</span>
              </div>
              {!!s.discountAmount && (
                <div className="flex justify-between gap-4">
                  <span>
                    Discount{s.discount?.kind === "percent" ? ` ${s.discount.value}%` : ""}
                    {s.discount?.reason ? ` (${s.discount.reason})` : ""}
                  </span>
                  <span>−{formatMoney(s.discountAmount)}</span>
                </div>
              )}
              <div className="flex justify-between text-base font-bold mt-1">
                <span>TOTAL</span>
                <span>{formatMoney(s.total)}</span>
              </div>
              {s.payments.length === 1 && (
                <div className="flex justify-between gap-4">
                  <span>Paid by</span>
                  <span className="text-right">
                    {PAYMENT_LABELS[s.payments[0].method]}
                    {s.payments[0].customerName && (s.payments[0].method === "credit" || s.payments[0].method === "account") && (
                      <span className="block text-[11px]">{s.payments[0].customerName}</span>
                    )}
                  </span>
                </div>
              )}
              {s.payments.length > 1 && (
                <>
                  <p className="mt-2 font-bold">Split bill{s.splitMode ? ` · ${SPLIT_LABELS[s.splitMode]}` : ""}</p>
                  {s.payments.map((p, i) => (
                    <div key={i} className="flex justify-between gap-4">
                      <span>
                        {p.label || `Share ${i + 1}`}
                        <span className="block text-[11px] opacity-75">
                          {PAYMENT_LABELS[p.method]}
                          {p.customerName && (p.method === "credit" || p.method === "account") ? ` (${p.customerName})` : ""}
                        </span>
                      </span>
                      <span>{formatMoney(p.amount)}</span>
                    </div>
                  ))}
                </>
              )}
              {s.payments.some((p) => p.method === "credit") && (
                <p className="mt-1 text-[11px]">
                  On credit: {formatMoney(s.payments.filter((p) => p.method === "credit").reduce((a, p) => a + p.amount, 0))} — to be paid later
                </p>
              )}
              <div className="flex justify-between">
                <span>Played</span>
                <span>{formatDuration(s.playedMinutes ?? 0)}</span>
              </div>
            </>
          )}
          {s.notes && <p className="mt-2 text-xs">Note: {s.notes}</p>}
          {s.status === "void" && <p className="mt-3 text-center font-bold">*** VOID — NOT PAYABLE ***</p>}
          <hr className="my-3 border-dashed border-line-strong" />
          <p className="text-center text-xs">{settings.receiptFooter}</p>
          {s.endedBy && <p className="text-center text-[11px] opacity-70 mt-1">Served by {s.endedBy}</p>}
        </article>

        {/* Details */}
        <section className="card card-pad space-y-4 no-print">
          <h2 className="section-title">Details</h2>
          {s.status === "void" && (
            <Alert tone="warning">
              Voided by {s.voidedBy ?? "a manager"} on {s.voidedAt ? formatDateTime(s.voidedAt, tz) : "—"}: {s.voidReason}
              {s.payments.some((p) => p.method === "account") && " The prepaid balance was refunded."}
              {s.payments.some((p) => p.method === "credit") && " The credit was taken off what the customer owes."}
            </Alert>
          )}
          {open && (
            <Alert tone="info">
              This game is still running. <Link href="/tables" className="underline font-semibold">Go to tables</Link> to bill it.
            </Alert>
          )}
          <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
            <dt className="muted">Started by</dt>
            <dd>{s.startedBy ?? "—"}</dd>
            <dt className="muted">Closed by</dt>
            <dd>{s.endedBy ?? "—"}</dd>
            <dt className="muted">Started</dt>
            <dd>{formatDateTime(s.startedAt, tz)}</dd>
            <dt className="muted">Ended</dt>
            <dd>{s.endedAt ? formatDateTime(s.endedAt, tz) : "—"}</dd>
            <dt className="muted">Pricing</dt>
            <dd>{PRICING_LABELS[s.pricing]}</dd>
            <dt className="muted">{s.pricing === "per_game" ? "Games charge" : "Time charge"}</dt>
            <dd className="tabular-nums">
              {s.pricing === "per_game"
                ? s.gamesTotal != null
                  ? formatMoney(s.gamesTotal)
                  : "—"
                : s.timeCharge != null
                  ? formatMoney(s.timeCharge)
                  : "—"}
            </dd>
            <dt className="muted">Payment</dt>
            <dd>{methodLabel(s.paymentMethod)}</dd>
            <dt className="muted">Extras</dt>
            <dd className="tabular-nums">{s.extrasTotal != null ? formatMoney(s.extrasTotal) : "—"}</dd>
            {s.customer && (
              <>
                <dt className="muted">Customer</dt>
                <dd>
                  <Link className="hover:underline font-medium" href={`/customers/${s.customer.id}`}>
                    {s.customer.name}
                  </Link>
                </dd>
              </>
            )}
            {s.segments.length > 1 && (
              <>
                <dt className="muted">Segments</dt>
                <dd>{s.segments.length} (paused or moved)</dd>
              </>
            )}
          </dl>
        </section>
      </div>

      <ConfirmDialog
        open={voidOpen}
        onClose={() => setVoidOpen(false)}
        title={open ? "Void this running game?" : `Void ${receiptLabel(s.receiptNo)}?`}
        message={
          open
            ? "The game ends with no charge and its table is freed."
            : `The bill of ${formatMoney(s.total ?? 0)} is removed from income and reports.${
                s.payments.some((p) => p.method === "account") ? " Amounts paid from prepaid balance go back to that balance." : ""
              }${s.payments.some((p) => p.method === "credit") ? " Amounts put on credit are taken off what the customer owes." : ""}${
                s.payments.some((p) => !["account", "credit"].includes(p.method)) ? " Return any cash or card payments to the customer yourself." : ""
              }`
        }
        confirmLabel="Void"
        reasonLabel="Reason"
        onConfirm={async (reason) => {
          await api(`/api/sessions/${s.id}/void`, { body: { reason } });
          toast("Voided.");
          reload(true);
        }}
      />
    </>
  );
}
