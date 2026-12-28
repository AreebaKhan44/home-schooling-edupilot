"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { normalizeCall, callRights, callSources, callSummary } = require("../group-calls");

test("group calls: a voice chat never has video", () => {
  assert.deepEqual(normalizeCall({ kind: "voice", video: true }).value, { kind: "voice", video: false });
  assert.deepEqual(normalizeCall({ kind: "call", video: true }).value, { kind: "call", video: true });
  assert.ok(normalizeCall({ kind: "party" }).error);
  assert.ok(normalizeCall().error);
  assert.deepEqual(callSources("voice"), ["microphone"]);
});

test("group calls: adults join, admins start, whole communities and students stay out", () => {
  assert.deepEqual(callRights({ classGroup: true, admin: true, role: "teacher" }), { canJoin: true, canStart: true });
  assert.deepEqual(callRights({ classGroup: true, admin: false, role: "parent" }), { canJoin: true, canStart: false });
  assert.deepEqual(callRights({ classGroup: true, admin: false, role: "student" }), { canJoin: false, canStart: false });
  assert.deepEqual(callRights({ parentId: "x", isGeneral: false, admin: true, role: "parent" }), { canJoin: true, canStart: true });
  for (const chat of [{ parentId: null }, { parentId: "x", isGeneral: true }]) assert.equal(callRights({ ...chat, admin: true, role: "system" }).canJoin, false);
});

test("group calls: the notice says how long and how many", () => {
  assert.equal(callSummary({ kind: "voice" }, 20, 1), "started a voice chat · 1 min · 1 person");
  assert.equal(callSummary({ kind: "call", video: true }, 750, 5), "started a group video call · 13 min · 5 people");
});
