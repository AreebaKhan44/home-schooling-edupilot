"use strict";

// Group permissions and message tools: rules kept free of the database so they can be unit-tested.

const editInfoChoices = ["managers", "admins", "adults"]; // who can change the name, photo and description
const invitingChoices = ["admins", "adults"]; // who can share the invite link
const historyChoices = [-1, 0, 25, 50, 100]; // messages a new member can see; -1 = all
const disappearHours = [0, 24, 168, 2160];
const pinHours = [24, 168, 720, 0]; // 0 = until someone unpins it
const MAX_PINS = 3;
const MAX_TAG = 30;
const MAX_FORWARD_CHATS = 5;
const MANY_FORWARDS = 5; // from here on a message can only be passed to one chat at a time
const forwardKinds = ["text", "image", "video", "document", "voice", "sticker"];

const optionRules = {
  replies: (value) => typeof value === "boolean",
  sharing: (value) => typeof value === "boolean",
  editInfo: (value) => editInfoChoices.includes(value),
  inviting: (value) => invitingChoices.includes(value),
  history: (value) => historyChoices.includes(value),
  disappear: (value) => disappearHours.includes(value),
};

// Only the settings that were sent, or an error.
function normalizeOptions(body = {}) {
  const value = {};
  for (const [name, valid] of Object.entries(optionRules)) {
    if (body?.[name] === undefined) continue;
    if (!valid(body[name])) return { error: "Choose one of the listed settings." };
    value[name] = body[name];
  }
  return Object.keys(value).length ? { value } : { error: "Nothing to change." };
}

// manager: platform admin of a community, or the teacher whose group it is.
function memberRights({ manager, admin, student }, { edit_info: editInfo, inviting, sharing }) {
  const adult = !student;
  return {
    canEditInfo: manager || (editInfo === "admins" && admin) || (editInfo === "adults" && adult),
    canShareInvite: admin || (inviting === "adults" && adult),
    canShare: admin || sharing !== false,
  };
}

const emojiPattern = new RegExp("^\\p{RGI_Emoji}$", "v");
function isReaction(value) {
  return typeof value === "string" && value.length <= 32 && !value.startsWith("🖕") && emojiPattern.test(value);
}

// One line, trimmed; null when it is too long.
function normalizeTag(value) {
  const tag = String(value ?? "").replace(/\s+/g, " ").trim();
  return tag.length <= MAX_TAG ? tag : null;
}

// The words of a message without the marks for bold, italic, struck out and code, for one-line previews.
function plainText(text) {
  return ["`{3}", "`", "\\*", "_", "~"].reduce((value, mark) => value.replace(new RegExp(`(^|[^\\p{L}\\p{N}])${mark}(\\S(?:[^\\n]*?\\S)?)${mark}(?![\\p{L}\\p{N}])`, "gu"), "$1$2"), String(text || ""));
}

// Checks what a person wants to forward and where to.
function forwardPlan(message, chatIds) {
  if (!forwardKinds.includes(message.kind) || message.deletedAt) return { error: "This message can't be forwarded." };
  const ids = Array.isArray(chatIds) ? [...new Set(chatIds.map(String))] : [];
  const times = Number(message.meta?.forwarded) || 0;
  const limit = times >= MANY_FORWARDS ? 1 : MAX_FORWARD_CHATS;
  if (!ids.length) return { error: "Choose a chat." };
  if (ids.length > limit) return { error: limit === 1 ? "This message was forwarded many times. You can send it to one chat at a time." : `Choose up to ${MAX_FORWARD_CHATS} chats.` };
  return { ids, forwarded: times + 1 };
}

module.exports = { MAX_PINS, MAX_TAG, pinHours, normalizeOptions, memberRights, isReaction, normalizeTag, plainText, forwardPlan };
