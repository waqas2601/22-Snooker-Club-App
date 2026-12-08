"use client";

import { useEffect, useState } from "react";
import { FiKey, FiPlus, FiShield, FiUserCheck, FiUserX, FiEdit2 } from "react-icons/fi";
import PageHeader from "@/components/shell/PageHeader";
import { useApp } from "@/components/shell/AppContext";
import Badge from "@/components/ui/Badge";
import Modal from "@/components/ui/Modal";
import Field from "@/components/ui/Field";
import Alert from "@/components/ui/Alert";
import ConfirmDialog from "@/components/ui/ConfirmDialog";
import { EmptyState, ErrorState, SkeletonRows } from "@/components/ui/States";
import { useToast } from "@/components/ui/Toast";
import { api, useApi } from "@/lib/client/api";
import { formatDateTime } from "@/lib/format";
import { EMAIL_RE, passwordProblem } from "@/lib/validation";
import { ROLES, ROLE_LABELS, type Role } from "@/lib/constants";

interface StaffUser {
  id: string;
  name: string;
  email: string;
  role: Role;
  active: boolean;
  lastLoginAt: string | null;
}

const ROLE_HELP: Record<Role, string> = {
  staff: "Runs tables, takes payments, adds customers and top-ups. Discounts up to the staff limit.",
  manager: "Everything staff can do, plus reports, exports, voids, tables, menu and balance adjustments.",
  owner: "Full access, including staff accounts and club settings.",
};

type Mode = { kind: "add" } | { kind: "edit"; user: StaffUser } | { kind: "password"; user: StaffUser } | null;

function StaffForm({ mode, onClose, onDone }: { mode: Mode; onClose: () => void; onDone: (msg: string) => void }) {
  const [f, setF] = useState({ name: "", email: "", role: "staff" as Role, password: "" });
  const [fields, setFields] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!mode) return;
    const u = mode.kind !== "add" ? mode.user : null;
    setF({ name: u?.name ?? "", email: u?.email ?? "", role: u?.role ?? "staff", password: "" });
    setFields({});
    setError(null);
  }, [mode]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!mode) return;
    const errs: Record<string, string> = {};
    if (mode.kind !== "password") {
      if (!f.name.trim()) errs.name = "Enter their name.";
      if (!EMAIL_RE.test(f.email.trim())) errs.email = "Enter a valid email address.";
    }
    if (mode.kind !== "edit") {
      const p = passwordProblem(f.password);
      if (p) errs.password = p;
    }
    setFields(errs);
    if (Object.keys(errs).length) return;
    setBusy(true);
    setError(null);
    try {
      if (mode.kind === "add") {
        await api("/api/users", { body: { name: f.name.trim(), email: f.email.trim(), role: f.role, password: f.password } });
        onDone(`${f.name.trim()} can now sign in.`);
      } else if (mode.kind === "edit") {
        await api(`/api/users/${mode.user.id}`, { method: "PATCH", body: { name: f.name.trim(), email: f.email.trim(), role: f.role } });
        onDone("Staff member updated.");
      } else {
        await api(`/api/users/${mode.user.id}`, { method: "PATCH", body: { password: f.password } });
        onDone(`Password changed. ${mode.user.name} has been signed out everywhere.`);
      }
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const title = mode?.kind === "add" ? "Add staff member" : mode?.kind === "edit" ? `Edit ${mode.user.name}` : `Reset password · ${mode?.user.name ?? ""}`;

  return (
    <Modal
      open={!!mode}
      onClose={onClose}
      busy={busy}
      title={title}
      footer={
        <>
          <button type="button" className="btn btn-secondary" onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button type="submit" form="staff-form" className="btn btn-primary" disabled={busy}>
            {busy ? "Saving…" : mode?.kind === "password" ? "Set password" : "Save"}
          </button>
        </>
      }
    >
      <form id="staff-form" onSubmit={submit} noValidate className="space-y-4">
        {mode?.kind !== "password" && (
          <>
            <Field label="Name" error={fields.name}>
              <input className="input" value={f.name} maxLength={80} onChange={(e) => setF({ ...f, name: e.target.value })} autoComplete="off" />
            </Field>
            <Field label="Email (used to sign in)" error={fields.email}>
              <input className="input" type="email" value={f.email} maxLength={120} onChange={(e) => setF({ ...f, email: e.target.value })} autoComplete="off" />
            </Field>
            <fieldset>
              <legend className="label">Role</legend>
              <div role="radiogroup" className="grid gap-2">
                {[...ROLES].reverse().map((r) => (
                  <button key={r} type="button" role="radio" aria-checked={f.role === r} className="choice" onClick={() => setF({ ...f, role: r })}>
                    <span className="block font-semibold">{ROLE_LABELS[r]}</span>
                    <span className="block text-xs subtle font-normal">{ROLE_HELP[r]}</span>
                  </button>
                ))}
              </div>
            </fieldset>
          </>
        )}
        {mode?.kind !== "edit" && (
          <Field label={mode?.kind === "password" ? "New password" : "Temporary password"} error={fields.password} hint="At least 8 characters with a letter and a number. Share it privately; they can change it under My account.">
            <input className="input" type="text" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} autoComplete="new-password" />
          </Field>
        )}
        {error && <Alert>{error}</Alert>}
      </form>
    </Modal>
  );
}

