"use strict";

const MAX_LIVE_ROOM_PARTICIPANTS = 100;
const MAX_LIVE_CLASS_LEARNERS = MAX_LIVE_ROOM_PARTICIPANTS - 1;
const MAX_EDUCATOR_BATCH_LEARNERS = 100;

function normalizeLearnerIds(value, limit) {
  if (value === undefined) return [];
  if (!Array.isArray(value)) return null;
  const ids = [...new Set(value.map(Number))];
  if (ids.length > limit || ids.some((id) => !Number.isInteger(id) || id <= 0)) return null;
  return ids;
}

module.exports = {
  MAX_LIVE_ROOM_PARTICIPANTS,
  MAX_LIVE_CLASS_LEARNERS,
  MAX_EDUCATOR_BATCH_LEARNERS,
  normalizeLearnerIds,
};
