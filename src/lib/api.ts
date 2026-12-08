import "server-only";
import { NextResponse, type NextRequest } from "next/server";
import { isValidObjectId } from "mongoose";
import { z } from "zod";
import { connectDB } from "./db";
import { ApiError } from "./errors";

type Ctx = { params: Record<string, string> };
type Handler = (req: NextRequest, ctx: Ctx) => Promise<Response>;

/**
 * Wraps a route handler: connects to the database and turns every thrown
 * error into a JSON response with a message a person can act on.
 */
export function route(fn: Handler): Handler {
  return async (req, ctx) => {
    try {
      await connectDB();
      return await fn(req, ctx);
    } catch (err) {
      // Let Next.js's own control-flow signals (redirect, dynamic usage) through.
      if (typeof err === "object" && err && "digest" in err && typeof (err as { digest: unknown }).digest === "string") throw err;
      return errorResponse(err);
    }
  };
}

export function errorResponse(err: unknown): Response {
  if (err instanceof ApiError) {
    return NextResponse.json({ error: err.message, fields: err.fields }, { status: err.status });
  }
  if (err instanceof z.ZodError) {
    const fields: Record<string, string> = {};
    for (const issue of err.issues) {
      const key = issue.path.join(".") || "_";
      if (!fields[key]) fields[key] = issue.message;
    }
    const first = Object.entries(fields)[0];
    const message = first ? (first[0] === "_" ? first[1] : `${labelFor(first[0])}: ${first[1]}`) : "Invalid input";
    return NextResponse.json({ error: message, fields }, { status: 400 });
  }
  if (typeof err === "object" && err && "code" in err && (err as { code: unknown }).code === 11000) {
    return NextResponse.json({ error: "That already exists. Please use a different value." }, { status: 409 });
  }
  console.error("[api] unexpected error", err);
  return NextResponse.json({ error: "Something went wrong on our side. Please try again." }, { status: 500 });
}

function labelFor(path: string): string {
  const last = path.split(".").pop() ?? path;
  return last.replace(/([A-Z])/g, " $1").replace(/^./, (c) => c.toUpperCase());
}

export async function parseBody<T extends z.ZodType>(req: NextRequest, schema: T): Promise<z.infer<T>> {
  let data: unknown;
  try {
    data = await req.json();
  } catch {
    throw new ApiError(400, "Request body must be valid JSON.");
  }
  return schema.parse(data);
}

export function objectId(id: string | undefined, what = "Record"): string {
  if (!id || !isValidObjectId(id)) throw new ApiError(404, `${what} not found.`);
  return id;
}

export function ok<T>(data: T, init?: ResponseInit) {
  return NextResponse.json(data, init);
}

// ── Reusable zod pieces ──────────────────────────────────────────
export const zName = z.string().trim().min(1, "is required").max(80, "is too long");
export const zMoney = z.coerce
  .number({ message: "must be a number" })
  .int("must be a whole number of rupees")
  .min(0, "cannot be negative")
  .max(10_000_000, "is too large");
export const zPhone = z
  .string()
  .trim()
  .max(20, "is too long")
  .regex(/^[0-9+\-() ]*$/, "may only contain digits, spaces, + - ( )");
export const zObjectId = z.string().refine((v) => isValidObjectId(v), "is not a valid id");
