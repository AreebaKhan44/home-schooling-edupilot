const test = require("node:test");
const assert = require("node:assert/strict");
const { checkLibraryFile, stable, libraryFileFormat } = require("../curriculum-transfer");

const ids = {
  subject: "11111111-1111-4111-8111-111111111111",
  book: "22222222-2222-4222-8222-222222222222",
  chapter: "33333333-3333-4333-8333-333333333333",
  topic: "44444444-4444-4444-8444-444444444444",
  objective: "55555555-5555-4555-8555-555555555555",
  learn: "66666666-6666-4666-8666-666666666666",
  practice: "77777777-7777-4777-8777-777777777777",
  plan: "88888888-8888-4888-8888-888888888888",
  question: "99999999-9999-4999-8999-999999999999",
};

function sampleFile() {
  return {
    format: libraryFileFormat,
    version: 1,
    exportedAt: "2026-12-23T10:00:00.000Z",
    boards: [{ slug: "sindh", grades: [{ code: "class-5", groups: [] }, { code: "class-9", groups: ["Science", "Arts"] }] }],
    subjects: [{ id: ids.subject, board: "sindh", grade: "class-5", name: "Mathematics", groups: [], sortOrder: 1, status: "approved", source: "seed" }],
    books: [{ id: ids.book, subjectId: ids.subject, medium: "English", title: "Mathematics 5", edition: "2024", officialUrl: "https://example.org/math5", sourceLabel: "STBB", status: "approved", source: "stbb" }],
    chapters: [{ id: ids.chapter, bookId: ids.book, number: 1, title: "Fractions", status: "draft", source: "manual" }],
    topics: [{ id: ids.topic, chapterId: ids.chapter, number: 1, title: "Adding fractions", status: "draft", source: "manual" }],
    objectives: [{ id: ids.objective, chapterId: ids.chapter, topicId: ids.topic, code: "M5.1", text: "Add fractions with like denominators.", status: "draft", source: "manual" }],
    content: [
      { id: ids.learn, chapterId: ids.chapter, kind: "learn", status: "approved", source: "ai", reviewNote: "", reviewedAt: "2026-12-20T08:00:00.000Z",
        content: { explanation: "A fraction is part of a whole.", keyWords: [], examples: [], summary: "Fractions show parts." } },
      { id: ids.practice, chapterId: ids.chapter, kind: "practice", status: "draft", source: "manual", reviewNote: "", reviewedAt: null,
        content: { questions: [{ id: ids.question, type: "choice", prompt: "1/4 + 1/4 = ?", options: ["1/2", "2/8"], answer: 0, hint: "", explanation: "", objectiveId: ids.objective }] } },
    ],
    samplePlans: [{
      id: ids.plan, title: "Adding fractions", lessonType: "live", durationMinutes: 40, chapterId: ids.chapter, topicId: ids.topic,
      subjectName: "Mathematics", objectiveIds: [ids.objective], checkContentId: ids.practice, privateNotes: "", aiDrafted: false,
      details: { customObjectives: [], materials: [], steps: [{ title: "Warm-up", minutes: 5, detail: "Count halves." }], support: { struggle: "", challenge: "" }, homework: null, parentTip: "" },
    }],
  };
}

test("a well-formed library file is accepted with every item", () => {
  const { library, problems, problemCount } = checkLibraryFile(sampleFile());
  assert.equal(problemCount, 0);
  assert.deepEqual(problems, []);
  assert.equal(library.boards[0].grades.length, 2);
  assert.deepEqual(library.boards[0].grades[1].groups, ["Science", "Arts"]);
  for (const kind of ["subjects", "books", "chapters", "topics", "objectives", "samplePlans"]) assert.equal(library[kind].length, 1, kind);
  assert.equal(library.content.length, 2);
  assert.equal(library.content[1].content.questions[0].objectiveId, ids.objective);
  assert.equal(library.samplePlans[0].checkContentId, ids.practice);
  assert.equal(library.samplePlans[0].details.steps[0].title, "Warm-up");
});

test("files that aren't a library export are refused", () => {
  assert.equal(checkLibraryFile(null).library, null);
  assert.match(checkLibraryFile({ format: "other" }).problems[0].message, /isn't a curriculum library file/);
  assert.match(checkLibraryFile({ ...sampleFile(), version: 2 }).problems[0].message, /different version/);
});

test("broken references, duplicate ids and bad values are reported and block the import", () => {
  const file = sampleFile();
  file.books[0].subjectId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
  file.topics.push({ ...file.topics[0] });
  file.subjects.push({ ...file.subjects[0], id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", grade: "class-12" });
  file.subjects[0].status = "published";
  const { library, problems, problemCount } = checkLibraryFile(file);
  assert.equal(library, null);
  const text = problems.map((problem) => `${problem.where}: ${problem.message}`).join("\n");
  assert.match(text, /Book 1.*subject isn't in the file/);
  assert.match(text, /Topic 2.*appears twice/);
  assert.match(text, /Subject 2.*board and grade/);
  assert.match(text, /Subject 1.*draft or approved/);
  assert.ok(problemCount >= 4);
});

test("a book link must be https and plans must only refer to items in the file", () => {
  const file = sampleFile();
  file.books[0].officialUrl = "http://example.org/math5";
  assert.match(checkLibraryFile(file).problems.map((problem) => problem.message).join(" "), /link/);
  const second = sampleFile();
  second.content = second.content.slice(0, 1);
  const { problems } = checkLibraryFile(second);
  assert.match(problems[0].where, /Sample plan 1/);
  assert.match(problems[0].message, /isn't in the file/);
});

test("Learn and Practice content goes through the same checks as the editor", () => {
  const file = sampleFile();
  file.content[0].content.explanation = "";
  file.content[1].content.questions[0].options = ["only one"];
  const messages = checkLibraryFile(file).problems.map((problem) => problem.message);
  assert.ok(messages.includes("Write the explanation."));
  assert.ok(messages.some((message) => /2 to 6 choices/.test(message)));
});

test("problem lists are capped but the full count is kept", () => {
  const file = sampleFile();
  file.chapters = Array.from({ length: 80 }, () => ({ id: "not-a-uuid", bookId: ids.book, number: 1, title: "x" }));
  const { problems, problemCount } = checkLibraryFile(file);
  assert.equal(problems.length, 50);
  assert.ok(problemCount >= 80);
});

test("stable comparison ignores key order and treats dates as ISO text", () => {
  assert.equal(stable({ b: 1, a: [1, { y: 2, x: null }] }), stable({ a: [1, { x: null, y: 2 }], b: 1 }));
  assert.equal(stable(new Date("2026-12-20T08:00:00.000Z")), stable("2026-12-20T08:00:00.000Z"));
  assert.notEqual(stable({ a: 1 }), stable({ a: "1" }));
});
