import "server-only";
import { redirect } from "next/navigation";
import { getCurrentUser } from "./auth";
import { hasRole, type Role } from "./constants";

/** For server pages: the user, and whether they meet the minimum role. */
export async function pageUser(min: Role = "staff") {
  const user = await getCurrentUser();
  if (!user) redirect("/api/auth/logout");
  return { user, allowed: hasRole(user.role, min) };
}
