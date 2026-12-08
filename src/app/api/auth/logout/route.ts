import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE } from "@/lib/constants";

export const dynamic = "force-dynamic";

function clear(res: NextResponse) {
  res.cookies.set(SESSION_COOKIE, "", { httpOnly: true, path: "/", maxAge: 0 });
  return res;
}

export async function POST() {
  return clear(NextResponse.json({ ok: true }));
}

// Used when a cookie is still signed but the account is no longer valid.
export async function GET(req: NextRequest) {
  return clear(NextResponse.redirect(new URL("/login", req.url)));
}
