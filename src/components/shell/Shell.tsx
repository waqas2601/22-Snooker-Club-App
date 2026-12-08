"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import {
  FiBarChart2,
  FiClock,
  FiCreditCard,
  FiGrid,
  FiHome,
  FiLogOut,
  FiMenu,
  FiMoon,
  FiSettings,
  FiShield,
  FiSun,
  FiUser,
  FiUsers,
  FiX,
} from "react-icons/fi";
import type { IconType } from "react-icons";
import { LogoMark, PRODUCT_NAME } from "@/components/Logo";
import { useApp } from "./AppContext";
import { ROLE_LABELS, type Role } from "@/lib/constants";
import { initials } from "@/lib/format";

const NAV: { href: string; label: string; icon: IconType; min: Role }[] = [
  { href: "/dashboard", label: "Dashboard", icon: FiHome, min: "staff" },
  { href: "/tables", label: "Tables", icon: FiGrid, min: "staff" },
  { href: "/sessions", label: "Sessions", icon: FiClock, min: "staff" },
  { href: "/customers", label: "Customers", icon: FiUsers, min: "staff" },
  { href: "/credit", label: "Credit", icon: FiCreditCard, min: "staff" },
  { href: "/reports", label: "Reports", icon: FiBarChart2, min: "manager" },
  { href: "/staff", label: "Staff", icon: FiShield, min: "owner" },
  { href: "/settings", label: "Settings", icon: FiSettings, min: "manager" },
];

function useTheme() {
  const [dark, setDark] = useState(false);
  useEffect(() => setDark(document.documentElement.classList.contains("dark")), []);
  const toggle = () => {
    const next = !dark;
    document.documentElement.classList.toggle("dark", next);
    try {
      localStorage.setItem("theme", next ? "dark" : "light");
    } catch {
      /* private mode: theme just won't persist */
    }
    setDark(next);
  };
  return { dark, toggle };
}

export default function Shell({ children }: { children: React.ReactNode }) {
  const { user, settings, can } = useApp();
  const pathname = usePathname();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const { dark, toggle } = useTheme();

  useEffect(() => setOpen(false), [pathname]);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);

  const logout = async () => {
    setLoggingOut(true);
    await fetch("/api/auth/logout", { method: "POST" }).catch(() => null);
    router.replace("/login");
    router.refresh();
  };

  const nav = (
    <nav aria-label="Main" className="flex-1 overflow-y-auto px-3 py-4 space-y-0.5">
      {NAV.filter((n) => can(n.min)).map((n) => {
        const active = pathname === n.href || pathname.startsWith(n.href + "/");
        return (
          <Link
            key={n.href}
            href={n.href}
            aria-current={active ? "page" : undefined}
            className={`flex items-center gap-3 rounded-xl px-3 h-10 text-sm font-medium transition-colors ${
              active ? "bg-[var(--brand-soft)] text-[var(--brand)]" : "text-ink-2 hover:bg-surface-2 hover:text-ink"
            }`}
          >
            <n.icon className="text-[17px] shrink-0" aria-hidden="true" />
            {n.label}
          </Link>
        );
      })}
    </nav>
  );

  const sidebar = (
    <div className="flex h-full flex-col">
      <div className="flex items-center gap-3 px-5 min-h-16 py-3 border-b border-line">
        <LogoMark className="h-9 w-9 shrink-0" />
        <div className="min-w-0">
          <p className="font-bold text-ink leading-tight line-clamp-2 text-[15px]">{settings.clubName}</p>
          <p className="text-[11px] subtle leading-tight">{PRODUCT_NAME} club manager</p>
        </div>
      </div>
      {nav}
      <div className="border-t border-line p-3 space-y-1">
        <button type="button" onClick={toggle} className="w-full flex items-center gap-3 rounded-xl px-3 h-10 text-sm font-medium text-ink-2 hover:bg-surface-2 hover:text-ink">
          {dark ? <FiSun aria-hidden="true" /> : <FiMoon aria-hidden="true" />}
          {dark ? "Light theme" : "Dark theme"}
        </button>
        <Link href="/account" className="flex items-center gap-3 rounded-xl px-3 py-2 hover:bg-surface-2" aria-label={`My account: ${user.name}`}>
          <span className="h-8 w-8 shrink-0 rounded-full bg-[var(--brand)] text-white text-xs font-bold flex items-center justify-center" aria-hidden="true">
            {initials(user.name)}
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-semibold text-ink truncate">{user.name}</span>
            <span className="block text-[11px] subtle">{ROLE_LABELS[user.role]}</span>
          </span>
          <FiUser className="text-ink-3" aria-hidden="true" />
        </Link>
        <button
          type="button"
          onClick={logout}
          disabled={loggingOut}
          className="w-full flex items-center gap-3 rounded-xl px-3 h-10 text-sm font-medium text-ink-2 hover:bg-red-500/10 hover:text-red-600"
        >
          <FiLogOut aria-hidden="true" />
          {loggingOut ? "Signing out…" : "Sign out"}
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-dvh lg:pl-64">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-[70] btn btn-primary">
        Skip to content
      </a>

      {/* Desktop sidebar */}
      <aside className="hidden lg:block fixed inset-y-0 left-0 w-64 border-r border-line bg-surface no-print">{sidebar}</aside>

      {/* Mobile top bar */}
      <header className="lg:hidden sticky top-0 z-30 flex items-center gap-3 h-14 px-3 border-b border-line bg-surface/95 backdrop-blur no-print">
        <button type="button" className="btn btn-ghost btn-icon" onClick={() => setOpen(true)} aria-label="Open menu" aria-expanded={open}>
          <FiMenu className="text-xl" />
        </button>
        <LogoMark className="h-7 w-7" />
        <span className="font-bold truncate">{settings.clubName}</span>
      </header>

      {/* Mobile drawer */}
      {open && (
        <div className="lg:hidden fixed inset-0 z-40 no-print" role="dialog" aria-modal="true" aria-label="Menu">
          <div className="absolute inset-0" style={{ background: "var(--overlay)" }} onClick={() => setOpen(false)} />
          <div className="absolute inset-y-0 left-0 w-72 max-w-[85vw] bg-surface border-r border-line shadow-pop">
            <button type="button" className="btn btn-ghost btn-icon absolute right-2 top-3.5" onClick={() => setOpen(false)} aria-label="Close menu">
              <FiX className="text-lg" />
            </button>
            {sidebar}
          </div>
        </div>
      )}

      <main id="main" className="px-4 sm:px-6 lg:px-8 py-5 sm:py-7 max-w-[1400px] mx-auto">
        {children}
      </main>
    </div>
  );
}
