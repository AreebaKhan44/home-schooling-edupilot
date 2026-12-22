const test = require("node:test");
const assert = require("node:assert/strict");
const {
  MESSAGE_REQUEST_LIMIT, normalizeChatText, familySendDecision, messagesLeft, familyReportReasons,
} = require("../teacher-messaging");

test("chat text is trimmed and limited", () => {
  assert.equal(normalizeChatText("  Hello  "), "Hello");
  assert.equal(normalizeChatText("a\r\nb"), "a\nb");
  assert.equal(normalizeChatText("   "), null);
  assert.equal(normalizeChatText(42), null);
  assert.equal(normalizeChatText("x".repeat(2000)).length, 2000);
  assert.equal(normalizeChatText("x".repeat(2001)), null);
});

test("a new or accepted conversation can always take a family message", () => {
  assert.deepEqual(familySendDecision(null, 0), { ok: true });
  assert.deepEqual(familySendDecision({ status: "accepted" }, 50), { ok: true });
});

test("a message request allows three family messages until the teacher replies", () => {
  assert.equal(MESSAGE_REQUEST_LIMIT, 3);
  assert.equal(familySendDecision({ status: "request" }, 2).ok, true);
  const blocked = familySendDecision({ status: "request" }, 3);
  assert.equal(blocked.ok, false);
  assert.equal(blocked.status, 429);
  assert.match(blocked.error, /3 messages/);
});

test("a deleted request cannot take more messages", () => {
  const result = familySendDecision({ status: "declined" }, 0);
  assert.equal(result.ok, false);
  assert.equal(result.status, 403);
});

test("messages left counts down only for requests", () => {
  assert.equal(messagesLeft(null, 0), 3);
  assert.equal(messagesLeft({ status: "request" }, 1), 2);
  assert.equal(messagesLeft({ status: "request" }, 5), 0);
  assert.equal(messagesLeft({ status: "accepted" }, 1), null);
  assert.ok(familyReportReasons.includes("Other"));
});
