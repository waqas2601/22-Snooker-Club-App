import { FiAlertCircle, FiInbox } from "react-icons/fi";
import type { IconType } from "react-icons";

export function EmptyState({
  icon: Icon = FiInbox,
  title,
  children,
  action,
}: {
  icon?: IconType;
  title: string;
  children?: React.ReactNode;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center text-center px-6 py-12">
      <div className="h-12 w-12 rounded-2xl bg-surface-2 border border-line flex items-center justify-center mb-3">
        <Icon className="text-xl text-ink-3" aria-hidden="true" />
      </div>
      <p className="font-semibold text-ink">{title}</p>
      {children && <p className="text-sm muted mt-1 max-w-sm">{children}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div role="alert" className="flex flex-col items-center text-center px-6 py-12">
      <FiAlertCircle className="text-3xl text-red-500 mb-2" aria-hidden="true" />
      <p className="font-semibold text-ink">Couldn&apos;t load this</p>
      <p className="text-sm muted mt-1 max-w-sm">{message}</p>
      {onRetry && (
        <button type="button" className="btn btn-secondary btn-sm mt-4" onClick={onRetry}>
          Try again
        </button>
      )}
    </div>
  );
}

export function Spinner({ className = "h-4 w-4" }: { className?: string }) {
  return (
    <span
      className={`inline-block animate-spin rounded-full border-2 border-current border-r-transparent ${className}`}
      role="status"
      aria-label="Loading"
    />
  );
}

export function SkeletonRows({ rows = 6 }: { rows?: number }) {
  return (
    <div className="p-4 space-y-3" aria-hidden="true">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="skeleton h-9" />
      ))}
    </div>
  );
}
