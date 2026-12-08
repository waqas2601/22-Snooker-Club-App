const TONES = {
  green: "bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 ring-emerald-500/25",
  red: "bg-red-500/12 text-red-700 dark:text-red-300 ring-red-500/25",
  amber: "bg-amber-500/15 text-amber-800 dark:text-amber-300 ring-amber-500/30",
  blue: "bg-sky-500/12 text-sky-700 dark:text-sky-300 ring-sky-500/25",
  violet: "bg-violet-500/12 text-violet-700 dark:text-violet-300 ring-violet-500/25",
  gray: "bg-slate-500/10 text-slate-600 dark:text-slate-300 ring-slate-500/20",
  gold: "bg-yellow-400/20 text-yellow-800 dark:text-yellow-300 ring-yellow-500/30",
};
export type BadgeTone = keyof typeof TONES;

export default function Badge({ children, tone = "gray", dot }: { children: React.ReactNode; tone?: BadgeTone; dot?: boolean }) {
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ring-inset whitespace-nowrap ${TONES[tone]}`}>
      {dot && <span className="h-1.5 w-1.5 rounded-full bg-current" aria-hidden="true" />}
      {children}
    </span>
  );
}
