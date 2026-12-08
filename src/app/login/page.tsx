import type { Metadata } from "next";
import { connectDB } from "@/lib/db";
import { User } from "@/models";
import { getSettings } from "@/lib/settings";
import { LogoMark, PRODUCT_NAME } from "@/components/Logo";
import LoginForm from "./LoginForm";

export const metadata: Metadata = { title: "Sign in" };
export const dynamic = "force-dynamic";

export default async function LoginPage({ searchParams }: { searchParams: { next?: string } }) {
  let mode: "login" | "setup" = "login";
  let demo: { email: string; role: string }[] = [];
  let clubName = PRODUCT_NAME;
  let dbError = false;
  try {
    await connectDB();
    const count = await User.countDocuments();
    if (count === 0) mode = "setup";
    demo = (await User.find({ demo: true, active: true }).sort({ role: -1 }).select("email role").lean()).map((u) => ({
      email: u.email,
      role: u.role,
    }));
    clubName = (await getSettings()).clubName;
  } catch {
    dbError = true;
  }

  // Only allow redirects within this site.
  const next = searchParams.next?.startsWith("/") && !searchParams.next.startsWith("//") ? searchParams.next : "/dashboard";

  return (
    <main className="min-h-dvh grid lg:grid-cols-2">
      <section className="hidden lg:flex flex-col justify-between p-12 text-white" style={{ background: "linear-gradient(160deg,#0b7a55 0%,#064a34 70%,#04261c 100%)" }}>
        <div className="flex items-center gap-3">
          <LogoMark className="h-10 w-10" />
          <span className="text-lg font-bold">{PRODUCT_NAME}</span>
        </div>
        <div>
          <h2 className="text-4xl font-bold leading-tight max-w-md">Run the club floor, the till and the books from one screen.</h2>
          <ul className="mt-8 space-y-2 text-emerald-50/90 text-sm">
            <li>Live table timers with pause, move and per-table rates</li>
            <li>Bills with canteen items, discounts and prepaid balances</li>
            <li>Customer history, CSV exports and daily reports</li>
          </ul>
        </div>
        <p className="text-xs text-emerald-100/60">Times shown in Pakistan Standard Time · Amounts in PKR</p>
      </section>

      <section className="flex items-center justify-center p-5 sm:p-10">
        <div className="w-full max-w-sm">
          <div className="lg:hidden flex items-center gap-3 mb-8">
            <LogoMark className="h-10 w-10" />
            <span className="text-lg font-bold">{PRODUCT_NAME}</span>
          </div>
          <h1 className="text-2xl font-bold tracking-tight">{mode === "setup" ? "Set up your club" : "Sign in"}</h1>
          <p className="text-sm muted mt-1">
            {mode === "setup" ? "Create the owner account. You can add staff later." : `Welcome back to ${clubName}.`}
          </p>
          <LoginForm mode={dbError ? "error" : mode} next={next} demo={demo} />
        </div>
      </section>
    </main>
  );
}
