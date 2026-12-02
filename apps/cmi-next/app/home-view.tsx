import Link from "next/link";
import {
  ArrowRight,
  Brain,
  BriefcaseBusiness,
  Building2,
  ClipboardCheck,
  ChevronRight,
  ClipboardList,
  Construction,
  DraftingCompass,
  Handshake,
  Home,
  MonitorCog,
  Package,
  Phone,
  Star,
  Waves,
} from "lucide-react";
import { textFor } from "@/lib/site-editor/pages";
import { SiteHeader } from "@/components/site/site-header";
import { SiteFooter } from "@/components/site/site-footer";
import { HomeFeaturedProjects } from "./home-featured-projects";
import { HeroCarousel } from "./home-hero";
import { HomeVideoBackground } from "./home-video-background";
import { loadPortfolioItems } from "@/lib/portfolio/data";
import { isFeatureEnabled } from "@/lib/flags";
import { PREQUAL_FLAG } from "@/lib/prequal/access";
import type { PortfolioItem } from "@/lib/portfolio/types";

// Every card on the home grid routes to the Services overview page.
const SERVICE_CARDS = [
  {
    href: "/services",
    icon: Home,
  },
  {
    href: "/services",
    icon: Building2,
  },
  {
    href: "/services",
    icon: BriefcaseBusiness,
  },
  {
    href: "/services",
    icon: ClipboardList,
  },
  {
    href: "/services",
    icon: DraftingCompass,
  },
  {
    href: "/services",
    icon: Waves,
  },
];

const FEATURED_PROJECTS = [
  {
    title: "Ambassador ADU",
    category: "ADU",
    location: "Arcadia / Scottsdale",
    year: "2024",
    body: "Full kitchen, private bath, custom interior detailing.",
    image: "https://images.squarespace-cdn.com/content/v1/61045ebed448e64bea2d4efb/f8d1c98a-e6b7-4b1d-ab9e-3ce111e9b817/Kit+Detail+2.jpg",
    href: "/portfolio/ambassador-adu",
  },
  {
    title: "Conrad Interior",
    category: "Design Coordination",
    location: "Scottsdale",
    year: "2024",
    body: "Warm material palette, custom millwork, layered lighting.",
    image: "https://images.squarespace-cdn.com/content/v1/61045ebed448e64bea2d4efb/a5134c71-2845-460c-98cc-a897b612b5d5/Conrad+Residence-13.jpg",
    href: "/portfolio/conrad-interior",
  },
  {
    title: "Ply Place",
    category: "Residential",
    location: "Scottsdale",
    year: "2024",
    body: "Complex custom residential, clean finishes, refined detailing.",
    image: "https://images.squarespace-cdn.com/content/v1/61045ebed448e64bea2d4efb/1738363725187-C9L2JWZOXXQT2M517PCG/Keim-10.jpg",
    href: "/portfolio/ply-place",
  },
  {
    title: "Garden Plaza",
    category: "Commercial",
    location: "Scottsdale",
    year: "2023",
    body: "Tenant improvement, MEP coordination, interior build-out.",
    image: "https://images.squarespace-cdn.com/content/v1/61045ebed448e64bea2d4efb/1712244593060-S7HC61T66LQH3IRBMVR9/Trinity+Church-14.jpg",
    href: "/portfolio/garden-plaza",
  },
  {
    title: "Parco",
    category: "Residential",
    location: "Scottsdale",
    year: "2023",
    body: "High-end custom home, precision materials and finishes.",
    image: "https://images.squarespace-cdn.com/content/v1/61045ebed448e64bea2d4efb/c1b7f55a-c05b-415d-9dd4-8bdffe9f2949/Parco+Residence-12.jpg",
    href: "/portfolio/parco",
  },
  {
    title: "Res. Inn",
    category: "Commercial",
    location: "Scottsdale",
    year: "2024",
    body: "12,000 sq ft · 6-month timeline.",
    image: "https://images.squarespace-cdn.com/content/v1/61045ebed448e64bea2d4efb/1712241900212-YJ82KS4IKVY52B3LLIZJ/Hotel-2.jpg",
    href: "/portfolio/res-inn",
  },
];

const PROCESS_STEPS = [
  {
    number: "01",
    icon: Brain,
  },
  {
    number: "02",
    icon: ClipboardCheck,
  },
  {
    number: "03",
    icon: MonitorCog,
  },
  {
    number: "04",
    icon: Package,
  },
  {
    number: "05",
    icon: Construction,
  },
];

