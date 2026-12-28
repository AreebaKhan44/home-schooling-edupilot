const test = require("node:test");
const assert = require("node:assert/strict");
const {
  normalizeLearnContent, normalizePracticeContent, normalizeTeacherNote, numberValue, answerMatches, markPractice,
  practiceForLearner, objectiveStatusFromScore, chapterStatus, chapterContext, parseAiLearn, parseAiPractice,
  defaultSteps, normalizeLessonPlan, lessonPlanContext, parseAiLessonPlan, planForFamily, isMissed, reportPeriod,
} = require("../curriculum-learning");

const objectiveA = "11111111-1111-4111-8111-111111111111";
const objectiveB = "22222222-2222-4222-8222-222222222222";

test("Learn notes need an explanation and a summary, and well-formed key words and examples", () => {
  assert.equal(normalizeLearnContent({ summary: "s" }).error, "Write the explanation.");
  assert.equal(normalizeLearnContent({ explanation: "e" }).error, "Write the summary.");
  assert.match(normalizeLearnContent({ explanation: "e", summary: "s", keyWords: [{ term: "Sum" }] }).error, /key word/);
  assert.match(normalizeLearnContent({ explanation: "e", summary: "s", examples: [{ steps: ["a"], answer: "b" }] }).error, /worked example/);
  const ok = normalizeLearnContent({
    explanation: "  Adding   puts numbers together. ", summary: "Add.",
    keyWords: [{ term: "Sum", meaning: "The answer to an addition." }, { term: "", meaning: "" }],
    examples: [{ problem: "2 + 3", steps: ["Count on 3 from 2", ""], answer: "5" }],
  });
  assert.deepEqual(ok.content, {
    explanation: "Adding puts numbers together.", summary: "Add.",
    keyWords: [{ term: "Sum", meaning: "The answer to an addition." }],
    examples: [{ problem: "2 + 3", steps: ["Count on 3 from 2"], answer: "5" }],
  });
});

test("Practice quizzes check choices, accepted answers and objectives", () => {
  assert.match(normalizePracticeContent({ questions: [] }).error, /between 1 and 25/);
  assert.match(normalizePracticeContent({ questions: [{ prompt: "Q", options: ["a"], answer: 0 }] }).error, /2 to 6 choices/);
  assert.match(normalizePracticeContent({ questions: [{ prompt: "Q", options: ["a", "b"], answer: 2 }] }).error, /which choice/);
  assert.match(normalizePracticeContent({ questions: [{ type: "short", prompt: "Q" }] }).error, /accepted answer/);
  const { content } = normalizePracticeContent({
    questions: [
      { prompt: "2+2?", options: ["3", "4"], answer: 1, objectiveId: objectiveA },
      { type: "short", prompt: "Half of 1?", answers: ["1/2", "0.5"], objectiveId: "not-an-objective" },
    ],
  }, [objectiveA]);
  assert.equal(content.questions.length, 2);
  assert.equal(content.questions[0].objectiveId, objectiveA);
  assert.equal(content.questions[1].objectiveId, null);
  assert.ok(content.questions.every((question) => /^[0-9a-f-]{36}$/.test(question.id)));
});

test("Short answers accept numbers in any form and ignore case and punctuation", () => {
  assert.equal(numberValue("3/4"), 0.75);
  assert.equal(numberValue("1,200"), 1200);
  assert.equal(numberValue("1/0"), null);
  assert.equal(numberValue("five"), null);
  assert.ok(answerMatches("0.5", ["1/2"]));
  assert.ok(answerMatches(" Karachi. ", ["karachi"]));
  assert.ok(!answerMatches("", [""]));
  assert.ok(!answerMatches("Lahore", ["Karachi"]));
});

test("Marking scores each question and each objective, and the learner never sees answers first", () => {
  const questions = [
    { id: "q1", type: "choice", prompt: "a", options: ["x", "y"], answer: 1, objectiveId: objectiveA, explanation: "e" },
    { id: "q2", type: "short", prompt: "b", answers: ["4"], objectiveId: objectiveA },
    { id: "q3", type: "choice", prompt: "c", options: ["x", "y"], answer: 0, objectiveId: objectiveB },
  ];
  const marked = markPractice(questions, { q1: 1, q2: "four", q3: "" });
  assert.deepEqual(marked.results.map((result) => result.correct), [true, false, false]);
  assert.equal(marked.score, 1);
  assert.equal(marked.percent, 33);
  assert.deepEqual(marked.byObjective, { [objectiveA]: { correct: 1, total: 2 }, [objectiveB]: { correct: 0, total: 1 } });
  const shown = practiceForLearner(questions);
  assert.ok(shown.every((question) => !("answer" in question) && !("answers" in question) && !("explanation" in question)));
  assert.equal(objectiveStatusFromScore(4, 5), "met");
  assert.equal(objectiveStatusFromScore(1, 2), "partly");
  assert.equal(objectiveStatusFromScore(1, 3), "not_yet");
  assert.equal(objectiveStatusFromScore(0, 0), null);
});

