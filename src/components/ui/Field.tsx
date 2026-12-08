import { cloneElement, isValidElement, useId } from "react";

/** Label + control + hint/error, wired up with the right aria attributes. */
export default function Field({
  label,
  error,
  hint,
  children,
  className = "",
  controlId,
}: {
  label: string;
  error?: string | null;
  hint?: React.ReactNode;
  children: React.ReactElement;
  className?: string;
  /** Set when the control is nested (e.g. inside a wrapper with a button); the control must use this id. */
  controlId?: string;
}) {
  const autoId = useId();
  const id = controlId ?? autoId;
  const msgId = `${id}-msg`;
  const control = controlId
    ? children
    : isValidElement(children)
    ? cloneElement(children as React.ReactElement<Record<string, unknown>>, {
        id,
        "aria-invalid": error ? true : undefined,
        "aria-describedby": error || hint ? msgId : undefined,
      })
    : children;
  return (
    <div className={className}>
      <label htmlFor={id} className="label">
        {label}
      </label>
      {control}
      {error ? (
        <p id={msgId} className="field-error">
          {error}
        </p>
      ) : hint ? (
        <p id={msgId} className="hint">
          {hint}
        </p>
      ) : null}
    </div>
  );
}
