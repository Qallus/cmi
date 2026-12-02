"use client";

// Pieces the Yellow Bus slide-out uses: copy buttons and a secret that hides
// itself after 30 seconds.
import * as React from "react";
import { Check, Copy, Eye, EyeOff, Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";

export const HIDE_AFTER_MS = 30_000;
const iconBtn = "inline-grid size-7 shrink-0 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-50";

export async function api<T>(url: string, method = "GET", body?: unknown): Promise<T> {
  const res = await fetch(url, { method, cache: "no-store", headers: body ? { "Content-Type": "application/json" } : undefined, body: body ? JSON.stringify(body) : undefined });
  const j = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(j.error ?? "Something went wrong.");
  return j as T;
}

export function CopyButton({ value, label }: { value: string; label: string }) {
  const [done, setDone] = React.useState(false);
  return (
    <button type="button" className={iconBtn} title={`Copy ${label}`} aria-label={`Copy ${label}`}
      onClick={() => { void navigator.clipboard.writeText(value).then(() => { setDone(true); setTimeout(() => setDone(false), 1500); }); }}>
      {done ? <Check className="size-4" /> : <Copy className="size-4" />}
    </button>
  );
}

/** A saved password or secure note. Fetched only on Show or Copy (both logged). */
export function Secret({ itemId, field, has, multiline }: { itemId: string; field: "password" | "notes"; has: boolean; multiline?: boolean }) {
  const [value, setValue] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [copied, setCopied] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const label = field === "password" ? "password" : "secure notes";

  React.useEffect(() => {
    if (value === null) return;
    const t = setTimeout(() => setValue(null), HIDE_AFTER_MS);
    return () => clearTimeout(t);
  }, [value]);

  async function get(copy: boolean) {
    setBusy(true);
    setError(null);
    try {
      const { value: v } = await api<{ value: string }>(`/api/yellow-bus/items/${itemId}/reveal`, "POST", { field, copy });
      if (copy) {
        await navigator.clipboard.writeText(v);
        setCopied(true);
        setTimeout(() => setCopied(false), 1500);
      } else setValue(v);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (!has) return <span className="text-muted-foreground">Not saved yet</span>;
  return (
    <span className="min-w-0 flex-1">
      <span className="flex items-center gap-1">
        <span className={cn("min-w-0 flex-1 break-all font-mono text-sm", multiline && "whitespace-pre-wrap")}>{value ?? "••••••••"}</span>
        <button type="button" className={iconBtn} disabled={busy} onClick={() => (value === null ? void get(false) : setValue(null))}
          aria-label={value === null ? `Show ${label}` : `Hide ${label}`} title={value === null ? `Show ${label}` : `Hide ${label}`}>
          {busy ? <Loader2 className="size-4 animate-spin" /> : value === null ? <Eye className="size-4" /> : <EyeOff className="size-4" />}
        </button>
        <button type="button" className={iconBtn} disabled={busy} onClick={() => void get(true)} aria-label={`Copy ${label}`} title={`Copy ${label}`}>
          {copied ? <Check className="size-4" /> : <Copy className="size-4" />}
        </button>
      </span>
      {error ? <span role="alert" className="block text-xs text-destructive">{error}</span> : null}
    </span>
  );
}
