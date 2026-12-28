"use strict";

// What a person sets for themselves in Messages: rules kept free of the database so they can be unit-tested.

// "" = the person's usual choice. client/components/chat-personal.js and messages.css draw and play them.
const wallpapers = ["pattern", "plain", "sky", "mint", "sand", "rose", "lavender", "dusk"];
const tones = ["ding", "chime", "pop", "drop", "bell", "none"];
const MAX_LISTS = 20;
const MAX_LIST_CHATS = 200;
const LOCK_TRIES = 5;
const LOCK_WAIT_MINUTES = 10;
const LOCK_OPEN_MINUTES = 15; // after the last look at a locked chat
const MAX_ROUND_VIDEO_MS = 60 * 1000;
const exportCounts = [100, 500, 1000, 5000];
// Names must match the pictures in client/components/stickers.js; the words are what search, reports and exports show.
const stickers = {
  "well-done": "Well done!", "great-work": "Great work", star: "You're a star", "keep-going": "Keep going", "good-luck": "Good luck", trophy: "Champion",
  "thank-you": "Thank you", welcome: "Welcome", please: "Please", sorry: "Sorry", hello: "Hello", "good-morning": "Good morning", "good-night": "Good night", bye: "Goodbye",
  yes: "Yes", no: "No", ok: "OK", question: "I have a question", idea: "I have an idea", thinking: "Let me think", done: "All done", waiting: "Please wait",
  homework: "Homework time", reading: "Reading time", "class-time": "Class time", break: "Break time", birthday: "Happy birthday", eid: "Eid Mubarak", "get-well": "Get well soon", love: "Much love",
};

const own = (list) => (value) => value === "" || list.includes(value);
const yesNo = (value) => typeof value === "boolean";

// One change a person makes to a chat for themselves: { column, value, message }, { error }, or null when nothing here was sent.
function personalChange(body = {}) {
  const choices = {
    favourite: [yesNo, "favourite_at", ["Added to favourites.", "Removed from favourites."]],
    unread: [yesNo, "marked_unread", ["Marked as unread.", "Marked as read."]],
    locked: [yesNo, "locked_at", ["Chat locked.", "Chat unlocked."]],
    wallpaper: [own(wallpapers), "wallpaper", ["Wallpaper changed."]],
    sound: [own(tones), "sound", ["Sound changed."]],
  };
  const name = Object.keys(choices).find((key) => body?.[key] !== undefined);
  if (!name) return null;
  const [valid, column, messages] = choices[name];
  if (!valid(body[name])) return { error: "Choose one of the listed settings." };
  return { name, column, value: body[name], time: column.endsWith("_at"), message: body[name] === false ? messages[1] : messages[0] };
}

// The usual wallpaper and sound for all chats.
function normalizeLook(body = {}) {
  return wallpapers.includes(body?.wallpaper) && tones.includes(body?.sound) ? { wallpaper: body.wallpaper, sound: body.sound } : null;
}

function normalizeList(body = {}) {
  const name = String(body?.name ?? "").replace(/\s+/g, " ").trim();
  if (!name || name.length > 30) return { error: "Give the list a name of up to 30 characters." };
  const chatIds = Array.isArray(body?.chatIds) ? [...new Set(body.chatIds.map(String))] : [];
  if (chatIds.length > MAX_LIST_CHATS) return { error: `A list can hold up to ${MAX_LIST_CHATS} chats.` };
  return { value: { name, chatIds } };
}

const isLockCode = (value) => typeof value === "string" && /^[^\s]{4,12}$/u.test(value);

const roundVideoOk = (durationMs) => Number.isFinite(durationMs) && durationMs >= 300 && durationMs <= MAX_ROUND_VIDEO_MS;

module.exports = {
  wallpapers, tones, stickers, exportCounts, MAX_LISTS, LOCK_TRIES, LOCK_WAIT_MINUTES, LOCK_OPEN_MINUTES,
  personalChange, normalizeLook, normalizeList, isLockCode, roundVideoOk,
};