test("Chapter status moves from not started to mastered", () => {
  assert.equal(chapterStatus({}, []), "not_started");
  assert.equal(chapterStatus({ openedAt: "x" }, []), "in_progress");
  assert.equal(chapterStatus({ openedAt: "x", taughtAt: "y" }, [{ status: null }]), "taught");
  assert.equal(chapterStatus({ practiceCount: 1, bestPercent: 60 }, [{ status: "partly" }]), "practised");
  assert.equal(chapterStatus({ practiceCount: 2, bestPercent: 85 }, [{ status: "partly" }]), "mastered");
  assert.equal(chapterStatus({ practiceCount: 2, bestPercent: 85 }, [{ status: "not_yet" }]), "practised");
  assert.equal(chapterStatus({ taughtAt: "y" }, [{ status: "met" }, { status: "met" }]), "mastered");
});

test("Teacher notes need a title and a real body", () => {
  assert.equal(normalizeTeacherNote({ body: "x".repeat(30) }).error, "Give the note a title.");
  assert.match(normalizeTeacherNote({ title: "Tip", body: "short" }).error, /at least 20/);
  assert.deepEqual(normalizeTeacherNote({ title: "Tip", body: "Use beads to show tens and ones." }).content, { title: "Tip", body: "Use beads to show tens and ones." });
});

test("AI prompts carry only the chapter, and bad AI questions are dropped", () => {
  const ctx = chapterContext({ board: "Sindh", grade: "Class 3", subject: "Maths", book: "Maths 3", chapterNumber: 2, chapterTitle: "Addition", objectives: [{ id: objectiveA, text: "Add 2-digit numbers" }] });
  assert.match(ctx, /Chapter 2: Addition/);
  assert.match(ctx, new RegExp(objectiveA));
  assert.ok(parseAiLearn("not json").error);
  assert.deepEqual(parseAiLearn('```json\n{"explanation":"E","summary":"S"}\n```').content, { explanation: "E", keyWords: [], examples: [], summary: "S" });
  const parsed = parseAiPractice(JSON.stringify({ questions: [{ prompt: "ok", options: ["a", "b"], answer: 0 }, { prompt: "bad", options: ["a"], answer: 0 }] }));
  assert.equal(parsed.content.questions.length, 1);
  assert.ok(parseAiPractice('{"questions":[{"prompt":"bad"}]}').error);
  // Other reply shapes: a bare array, another key, and the answer written as the option's text.
  assert.equal(parseAiPractice('[{"prompt":"q","options":["a","b"],"answer":1}]').content.questions[0].answer, 1);
  assert.equal(parseAiPractice('{"practice":[{"prompt":"q","options":["Ten","Twelve"],"answer":"twelve"}]}').content.questions[0].answer, 1);
});

test("Default steps add up to the lesson length", () => {
  for (const minutes of [10, 35, 40, 90]) {
    assert.equal(defaultSteps(minutes).reduce((sum, step) => sum + step.minutes, 0), minutes);
  }
});

test("Lesson plans are checked field by field", () => {
  const base = { title: "Adding tens", lessonType: "live", durationMinutes: 40 };
  assert.equal(normalizeLessonPlan({ ...base, title: "" }).error, "Give the lesson a title.");
  assert.match(normalizeLessonPlan({ ...base, durationMinutes: 300 }).error, /5 to 240/);
  assert.equal(normalizeLessonPlan({ ...base, lessonType: "party" }).error, "Choose the lesson type.");
  assert.equal(normalizeLessonPlan({ ...base, chapterId: "nope" }).error, "Choose the chapter again.");
  assert.match(normalizeLessonPlan({ ...base, materials: [{ label: "Video", url: "javascript:alert(1)" }] }).error, /web address/);
  assert.match(normalizeLessonPlan({ ...base, steps: [{ title: "Teach", minutes: 300 }] }).error, /1 to 240 minutes/);
  assert.equal(normalizeLessonPlan({ ...base, scheduledAt: "soon" }).error, "Choose a valid date and time.");
  assert.equal(normalizeLessonPlan({ ...base, learnerIds: ["x"] }).error, "Choose the learners again.");
  const { plan } = normalizeLessonPlan({
    ...base, objectiveIds: [objectiveA, objectiveA], learnerIds: ["5", 5], scheduledAt: "2026-12-23T10:00:00+05:00",
    steps: [{ title: "Teach", minutes: "10", detail: "" }], homework: { title: "Sheet", details: "" }, aiDrafted: "yes",
  });
  assert.deepEqual(plan.objectiveIds, [objectiveA]);
  assert.deepEqual(plan.learnerIds, [5]);
  assert.equal(plan.scheduledAt, "2026-12-23T05:00:00.000Z");
  assert.equal(plan.steps[0].minutes, 10);
  assert.equal(plan.homework.dueAt, null);
  assert.equal(plan.aiDrafted, false);
});

