const test = require("node:test");
const assert = require("node:assert/strict");
const { communityGroups, audienceLabels, isCommunityAdmin, normalizeCommunity, communitySendState } = require("../community");

test("community: one group for everyone and one per role", () => {
  assert.deepEqual(communityGroups.map((group) => group.scope), ["global", "role:student", "role:parent", "role:teacher", "role:tutor"]);
  for (const group of communityGroups) {
    assert.ok(audienceLabels[group.scope]);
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
