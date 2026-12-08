"use client";

import {
  FiCalendar,
  FiCoffee,
  FiEdit2,
  FiMinus,
  FiMoreHorizontal,
  FiPause,
  FiPlay,
  FiPlus,
  FiRepeat,
  FiSquare,
  FiTrash2,
  FiUser,
  FiXCircle,
} from "react-icons/fi";
import type { FloorTable, GameTypeDTO } from "@/lib/floor";
import { tablePriceLabel } from "@/lib/pricing";
import { computeBill } from "@/lib/billing";
import { formatMoney, formatTime } from "@/lib/format";
import { formatClock } from "@/lib/time";
import Badge, { type BadgeTone } from "@/components/ui/Badge";
import Menu from "@/components/ui/Menu";
import { useApp } from "@/components/shell/AppContext";

export type CardAction =
  | "start"
  | "reserve"
  | "cancelReservation"
  | "pause"
  | "resume"
  | "checkout"
  | "extras"
  | "move"
  | "void"
  | "edit"
  | "remove";

const STATE: Record<FloorTable["state"], { label: string; tone: BadgeTone; felt: string }> = {
  free: { label: "Free", tone: "green", felt: "#127a4f" },
  in_use: { label: "In use", tone: "blue", felt: "#0f6a45" },
  paused: { label: "Paused", tone: "amber", felt: "#3d5a4c" },
  reserved: { label: "Reserved", tone: "violet", felt: "#245f4a" },
};

function TableArt({ state, kind }: { state: FloorTable["state"]; kind: string }) {
  const felt = STATE[state].felt;
  return (
    <svg viewBox="0 0 200 64" className="w-full h-14" aria-hidden="true" preserveAspectRatio="none">
      <rect x="1" y="1" width="198" height="62" rx="10" fill="#4a2e1a" />
      <rect x="7" y="7" width="186" height="50" rx="6" fill={felt} />
      {[
        [9, 9],
        [100, 7],
        [191, 9],
        [9, 55],
        [100, 57],
        [191, 55],
      ].map(([x, y], i) => (
        <circle key={i} cx={x} cy={y} r="4.2" fill="#0a0f0d" />
      ))}
      {kind === "snooker" && (
        <>
          <line x1="48" y1="7" x2="48" y2="57" stroke="#fff" strokeOpacity=".25" />
          <path d="M48 22 A10 10 0 0 0 48 42" stroke="#fff" strokeOpacity=".25" fill="none" />
        </>
      )}
      {state === "in_use" && (
        <>
          <circle cx="140" cy="32" r="4" fill="#d83b3b" />
          <circle cx="147" cy="28" r="4" fill="#d83b3b" />
          <circle cx="147" cy="36" r="4" fill="#d83b3b" />
          <circle cx="70" cy="30" r="4" fill="#f5f5f0" />
        </>
      )}
    </svg>
  );
}

