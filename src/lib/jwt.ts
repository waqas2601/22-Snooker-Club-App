// JWT helpers. Edge-safe (no Node APIs) so middleware can use them too.
import { SignJWT, jwtVerify } from "jose";
import type { Role } from "./constants";

export interface SessionClaims {
  sub: string; // user id
  role: Role;
  ver: number; // user's tokenVersion at login
}

export const SESSION_TTL_SECONDS = 60 * 60 * 12; // one working shift + margin

function secretKey(): Uint8Array {
  const secret = process.env.AUTH_SECRET;
  if (!secret || secret.length < 32) {
    throw new Error("AUTH_SECRET must be set to a random string of at least 32 characters.");
  }
  return new TextEncoder().encode(secret);
}

export async function signSession(claims: SessionClaims): Promise<string> {
  return new SignJWT({ role: claims.role, ver: claims.ver })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(claims.sub)
    .setIssuedAt()
    .setExpirationTime(`${SESSION_TTL_SECONDS}s`)
    .sign(secretKey());
}

export async function verifySession(token: string | undefined): Promise<SessionClaims | null> {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, secretKey(), { algorithms: ["HS256"] });
    if (typeof payload.sub !== "string") return null;
    return { sub: payload.sub, role: payload.role as Role, ver: Number(payload.ver ?? 0) };
  } catch {
    return null;
  }
}
