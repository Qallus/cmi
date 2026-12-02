"use client";

// One tool in the Yellow Bus list, and the pieces it shares with the details
// panel: copy buttons and a secret that hides itself after 30 seconds.
import * as React from "react";
import { Archive, ArchiveRestore, Check, Copy, ExternalLink, Eye, EyeOff, Loader2, Pencil, ShieldCheck, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { RowActionsMenu } from "@/components/ui/row-actions-menu";
import { cn } from "@/lib/utils";
import type { YellowBusItem } from "@/lib/yellow-bus/rules";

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

export function LoginLink({ url }: { url: string }) {
  return (
    <a href={url} target="_blank" rel="noopener noreferrer" className="inline-flex h-8 items-center gap-1.5 rounded-md border border-border px-2.5 text-xs font-medium hover:bg-muted">
      Log in <ExternalLink className="size-3.5" />
    </a>
  );
}

export function ItemCard({ item, onOpen, onEdit, onArchive, onDelete }: {
  item: YellowBusItem; onOpen: () => void; onEdit: () => void; onArchive: (archived: boolean) => void; onDelete: () => void;
}) {
  const archived = !!item.archived_at;
  const row = "flex min-h-7 items-center gap-2 text-sm";
  const key = "w-24 shrink-0 text-xs text-muted-foreground";
  return (
    <article className={cn("flex flex-col rounded-lg border border-border bg-card p-4", archived && "opacity-60")}>
      <div className="flex items-start gap-2">
        <button type="button" onClick={onOpen} className="min-w-0 flex-1 text-left hover:underline" aria-label={`About ${item.name}`}>
          <span className="flex flex-wrap items-center gap-2 font-semibold">{item.name}{archived ? <Badge>Archived</Badge> : null}</span>
          {item.tagline ? <span className="block text-xs text-muted-foreground">{item.tagline}</span> : null}
        </button>
        <RowActionsMenu label={`Actions for ${item.name}`} items={[
          { key: "edit", label: "Edit", icon: Pencil, run: onEdit },
          { key: "archive", label: archived ? "Restore" : "Archive", icon: archived ? ArchiveRestore : Archive, run: () => onArchive(!archived) },
          { key: "delete", label: "Delete", icon: Trash2, danger: true, run: onDelete },
        ]} />
      </div>
      {item.description ? <p className="mt-2 line-clamp-2 text-sm text-muted-foreground">{item.description}</p> : null}
      <div className="mt-3 space-y-1">
        <div className={row}>
          <span className={key}>Username</span>
          {item.username ? <><span className="min-w-0 flex-1 truncate">{item.username}</span><CopyButton value={item.username} label="username" /></> : <span className="text-muted-foreground">Not saved yet</span>}
        </div>
        <div className={row}><span className={key}>Password</span><Secret itemId={item.id} field="password" has={item.has_password} /></div>
        {item.two_factor ? <div className={row}><span className={key}>2FA</span><span className="inline-flex items-center gap-1.5"><ShieldCheck className="size-4 text-accent" />{item.two_factor}</span></div> : null}
        {item.mcp_url ? <div className={row}><span className={key}>MCP connector</span><span className="min-w-0 flex-1 truncate">{item.mcp_url}</span><CopyButton value={item.mcp_url} label="MCP connector" /></div> : null}
      </div>
      <div className="mt-auto flex items-center gap-2 pt-3">
        {item.login_url ? <LoginLink url={item.login_url} /> : null}
        <button type="button" onClick={onOpen} className="inline-flex h-8 items-center rounded-md px-2.5 text-xs font-medium text-muted-foreground hover:bg-muted hover:text-foreground">Details</button>
      </div>
    </article>
  );
}
