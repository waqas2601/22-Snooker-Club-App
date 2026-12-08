"use client";

import { createContext, useContext } from "react";
import type { ClubSettings } from "@/lib/settings";
import { hasRole, type Role } from "@/lib/constants";

export interface AppUser {
  id: string;
  name: string;
  email: string;
  role: Role;
}

const Ctx = createContext<{ user: AppUser; settings: ClubSettings } | null>(null);

export function AppProvider({ user, settings, children }: { user: AppUser; settings: ClubSettings; children: React.ReactNode }) {
  return <Ctx.Provider value={{ user, settings }}>{children}</Ctx.Provider>;
}

export function useApp() {
  const v = useContext(Ctx);
  if (!v) throw new Error("useApp must be used inside AppProvider");
  return { ...v, can: (min: Role) => hasRole(v.user.role, min) };
}
