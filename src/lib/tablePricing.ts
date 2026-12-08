import "server-only";
import { isValidObjectId } from "mongoose";
import { GameType } from "../models";
import { ApiError } from "./errors";
import type { TablePricing } from "./constants";

/** Checks a table's pricing settings make sense together; returns the default game type id to store. */
export async function checkTablePricing(pricing: TablePricing, hourlyRate: number, defaultGameType: string | null | undefined) {
  if (pricing !== "per_game" && !(hourlyRate > 0)) {
    throw new ApiError(400, "Rate per hour: must be more than zero for hourly tables.", { hourlyRate: "must be more than zero" });
  }
  if (pricing === "hourly") return null;
  if (defaultGameType) {
    if (!isValidObjectId(defaultGameType) || !(await GameType.exists({ _id: defaultGameType, active: true }))) {
      throw new ApiError(400, "That game type isn't available any more.");
    }
    return defaultGameType;
  }
  const first = await GameType.findOne({ active: true }).sort({ position: 1 }).select("_id").lean();
  if (!first) throw new ApiError(400, "Add a game type (for example Frame) in Settings before using per-game pricing.");
  return String(first._id);
}
