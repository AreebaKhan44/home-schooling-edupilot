const test = require("node:test");
const assert = require("node:assert/strict");
const { normalizePoll, normalizeVote, pollClosed, normalizeEvent, normalizeMentions, canEdit } = require("../chat-extras");

const now = Date.parse("2027-01-10T10:00:00Z");
const later = "2027-01-11T10:00:00Z";

test("polls: 2 to 12 different answers and an end time in the future", () => {
  assert.deepEqual(normalizePoll({ question: " Trip  day? ", options: ["Mon", " Tue ", ""], closesAt: later }, now).value, { question: "Trip day?", options: ["Mon", "Tue"], multiple: false, anonymous: false, closesAt: new Date(later) });
  const wrong = [{ options: ["a", "b"] }, { question: "Q", options: ["a"] }, { question: "Q", options: ["Yes", "yes"] }, { question: "Q", options: Array.from({ length: 13 }, (_, i) => `o${i}`) },
    { question: "Q", options: ["a", "x".repeat(101)] }, { question: "Q", options: ["a", "b"], closesAt: "2027-01-10T09:00:00Z" }, { question: "Q", options: ["a", "b"], closesAt: "soon" }];
  for (const body of wrong) assert.ok(normalizePoll(body, now).error, JSON.stringify(body));
});

test("polls: votes must fit the poll", () => {
  const one = { options: ["a", "b"], multiple: false };
  assert.deepEqual(normalizeVote([1], one), [1]);
  assert.deepEqual(normalizeVote([], one), []);
  for (const bad of [[0, 1], [2], [-1], ["0"], "0", undefined]) assert.equal(normalizeVote(bad, one), null);
  assert.deepEqual(normalizeVote([0, 1, 1], { ...one, multiple: true }), [0, 1]);
  assert.equal(pollClosed({ closes_at: later }, now), false);
  assert.equal(pollClosed({ closes_at: later }, Date.parse(later)), true);
  assert.equal(pollClosed({ closed_at: "2027-01-01T00:00:00Z" }, now), true);
});

test("events: need a name and a future start, and end after they start", () => {
  const { value } = normalizeEvent({ title: "Parents evening", startsAt: later }, now);
  assert.equal(value.reminder, 60);
  assert.equal(value.endsAt, null);
  for (const body of [{ startsAt: later }, { title: "X" }, { title: "X", startsAt: "2027-01-01T00:00:00Z" }, { title: "X", startsAt: later, endsAt: later }, { title: "X", startsAt: later, reminder: 7 }]) assert.ok(normalizeEvent(body, now).error, JSON.stringify(body));
});

test("mentions: only keys, never account ids", () => {
  const key = "a".repeat(32);
  assert.deepEqual(normalizeMentions(undefined), { all: false, keys: [] });
  assert.deepEqual(normalizeMentions({ all: true, keys: [key, key] }), { all: true, keys: [key] });
  assert.equal(normalizeMentions({ keys: [5] }), null);
});

test("editing: own text or caption, for 15 minutes", () => {
  const message = { senderId: 1, kind: "text", createdAt: new Date(now) };
  assert.equal(canEdit(message, 1, now + 14 * 60000), true);
  assert.equal(canEdit(message, 1, now + 16 * 60000), false);
  assert.equal(canEdit(message, 2, now), false);
  for (const change of [{ kind: "voice" }, { kind: "poll" }, { deletedAt: new Date(now) }]) assert.equal(canEdit({ ...message, ...change }, 1, now), false);
});
