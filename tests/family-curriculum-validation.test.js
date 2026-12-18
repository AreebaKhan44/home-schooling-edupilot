const test = require("node:test");
const assert = require("node:assert/strict");
const {
  normalizeFamilyCurriculumSelection,
  normalizeStudyPlanItem,
} = require("../family-curriculum-validation");

test("normalizes selected curriculum details and unique subjects", () => {
  assert.deepEqual(normalizeFamilyCurriculumSelection({
    board: "  Board A ",
    curriculum: " National ",
    grade: " 5 ",
    academicYear: "2026-27",
    subjects: ["Maths", "English", "Maths"],
  }), {
    board: "Board A",
    curriculum: "National",
    grade: "5",
    academicYear: "2026-27",
    subjects: ["Maths", "English"],
  });
  assert.equal(normalizeFamilyCurriculumSelection({
    board: "Board A", curriculum: "National", grade: "5", subjects: [],
  }), null);
});

test("validates study-plan fields and calendar dates", () => {
  const item = {
    title: "Fractions",
    subject: "Mathematics",
    topic: "Equivalent fractions",
    studyDate: "2028-02-29",
    durationMinutes: 45,
    notes: "Review examples",
  };
  assert.deepEqual(normalizeStudyPlanItem(item), { ...item, status: "planned" });
  assert.equal(normalizeStudyPlanItem({ ...item, studyDate: "2027-02-29" }), null);
  assert.equal(normalizeStudyPlanItem({ ...item, durationMinutes: 601 }), null);
  assert.equal(normalizeStudyPlanItem({ ...item, status: "certified" }), null);
});
