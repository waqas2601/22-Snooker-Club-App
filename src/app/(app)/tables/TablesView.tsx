"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { FiGrid, FiPlus, FiRefreshCw } from "react-icons/fi";
import PageHeader from "@/components/shell/PageHeader";
import { useApp } from "@/components/shell/AppContext";
import ConfirmDialog from "@/components/ui/ConfirmDialog";
import { EmptyState, ErrorState } from "@/components/ui/States";
import { useToast } from "@/components/ui/Toast";
import { api, useApi } from "@/lib/client/api";
import type { FloorTable, GameTypeDTO, TableState } from "@/lib/floor";
import { formatMoney } from "@/lib/format";
import { computeBill } from "@/lib/billing";
import TableCard, { type CardAction } from "./TableCard";
import CheckoutModal from "./CheckoutModal";
import { ExtrasModal, MoveModal, ReserveModal, StartModal, TableFormModal } from "./TableModals";

type Floor = { serverNow: string; tables: FloorTable[]; gameTypes: GameTypeDTO[] };
type Dialog = { kind: CardAction | "add"; tableId: string | null } | null;

const FILTERS: { key: TableState | "all"; label: string }[] = [
  { key: "all", label: "All" },
  { key: "free", label: "Free" },
  { key: "in_use", label: "In use" },
  { key: "paused", label: "Paused" },
  { key: "reserved", label: "Reserved" },
];

