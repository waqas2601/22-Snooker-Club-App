import type { Metadata } from "next";
import SessionDetail from "./SessionDetail";

export const metadata: Metadata = { title: "Receipt" };

export default function SessionPage({ params, searchParams }: { params: { id: string }; searchParams: { print?: string } }) {
  return <SessionDetail id={params.id} autoPrint={searchParams.print === "1"} />;
}
