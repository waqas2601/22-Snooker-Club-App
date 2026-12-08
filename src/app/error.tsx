"use client";

import Link from "next/link";
import { FiAlertTriangle } from "react-icons/fi";

export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <main className="min-h-[70dvh] flex items-center justify-center p-6">
      <div className="text-center max-w-md">
        <FiAlertTriangle className="mx-auto text-4xl text-amber-500" aria-hidden="true" />
        <h1 className="mt-4 text-lg font-semibold">Something went wrong</h1>
        <p className="mt-1 text-sm muted">
          The page hit an unexpected problem. Your data is safe — try again, and if it keeps happening tell the club owner
          {error.digest ? ` (reference ${error.digest})` : ""}.
        </p>
        <div className="mt-6 flex justify-center gap-2">
          <button type="button" className="btn btn-primary" onClick={reset}>
            Try again
          </button>
          <Link href="/dashboard" className="btn btn-secondary">
            Dashboard
          </Link>
        </div>
      </div>
    </main>
  );
}
