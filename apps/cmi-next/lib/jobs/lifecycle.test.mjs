import { strict as assert } from "node:assert";
import { test } from "node:test";
import { boardColumns, bringBackTo, moveFields, moveProblem, onBoard, pickableStatuses } from "./lifecycle.ts";
import { addMonths, canEditWarranty, cleanDate, cleanMonths, coverage } from "./warranty.ts";

const ALL = ["draft", "opportunity", "active_budget", "pre_construction_design", "active_project", "punchlist", "warranty", "closed", "long_lead", "not_moving_forward", "on_hold", "cancelled"];
const base = { today: "2026-12-02", now: "2026-12-02T18:00:00Z", defaultMonths: 24 };

test("board shows four columns plus any other status in use", () => {
  assert.deepEqual(boardColumns([], ALL), ["pre_construction_design", "active_project", "punchlist", "closed"]);
  assert.deepEqual(boardColumns([{ status: "long_lead" }, { status: "on_hold" }, { status: "warranty" }], ALL).slice(4), ["long_lead"]);
});

test("held, warranty and older closed jobs stay off the board", () => {
  assert.equal(onBoard({ status: "on_hold" }, base.today), false);
  assert.equal(onBoard({ status: "warranty" }, base.today), false);
  assert.equal(onBoard({ status: "closed", closed_on: "2026-11-02" }, base.today), true);
  assert.equal(onBoard({ status: "closed", closed_on: "2026-11-01" }, base.today), false);
  assert.equal(onBoard({ status: "closed", closed_on: null }, base.today), false);
  assert.equal(onBoard({ status: "punchlist" }, base.today), true);
});

test("status pickers leave out Pre-Con and off-board statuses, except the current one", () => {
  const p = pickableStatuses(ALL, "on_hold");
  assert.ok(p.includes("on_hold") && p.includes("punchlist"));
  for (const s of ["long_lead", "not_moving_forward", "warranty"]) assert.ok(!p.includes(s), s);
});

test("open punch items block Closed unless an admin confirms", () => {
  const m = { from: "punchlist", to: "closed", openPunchItems: 2 };
  assert.equal(moveProblem({ ...m, role: "project_manager", overridePunch: true }).code, "PUNCH_OPEN");
  assert.equal(moveProblem({ ...m, role: "project_manager" }).canOverride, false);
  assert.equal(moveProblem({ ...m, role: "admin" }).canOverride, true);
  assert.equal(moveProblem({ ...m, role: "admin", overridePunch: true }), null);
  assert.equal(moveProblem({ ...m, openPunchItems: 0 }), null);
  // Going round through Active doesn't help.
  assert.equal(moveProblem({ ...m, from: "active_project" }).code, "PUNCH_OPEN");
  assert.equal(moveProblem({ ...m, to: "active_project" }), null);
});

test("warranty, long lead and not moving forward aren't status changes; hold needs a reason", () => {
  for (const to of ["warranty", "long_lead", "not_moving_forward"]) assert.equal(moveProblem({ from: "active_project", to, openPunchItems: 0 }).code, "USE_ACTION");
  assert.equal(moveProblem({ from: "active_project", to: "on_hold", openPunchItems: 0, holdReason: " " }).code, "HOLD_REASON");
  assert.equal(moveProblem({ from: "active_project", to: "on_hold", openPunchItems: 0, holdReason: "Client paused" }), null);
});

test("closing starts the warranty; reopening clears it", () => {
  assert.deepEqual(moveFields({ ...base, from: "punchlist", to: "closed" }), { closed_on: base.today, warranty_start_date: base.today, warranty_months: 24 });
  assert.deepEqual(moveFields({ ...base, from: "closed", to: "active_project" }), { closed_on: null, warranty_start_date: null, warranty_months: null });
  assert.deepEqual(moveFields({ ...base, from: "warranty", to: "closed" }), {});
});

test("hold remembers where the job was and bring back clears it", () => {
  assert.equal(moveFields({ ...base, from: "active_project", to: "on_hold", holdReason: " Permit ", holdUntil: "2027-01-05" }).on_hold_from, "active_project");
  const back = moveFields({ ...base, from: "on_hold", to: "active_project", heldFrom: "active_project" });
  assert.deepEqual(Object.values(back), [null, null, null, null]);
  // Held while closed: back to Closed keeps the warranty, elsewhere clears it.
  assert.ok(!("warranty_start_date" in moveFields({ ...base, from: "closed", to: "on_hold", holdReason: "x" })));
  assert.ok(!("warranty_start_date" in moveFields({ ...base, from: "on_hold", to: "closed", heldFrom: "closed" })));
  assert.equal(moveFields({ ...base, from: "on_hold", to: "active_project", heldFrom: "closed" }).warranty_start_date, null);
  assert.equal(bringBackTo("punchlist", ALL, "active_project"), "punchlist");
  assert.equal(bringBackTo(null, ALL, "active_project"), "active_project");
  assert.equal(bringBackTo("on_hold", ALL, "active_project"), "active_project");
});

test("warranty end dates", () => {
  assert.equal(addMonths("2026-12-02", 24), "2028-12-02");
  assert.equal(addMonths("2028-02-29", 24), "2030-02-28");
  assert.equal(addMonths("2026-12-31", 2), "2027-02-28");
  assert.equal(addMonths("2026-01-31", 1), "2026-02-28");
});

test("active through the last day, expired the next", () => {
  const job = { warranty_start_date: "2024-12-02", warranty_months: 24 };
  assert.deepEqual(coverage(job, 0, "2026-12-02"), { state: "active", ends: "2026-12-02", daysLeft: 0, months: 24 });
  assert.equal(coverage(job, 0, "2026-12-03").state, "expired");
  assert.equal(coverage(job, 12, "2026-12-03").ends, "2027-12-02");
  assert.equal(coverage({ warranty_start_date: null, warranty_months: 24 }, 0, "2026-12-02").state, "needs_dates");
  assert.equal(coverage({ warranty_start_date: "2026-01-01", warranty_months: null }, 12, "2026-12-02").state, "needs_dates");
});

test("only Super Admins edit warranties; input is checked", () => {
  assert.equal(canEditWarranty("super_admin"), true);
  for (const r of ["admin", "project_manager", null]) assert.equal(canEditWarranty(r), false);
  assert.equal(cleanMonths("12"), 12);
  for (const v of ["", null, 0, -1, 1.5, 601, "abc"]) assert.equal(cleanMonths(v), null);
  assert.equal(cleanMonths(0, 0), 0);
  assert.equal(cleanDate("2026-02-30"), null);
  assert.equal(cleanDate("2026-02-28"), "2026-02-28");
});
