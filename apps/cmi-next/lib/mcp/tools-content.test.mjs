import { strict as assert } from "node:assert";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { imageType } from "./image-check.ts";
import { publicProblem } from "../agent/public-gate.ts";
import { TRASH_POLICY } from "./safety.ts";

const dir = new URL("./", import.meta.url);
const source = readdirSync(dir).filter((f) => /^tools.*\.ts$/.test(f)).map((f) => readFileSync(new URL(f, dir), "utf8")).join("\n");
const names = [...source.matchAll(/^\s*name: "([a-z_]+)",/gm)].map((m) => m[1]);

test("every Claude tool has its own name", () => {
  const twice = names.filter((n, i) => names.indexOf(n) !== i);
  assert.deepEqual(twice, []);
});

test("the tool list doc names every tool", () => {
  const doc = readFileSync(new URL("../../../../docs/mcp/CMI-TOOLS.md", import.meta.url), "utf8");
  assert.deepEqual(names.filter((n) => !doc.includes(`\`${n}\``)), [], "add it to docs/mcp/CMI-TOOLS.md");
});

test("images are recognised by their bytes, and SVG or text is refused", () => {
  const pad = (a) => Uint8Array.from([...a, ...new Array(12).fill(0)]);
  assert.equal(imageType(pad([0x89, 0x50, 0x4e, 0x47])).ext, "png");
  assert.equal(imageType(pad([0xff, 0xd8, 0xff])).ext, "jpg");
  assert.equal(imageType(new TextEncoder().encode("GIF89a......")).ext, "gif");
  assert.equal(imageType(new TextEncoder().encode("RIFF0000WEBPxx")).ext, "webp");
  assert.equal(imageType(new TextEncoder().encode("<svg onload=alert(1)>")), null);
  assert.equal(imageType(new Uint8Array(3)), null);
});

test("Bolt can't publish or share with clients in a plain edit", () => {
  assert.ok(publicProblem("create", "blog_post", { status: "published" }));
  assert.ok(publicProblem("create", "portfolio_item", { title: "x" }), "public by default");
  assert.ok(publicProblem("create", "team_member", { name: "x" }));
  assert.ok(publicProblem("create", "job_update", { body: "x" }), "client-visible by default");
  assert.ok(publicProblem("update", "blog_post", { title: "x" }), "may already be live");
  assert.ok(publicProblem("update", "invoice", { client_visible: true }));
  assert.equal(publicProblem("create", "blog_post", { title: "x" }), null);
  assert.equal(publicProblem("create", "portfolio_item", { status: "draft" }), null);
  assert.equal(publicProblem("create", "job_update", { visibility: "internal" }), null);
  assert.equal(publicProblem("update", "job", { status: "active_project" }), null);
});

test("records with parts keep them for restore", () => {
  assert.deepEqual(TRASH_POLICY.invoice.children, [{ table: "invoice_line_items", column: "invoice_id" }]);
  assert.equal(TRASH_POLICY.selection.children.length, 4);
  assert.equal(TRASH_POLICY.quote.links.length, 4);
});
