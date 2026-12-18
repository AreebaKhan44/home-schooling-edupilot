"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const {
  MAX_LIVE_ROOM_PARTICIPANTS,
  MAX_LIVE_CLASS_LEARNERS,
  MAX_EDUCATOR_BATCH_LEARNERS,
  normalizeLearnerIds,
} = require("../live-class-validation");

test("class seats include the teacher and allow 99 invited learners", () => {
  assert.equal(MAX_LIVE_ROOM_PARTICIPANTS, 100);
  assert.equal(MAX_LIVE_CLASS_LEARNERS, 99);
  assert.deepEqual(normalizeLearnerIds(Array.from({ length: 99 }, (_, index) => index + 1), MAX_LIVE_CLASS_LEARNERS)?.length, 99);
  assert.equal(normalizeLearnerIds(Array.from({ length: 100 }, (_, index) => index + 1), MAX_LIVE_CLASS_LEARNERS), null);
});

test("batches allow 100 learners and normalize duplicate selections", () => {
  assert.equal(MAX_EDUCATOR_BATCH_LEARNERS, 100);
  assert.deepEqual(normalizeLearnerIds([1, "2", 2], MAX_EDUCATOR_BATCH_LEARNERS), [1, 2]);
  assert.equal(normalizeLearnerIds(Array.from({ length: 101 }, (_, index) => index + 1), MAX_EDUCATOR_BATCH_LEARNERS), null);
});

test("learner ID lists reject invalid values but allow an omitted list", () => {
  assert.deepEqual(normalizeLearnerIds(undefined, MAX_LIVE_CLASS_LEARNERS), []);
  assert.equal(normalizeLearnerIds([1, 0], MAX_LIVE_CLASS_LEARNERS), null);
  assert.equal(normalizeLearnerIds([1, "not-an-id"], MAX_LIVE_CLASS_LEARNERS), null);
  assert.equal(normalizeLearnerIds("1,2", MAX_LIVE_CLASS_LEARNERS), null);
});
