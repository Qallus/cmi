# Website editor: plan

Status: step 1 (storage, versions, Home) built 2026-12-02 behind `site_editor`. Jeremy's answers: Admins draft and Super Admins publish; menu labels only; start with Home.

## The problem
Home, About, Services, ADU / Casita, Improve Your Home, the trade partner page and the site menu are written in code. Only a developer can change them. Claude and Bolt can't.

Landing pages, blog, portfolio, team profiles, business cards and events can already be edited.

The old **Site Content** screen saves text that no public page reads. It should be replaced by this.

## What we would build
1. **Editable text and photos.** Each page gets named spots, such as "Home headline". The wording in the code stays as the fallback, so a page can never go blank.
2. **Draft, preview, publish, undo.** The same steps landing pages use now (`lib/site-pages/data.ts`). Every version is kept.
3. **Claude and Bolt tools.** List a page's spots, save a draft, get a preview link, publish, go back. Publishing always asks first.
4. **Menu and search text.** Menu labels and order, page titles and descriptions.

Super Admins only. Layout and new page types stay in code. Legal pages stay in code too, so they only change with a review.

## Order
1. Storage, versions and the Home page.
2. About and Services.
3. The remaining pages, the menu and search text.
4. Retire Site Content.

Each step ships behind a switch (`site_editor`, off).

## Decisions needed
- May Admins save drafts, with only Super Admins publishing?
- Should the menu be editable, or only its labels?
- Is Home the right page to start with?