test("Lesson-plan AI context has no names; drafts fall back to default steps", () => {
  const ctx = lessonPlanContext({ lessonType: "revision", durationMinutes: 30, subject: "Science", objectives: ["Name the planets"], learnerCount: 3 });
  assert.match(ctx, /Revision/);
  assert.match(ctx, /group of 3/);
  const draft = parseAiLessonPlan('{"title":"Planets","materials":["Ball"],"homework":{"title":"Draw"}}', 30).draft;
  assert.equal(draft.steps.reduce((sum, step) => sum + step.minutes, 0), 30);
  assert.deepEqual(draft.materials, [{ label: "Ball", url: "" }]);
  assert.equal(draft.homework.title, "Draw");
  assert.deepEqual(Object.keys(planForFamily({ title: "t", privateNotes: "secret" })), ["title"]);
});

test("Missed lessons and report periods", () => {
  const plan = { status: "scheduled", scheduledAt: "2026-12-22T05:00:00Z", durationMinutes: 60 };
  assert.ok(!isMissed(plan, new Date("2026-12-22T07:59:00Z")));
  assert.ok(isMissed(plan, new Date("2026-12-22T08:01:00Z")));
  assert.ok(!isMissed({ ...plan, status: "taught" }, new Date("2027-01-01")));
  assert.deepEqual(reportPeriod("month", "2026-12-05"), { from: "2026-12-01T00:00:00.000Z", to: "2027-01-01T00:00:00.000Z", label: "December 2026" });
  assert.equal(reportPeriod("term", "2026-05").label, "Term 1 2026");
  assert.equal(reportPeriod("term", "2026-10").label, "Term 2 2026");
  assert.equal(reportPeriod("term", "2027-02").to, "2027-04-01T00:00:00.000Z");
});

test("lesson plan: only the title is needed, and half-filled rows are kept", () => {
  const { plan } = normalizeLessonPlan({ title: "Fractions" });
  assert.equal(plan.durationMinutes, null);
  assert.equal(plan.lessonType, null);
  assert.equal(plan.scheduledAt, null);
  assert.deepEqual(plan.steps, []);
  const half = normalizeLessonPlan({
    title: "Fractions", steps: [{ title: "Teach", minutes: "" }, { title: "", detail: "Cut an apple" }, { title: "", minutes: 5 }],
    materials: [{ label: "", url: "example.com/sheet" }, { label: "Clip", url: "http://example.com" }], homework: { title: "", details: "Page 4" },
  }).plan;
  assert.deepEqual(half.steps, [{ title: "Teach", minutes: null, detail: "" }, { title: "Step 2", minutes: null, detail: "Cut an apple" }]);
  assert.deepEqual(half.materials, [{ label: "https://example.com/sheet", url: "https://example.com/sheet" }, { label: "Clip", url: "https://example.com" }]);
  assert.equal(half.homework.title, "Homework");
});

test("lesson plan draft: an unfinished form always saves and never keeps an unsafe link", () => {
  assert.equal(normalizeLessonPlan({}, { draft: true }).plan.title, "");
  const { plan, error } = normalizeLessonPlan({
    durationMinutes: 3, scheduledAt: "someday", steps: [{ title: "Teach", minutes: 999 }], materials: [{ label: "Clip", url: "javascript:alert(1)" }],
    homework: { details: "Page 4", dueAt: "soon" }, resumeSection: "steps", materialId: objectiveA,
  }, { draft: true });
  assert.equal(error, undefined);
  assert.equal(plan.durationMinutes, null);
  assert.equal(plan.scheduledAt, null);
  assert.equal(plan.steps[0].minutes, null);
  assert.deepEqual(plan.materials, [{ label: "Clip javascript:alert(1)", url: "" }]);
  assert.equal(plan.homework.dueAt, null);
  assert.equal(plan.resumeSection, "steps");
  assert.equal(normalizeLessonPlan({ title: "A", resumeSection: "steps", materialId: objectiveA }).plan.resumeSection, "");
  const family = planForFamily({ title: "A", privateNotes: "x", resumeSection: "steps", materialId: objectiveA });
  assert.deepEqual(family, { title: "A" });
});
