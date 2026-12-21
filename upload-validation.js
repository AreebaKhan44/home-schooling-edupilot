"use strict";

// Attachment rules shared by schoolwork submissions and support requests.
// The file type is decided from the file's first bytes, never from the name
// or the Content-Type header the browser sends.

const attachmentTypes = Object.freeze({
  "application/pdf": Object.freeze(["pdf"]),
  "image/png": Object.freeze(["png"]),
  "image/jpeg": Object.freeze(["jpg", "jpeg"]),
  "image/webp": Object.freeze(["webp"]),
});

const attachmentHeaderBytes = 12;

function detectAttachmentType(header) {
  if (!Buffer.isBuffer(header) || header.length < 4) return null;
  if (header.subarray(0, 5).toString("latin1") === "%PDF-") return "application/pdf";
  if (header.length >= 8 && header.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
    return "image/png";
  }
  if (header[0] === 0xff && header[1] === 0xd8 && header[2] === 0xff) return "image/jpeg";
  if (header.length >= 12 && header.subarray(0, 4).toString("latin1") === "RIFF"
      && header.subarray(8, 12).toString("latin1") === "WEBP") {
    return "image/webp";
  }
  return null;
}

// Returns a safe display name, or null when the header value is unusable.
function normalizeAttachmentName(rawHeader) {
  let name;
  try {
    name = decodeURIComponent(String(rawHeader || ""));
  } catch {
    return null;
  }
  name = name.replace(/\\/g, "/").split("/").pop()
    .replace(/[\u0000-\u001f\u007f"<>|*?:]/g, "")
    .trim();
  if (!name || name.length > 180 || name.startsWith(".")) return null;
  return name;
}

// True when the file name's extension agrees with the detected content type.
function attachmentNameMatchesType(name, mimeType) {
  const extensions = attachmentTypes[mimeType];
  if (!extensions) return false;
  const extension = String(name).toLowerCase().split(".").pop();
  return extensions.includes(extension);
}

function formatAttachmentLimit(bytes) {
  return `${Math.round(bytes / (1024 * 1024))} MB`;
}

module.exports = {
  attachmentHeaderBytes,
  attachmentNameMatchesType,
  attachmentTypes,
  detectAttachmentType,
  formatAttachmentLimit,
  normalizeAttachmentName,
};
