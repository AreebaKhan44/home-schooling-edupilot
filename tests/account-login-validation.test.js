const test = require("node:test");
const assert = require("node:assert/strict");
const { resolveLoginRole } = require("../account-login-validation");

test("only opens a portal matching the account's role", () => {
  assert.equal(resolveLoginRole({ role: "parent" }, "parent"), "parent");
  assert.equal(resolveLoginRole({ role: "parent" }, "student"), null);
  assert.equal(resolveLoginRole({ role: "teacher" }, "admin"), null);
  assert.equal(resolveLoginRole({ role: "system" }, "admin"), "system");
});

test("educator portal access follows the account's enabled roles", () => {
  assert.equal(resolveLoginRole({ role: "teacher" }, "educator"), "teacher");
  assert.equal(resolveLoginRole({ role: "teacher", secondary_role: "tutor" }, "tutor"), "tutor");
  assert.equal(resolveLoginRole({ role: "teacher" }, "tutor"), null);
});
