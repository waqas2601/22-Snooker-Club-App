// Display formatting. Amounts are whole Pakistani rupees.

const num = new Intl.NumberFormat("en-PK", { maximumFractionDigits: 0 });

export function formatMoney(amount: number, currency = "PKR"): string {
  const sign = amount < 0 ? "−" : "";
  const prefix = currency === "PKR" ? "Rs" : currency;
  return `${sign}${prefix} ${num.format(Math.abs(Math.round(amount)))}`;
}

export function formatNumber(n: number): string {
  return num.format(n);
}

export function formatPercent(n: number, digits = 0): string {
  return `${n.toFixed(digits)}%`;
}

export function formatDateTime(d: Date | string | number, tz: string): string {
  return new Date(d).toLocaleString("en-GB", {
    timeZone: tz,
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  });
}

export function formatDate(d: Date | string | number, tz: string): string {
  return new Date(d).toLocaleDateString("en-GB", {
    timeZone: tz,
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

export function formatTime(d: Date | string | number, tz: string): string {
  return new Date(d).toLocaleTimeString("en-GB", {
    timeZone: tz,
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  });
}

/** "2026-12-08" → "8 Dec" (business day keys carry no timezone). */
export function formatDayKey(key: string, withYear = false): string {
  return new Date(`${key}T12:00:00Z`).toLocaleDateString("en-GB", {
    timeZone: "UTC",
    day: "numeric",
    month: "short",
    ...(withYear ? { year: "numeric" } : {}),
  });
}

export function formatMonthKey(key: string): string {
  return new Date(`${key}-15T12:00:00Z`).toLocaleDateString("en-GB", {
    timeZone: "UTC",
    month: "short",
    year: "2-digit",
  });
}

export function formatHour(h: number): string {
  const suffix = h < 12 ? "am" : "pm";
  const hh = h % 12 === 0 ? 12 : h % 12;
  return `${hh}${suffix}`;
}

export function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]!.toUpperCase())
    .join("");
}
