const test = require("node:test");
const assert = require("node:assert/strict");
const {
  dayValue, addDaysTo, daysBetween, mondayOf, normalizeProfile, normalizePermissionChange, normalizePlan, normalizeGoal,
  suggestPace, normalizeLog, normalizeWork, normalizePortfolio, levelFromPercent, normalizeOfflineCheck, pickQuestions,
  normalizeHelp, reportRange, setTeacherSubjects, teacherSubjectChanges,
} = require("../home-teaching");

const uuid = "3f2a1b4c-5d6e-4f70-8a9b-0c1d2e3f4a5b";

test("dates: valid days only, and week maths", () => {
  assert.equal(dayValue("2026-12-23"), "2026-12-23");
  assert.equal(dayValue("2026-02-30"), null);
  assert.equal(dayValue("23/12/2026"), null);
  assert.equal(dayValue(""), "");
  assert.equal(addDaysTo("2026-12-30", 3), "2027-01-02");
  assert.equal(daysBetween("2026-12-01", "2026-12-31"), 30);
  assert.equal(mondayOf("2026-12-23"), "2026-12-21");
  assert.equal(mondayOf("2026-12-27"), "2026-12-21");
  assert.equal(mondayOf("2026-12-21"), "2026-12-21");
});

test("profile: keeps known choices and checks who teaches each subject", () => {
  const ok = normalizeProfile({
    teachingOn: true, startDate: "2026-09-01", schoolDays: ["fri", "mon", "mon"], hoursPerDay: "3.3",
    learningStyle: "hands_on", accommodations: ["frequent_breaks"],
    subjectTeachers: [{ subject: "Maths", who: "parent" }, { subject: "Urdu", who: "family", name: "Grandmother" }, { subject: "", who: "x" }],
  });
  assert.deepEqual(ok.value.schoolDays, ["mon", "fri"]);
  assert.equal(ok.value.hoursPerDay, 3.5);
  assert.equal(ok.value.subjectTeachers.length, 2);
  assert.equal(ok.value.teachingOn, true);
  assert.match(normalizeProfile({ schoolDays: ["funday"] }).error, /school days/);
  assert.match(normalizeProfile({ subjectTeachers: [{ subject: "Art", who: "family" }] }).error, /family member/);
  assert.match(normalizeProfile({ subjectTeachers: [{ subject: "Art", who: "teacher" }] }).error, /teacher/);
  assert.match(normalizeProfile({ learningStyle: "telepathy" }).error, /learns best/);
});

test("permissions: known keys, boolean allowed, leaderboard needs a name", () => {
  assert.deepEqual(normalizePermissionChange({ key: "aiTutor", allowed: false }).value, { key: "aiTutor", allowed: false, displayName: "" });
  assert.equal(normalizePermissionChange({ key: "lessonPlans", allowed: false }).value.key, "lessonPlans");
  assert.ok(normalizePermissionChange({ key: "camera", allowed: true }).error);
  assert.ok(normalizePermissionChange({ key: "aiTutor", allowed: "no" }).error);
  assert.ok(normalizePermissionChange({ key: "leaderboard", allowed: true, displayName: "A" }).error);
  assert.equal(normalizePermissionChange({ key: "leaderboard", allowed: true, displayName: "Ali" }).value.displayName, "Ali");
});

test("plan and goal: term length and fields", () => {
  assert.ok(normalizePlan({ title: "Term 1", startDate: "2026-09-01", endDate: "2026-12-20" }).value);
  assert.match(normalizePlan({ title: "Term 1", startDate: "2026-09-01", endDate: "2026-09-03" }).error, /one week/);
  assert.match(normalizePlan({ title: "", startDate: "2026-09-01", endDate: "2026-12-20" }).error, /name/);
  assert.deepEqual(normalizePlan({ status: "archived" }, { partial: true }).value, { status: "archived" });
  assert.ok(normalizePlan({ sharedWith: [0] }, { partial: true }).error);
  assert.equal(normalizeGoal({ subjectName: "Maths", title: "Fractions", targetDate: "" }).value.targetDate, null);
  assert.ok(normalizeGoal({ subjectName: "Maths", title: "Fractions", status: "done" }).error);
  assert.ok(normalizeGoal({ subjectName: "Maths", title: "Fractions", chapterId: "x" }).error);
});

