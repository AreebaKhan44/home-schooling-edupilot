"use strict";

// Community groups: rules kept free of the database so they can be unit-tested.
// One group for everyone plus one per role. Only admins post; members read and react.

const MAX_COMMUNITY_NAME = 60;
const MAX_COMMUNITY_DESCRIPTION = 500;

const communityGroups = [
  { scope: "global", name: "EduPilot community", description: "News and updates for everyone on EduPilot." },
  { scope: "role:student", name: "Students community", description: "News and updates for students." },
  { scope: "role:parent", name: "Parents community", description: "News and updates for parents." },
  { scope: "role:teacher", name: "Teachers community", description: "News and updates for teachers." },
  { scope: "role:tutor", name: "Tutors community", description: "News and updates for tutors." },
];

const audienceLabels = {
  global: "Everyone",
  "role:student": "Students",
  "role:parent": "Parents",
  "role:teacher": "Teachers",
  "role:tutor": "Tutors",
};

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

function communitySendState(isAdmin) {
  return isAdmin
    ? { canSend: true, canReact: true, reason: "" }
    : { canSend: false, canReact: true, reason: "Only admins can send messages" };
}

module.exports = { communityGroups, audienceLabels, isCommunityAdmin, normalizeCommunity, communitySendState };
