// Reading an uploaded document so the AI can fill in a form from it: a child's
// report card (learner-import.js) or a teacher's CV (teacher-cv-import.js).
// Files are read in memory and never stored. PDF text comes from pdf-parse,
// Word .docx text from mammoth; JPG and PNG photos go to the AI as images.

const importMaxBytes = 5 * 1024 * 1024;
const importMaxTextChars = 12000;
const importMaxPdfPages = 6;
// Below this many readable characters a PDF is treated as a scan.
const importMinTextChars = 40;

const imageMimeTypes = { jpeg: "image/jpeg", png: "image/png" };

// What the upload is, from its first bytes and its filename. Returns
// { kind } or { error } with a message the person can act on.
function importFileKind(buffer, originalName = "") {
  const name = String(originalName || "").toLowerCase();
  if (!Buffer.isBuffer(buffer) || !buffer.length) return { error: "The file is empty." };
  if (buffer.subarray(0, 1024).indexOf("%PDF-") >= 0) return { kind: "pdf" };
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return { kind: "jpeg" };
  if (buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return { kind: "png" };
  if (buffer[0] === 0x50 && buffer[1] === 0x4b && buffer[2] === 0x03 && buffer[3] === 0x04) {
    if (name.endsWith(".docx")) return { kind: "docx" };
    return { error: "Upload a PDF, a Word .docx file, or a JPG or PNG photo." };
  }
  if (buffer.subarray(0, 8).equals(Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]))) {
    return { error: "Older Word .doc files can't be read. Save it as .docx or PDF and try again." };
  }
  return { error: "Upload a PDF, a Word .docx file, or a JPG or PNG photo." };
}

function isImageKind(kind) {
  return Boolean(imageMimeTypes[kind]);
}

function importImageUrl(buffer, kind) {
  return `data:${imageMimeTypes[kind]};base64,${buffer.toString("base64")}`;
}

function tidyText(text) {
  return String(text || "")
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, " ")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
    .slice(0, importMaxTextChars);
}

// The document's text. Throws an error with status 422 and a plain message
// when the file can't be read.
async function extractImportText(buffer, kind) {
  const unreadable = (message) => Object.assign(new Error(message), { status: 422 });
  if (kind === "pdf") {
    const { PDFParse } = require("pdf-parse");
    const parser = new PDFParse({ data: new Uint8Array(buffer) });
    try {
      const result = await parser.getText({ first: importMaxPdfPages });
      // pdf-parse adds "-- 1 of 3 --" between pages; a scan would otherwise look like text.
      return tidyText(String(result.text || "").replace(/^\s*-- \d+ of \d+ --\s*$/gm, ""));
    } catch (error) {
      if (error?.name === "PasswordException") throw unreadable("This PDF is password-protected. Remove the password and try again.");
      throw unreadable("This PDF couldn't be read. Try another copy, or upload a photo of the page.");
    } finally {
      await parser.destroy().catch(() => {});
    }
  }
  if (kind === "docx") {
    const mammoth = require("mammoth");
    try {
      const result = await mammoth.extractRawText({ buffer });
      return tidyText(result.value);
    } catch {
      throw unreadable("This Word file couldn't be read. Save it again as .docx or PDF and try again.");
    }
  }
  throw unreadable("This file type can't be read as text.");
}

// The AI's reply as an object, allowing for a ```json fence around it.
function parseAiJsonReply(reply) {
  const text = String(reply || "").trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  try {
    const parsed = JSON.parse(text.slice(start, end + 1));
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

module.exports = {
  importMaxBytes,
  importMinTextChars,
  importFileKind,
  isImageKind,
  importImageUrl,
  extractImportText,
  parseAiJsonReply,
};