export default function TableCard({
  table,
  now,
  onAction,
  onGame,
  gameTypes,
  busy,
}: {
  table: FloorTable;
  now: number;
  onAction: (a: CardAction, t: FloorTable) => void;
  onGame: (t: FloorTable, gameTypeId: string, delta: number) => void;
  gameTypes: GameTypeDTO[];
  busy: boolean;
}) {
  const { settings, can } = useApp();
  const tz = settings.timezone;
  const s = table.session;
  const st = STATE[table.state];

  const bill = s
    ? computeBill({ segments: s.segments, at: now, minimumMinutes: settings.minimumMinutes, pricing: s.pricing, games: s.games, items: s.items })
    : null;
  const perGame = s?.pricing === "per_game";
  // The table's own game type plus anything already counted; other types can be added from a picker.
  const counters: { id: string; name: string; unit: string; price: number; count: number }[] = [];
  if (perGame) {
    const def = table.defaultGame && gameTypes.find((g) => g.id === table.defaultGame!.id);
    if (def) counters.push({ id: def.id, name: def.name, unit: def.unit, price: def.price, count: 0 });
    for (const x of s!.games) {
      const existing = counters.find((c) => c.id === x.gameTypeId);
      if (existing) Object.assign(existing, { price: x.price, count: x.count });
      else if (x.count > 0 || gameTypes.some((g) => g.id === x.gameTypeId)) counters.push({ id: x.gameTypeId, name: x.name, unit: x.unit, price: x.price, count: x.count });
    }
    if (counters.length === 0 && gameTypes[0]) counters.push({ ...gameTypes[0], count: 0 });
  }
  const others = gameTypes.filter((g) => !counters.some((c) => c.id === g.id));
  const playedMs = bill ? bill.playedMinutes * 60_000 : 0;
  const pausedSince = s?.status === "paused" ? s.segments[s.segments.length - 1]?.end : null;
  const itemCount = s?.items.reduce((a, i) => a + i.qty, 0) ?? 0;
  const reservedIn = table.reservation ? Math.round((new Date(table.reservation.at).getTime() - now) / 60_000) : 0;

  return (
    <article className="card flex flex-col overflow-hidden" aria-labelledby={`t-${table.id}`}>
      <div className="px-4 pt-4">
        <TableArt state={table.state} kind={table.kind} />
      </div>
      <div className="px-4 pt-3 flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 id={`t-${table.id}`} className="font-semibold text-ink truncate">
            {table.name}
          </h3>
          <p className="text-xs subtle">
            {table.kind === "pool" ? "Pool" : "Snooker"} · {tablePriceLabel(table)}
          </p>
        </div>
        <Badge tone={st.tone} dot>
          {st.label}
        </Badge>
      </div>

      <div className="px-4 py-3 flex-1 min-h-[104px]">
        {s && bill && (
          <div className="space-y-2">
            <div className="flex items-end justify-between gap-3">
              <div>
                <p className="text-[11px] subtle">
                  {perGame ? "Per game · time on table" : s.status === "paused" ? "Played (paused)" : "Playing"}
                  {perGame && s.status === "paused" && " (paused)"}
                </p>
                <p className={`font-mono text-2xl font-bold tabular-nums ${s.status === "paused" ? "text-amber-600 dark:text-amber-400" : "text-ink"}`} aria-label={`Time played ${formatClock(playedMs)}`}>
                  {formatClock(playedMs)}
                </p>
              </div>
              <div className="text-right">
                <p className="text-[11px] subtle">Bill so far</p>
                <p className="text-lg font-bold tabular-nums text-ink">{formatMoney(bill.subtotal)}</p>
              </div>
            </div>
            {perGame && (
              <ul className="rounded-xl border border-line divide-y divide-[var(--border)]" aria-label={`Games counted on ${table.name}`}>
                {counters.map((g) => (
                  <li key={g.id} className="flex items-center gap-2 px-2.5 py-1.5">
                    <span className="flex-1 min-w-0 text-sm">
                      <span className="font-medium">{g.name}</span>
                      <span className="text-xs subtle"> · {formatMoney(g.price)}/{g.unit}</span>
                    </span>
                    <button
                      type="button"
                      className="btn btn-secondary btn-icon h-7 w-7"
                      disabled={busy || g.count === 0}
                      onClick={() => onGame(table, g.id, -1)}
                      aria-label={`Remove one ${g.name} from ${table.name}`}
                    >
                      <FiMinus />
                    </button>
                    <span className="w-7 text-center font-bold tabular-nums" aria-live="polite" aria-label={`${g.count} ${g.name}`}>
                      {g.count}
                    </span>
                    <button
                      type="button"
                      className="btn btn-secondary btn-icon h-7 w-7"
                      disabled={busy}
                      onClick={() => onGame(table, g.id, 1)}
                      aria-label={`Add one ${g.name} to ${table.name}`}
                    >
                      <FiPlus />
                    </button>
                  </li>
                ))}
                {others.length > 0 && (
                  <li className="px-2.5 py-1.5">
                    <label className="sr-only" htmlFor={`other-${table.id}`}>
                      Count another game type on {table.name}
                    </label>
                    <select
                      id={`other-${table.id}`}
                      className="input h-8 text-xs"
                      value=""
                      disabled={busy}
                      onChange={(e) => e.target.value && onGame(table, e.target.value, 1)}
                    >
                      <option value="">+ Another game…</option>
                      {others.map((g) => (
                        <option key={g.id} value={g.id}>
                          {g.name} ({formatMoney(g.price)}/{g.unit})
                        </option>
                      ))}
                    </select>
                  </li>
                )}
              </ul>
            )}
            <p className="text-sm text-ink-2 flex items-center gap-1.5 truncate">
              <FiUser className="shrink-0" aria-hidden="true" />
              <span className="truncate">
                {s.customer?.name ?? s.customerName ?? "Walk-in"}
                {s.players.length > 0 && <span className="subtle"> · {s.players.join(", ")}</span>}
              </span>
            </p>
            <p className="text-xs subtle">
              Started {formatTime(s.startedAt, tz)}
              {pausedSince && <> · paused at {formatTime(pausedSince, tz)}</>}
              {itemCount > 0 && (
                <>
                  {" "}
                  · {itemCount} extra{itemCount === 1 ? "" : "s"} ({formatMoney(bill.extrasTotal)})
                </>
              )}
              {s.segments.length > 1 && <> · {s.segments.length} segments</>}
            </p>
          </div>
        )}
        {!s && table.reservation && (
          <div className="rounded-xl bg-violet-500/8 border border-violet-500/20 px-3 py-2.5 text-sm">
            <p className="font-semibold text-ink flex items-center gap-1.5">
              <FiCalendar aria-hidden="true" /> {table.reservation.name}
            </p>
            <p className="text-xs muted mt-0.5">
              {formatTime(table.reservation.at, tz)}
              {reservedIn > 0 ? ` · in ${reservedIn} min` : reservedIn < -15 ? ` · ${-reservedIn} min late` : " · due now"}
              {table.reservation.phone && ` · ${table.reservation.phone}`}
            </p>
            {table.reservation.note && <p className="text-xs subtle mt-0.5 truncate">{table.reservation.note}</p>}
          </div>
        )}
        {!s && !table.reservation && <p className="text-sm subtle">Ready for the next game.</p>}
      </div>

      <div className="px-4 pb-4 flex items-center gap-2">
        {table.state === "in_use" && (
          <>
            <button type="button" className="btn btn-secondary flex-1" disabled={busy} onClick={() => onAction("pause", table)}>
              <FiPause aria-hidden="true" /> Pause
            </button>
            <button type="button" className="btn btn-primary flex-1" disabled={busy} onClick={() => onAction("checkout", table)}>
              <FiSquare aria-hidden="true" /> Stop &amp; bill
            </button>
          </>
        )}
        {table.state === "paused" && (
          <>
            <button type="button" className="btn btn-secondary flex-1" disabled={busy} onClick={() => onAction("resume", table)}>
              <FiPlay aria-hidden="true" /> Resume
            </button>
            <button type="button" className="btn btn-primary flex-1" disabled={busy} onClick={() => onAction("checkout", table)}>
              <FiSquare aria-hidden="true" /> Bill
            </button>
          </>
        )}
        {(table.state === "free" || table.state === "reserved") && (
          <>
            <button type="button" className="btn btn-primary flex-1" disabled={busy} onClick={() => onAction("start", table)}>
              <FiPlay aria-hidden="true" /> Start game
            </button>
            {table.state === "free" ? (
              <button type="button" className="btn btn-secondary" disabled={busy} onClick={() => onAction("reserve", table)}>
                <FiCalendar aria-hidden="true" /> Reserve
              </button>
            ) : (
              <button type="button" className="btn btn-secondary" disabled={busy} onClick={() => onAction("cancelReservation", table)}>
                <FiXCircle aria-hidden="true" /> Cancel
              </button>
            )}
          </>
        )}
        <Menu
          label={`More actions for ${table.name}`}
          trigger={<FiMoreHorizontal aria-hidden="true" />}
          items={[
            { label: "Add / edit extras", icon: FiCoffee, onSelect: () => onAction("extras", table), hidden: !s },
            { label: "Move to another table", icon: FiRepeat, onSelect: () => onAction("move", table), hidden: !s },
            { label: "Edit reservation", icon: FiCalendar, onSelect: () => onAction("reserve", table), hidden: table.state !== "reserved" },
            { label: "Edit table", icon: FiEdit2, onSelect: () => onAction("edit", table), hidden: !can("manager") },
            { label: "Void this game", icon: FiXCircle, onSelect: () => onAction("void", table), danger: true, hidden: !s || !can("manager") },
            { label: "Remove table", icon: FiTrash2, onSelect: () => onAction("remove", table), danger: true, hidden: !!s || !can("manager") },
          ]}
        />
      </div>
    </article>
  );
}
