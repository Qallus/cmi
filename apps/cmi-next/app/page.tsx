import type { Metadata } from "next";
import { HomeView } from "./home-view";
import { textFor } from "@/lib/site-editor/pages";
import { publishedValues } from "@/lib/site-editor/data";

// Refresh the cached home page every 60s so newly published (and featured)
// portfolio items appear in the Featured Projects slider without a redeploy.
// Publishing in the website editor refreshes it straight away.
export const revalidate = 60;

export async function generateMetadata(): Promise<Metadata> {
  const t = textFor("home", await publishedValues("home"));
  return { title: t("seo.title"), description: t("seo.description") };
}

export default async function HomePage() {
  return <HomeView values={await publishedValues("home")} />;
}
