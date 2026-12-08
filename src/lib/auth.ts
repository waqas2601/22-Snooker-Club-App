import "server-only";
import { cookies } from "next/headers";
import { isValidObjectId } from "mongoose";
import { connectDB } from "./db";
import { User } from "../models";
import { verifySession } from "./jwt";
import { hasRole, SESSION_COOKIE, type Role } from "./constants";
import { ApiError } from "./errors";

export interface CurrentUser {
  id: string;
  name: string;
  email: string;
  role: Role;
}

/**
 * The signed-in user, re-checked against the database on every call so a
 * deactivated account, a changed role or a changed password takes effect
 * immediately rather than when the cookie expires.
 */
export async function getCurrentUser(): Promise<CurrentUser | null> {
  const claims = await verifySession(cookies().get(SESSION_COOKIE)?.value);
  if (!claims || !isValidObjectId(claims.sub)) return null;
  await connectDB();
  const user = await User.findById(claims.sub)
    .select("name email role active tokenVersion")
    .lean<{ _id: unknown; name: string; email: string; role: Role; active: boolean; tokenVersion?: number }>();
  if (!user || !user.active || (user.tokenVersion ?? 0) !== claims.ver) return null;
  return { id: String(user._id), name: user.name, email: user.email, role: user.role };
}

/** For API routes: the current user, or a 401/403 error. */
export async function requireUser(min: Role = "staff"): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user) throw new ApiError(401, "Your session has expired. Please log in again.");
  if (!hasRole(user.role, min)) throw new ApiError(403, "You don't have permission to do that.");
  return user;
}
