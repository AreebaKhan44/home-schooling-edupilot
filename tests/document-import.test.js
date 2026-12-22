const test = require("node:test");
const assert = require("node:assert/strict");
const { importFileKind, isImageKind, parseAiJsonReply } = require("../document-import");

test("file kind comes from the first bytes, not the filename alone", () => {
  assert.deepEqual(importFileKind(Buffer.from("%PDF-1.7 rest"), "a.pdf"), { kind: "pdf" });
  assert.deepEqual(importFileKind(Buffer.from([0xff, 0xd8, 0xff, 0xe0]), "a.jpg"), { kind: "jpeg" });
  assert.deepEqual(importFileKind(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0]), "a.png"), { kind: "png" });
  assert.deepEqual(importFileKind(Buffer.from([0x50, 0x4b, 0x03, 0x04, 0]), "Report.DOCX"), { kind: "docx" });
  assert.ok(importFileKind(Buffer.from([0x50, 0x4b, 0x03, 0x04, 0]), "archive.zip").error);
  assert.match(importFileKind(Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]), "old.doc").error, /\.doc/);
  assert.ok(importFileKind(Buffer.from("plain text"), "a.pdf").error);
  assert.ok(importFileKind(Buffer.alloc(0), "a.pdf").error);
});

test("only JPG and PNG are sent as images", () => {
  assert.equal(isImageKind("jpeg"), true);
  assert.equal(isImageKind("png"), true);
  assert.equal(isImageKind("pdf"), false);
  assert.equal(isImageKind("docx"), false);
});

test("replies are parsed with or without a code fence", () => {
  assert.deepEqual(parseAiJsonReply('{"learnerName":"A"}'), { learnerName: "A" });
  assert.deepEqual(parseAiJsonReply('```json\n{"learnerName":"A"}\n```'), { learnerName: "A" });
  assert.equal(parseAiJsonReply("no json here"), null);
  assert.equal(parseAiJsonReply("{broken"), null);
  assert.equal(parseAiJsonReply("[1,2]"), null);
});
