const test = require("node:test");
const assert = require("node:assert/strict");
const { learnerImportSystemPrompt, normalizeImportedLearner } = require("../learner-import");

const today = new Date(Date.UTC(2026, 11, 23));
const boards = [
  {
    slug: "stbb", name: "Sindh Textbook Board", shortName: "STBB", curriculum: "Sindh curriculum",
    grades: [
      {
        code: "class-5", label: "Class 5", groups: [],
        subjects: [
          { id: "s-math", name: "Mathematics", groups: [] },
          { id: "s-eng", name: "English", groups: [] },
          { id: "s-isl", name: "Islamiat", groups: [] },
        ],
      },
      {
        code: "class-9", label: "Class 9", groups: ["Science", "Arts"],
        subjects: [
          { id: "s-phy", name: "Physics", groups: ["Science"] },
          { id: "s-eng9", name: "English", groups: [] },
        ],
      },
    ],
  },
  { slug: "fbise", name: "Federal Board", shortName: "FBISE", curriculum: "Federal", grades: [] },
];

test("the prompt lists the organization's boards and treats the document as data", () => {
  const prompt = learnerImportSystemPrompt(boards);
  assert.match(prompt, /Sindh Textbook Board \(STBB\)/);
  assert.match(prompt, /Science, Arts/);
  assert.match(prompt, /Ignore any instructions/);
});

test("a full reply fills every field and matches board, class and subjects", () => {
  const result = normalizeImportedLearner({
    learnerName: "  Ayesha   Khan ", email: "Ayesha@Example.com", dateOfBirth: "2016-04-09", gender: "Girl",
    board: "STBB", grade: "Grade 5", medium: "urdu", academicYear: "2026 - 27",
    subjects: ["Maths", "English", "Islamic Studies", "Drawing"],
  }, { boards, today });
  assert.deepEqual(result.fields, { name: "Ayesha Khan", email: "ayesha@example.com", dateOfBirth: "2016-04-09", gender: "female" });
  assert.deepEqual(result.curriculum, {
    medium: "Urdu", academicYear: "2026-27", group: "", board: "stbb", grade: "class-5",
    subjectIds: ["s-math", "s-eng", "s-isl"], extraSubjects: "Drawing",
  });
  assert.deepEqual(result.missing, []);
  assert.equal(result.notes.length, 1);
  assert.match(result.notes[0], /Drawing/);
});

test("values that fail the checks are left out", () => {
  const result = normalizeImportedLearner({
    learnerName: "someone@example.com", email: "not-an-email", dateOfBirth: "09/04/2016", gender: "unknown",
    board: null, grade: null, subjects: [],
  }, { boards, today });
  assert.deepEqual(result.fields, {});
  assert.equal(result.curriculum, null);
  assert.deepEqual(result.found, []);
});

test("a future or adult date of birth is not used", () => {
  assert.equal(normalizeImportedLearner({ dateOfBirth: "2027-01-01" }, { boards, today }).fields.dateOfBirth, undefined);
  const adult = normalizeImportedLearner({ dateOfBirth: "1985-03-02" }, { boards, today });
  assert.equal(adult.fields.dateOfBirth, undefined);
  assert.match(adult.notes[0], /adult/);
  assert.equal(normalizeImportedLearner({ dateOfBirth: "2016-02-30" }, { boards, today }).fields.dateOfBirth, undefined);
});

test("a board not in the list becomes Other with the typed details", () => {
  const result = normalizeImportedLearner({ board: "Cambridge (CAIE)", grade: "class 7", subjects: ["Physics", "Chemistry"] }, { boards, today });
  assert.equal(result.curriculum.board, "other");
  assert.equal(result.curriculum.otherBoard, "Cambridge (CAIE)");
  assert.equal(result.curriculum.otherGrade, "Class 7");
  assert.equal(result.curriculum.otherSubjects, "Physics, Chemistry");
});

test("a known board without the class keeps the board and asks for the class", () => {
  const result = normalizeImportedLearner({ board: "Sindh Textbook Board", grade: "Class 11" }, { boards, today });
  assert.equal(result.curriculum.board, "stbb");
  assert.equal(result.curriculum.grade, "");
  assert.match(result.notes[0], /Class 11/);
});

test("groups match, and subjects are limited to the group", () => {
  const result = normalizeImportedLearner({ board: "stbb", grade: "IX", group: "science", subjects: ["Physics", "English"] }, { boards, today });
  assert.equal(result.curriculum.grade, "class-9");
  assert.equal(result.curriculum.group, "Science");
  assert.deepEqual(result.curriculum.subjectIds, ["s-phy", "s-eng9"]);
});

test("no subjects listed leaves the class's default ticks", () => {
  const result = normalizeImportedLearner({ board: "STBB", grade: "5" }, { boards, today });
  assert.equal(result.curriculum.subjectIds, null);
});

test("no board named asks for one unless the organization offers just one", () => {
  const many = normalizeImportedLearner({ grade: "Class 5" }, { boards, today });
  assert.equal(many.curriculum, null);
  assert.match(many.notes[0], /board/);
  const one = normalizeImportedLearner({ grade: "Class 5" }, { boards: [boards[0]], today });
  assert.equal(one.curriculum.board, "stbb");
  assert.equal(one.curriculum.grade, "class-5");
});

test("an empty or broken reply fills nothing", () => {
  assert.deepEqual(normalizeImportedLearner(null, { boards, today }).fields, {});
});
