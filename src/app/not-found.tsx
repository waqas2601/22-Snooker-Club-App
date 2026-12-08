import Link from "next/link";
import { LogoMark } from "@/components/Logo";

export default function NotFound() {
  return (
    <main className="min-h-dvh flex items-center justify-center p-6">
      <div className="text-center max-w-sm">
        <LogoMark className="h-12 w-12 mx-auto" />
        <p className="mt-6 text-5xl font-bold tracking-tight">404</p>
        <h1 className="mt-2 text-lg font-semibold">This page went in-off</h1>
        <p className="mt-1 text-sm muted">The page you were looking for doesn&apos;t exist or has moved.</p>
        <Link href="/dashboard" className="btn btn-primary mt-6">
          Back to the dashboard
        </Link>
      </div>
    </main>
  );
}
