import type { Metadata } from "next";
import { pageUser } from "@/lib/page";
import NoAccess from "@/components/shell/NoAccess";
import StaffView from "./StaffView";

export const metadata: Metadata = { title: "Staff" };

export default async function StaffPage() {
  const { allowed } = await pageUser("owner");
  if (!allowed) return <NoAccess need="club owner" />;
  return <StaffView />;
}