export default function TablesView() {
  const { can, settings } = useApp();
  const toast = useToast();
  const { data, error, loading, reload } = useApi<Floor>("/api/tables", { refreshMs: 10_000 });
  const [now, setNow] = useState(() => Date.now());
  const [dialog, setDialog] = useState<Dialog>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [filter, setFilter] = useState<TableState | "all">("all");

  // Server clock offset so timers are right even if this device's clock is off.
  const offset = useMemo(() => (data ? new Date(data.serverNow).getTime() - Date.now() : 0), [data]);
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  const tables = useMemo(() => data?.tables ?? [], [data]);
  const current = dialog?.tableId ? tables.find((t) => t.id === dialog.tableId) ?? null : null;
  const close = () => setDialog(null);
  const finished = useCallback(
    (msg: string) => {
      setDialog(null);
      if (msg) toast(msg);
      reload(true);
    },
    [reload, toast],
  );

  const quick = async (table: FloorTable, path: string, body: unknown, msg: string) => {
    setBusyId(table.id);
    try {
      await api(path, { method: path.startsWith("/api/tables") ? "PATCH" : "POST", body });
      toast(msg);
    } catch (e) {
      toast((e as Error).message, "error");
    } finally {
      setBusyId(null);
      reload(true);
    }
  };

  const onGame = async (table: FloorTable, gameTypeId: string, delta: number) => {
    setBusyId(table.id);
    try {
      await api(`/api/sessions/${table.session!.id}/games`, { body: { gameTypeId, delta } });
      await reload(true);
    } catch (e) {
      toast((e as Error).message, "error");
    } finally {
      setBusyId(null);
    }
  };

  const onAction = (a: CardAction, t: FloorTable) => {
    if (a === "pause") return quick(t, `/api/sessions/${t.session!.id}/pause`, {}, `${t.name} paused. The clock has stopped.`);
    if (a === "resume") return quick(t, `/api/sessions/${t.session!.id}/resume`, {}, `${t.name} resumed.`);
    setDialog({ kind: a, tableId: t.id });
  };

  const counts = useMemo(() => {
    const c = { free: 0, in_use: 0, paused: 0, reserved: 0 } as Record<TableState, number>;
    for (const t of tables) c[t.state]++;
    return c;
  }, [tables]);
  const shown = filter === "all" ? tables : tables.filter((t) => t.state === filter);
  const t2 = now + offset;
  const running = tables.reduce(
    (a, t) =>
      t.session
        ? a +
          computeBill({
            segments: t.session.segments,
            at: t2,
            minimumMinutes: settings.minimumMinutes,
            pricing: t.session.pricing,
            games: t.session.games,
            items: t.session.items,
          }).subtotal
        : a,
    0,
  );

  return (
    <>
      <PageHeader
        title="Tables"
        description={
          data
            ? `${counts.in_use} in use · ${counts.paused} paused · ${counts.reserved} reserved · ${counts.free} free`
            : "Live status of every table"
        }
        actions={
          <>
            <button type="button" className="btn btn-secondary" onClick={() => reload()} aria-label="Refresh tables">
              <FiRefreshCw aria-hidden="true" className={loading ? "animate-spin" : ""} />
              <span className="hidden sm:inline">Refresh</span>
            </button>
            {can("manager") && (
              <button type="button" className="btn btn-primary" onClick={() => setDialog({ kind: "add", tableId: null })}>
                <FiPlus aria-hidden="true" /> Add table
              </button>
            )}
          </>
        }
      />

      {data && tables.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div className="segmented overflow-x-auto max-w-full" role="group" aria-label="Filter tables">
            {FILTERS.map((f) => (
              <button key={f.key} type="button" aria-pressed={filter === f.key} onClick={() => setFilter(f.key)}>
                {f.label}
                {f.key !== "all" && <span className="ml-1 tabular-nums subtle">{counts[f.key]}</span>}
              </button>
            ))}
          </div>
          {counts.in_use + counts.paused > 0 && (
            <p className="text-sm muted">
              Running bills:{" "}
              <strong className="text-ink tabular-nums">
                {formatMoney(running)}
              </strong>
            </p>
          )}
        </div>
      )}

      {error && !data && (
        <div className="card">
          <ErrorState message={error} onRetry={() => reload()} />
        </div>
      )}

      {!data && !error && (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4" aria-busy="true">
          {Array.from({ length: 8 }, (_, i) => (
            <div key={i} className="skeleton h-72 rounded-2xl" />
          ))}
        </div>
      )}

      {data && tables.length === 0 && (
        <div className="card">
          <EmptyState
            icon={FiGrid}
            title="No tables yet"
            action={
              can("manager") ? (
                <button type="button" className="btn btn-primary" onClick={() => setDialog({ kind: "add", tableId: null })}>
                  <FiPlus aria-hidden="true" /> Add your first table
                </button>
              ) : undefined
            }
          >
            {can("manager") ? "Add the club's tables and their hourly rates to start running games." : "Ask a manager to add the club's tables."}
          </EmptyState>
        </div>
      )}

      {data && tables.length > 0 && shown.length === 0 && <p className="text-sm muted py-10 text-center">No tables are {FILTERS.find((f) => f.key === filter)?.label.toLowerCase()} right now.</p>}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
        {shown.map((t) => (
          <TableCard key={t.id} table={t} now={t2} onAction={onAction} onGame={onGame} gameTypes={data?.gameTypes ?? []} busy={busyId === t.id} />
        ))}
      </div>

      <StartModal table={dialog?.kind === "start" ? current : null} onClose={close} onDone={finished} />
      <ReserveModal table={dialog?.kind === "reserve" ? current : null} onClose={close} onDone={finished} />
      <ExtrasModal table={dialog?.kind === "extras" ? current : null} onClose={close} onDone={finished} />
      <MoveModal table={dialog?.kind === "move" ? current : null} tables={tables} onClose={close} onDone={finished} />
      <TableFormModal
        open={dialog?.kind === "add" || dialog?.kind === "edit"}
        table={dialog?.kind === "edit" ? current : null}
        gameTypes={data?.gameTypes ?? []}
        onClose={close}
        onDone={finished}
      />
      {dialog?.kind === "checkout" && current && (
        <CheckoutModal
          key={current.id}
          table={current}
          serverOffset={offset}
          onClose={close}
          onDone={finished}
          onEditExtras={() => setDialog({ kind: "extras", tableId: current.id })}
        />
      )}
      <ConfirmDialog
        open={dialog?.kind === "cancelReservation"}
        onClose={close}
        title="Cancel reservation?"
        message={current?.reservation ? `The reservation for ${current.reservation.name} on ${current.name} will be removed.` : ""}
        confirmLabel="Cancel reservation"
        tone="warning"
        onConfirm={async () => {
          await api(`/api/tables/${current!.id}`, { method: "PATCH", body: { reservation: null } });
          finished("Reservation cancelled.");
        }}
      />
      <ConfirmDialog
        open={dialog?.kind === "void"}
        onClose={close}
        title={`Void the game on ${current?.name ?? ""}?`}
        message="The game ends with no charge and the table is freed. This is recorded with your name and reason."
        confirmLabel="Void game"
        reasonLabel="Reason"
        onConfirm={async (reason) => {
          await api(`/api/sessions/${current!.session!.id}/void`, { body: { reason } });
          finished("Game voided.");
        }}
      />
      <ConfirmDialog
        open={dialog?.kind === "remove"}
        onClose={close}
        title={`Remove ${current?.name ?? ""}?`}
        message="The table disappears from the floor. Its past games stay in history and reports."
        confirmLabel="Remove table"
        onConfirm={async () => {
          await api(`/api/tables/${current!.id}`, { method: "DELETE" });
          finished(`${current!.name} removed.`);
        }}
      />
    </>
  );
}
