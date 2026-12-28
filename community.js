"use strict";

// Communities: rules kept free of the database so they can be unit-tested.
// Admins create, edit and delete them. Five are made for every new installation.
// roles = account types that join automatically; people can also be added one by one.

const MAX_COMMUNITY_NAME = 60;
const MAX_COMMUNITY_DESCRIPTION = 500;
const MAX_PEOPLE_PER_REQUEST = 200;
const communityRoles = ["student", "parent", "teacher", "tutor"];
const roleNames = { student: "Students", parent: "Parents", teacher: "Teachers", tutor: "Tutors" };
const postingChoices = ["admins", "everyone"];

const communityGroups = [
  { scope: "global", roles: communityRoles, name: "EduPilot community", description: "News and updates for everyone on EduPilot." },
  { scope: "role:student", roles: ["student"], name: "Students community", description: "News and updates for students." },
  { scope: "role:parent", roles: ["parent"], name: "Parents community", description: "News and updates for parents." },
  { scope: "role:teacher", roles: ["teacher"], name: "Teachers community", description: "News and updates for teachers." },
  { scope: "role:tutor", roles: ["tutor"], name: "Tutors community", description: "News and updates for tutors." },
];

function audienceLabel(roles) {
  const chosen = communityRoles.filter((role) => roles?.includes(role));
  if (!chosen.length) return "Chosen people";
  return chosen.length === communityRoles.length ? "Everyone" : chosen.map((role) => roleNames[role]).join(", ");
}

function isCommunityAdmin(role) {
  return role === "admin" || role === "system";
}

function normalizeCommunity(body = {}) {
  const name = String(body.name ?? "").replace(/\s+/g, " ").trim();
  if (name.length < 2 || name.length > MAX_COMMUNITY_NAME) return { error: `The name needs 2 to ${MAX_COMMUNITY_NAME} characters.` };
  const description = String(body.description ?? "").replace(/\r\n/g, "\n").trim();
  if (description.length > MAX_COMMUNITY_DESCRIPTION) return { error: `Keep the description under ${MAX_COMMUNITY_DESCRIPTION} characters.` };
  return { value: { name, description } };
}

// Everything an admin can set. Settings that are not sent keep their current value.
function normalizeCommunitySettings(body = {}, current = { roles: [], posting: "admins", reactions: true }) {
  const { value, error } = normalizeCommunity(body);
  if (error) return { error };
  const { roles = current.roles, posting = current.posting, reactions = current.reactions } = body;
  if (!Array.isArray(roles) || !roles.every((role) => communityRoles.includes(role))) return { error: "Choose who joins from students, parents, teachers and tutors." };
  if (!postingChoices.includes(posting)) return { error: "Choose who can send messages." };
  if (typeof reactions !== "boolean") return { error: "Choose whether members can react." };
  return { value: { ...value, roles: communityRoles.filter((role) => roles.includes(role)), posting, reactions } };
}

// Unique account ids; an empty list is fine. Null when the list is not valid.
function normalizePeople(value = []) {
  if (!Array.isArray(value)) return null;
  const ids = [...new Set(value.map(Number))];
  return ids.length <= MAX_PEOPLE_PER_REQUEST && ids.every((id) => Number.isSafeInteger(id) && id > 0) ? ids : null;
}

function communitySendState(isAdmin, { posting = "admins", reactions = true } = {}) {
  const canSend = isAdmin || posting === "everyone";
  return { canSend, canReact: isAdmin || reactions, reason: canSend ? "" : "Only admins can send messages" };
}

module.exports = {
  communityGroups, communityRoles, audienceLabel, isCommunityAdmin, normalizeCommunity, normalizeCommunitySettings, normalizePeople, communitySendState,
};
