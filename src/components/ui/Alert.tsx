import { FiAlertTriangle, FiCheckCircle, FiInfo } from "react-icons/fi";

const TONES = {
  error: { cls: "border-red-500/30 bg-red-500/10 text-red-700 dark:text-red-300", Icon: FiAlertTriangle },
  success: { cls: "border-emerald-500/30 bg-emerald-500/10 text-emerald-800 dark:text-emerald-300", Icon: FiCheckCircle },
  info: { cls: "border-sky-500/30 bg-sky-500/10 text-sky-800 dark:text-sky-300", Icon: FiInfo },
  warning: { cls: "border-amber-500/30 bg-amber-500/10 text-amber-800 dark:text-amber-300", Icon: FiAlertTriangle },
};

export default function Alert({
  children,
  tone = "error",
  className = "",
}: {
  children: React.ReactNode;
  tone?: keyof typeof TONES;
  className?: string;
}) {
  const { cls, Icon } = TONES[tone];
  return (
    <div role={tone === "error" ? "alert" : "status"} className={`flex gap-2.5 rounded-xl border px-3.5 py-3 text-sm ${cls} ${className}`}>
      <Icon className="mt-0.5 shrink-0" aria-hidden="true" />
      <div className="min-w-0">{children}</div>
    </div>
  );
}
