"use client";

// Website editor: change the wording and photos on one page, save a draft,
// preview it, then publish (Super Admins).
import * as React from "react";
import Link from "next/link";
import { ExternalLink, Eye, History, RotateCcw, Save, Send, Undo2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { confirmAction } from "@/components/ui/confirm-action";
import { Input, Textarea } from "@/components/ui/input";
import { PhotoField } from "@/components/ui/photo-field";
import { SidePanel } from "@/components/ui/side-panel";
import { changedSpots, textFor, type EditorPage, type Spot } from "@/lib/site-editor/pages";
import type { EditorRow, EditorVersion } from "@/lib/site-editor/data";

type State = { row: EditorRow; versions: EditorVersion[] };
const when = (iso: string) => new Date(iso).toLocaleString("en-US", { timeZone: "America/Phoenix", month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" });

export function SiteEditor({ page, initial, canPublish }: { page: EditorPage; initial: State; canPublish: boolean }) {
  const [state, setState] = React.useState(initial);
  const [edits, setEdits] = React.useState<Record<string, string>>({});
  const [busy, setBusy] = React.useState(false);
  const [msg, setMsg] = React.useState<{ ok: boolean; text: string } | null>(null);
  const [history, setHistory] = React.useState(false);
  const { row, versions } = state;
  const draftText = textFor(page.key, row.draft);
  const dirty = Object.keys(edits).length > 0;
  const pending = changedSpots(page.key, row.published, row.draft);
  const pendingKeys = new Set(pending.map((c) => c.key));
  const url = `/api/site-editor/${page.key}`;
  const preview = `/site-preview/${page.key}?token=${row.preview_token}`;

  React.useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  async function send(method: "PATCH" | "POST", body: unknown, done: string): Promise<boolean> {
    setBusy(true); setMsg(null);
    try {
      const res = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error ?? "Something went wrong.");
      setState(json as State);
      setEdits({});
      setMsg({ ok: true, text: done });
      return true;
    } catch (e) {
      setMsg({ ok: false, text: (e as Error).message });
      return false;
    } finally { setBusy(false); }
  }
  const set = (spot: Spot, v: string) => setEdits((prev) => {
    const next = { ...prev };
    if (v === draftText(spot.key)) delete next[spot.key]; else next[spot.key] = v;
    return next;
  });
  const valueOf = (spot: Spot) => edits[spot.key] ?? draftText(spot.key);

  async function publish() {
    if (!(await confirmAction({
      title: `Publish the ${page.label} page?`, confirmLabel: "Publish",
      body: `${pending.length} change${pending.length === 1 ? "" : "s"} go live on the website: ${pending.slice(0, 6).map((c) => c.label).join(", ")}${pending.length > 6 ? ` and ${pending.length - 6} more` : ""}.`,
    }))) return;
    await send("POST", { action: "publish", rev: row.rev }, "Published. The website is updating now.");
  }
  async function discard() {
    if (!(await confirmAction({ title: "Throw away the draft?", body: "The draft goes back to what's live now.", confirmLabel: "Throw away", tone: "danger" }))) return;
    await send("POST", { action: "discard", rev: row.rev }, "The draft matches the live page.");
  }
  async function pickVersion(version: string) {
    if (!(await confirmAction({ title: "Put this version in the draft?", body: "It replaces the draft. Nothing goes live until it's published.", confirmLabel: "Use this version" }))) return;
    if (await send("POST", { action: "use_version", version, rev: row.rev }, "That version is in the draft. Preview it, then publish.")) setHistory(false);
  }

  return (
    <div className="min-h-[calc(100vh-56px)]">
      <div className="sticky top-14 z-20 border-b border-border bg-card px-4 py-3 md:px-6">
        <Link href="/dashboard/site-content" onClick={(e) => { if (dirty && !window.confirm("Leave without saving your changes?")) e.preventDefault(); }} className="text-xs text-muted-foreground hover:text-foreground">← Site Content</Link>
        <div className="mt-1 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="flex flex-wrap items-center gap-2 font-display text-2xl font-semibold tracking-tight">{page.label} page
              {dirty ? <Badge tone="warning">Not saved</Badge> : pending.length ? <Badge tone="accent">{pending.length} to publish</Badge> : <Badge tone="success">Live</Badge>}
            </h1>
            <p className="text-xs text-muted-foreground">{row.published_at ? `Last published by ${row.published_by_name ?? "someone"}, ${when(row.published_at)}.` : "Not changed yet: showing the original wording."}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" variant="outline" onClick={() => setHistory(true)}><History className="size-3.5" /> History</Button>
            <a href={page.path} target="_blank" rel="noreferrer" className="inline-flex h-8 items-center gap-1.5 rounded-md border border-border px-2.5 text-xs font-medium hover:bg-muted"><ExternalLink className="size-3.5" /> Live page</a>
            <a href={preview} target="_blank" rel="noreferrer" title={dirty ? "Save first to see your latest changes" : undefined} className="inline-flex h-8 items-center gap-1.5 rounded-md border border-border px-2.5 text-xs font-medium hover:bg-muted"><Eye className="size-3.5" /> Preview draft</a>
            {!dirty && pending.length ? <Button size="sm" variant="outline" disabled={busy} onClick={() => void discard()}><Undo2 className="size-3.5" /> Throw away draft</Button> : null}
            {dirty ? <Button size="sm" variant="outline" disabled={busy} onClick={() => setEdits({})}>Cancel</Button> : null}
            <Button size="sm" variant={dirty ? "accent" : "outline"} disabled={busy || !dirty} onClick={() => void send("PATCH", { values: edits, rev: row.rev }, "Draft saved. It isn't live yet.")}><Save className="size-3.5" /> Save draft</Button>
            {canPublish ? <Button size="sm" variant="accent" disabled={busy || dirty || !pending.length} onClick={() => void publish()}><Send className="size-3.5" /> Publish</Button> : null}
          </div>
        </div>
        {msg ? <p role="status" className={`mt-2 text-sm ${msg.ok ? "text-success" : "text-destructive"}`}>{msg.text}</p> : null}
        {!canPublish && pending.length && !dirty ? <p className="mt-2 text-xs text-muted-foreground">A Super Admin publishes this draft.</p> : null}
      </div>

      <div className="mx-auto max-w-4xl space-y-5 p-4 md:p-6">
        {page.groups.map((g) => (
          <section key={g.title} className="rounded-lg border border-border bg-card p-5">
            <h2 className="mb-4 font-semibold">{g.title}</h2>
            <div className="space-y-4">
              {g.spots.map((s) => {
                const v = valueOf(s);
                return (
                  <div key={s.key} className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2 text-sm">
                      <label htmlFor={s.key} className="font-medium">{s.label}</label>
                      {s.key in edits ? <Badge tone="warning">Not saved</Badge> : pendingKeys.has(s.key) ? <Badge tone="accent">In draft</Badge> : null}
                      {v !== s.value ? <button type="button" onClick={() => set(s, s.value)} className="ml-auto inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"><RotateCcw className="size-3" /> Use original</button> : null}
                    </div>
                    {s.kind === "image" ? <PhotoField label="" value={v} onChange={(u) => set(s, u || s.value)} folder="website" />
                      : s.kind === "long" ? <Textarea id={s.key} value={v} rows={3} maxLength={1500} onChange={(e) => set(s, e.target.value)} />
                      : <Input id={s.key} value={v} maxLength={160} onChange={(e) => set(s, e.target.value)} />}
                  </div>
                );
              })}
            </div>
          </section>
        ))}
        <p className="text-xs text-muted-foreground">Leave a box empty to use the original wording. Layout, links, customer reviews and phone numbers are in the code.</p>
      </div>

      {history ? (
        <SidePanel title={`${page.label} page history`} subtitle="Every version that went live" onClose={() => setHistory(false)}>
          <ul className="divide-y divide-border text-sm">
            {versions.map((v) => (
              <li key={v.id} className="flex items-center justify-between gap-3 py-3">
                <div><div className="font-medium">{when(v.created_at)}</div><div className="text-xs text-muted-foreground">{[v.created_by_name, v.note].filter(Boolean).join(" · ")}</div></div>
                <Button size="sm" variant="outline" disabled={busy || dirty} onClick={() => void pickVersion(v.id)}>Use this</Button>
              </li>
            ))}
            <li className="flex items-center justify-between gap-3 py-3">
              <div><div className="font-medium">Original wording</div><div className="text-xs text-muted-foreground">How the page was built</div></div>
              <Button size="sm" variant="outline" disabled={busy || dirty} onClick={() => void pickVersion("original")}>Use this</Button>
            </li>
          </ul>
          {dirty ? <p className="mt-3 text-xs text-muted-foreground">Save or cancel your changes first.</p> : null}
        </SidePanel>
      ) : null}
    </div>
  );
}
