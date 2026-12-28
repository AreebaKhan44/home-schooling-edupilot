"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const { stickers, personalChange, normalizeLook, normalizeList, isLockCode, roundVideoOk } = require("../chat-personal");

test("personal settings: one listed change at a time", () => {
  assert.equal(personalChange({ pinned: true }), null);
  assert.deepEqual(personalChange({ favourite: true }), { name: "favourite", column: "favourite_at", value: true, time: true, message: "Added to favourites." });
  assert.equal(personalChange({ locked: false }).message, "Chat unlocked.");
  assert.equal(personalChange({ wallpaper: "" }).value, "");
  for (const body of [{ favourite: 1 }, { unread: "yes" }, { wallpaper: "x;y" }, { sound: "horn" }]) assert.ok(personalChange(body).error);
});

test("personal settings: the usual look needs both choices", () => {
  assert.deepEqual(normalizeLook({ wallpaper: "sky", sound: "none", more: 1 }), { wallpaper: "sky", sound: "none" });
  assert.equal(normalizeLook({ wallpaper: "", sound: "ding" }), null);
  assert.equal(normalizeLook(), null);
});

test("lists: a short name and each chat once", () => {
  assert.deepEqual(normalizeList({ name: "  My   maths ", chatIds: ["a", "a", "b"] }), { value: { name: "My maths", chatIds: ["a", "b"] } });
  assert.ok(normalizeList({ name: " " }).error);
  assert.ok(normalizeList({ name: "x".repeat(31) }).error);
  assert.ok(normalizeList({ name: "x", chatIds: Array.from({ length: 201 }, (_, index) => index) }).error);
});

test("lock codes: 4 to 12 characters without spaces", () => {
  for (const code of ["1234", "abcd1234wxyz"]) assert.equal(isLockCode(code), true);
  for (const code of ["123", "12 34", "1234567890123", 1234, undefined]) assert.equal(isLockCode(code), false);
});

test("video notes: up to one minute", () => {
  assert.equal(roundVideoOk(60000), true);
  for (const ms of [100, 60001, Number.NaN]) assert.equal(roundVideoOk(ms), false);
});

test("stickers: the pictures and the server have the same names and words", () => {
  const source = readFileSync(join(__dirname, "../client/components/stickers.js"), "utf8");
  const drawn = Object.fromEntries([...source.matchAll(/(?:"([a-z-]+)"|\b([a-z]+)): \["[^"]+", "([^"]+)", "[a-z]+"\]/g)].map((match) => [match[1] || match[2], match[3]]));
  assert.deepEqual(drawn, stickers);
});