export default function StaffView() {
  const { user, settings } = useApp();
  const toast = useToast();
  const { data, error, reload } = useApi<{ users: StaffUser[] }>("/api/users");
  const [mode, setMode] = useState<Mode>(null);
  const [toggle, setToggle] = useState<StaffUser | null>(null);

  return (
    <>
      <PageHeader
        title="Staff"
        description="Who can sign in, and what they can do."
        actions={
          <button type="button" className="btn btn-primary" onClick={() => setMode({ kind: "add" })}>
            <FiPlus aria-hidden="true" /> Add staff
          </button>
        }
      />
      <section className="card overflow-hidden">
        {error && <ErrorState message={error} onRetry={() => reload()} />}
        {!data && !error && <SkeletonRows rows={4} />}
        {data && data.users.length === 0 && <EmptyState icon={FiShield} title="No staff accounts" />}
        {data && data.users.length > 0 && (
          <div className="overflow-x-auto">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Role</th>
                  <th className="hidden md:table-cell">Last sign-in</th>
                  <th className="text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {data.users.map((u) => (
                  <tr key={u.id} className={u.active ? "" : "opacity-60"}>
                    <td>
                      <p className="font-medium">
                        {u.name} {u.id === user.id && <span className="text-xs subtle">(you)</span>}
                      </p>
                      <p className="text-xs subtle">{u.email}</p>
                    </td>
                    <td>
                      <div className="flex gap-1.5 flex-wrap">
                        <Badge tone={u.role === "owner" ? "violet" : u.role === "manager" ? "blue" : "gray"}>{ROLE_LABELS[u.role]}</Badge>
                        {!u.active && <Badge tone="red">Deactivated</Badge>}
                      </div>
                    </td>
                    <td className="hidden md:table-cell whitespace-nowrap">{u.lastLoginAt ? formatDateTime(u.lastLoginAt, settings.timezone) : <span className="subtle">Never</span>}</td>
                    <td>
                      <div className="flex justify-end gap-1">
                        <button type="button" className="btn btn-ghost btn-sm" onClick={() => setMode({ kind: "edit", user: u })} aria-label={`Edit ${u.name}`}>
                          <FiEdit2 aria-hidden="true" /> <span className="hidden lg:inline">Edit</span>
                        </button>
                        <button type="button" className="btn btn-ghost btn-sm" onClick={() => setMode({ kind: "password", user: u })} aria-label={`Reset password for ${u.name}`}>
                          <FiKey aria-hidden="true" /> <span className="hidden lg:inline">Password</span>
                        </button>
                        {u.id !== user.id && (
                          <button type="button" className={`btn btn-ghost btn-sm ${u.active ? "text-red-600" : ""}`} onClick={() => setToggle(u)} aria-label={`${u.active ? "Deactivate" : "Reactivate"} ${u.name}`}>
                            {u.active ? <FiUserX aria-hidden="true" /> : <FiUserCheck aria-hidden="true" />}
                            <span className="hidden lg:inline">{u.active ? "Deactivate" : "Reactivate"}</span>
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <StaffForm
        mode={mode}
        onClose={() => setMode(null)}
        onDone={(msg) => {
          setMode(null);
          toast(msg);
          reload(true);
        }}
      />
      <ConfirmDialog
        open={!!toggle}
        onClose={() => setToggle(null)}
        title={toggle?.active ? `Deactivate ${toggle?.name}?` : `Reactivate ${toggle?.name}?`}
        message={toggle?.active ? "They are signed out straight away and can't sign in again. Their past work stays in the records." : "They will be able to sign in again with their existing password."}
        confirmLabel={toggle?.active ? "Deactivate" : "Reactivate"}
        tone={toggle?.active ? "danger" : "primary"}
        onConfirm={async () => {
          await api(`/api/users/${toggle!.id}`, { method: "PATCH", body: { active: !toggle!.active } });
          toast(toggle!.active ? `${toggle!.name} deactivated.` : `${toggle!.name} reactivated.`);
          reload(true);
        }}
      />
    </>
  );
}
