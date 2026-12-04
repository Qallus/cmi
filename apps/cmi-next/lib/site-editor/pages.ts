// What the website editor can change, page by page. `value` is the wording in
// the code: it shows until someone publishes a change, and again if they clear
// it, so a page is never blank. Layout, links, customer reviews and legal pages
// stay in code. Pure, so it's tested.
import { canManageSiteContent } from "../site-content/access.ts";

export type SpotKind = "text" | "long" | "image";
export type Spot = { key: string; label: string; kind: SpotKind; value: string };
export type EditorPage = { key: string; label: string; path: string; groups: { title: string; spots: Spot[] }[] };
export type Values = Record<string, string>;

export const SITE_EDITOR_FLAG = "site_editor";
const MAX: Record<SpotKind, number> = { text: 160, long: 1500, image: 600 };

export const EDITOR_PAGES: EditorPage[] = [
  {
    key: "home", label: "Home", path: "/",
    groups: [
      { title: "Top of the page", spots: [
        { key: "hero.eyebrow", label: "Small line above the headline", kind: "text", value: "Arizona's Premier Builder" },
        { key: "hero.headline", label: "Headline", kind: "long", value: "Building What\nMatters Most" },
        { key: "hero.body", label: "Text under the headline", kind: "long", value: "From concept to completion, we craft residential and commercial spaces that stand the test of time. Rooted in craftsmanship, driven by vision." },
        { key: "hero.work_button", label: "Portfolio button", kind: "text", value: "View Our Work" },
        { key: "hero.call_button", label: "Call button", kind: "text", value: "Call Us" },
        { key: "hero.image_1", label: "Background photo 1 (one shows at random)", kind: "image", value: "https://uoerzrmeibavqgisfzso.supabase.co/storage/v1/object/public/cmi-media/website/vw-garage-1-scaled-97794718eb.jpg" },
        { key: "hero.image_2", label: "Background photo 2 (one shows at random)", kind: "image", value: "https://uoerzrmeibavqgisfzso.supabase.co/storage/v1/object/public/cmi-media/website/1-lorschkit3-91e5685241.jpg" },
        { key: "hero.image_3", label: "Background photo 3 (one shows at random)", kind: "image", value: "https://uoerzrmeibavqgisfzso.supabase.co/storage/v1/object/public/cmi-media/website/trinity-church-office-4-75c5461a9f.jpg" },
      ] },
      { title: "Services", spots: [
        { key: "services.eyebrow", label: "Small line", kind: "text", value: "What We Do" },
        { key: "services.heading", label: "Heading", kind: "text", value: "Services Built on Expertise" },
        { key: "services.1.title", label: "Card 1: title", kind: "text", value: "Custom Homes and Casitas" },
        { key: "services.1.body", label: "Card 1: text", kind: "long", value: "Custom homes, guest houses, and casitas designed around your lifestyle and built with enduring materials." },
        { key: "services.2.title", label: "Card 2: title", kind: "text", value: "Boutique Commercial" },
        { key: "services.2.body", label: "Card 2: text", kind: "long", value: "Functional, modern commercial spaces that elevate your brand and support the way your team works." },
        { key: "services.3.title", label: "Card 3: title", kind: "text", value: "ADU" },
        { key: "services.3.body", label: "Card 3: text", kind: "long", value: "Accessory dwelling units that maximize your property's potential with turnkey permitting and design." },
        { key: "services.4.title", label: "Card 4: title", kind: "text", value: "Renovations and Additions" },
        { key: "services.4.body", label: "Card 4: text", kind: "long", value: "Thoughtful updates, expansions, and additions planned around the structure, schedule, and daily life of the space." },
        { key: "services.5.title", label: "Card 5: title", kind: "text", value: "Architectural and Design Coordination" },
        { key: "services.5.body", label: "Card 5: text", kind: "long", value: "Coordinated plans, selections, and construction details that keep the design intent aligned from concept through build." },
        { key: "services.6.title", label: "Card 6: title", kind: "text", value: "Pools and Landscaping" },
        { key: "services.6.body", label: "Card 6: text", kind: "long", value: "Pools, spas, hardscape, and desert landscaping designed as one continuous extension of the home and how you use it." },
      ] },
      { title: "Featured projects", spots: [
        { key: "featured.eyebrow", label: "Small line", kind: "text", value: "Selected Work" },
        { key: "featured.heading", label: "Heading", kind: "text", value: "Featured Projects" },
        { key: "featured.link", label: "Portfolio link", kind: "text", value: "View full portfolio" },
      ] },
      { title: "Who we are", spots: [
        { key: "about.image", label: "Photo", kind: "image", value: "/team/brandon-and-joe-optimized.webp" },
        { key: "about.image_alt", label: "Photo description (for screen readers)", kind: "text", value: "Brandon Fadden and Joseph Ballard — Managing Partners" },
        { key: "about.stat", label: "Number on the photo", kind: "text", value: "40+" },
        { key: "about.stat_label", label: "Text under the number", kind: "long", value: "Years Combined\nConstruction Experience" },
        { key: "about.eyebrow", label: "Small line", kind: "text", value: "Who We Are" },
        { key: "about.heading", label: "Heading", kind: "text", value: "A Turnkey Construction Firm Driven by Design" },
        { key: "about.body_1", label: "Paragraph 1", kind: "long", value: "Constructed Matter Inc. was founded on a simple belief: every project is a partnership. Whether you're building your dream home, expanding your business, or investing in your property, you deserve a team that listens, communicates openly, and delivers without compromise." },
        { key: "about.body_2", label: "Paragraph 2", kind: "long", value: "From our base in Scottsdale, Arizona, we serve the entire Greater Phoenix Metro Area with residential construction, commercial build-outs, ADU development, interior design, and comprehensive project management." },
        { key: "about.team_button", label: "Team button", kind: "text", value: "Meet the Team" },
        { key: "about.contact_button", label: "Contact button", kind: "text", value: "Contact Us" },
      ] },
      { title: "The process", spots: [
        { key: "process.eyebrow", label: "Small line", kind: "text", value: "Our Project Process" },
        { key: "process.heading", label: "Heading", kind: "text", value: "The Process" },
        { key: "process.1.title", label: "Step 1: title", kind: "text", value: "Consultation" },
        { key: "process.1.body", label: "Step 1: text", kind: "long", value: "We listen to your ideas, goals, and concerns, taking time to understand your vision and what you hope to achieve." },
        { key: "process.2.title", label: "Step 2: title", kind: "text", value: "Assessment" },
        { key: "process.2.body", label: "Step 2: text", kind: "long", value: "We review the plan, verify feasibility, and complete a high-level budget to set clear expectations from the start." },
        { key: "process.3.title", label: "Step 3: title", kind: "text", value: "Design and Planning" },
        { key: "process.3.body", label: "Step 3: text", kind: "long", value: "Our architects, designers, and project managers craft a detailed scope, realistic budget, and schedule." },
        { key: "process.4.title", label: "Step 4: title", kind: "text", value: "Assemble" },
        { key: "process.4.body", label: "Step 4: text", kind: "long", value: "We engage trusted trades, align procurement, and prepare the details needed to set the build in motion." },
        { key: "process.5.title", label: "Step 5: title", kind: "text", value: "Construction" },
        { key: "process.5.body", label: "Step 5: text", kind: "long", value: "Our team transforms your vision into reality with clear communication at every step through handoff." },
        { key: "process.closing", label: "Closing line", kind: "long", value: "Building spaces that endure, inspire, and reflect the people who live and work in them." },
      ] },
      { title: "Trade partners band", spots: [
        { key: "partners.heading", label: "Heading", kind: "text", value: "Work with us" },
        { key: "partners.body", label: "Text", kind: "long", value: "Subcontractors, vendors, designers and consultants: apply to join our trade partner network." },
        { key: "partners.link", label: "Link", kind: "text", value: "Become a Trade Partner" },
      ] },
      { title: "Reviews", spots: [
        { key: "reviews.eyebrow", label: "Small line", kind: "text", value: "Google Reviews" },
        { key: "reviews.heading", label: "Heading", kind: "text", value: "What Our Clients Say" },
        { key: "reviews.count", label: "Review count", kind: "text", value: "- 15+ Google Reviews" },
        { key: "reviews.button", label: "Button", kind: "text", value: "All Reviews" },
      ] },
      { title: "Bottom of the page", spots: [
        { key: "cta.eyebrow", label: "Small line", kind: "text", value: "Start Your Project" },
        { key: "cta.heading", label: "Heading", kind: "text", value: "Ready to Build Something Extraordinary?" },
        { key: "cta.body", label: "Text", kind: "long", value: "Whether you have blueprints in hand or just an idea on a napkin, we are here to help. Let's talk about your next project." },
        { key: "cta.button", label: "Button", kind: "text", value: "Let's Build Together" },
      ] },
      { title: "Search results and browser tab", spots: [
        { key: "seo.title", label: "Page title", kind: "text", value: "Constructed Matter — Building What Matters Most" },
        { key: "seo.description", label: "Description in search results", kind: "long", value: "Constructed Matter website and project dashboard." },
      ] },
    ],
  },
];

