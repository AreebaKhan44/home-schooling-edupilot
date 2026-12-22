"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const {
  detectMaterialFile, normalizeMaterialDetails, normalizeComment, materialTypes, publishesToCurriculum, materialAccept,
  reviewMove, canEditMaterial, inReview,
} = require("../materials");

const bytes = (...parts) => Buffer.concat(parts.map((part) => (typeof part === "string" ? Buffer.from(part, "latin1") : Buffer.from(part))));

test("file type comes from the bytes and must match the extension", () => {
  assert.equal(detectMaterialFile(bytes("%PDF-1.7 rest"), "worksheet.pdf").mimeType, "application/pdf");
  assert.equal(detectMaterialFile(bytes([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0]), "Homework.JPG").kind, "image");
  assert.equal(detectMaterialFile(bytes([0x50, 0x4b, 0x03, 0x04, 0, 0]), "notes.docx").kind, "document");
  assert.equal(detectMaterialFile(bytes([0x50, 0x4b, 0x03, 0x04, 0, 0]), "marks.xlsx").kind, "spreadsheet");
  assert.equal(detectMaterialFile(bytes("ID3", [4, 0, 0, 0]), "reading.mp3").mimeType, "audio/mpeg");
  assert.equal(detectMaterialFile(bytes("RIFF", [0, 0, 0, 0], "WAVE"), "voice.wav").mimeType, "audio/wav");
  assert.equal(detectMaterialFile(bytes([0, 0, 0, 0x20], "ftypisom"), "class.mp4").kind, "video");
  assert.equal(detectMaterialFile(bytes([0, 0, 0, 0x20], "ftypM4A "), "recording.m4a").kind, "audio");
  // A phone may save an .mp4 with the M4A brand.
  assert.equal(detectMaterialFile(bytes([0, 0, 0, 0x20], "ftypM4A "), "clip.mp4").kind, "video");
});

test("mismatched, unknown and unreadable files are refused", () => {
  assert.match(detectMaterialFile(bytes("%PDF-1.7"), "photo.png").error, /extension does not match/);
  assert.match(detectMaterialFile(bytes([0x50, 0x4b, 0x03, 0x04]), "book.pdf").error, /extension does not match/);
  assert.match(detectMaterialFile(bytes("MZ", [0x90, 0, 3, 0]), "game.exe").error, /Add a photo, PDF/);
  assert.match(detectMaterialFile(bytes("<html><script>"), "page.pdf").error, /could not be read/);
  assert.match(detectMaterialFile(bytes("%PDF"), "no-extension").error, /Add a photo, PDF/);
  assert.ok(materialTypes.mp4.maxBytes > materialTypes.pdf.maxBytes);
  assert.match(materialAccept, /\.pdf/);
});

test("details are checked and cleaned", () => {
  const { value } = normalizeMaterialDetails({ title: "  Fractions sheet ", note: "Do Q1-5", learnerId: "12", subject: "Maths", chapterId: "", shareWith: [3, "3", 4] });
  assert.deepEqual(value, { title: "Fractions sheet", note: "Do Q1-5", subject: "Maths", learnerId: 12, chapterId: null, shareWith: [3, 4] });
  assert.match(normalizeMaterialDetails({ title: "" }).error, /title/);
  assert.match(normalizeMaterialDetails({ title: "x".repeat(161) }).error, /160/);
  assert.match(normalizeMaterialDetails({ title: "A", learnerId: "abc" }).error, /child/);
  assert.match(normalizeMaterialDetails({ title: "A", chapterId: "not-a-uuid" }).error, /chapter/);
  assert.match(normalizeMaterialDetails({ title: "A", shareWith: [1, "x"] }).error, /valid people/);
  // Edits only check the fields sent.
  assert.deepEqual(normalizeMaterialDetails({ note: "new" }, { partial: true }).value, { note: "new" });
  assert.deepEqual(normalizeMaterialDetails({ learnerId: null }, { partial: true }).value, { learnerId: null });
});

test("comments, and who publishes to the curriculum", () => {
  assert.equal(normalizeComment("  Thanks! ").body, "Thanks!");
  assert.match(normalizeComment("   ").error, /Write/);
  assert.match(normalizeComment("x".repeat(1001)).error, /1,000/);
  assert.equal(publishesToCurriculum("system"), true);
  assert.equal(publishesToCurriculum("admin"), true);
  assert.equal(publishesToCurriculum("parent"), false);
  assert.equal(publishesToCurriculum("teacher"), false);
  assert.deepEqual(normalizeMaterialDetails({ boardId: "3", gradeCode: "class-5", subjectId: null }, { partial: true }).value, { boardId: 3, gradeCode: "class-5", subjectId: null });
  assert.match(normalizeMaterialDetails({ gradeCode: "Class 5!" }, { partial: true }).error, /class/);
});

test("the review loop: parent → teacher → parent → teacher → child", () => {
  let status = "none";
  const step = (who, action, message = "") => {
    const result = reviewMove(status, who, action, message);
    if (result.to) status = result.to;
    return result;
  };
  assert.equal(step("owner", "send", "Please make a plan").to, "with_reviewer");
  assert.equal(canEditMaterial(status, "reviewer"), true);
  assert.equal(canEditMaterial(status, "owner"), false);
  assert.match(step("owner", "approve").error, /Only the person reviewing|moved on|Only the person/);
  assert.equal(step("reviewer", "return").to, "with_owner");
  assert.match(step("owner", "request_changes").error, /what should change/);
  assert.equal(step("owner", "request_changes", "Add homework").to, "with_reviewer");
  assert.equal(step("reviewer", "return").to, "with_owner");
  assert.equal(canEditMaterial(status, "owner"), true);
  assert.equal(step("owner", "approve").to, "approved");
  assert.equal(inReview(status), true);
  assert.equal(canEditMaterial(status, "owner"), false);
  assert.equal(canEditMaterial(status, "reviewer"), false);
  assert.match(step("owner", "finalize").error, /Only the person reviewing/);
  assert.equal(step("reviewer", "finalize").to, "final");
  assert.equal(inReview(status), false);
  // A final file can go round again; the owner can stop a review at any point.
  assert.equal(step("owner", "send").to, "with_reviewer");
  assert.match(step("other", "return").error, /Only the person reviewing/);
  assert.equal(step("owner", "stop").to, "none");
  assert.match(step("reviewer", "return").error, /moved on/);
  assert.match(reviewMove("none", "owner", "dance").error, /Choose/);
});
