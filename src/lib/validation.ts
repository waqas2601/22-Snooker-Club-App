// Validation rules shared by the browser forms and the API.
import { z } from "zod";

export const zPassword = z
  .string()
  .min(8, "must be at least 8 characters")
  .max(100, "is too long")
  .regex(/[A-Za-z]/, "must contain a letter")
  .regex(/[0-9]/, "must contain a number");

export function passwordProblem(pw: string): string | null {
  const r = zPassword.safeParse(pw);
  return r.success ? null : `Password ${r.error.issues[0].message}.`;
}

export const PHONE_RE = /^[0-9+\-() ]*$/;
export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
