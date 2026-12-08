"use client";

import { useState } from "react";
import Modal from "./Modal";
import Alert from "./Alert";

interface ConfirmDialogProps {
  open: boolean;
  onClose: () => void;
  /** Throw to show the error inside the dialog; resolve to close it. */
  onConfirm: (reason: string) => Promise<void> | void;
  title: string;
  message: React.ReactNode;
  confirmLabel?: string;
  tone?: "danger" | "warning" | "primary";
  /** Ask for a written reason (e.g. voiding a bill). */
  reasonLabel?: string;
}

export default function ConfirmDialog({
  open,
  onClose,
  onConfirm,
  title,
  message,
  confirmLabel = "Confirm",
  tone = "danger",
  reasonLabel,
}: ConfirmDialogProps) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reason, setReason] = useState("");

  const close = () => {
    if (busy) return;
    setError(null);
    setReason("");
    onClose();
  };

  const confirm = async () => {
    if (reasonLabel && reason.trim().length < 3) {
      setError("Please give a short reason (at least 3 characters).");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await onConfirm(reason.trim());
      setReason("");
      onClose();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={close}
      title={title}
      size="sm"
      busy={busy}
      footer={
        <>
          <button type="button" className="btn btn-secondary" onClick={close} disabled={busy}>
            Cancel
          </button>
          <button
            type="button"
            className={`btn ${tone === "danger" ? "btn-danger" : tone === "warning" ? "btn-warning" : "btn-primary"}`}
            onClick={confirm}
            disabled={busy}
          >
            {busy ? "Working…" : confirmLabel}
          </button>
        </>
      }
    >
      <div className="text-sm muted leading-relaxed">{message}</div>
      {reasonLabel && (
        <div className="mt-4">
          <label className="label" htmlFor="confirm-reason">
            {reasonLabel}
          </label>
          <input
            id="confirm-reason"
            className="input"
            value={reason}
            maxLength={200}
            onChange={(e) => setReason(e.target.value)}
            data-autofocus
          />
        </div>
      )}
      {error && <Alert className="mt-4">{error}</Alert>}
    </Modal>
  );
}
