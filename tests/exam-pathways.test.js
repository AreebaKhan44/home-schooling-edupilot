const test = require("node:test");
const assert = require("node:assert/strict");
const { normalizeExamPathway, pathwayChecklist, reminderStage, deadlineText, daysBetween, dayValue } = require("../exam-pathways");

const base = { examName: "Matric (SSC) Part I", board: "BISE Karachi", jurisdiction: "Sindh, Pakistan" };

test("exam pathway: required fields, defaults and cleaned subjects", () => {
  const ok = normalizeExamPathway({ ...base, subjects: "Maths,  maths, Physics ,,English" }, { today: "2026-12-26" });
  assert.deepEqual(ok.value.subjects, ["Maths", "Physics", "English"]);
  assert.equal(ok.value.eligibility, "not_checked");
  assert.equal(ok.value.registrationStatus, "not_started");
  assert.equal(ok.value.registrationDeadline, null);
  assert.deepEqual(normalizeExamPathway({ ...base, subjects: ["Urdu", "URDU"] }).value.subjects, ["Urdu"]);
  assert.match(normalizeExamPathway({ ...base, examName: "x" }).error, /exam or qualification/);
  assert.match(normalizeExamPathway({ ...base, board: "" }).error, /board/);
  assert.match(normalizeExamPathway({ ...base, jurisdiction: " " }).error, /country/);
  assert.match(normalizeExamPathway({ ...base, subjects: Array.from({ length: 16 }, (_, i) => `S${i}`) }).error, /up to 15/);
  assert.match(normalizeExamPathway({ ...base, subjects: ["x".repeat(81)] }).error, /80 characters/);
});

test("exam pathway: statuses and dates are checked", () => {
  assert.match(normalizeExamPathway({ ...base, eligibility: "maybe" }).error, /eligibility/);
  assert.match(normalizeExamPathway({ ...base, registrationStatus: "done" }).error, /registration status/);
  assert.match(normalizeExamPathway({ ...base, lastChecked: "2026-02-30" }).error, /last checked/);
  assert.match(normalizeExamPathway({ ...base, lastChecked: "2026-12-27" }, { today: "2026-12-26" }).error, /future/);
  assert.match(normalizeExamPathway({ ...base, registrationDeadline: "2027-05-01", examDate: "2027-04-01" }).error, /on or before/);
  const ok = normalizeExamPathway({ ...base, registrationDeadline: "2027-01-10", examDate: "2027-04-01", lastChecked: "2026-12-20", eligibility: "confirmed" }, { today: "2026-12-26" });
  assert.equal(ok.value.registrationDeadline, "2027-01-10");
  assert.equal(ok.value.examDate, "2027-04-01");
  assert.match(normalizeExamPathway({ ...base, notes: "x".repeat(2001) }).error, /2000/);
  assert.match(normalizeExamPathway({ ...base, source: "x".repeat(301) }).error, /300/);
});

test("exam pathway: checklist follows what is recorded", () => {
  const empty = pathwayChecklist({ board: "BISE", jurisdiction: "Sindh", eligibility: "not_checked", registrationStatus: "not_started" });
  assert.deepEqual(empty.map((item) => item.done), [true, false, false, false, false]);
  const full = pathwayChecklist({
    board: "BISE", jurisdiction: "Sindh", eligibility: "confirmed", source: "bisek.edu.pk", lastChecked: "2026-12-20",
    registrationDeadline: "2027-01-10", examDate: "2027-04-01", registrationStatus: "registered",
  });
  assert.ok(full.every((item) => item.done));
});

test("exam pathway: reminders 14 and 3 days before the deadline, once each", () => {
  const pathway = { registrationDeadline: "2027-01-20", registrationStatus: "not_started" };
  assert.equal(reminderStage(pathway, "2027-01-01"), null);
  assert.deepEqual(reminderStage(pathway, "2027-01-06"), { stage: 14, days: 14 });
  assert.equal(reminderStage({ ...pathway, reminded14: true }, "2027-01-10"), null);
  assert.deepEqual(reminderStage({ ...pathway, reminded14: true }, "2027-01-17"), { stage: 3, days: 3 });
  assert.deepEqual(reminderStage(pathway, "2027-01-19"), { stage: 3, days: 1 });
  assert.equal(reminderStage({ ...pathway, reminded3: true }, "2027-01-19"), null);
  assert.equal(reminderStage(pathway, "2027-01-21"), null);
  assert.equal(reminderStage({ ...pathway, registrationStatus: "registered" }, "2027-01-18"), null);
  assert.equal(reminderStage({ registrationStatus: "not_started" }, "2027-01-18"), null);
  assert.equal(deadlineText(0), "today");
  assert.equal(deadlineText(1), "tomorrow");
  assert.equal(deadlineText(14), "in 14 days");
  assert.equal(daysBetween("2026-12-31", "2027-01-14"), 14);
  assert.equal(dayValue("2027-02-29"), null);
});
