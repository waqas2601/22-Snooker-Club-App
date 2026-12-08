// Timezone-aware date helpers. Everything a person sees as "a day" is a
// *business day* in the club's timezone: the day starts at `dayStartHour`
// (06:00 by default) so a session that ends at 1 am still counts towards the
// evening it belongs to. Works the same in the browser and on the server,
// whatever timezone the machine itself is set to.

const MS_MIN = 60_000;
const MS_HOUR = 3_600_000;
const MS_DAY = 86_400_000;

const partsCache = new Map<string, Intl.DateTimeFormat>();
function partsFormatter(tz: string) {
  let f = partsCache.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat("en-US", {
      timeZone: tz,
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
    partsCache.set(tz, f);
  }
  return f;
}

/** Offset of `tz` from UTC at instant `t`, in ms (Karachi → +5h). */
export function tzOffsetMs(t: number, tz: string): number {
  const p: Record<string, number> = {};
  for (const part of partsFormatter(tz).formatToParts(new Date(t))) {
    if (part.type !== "literal") p[part.type] = Number(part.value);
  }
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  return asUtc - Math.floor(t / 1000) * 1000;
}

/** Local wall-clock fields of instant `t` in `tz`. */
export function zoned(t: number, tz: string) {
  const d = new Date(t + tzOffsetMs(t, tz));
  return {
    year: d.getUTCFullYear(),
    month: d.getUTCMonth() + 1,
    day: d.getUTCDate(),
    hour: d.getUTCHours(),
    minute: d.getUTCMinutes(),
    weekday: d.getUTCDay(),
  };
}

/** The instant at which local wall-clock time `y-m-d h:00` happens in `tz`. */
export function zonedInstant(y: number, m: number, d: number, h: number, tz: string, min = 0): number {
  const guess = Date.UTC(y, m - 1, d, h, min);
  const first = guess - tzOffsetMs(guess, tz);
  // Second pass corrects for DST changes between guess and result.
  return guess - tzOffsetMs(first, tz);
}

const pad = (n: number) => String(n).padStart(2, "0");

/** "YYYY-MM-DD" of the business day containing instant `t`. */
export function businessDayKey(t: number, tz: string, dayStartHour: number): string {
  const z = zoned(t - dayStartHour * MS_HOUR, tz);
  return `${z.year}-${pad(z.month)}-${pad(z.day)}`;
}

/** Start instant of business day "YYYY-MM-DD". */
export function businessDayStart(key: string, tz: string, dayStartHour: number): number {
  const [y, m, d] = key.split("-").map(Number);
  return zonedInstant(y, m, d, dayStartHour, tz);
}

/** Adds `n` days to a "YYYY-MM-DD" key (calendar arithmetic, no timezone). */
export function addDays(key: string, n: number): string {
  const [y, m, d] = key.split("-").map(Number);
  const t = new Date(Date.UTC(y, m - 1, d) + n * MS_DAY);
  return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`;
}

/** Days between two keys, inclusive of both ends. */
export function daysInclusive(from: string, to: string): number {
  const a = Date.parse(`${from}T00:00:00Z`);
  const b = Date.parse(`${to}T00:00:00Z`);
  return Math.round((b - a) / MS_DAY) + 1;
}

/** Weekday (0 = Sunday) of a "YYYY-MM-DD" key. */
export function weekdayOfKey(key: string): number {
  return new Date(`${key}T00:00:00Z`).getUTCDay();
}

/** [start, end) instants covering business days `from`..`to` inclusive. */
export function businessRange(from: string, to: string, tz: string, dayStartHour: number) {
  return {
    start: new Date(businessDayStart(from, tz, dayStartHour)),
    end: new Date(businessDayStart(addDays(to, 1), tz, dayStartHour)),
  };
}

export const isDayKey = (s: unknown): s is string =>
  typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`));

export function formatDuration(minutes: number): string {
  const m = Math.max(0, Math.round(minutes));
  const h = Math.floor(m / 60);
  const r = m % 60;
  if (h === 0) return `${r} min`;
  return r === 0 ? `${h} h` : `${h} h ${r} min`;
}

/** Live timer text, e.g. "1:05:09" or "12:04". */
export function formatClock(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  return h > 0 ? `${h}:${pad(m)}:${pad(sec)}` : `${pad(m)}:${pad(sec)}`;
}

/** "HH:MM" → minutes after midnight. */
export function hhmmToMinutes(s: string): number {
  const [h, m] = s.split(":").map(Number);
  return h * 60 + m;
}

export { MS_MIN, MS_HOUR, MS_DAY };

/** Instant → value for <input type="datetime-local"> in the club's timezone. */
export function toLocalInput(t: number, tz: string): string {
  const z = zoned(t, tz);
  return `${z.year}-${pad(z.month)}-${pad(z.day)}T${pad(z.hour)}:${pad(z.minute)}`;
}

/** <input type="datetime-local"> value (club wall-clock time) → instant. */
export function fromLocalInput(v: string, tz: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(v);
  if (!m) return null;
  return zonedInstant(+m[1], +m[2], +m[3], +m[4], tz, +m[5]);
}