test("suggestPace: spreads chapters, adds revision when below level, finishes early when above", () => {
  const chapters = [1, 2, 3, 4].map((number) => ({ id: `c${number}`, number, title: `Ch ${number}` }));
  const at = suggestPace({ startDate: "2026-09-07", endDate: "2026-10-04", subjects: [{ subjectId: "s", subjectName: "Maths", level: "at", chapters }] });
  assert.equal(at.weeks, 4);
  assert.deepEqual(at.goals.map((goal) => goal.week), [1, 2, 3, 4]);
  assert.equal(at.goals[0].targetDate, "2026-09-13");
  assert.equal(at.goals[3].targetDate, "2026-10-04");
  const below = suggestPace({ startDate: "2026-09-07", endDate: "2026-10-04", subjects: [{ subjectId: "s", subjectName: "Maths", level: "below", chapters }] });
  assert.equal(below.goals[0].kind, "revision");
  assert.ok(below.goals.filter((goal) => goal.kind === "chapter").every((goal) => goal.week >= 2));
  assert.equal(below.notes.length, 1);
  const above = suggestPace({ startDate: "2026-09-07", endDate: "2026-11-15", subjects: [{ subjectId: "s", subjectName: "Maths", level: "above", chapters }] });
  assert.ok(Math.max(...above.goals.map((goal) => goal.week)) < above.weeks);
  assert.deepEqual(suggestPace({ startDate: "2026-09-07", endDate: "2026-10-04", subjects: [{ subjectName: "Art", chapters: [] }] }).goals, []);
});

test("teaching log: done needs minutes, skipped does not", () => {
  const done = normalizeLog({ learnerId: 5, day: "2026-12-23", subjectName: "Maths", title: "Fractions", minutes: 40 });
  assert.equal(done.value.status, "done");
  assert.equal(done.value.minutes, 40);
  assert.ok(normalizeLog({ learnerId: 5, day: "2026-12-23", subjectName: "Maths", title: "Fractions", minutes: 0 }).error);
  assert.equal(normalizeLog({ learnerId: 5, day: "2026-12-23", subjectName: "Maths", title: "Fractions", status: "skipped" }).value.minutes, 0);
  assert.ok(normalizeLog({ learnerId: 5, day: "2026-12-23", subjectName: "Maths", title: "Fractions", minutes: 5, planId: "nope" }).error);
  assert.ok(normalizeLog({ learnerId: 5, day: "", subjectName: "Maths", title: "x", minutes: 5 }).error);
});

test("work: future due date, marks and children", () => {
  const now = Date.parse("2026-12-23T10:00:00Z");
  const ok = normalizeWork({ title: "Worksheet", dueAt: "2026-12-25T12:00:00Z", learnerIds: [5, 5, 6] }, now);
  assert.deepEqual(ok.value.learnerIds, [5, 6]);
  assert.equal(ok.value.maxScore, 10);
  assert.match(normalizeWork({ title: "Worksheet", dueAt: "2026-12-22T12:00:00Z", learnerIds: [5] }, now).error, /future/);
  assert.ok(normalizeWork({ title: "Worksheet", dueAt: "2026-12-25T12:00:00Z", learnerIds: [] }, now).error);
  assert.ok(normalizeWork({ title: "Worksheet", dueAt: "2026-12-25T12:00:00Z", learnerIds: [5], maxScore: 0 }, now).error);
  assert.ok(normalizeWork({ title: "Worksheet", dueAt: "2026-12-25T12:00:00Z", learnerIds: [5], goalId: "x" }, now).error);
});

