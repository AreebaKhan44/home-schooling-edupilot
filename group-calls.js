"use strict";

// Group calls and voice chats: rules kept free of the database so they can be unit-tested.

const MAX_CALL_PEOPLE = 32;
const MAX_CALL_HOURS = 4;

// A call rings; a voice chat is quiet and people drop in.
function normalizeCall(body = {}) {
  if (!["call", "voice"].includes(body?.kind)) return { error: "Choose a call or a voice chat." };
  return { value: { kind: body.kind, video: body.kind === "call" && body.video === true } };
}

// Calls belong to a teacher's group or a group inside a community, not to a whole community. Like one-to-one calls
// they are for adults; students have live classes.
function callRights({ classGroup, parentId, isGeneral, admin, role }) {
  const canJoin = Boolean(classGroup || (parentId && !isGeneral)) && role !== "student";
  return { canJoin, canStart: canJoin && Boolean(admin) };
}

// What a person may send in the call room.
const callSources = (kind) => (kind === "voice" ? ["microphone"] : ["microphone", "camera", "screen_share", "screen_share_audio"]);

const callName = ({ kind, video }) => (kind === "voice" ? "voice chat" : video ? "group video call" : "group voice call");

function callSummary(call, seconds, people) {
  const minutes = Math.max(1, Math.round(seconds / 60));
  return `started a ${callName(call)} · ${minutes} min · ${people} ${people === 1 ? "person" : "people"}`;
}

module.exports = { MAX_CALL_PEOPLE, MAX_CALL_HOURS, normalizeCall, callRights, callSources, callName, callSummary };
