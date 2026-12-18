const test = require("node:test");
const assert = require("node:assert/strict");
const {
  normalizeAccountActiveInput,
  normalizePasswordChangeInput,
} = require("../account-lifecycle-validation");

test("password changes require a current password and an 8 to 72 byte new password", () => {
  assert.equal(normalizePasswordChangeInput({ currentPassword: "old", newPassword: "short" }), null);
  assert.deepEqual(normalizePasswordChangeInput({
    currentPassword: "old",
    newPassword: "correct-horse",
  }), {
    currentPassword: "old",
    newPassword: "correct-horse",
  });
  assert.equal(normalizePasswordChangeInput({
    currentPassword: "old",
    newPassword: "é".repeat(37),
  }), null);
});

test("account activation accepts only explicit boolean state", () => {
  assert.equal(normalizeAccountActiveInput(true), true);
  assert.equal(normalizeAccountActiveInput(false), false);
  assert.equal(normalizeAccountActiveInput("true"), null);
});
