import type { Metadata } from "next";
import PaymentReceipt from "./PaymentReceipt";

export const metadata: Metadata = { title: "Payment receipt" };

export default function PaymentReceiptPage({ params }: { params: { id: string } }) {
  return <PaymentReceipt id={params.id} />;
}
