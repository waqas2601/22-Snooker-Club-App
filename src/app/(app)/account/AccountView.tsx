"use client";

import { useState } from "react";
import PageHeader from "@/components/shell/PageHeader";
import { useApp } from "@/components/shell/AppContext";
import Field from "@/components/ui/Field";
import Alert from "@/components/ui/Alert";
import { useToast } from "@/components/ui/Toast";
import { api, RequestError } from "@/lib/client/api";
import { passwordProblem } from "@/lib/validation";
import { ROLE_LABELS } from "@/lib/constants";

export default function AccountView() {
  const { user } = useApp();
  const toast = useToast();
  const [f, setF] = useState({ current: "", next: "", confirm: "" });
  const [fields, setFields] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const errs: Record<string, string> = {};
    if (!f.current) errs.current = "Enter your current password.";
    const p = passwordProblem(f.next);
    if (p) errs.next = p;
    else if (f.next !== f.confirm) errs.confirm = "The two new passwords don't match.";
    setFields(errs);
    if (Object.keys(errs).length) return;
    setBusy(true);
    setError(null);
    try {
      await api("/api/auth/password", { body: { currentPassword: f.current, newPassword: f.next } });
      setF({ current: "", next: "", confirm: "" });
      toast("Password changed. Other devices have been signed out.");
    } catch (err) {
      setError((err as Error).message);
      if (err instanceof RequestError && err.fields?.currentPassword) setFields({ current: "That isn't your current password." });
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <PageHeader title="My account" description={`${user.name} · ${user.email} · ${ROLE_LABELS[user.role]}`} />
      <section className="card card-pad max-w-lg">
        <h2 className="section-title mb-4">Change password</h2>
        <form onSubmit={submit} noValidate className="space-y-4">
          <Field label="Current password" error={fields.current}>
            <input className="input" type="password" autoComplete="current-password" value={f.current} onChange={(e) => setF({ ...f, current: e.target.value })} />
          </Field>
          <Field label="New password" error={fields.next} hint="At least 8 characters, with a letter and a number.">
            <input className="input" type="password" autoComplete="new-password" value={f.next} onChange={(e) => setF({ ...f, next: e.target.value })} />
          </Field>
          <Field label="Repeat new password" error={fields.confirm}>
            <input className="input" type="password" autoComplete="new-password" value={f.confirm} onChange={(e) => setF({ ...f, confirm: e.target.value })} />
          </Field>
          {error && <Alert>{error}</Alert>}
          <button type="submit" className="btn btn-primary" disabled={busy}>
            {busy ? "Saving…" : "Change password"}
          </button>
        </form>
      </section>
    </>
  );
}
