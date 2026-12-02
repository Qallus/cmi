import { strict as assert } from "node:assert";
import { test } from "node:test";
import { accountChangeProblem } from "./account-rules.ts";

test("only admins manage accounts", () => {
  for (const role of ["project_manager", "staff", "designer", "estimator", "superintendent", "viewer", null, undefined]) {
    assert.ok(accountChangeProblem(role, "staff"), String(role));
    assert.ok(accountChangeProblem(role, null, "admin"), String(role));
  }
  assert.equal(accountChangeProblem("admin", "staff", "project_manager"), null);
  assert.equal(accountChangeProblem("super_admin", "admin"), null);
});

test("only a Super Admin touches or makes a Super Admin", () => {
  assert.ok(accountChangeProblem("admin", "super_admin"));
  assert.ok(accountChangeProblem("admin", "super_admin", "staff"));
  assert.ok(accountChangeProblem("admin", "staff", "super_admin"));
  assert.equal(accountChangeProblem("super_admin", "super_admin", "admin"), null);
  assert.equal(accountChangeProblem("super_admin", null, "super_admin"), null);
});

test("made-up roles are refused", () => {
  for (const role of ["owner", "", 5]) assert.ok(accountChangeProblem("super_admin", "staff", role));
});
