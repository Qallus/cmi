import { strict as assert } from "node:assert";
import { test } from "node:test";
import { cleanFields, isIpAddress } from "./rules.ts";
import { arizonaDay, exportRows, EXPORT_HEADERS, filterItems, host, NO_FILTERS, sortItems } from "./list.ts";

const item = (o) => ({
  id: o.name, category: "Other", tagline: null, description: null, login_url: null, ip_address: null, username: null, two_factor: null, mcp_url: null, mcp_note: null,
  owner_note: null, renews_on: null, sort_order: 0, archived_at: null, updated_at: "2026-12-02T18:00:00Z", has_password: false, has_notes: false, ...o,
});
const A = item({ name: "Supabase", category: "Data and files", login_url: "https://www.supabase.com/x", username: "me@x.co", has_password: true });
const B = item({ name: "Twilio", category: "Messaging", two_factor: "SMS" });
const C = item({ name: "Old tool", archived_at: "2026-01-01T00:00:00Z" });
const names = (l) => l.map((i) => i.name);

test("search and filters work together", () => {
  assert.deepEqual(names(filterItems([A, B, C], NO_FILTERS)), ["Supabase", "Twilio"]);
  assert.deepEqual(names(filterItems([A, B, C], { ...NO_FILTERS, show: "archived" })), ["Old tool"]);
  assert.equal(filterItems([A, B, C], { ...NO_FILTERS, show: "all" }).length, 3);
  assert.deepEqual(names(filterItems([A, B], { ...NO_FILTERS, q: "supabase.com data" })), ["Supabase"]);
  assert.deepEqual(names(filterItems([A, B], { ...NO_FILTERS, password: "no" })), ["Twilio"]);
  assert.deepEqual(names(filterItems([A, B], { ...NO_FILTERS, twoFactor: "yes", category: "Messaging" })), ["Twilio"]);
});

test("sorting keeps empty values last both ways", () => {
  assert.deepEqual(names(sortItems([B, A], "username", "asc")), ["Supabase", "Twilio"]);
  assert.deepEqual(names(sortItems([B, A], "username", "desc")), ["Supabase", "Twilio"]);
  assert.deepEqual(names(sortItems([A, B], "name", "desc")), ["Twilio", "Supabase"]);
});

test("the export has no secrets and no formulas", () => {
  const [row] = exportRows([{ ...A, username: "=HYPERLINK(1)", password_enc: "v1:secret", secure_notes_enc: "v1:secret" }]);
  assert.equal(row.length, EXPORT_HEADERS.length);
  assert.ok(!row.join(" ").includes("secret"));
  assert.ok(row.includes("'=HYPERLINK(1)"));
});

test("renewal dates are real dates, and clear when blank", () => {
  assert.equal(cleanFields({ renews_on: "2027-03-01" }, true).renews_on, "2027-03-01");
  assert.equal(cleanFields({ renews_on: "" }, true).renews_on, null);
  for (const v of ["2027-02-30", "03/01/2027", "soon"]) assert.throws(() => cleanFields({ renews_on: v }, true), v);
  assert.deepEqual(names(sortItems([A, { ...B, renews_on: "2027-03-01" }], "renews", "desc")), ["Twilio", "Supabase"]);
});

test("IP addresses, with or without a port", () => {
  for (const v of ["100.102.89.125", "192.168.1.10:8080", "0.0.0.0", "fd7a:115c::1", "::1", "[fd7a::1]:22"]) assert.ok(isIpAddress(v), v);
  for (const v of ["256.1.1.1", "1.2.3", "1.2.3.4:0", "1.2.3.4:70000", "01.2.3.4", "example.com", "https://1.2.3.4", "1.2.3.4/x", ":::", "javascript:1:2"]) assert.ok(!isIpAddress(v), v);
  assert.equal(cleanFields({ ip_address: " 100.102.89.125 " }, true).ip_address, "100.102.89.125");
  assert.equal(cleanFields({ ip_address: "" }, true).ip_address, null);
  assert.throws(() => cleanFields({ ip_address: "nope" }, true));
  assert.deepEqual(names(filterItems([A, { ...B, ip_address: "100.102.89.125" }], { ...NO_FILTERS, q: "100.102" })), ["Twilio"]);
});

test("hosts and days", () => {
  assert.equal(host(A.login_url), "supabase.com");
  assert.equal(host("nope"), "");
  assert.equal(arizonaDay("2026-12-02T03:00:00Z"), "2026-12-01");
});
