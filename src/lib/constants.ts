// Shared constants used by both the server and the browser.

export const ROLES = ["staff", "manager", "owner"] as const;
export type Role = (typeof ROLES)[number];

export const ROLE_LABELS: Record<Role, string> = {
  owner: "Owner",
  manager: "Manager",
  staff: "Staff",
};

/** True when `role` is at least `min` in the owner > manager > staff ladder. */
export function hasRole(role: Role, min: Role): boolean {
  return ROLES.indexOf(role) >= ROLES.indexOf(min);
}

export const PAYMENT_METHODS = ["cash", "card", "bank_transfer", "wallet", "account", "credit"] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

export const PAYMENT_LABELS: Record<PaymentMethod, string> = {
  cash: "Cash",
  card: "Card",
  bank_transfer: "Bank transfer",
  wallet: "EasyPaisa / JazzCash",
  account: "Prepaid balance",
  credit: "Pay later (credit)",
};

/** Methods that need a registered customer attached to the payment. */
export const CUSTOMER_METHODS: readonly PaymentMethod[] = ["account", "credit"];

/** Methods that can be used to top up a prepaid balance. */
export const TOPUP_METHODS = ["cash", "card", "bank_transfer", "wallet"] as const;
export type TopupMethod = (typeof TOPUP_METHODS)[number];

/** Repayment methods for credit (udhaar). */
export const REPAY_METHODS = TOPUP_METHODS;

/** How a table charges. "both" lets staff choose when the game starts. */
export const TABLE_PRICING = ["hourly", "per_game", "both"] as const;
export type TablePricing = (typeof TABLE_PRICING)[number];
export const SESSION_PRICING = ["hourly", "per_game"] as const;
export type SessionPricing = (typeof SESSION_PRICING)[number];
export const PRICING_LABELS: Record<SessionPricing, string> = { hourly: "Hourly", per_game: "Per game" };
export const TABLE_PRICING_LABELS: Record<TablePricing, string> = {
  hourly: "Hourly only",
  per_game: "Per game only",
  both: "Hourly or per game",
};

export const SPLIT_MODES = ["equal", "loser", "teams", "custom"] as const;
export type SplitMode = (typeof SPLIT_MODES)[number];
export const SPLIT_LABELS: Record<SplitMode, string> = {
  equal: "Split equally",
  loser: "Loser pays",
  teams: "Losing team pays",
  custom: "Custom amounts",
};

export const MEMBERSHIPS = ["none", "silver", "gold"] as const;
export type Membership = (typeof MEMBERSHIPS)[number];
export const MEMBERSHIP_LABELS: Record<Membership, string> = {
  none: "Walk-in",
  silver: "Silver",
  gold: "Gold",
};

export const PRODUCT_CATEGORIES = ["drink", "snack", "other"] as const;
export type ProductCategory = (typeof PRODUCT_CATEGORIES)[number];
export const CATEGORY_LABELS: Record<ProductCategory, string> = {
  drink: "Drinks",
  snack: "Snacks",
  other: "Other",
};

export const SESSION_STATUSES = ["active", "paused", "completed", "void"] as const;
export type SessionStatus = (typeof SESSION_STATUSES)[number];

export const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

export const TIMEZONES = [
  "Asia/Karachi",
  "Asia/Dubai",
  "Asia/Riyadh",
  "Europe/London",
  "UTC",
] as const;

export const SESSION_COOKIE = "scm_session";

/** Label for a session's payment method, including split bills. */
export function methodLabel(m: PaymentMethod | "split" | null | undefined): string {
  if (!m) return "—";
  return m === "split" ? "Split bill" : PAYMENT_LABELS[m];
}
