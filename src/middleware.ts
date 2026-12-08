// First line of defence: no valid session cookie → no page and no API.
// Each API route still checks the user (and role) against the database.
import { NextResponse, type NextRequest } from "next/server";
import { verifySession } from "./lib/jwt";
import { SESSION_COOKIE } from "./lib/constants";

const PUBLIC_API = ["/api/auth/login", "/api/auth/logout", "/api/auth/setup", "/api/health"];

export async function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;
  const isApi = pathname.startsWith("/api/");

  // Reject cross-site writes (defence in depth on top of SameSite cookies).
  if (isApi && !["GET", "HEAD", "OPTIONS"].includes(req.method)) {
    const origin = req.headers.get("origin");
    if (origin && new URL(origin).host !== req.headers.get("host")) {
      return NextResponse.json({ error: "Cross-site request blocked." }, { status: 403 });
    }
  }

  if (PUBLIC_API.includes(pathname)) return NextResponse.next();

  const claims = await verifySession(req.cookies.get(SESSION_COOKIE)?.value);

  if (pathname === "/login") {
    return claims ? NextResponse.redirect(new URL("/dashboard", req.url)) : NextResponse.next();
  }

  if (!claims) {
    if (isApi) {
      return NextResponse.json({ error: "Your session has expired. Please log in again." }, { status: 401 });
    }
    const url = new URL("/login", req.url);
    if (pathname !== "/") url.searchParams.set("next", pathname + req.nextUrl.search);
    const res = NextResponse.redirect(url);
    res.cookies.delete(SESSION_COOKIE);
    return res;
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|icon.svg|robots.txt).*)"],
};
