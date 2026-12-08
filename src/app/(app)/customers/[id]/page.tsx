import type { Metadata } from "next";
import CustomerDetail from "./CustomerDetail";

export const metadata: Metadata = { title: "Customer" };

export default function CustomerPage({ params }: { params: { id: string } }) {
  return <CustomerDetail id={params.id} />;
}
