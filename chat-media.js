"use strict";

// Teacher Connect, phase 4: what may be shared in chats. The file type is
// decided from the file's first bytes, never from the name or the
// Content-Type header the browser sends.

const MB = 1024 * 1024;
const chatMediaKinds = Object.freeze({
  image: Object.freeze({ maxBytes: 10 * MB, label: "photo" }),
  video: Object.freeze({ maxBytes: 50 * MB, label: "video" }),
  document: Object.freeze({ maxBytes: 20 * MB, label: "document" }),
  voice: Object.freeze({ maxBytes: 10 * MB, label: "voice message" }),
});
const MAX_VOICE_MS = 5 * 60 * 1000;
const chatHeaderBytes = 16;
const chatReactions = Object.freeze(["👍", "❤️", "😂", "😮", "😢", "🙏"]);
const DELETE_FOR_EVERYONE_MS = 60 * 60 * 1000;

const extensionTypes = Object.freeze({
  png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp", gif: "image/gif",
  mp4: "video/mp4", m4v: "video/mp4", webm: "video/webm",
  pdf: "application/pdf",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
});

function container(header) {
  if (!Buffer.isBuffer(header) || header.length < 4) return null;
  const ascii = (start, end) => header.subarray(start, end).toString("latin1");
  if (header.length >= 8 && header.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "png";
  if (header[0] === 0xff && header[1] === 0xd8 && header[2] === 0xff) return "jpeg";
  if (header.length >= 12 && ascii(0, 4) === "RIFF" && ascii(8, 12) === "WEBP") return "webp";
  if (ascii(0, 6) === "GIF87a" || ascii(0, 6) === "GIF89a") return "gif";
  if (ascii(0, 5) === "%PDF-") return "pdf";
  if (header[0] === 0x50 && header[1] === 0x4b && header[2] === 0x03 && header[3] === 0x04) return "zip";
  if (header[0] === 0x1a && header[1] === 0x45 && header[2] === 0xdf && header[3] === 0xa3) return "webm";
  if (ascii(0, 4) === "OggS") return "ogg";
  if (header.length >= 12 && ascii(4, 8) === "ftyp") return ascii(8, 12) === "qt  " ? "quicktime" : "mp4";
  return null;
}

function extensionOf(name) {
  const parts = String(name || "").toLowerCase().split(".");
  return parts.length > 1 ? parts.pop() : "";
}

// Returns { mimeType } or { error } for a file of the given chat kind.
function detectChatMedia(header, kind, name) {
  const found = container(header);
  if (kind === "voice") {
    if (found === "webm") return { mimeType: "audio/webm" };
    if (found === "ogg") return { mimeType: "audio/ogg" };
    if (found === "mp4") return { mimeType: "audio/mp4" };
    return { error: "This voice message could not be read. Record it again." };
  }
  const extension = extensionOf(name);
  const byExtension = extensionTypes[extension];
  if (kind === "image") {
    const types = { png: "image/png", jpeg: "image/jpeg", webp: "image/webp", gif: "image/gif" };
    if (!types[found]) return { error: "Send a photo as PNG, JPG, WebP or GIF." };
    if (byExtension !== types[found]) return { error: "The file name's extension does not match what the file contains." };
    return { mimeType: types[found] };
  }
  if (kind === "video") {
    const types = { mp4: "video/mp4", webm: "video/webm" };
    if (!types[found]) return { error: "Send a video as MP4 or WebM." };
    if (byExtension !== types[found]) return { error: "The file name's extension does not match what the file contains." };
    return { mimeType: types[found] };
  }
  if (kind === "document") {
    if (found === "pdf" && extension === "pdf") return { mimeType: "application/pdf" };
    if (found === "zip" && ["docx", "xlsx", "pptx"].includes(extension)) return { mimeType: byExtension };
    if (found === "pdf" || found === "zip") return { error: "The file name's extension does not match what the file contains." };
    return { error: "Send a document as PDF, Word (.docx), Excel (.xlsx) or PowerPoint (.pptx)." };
  }
  return { error: "Choose a photo, video, document or voice message." };
}

function canDeleteForEveryone(message, userId, now = Date.now()) {
  return Number(message.senderId) === Number(userId)
    && !message.deletedAt
    && message.kind !== "call"
    && now - new Date(message.createdAt).getTime() <= DELETE_FOR_EVERYONE_MS;
}

// Ticks for a message the viewer sent: sent, delivered or read.
function messageTick(createdAt, other, receiptsShared) {
  const time = new Date(createdAt).getTime();
  if (receiptsShared && other.lastReadAt && new Date(other.lastReadAt).getTime() >= time) return "read";
  const delivered = other.lastDeliveredAt || other.lastReadAt;
  if (delivered && new Date(delivered).getTime() >= time) return "delivered";
  return "sent";
}

module.exports = {
  fileContainer: container,
  extensionOf,
  chatMediaKinds,
  chatHeaderBytes,
  chatReactions,
  MAX_VOICE_MS,
  DELETE_FOR_EVERYONE_MS,
  detectChatMedia,
  canDeleteForEveryone,
  messageTick,
};
