const test = require("node:test");
const assert = require("node:assert/strict");
const { MAX_GROUP_STUDENTS, normalizeStudentIds, normalizeGroupDetails, normalizeNewGroup, classGroupSendState } = require("../class-groups");

test("class groups: student ids are unique, whole numbers and limited", () => {
  assert.deepEqual(normalizeStudentIds([3, "4", 3]), [3, 4]);
  for (const bad of [undefined, "3", [], [0], [-1], [1.5], ["x"], Array.from({ length: MAX_GROUP_STUDENTS + 1 }, (_, i) => i + 1)]) assert.equal(normalizeStudentIds(bad), null);
});

test("class groups: each kind starts with its own posting rule", () => {
  const make = (type, extra = {}) => normalizeNewGroup({ type, name: "Grade 6", studentIds: [1], ...extra });
  assert.equal(make("class").value.posting, "teacher");
  assert.equal(make("parents").value.posting, "everyone");
  assert.equal(make("student").value.posting, "everyone");
  assert.equal(make("class", { posting: "everyone" }).value.posting, "everyone");
  assert.match(make("class", { posting: "nobody" }).error, /who can send/);
  assert.match(make("toString").error, /kind of group/);
  assert.match(make("student", { studentIds: [1, 2] }).error, /one student/);
  assert.match(make("class", { studentIds: [] }).error, /students/);
  assert.match(make("class", { name: " " }).error, /name/);
});

test("class groups: details are cleaned", () => {
  assert.deepEqual(normalizeGroupDetails({ name: " Grade   6 ", description: " Hi ", posting: "teacher" }).value, { name: "Grade 6", description: "Hi", posting: "teacher" });
});

test("class groups: members can always react, and post only when the teacher allows it", () => {
  assert.equal(classGroupSendState(true, "teacher").canSend, true);
  assert.equal(classGroupSendState(false, "everyone").canSend, true);
  const closed = classGroupSendState(false, "teacher");
  assert.equal(closed.canSend, false);
  assert.equal(closed.canReact, true);
  assert.match(closed.reason, /Only the teacher/);
});