/** Site Content people draft (lib/site-content/access.ts); of them, Super Admins publish. */
export const canDraft = (role: string | null | undefined, email: string | null | undefined) => (role === "super_admin" || role === "admin") && canManageSiteContent(email);
export const canPublish = (role: string | null | undefined, email: string | null | undefined) => role === "super_admin" && canManageSiteContent(email);

export const editorPage = (key: string): EditorPage | null => EDITOR_PAGES.find((p) => p.key === key) ?? null;
export const spotsOf = (page: EditorPage): Spot[] => page.groups.flatMap((g) => g.spots);

/** An image is a file on this site or a full https address. */
export function isImageUrl(v: string): boolean {
  if (/^\/(?![/\\])[^\s\\]*$/.test(v)) return true;
  try { return new URL(v).protocol === "https:" && !/\s/.test(v); } catch { return false; }
}

/** The wording for each spot: the change if there is one, else what's in the code. */
export function textFor(pageKey: string, values: Values): (key: string) => string {
  const page = editorPage(pageKey);
  const spots = new Map(page ? spotsOf(page).map((s) => [s.key, s] as const) : []);
  return (key) => {
    const spot = spots.get(key);
    if (!spot) return "";
    const v = values[key];
    return typeof v === "string" && v.trim() && (spot.kind !== "image" || isImageUrl(v)) ? v : spot.value;
  };
}

