import { Settings } from "../models";

export interface OpeningHours {
  day: number;
  open: string;
  close: string;
  closed: boolean;
}

export interface ClubSettings {
  clubName: string;
  address: string;
  phone: string;
  currency: string;
  timezone: string;
  dayStartHour: number;
  defaultHourlyRate: number;
  minimumMinutes: number;
  staffMaxDiscountPercent: number;
  memberDiscountPercent: { silver: number; gold: number };
  openingHours: OpeningHours[];
  receiptFooter: string;
  creditOverdueDays: number;
}

export const DEFAULT_OPENING_HOURS: OpeningHours[] = [0, 1, 2, 3, 4, 5, 6].map((day) => ({
  day,
  open: day === 5 ? "14:00" : "12:00", // Friday opens after Jumu'ah
  close: "02:00",
  closed: false,
}));

export const DEFAULT_SETTINGS: ClubSettings = {
  clubName: "My Snooker Club",
  address: "",
  phone: "",
  currency: "PKR",
  timezone: "Asia/Karachi",
  dayStartHour: 6,
  defaultHourlyRate: 500,
  minimumMinutes: 15,
  staffMaxDiscountPercent: 10,
  memberDiscountPercent: { silver: 5, gold: 10 },
  openingHours: DEFAULT_OPENING_HOURS,
  receiptFooter: "Thank you for playing with us!",
  creditOverdueDays: 30,
};

/** Club settings with defaults filled in. Never throws for a missing document. */
export async function getSettings(): Promise<ClubSettings> {
  const doc = await Settings.findOne({ key: "club" }).lean<Partial<ClubSettings>>();
  const merged: ClubSettings = { ...DEFAULT_SETTINGS };
  if (doc) {
    for (const k of Object.keys(DEFAULT_SETTINGS) as (keyof ClubSettings)[]) {
      const v = doc[k];
      if (v !== undefined && v !== null) (merged as unknown as Record<string, unknown>)[k] = v;
    }
  }
  if (!merged.openingHours || merged.openingHours.length !== 7) merged.openingHours = DEFAULT_OPENING_HOURS;
  merged.openingHours = [...merged.openingHours]
    .map(({ day, open, close, closed }) => ({ day, open, close, closed: !!closed }))
    .sort((a, b) => a.day - b.day);
  merged.memberDiscountPercent = {
    silver: merged.memberDiscountPercent?.silver ?? 5,
    gold: merged.memberDiscountPercent?.gold ?? 10,
  };
  return merged;
}
