import type { Metadata } from "next";
import { Suspense } from "react";
import { pageUser } from "@/lib/page";
import NoAccess from "@/components/shell/NoAccess";
import ReportsView from "./ReportsView";

export const metadata: Metadata = { title: "Reports" };

export default async function ReportsPage() {
  const { allowed } = await pageUser("manager");
  if (!allowed) return <NoAccess need="managers and the owner" />;
  return (
    <Suspense>
      <ReportsView />
    </Suspense>
  );
}
