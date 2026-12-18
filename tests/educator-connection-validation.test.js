const test = require("node:test");
const assert = require("node:assert/strict");
const {
  normalizeConnectionMessage,
  normalizeDemoClassDecision,
  normalizeDemoClassRequest,
} = require("../educator-connection-validation");

const now = Date.parse("2026-12-17T12:00:00.000Z");

test("normalizes bounded educator connection messages", () => {
  assert.equal(normalizeConnectionMessage("  Please contact me about Mathematics. "), "Please contact me about Mathematics.");
  assert.equal(normalizeConnectionMessage(""), "");
  assert.equal(normalizeConnectionMessage("x".repeat(1001)), null);
});

test("validates introductory class requests and proposed times", () => {
  assert.deepEqual(normalizeDemoClassRequest({
    subject: " Mathematics ",
    preferredAt: "2026-12-18T12:00:00.000Z",
    note: "First lesson",
  }, now), {
    subject: "Mathematics",
    preferredAt: "2026-12-18T12:00:00.000Z",
    note: "First lesson",
  });
  assert.equal(normalizeDemoClassRequest({
    subject: "Math", preferredAt: "2026-12-16T12:00:00.000Z",
  }, now), null);
});

test("requires an accepted introductory class to have a valid future schedule", () => {
  assert.equal(normalizeDemoClassDecision({ status: "accepted" }, now), null);
  assert.deepEqual(normalizeDemoClassDecision({
    status: "accepted",
    scheduledAt: "2026-12-19T12:00:00.000Z",
    durationMinutes: 30,
  }, now), {
    status: "accepted",
    teacherNote: "",
    scheduledAt: "2026-12-19T12:00:00.000Z",
    durationMinutes: 30,
  });
  assert.deepEqual(normalizeDemoClassDecision({
    status: "declined", teacherNote: "Please choose another time.",
  }, now), {
    status: "declined", teacherNote: "Please choose another time.",
  });
});
