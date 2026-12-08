import type { Metadata } from "next";
import { Suspense } from "react";
import CreditView from "./CreditView";

export const metadata: Metadata = { title: "Outstanding credit" };

export default function CreditPage() {
  return (
    <Suspense>
      <CreditView />
    </Suspense>
  );
}
