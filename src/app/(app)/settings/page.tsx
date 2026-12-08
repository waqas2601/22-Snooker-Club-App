import type { Metadata } from "next";
import { pageUser } from "@/lib/page";
import NoAccess from "@/components/shell/NoAccess";
import SettingsView from "./SettingsView";

export const metadata: Metadata = { title: "Settings" };

export default async function SettingsPage() {
  const { allowed } = await pageUser("manager");
  if (!allowed) return <NoAccess need="managers and the owner" />;
  return <SettingsView />;
}
