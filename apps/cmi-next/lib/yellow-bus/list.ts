// Searching, filtering, sorting and exporting the Yellow Bus list. Pure, tested.
// Nothing here ever holds a password or a secure note.
import type { YellowBusItem } from "./rules";

export type Show = "active" | "archived" | "all";
export type SortKey = "name" | "category" | "username" | "login" | "password" | "two_factor" | "renews" | "updated";
export type Filters = { q: string; show: Show; category: string; password: string; twoFactor: string; mcp: string };

export const NO_FILTERS: Filters = { q: "", show: "active", category: "all", password: "all", twoFactor: "all", mcp: "all" };

/** "https://www.supabase.com/dashboard" → "supabase.com". */
export function host(url: string | null): string {
  if (!url) return "";
  try { return new URL(url).hostname.replace(/^www\./, ""); } catch { return ""; }
}

/** Where to log in, for a list: the site, or the IP address. */
export const loginAt = (i: YellowBusItem): string => host(i.login_url) || i.ip_address || "";

const yesNo = (want: string, has: boolean) => want === "all" || (want === "yes") === has;

export function filterItems(items: YellowBusItem[], f: Filters): YellowBusItem[] {
  const words = f.q.toLowerCase().split(/\s+/).filter(Boolean);
  return items.filter((i) => {
    if (f.show !== "all" && (f.show === "archived") !== !!i.archived_at) return false;
    if (f.category !== "all" && i.category !== f.category) return false;
    if (!yesNo(f.password, i.has_password) || !yesNo(f.twoFactor, !!i.two_factor) || !yesNo(f.mcp, !!i.mcp_url)) return false;
    const text = [i.name, i.tagline, i.description, i.category, i.username, i.owner_note, host(i.login_url), i.ip_address].filter(Boolean).join(" ").toLowerCase();
    return words.every((w) => text.includes(w));
  });
}

/** Empty values always go last, whichever way it's sorted. */
export function sortItems(items: YellowBusItem[], key: SortKey, dir: "asc" | "desc"): YellowBusItem[] {
  const value = (i: YellowBusItem): string => {
    switch (key) {
      case "category": return i.category;
      case "username": return i.username ?? "";
      case "login": return loginAt(i);
      case "password": return i.has_password ? "saved" : "";
      case "two_factor": return i.two_factor ?? "";
      case "renews": return i.renews_on ?? "";
      case "updated": return i.updated_at;
      default: return i.name;
    }
  };
  const flip = dir === "asc" ? 1 : -1;
  return [...items].sort((a, b) => {
    const x = value(a), y = value(b);
    if (!x || !y) return x === y ? a.name.localeCompare(b.name) : x ? -1 : 1;
    return flip * x.localeCompare(y, undefined, { sensitivity: "base" }) || a.name.localeCompare(b.name);
  });
}

export const EXPORT_HEADERS = ["Name", "Category", "Tagline", "What it does", "Login page", "IP address", "Username", "Password saved", "2FA", "MCP connector", "Account holder", "Renews on", "Archived"];

/** Export rows: no passwords and no secure notes. Cells a spreadsheet could run as a formula are made plain text. */
export function exportRows(items: YellowBusItem[]): string[][] {
  const safe = (v: string | null) => (v && /^[=+\-@\t\r]/.test(v) ? `'${v}` : v ?? "");
  return items.map((i) => [
    i.name, i.category, i.tagline, i.description, i.login_url, i.ip_address, i.username, i.has_password ? "Yes" : "No", i.two_factor, i.mcp_url, i.owner_note, i.renews_on, i.archived_at ? "Yes" : "No",
  ].map(safe));
}

/** YYYY-MM-DD in Arizona. */
export function arizonaDay(iso: string): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Phoenix", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(iso));
}
