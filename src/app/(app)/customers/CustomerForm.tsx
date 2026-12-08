"use client";

import { useEffect, useState } from "react";
import Modal from "@/components/ui/Modal";
import Field from "@/components/ui/Field";
import Alert from "@/components/ui/Alert";
import { api, RequestError } from "@/lib/client/api";
import { EMAIL_RE, PHONE_RE } from "@/lib/validation";
import { MEMBERSHIPS, MEMBERSHIP_LABELS, type Membership } from "@/lib/constants";
import { useApp } from "@/components/shell/AppContext";

export interface CustomerFormValue {
  id?: string;
  name: string;
  phone: string;
  email: string;
  membership: Membership;
  notes: string;
  /** "" = no limit set */
  creditLimit: string;
}

export default function CustomerForm({
  open,
  initial,
  onClose,
  onSaved,
}: {
  open: boolean;
  initial: CustomerFormValue | null;
  onClose: () => void;
  onSaved: (id: string, name: string) => void;
}) {
  const { can, settings } = useApp();
  const [f, setF] = useState<CustomerFormValue>({ name: "", phone: "", email: "", membership: "none", notes: "", creditLimit: "" });
  const [fields, setFields] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setF(initial ?? { name: "", phone: "", email: "", membership: "none", notes: "", creditLimit: "" });
    setFields({});
    setError(null);
  }, [open, initial]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const errs: Record<string, string> = {};
    if (!f.name.trim()) errs.name = "Enter the customer's name.";
    if (f.phone.trim() && (!PHONE_RE.test(f.phone.trim()) || f.phone.replace(/\D/g, "").length < 7)) errs.phone = "Enter a valid phone number, e.g. 0300-1234567.";
    if (f.email.trim() && !EMAIL_RE.test(f.email.trim())) errs.email = "Enter a valid email address.";
    setFields(errs);
    if (Object.keys(errs).length) return;
    setBusy(true);
    setError(null);
    try {
      const body = {
        name: f.name.trim(),
        phone: f.phone.trim(),
        email: f.email.trim(),
        membership: f.membership,
        notes: f.notes.trim(),
        ...(can("manager") ? { creditLimit: f.creditLimit === "" ? null : Number(f.creditLimit) } : {}),
      };
      if (initial?.id) {
        await api(`/api/customers/${initial.id}`, { method: "PATCH", body });
        onSaved(initial.id, body.name);
      } else {
        const r = await api<{ customer: { id: string } }>("/api/customers", { body });
        onSaved(r.customer.id, body.name);
      }
    } catch (err) {
      setError(err instanceof RequestError && err.status === 409 ? "Another customer already has this phone number." : (err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      busy={busy}
      title={initial?.id ? `Edit ${initial.name}` : "New customer"}
      footer={
        <>
          <button type="button" className="btn btn-secondary" onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button type="submit" form="customer-form" className="btn btn-primary" disabled={busy}>
            {busy ? "Saving…" : initial?.id ? "Save changes" : "Add customer"}
          </button>
        </>
      }
    >
      <form id="customer-form" onSubmit={submit} noValidate className="space-y-4">
        <Field label="Full name" error={fields.name}>
          <input className="input" value={f.name} maxLength={80} onChange={(e) => setF({ ...f, name: e.target.value })} autoComplete="off" />
        </Field>
        <div className="grid sm:grid-cols-2 gap-4">
          <Field label="Phone" error={fields.phone} hint="Used to find the customer quickly.">
            <input className="input" inputMode="tel" value={f.phone} maxLength={20} onChange={(e) => setF({ ...f, phone: e.target.value })} placeholder="0300-1234567" />
          </Field>
          <Field label="Email (optional)" error={fields.email}>
            <input className="input" type="email" value={f.email} maxLength={120} onChange={(e) => setF({ ...f, email: e.target.value })} />
          </Field>
        </div>
        <Field
          label="Membership"
          hint={
            can("manager")
              ? `Silver gets ${settings.memberDiscountPercent.silver}% off, Gold ${settings.memberDiscountPercent.gold}% off at checkout.`
              : "Only a manager or the owner can change memberships."
          }
        >
          <select className="input" value={f.membership} disabled={!can("manager")} onChange={(e) => setF({ ...f, membership: e.target.value as Membership })}>
            {MEMBERSHIPS.map((m) => (
              <option key={m} value={m}>
                {m === "none" ? "No membership" : MEMBERSHIP_LABELS[m]}
              </option>
            ))}
          </select>
        </Field>
        <Field
          label="Credit limit (Rs)"
          hint={
            can("manager")
              ? "Most this customer may owe on credit (udhaar). Leave empty for no limit — then only managers can give them credit."
              : "Only a manager or the owner can set credit limits."
          }
        >
          <input
            className="input"
            inputMode="numeric"
            placeholder="No limit set"
            value={f.creditLimit}
            disabled={!can("manager")}
            onChange={(e) => setF({ ...f, creditLimit: e.target.value.replace(/[^\d]/g, "").slice(0, 8) })}
          />
        </Field>
        <Field label="Notes (optional)">
          <textarea className="input" rows={2} value={f.notes} maxLength={500} onChange={(e) => setF({ ...f, notes: e.target.value })} />
        </Field>
        {error && <Alert>{error}</Alert>}
      </form>
    </Modal>
  );
}
