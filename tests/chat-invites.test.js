const test = require("node:test");
const assert = require("node:assert/strict");
const { newToken, isToken, inviteUrl, normalizeInvite, qrSvg } = require("../chat-invites");

test("invite tokens are long, random and safe in a link", () => {
  const tokens = new Set(Array.from({ length: 200 }, newToken));
  assert.equal(tokens.size, 200);
  for (const token of tokens) assert.ok(isToken(token) && encodeURIComponent(token) === token);
  for (const value of ["", "abc", "../../../../etc/x", null, undefined, "a".repeat(17)]) assert.equal(isToken(value), false);
});

test("invite settings", () => {
  assert.deepEqual(normalizeInvite({}), { value: { approval: true, days: undefined } });
  assert.deepEqual(normalizeInvite({ days: 7 }, { approval: false }), { value: { approval: false, days: 7 } });
  assert.ok(normalizeInvite({ days: 3 }).error);
  assert.ok(normalizeInvite({ approval: "no" }).error);
});

test("the QR code is a plain picture", () => {
  const svg = qrSvg(inviteUrl("https://example.test", newToken()));
  assert.match(svg, /^<svg /);
  assert.doesNotMatch(svg, /script|example/);
});
