const test = require("node:test");
const assert = require("node:assert/strict");
const {
  curriculumGrades, normalizeGradeCode, seedBoards, seedSubjects, stbbSubjectFor, stbbLibraryItems,
  normalizeSpreadsheetRows, spreadsheetColumns, spreadsheetExample, parseAiChapters, parseAiObjectives,
} = require("../curriculum-library");

test("standard grade list runs Playgroup to Class 12", () => {
  assert.equal(curriculumGrades.length, 15);
  assert.deepEqual(curriculumGrades.slice(0, 4).map((grade) => grade.label), ["Playgroup", "Nursery", "KG", "Class 1"]);
  assert.equal(curriculumGrades.at(-1).code, "class-12");
});

test("typed grades become standard codes", () => {
  const cases = {
    "Class 5": "class-5", "Grade 5": "class-5", "grade grade 5": "class-5", "5th": "class-5", V: "class-5",
    "ECCE / KACHI": "kg", Prep: "kg", "Play group": "playgroup", Nursery: "nursery", XI: "class-11",
    "First year": "class-11", "HSSC-II": "class-12", "SSC-I": "class-9", "class-12": "class-12",
  };
  for (const [input, expected] of Object.entries(cases)) assert.equal(normalizeGradeCode(input), expected, input);
  for (const input of ["", "Class 13", "Key Stage 3", "AS/A Level"]) assert.equal(normalizeGradeCode(input), null, input);
});

test("starting boards and subject lists use known grades and groups", () => {
  assert.deepEqual(seedBoards.map((board) => board.slug), ["sindh", "federal", "biek"]);
  for (const board of seedBoards) {
    for (const [gradeCode, subjects] of Object.entries(seedSubjects[board.slug] || {})) {
      assert.ok(board.grades.includes(gradeCode), `${board.slug} ${gradeCode}`);
      const groups = board.groups[gradeCode] || [];
      for (const [name, subjectGroups = []] of subjects) {
        for (const group of subjectGroups) assert.ok(groups.includes(group), `${board.slug} ${gradeCode} ${name} ${group}`);
      }
    }
  }
});

test("Sindh Textbook Board titles map to subjects", () => {
  const cases = {
    "Math V": "Mathematics", "Riazi Sindhi VI": "Mathematics", "My English V": "English", "Asan Urdu V": "Urdu",
    "Asaan Sindhi V": "Sindhi", "Salees Urdu": "Urdu", "Computer Ki Taleem - VI": "Computer Education",
    "Computer Science IX": "Computer Science", "Science V": "General Science", "Mashrati Uloom V": "Social Studies",
    "Smajhi Abhiyas V": "Social Studies", "Mazhabi taleemat V": "Religious Education", "Ismaiyat III": "Islamiyat",
    "Mutala E Pakistan": "Pakistan Studies", "Gulzar-E-Urdu XI": "Urdu", "Sindhi Primer": "Sindhi",
  };
  for (const [title, subject] of Object.entries(cases)) assert.equal(stbbSubjectFor(title), subject, title);
  const { items, unmatched } = stbbLibraryItems([
    { grade: "V", subjects: [{ books: [{ title: "Math V", medium: "English", sourceUrl: "https://portal.stbb.edu.pk/ebooks/book.php?id=95" }, { title: "Mystery Book", medium: "Urdu" }] }] },
    { grade: "XI", subjects: [{ books: [{ title: "Biology XI", medium: "English" }] }] },
  ]);
  assert.deepEqual(items.map((item) => [item.board, item.gradeCode, item.subject, item.medium]), [
    ["sindh", "class-5", "Mathematics", "English"], ["biek", "class-11", "Biology", "English"],
  ]);
  assert.deepEqual(items[1].groups, ["Pre-Medical"]);
  assert.deepEqual(unmatched, ["Mystery Book (V)"]);
});

