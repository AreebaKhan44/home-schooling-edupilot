"use strict";

// Groups a teacher makes for a class, its parents, or one student with their parents.
// Rules kept free of the database so they can be unit-tested.
const { normalizeCommunity } = require("./community");

const MAX_GROUP_STUDENTS = 100;
const MAX_TEACHER_GROUPS = 50;

const groupTypes = {
  class: { label: "Class group", posting: "teacher" },
  parents: { label: "Parents group", posting: "everyone" },
  student: { label: "Student and parents", posting: "everyone" },
};
const postingChoices = ["teacher", "everyone"];

// Unique positive ids, or null when the list is not valid.
function normalizeStudentIds(value) {
  if (!Array.isArray(value)) return null;
  const ids = [...new Set(value.map(Number))];
  return ids.length && ids.length <= MAX_GROUP_STUDENTS && ids.every((id) => Number.isSafeInteger(id) && id > 0) ? ids : null;
}

function normalizeGroupDetails(body = {}, type = "class") {
  const { value, error } = normalizeCommunity(body);
  if (error) return { error };
  const posting = body.posting ?? groupTypes[type].posting;
  if (!postingChoices.includes(posting)) return { error: "Choose who can send messages." };
  return { value: { ...value, posting } };
}

function normalizeNewGroup(body = {}) {
  if (!Object.hasOwn(groupTypes, String(body.type))) return { error: "Choose the kind of group." };
  const details = normalizeGroupDetails(body, body.type);
  if (details.error) return details;
  const studentIds = normalizeStudentIds(body.studentIds);
  if (!studentIds) return { error: `Choose 1 to ${MAX_GROUP_STUDENTS} students.` };
  if (body.type === "student" && studentIds.length !== 1) return { error: "Choose one student for this kind of group." };
  return { value: { ...details.value, type: body.type, studentIds } };
}

function classGroupSendState(isAdmin, posting, replies = false) {
  return isAdmin || posting === "everyone"
    ? { canSend: true, canReply: true, canReact: true, reason: "" }
    : { canSend: false, canReply: replies, canReact: true, reason: replies ? "Only the teacher can send messages. To answer one, choose Reply on it" : "Only the teacher can send messages" };
}

module.exports = {
  MAX_GROUP_STUDENTS, MAX_TEACHER_GROUPS, groupTypes, normalizeStudentIds, normalizeGroupDetails, normalizeNewGroup, classGroupSendState,
};
