"use client";

import Link from "next/link";
import { FiArrowLeft, FiPrinter } from "react-icons/fi";
import PageHeader from "@/components/shell/PageHeader";
import { useApp } from "@/components/shell/AppContext";
import { ErrorState } from "@/components/ui/States";
import { LogoMark } from "@/components/Logo";
import { useApi } from "@/lib/client/api";
import { formatDateTime, formatMoney } from "@/lib/format";
import { PAYMENT_LABELS, type TopupMethod } from "@/lib/constants";
import { paymentReceiptLabel } from "@/lib/serialize";

interface Payment {
  id: string;
  paymentNo: number | null;
  amount: number;
  debtBefore: number;
  debtAfter: number;
  method: TopupMethod | null;
  note: string;
  by: string | null;
  createdAt: string;
  customer: { id: string; name: string; phone: string } | null;
}

export default function PaymentReceipt({ id }: { id: string }) {
  const { settings } = useApp();
  const tz = settings.timezone;
  const { data, error, reload } = useApi<{ payment: Payment }>(`/api/credit/payments/${id}`);
  if (error) {
    return (
      <div className="card">
        <ErrorState message={error} onRetry={() => reload()} />
      </div>
    );
  }
  const p = data?.payment;
  if (!p) return <div className="skeleton h-96 max-w-md rounded-2xl" aria-busy="true" />;
  return (
    <>
      <PageHeader
        title={`Payment ${paymentReceiptLabel(p.paymentNo)}`}
        description={`Credit repayment from ${p.customer?.name ?? "a customer"}`}
        actions={
          <>
            {p.customer && (
              <Link href={`/customers/${p.customer.id}`} className="btn btn-secondary">
                <FiArrowLeft aria-hidden="true" /> Customer
              </Link>
            )}
            <button type="button" className="btn btn-primary" onClick={() => window.print()}>
              <FiPrinter aria-hidden="true" /> Print
            </button>
          </>
        }
      />
      <article className="print-area card p-6 font-mono text-[13px] leading-relaxed max-w-[420px]" aria-label="Payment receipt">
        <div className="text-center">
          <div className="flex justify-center no-print">
            <LogoMark className="h-10 w-10" />
          </div>
          <p className="mt-2 text-base font-bold font-sans">{settings.clubName}</p>
          {settings.address && <p className="text-xs">{settings.address}</p>}
          {settings.phone && <p className="text-xs">Tel {settings.phone}</p>}
          <p className="mt-2 font-bold">CREDIT PAYMENT RECEIPT</p>
        </div>
        <hr className="my-3 border-dashed border-line-strong" />
        <div className="flex justify-between">
          <span>Receipt</span>
          <span>{paymentReceiptLabel(p.paymentNo)}</span>
        </div>
        <div className="flex justify-between">
          <span>Date</span>
          <span>{formatDateTime(p.createdAt, tz)}</span>
        </div>
        <div className="flex justify-between gap-4">
          <span>Customer</span>
          <span className="text-right">{p.customer?.name ?? "—"}</span>
        </div>
        {p.customer?.phone && (
          <div className="flex justify-between">
            <span>Phone</span>
            <span>{p.customer.phone}</span>
          </div>
        )}
        <hr className="my-3 border-dashed border-line-strong" />
        <div className="flex justify-between">
          <span>Owed before</span>
          <span>{formatMoney(p.debtBefore)}</span>
        </div>
        <div className="flex justify-between text-base font-bold mt-1">
          <span>PAID</span>
          <span>{formatMoney(p.amount)}</span>
        </div>
        <div className="flex justify-between">
          <span>Paid by</span>
          <span>{p.method ? PAYMENT_LABELS[p.method] : "—"}</span>
        </div>
        <div className="flex justify-between font-bold">
          <span>Still owed</span>
          <span>{formatMoney(p.debtAfter)}</span>
        </div>
        {p.debtAfter === 0 && <p className="mt-2 text-center font-bold">*** ACCOUNT CLEARED ***</p>}
        {p.note && <p className="mt-2 text-xs">Note: {p.note}</p>}
        <hr className="my-3 border-dashed border-line-strong" />
        <p className="text-center text-xs">{settings.receiptFooter}</p>
        {p.by && <p className="text-center text-[11px] opacity-70 mt-1">Received by {p.by}</p>}
      </article>
    </>
  );
}
