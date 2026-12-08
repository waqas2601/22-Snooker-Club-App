import bcrypt from "bcryptjs";
import { NextResponse } from "next/server";
import { z } from "zod";
import { route, parseBody } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { ApiError } from "@/lib/errors";
import { User } from "@/models";
import { signSession, SESSION_TTL_SECONDS } from "@/lib/jwt";
import { SESSION_COOKIE } from "@/lib/constants";
import { zPassword } from "@/lib/validation";

export const dynamic = "force-dynamic";

const schema = z.object({
  currentPassword: z.string().min(1, "Enter your current password"),
  newPassword: zPassword,
});

export const POST = route(async (req) => {
  const me = await requireUser();
  const { currentPassword, newPassword } = await parseBody(req, schema);
  const user = await User.findById(me.id).select("+passwordHash tokenVersion role");
  if (!user) throw new ApiError(401, "Your session has expired. Please log in again.");
  if (!(await bcrypt.compare(currentPassword, user.passwordHash))) {
    throw new ApiError(400, "Your current password is incorrect.", { currentPassword: "is incorrect" });
  }
  if (currentPassword === newPassword) throw new ApiError(400, "Choose a password you haven't used here.");
  user.passwordHash = await bcrypt.hash(newPassword, 10);
  user.tokenVersion = (user.tokenVersion ?? 0) + 1; // signs out other devices
  await user.save();

  const token = await signSession({ sub: me.id, role: me.role, ver: user.tokenVersion });
  const res = NextResponse.json({ ok: true });
  res.cookies.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production" && process.env.COOKIE_SECURE !== "false",
    path: "/",
    maxAge: SESSION_TTL_SECONDS,
  });
  return res;
});
