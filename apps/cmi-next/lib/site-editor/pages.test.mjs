import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { applyEdits, canDraft, canPublish, changedSpots, EDITOR_PAGES, isImageUrl, spotsOf, textFor } from "./pages.ts";

const home = EDITOR_PAGES[0];
const HEAD = "services.heading";

test("every spot has its own key, original wording, and is on the page", () => {
  const keys = spotsOf(home).map((s) => s.key);
  assert.equal(new Set(keys).size, keys.length);
  for (const s of spotsOf(home)) {
    assert.ok(s.value.trim(), s.key);
    if (s.kind === "image") assert.ok(isImageUrl(s.value), s.key);
  }
  const src = ["home-view.tsx", "page.tsx"].map((f) => readFileSync(new URL(`../../app/${f}`, import.meta.url), "utf8")).join("\n");
  const used = [...src.matchAll(/\bt\("([^"]+)"\)/g)].map((m) => m[1]);
  for (const k of used) assert.ok(keys.includes(k), `${k} isn't a spot`);
  for (const k of keys) assert.ok(used.includes(k) || /^(services|process)\.\d\.(title|body)$/.test(k), `${k} isn't on the page`);
});

test("no change means the original wording, and blank goes back to it", () => {
  const original = textFor("home", {})(HEAD);
  assert.equal(original, "Services Built on Expertise");
  assert.equal(textFor("home", { [HEAD]: "  " })(HEAD), original);
  const v = applyEdits("home", {}, { [HEAD]: " New words " });
  assert.deepEqual(v, { [HEAD]: "New words" });
  assert.deepEqual(applyEdits("home", v, { [HEAD]: "" }), {});
  assert.deepEqual(applyEdits("home", v, { [HEAD]: original }), {});
});

test("bad edits are refused", () => {
  assert.throws(() => applyEdits("home", {}, { nope: "x" }));
  assert.throws(() => applyEdits("nope", {}, {}));
  assert.throws(() => applyEdits("home", {}, { [HEAD]: 5 }));
  assert.throws(() => applyEdits("home", {}, { [HEAD]: "x".repeat(161) }));
  for (const u of ["javascript:alert(1)", "//evil.com/x.png", "http://x.com/a.png", "/\\evil.com", "data:image/png;base64,x"]) assert.throws(() => applyEdits("home", {}, { "about.image": u }), u);
  assert.equal(applyEdits("home", {}, { "about.image": "https://x.com/a.png" })["about.image"], "https://x.com/a.png");
});

test("a bad saved photo falls back to the original; old spots drop out", () => {
  assert.equal(textFor("home", { "about.image": "javascript:1" })("about.image"), "/team/brandon-and-joe-optimized.webp");
  assert.deepEqual(applyEdits("home", { gone: "x" }, {}), {});
});

test("line breaks only where they're meant", () => {
  assert.equal(applyEdits("home", {}, { [HEAD]: "a\nb" })[HEAD], "a b");
  assert.equal(applyEdits("home", {}, { "hero.headline": "a\r\nb" })["hero.headline"], "a\nb");
});

test("the changes list shows before and after", () => {
  assert.deepEqual(changedSpots("home", {}, { [HEAD]: "New" }), [{ key: HEAD, label: "Heading", from: "Services Built on Expertise", to: "New" }]);
  assert.deepEqual(changedSpots("home", { [HEAD]: "New" }, { [HEAD]: "New" }), []);
});

test("only the Site Content people draft and publish", () => {
  const J = "jeremy@constructedmatter.com";
  assert.ok(canDraft("super_admin", J) && canPublish("super_admin", " JEREMY@constructedmatter.com "));
  assert.ok(!canDraft("super_admin", "ben@constructedmatter.com") && !canPublish("super_admin", "yovana@constructedmatter.com"));
  assert.ok(!canPublish("admin", J));
  for (const r of ["designer", "project_manager", null]) assert.ok(!canDraft(r, J), String(r));
});
