import { strict as assert } from "node:assert";
import { test } from "node:test";
import { arizonaDay, databaseCopiesToDelete, fileKey, filesToCopy, runIsStale, runStatus } from "./rules.ts";

test("only new or changed files are copied, and nothing is dropped for being deleted", () => {
  const done = [{ bucket: "a", name: "x.jpg", updated_at: "2026-12-01T00:00:00Z", size: 10 }, { bucket: "a", name: "gone.jpg", updated_at: "t", size: 1 }];
  const now = [
    { bucket: "a", name: "x.jpg", updated_at: "2026-12-01T00:00:00Z", size: 10 },
    { bucket: "a", name: "y.jpg", updated_at: "2026-12-02T00:00:00Z", size: 5 },
    { bucket: "b", name: "x.jpg", updated_at: "2026-12-01T00:00:00Z", size: 10 },
  ];
  assert.deepEqual(filesToCopy(now, done).map((o) => `${o.bucket}/${o.name}`), ["a/y.jpg", "b/x.jpg"]);
  assert.equal(filesToCopy([{ ...now[0], updated_at: "2026-12-03T00:00:00Z" }], done).length, 1);
  assert.equal(filesToCopy([{ ...now[0], size: 11 }], done).length, 1);
  assert.equal(fileKey("cmi-media", "website/a b.jpg"), "CMI Backups/files/cmi-media/website/a b.jpg");
});

test("database copies: 30 days, then one a month for a year", () => {
  const days = Array.from({ length: 500 }, (_, i) => new Date(Date.UTC(2026, 11, 4) - i * 86400000).toISOString().slice(0, 10));
  const drop = new Set(databaseCopiesToDelete(days));
  const kept = days.filter((d) => !drop.has(d));
  for (const d of days.slice(0, 30)) assert.ok(!drop.has(d), d);
  const monthly = kept.filter((d) => !days.slice(0, 30).includes(d));
  assert.ok(monthly.length <= 12 && monthly.length >= 10, String(monthly.length));
  assert.ok(monthly.every((d) => d.endsWith("-01") || d === days.at(-1)), monthly.join());
  assert.deepEqual(databaseCopiesToDelete(["2026-12-01"]), []);
});

test("results and days", () => {
  assert.equal(runStatus(0, true), "ok");
  assert.equal(runStatus(2, true), "partial");
  assert.equal(runStatus(0, false), "partial");
  assert.equal(runStatus(1, false), "failed");
  assert.equal(arizonaDay(new Date("2026-12-04T08:30:00Z")), "2026-12-04");
  assert.equal(arizonaDay(new Date("2026-12-04T06:30:00Z")), "2026-12-03");
});

test("a run counts as stopped after 30 minutes without progress, or 3 hours in all", () => {
  const start = "2026-12-04T20:41:00Z", t = (iso) => new Date(iso).getTime();
  assert.equal(runIsStale(start, "2026-12-04T20:46:00Z", t("2026-12-04T21:10:00Z")), false);
  assert.equal(runIsStale(start, "2026-12-04T20:46:00Z", t("2026-12-04T21:16:00Z")), true);
  assert.equal(runIsStale(start, null, t("2026-12-04T21:05:00Z")), false);
  assert.equal(runIsStale(start, null, t("2026-12-04T21:11:00Z")), true);
  assert.equal(runIsStale(start, "2026-12-04T23:40:00Z", t("2026-12-04T23:41:00Z")), true);
  // A file copied by an earlier run doesn't make this one look alive.
  assert.equal(runIsStale(start, "2026-12-03T09:00:00Z", t("2026-12-04T21:00:00Z")), false);
});