test("spreadsheet rows are checked line by line", () => {
  const boards = seedBoards;
  const { items, errors } = normalizeSpreadsheetRows([spreadsheetColumns, ...spreadsheetExample,
    ["punjab", "Class 5", "Maths", "", "", "", "", "", "", "", "", "", ""],
    ["sindh", "Class 15", "Maths", "", "", "", "", "", "", "", "", "", ""],
    ["sindh", "Class 5", "Maths", "", "French", "", "", "", "", "", "", "", ""],
    ["sindh", "Class 5", "Maths", "", "", "", "", "", "1", "Numbers", "", "", ""],
    ["Sindh (STBB / BSEK)", "V", "Maths", "", "", "Math V", "http://x.test", "", "", "", "", "", ""],
  ], boards);
  assert.equal(items.length, 2);
  assert.equal(items[0].chapterNumber, 1);
  assert.deepEqual(items[1].groups, ["Science (Biology)"]);
  assert.deepEqual(errors.map((error) => error.line), [4, 5, 6, 7, 8]);
  assert.match(normalizeSpreadsheetRows([["board", "grade"], ["sindh", "Class 1"]], boards).errors[0].message, /subject/);
  assert.match(normalizeSpreadsheetRows([["board", "grade", "subject", "colour"], ["a", "b", "c", "d"]], boards).errors[0].message, /colour/);
});

test("AI chapter and objective replies are read safely", () => {
  const chapters = parseAiChapters('Here you go:\n```json\n{"chapters":[{"number":1,"title":"Whole Numbers","topics":["Place value",{"title":"Rounding"}]},{"title":"Fractions"},{"number":"x","title":""}]}\n```');
  assert.deepEqual(chapters, [
    { number: 1, title: "Whole Numbers", topics: ["Place value", "Rounding"] },
    { number: 2, title: "Fractions", topics: [] },
  ]);
  assert.equal(parseAiChapters("I could not read the page."), null);
  assert.deepEqual(parseAiChapters('{"chapters":[{"number":1,"title":"Unit 1 Numbers"},{"number":2,"title":"Chapter-2: HCF and LCM"},{"number":3,"title":"Unit 3"}]}').map((c) => c.title),
    ["Numbers", "HCF and LCM", "Unit 3"]);
  assert.deepEqual(parseAiObjectives('[{"code":"M5-1","text":"Add fractions"},"Compare decimals",{"text":""}]'), [
    { code: "M5-1", text: "Add fractions" }, { code: "", text: "Compare decimals" },
  ]);
});

/* ---------- Phase 2 ---------- */
const {
  boardSlugFor, nextGradeCode, nextAcademicYear, resolveLearnerCurriculum, standardizeAcademicProfile,
  standardGradeLabel, standardBoardName,
} = require("../curriculum-library");

test("typed board names map to library boards", () => {
  assert.equal(boardSlugFor("BSEK (Karachi Board)"), "sindh");
  assert.equal(boardSlugFor("Sindh Curriculum"), "sindh");
  assert.equal(boardSlugFor("FBISE (Federal Board)"), "federal");
  assert.equal(boardSlugFor("Single National Curriculum"), "federal");
  assert.equal(boardSlugFor("BIEK"), "biek");
  assert.equal(boardSlugFor("Cambridge (CAIE)"), null);
  assert.equal(standardBoardName("BSEK (Karachi Board)"), "Sindh (STBB / BSEK)");
  assert.equal(standardBoardName("Edexcel"), "Edexcel");
  assert.equal(standardGradeLabel("Grade Grade 7"), "Class 7");
  assert.equal(standardGradeLabel("Kindergarten"), "KG");
  assert.equal(standardGradeLabel("O Level"), "O Level");
});

test("next class and next academic year", () => {
  assert.equal(nextGradeCode("kg"), "class-1");
  assert.equal(nextGradeCode("class-9"), "class-10");
  assert.equal(nextGradeCode("class-12"), null);
  assert.equal(nextAcademicYear("2026-27"), "2027-28");
  assert.equal(nextAcademicYear("2099-00"), "2100-01");
  assert.equal(nextAcademicYear("2026"), "2027");
  assert.equal(nextAcademicYear(""), "");
});

