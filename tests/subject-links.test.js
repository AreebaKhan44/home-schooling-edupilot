const test = require("node:test");
const assert = require("node:assert/strict");
const {
  subjectKey, matchLibrarySubjects, linkAcademicSubjects, linkSubjectByHand, resolveLearnerCurriculum,
} = require("../curriculum-library");

// Sindh Class 5 as the library lists it.
const classFive = [
  { id: "s-sindhi", name: "Sindhi", groups: [] },
  { id: "s-science", name: "General Science", groups: [] },
  { id: "s-re", name: "Religious Education", groups: [] },
  { id: "s-maths", name: "Mathematics", groups: [] },
  { id: "s-social", name: "Social Studies", groups: [] },
  { id: "s-isl", name: "Islamiyat", groups: [] },
  { id: "s-english", name: "English", groups: [] },
  { id: "s-urdu", name: "Urdu", groups: [] },
];
const typedProfile = {
  board: "Sindh (STBB / BSEK)", boardSlug: "sindh", grade: "Class 5", gradeCode: "class-5",
  subjects: ["English", "Urdu", "Maths", "General Science", "Social Studies", "Islamiat", "Quran"],
  source: "parent-provided-unverified",
};

test("subject names: spelling variants find the same library subject", () => {
  assert.equal(subjectKey("Islamiat"), subjectKey("Islamiyat"));
  assert.equal(subjectKey(" maths "), subjectKey("Mathematics"));
  const { matched, unmatched } = matchLibrarySubjects(["Maths", "Mathematics", "Quran", "quran"], classFive);
  assert.deepEqual(matched, ["s-maths"]);
  assert.deepEqual(unmatched, ["Quran"]);
});

test("backfill: typed subjects are linked and keep the family's names", () => {
  const linked = linkAcademicSubjects(typedProfile, classFive);
  assert.equal(linked.source, "library");
  assert.deepEqual(linked.subjectIds, ["s-english", "s-urdu", "s-maths", "s-science", "s-social", "s-isl"]);
  assert.deepEqual(linked.subjects, ["English", "Urdu", "Maths", "General Science", "Social Studies", "Islamiat", "Quran"]);
  assert.deepEqual(linked.extraSubjects, ["Quran"]);
  assert.equal(linked.medium, "English");
  // subjects[i] belongs to subjectIds[i].
  assert.equal(linked.subjects[linked.subjectIds.indexOf("s-isl")], "Islamiat");
  // Running it again changes nothing.
  assert.equal(linkAcademicSubjects(linked, classFive), null);
});

test("backfill: a typed duplicate of a linked subject is dropped", () => {
  const profile = {
    boardSlug: "sindh", gradeCode: "class-5", source: "library", medium: "English", group: "",
    subjectIds: ["s-isl", "s-english"], subjects: ["Islamiyat", "English", "Islamiat"], extraSubjects: ["Islamiat"],
  };
  const linked = linkAcademicSubjects(profile, classFive);
  assert.deepEqual(linked.subjectIds, ["s-isl", "s-english"]);
  assert.deepEqual(linked.subjects, ["Islamiyat", "English"]);
  assert.deepEqual(linked.extraSubjects, []);
});

test("backfill: boards outside the library and profiles with nothing to link are left alone", () => {
  assert.equal(linkAcademicSubjects({ board: "Cambridge", boardSlug: null, subjects: ["Physics"] }, classFive), null);
  assert.equal(linkAcademicSubjects({ ...typedProfile, subjects: ["Quran", "Art"] }, classFive), null);
});

test("link by hand: a typed subject is linked to the chosen library subject", () => {
  const start = linkAcademicSubjects(typedProfile, classFive);
  const done = linkSubjectByHand(start, "Quran", "s-re", classFive);
  assert.equal(done.subject.name, "Religious Education");
  assert.deepEqual(done.academicProfile.subjectIds.at(-1), "s-re");
  assert.equal(done.academicProfile.subjects[done.academicProfile.subjectIds.length - 1], "Quran");
  assert.deepEqual(done.academicProfile.extraSubjects, []);

  assert.match(linkSubjectByHand(start, "Quran", "not-a-subject", classFive).error, /library subjects/);
  assert.match(linkSubjectByHand(start, "Art", "s-re", classFive).error, /isn't waiting/);
  assert.match(linkSubjectByHand({ boardSlug: null, subjects: ["Art"] }, "Art", "s-re", classFive).error, /aren't in the library/);
});

test("saving a child: typed 'not listed' names that are library subjects get linked", () => {
  const library = { board: { slug: "sindh", name: "Sindh (STBB / BSEK)", shortName: "Sindh" }, grade: { code: "class-5", groups: [] }, subjects: classFive };
  const saved = resolveLearnerCurriculum({ board: "sindh", grade: "class-5", medium: "English", subjectIds: ["s-english"], extraSubjects: "Islamiat, Maths, Quran" }, library);
  assert.deepEqual(saved.academicProfile.subjectIds, ["s-english", "s-isl", "s-maths"]);
  assert.deepEqual(saved.academicProfile.extraSubjects, ["Quran"]);
  assert.deepEqual(saved.request.subjects, ["Quran"]);
});
