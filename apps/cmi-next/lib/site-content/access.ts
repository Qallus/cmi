// Who manages Site Content (the public website: pages and wording, portfolio,
// blog, team profiles, landing pages). Only these three sign-ins, in the
// dashboard and through Claude and Bolt, which act as the person using them.
// Everyone else can still read the team list. Pure, tested.

export const SITE_CONTENT_EMAILS = [
  "jeremy@constructedmatter.com",
  "brandon@constructedmatter.com",
  "joe@constructedmatter.com",
] as const;

/** A per-person switch the sidebar, search and All features read like a feature flag. */
export const SITE_CONTENT_ACCESS = "access:site_content";

export function canManageSiteContent(email: string | null | undefined): boolean {
  return (SITE_CONTENT_EMAILS as readonly string[]).includes((email ?? "").trim().toLowerCase());
}

/** Records behind Site Content that Claude and Bolt's general record tools must not change for anyone else. */
export const SITE_CONTENT_ENTITIES = ["blog_post", "portfolio_item", "team_member", "site_page"] as const;
export const isSiteContentEntity = (entity: string) => (SITE_CONTENT_ENTITIES as readonly string[]).includes(entity);
export const SITE_CONTENT_DENIED = "Only Jeremy, Brandon and Joe can change Site Content.";
