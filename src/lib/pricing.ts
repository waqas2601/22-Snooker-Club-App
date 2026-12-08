// Display helpers for table pricing (shared by browser and server).
import { formatMoney } from "./format";

interface PricedTable {
  pricing: "hourly" | "per_game" | "both";
  hourlyRate: number;
  defaultGame: { price: number; unit: string } | null;
}

/** "Rs 600/hr", "Rs 150/frame" or "Rs 500/hr or Rs 150/frame". */
export function tablePriceLabel(t: PricedTable): string {
  const hourly = `${formatMoney(t.hourlyRate)}/hr`;
  const game = t.defaultGame ? `${formatMoney(t.defaultGame.price)}/${t.defaultGame.unit}` : "per game";
  if (t.pricing === "hourly") return hourly;
  if (t.pricing === "per_game") return game;
  return `${hourly} or ${game}`;
}
