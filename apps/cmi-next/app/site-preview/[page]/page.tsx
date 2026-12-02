// A website editor draft, for people with its private link. Never indexed.
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { HomeView } from "../../home-view";
import { previewValues } from "@/lib/site-editor/data";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Draft preview — Constructed Matter", robots: { index: false, follow: false }, referrer: "no-referrer" };

export default async function SitePreviewPage({ params, searchParams }: { params: Promise<{ page: string }>; searchParams: Promise<{ token?: string }> }) {
  const [{ page }, { token }] = await Promise.all([params, searchParams]);
  const values = typeof token === "string" ? await previewValues(page, token) : null;
  if (!values) notFound();
  return (
    <>
      <div className="sticky top-0 z-[60] bg-amber-400 px-4 py-2 text-center text-sm font-medium text-black">Preview of a draft. Only people with this link can see it.</div>
      {page === "home" ? <HomeView values={values} /> : null}
    </>
  );
}