const REVIEWS = [
  {
    name: "Bryan McMichael",
    label: "Office Build-Out Client",
    initials: "BM",
    color: "#1a73e8",
    quote:
      "Constructed Matter did an amazing job on our office build-out. Everything from start to finish was smooth, professional, and well-organized. Joe and Brandon were great to work with, super responsive, and clearly take pride in their craft. The finished space looks fantastic, and we couldn't be happier.",
  },
  {
    name: "John",
    label: "Local Guide - Homeowner",
    initials: "J",
    color: "#34a853",
    quote:
      "We couldn't be more excited with the transformation our home has taken. The interior and exterior upgrades have given our old home a new life. The attention to detail is unmatched. We wish we did it sooner.",
  },
  {
    name: "berlitz",
    label: "Verified Google Reviewer",
    initials: "B",
    color: "#ea4335",
    quote:
      "Brandon and Joe know their business inside and out from planning to execution, they bring both expertise and professionalism to the table. Working with them has been a smooth and great experience from start to finish. Highly recommend them for their services.",
  },
];

// Map a DB portfolio row into the shape the Featured Projects slider expects.
function toFeatured(item: PortfolioItem) {
  const image = item.featured_image || (item.gallery_images || [])[0] || "";
  const body = item.subtitle || item.description || "";
  return {
    title: item.title,
    category: item.category || "Project",
    location: item.location || "Arizona",
    year: item.year ? String(item.year) : "",
    body: body.length > 120 ? `${body.slice(0, 117)}…` : body,
    image,
    href: `/portfolio/${item.slug || item.id}`,
  };
}