const library = {
  board: { slug: "sindh", name: "Sindh (STBB / BSEK)", shortName: "Sindh" },
  grade: { code: "class-9", groups: ["Science (Biology)", "General"] },
  subjects: [
    { id: "a", name: "English", groups: [] },
    { id: "b", name: "Biology", groups: ["Science (Biology)"] },
    { id: "c", name: "General Mathematics", groups: ["General"] },
  ],
};

test("a library choice is checked against the class and group", () => {
  const ok = resolveLearnerCurriculum({ board: "sindh", grade: "class-9", medium: "Urdu", group: "Science (Biology)", subjectIds: ["a", "b"], extraSubjects: "Quran, english" }, library);
  assert.equal(ok.error, undefined);
  assert.deepEqual(ok.academicProfile.subjects, ["English", "Biology", "Quran"]);
  assert.equal(ok.academicProfile.grade, "Class 9");
  assert.equal(ok.academicProfile.source, "library");
  assert.equal(ok.academicProfile.curriculum, "Sindh Curriculum");
  assert.deepEqual(ok.request, { board: "Sindh (STBB / BSEK)", grade: "Class 9", subjects: ["Quran"] });
  assert.match(resolveLearnerCurriculum({ board: "sindh", medium: "English", subjectIds: ["a"] }, library).error, /group/);
  assert.match(resolveLearnerCurriculum({ board: "sindh", medium: "English", group: "General", subjectIds: ["b"] }, library).error, /isn't offered/);
  assert.match(resolveLearnerCurriculum({ board: "sindh", medium: "English", group: "General", subjectIds: [] }, library).error, /at least one subject/);
  assert.match(resolveLearnerCurriculum({ board: "sindh", medium: "French", group: "General", subjectIds: ["a"] }, library).error, /medium/);
  assert.match(resolveLearnerCurriculum({ board: "sindh", medium: "English" }, { ...library, grade: null }).error, /doesn't offer/);
  assert.match(resolveLearnerCurriculum({ board: "punjab", medium: "English" }, null).error, /board from the list/);
});

test("Other / not listed is saved as typed and sent for review", () => {
  const other = resolveLearnerCurriculum({ board: "other", medium: "English", otherBoard: "Cambridge (CAIE)", otherGrade: "Grade 8", otherSubjects: "Maths, Physics, Maths" }, null);
  assert.equal(other.academicProfile.grade, "Class 8");
  assert.equal(other.academicProfile.gradeCode, "class-8");
  assert.deepEqual(other.academicProfile.subjects, ["Maths", "Physics"]);
  assert.equal(other.academicProfile.source, "parent-provided-unverified");
  assert.deepEqual(other.request, { board: "Cambridge (CAIE)", grade: "Class 8", subjects: ["Maths", "Physics"] });
  assert.match(resolveLearnerCurriculum({ board: "other", medium: "English", otherBoard: "X", otherGrade: "1", otherSubjects: "a" }, null).error, /board or curriculum/);
});

test("older typed records are converted to the standard names once", () => {
  const changed = standardizeAcademicProfile({ board: "BSEK (Karachi Board)", curriculum: "Sindh Curriculum (parent-provided)", grade: "Grade Grade 7", subjects: ["Maths"] });
  assert.equal(changed.grade, "Class 7");
  assert.equal(changed.gradeCode, "class-7");
  assert.equal(changed.boardSlug, "sindh");
  assert.equal(changed.board, "Sindh (STBB / BSEK)");
  assert.equal(standardizeAcademicProfile(changed), null);
  const unknown = standardizeAcademicProfile({ board: "Cambridge", grade: "O Level" });
  assert.equal(unknown.boardSlug, null);
  assert.equal(unknown.grade, "O Level");
  assert.equal(standardizeAcademicProfile(unknown), null);
});