test("portfolio: files, rating and partial edits", () => {
  const ok = normalizePortfolio({ title: "Model", entryDate: "2026-12-20", materialIds: [uuid, uuid], rating: "excellent" });
  assert.deepEqual(ok.value.materialIds, [uuid]);
  assert.ok(normalizePortfolio({ title: "Model", entryDate: "2026-12-20", rating: "amazing" }).error);
  assert.ok(normalizePortfolio({ title: "Model", entryDate: "2026-12-20", materialIds: ["x"] }).error);
  assert.deepEqual(normalizePortfolio({ rating: "" }, { partial: true }).value, { rating: null });
});

test("starting checks: level from the score, or chosen", () => {
  assert.equal(levelFromPercent(80), "above");
  assert.equal(levelFromPercent(50), "at");
  assert.equal(levelFromPercent(49), "below");
  assert.equal(levelFromPercent(Number.NaN), null);
  assert.equal(normalizeOfflineCheck({ learnerId: 5, subjectName: "Maths", score: 9, total: 10, checkedOn: "2026-12-20" }).value.level, "above");
  assert.equal(normalizeOfflineCheck({ learnerId: 5, subjectName: "Maths", level: "below", checkedOn: "2026-12-20" }).value.score, null);
  assert.ok(normalizeOfflineCheck({ learnerId: 5, subjectName: "Maths", score: 11, total: 10, checkedOn: "2026-12-20" }).error);
  assert.match(normalizeOfflineCheck({ learnerId: 5, subjectName: "Maths", checkedOn: "2026-12-20" }).error, /level/);
});

test("pickQuestions takes questions in turn from each chapter", () => {
  assert.deepEqual(pickQuestions([["a1", "a2", "a3"], ["b1"], []], 4), ["a1", "b1", "a2", "a3"]);
  assert.deepEqual(pickQuestions([["a1"]], 5), ["a1"]);
});

test("help requests: topic, details and target", () => {
  const ok = normalizeHelp({ topic: "plan_review", details: "Please look at my plan.", planId: uuid });
  assert.equal(ok.value.target, "admin");
  assert.ok(normalizeHelp({ topic: "plan_review", details: "short" }).error);
  assert.ok(normalizeHelp({ topic: "nope", details: "Please look at my plan." }).error);
  assert.ok(normalizeHelp({ topic: "other", details: "Please look at my plan.", target: "teacher" }).error);
});

test("a parent chooses a teacher's subjects; unticked ones go back to the parent", () => {
  const before = [{ subject: "Maths", who: "teacher", name: "", teacherId: 7 }, { subject: "Urdu", who: "family", name: "Dada", teacherId: null }, { subject: "Science", who: "teacher", name: "", teacherId: 9 }];
  const { value } = setTeacherSubjects(before, 7, ["science", "Coding", " coding ", ""]);
  assert.deepEqual(value.map((row) => [row.subject, row.who, row.teacherId]), [["Maths", "parent", null], ["Urdu", "family", null], ["Science", "teacher", 7], ["Coding", "teacher", 7]]);
  assert.deepEqual(teacherSubjectChanges(before, value), [{ teacherId: 7, added: ["Science", "Coding"], ended: ["Maths"] }, { teacherId: 9, added: [], ended: ["Science"] }]);
  assert.deepEqual(teacherSubjectChanges(value, value), []);
  assert.deepEqual(setTeacherSubjects(null, 7, null).value, []);
  assert.ok(setTeacherSubjects([], 7, Array.from({ length: 31 }, (_, index) => `S${index}`)).error);
});

test("report ranges", () => {
  assert.deepEqual(reportRange("week", "2026-12-23"), { start: "2026-12-21", end: "2026-12-27", label: "Week" });
  assert.ok(reportRange("term", "2026-12-23").error);
  assert.equal(reportRange("term", "2026-12-23", { title: "Term 1", startDate: "2026-09-01", endDate: "2026-12-31" }).label, "Term 1");
  assert.deepEqual(reportRange("year", "2026-12-23"), { start: "2025-12-24", end: "2026-12-23", label: "Last 12 months" });
});
