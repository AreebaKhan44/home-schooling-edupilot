"use strict";

// Rules for polls, events, mentions and edited messages in chats. Kept free of the database so they can be unit-tested.
const EDIT_MS = 15 * 60 * 1000;
const MAX_POLL_OPTIONS = 12;
const MAX_MENTIONS = 50;
// In bigger groups only admins can use @all.
const ALL_MENTION_LIMIT = 32;
const reminderMinutes = [0, 15, 60, 1440];
const eventAnswers = ["going", "maybe", "no"];

const line = (value, max) => {
  const text = String(value ?? "").replace(/\s+/g, " ").trim();
  return text.length <= max ? text : null;
};

// A date the browser sent, or null for "not set". Undefined when it is not a date.
function when(value) {
  if (value === undefined || value === null || value === "") return null;
  const time = typeof value === "string" ? Date.parse(value) : NaN;
  return Number.isNaN(time) ? undefined : new Date(time);
}

function normalizePoll(body = {}, now = Date.now()) {
  const question = line(body.question, 255);
  if (!question) return { error: "Write a question of up to 255 characters." };
  const options = Array.isArray(body.options) ? body.options.map((option) => line(option, 100)) : [];
  if (options.includes(null)) return { error: "Keep each answer under 100 characters." };
  const filled = options.filter(Boolean);
  if (filled.length < 2 || filled.length > MAX_POLL_OPTIONS) return { error: `Add 2 to ${MAX_POLL_OPTIONS} answers.` };
  if (new Set(filled.map((option) => option.toLowerCase())).size !== filled.length) return { error: "Two answers are the same." };
  const closesAt = when(body.closesAt);
  if (closesAt === undefined || (closesAt && closesAt.getTime() <= now)) return { error: "Choose an end time in the future." };
  return { value: { question, options: filled, multiple: body.multiple === true, anonymous: body.anonymous === true, closesAt } };
}

// Chosen answers as unique positions; an empty list takes the vote back. Null when not valid.
function normalizeVote(value, poll) {
  if (!Array.isArray(value)) return null;
  const chosen = [...new Set(value)];
  if (!chosen.every((index) => Number.isInteger(index) && index >= 0 && index < poll.options.length)) return null;
  return poll.multiple || chosen.length <= 1 ? chosen : null;
}

function pollClosed(poll, now = Date.now()) {
  return Boolean(poll.closed_at) || Boolean(poll.closes_at && new Date(poll.closes_at).getTime() <= now);
}

function normalizeEvent(body = {}, now = Date.now()) {
  const title = line(body.title, 100);
  if (!title) return { error: "Write a name of up to 100 characters." };
  const place = line(body.place, 120);
  if (place === null) return { error: "Keep the place under 120 characters." };
  const details = String(body.details ?? "").replace(/\r\n/g, "\n").trim();
  if (details.length > 1000) return { error: "Keep the details under 1,000 characters." };
  const startsAt = when(body.startsAt);
  if (!startsAt || startsAt.getTime() <= now) return { error: "Choose a start time in the future." };
  const endsAt = when(body.endsAt);
  if (endsAt === undefined || (endsAt && endsAt <= startsAt)) return { error: "The end must be after the start." };
  const reminder = body.reminder ?? 60;
  if (!reminderMinutes.includes(reminder)) return { error: "Choose when to send the reminder." };
  return { value: { title, place, details, startsAt, endsAt, reminder } };
}

// { all, keys } as sent by the message box. Null when not valid.
function normalizeMentions(value) {
  if (value === undefined || value === null) return { all: false, keys: [] };
  const keys = Array.isArray(value.keys) ? [...new Set(value.keys)] : [];
  if (keys.length > MAX_MENTIONS || !keys.every((key) => typeof key === "string" && /^[0-9a-f]{32}$/.test(key))) return null;
  return { all: value.all === true, keys };
}

function canEdit(message, userId, now = Date.now()) {
  return Number(message.senderId) === Number(userId) && !message.deletedAt && ["text", "image", "video", "document"].includes(message.kind)
    && now - new Date(message.createdAt).getTime() <= EDIT_MS;
}

module.exports = {
  ALL_MENTION_LIMIT, MAX_POLL_OPTIONS, reminderMinutes, eventAnswers,
  normalizePoll, normalizeVote, pollClosed, normalizeEvent, normalizeMentions, canEdit,
};