/**
 * Apply edits to a page's changes. Blank, or the same as the code, removes the
 * change. Unknown spots and bad values are refused.
 */
export function applyEdits(pageKey: string, current: Values, edits: Record<string, unknown>): Values {
  const page = editorPage(pageKey);
  if (!page) throw new Error("No page with that name.");
  const spots = new Map(spotsOf(page).map((s) => [s.key, s] as const));
  const out: Values = Object.fromEntries(Object.entries(current).filter(([k]) => spots.has(k)));
  for (const [key, raw] of Object.entries(edits)) {
    const spot = spots.get(key);
    if (!spot) throw new Error(`There's no "${key}" on the ${page.label} page.`);
    if (raw !== null && typeof raw !== "string") throw new Error(`${spot.label}: that isn't text.`);
    let v = (raw ?? "").replace(/\r\n?/g, "\n").trim();
    if (spot.kind !== "long") v = v.replace(/\s*\n\s*/g, " ");
    if (v.length > MAX[spot.kind]) throw new Error(`${spot.label}: ${MAX[spot.kind]} characters at most.`);
    if (v && spot.kind === "image" && !isImageUrl(v)) throw new Error(`${spot.label}: use an uploaded photo or a full https:// address.`);
    if (!v || v === spot.value) delete out[key]; else out[key] = v;
  }
  return out;
}

/** Spots whose wording differs between two sets of changes. */
export function changedSpots(pageKey: string, a: Values, b: Values): { key: string; label: string; from: string; to: string }[] {
  const page = editorPage(pageKey);
  if (!page) return [];
  const ta = textFor(pageKey, a), tb = textFor(pageKey, b);
  return spotsOf(page).filter((s) => ta(s.key) !== tb(s.key)).map((s) => ({ key: s.key, label: s.label, from: ta(s.key), to: tb(s.key) }));
}
