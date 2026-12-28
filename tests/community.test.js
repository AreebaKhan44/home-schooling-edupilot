const test = require("node:test");
const assert = require("node:assert/strict");
const {
  communityGroups, audienceLabel, isCommunityAdmin, normalizeCommunity, normalizeCommunitySettings, normalizePeople, communitySendState,
} = require("../community");

test("community: one group for everyone and one per role", () => {
  assert.deepEqual(communityGroups.map((group) => group.scope), ["global", "role:student", "role:parent", "role:teacher", "role:tutor"]);
  assert.deepEqual(communityGroups.map((group) => audienceLabel(group.roles)), ["Everyone", "Students", "Parents", "Teachers", "Tutors"]);
  assert.equal(audienceLabel([]), "Chosen people");
  assert.equal(audienceLabel(["tutor", "parent"]), "Parents, Tutors");
  for (const group of communityGroups) {
    assert.equal(normalizeCommunity(group).value.name, group.name);
  }
});

test("community: only admins can post, everyone can react", () => {
  for (const role of ["student", "parent", "teacher", "tutor", undefined]) {
    const send = communitySendState(isCommunityAdmin(role));
    assert.equal(send.canSend, false);
    assert.equal(send.canReact, true);
    assert.match(send.reason, /Only admins/);
  }
  for (const role of ["admin", "system"]) assert.equal(communitySendState(isCommunityAdmin(role)).canSend, true);
});

test("community: name and description are cleaned and limited", () => {
  assert.deepEqual(normalizeCommunity({ name: "  Our   parents ", description: " Hi " }).value, { name: "Our parents", description: "Hi" });
  assert.match(normalizeCommunity({ name: "x" }).error, /name/);
  assert.match(normalizeCommunity({ name: "x".repeat(61) }).error, /name/);
  assert.match(normalizeCommunity({ name: "Parents", description: "x".repeat(501) }).error, /description/);
});

test("community: settings keep their value when not sent and reject bad ones", () => {
  const current = { roles: ["parent"], posting: "everyone", reactions: false, joining: "approval", suggestions: false };
  assert.deepEqual(normalizeCommunitySettings({ name: "Families" }, current).value, { name: "Families", description: "", ...current });
  assert.deepEqual(normalizeCommunitySettings({ name: "New one" }).value, { name: "New one", description: "", roles: [], posting: "admins", reactions: true, joining: "open", suggestions: true });
  assert.deepEqual(normalizeCommunitySettings({ name: "Mixed", roles: ["tutor", "student", "tutor"] }).value.roles, ["student", "tutor"]);
  assert.match(normalizeCommunitySettings({ name: "Families", roles: ["admin"] }).error, /who joins/);
  assert.match(normalizeCommunitySettings({ name: "Families", posting: "nobody" }).error, /send messages/);
  assert.match(normalizeCommunitySettings({ name: "Families", reactions: "yes" }).error, /react/);
  assert.match(normalizeCommunitySettings({ name: "Families", joining: "closed" }).error, /join/);
  assert.match(normalizeCommunitySettings({ name: "Families", suggestions: 1 }).error, /suggest/);
});

test("community: opening posting or closing reactions changes what members can do, never admins", () => {
  assert.deepEqual(communitySendState(false, { posting: "everyone", reactions: false }), { canSend: true, canReply: true, canReact: false, reason: "" });
  assert.deepEqual(communitySendState(true, { posting: "admins", reactions: false }), { canSend: true, canReply: true, canReact: true, reason: "" });
  assert.deepEqual([communitySendState(false, { replies: true }).canSend, communitySendState(false, { replies: true }).canReply, communitySendState(false).canReply], [false, true, false]);
});

test("community: chosen people are unique valid ids", () => {
  assert.deepEqual(normalizePeople(undefined), []);
  assert.deepEqual(normalizePeople([3, "3", 5]), [3, 5]);
  for (const bad of ["3", [0], [1.5], ["x"], Array.from({ length: 201 }, (_, i) => i + 1)]) assert.equal(normalizePeople(bad), null);
});
