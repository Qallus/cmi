import { strict as assert } from "node:assert";
import { randomBytes } from "node:crypto";
import { test } from "node:test";
import { decryptSecret, encryptSecret, parseKey } from "./crypto.ts";
import { canRemoveMember, cleanFields, isSamePerson, secretChange } from "./rules.ts";

const key = randomBytes(32);

test("secrets round-trip, with a fresh IV each time", () => {
  for (const s of ["hunter2", "pässwörd: a:b:c", " spaces kept "]) assert.equal(decryptSecret(encryptSecret(s, key, "a"), key, "a"), s);
  const one = encryptSecret("same", key, "a"), two = encryptSecret("same", key, "a");
  assert.notEqual(one, two);
  assert.notEqual(one.split(":")[1], two.split(":")[1]);
  assert.ok(one.startsWith("v1:"));
});

test("a wrong key, a changed value, a short tag or another field can't decrypt", () => {
  const s = encryptSecret("secret", key, "item1:password");
  assert.throws(() => decryptSecret(s, randomBytes(32), "item1:password"));
  assert.throws(() => decryptSecret(s, key, "item2:password"));
  const p = s.split(":");
  const flipped = Buffer.from(p[3], "base64");
  flipped[0] ^= 1;
  assert.throws(() => decryptSecret([p[0], p[1], p[2], flipped.toString("base64")].join(":"), key, "item1:password"));
  const short = Buffer.from(p[2], "base64").subarray(0, 4).toString("base64");
  assert.throws(() => decryptSecret([p[0], p[1], short, p[3]].join(":"), key, "item1:password"));
  assert.throws(() => decryptSecret("nonsense", key, "a"));
});

test("the key must be 32 bytes of base64", () => {
  assert.equal(parseKey(key.toString("base64")).length, 32);
  for (const bad of [undefined, "", "short", randomBytes(16).toString("base64"), "x".repeat(44)]) assert.equal(parseKey(bad), null);
});

test("secrets: left out keeps, empty clears, a value sets", () => {
  assert.deepEqual(secretChange({}, "password", 10), { kind: "keep" });
  assert.deepEqual(secretChange({ password: null }, "password", 10), { kind: "keep" });
  assert.deepEqual(secretChange({ password: "" }, "password", 10), { kind: "clear" });
  assert.deepEqual(secretChange({ password: "x" }, "password", 10), { kind: "set", value: "x" });
  assert.throws(() => secretChange({ password: "x".repeat(11) }, "password", 10));
  assert.throws(() => secretChange({ password: 5 }, "password", 10));
});

test("fields: name needed, https links only, protected columns dropped", () => {
  assert.throws(() => cleanFields({}, false));
  assert.throws(() => cleanFields({ name: " " }, true));
  assert.deepEqual(cleanFields({}, true), {});
  for (const u of ["http://a.com", "javascript:alert(1)", "a.com"]) assert.throws(() => cleanFields({ name: "A", login_url: u }, false));
  assert.deepEqual(
    cleanFields({ name: " A ", login_url: "https://a.com", username: "", password_enc: "v1:x", id: "1", category: "" }, false),
    { name: "A", login_url: "https://a.com", username: null, category: "Other" },
  );
});

test("access follows the recorded sign-in email", () => {
  assert.equal(isSamePerson("a@x.com", "A@X.com"), true);
  assert.equal(isSamePerson("a@x.com", "b@x.com"), false);
  for (const empty of [undefined, null, ""]) assert.equal(isSamePerson(empty, ""), false);
});

test("the last person can't be removed", () => {
  assert.equal(canRemoveMember(["a", "b"], "a"), true);
  assert.equal(canRemoveMember(["a"], "a"), false);
  assert.equal(canRemoveMember(["a", "b"], "c"), false);
});
