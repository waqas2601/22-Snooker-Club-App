"use client";

import { useEffect, useId, useRef, useState } from "react";
import type { IconType } from "react-icons";

export interface MenuItem {
  label: string;
  icon?: IconType;
  onSelect: () => void;
  danger?: boolean;
  hidden?: boolean;
}

/** A small accessible dropdown menu (button + role="menu", arrow keys, Escape). */
export default function Menu({ label, trigger, items }: { label: string; trigger: React.ReactNode; items: MenuItem[] }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const btn = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const visible = items.filter((i) => !i.hidden);

  useEffect(() => {
    if (!open) return;
    const first = list.current?.querySelector<HTMLElement>('[role="menuitem"]');
    first?.focus();
    const onDoc = (e: MouseEvent) => {
      if (!list.current?.contains(e.target as Node) && !btn.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, [open]);

  const onKey = (e: React.KeyboardEvent) => {
    const nodes = Array.from(list.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? []);
    const i = nodes.indexOf(document.activeElement as HTMLElement);
    if (e.key === "ArrowDown") {
      e.preventDefault();
      nodes[(i + 1) % nodes.length]?.focus();
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      nodes[(i - 1 + nodes.length) % nodes.length]?.focus();
    } else if (e.key === "Escape" || e.key === "Tab") {
      e.stopPropagation();
      setOpen(false);
      btn.current?.focus();
    }
  };

  if (visible.length === 0) return null;
  return (
    <div className="relative">
      <button
        ref={btn}
        type="button"
        className="btn btn-secondary btn-icon"
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen((o) => !o)}
      >
        {trigger}
      </button>
      {open && (
        <div
          ref={list}
          id={id}
          role="menu"
          aria-label={label}
          onKeyDown={onKey}
          className="absolute right-0 bottom-full mb-1 z-20 min-w-48 rounded-xl border border-line bg-surface shadow-pop py-1"
        >
          {visible.map((item) => (
            <button
              key={item.label}
              type="button"
              role="menuitem"
              tabIndex={-1}
              className={`w-full flex items-center gap-2.5 px-3 py-2 text-sm text-left hover:bg-surface-2 focus:bg-surface-2 focus:outline-none ${
                item.danger ? "text-red-600 dark:text-red-400" : "text-ink"
              }`}
              onClick={() => {
                setOpen(false);
                item.onSelect();
              }}
            >
              {item.icon && <item.icon aria-hidden="true" />}
              {item.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
