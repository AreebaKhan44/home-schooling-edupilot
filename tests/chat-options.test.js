"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { normalizeOptions, memberRights, isReaction, normalizeTag, plainText, forwardPlan } = require("../chat-options");

test("group permissions: only listed settings are accepted", () => {
  assert.deepEqual(normalizeOptions({ replies: true, history: 25, other: 1 }).value, { replies: true, history: 25 });
  for (const bad of [{}, null, { replies: "yes" }, { history: 10 }, { disappear: 1 }, { editInfo: "students" }, { inviting: "all" }]) assert.ok(normalizeOptions(bad).error);
});

test("group permissions: students never get the rights of adults", () => {
  const open = { edit_info: "adults", inviting: "adults", sharing: true };
  assert.deepEqual(memberRights({ manager: false, admin: false, student: true }, open), { canEditInfo: false, canShareInvite: false, canShare: true });
  assert.deepEqual(memberRights({ manager: false, admin: false, student: false }, open), { canEditInfo: true, canShareInvite: true, canShare: true });
  const shut = { edit_info: "managers", inviting: "admins", sharing: false };
  assert.deepEqual(memberRights({ manager: false, admin: false, student: false }, shut), { canEditInfo: false, canShareInvite: false, canShare: false });
  assert.deepEqual(memberRights({ manager: false, admin: true, student: false }, shut), { canEditInfo: false, canShareInvite: true, canShare: true });
  assert.equal(memberRights({ manager: true, admin: true, student: false }, shut).canEditInfo, true);
});

test("reactions: any single emoji, nothing else", () => {
  for (const good of ["👍", "❤️", "👨‍👩‍👧", "👍🏽", "🇵🇰"]) assert.equal(isReaction(good), true, good);
  for (const bad of ["", "a", "1", "👍👍", "<b>", "🖕", null, 5]) assert.equal(isReaction(bad), false, String(bad));
});

test("labels are one short line", () => {
  assert.equal(normalizeTag("  Class \n parent "), "Class parent");
  assert.equal(normalizeTag(undefined), "");
  assert.equal(normalizeTag("x".repeat(31)), null);
});

test("previews leave out formatting marks only", () => {
  assert.equal(plainText("*Bring* your _own_ ~pens~ and `paint 2`"), "Bring your own pens and paint 2");
  assert.equal(plainText("2*3*4 snake_case_name https://x.org/a_b_c"), "2*3*4 snake_case_name https://x.org/a_b_c");
});

test("forwarding: up to five chats, one when forwarded many times, never polls or deleted messages", () => {
  assert.deepEqual(forwardPlan({ kind: "text" }, ["a", "a", "b"]), { ids: ["a", "b"], forwarded: 1 });
  assert.ok(forwardPlan({ kind: "text" }, ["1", "2", "3", "4", "5", "6"]).error);
  assert.ok(forwardPlan({ kind: "text" }, []).error);
  assert.ok(forwardPlan({ kind: "poll" }, ["a"]).error);
  assert.ok(forwardPlan({ kind: "text", deletedAt: new Date() }, ["a"]).error);
  assert.deepEqual(forwardPlan({ kind: "text", meta: { forwarded: 5 } }, ["a"]), { ids: ["a"], forwarded: 6 });
  assert.match(forwardPlan({ kind: "text", meta: { forwarded: 5 } }, ["a", "b"]).error, /one chat/);
});
