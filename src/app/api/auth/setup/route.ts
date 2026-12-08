import bcrypt from "bcryptjs";
import { NextResponse } from "next/server";
import { z } from "zod";
import { route, parseBody, zName } from "@/lib/api";
import { ApiError } from "@/lib/errors";
import { Settings, User } from "@/models";
import { signSession, SESSION_TTL_SECONDS } from "@/lib/jwt";
import { SESSION_COOKIE } from "@/lib/constants";
import { zPassword } from "@/lib/validation";

export const dynamic = "force-dynamic";

const schema = z.object({
  clubName: z.string().trim().min(2, "is required").max(80),
  name: zName,
  email: z.string().trim().toLowerCase().email("is not a valid email"),
  password: zPassword,
});

/** First run only: creates the owner account when no accounts exist yet. */
export const POST = route(async (req) => {
  if ((await User.countDocuments()) > 0) {
    throw new ApiError(403, "This club is already set up. Please log in.");
  }
  const data = await parseBody(req, schema);
  const user = await User.create({
    name: data.name,
    email: data.email,
    role: "owner",
    passwordHash: await bcrypt.hash(data.password, 10),
    lastLoginAt: new Date(),
  });
  await Settings.findOneAndUpdate({ key: "club" }, { $set: { clubName: data.clubName } }, { upsert: true });
  const token = await signSession({ sub: String(user._id), role: "owner", ver: 0 });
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
