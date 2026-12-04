"use client";

// Settings is split into tabs so each area stays short. ?tab= keeps the choice
// in the URL, so a link can open straight to a tab (e.g. ?tab=features).
import * as React from "react";
import { Bus, HardDrive, CalendarDays, KeyRound, LayoutDashboard, PanelLeft, Puzzle, ShieldCheck, SlidersHorizontal, Sparkles, ToggleRight } from "lucide-react";
import { cn } from "@/lib/utils";

const TABS = [
  { key: "general", label: "General", icon: SlidersHorizontal },
  { key: "features", label: "Features", icon: ToggleRight },
  { key: "scheduling", label: "Scheduling", icon: CalendarDays },
  { key: "claude", label: "Claude", icon: Sparkles },
  { key: "sidebar", label: "Sidebar Navigation", icon: PanelLeft },
  { key: "dashboard", label: "Dashboard", icon: LayoutDashboard },
  { key: "warranty", label: "Warranty", icon: ShieldCheck },
  { key: "backups", label: "Backups", icon: HardDrive },
  { key: "extension", label: "Extension Access", icon: Puzzle },
  { key: "credentials", label: "Credentials", icon: KeyRound },
  // Only for the people on its list: the page passes no panel to anyone else.
  { key: "yellow-bus", label: "Yellow Bus", icon: Bus },
] as const;
type TabKey = (typeof TABS)[number]["key"];

export function SettingsTabs({ initialTab, panels }: { initialTab?: string; panels: Record<Exclude<TabKey, "yellow-bus">, React.ReactNode> & { "yellow-bus"?: React.ReactNode } }) {
  const tabs = TABS.filter((t) => t.key !== "yellow-bus" || panels["yellow-bus"]);
  const [tab, setTab] = React.useState<TabKey>(tabs.some((t) => t.key === initialTab) ? (initialTab as TabKey) : "general");

  // One row that slides sideways: swipe, trackpad, or drag with the mouse. The
  // open tab is always brought into view.
  const strip = React.useRef<HTMLDivElement>(null);
  const drag = React.useRef<{ x: number; left: number; moved: boolean } | null>(null);
  React.useEffect(() => {
    strip.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [tab]);
  React.useEffect(() => {
    const move = (e: MouseEvent) => {
      const d = drag.current;
      if (!d || !strip.current) return;
      if (Math.abs(e.clientX - d.x) > 5) d.moved = true;
      if (d.moved) strip.current.scrollLeft = d.left - (e.clientX - d.x);
    };
    // Cleared after the click that ends a drag, so that click doesn't open a tab.
    const up = () => setTimeout(() => { drag.current = null; }, 0);
    window.addEventListener("mousemove", move);
    window.addEventListener("mouseup", up);
    return () => { window.removeEventListener("mousemove", move); window.removeEventListener("mouseup", up); };
  }, []);

  function choose(key: TabKey) {
    if (drag.current?.moved) return;
    setTab(key);
    const url = new URL(window.location.href);
    url.searchParams.set("tab", key);
    window.history.replaceState(null, "", url);
  }

  return (
    <div>
      <div ref={strip} role="tablist" onMouseDown={(e) => { drag.current = { x: e.clientX, left: e.currentTarget.scrollLeft, moved: false }; }}
        className="mb-5 flex select-none gap-1 overflow-x-auto overflow-y-hidden border-b border-border [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {tabs.map((t) => (
          <button key={t.key} type="button" role="tab" aria-selected={tab === t.key} onClick={() => choose(t.key)}
            className={cn("flex shrink-0 items-center gap-1.5 border-b-2 px-3 py-2 text-sm font-medium transition-colors",
              tab === t.key ? "border-accent text-foreground" : "border-transparent text-muted-foreground hover:text-foreground")}>
            <t.icon className="h-4 w-4" /> {t.label}
          </button>
        ))}
      </div>
      {panels[tab]}
    </div>
  );
}
