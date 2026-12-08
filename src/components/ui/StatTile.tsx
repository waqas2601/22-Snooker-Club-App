import type { IconType } from "react-icons";

/** A headline number. Optional context line underneath. */
export default function StatTile({
  label,
  value,
  sub,
  icon: Icon,
}: {
  label: string;
  value: React.ReactNode;
  sub?: React.ReactNode;
  icon?: IconType;
}) {
  return (
    <div className="card card-pad min-w-0">
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs font-semibold muted">{label}</p>
        {Icon && <Icon className="text-ink-3 shrink-0" aria-hidden="true" />}
      </div>
      <p className="mt-2 text-2xl font-bold tracking-tight tabular-nums text-ink truncate">{value}</p>
      {sub && <p className="mt-1 text-xs subtle">{sub}</p>}
    </div>
  );
}