/** The home page. `values` are the website editor's changes; the rest is the wording in lib/site-editor/pages.ts. */
export async function HomeView({ values }: { values: Record<string, string> }) {
  const t = textFor("home", values);
  // The prequalification page 404s when its flag is off, so the band goes with
  // it rather than leaving a dead link on the homepage.
  const tradePartnersOn = await isFeatureEnabled(PREQUAL_FLAG);

  // The slider shows ONLY items marked "Featured" in the portfolio editor.
  // Fall back to the curated demo list if nothing is featured yet or the DB
  // is unavailable, so the homepage never renders an empty slider.
  let featured = FEATURED_PROJECTS;
  try {
    const items = await loadPortfolioItems({ publishedOnly: true, featuredOnly: true });
    const withImages = items.filter(item => item.featured_image || (item.gallery_images || []).length);
    if (withImages.length) featured = withImages.slice(0, 8).map(toFeatured);
  } catch {
    // keep the curated fallback
  }

  return (
    <>
      <SiteHeader />
      <main id="main-content" tabIndex={-1}>
        {/* ── Hero ────────────────────────────────────────────── */}
        <section className="relative flex min-h-[calc(100vh-72px)] items-end overflow-hidden bg-black">
          <HeroCarousel images={[t("hero.image_1"), t("hero.image_2"), t("hero.image_3")]} />
          <div
            className="absolute inset-0"
            style={{
              background:
                "linear-gradient(90deg, rgba(0,0,0,0.78) 0%, rgba(0,0,0,0.6) 36%, rgba(0,0,0,0.28) 100%), linear-gradient(0deg, rgba(0,0,0,0.58) 0%, rgba(0,0,0,0.22) 42%, rgba(0,0,0,0.38) 100%)",
            }}
          />
          <div className="relative z-10 mx-auto w-full max-w-7xl px-5 pb-20 lg:px-8">
            <div className="text-[11px] font-semibold uppercase tracking-[0.32em] text-accent">{t("hero.eyebrow")}</div>
            <h1 className="mt-3 font-display text-5xl font-semibold leading-tight tracking-tight whitespace-pre-line text-white md:text-6xl lg:text-7xl">
              {t("hero.headline")}
            </h1>
            <p className="mt-6 max-w-xl text-base leading-7 text-white/75">
              {t("hero.body")}
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-4">
              <Link href="/portfolio" className="inline-flex items-center gap-2 rounded-lg border border-white/30 bg-white/10 px-6 py-3 text-sm font-semibold text-white backdrop-blur transition hover:bg-white/20">
                {t("hero.work_button")} <ArrowRight className="h-4 w-4" />
              </Link>
              <a href="tel:+14806284458" className="inline-flex items-center gap-2 rounded-lg bg-accent px-6 py-3 text-sm font-semibold text-white transition hover:bg-accent/90">
                <Phone className="h-4 w-4" /> {t("hero.call_button")}
              </a>
            </div>
          </div>
        </section>

        {/* ── Services ────────────────────────────────────────── */}
        <section className="border-b border-border bg-background py-20">
          <div className="mx-auto max-w-7xl px-5 lg:px-8">
            <div className="text-[11px] font-semibold uppercase tracking-[0.28em] text-accent">{t("services.eyebrow")}</div>
            <h2 className="mt-4 font-display text-4xl font-semibold tracking-tight">{t("services.heading")}</h2>
            <div className="mt-12 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
              {SERVICE_CARDS.map((s, i) => (
                <Link key={i} href={s.href} className="group block rounded-xl border border-border bg-card p-6 transition hover:border-accent/40 hover:shadow-md">
                  <s.icon className="mb-8 h-6 w-6 text-accent" strokeWidth={1.5} />
                  <h3 className="font-semibold transition group-hover:text-accent">{t(`services.${i + 1}.title`)}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{t(`services.${i + 1}.body`)}</p>
                </Link>
              ))}
            </div>
          </div>
        </section>

        {/* ── Featured Projects ────────────────────────────────── */}
        <HomeFeaturedProjects projects={featured} eyebrow={t("featured.eyebrow")} heading={t("featured.heading")} linkLabel={t("featured.link")} />

        {/* ── About / Stats ────────────────────────────────────── */}
        <section className="border-b border-border bg-background py-20">
          <div className="mx-auto max-w-7xl px-5 lg:px-8">
            <div className="grid items-center gap-12 lg:grid-cols-2">
              <div className="relative">
                <img
                  src={t("about.image")}
                  alt={t("about.image_alt")}
                  className="w-full rounded-2xl object-cover"
                />
                <div className="absolute -bottom-4 -right-4 rounded-xl border border-border bg-card px-5 py-4 shadow-lg">
                  <div className="font-display text-3xl font-semibold text-accent">{t("about.stat")}</div>
                  <div className="mt-0.5 whitespace-pre-line text-xs text-muted-foreground">{t("about.stat_label")}</div>
                </div>
              </div>
              <div>
                <div className="text-[11px] font-semibold uppercase tracking-[0.28em] text-accent">{t("about.eyebrow")}</div>
                <h2 className="mt-4 font-display text-4xl font-semibold tracking-tight">{t("about.heading")}</h2>
                <p className="mt-6 leading-7 text-muted-foreground">
                  {t("about.body_1")}
                </p>
                <p className="mt-4 leading-7 text-muted-foreground">
                  {t("about.body_2")}
                </p>
                <div className="mt-8 flex flex-wrap gap-4">
                  <Link href="/team" className="inline-flex items-center gap-2 rounded-lg border border-border px-5 py-2.5 text-sm font-semibold transition hover:border-accent hover:text-accent">
                    {t("about.team_button")}
                  </Link>
                  <Link href="/contact" className="inline-flex items-center gap-2 rounded-lg bg-accent px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-accent/90">
                    {t("about.contact_button")} <ArrowRight className="h-4 w-4" />
                  </Link>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* ── CTA ─────────────────────────────────────────────── */}
        <section className="bg-[#111111] py-24 text-white lg:py-32">
          <div className="mx-auto max-w-7xl px-5 lg:px-8">
            <div className="text-center">
              <div className="text-[11px] font-semibold uppercase tracking-[0.28em] text-accent">{t("process.eyebrow")}</div>
              <h2 className="mt-4 font-display text-4xl font-semibold leading-tight text-white lg:text-6xl">{t("process.heading")}</h2>
            </div>
            <div className="mt-14 grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
              {PROCESS_STEPS.map((step, i) => (
                <div key={step.number} className="group relative min-h-[220px] overflow-hidden rounded-xl border border-white/10 bg-white/[0.035] p-5 transition hover:border-accent/45 hover:bg-accent/10">
                  <div className="text-[11px] font-semibold tracking-[0.16em] text-white/20 transition group-hover:text-accent/70">{step.number}</div>
                  <div className="flex min-h-[160px] flex-col items-center justify-center gap-5 text-center">
                    <div className="flex h-16 w-16 items-center justify-center rounded-full border border-white/15 bg-white/[0.04] transition group-hover:border-accent/45">
                      <step.icon className="h-7 w-7 text-white/75" strokeWidth={1.4} />
                    </div>
                    <h3 className="font-display text-lg font-semibold leading-snug text-white">{t(`process.${i + 1}.title`)}</h3>
                    <p className="max-h-0 overflow-hidden text-sm leading-6 text-white/70 opacity-0 transition-all duration-300 group-hover:max-h-32 group-hover:opacity-100">{t(`process.${i + 1}.body`)}</p>
                  </div>
                </div>
              ))}
            </div>
            <p className="mx-auto mt-16 max-w-3xl text-center font-display text-2xl font-semibold leading-snug text-white lg:mt-20 lg:text-3xl">
              {t("process.closing")}
            </p>
          </div>
        </section>

        {/* ── Trade partners ──────────────────────────────────
            A different audience from the rest of the page — trades, not
            homeowners — so it reads as a quiet aside rather than competing
            with the closing CTA. */}
        {tradePartnersOn && (
          <section className="border-b border-border bg-card py-10">
            <div className="mx-auto flex max-w-7xl flex-col items-start gap-4 px-5 sm:flex-row sm:items-center sm:justify-between lg:px-8">
              <div className="flex items-start gap-4">
                <div className="hidden h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-accent/10 sm:flex">
                  <Handshake className="h-5 w-5 text-accent" strokeWidth={1.6} />
                </div>
                <div>
                  <p className="font-display text-lg font-semibold">{t("partners.heading")}</p>
                  <p className="mt-0.5 text-sm leading-relaxed text-muted-foreground">
                    {t("partners.body")}
                  </p>
                </div>
              </div>
              <Link
                href="/prequalification"
                className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap text-sm font-semibold text-accent transition hover:underline"
              >
                {t("partners.link")} <ArrowRight className="h-4 w-4" />
              </Link>
            </div>
          </section>
        )}

        <section className="border-b border-border bg-background py-24 lg:py-32">
          <div className="mx-auto max-w-7xl px-5 lg:px-8">
            <div className="mb-14 flex flex-col justify-between gap-6 sm:flex-row sm:items-end">
              <div>
                <div className="text-[11px] font-semibold uppercase tracking-[0.24em] text-accent">{t("reviews.eyebrow")}</div>
                <h2 className="mt-3 font-display text-4xl font-semibold tracking-tight lg:text-5xl">{t("reviews.heading")}</h2>
                <div className="mt-4 flex items-center gap-3">
                  <div className="flex gap-0.5" aria-label="5 star rating">
                    {Array.from({ length: 5 }).map((_, index) => (
                      <Star key={index} className="h-4 w-4 fill-yellow-400 text-yellow-400" />
                    ))}
                  </div>
                  <span className="text-sm font-semibold">5.0</span>
                  <span className="text-sm text-muted-foreground">{t("reviews.count")}</span>
                </div>
              </div>
              <a href="https://www.google.com/search?q=Constructed+Matter+reviews" target="_blank" rel="noreferrer" className="inline-flex items-center justify-center gap-2 rounded-lg border border-border px-6 py-3 text-sm font-semibold transition hover:border-accent hover:text-accent">
                {t("reviews.button")} <ArrowRight className="h-4 w-4" />
              </a>
            </div>
            <div className="grid gap-6 lg:grid-cols-3">
              {REVIEWS.map((review) => (
                <article key={review.name} className="flex min-h-[280px] flex-col rounded-xl border border-border bg-card p-8">
                  <div className="mb-5 flex gap-0.5" aria-label="5 star rating">
                    {Array.from({ length: 5 }).map((_, index) => (
                      <Star key={index} className="h-4 w-4 fill-yellow-400 text-yellow-400" />
                    ))}
                  </div>
                  <p className="flex-1 text-sm leading-7 text-muted-foreground">{review.quote}</p>
                  <div className="mt-6 flex items-center gap-3 border-t border-border pt-5">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-sm font-semibold text-white" style={{ background: review.color }}>
                      {review.initials}
                    </div>
                    <div>
                      <div className="text-sm font-semibold">{review.name}</div>
                      <div className="text-xs text-muted-foreground">{review.label}</div>
                    </div>
                    <div className="ml-auto text-lg font-semibold text-[#4285f4]">G</div>
                  </div>
                </article>
              ))}
            </div>
          </div>
        </section>

        <section className="relative overflow-hidden py-24 text-center text-white lg:py-32">
          <div className="absolute inset-0 overflow-hidden">
            <HomeVideoBackground />
          </div>
          <div className="absolute inset-0 bg-black/88" />
          <div className="absolute inset-0 bg-gradient-to-b from-black/60 via-black/60 to-black/90" />
          <div className="relative z-10 mx-auto max-w-2xl px-5">
            <div className="text-[11px] font-semibold uppercase tracking-[0.28em] text-accent">{t("cta.eyebrow")}</div>
            <h2 className="mt-4 font-display text-4xl font-semibold leading-tight tracking-tight lg:text-5xl">{t("cta.heading")}</h2>
            <p className="mt-5 text-base leading-7 text-white/75">
              {t("cta.body")}
            </p>
            <div className="mt-8 flex flex-wrap justify-center gap-4">
              <Link href="/contact" className="inline-flex items-center gap-2 rounded-lg bg-accent px-6 py-3 text-sm font-semibold text-white transition hover:bg-accent/90">
                {t("cta.button")} <ChevronRight className="h-4 w-4" />
              </Link>
            </div>
          </div>
        </section>

      </main>
      <SiteFooter />
    </>
  );
}
