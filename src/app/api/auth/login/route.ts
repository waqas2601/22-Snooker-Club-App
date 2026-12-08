import { NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { route, parseBody } from "@/lib/api";
import { ApiError } from "@/lib/errors";
import { User } from "@/models";
import { signSession, SESSION_TTL_SECONDS } from "@/lib/jwt";
import { SESSION_COOKIE, type Role } from "@/lib/constants";

export const dynamic = "force-dynamic";

const schema = z.object({
  email: z.string().trim().toLowerCase().email("Enter a valid email address"),
  password: z.string().min(1, "Enter your password").max(200),
});

// Simple in-memory brute-force guard: 8 failed attempts per email+IP per 15 min.
const WINDOW_MS = 15 * 60 * 1000;
const MAX_FAILS = 8;
const failures = new Map<string, { count: number; first: number }>();

// A fixed hash so unknown emails take as long as known ones.
const DUMMY_HASH = bcrypt.hashSync("timing-equaliser-not-a-password", 10);

export const POST = route(async (req) => {
  const { email, password } = await parseBody(req, schema);
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  const key = `${email}|${ip}`;
  const now = Date.now();
  const f = failures.get(key);
  if (f && now - f.first < WINDOW_MS && f.count >= MAX_FAILS) {
    throw new ApiError(429, "Too many failed attempts. Please wait 15 minutes and try again.");
  }

  const user = await User.findOne({ email }).select("+passwordHash name role active tokenVersion");
  const valid = await bcrypt.compare(password, user?.passwordHash ?? DUMMY_HASH);

  if (!user || !valid) {
    const entry = f && now - f.first < WINDOW_MS ? f : { count: 0, first: now };
    entry.count += 1;
    failures.set(key, entry);
    throw new ApiError(401, "Incorrect email or password.");
  }
  if (!user.active) throw new ApiError(403, "This account has been deactivated. Ask the club owner.");

  failures.delete(key);
  user.lastLoginAt = new Date();
  await user.save();

  const token = await signSession({ sub: String(user._id), role: user.role as Role, ver: user.tokenVersion ?? 0 });
  const res = NextResponse.json({ ok: true, user: { name: user.name, role: user.role } });
  res.cookies.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production" && process.env.COOKIE_SECURE !== "false",
    path: "/",
    maxAge: SESSION_TTL_SECONDS,
  });
  return res;
});
