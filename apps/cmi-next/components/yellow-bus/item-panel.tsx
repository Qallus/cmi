"use client";

// The Yellow Bus slide-out: everything about one tool, or the add/edit form.
import * as React from "react";
import { Archive, ArchiveRestore, ExternalLink, Eye, EyeOff, Loader2, Pencil, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input, Textarea } from "@/components/ui/input";
import { SidePanel } from "@/components/ui/side-panel";
import { cn } from "@/lib/utils";
import { CATEGORIES, type YellowBusItem } from "@/lib/yellow-bus/rules";
import { api, CopyButton, Secret } from "./item-card";
import { CategoryIcon, Renews, shortDate } from "./views";

function Line({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid gap-1 border-b border-border py-3 text-sm last:border-0 sm:grid-cols-[130px_1fr]">
      <span className="text-xs text-muted-foreground sm:pt-1">{label}</span>
      <div className="flex min-w-0 items-center gap-2">{children}</div>
    </div>
  );
}

export function DetailsPanel({ item, onClose, onEdit, onArchive, onDelete }: { item: YellowBusItem; onClose: () => void; onEdit: () => void; onArchive: () => void; onDelete: () => void }) {
  return (
    <SidePanel title={item.name} subtitle={item.tagline ?? item.category} onClose={onClose} resizable storageKey="yellow-bus" footer={
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="outline" size="sm" onClick={onEdit}><Pencil className="size-3.5" /> Edit</Button>
        <Button variant="outline" size="sm" onClick={onArchive}>{item.archived_at ? <ArchiveRestore className="size-3.5" /> : <Archive className="size-3.5" />} {item.archived_at ? "Restore" : "Archive"}</Button>
        <Button variant="ghost" size="sm" className="text-destructive" onClick={onDelete}><Trash2 className="size-3.5" /> Delete</Button>
      </div>
    }>
      <div className="mb-3 flex items-center gap-3">
        <CategoryIcon category={item.category} />
        <span className="text-sm text-muted-foreground">{item.category}</span>
        {item.archived_at ? <Badge>Archived</Badge> : null}
      </div>
      {item.login_url ? (
        <a href={item.login_url} target="_blank" rel="noopener noreferrer" className="mb-4 inline-flex h-9 items-center gap-2 rounded-md bg-accent px-4 text-sm font-medium text-accent-foreground hover:opacity-90"><ExternalLink className="size-4" /> Open login page</a>
      ) : null}
      {item.description ? <p className="mb-3 whitespace-pre-line text-sm leading-relaxed">{item.description}</p> : null}
      <Line label="Login page">{item.login_url ? <><span className="min-w-0 flex-1 break-all">{item.login_url}</span><CopyButton value={item.login_url} label="login page" /></> : <span className="text-muted-foreground">Not added yet</span>}</Line>
      {item.ip_address ? <Line label="IP address"><span className="min-w-0 flex-1 break-all font-mono">{item.ip_address}</span><CopyButton value={item.ip_address} label="IP address" /></Line> : null}
      <Line label="Username">{item.username ? <><span className="min-w-0 flex-1 break-all">{item.username}</span><CopyButton value={item.username} label="username" /></> : <span className="text-muted-foreground">Not saved yet</span>}</Line>
      <Line label="Password"><Secret itemId={item.id} field="password" has={item.has_password} /></Line>
      <Line label="2FA">{item.two_factor ?? <span className="text-muted-foreground">None noted</span>}</Line>
      <Line label="MCP connector">{item.mcp_url ? <><span className="min-w-0 flex-1 break-all">{item.mcp_url}</span><CopyButton value={item.mcp_url} label="MCP connector" /></> : <span className="text-muted-foreground">None</span>}</Line>
      {item.mcp_note ? <Line label="MCP notes"><span className="whitespace-pre-line">{item.mcp_note}</span></Line> : null}
      {item.owner_note ? <Line label="Account holder"><span className="whitespace-pre-line">{item.owner_note}</span></Line> : null}
      <Line label="Secure notes"><Secret itemId={item.id} field="notes" has={item.has_notes} multiline /></Line>
      <Line label="Renews on"><Renews date={item.renews_on} /></Line>
      <Line label="Last updated">{shortDate(item.updated_at)}</Line>
    </SidePanel>
  );
}

const TEXT = ["name", "category", "tagline", "description", "login_url", "ip_address", "username", "two_factor", "mcp_url", "mcp_note", "owner_note", "renews_on"] as const;
type Form = Record<(typeof TEXT)[number], string>;

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return <label className="block space-y-1.5 text-sm"><span className="font-medium">{label}</span>{children}{hint ? <span className="block text-xs text-muted-foreground">{hint}</span> : null}</label>;
}

