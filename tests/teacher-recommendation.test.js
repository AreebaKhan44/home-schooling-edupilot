const test = require("node:test");
const assert = require("node:assert/strict");
const { gradeKey, learnerContext, boardMatches, scoreTeacher } = require("../teacher-recommendation");

const learner = {
  academicProfile: { grade: "5", board: "BSEK (Karachi Board)", subjects: ["English", "Mathematics", "General Science"] },
  gradeLevel: "Class 5",
};

test("normalizes grades written in different ways", () => {
  assert.equal(gradeKey("5"), "class 5");
  assert.equal(gradeKey("Class 5"), "class 5");
  assert.equal(gradeKey("Grade 05"), "class 5");
  assert.equal(gradeKey("O Level"), "o level");
});

test("matches boards by their first word", () => {
  assert.equal(boardMatches("BSEK (Karachi Board)", "bsek"), true);
  assert.equal(boardMatches("FBISE (Federal Board)", "BSEK (Karachi Board)"), false);
});

test("a teacher who fits the learner ranks above one who does not, with reasons", () => {
  const context = learnerContext(learner, { city: "Karachi", preferredLanguage: "Urdu" });
  const good = scoreTeacher({
    subjects: ["Mathematics", "Physics"], grades: ["Class 5", "Class 6"], boards: ["BSEK (Karachi Board)"],
    languages: ["English", "Urdu"], modes: ["home"], city: "Karachi", offersTrial: true,
  }, context, { experienceYears: 6, ratingAverage: 4.5, ratingCount: 2 });
  const weak = scoreTeacher({ subjects: ["Chemistry"], grades: ["A Level"], modes: ["online"] }, context, {});
  assert.ok(good.score > weak.score);
  assert.deepEqual(good.reasons, [
    "Teaches Mathematics", "Teaches Class 5", "Knows BSEK (Karachi Board)", "Teaches in Urdu",
    "Home or centre classes in Karachi", "Rated 4.5 by 2 families", "6+ years' experience", "Free trial class",
  ]);
  assert.deepEqual(weak.reasons, ["Teaches online"]);
});

test("works with no learner details", () => {
  const { score, reasons } = scoreTeacher({ subjects: ["Mathematics"], modes: ["online"] }, learnerContext({}), {});
  assert.ok(score > 0);
  assert.deepEqual(reasons, ["Teaches online"]);
});
