import "server-only";
import { GameType, Session, Table } from "../models";
import { sessionDTO, SESSION_POPULATE, type SessionDTO } from "./serialize";
import type { TablePricing } from "./constants";

export type TableState = "free" | "in_use" | "paused" | "reserved";

export interface FloorTable {
  id: string;
  name: string;
  kind: "snooker" | "pool";
  hourlyRate: number;
  pricing: TablePricing;
  /** The game type shown on the card for per-game tables. */
  defaultGame: GameTypeDTO | null;
  position: number;
  state: TableState;
  reservation: { name: string; phone?: string; at: string; note?: string } | null;
  session: SessionDTO | null;
}

/**
 * Live state is derived, never stored: a table is in use/paused because an
 * open session points at it. That keeps the table and session from ever
 * disagreeing, even after a crash or a double click.
 */
export interface GameTypeDTO {
  id: string;
  name: string;
  unit: string;
  price: number;
  active: boolean;
}

export async function listGameTypes(includeInactive = false): Promise<GameTypeDTO[]> {
  const list = await GameType.find(includeInactive ? {} : { active: true }).sort({ active: -1, position: 1, name: 1 }).lean();
  return list.map((g) => ({ id: String(g._id), name: g.name, unit: g.unit ?? "frame", price: g.price, active: g.active }));
}

export async function getFloor(): Promise<{ serverNow: string; tables: FloorTable[]; gameTypes: GameTypeDTO[] }> {
  const [tables, open, gameTypes] = await Promise.all([
    Table.find({ archived: false }).sort({ position: 1, name: 1 }).lean(),
    Session.find({ open: true }).populate(SESSION_POPULATE).lean(),
    listGameTypes(),
  ]);
  const byId = new Map(gameTypes.map((g) => [g.id, g]));
  const byTable = new Map(open.map((s) => [String(s.table), s]));
  return {
    serverNow: new Date().toISOString(),
    gameTypes,
    tables: tables.map((t) => {
      const s = byTable.get(String(t._id));
      const r = t.reservation;
      const state: TableState = s ? (s.status === "paused" ? "paused" : "in_use") : r ? "reserved" : "free";
      return {
        id: String(t._id),
        name: t.name,
        kind: (t.kind ?? "snooker") as "snooker" | "pool",
        hourlyRate: t.hourlyRate,
        pricing: (t.pricing ?? "hourly") as TablePricing,
        defaultGame: (t.defaultGameType && byId.get(String(t.defaultGameType))) || (t.pricing && t.pricing !== "hourly" ? gameTypes[0] ?? null : null),
        position: t.position ?? 0,
        state,
        reservation: r
          ? { name: r.name, phone: r.phone ?? undefined, at: new Date(r.at).toISOString(), note: r.note ?? undefined }
          : null,
        session: s ? sessionDTO(s) : null,
      };
    }),
  };
}
