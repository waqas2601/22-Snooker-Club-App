"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { FiEye, FiEyeOff } from "react-icons/fi";
import Field from "@/components/ui/Field";
import Alert from "@/components/ui/Alert";
import { api, RequestError } from "@/lib/client/api";
import { EMAIL_RE, passwordProblem } from "@/lib/validation";
import { ROLE_LABELS, type Role } from "@/lib/constants";

export default function LoginForm({
  mode,
  next,
  demo,
}: {
  mode: "login" | "setup" | "error";
  next: string;
  demo: { email: string; role: string }[];
}) {
  const router = useRouter();
  const [form, setForm] = useState({ clubName: "", name: "", email: "", password: "" });
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fields, setFields] = useState<Record<string, string>>({});

  if (mode === "error") {
    return (
      <Alert className="mt-6">
        Can&apos;t connect to the database. Check that MongoDB is running and <code>MONGODB_URI</code> is set, then reload.
      </Alert>
    );
  }

  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const f: Record<string, string> = {};
    if (!EMAIL_RE.test(form.email.trim())) f.email = "Enter a valid email address.";
    if (mode === "login" && !form.password) f.password = "Enter your password.";
    if (mode === "setup") {
      if (form.clubName.trim().length < 2) f.clubName = "Enter the club's name.";
      if (!form.name.trim()) f.name = "Enter your name.";
      const p = passwordProblem(form.password);
      if (p) f.password = p;
    }
    setFields(f);
    if (Object.keys(f).length) return;

    setBusy(true);
    setError(null);
    try {
      await api(mode === "setup" ? "/api/auth/setup" : "/api/auth/login", { body: form });
      router.replace(next);
      router.refresh();
    } catch (err) {
      setError((err as Error).message);
      if (err instanceof RequestError && err.fields) setFields(err.fields);
      setBusy(false);
    }
  };

  return (
    <>
      <form onSubmit={submit} noValidate className="mt-6 space-y-4">
        {error && <Alert>{error}</Alert>}
        {mode === "setup" && (
          <>
            <Field label="Club name" error={fields.clubName}>
              <input className="input" value={form.clubName} onChange={set("clubName")} autoComplete="organization" />
            </Field>
            <Field label="Your name" error={fields.name}>
              <input className="input" value={form.name} onChange={set("name")} autoComplete="name" />
            </Field>
          </>
        )}
        <Field label="Email" error={fields.email}>
          <input className="input" type="email" value={form.email} onChange={set("email")} autoComplete="email" inputMode="email" />
        </Field>
        <Field label="Password" controlId="login-password" error={fields.password} hint={mode === "setup" ? "At least 8 characters, with a letter and a number." : undefined}>
          <div className="relative">
            <input
              id="login-password"
              className="input pr-11"
              type={show ? "text" : "password"}
              value={form.password}
              onChange={set("password")}
              autoComplete={mode === "setup" ? "new-password" : "current-password"}
              aria-invalid={fields.password ? true : undefined}
              aria-describedby={fields.password || mode === "setup" ? "login-password-msg" : undefined}
            />
            <button
              type="button"
              className="absolute right-1 top-1 btn btn-ghost btn-icon h-8 w-8"
              onClick={() => setShow((s) => !s)}
              aria-label={show ? "Hide password" : "Show password"}
              aria-pressed={show}
            >
              {show ? <FiEyeOff /> : <FiEye />}
            </button>
          </div>
        </Field>
        <button type="submit" className="btn btn-primary btn-lg w-full" disabled={busy}>
          {busy ? "Please wait…" : mode === "setup" ? "Create club" : "Sign in"}
        </button>
      </form>

      {mode === "login" && demo.length > 0 && (
        <div className="mt-8 rounded-xl border border-dashed border-line-strong p-4">
          <p className="text-xs font-semibold muted">Demo data is loaded. Try a role:</p>
          <div className="mt-2 grid gap-1.5">
            {demo.map((d) => (
              <button
                key={d.email}
                type="button"
                className="flex items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-sm hover:bg-surface-2"
                onClick={() => setForm((f) => ({ ...f, email: d.email, password: "" }))}
              >
                <span className="font-mono text-xs">{d.email}</span>
                <span className="text-xs subtle">{ROLE_LABELS[d.role as Role]}</span>
              </button>
            ))}
          </div>
          <p className="mt-2 text-xs subtle">Passwords are listed in the README.</p>
        </div>
      )}
    </>
  );
}
