"use strict";

// My materials: files any user adds from their device and shares with the
// people linked to them. Plain checks, so they can be tested alone. The file
// type is decided from the file's first bytes and must match the name's
// extension; files are not virus-scanned.
const { fileContainer, extensionOf } = require("./chat-media");

const MB = 1024 * 1024;
const materialHeaderBytes = 16;
const materialQuotaBytes = 2 * 1024 * MB;

// kind → what the list shows; maxBytes per kind.
const materialTypes = Object.freeze({
  png: { mimeType: "image/png", kind: "image", maxBytes: 20 * MB },
  jpg: { mimeType: "image/jpeg", kind: "image", maxBytes: 20 * MB },
  jpeg: { mimeType: "image/jpeg", kind: "image", maxBytes: 20 * MB },
  webp: { mimeType: "image/webp", kind: "image", maxBytes: 20 * MB },
  gif: { mimeType: "image/gif", kind: "image", maxBytes: 20 * MB },
  pdf: { mimeType: "application/pdf", kind: "pdf", maxBytes: 50 * MB },
  docx: { mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", kind: "document", maxBytes: 50 * MB },
  xlsx: { mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", kind: "spreadsheet", maxBytes: 50 * MB },
  pptx: { mimeType: "application/vnd.openxmlformats-officedocument.presentationml.presentation", kind: "slides", maxBytes: 50 * MB },
  mp4: { mimeType: "video/mp4", kind: "video", maxBytes: 200 * MB },
  m4v: { mimeType: "video/mp4", kind: "video", maxBytes: 200 * MB },
  webm: { mimeType: "video/webm", kind: "video", maxBytes: 200 * MB },
  mp3: { mimeType: "audio/mpeg", kind: "audio", maxBytes: 50 * MB },
  m4a: { mimeType: "audio/mp4", kind: "audio", maxBytes: 50 * MB },
  ogg: { mimeType: "audio/ogg", kind: "audio", maxBytes: 50 * MB },
  wav: { mimeType: "audio/wav", kind: "audio", maxBytes: 50 * MB },
});
const maxMaterialBytes = Math.max(...Object.values(materialTypes).map((type) => type.maxBytes));
const materialAccept = Object.keys(materialTypes).map((extension) => `.${extension}`).join(",");

// What the first bytes say the file is, in the same words as the extensions above.
function contentOf(header) {
  if (!Buffer.isBuffer(header) || header.length < 4) return null;
  const ascii = (start, end) => header.subarray(start, end).toString("latin1");
  if (header.length >= 12 && ascii(0, 4) === "RIFF" && ascii(8, 12) === "WAVE") return "wav";
  if (ascii(0, 3) === "ID3" || (header[0] === 0xff && [0xfb, 0xf3, 0xf2].includes(header[1]))) return "mp3";
  if (header.length >= 12 && ascii(4, 8) === "ftyp" && /^M4A/.test(ascii(8, 12))) return "m4a";
  const found = fileContainer(header);
  return found === "jpeg" ? "jpg" : found;
}

// Returns { mimeType, kind, maxBytes } or { error }.
function detectMaterialFile(header, name) {
  const extension = extensionOf(name);
  const expected = materialTypes[extension];
  if (!expected) return { error: "Add a photo, PDF, Word, Excel or PowerPoint file, a video (MP4, WebM) or audio (MP3, M4A, OGG, WAV)." };
  const found = contentOf(header);
  if (!found) return { error: "This file could not be read. Check it opens on your device and try again." };
  const matches = {
    jpg: ["jpg"], jpeg: ["jpg"], png: ["png"], webp: ["webp"], gif: ["gif"], pdf: ["pdf"],
    docx: ["zip"], xlsx: ["zip"], pptx: ["zip"],
    // A phone's .mp4/.m4v/.m4a can carry either brand.
    mp4: ["mp4", "m4a"], m4v: ["mp4", "m4a"], m4a: ["m4a", "mp4"],
    webm: ["webm"], mp3: ["mp3"], ogg: ["ogg"], wav: ["wav"],
  }[extension];
  if (!matches.includes(found)) return { error: "The file name's extension does not match what the file contains." };
  return { ...expected };
}

const text = (value, max) => {
  const clean = String(value ?? "").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "").trim();
  return clean.length > max ? null : clean;
};
const isUuid = (value) => typeof value === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
const positiveId = (value) => {
  const id = Number(value);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
};

// The details typed with a file. `partial` checks only the fields given (for edits).
// Returns { value } or { error }.
function normalizeMaterialDetails(input, { partial = false } = {}) {
  const raw = input && typeof input === "object" ? input : {};
  const value = {};
  if (!partial || "title" in raw) {
    const title = text(raw.title, 160);
    if (!title) return { error: title === null ? "Keep the title under 160 characters." : "Give the file a title." };
    value.title = title;
  }
  if (!partial || "note" in raw) {
    const note = text(raw.note, 2000);
    if (note === null) return { error: "Keep the note under 2,000 characters." };
    value.note = note;
  }
  if (!partial || "subject" in raw) {
    const subject = text(raw.subject, 120);
    if (subject === null) return { error: "Keep the subject under 120 characters." };
    value.subject = subject;
  }
  if (!partial || "learnerId" in raw) {
    if (raw.learnerId === null || raw.learnerId === undefined || raw.learnerId === "") value.learnerId = null;
    else {
      value.learnerId = positiveId(raw.learnerId);
      if (!value.learnerId) return { error: "Choose a valid child." };
    }
  }
  if (!partial || "chapterId" in raw) {
    if (raw.chapterId === null || raw.chapterId === undefined || raw.chapterId === "") value.chapterId = null;
    else if (isUuid(raw.chapterId)) value.chapterId = raw.chapterId;
    else return { error: "Choose a valid chapter." };
  }
  // Where a published (curriculum) file appears; checked against the library by the routes.
  if ("boardId" in raw) {
    value.boardId = raw.boardId === null || raw.boardId === "" ? null : positiveId(raw.boardId);
    if (value.boardId === null && raw.boardId !== null && raw.boardId !== "") return { error: "Choose a valid board." };
  }
  if ("gradeCode" in raw) {
    const gradeCode = text(raw.gradeCode, 40);
    if (gradeCode === null || (gradeCode && !/^[a-z0-9-]+$/.test(gradeCode))) return { error: "Choose a valid class." };
    value.gradeCode = gradeCode || null;
  }
  if ("subjectId" in raw) {
    if (raw.subjectId === null || raw.subjectId === "") value.subjectId = null;
    else if (isUuid(raw.subjectId)) value.subjectId = raw.subjectId;
    else return { error: "Choose a valid subject." };
  }
  if (!partial || "shareWith" in raw) {
    const list = Array.isArray(raw.shareWith) ? raw.shareWith : [];
    if (list.length > 200) return { error: "Share with up to 200 people at a time." };
    const ids = list.map(positiveId);
    if (ids.includes(null)) return { error: "Choose valid people to share with." };
    value.shareWith = [...new Set(ids)];
  }
  return { value };
}

function normalizeComment(value) {
  const body = text(value, 1000);
  if (!body) return { error: body === null ? "Keep comments under 1,000 characters." : "Write a comment." };
  return { body };
}

const academyStaffRoles = Object.freeze(["admin", "finance", "content"]);
const materialRoles = Object.freeze(["student", "parent", "teacher", "tutor", "admin", "finance", "content", "system"]);
// Families and teachers share with linked people and review files together.
const personalRoles = Object.freeze(["student", "parent", "teacher", "tutor"]);

// Admins and the Super Admin publish files to a board / class / subject / chapter instead:
// the Super Admin's appear in every academy, an admin's in their own academy.
function publishesToCurriculum(role) {
  return role === "system" || academyStaffRoles.includes(role);
}

/* ---------- review loop ----------
 * The person who added the file (owner) sends it to one linked person (reviewer).
 * The reviewer edits it (new version, lesson plan) and sends it back; the owner
 * approves it or asks for changes; the reviewer then finalizes it, which shares
 * it with the child. "stop" ends a review early.
 */
const reviewStatuses = Object.freeze(["none", "with_reviewer", "with_owner", "approved", "final"]);
const reviewMoves = Object.freeze({
  send: { who: "owner", from: ["none", "final"], to: "with_reviewer" },
  return: { who: "reviewer", from: ["with_reviewer"], to: "with_owner" },
  request_changes: { who: "owner", from: ["with_owner"], to: "with_reviewer", needsMessage: true },
  approve: { who: "owner", from: ["with_owner"], to: "approved" },
  finalize: { who: "reviewer", from: ["approved"], to: "final" },
  stop: { who: "owner", from: ["with_reviewer", "with_owner", "approved"], to: "none" },
});
const inReview = (status) => ["with_reviewer", "with_owner", "approved"].includes(status);

// who: "owner" | "reviewer" | "other". Returns { to, message } or { error }.
function reviewMove(status, who, action, rawMessage) {
  const move = reviewMoves[action];
  if (!move) return { error: "Choose what to do with the file." };
  if (move.who !== who) {
    return { error: move.who === "owner" ? "Only the person who added the file can do this." : "Only the person reviewing the file can do this." };
  }
  if (!move.from.includes(status)) return { error: "The file has moved on. Refresh to see where it is now." };
  const message = text(rawMessage, 1000);
  if (message === null) return { error: "Keep the message under 1,000 characters." };
  if (move.needsMessage && !message) return { error: "Say what should change." };
  return { to: move.to, message };
}

// Whose turn it is to change the file (new version, details, lesson plan).
function canEditMaterial(status, who) {
  if (who === "owner") return ["none", "with_owner", "final"].includes(status);
  if (who === "reviewer") return status === "with_reviewer";
  return false;
}

module.exports = {
  materialTypes,
  materialHeaderBytes,
  materialQuotaBytes,
  maxMaterialBytes,
  materialAccept,
  detectMaterialFile,
  normalizeMaterialDetails,
  normalizeComment,
  academyStaffRoles,
  materialRoles,
  personalRoles,
  publishesToCurriculum,
  reviewStatuses,
  reviewMoves,
  inReview,
  reviewMove,
  canEditMaterial,
};
