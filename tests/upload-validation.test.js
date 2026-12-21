const test = require("node:test");
const assert = require("node:assert/strict");
const {
  attachmentNameMatchesType,
  detectAttachmentType,
  formatAttachmentLimit,
  normalizeAttachmentName,
} = require("../upload-validation");

test("detects allowed attachment types from their first bytes", () => {
  assert.equal(detectAttachmentType(Buffer.from("%PDF-1.7\n%abc")), "application/pdf");
  assert.equal(detectAttachmentType(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0])), "image/png");
  assert.equal(detectAttachmentType(Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0x10])), "image/jpeg");
  assert.equal(detectAttachmentType(Buffer.concat([Buffer.from("RIFF"), Buffer.from([1, 2, 3, 4]), Buffer.from("WEBP")])), "image/webp");
});

test("rejects other or truncated content", () => {
  assert.equal(detectAttachmentType(Buffer.from("<html><script>")), null);
  assert.equal(detectAttachmentType(Buffer.from("MZ\x90\x00")), null);
  assert.equal(detectAttachmentType(Buffer.from("%P")), null);
  assert.equal(detectAttachmentType(Buffer.from("RIFF\x00\x00\x00\x00WAVE")), null);
  assert.equal(detectAttachmentType("not a buffer"), null);
});

test("normalizes uploaded file names", () => {
  assert.equal(normalizeAttachmentName(encodeURIComponent("Essay draft.pdf")), "Essay draft.pdf");
  assert.equal(normalizeAttachmentName(encodeURIComponent("C:\\Users\\kid\\scan.png")), "scan.png");
  assert.equal(normalizeAttachmentName(encodeURIComponent("../../etc/passwd")), "passwd");
  assert.equal(normalizeAttachmentName(encodeURIComponent("bad\"name<>.jpg")), "badname.jpg");
  assert.equal(normalizeAttachmentName(""), null);
  assert.equal(normalizeAttachmentName("%E0%A4%A"), null);
  assert.equal(normalizeAttachmentName(encodeURIComponent(".hidden.pdf")), null);
  assert.equal(normalizeAttachmentName(encodeURIComponent(`${"a".repeat(181)}.pdf`)), null);
});

test("requires the extension to match the detected type", () => {
  assert.equal(attachmentNameMatchesType("work.PDF", "application/pdf"), true);
  assert.equal(attachmentNameMatchesType("photo.jpeg", "image/jpeg"), true);
  assert.equal(attachmentNameMatchesType("photo.jpg", "image/jpeg"), true);
  assert.equal(attachmentNameMatchesType("photo.png", "image/jpeg"), false);
  assert.equal(attachmentNameMatchesType("notes.pdf.exe", "application/pdf"), false);
  assert.equal(attachmentNameMatchesType("file.pdf", "text/html"), false);
});

test("formats size limits in megabytes", () => {
  assert.equal(formatAttachmentLimit(10 * 1024 * 1024), "10 MB");
  assert.equal(formatAttachmentLimit(5 * 1024 * 1024), "5 MB");
});
