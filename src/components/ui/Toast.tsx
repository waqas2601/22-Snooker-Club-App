"use client";

import { createContext, useCallback, useContext, useState } from "react";
import { FiAlertTriangle, FiCheckCircle, FiX } from "react-icons/fi";

type Toast = { id: number; tone: "success" | "error"; text: string };
const Ctx = createContext<(text: string, tone?: Toast["tone"]) => void>(() => {});

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const push = useCallback((text: string, tone: Toast["tone"] = "success") => {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t.slice(-3), { id, tone, text }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), tone === "error" ? 7000 : 3500);
  }, []);
  return (
    <Ctx.Provider value={push}>
      {children}
      <div aria-live="polite" className="fixed z-[60] bottom-4 inset-x-4 sm:inset-x-auto sm:right-4 flex flex-col gap-2 sm:w-96 no-print">
        {toasts.map((t) => (
          <div
            key={t.id}
            role={t.tone === "error" ? "alert" : "status"}
            className="flex items-start gap-2.5 rounded-xl border border-line bg-surface shadow-pop px-4 py-3 text-sm"
          >
            {t.tone === "success" ? (
              <FiCheckCircle className="mt-0.5 text-emerald-600 shrink-0" aria-hidden="true" />
            ) : (
              <FiAlertTriangle className="mt-0.5 text-red-600 shrink-0" aria-hidden="true" />
            )}
            <span className="flex-1 text-ink">{t.text}</span>
            <button
              type="button"
              className="text-ink-3 hover:text-ink"
              aria-label="Dismiss"
              onClick={() => setToasts((x) => x.filter((y) => y.id !== t.id))}
            >
              <FiX />
            </button>
          </div>
        ))}
      </div>
    </Ctx.Provider>
  );
}

export const useToast = () => useContext(Ctx);
