"use client";
// Browser-side fetch helpers: JSON in, JSON out, readable errors.
import { useCallback, useEffect, useRef, useState } from "react";

export class RequestError extends Error {
  constructor(
    message: string,
    public status: number,
    public fields?: Record<string, string>,
  ) {
    super(message);
  }
}

export async function api<T = unknown>(url: string, opts: { method?: string; body?: unknown } = {}): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, {
      method: opts.method ?? (opts.body !== undefined ? "POST" : "GET"),
      headers: opts.body !== undefined ? { "Content-Type": "application/json" } : undefined,
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
      cache: "no-store",
    });
  } catch {
    throw new RequestError("Can't reach the server. Check the connection and try again.", 0);
  }
  if (res.status === 401 && typeof window !== "undefined" && !url.startsWith("/api/auth/")) {
    window.location.href = `/login?next=${encodeURIComponent(window.location.pathname + window.location.search)}`;
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new RequestError(data.error ?? `Request failed (${res.status}).`, res.status, data.fields);
  }
  return data as T;
}

/** Loads `url` (pass null to skip), with loading/error state and a reload function. */
export function useApi<T>(url: string | null, opts: { refreshMs?: number } = {}) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState<boolean>(!!url);
  const latest = useRef(0);

  const load = useCallback(
    async (quiet = false) => {
      if (!url) return;
      const id = ++latest.current;
      if (!quiet) setLoading(true);
      try {
        const d = await api<T>(url);
        if (id === latest.current) {
          setData(d);
          setError(null);
        }
      } catch (e) {
        if (id === latest.current) setError((e as Error).message);
      } finally {
        if (id === latest.current) setLoading(false);
      }
    },
    [url],
  );

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (!opts.refreshMs || !url) return;
    const t = setInterval(() => {
      if (document.visibilityState === "visible") load(true);
    }, opts.refreshMs);
    const onVis = () => document.visibilityState === "visible" && load(true);
    document.addEventListener("visibilitychange", onVis);
    return () => {
      clearInterval(t);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [load, opts.refreshMs, url]);

  return { data, error, loading, reload: load, setData };
}

/** Builds a query string, skipping empty values. */
export function qs(params: Record<string, string | number | undefined | null>): string {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null && v !== "") p.set(k, String(v));
  const s = p.toString();
  return s ? `?${s}` : "";
}
