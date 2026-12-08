import type { Metadata } from "next";
import TablesView from "./TablesView";

export const metadata: Metadata = { title: "Tables" };

export default function TablesPage() {
  return <TablesView />;
}
