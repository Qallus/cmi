"use client";

// Settings → Yellow Bus: every tool and service CMI runs on, why we use it and
// how to log in. Only for the people on its list; the API checks every call.
import * as React from "react";
import { Plus, Search, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { confirmAction } from "@/components/ui/confirm-action";
import { Input, Select } from "@/components/ui/input";
import { CATEGORIES, type YellowBusEvent, type YellowBusItem, type YellowBusMember } from "@/lib/yellow-bus/rules";
import { api, ItemCard } from "./item-card";
import { DetailsPanel, ItemForm } from "./item-panel";

type People = { members: YellowBusMember[]; candidates: YellowBusMember[] };

const ACTIONS: Record<string, string> = {
  view_password: "showed the password for", copy_password: "copied the password for", view_notes: "showed the secure notes for", copy_notes: "copied the secure notes for",
  create: "added", update: "edited", change_password: "changed the password for", clear_password: "removed the password for",
  archive: "archived", restore: "restored", delete: "deleted", member_add: "gave access to", member_remove: "removed access for",
};

export function YellowBusPanel() {
  const [items, setItems] = React.useState<YellowBusItem[] | null>(null);
  const [keyReady, setKeyReady] = React.useState(true);
  const [people, setPeople] = React.useState<People | null>(null);
  const [events, setEvents] = React.useState<YellowBusEvent[] | null>(null);
  const [q, setQ] = React.useState("");
  const [category, setCategory] = React.useState("all");
  const [showArchived, setShowArchived] = React.useState(false);
  const [openId, setOpenId] = React.useState<string | null>(null);
  const [form, setForm] = React.useState<{ item: YellowBusItem | null } | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  const run = React.useCallback(async (fn: () => Promise<void>) => {
    setError(null);
    try { await fn(); } catch (e) { setError((e as Error).message); }
  }, []);

  const loadItems = React.useCallback(() => run(async () => {
    const r = await api<{ items: YellowBusItem[]; keyReady: boolean }>("/api/yellow-bus/items");
    setItems(r.items);
    setKeyReady(r.keyReady);
  }), [run]);

  React.useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- load once on open
    void loadItems();
    void run(async () => setPeople(await api<People>("/api/yellow-bus/members")));
  }, [loadItems, run]);

  const loadEvents = () => run(async () => setEvents((await api<{ events: YellowBusEvent[] }>("/api/yellow-bus/audit")).events));

  const archive = (i: YellowBusItem, archived: boolean) => run(async () => { await api(`/api/yellow-bus/items/${i.id}`, "PATCH", { archived }); await loadItems(); });

  async function remove(i: YellowBusItem) {
    if (!(await confirmAction({ title: `Delete ${i.name}?`, body: "Its login and notes are deleted for good. To keep them, archive it instead.", confirmLabel: "Delete", tone: "danger" }))) return;
    await run(async () => { await api(`/api/yellow-bus/items/${i.id}`, "DELETE"); await loadItems(); });
  }

  async function removeMember(m: YellowBusMember) {
    if (!(await confirmAction({ title: `Remove ${m.name}?`, body: "They'll no longer see Yellow Bus. Passwords they've already seen should be changed.", confirmLabel: "Remove", tone: "danger" }))) return;
    await run(async () => setPeople(await api<People>(`/api/yellow-bus/members?id=${encodeURIComponent(m.id)}`, "DELETE")));
  }

  async function addMember(m: YellowBusMember) {
    if (!(await confirmAction({ title: `Give ${m.name} access?`, body: "They'll be able to see and change every login in Yellow Bus.", confirmLabel: "Give access" }))) return;
    await run(async () => setPeople(await api<People>("/api/yellow-bus/members", "POST", { id: m.id })));
  }

  const all = items ?? [];
  const categories = [...new Set([...CATEGORIES.filter((c) => all.some((i) => i.category === c)), ...all.map((i) => i.category)])];
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const shown = all.filter((i) => {
    if (!showArchived && i.archived_at) return false;
    if (category !== "all" && i.category !== category) return false;
    const text = [i.name, i.tagline, i.description, i.category, i.username].filter(Boolean).join(" ").toLowerCase();
    return words.every((w) => text.includes(w));
  });
  const open = all.find((i) => i.id === openId) ?? null;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold">Yellow Bus</h2>
          <p className="text-sm text-muted-foreground">Every tool CMI runs on, why we use it, and how to log in. Showing or copying a password is logged.</p>
        </div>
        <Button variant="accent" onClick={() => setForm({ item: null })}><Plus className="size-4" /> Add tool</Button>
      </div>

      {!keyReady ? (
        <p className="rounded-md border border-warning/40 bg-warning/10 px-4 py-3 text-sm">
          Passwords and secure notes are off until <code>YELLOW_BUS_KEY</code> is set in Coolify (runtime only), then the app is redeployed. Generate it with <code>openssl rand -base64 32</code> and keep a copy in a password manager. If the key is lost, saved passwords can&apos;t be recovered.
        </p>
      ) : null}
      {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-56 flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search tools" aria-label="Search tools" className="pl-9" />
        </div>
        <div className="w-52">
          <Select value={category} onChange={(e) => setCategory(e.target.value)} aria-label="Category">
            <option value="all">All categories</option>
            {categories.map((c) => <option key={c} value={c}>{c}</option>)}
          </Select>
        </div>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={showArchived} onChange={(e) => setShowArchived(e.target.checked)} /> Show archived</label>
      </div>

      {items === null ? <p className="text-sm text-muted-foreground">{error ? "" : "Loading…"}</p> : !shown.length ? <p className="text-sm text-muted-foreground">No tools match.</p> : categories.map((c) => {
        const list = shown.filter((i) => i.category === c);
        return list.length ? (
          <section key={c} className="space-y-2">
            <h3 className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{c}</h3>
            <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
              {list.map((i) => (
                <ItemCard key={i.id} item={i} onOpen={() => setOpenId(i.id)} onEdit={() => setForm({ item: i })}
                  onArchive={(a) => void archive(i, a)} onDelete={() => void remove(i)} />
              ))}
            </div>
          </section>
        ) : null;
      })}

      <section className="max-w-2xl space-y-2 border-t border-border pt-6">
        <h3 className="text-sm font-semibold">Access</h3>
        <p className="text-sm text-muted-foreground">Only these Super Admins can see this tab.</p>
        <ul className="divide-y divide-border rounded-md border border-border">
          {(people?.members ?? []).map((m) => (
            <li key={m.id} className="flex items-center gap-3 px-3 py-2 text-sm">
              <span className="min-w-0 flex-1"><span className="block font-medium">{m.name}</span><span className="block truncate text-xs text-muted-foreground">{m.email}</span></span>
              <button type="button" disabled={(people?.members.length ?? 0) < 2} onClick={() => void removeMember(m)} aria-label={`Remove ${m.name}`} title="Remove"
                className="rounded p-1 text-muted-foreground hover:bg-muted disabled:opacity-30"><X className="size-4" /></button>
            </li>
          ))}
        </ul>
        {people?.candidates.length ? (
          <div className="flex flex-wrap gap-2">{people.candidates.map((m) => <Button key={m.id} variant="outline" size="sm" onClick={() => void addMember(m)}><Plus className="size-3.5" /> {m.name}</Button>)}</div>
        ) : null}
      </section>

      <section className="max-w-2xl space-y-2 border-t border-border pt-6">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold">Activity</h3>
          <Button variant="outline" size="sm" onClick={() => void loadEvents()}>{events ? "Refresh" : "Show activity"}</Button>
        </div>
        {events ? (
          <ul className="max-h-96 divide-y divide-border overflow-y-auto rounded-md border border-border">
            {events.map((e) => (
              <li key={e.id} className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
                <span><strong className="font-medium">{e.staff_name ?? "Someone"}</strong> {ACTIONS[e.action] ?? e.action} {e.item_name ?? ""}</span>
                <span className="shrink-0 text-xs text-muted-foreground">{new Date(e.at).toLocaleString("en-US", { timeZone: "America/Phoenix", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}</span>
              </li>
            ))}
            {!events.length ? <li className="px-3 py-3 text-sm text-muted-foreground">Nothing yet.</li> : null}
          </ul>
        ) : null}
      </section>

      {form ? (
        <ItemForm key={form.item?.id ?? "new"} item={form.item} categories={categories} keyReady={keyReady} onClose={() => setForm(null)}
          onSaved={() => { setForm(null); void loadItems(); }} />
      ) : open ? (
        <DetailsPanel key={open.id} item={open} onClose={() => setOpenId(null)} onEdit={() => { setOpenId(null); setForm({ item: open }); }} />
      ) : null}
    </div>
  );
}