export function ItemForm({ item, categories, keyReady, onClose, onSaved }: {
  item: YellowBusItem | null; categories: string[]; keyReady: boolean; onClose: () => void; onSaved: (i: YellowBusItem) => void;
}) {
  const [form, setForm] = React.useState<Form>(() => Object.fromEntries(TEXT.map((k) => [k, item?.[k] ?? (k === "category" ? "Other" : "")])) as Form);
  const [password, setPassword] = React.useState("");
  const [showPassword, setShowPassword] = React.useState(false);
  const [useIp, setUseIp] = React.useState(!!item?.ip_address);
  const [notes, setNotes] = React.useState("");
  const [clearPassword, setClearPassword] = React.useState(false);
  const [clearNotes, setClearNotes] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const bind = (k: keyof Form) => ({ value: form[k], onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setForm((f) => ({ ...f, [k]: e.target.value })) });

  async function save() {
    setBusy(true);
    setError(null);
    const body: Record<string, unknown> = { ...form, ip_address: useIp ? form.ip_address : "" };
    if (password) body.password = password; else if (clearPassword) body.password = "";
    if (notes) body.secure_notes = notes; else if (clearNotes) body.secure_notes = "";
    try {
      const r = await api<{ item: YellowBusItem }>(item ? `/api/yellow-bus/items/${item.id}` : "/api/yellow-bus/items", item ? "PATCH" : "POST", body);
      onSaved(r.item);
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }

  const clearBox = (has: boolean | undefined, on: boolean, set: (v: boolean) => void, label: string) => has ? (
    <label className="flex items-center gap-2 text-xs text-muted-foreground"><input type="checkbox" checked={on} onChange={(e) => set(e.target.checked)} /> Remove the saved {label}</label>
  ) : null;

  return (
    <SidePanel title={item ? `Edit ${item.name}` : "Add tool"} onClose={onClose} wide footer={
      <div className="flex items-center justify-end gap-2">
        {error ? <span role="alert" className="mr-auto text-sm text-destructive">{error}</span> : null}
        <Button variant="ghost" onClick={onClose}>Cancel</Button>
        <Button variant="accent" disabled={busy || !form.name.trim()} onClick={() => void save()}>{busy ? <Loader2 className="size-4 animate-spin" /> : null} Save</Button>
      </div>
    }>
      <div className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Name"><Input {...bind("name")} maxLength={120} /></Field>
          <Field label="Category"><Input {...bind("category")} list="yellow-bus-categories" maxLength={60} /></Field>
        </div>
        <datalist id="yellow-bus-categories">{[...new Set([...CATEGORIES, ...categories])].map((c) => <option key={c} value={c} />)}</datalist>
        <Field label="Tagline"><Input {...bind("tagline")} maxLength={120} placeholder="Vector Database" /></Field>
        <Field label="What it does and why we use it"><Textarea {...bind("description")} maxLength={2000} rows={4} /></Field>
        <div className="space-y-2">
          <Field label="Login page" hint={useIp ? "Optional. Leave blank if it only has an IP address." : undefined}><Input {...bind("login_url")} type="url" maxLength={500} placeholder="https://" /></Field>
          <button type="button" role="switch" aria-checked={useIp} onClick={() => setUseIp(!useIp)} className="flex items-center gap-2 text-sm">
            <span className={cn("relative h-5 w-9 shrink-0 rounded-full transition", useIp ? "bg-accent" : "bg-muted-foreground/30")}>
              <span className={cn("absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-all", useIp ? "left-[18px]" : "left-0.5")} />
            </span>
            IP address
          </button>
          {useIp ? <Input {...bind("ip_address")} aria-label="IP address" maxLength={60} placeholder="192.168.1.10" autoComplete="off" spellCheck={false} /> : null}
        </div>
        <Field label="Username"><Input {...bind("username")} maxLength={200} autoComplete="off" /></Field>
        <div className="space-y-1.5">
          <Field label="Password" hint={!keyReady ? "Needs YELLOW_BUS_KEY in Coolify first." : item?.has_password ? "Leave blank to keep the saved password." : "Stored encrypted."}>
            <span className="relative block">
              <Input type={showPassword ? "text" : "password"} value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" spellCheck={false} autoCapitalize="off" maxLength={500} disabled={!keyReady} className="pr-10" />
              <button type="button" disabled={!keyReady} onClick={(e) => { e.preventDefault(); setShowPassword(!showPassword); }} aria-label={showPassword ? "Hide typed password" : "Show typed password"} title={showPassword ? "Hide" : "Show"}
                className="absolute inset-y-0 right-0 grid w-10 place-items-center text-muted-foreground hover:text-foreground disabled:opacity-50">{showPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}</button>
            </span>
          </Field>
          {clearBox(item?.has_password, clearPassword, setClearPassword, "password")}
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="2FA"><Input {...bind("two_factor")} maxLength={200} placeholder="MS Authenticator" /></Field>
          <Field label="Renews on" hint="Optional. Shows on the calendar."><Input type="date" {...bind("renews_on")} /></Field>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="MCP connector URL"><Input {...bind("mcp_url")} type="url" maxLength={500} placeholder="https://" /></Field>
          <Field label="Account holder"><Input {...bind("owner_note")} maxLength={500} /></Field>
        </div>
        <Field label="MCP notes"><Textarea {...bind("mcp_note")} maxLength={1000} rows={2} /></Field>
        <div className="space-y-1.5">
          <Field label="Secure notes" hint={item?.has_notes ? "Leave blank to keep the saved notes. Typing here replaces them." : "Recovery codes, API keys, account numbers. Stored encrypted."}>
            <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={5000} rows={3} disabled={!keyReady} autoComplete="off" />
          </Field>
          {clearBox(item?.has_notes, clearNotes, setClearNotes, "notes")}
        </div>
      </div>
    </SidePanel>
  );
}
