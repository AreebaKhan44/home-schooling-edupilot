const test = require("node:test");
const assert = require("node:assert/strict");
const { detectChatMedia, canDeleteForEveryone, messageTick, chatMediaKinds, chatReactions } = require("../chat-media");

const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0, 0, 0, 0, 0]);
const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0]);
const webm = Buffer.from([0x1a, 0x45, 0xdf, 0xa3, 0, 0, 0, 0, 0, 0, 0, 0]);
const mp4 = Buffer.concat([Buffer.from([0, 0, 0, 0x20]), Buffer.from("ftypisom"), Buffer.alloc(4)]);
const mov = Buffer.concat([Buffer.from([0, 0, 0, 0x14]), Buffer.from("ftypqt  "), Buffer.alloc(4)]);
const pdf = Buffer.from("%PDF-1.7\n0000000");
const zip = Buffer.from([0x50, 0x4b, 0x03, 0x04, 0, 0, 0, 0, 0, 0, 0, 0]);
const html = Buffer.from("<html><script>x");

test("photos are checked by their bytes and extension", () => {
  assert.deepEqual(detectChatMedia(png, "image", "a.png"), { mimeType: "image/png" });
  assert.deepEqual(detectChatMedia(jpeg, "image", "a.JPG"), { mimeType: "image/jpeg" });
  assert.match(detectChatMedia(png, "image", "a.jpg").error, /extension/);
  assert.match(detectChatMedia(html, "image", "a.png").error, /PNG, JPG/);
});

test("videos must be MP4 or WebM", () => {
  assert.deepEqual(detectChatMedia(mp4, "video", "clip.mp4"), { mimeType: "video/mp4" });
  assert.deepEqual(detectChatMedia(webm, "video", "clip.webm"), { mimeType: "video/webm" });
  assert.match(detectChatMedia(mov, "video", "clip.mp4").error, /MP4 or WebM/);
});

test("documents are PDF or Office files", () => {
  assert.equal(detectChatMedia(pdf, "document", "notes.pdf").mimeType, "application/pdf");
  assert.match(detectChatMedia(zip, "document", "notes.docx").mimeType, /wordprocessingml/);
  assert.match(detectChatMedia(zip, "document", "notes.zip").error, /extension/);
  assert.match(detectChatMedia(html, "document", "page.html").error, /PDF, Word/);
});

test("voice messages accept recorder formats regardless of name", () => {
  assert.equal(detectChatMedia(webm, "voice", "").mimeType, "audio/webm");
  assert.equal(detectChatMedia(mp4, "voice", "").mimeType, "audio/mp4");
  assert.match(detectChatMedia(pdf, "voice", "").error, /voice/);
  assert.match(detectChatMedia(pdf, "sticker", "a.pdf").error, /Choose/);
  assert.ok(chatMediaKinds.video.maxBytes > chatMediaKinds.image.maxBytes);
  assert.equal(chatReactions.length, 6);
});

test("delete for everyone: own message, within one hour, not calls", () => {
  const now = Date.parse("2026-12-22T12:00:00Z");
  const message = { senderId: 7, kind: "text", createdAt: "2026-12-22T11:30:00Z", deletedAt: null };
  assert.equal(canDeleteForEveryone(message, 7, now), true);
  assert.equal(canDeleteForEveryone(message, 8, now), false);
  assert.equal(canDeleteForEveryone({ ...message, createdAt: "2026-12-22T10:59:00Z" }, 7, now), false);
  assert.equal(canDeleteForEveryone({ ...message, kind: "call" }, 7, now), false);
  assert.equal(canDeleteForEveryone({ ...message, deletedAt: "2026-12-22T11:40:00Z" }, 7, now), false);
});

test("ticks: read only when both share read receipts", () => {
  const other = { lastDeliveredAt: "2026-12-22T10:05:00Z", lastReadAt: "2026-12-22T10:06:00Z" };
  assert.equal(messageTick("2026-12-22T10:00:00Z", other, true), "read");
  assert.equal(messageTick("2026-12-22T10:00:00Z", other, false), "delivered");
  assert.equal(messageTick("2026-12-22T10:10:00Z", other, true), "sent");
  assert.equal(messageTick("2026-12-22T10:00:00Z", {}, true), "sent");
});
