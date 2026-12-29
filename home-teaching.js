"use strict";

// Teach my children (parent as teacher): checks for what parents save, and the
// small calculations the Teach screens need. No database access here.

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const isUuid = (value) => typeof value === "string" && UUID.test(value);
const DAY = /^\d{4}-\d{2}-\d{2}$/;

function text(value, max) {
  if (value === undefined || value === null) return "";
  if (typeof value !== "string" && typeof value !== "number") return null;
  const out = String(value).replace(/\s+/g, " ").trim();
  return out.length > max ? null : out;
}

function longText(value, max) {
  if (value === undefined || value === null) return "";
  if (typeof value !== "string") return null;
  const out = value.replace(/\r\n/g, "\n").trim();
  return out.length > max ? null : out;
}

function dayValue(value) {
  if (value === undefined || value === null || value === "") return "";
  if (typeof value !== "string" || !DAY.test(value)) return null;
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value ? null : value;
}

const list = (value) => (Array.isArray(value) ? value : []);

/* ---------- home-school profile ---------- */

const schoolDays = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];
const learningStyles = {
  visual: "Pictures and diagrams",
  listening: "Listening and talking",
  reading_writing: "Reading and writing",
  hands_on: "Hands-on activities",
  mixed: "A mix",
};
const accommodations = {
  extra_time: "Extra time",
  shorter_tasks: "Shorter tasks",
  read_aloud: "Questions read aloud",
  frequent_breaks: "Frequent breaks",
  large_print: "Large print",
  quiet_space: "Quiet space",
};
const teacherKinds = ["parent", "family", "teacher"];

function normalizeProfile(input) {
  const value = input && typeof input === "object" ? input : {};
  const fail = (error) => ({ error });
  const startDate = dayValue(value.startDate);
  if (startDate === null) return fail("Choose a valid start date.");
  const days = [...new Set(list(value.schoolDays).map(String))];
  if (days.some((day) => !schoolDays.includes(day))) return fail("Choose the school days again.");
  let hoursPerDay = null;
  if (value.hoursPerDay !== undefined && value.hoursPerDay !== null && value.hoursPerDay !== "") {
    hoursPerDay = Number(value.hoursPerDay);
    if (!Number.isFinite(hoursPerDay) || hoursPerDay < 0.5 || hoursPerDay > 12) return fail("Hours a day should be between 0.5 and 12.");
    hoursPerDay = Math.round(hoursPerDay * 2) / 2;
  }
  const subjectLevels = [];
  for (const row of list(value.subjectLevels)) {
    const subject = text(row?.subject, 120);
    const level = text(row?.level, 40);
    if (subject === null || level === null) return fail("A subject or class level is too long.");
    if (subject && level) subjectLevels.push({ subject, level });
  }
  if (subjectLevels.length > 30) return fail("Add up to 30 subject levels.");
  const learningStyle = value.learningStyle ? String(value.learningStyle) : "";
  if (learningStyle && !learningStyles[learningStyle]) return fail("Choose how your child learns best again.");
  const needs = longText(value.needs, 1500);
  if (needs === null) return fail("The learning needs note is too long (1,500 characters).");
  const chosen = [...new Set(list(value.accommodations).map(String))];
  if (chosen.some((key) => !accommodations[key])) return fail("Choose the support options again.");
  const otherSupport = text(value.otherSupport, 200);
  if (otherSupport === null) return fail("The other support note is too long (200 characters).");
  const subjectTeachers = [];
  for (const row of list(value.subjectTeachers)) {
    const subject = text(row?.subject, 120);
    const who = String(row?.who || "");
    const name = text(row?.name, 80);
    if (subject === null || name === null) return fail("A subject or name is too long.");
    if (!subject) continue;
    if (!teacherKinds.includes(who)) return fail(`Choose who teaches ${subject}.`);
    const teacherId = who === "teacher" ? Number(row?.teacherId) : null;
    if (who === "teacher" && (!Number.isSafeInteger(teacherId) || teacherId < 1)) return fail(`Choose the teacher for ${subject}.`);
    if (who === "family" && !name) return fail(`Write which family member teaches ${subject}.`);
    subjectTeachers.push({ subject, who, name: who === "family" ? name : "", teacherId });
  }
  if (subjectTeachers.length > 30) return fail("Add up to 30 subjects.");
  return {
    value: {
      teachingOn: value.teachingOn === true,
      startDate: startDate || null,
      schoolDays: schoolDays.filter((day) => days.includes(day)),
      hoursPerDay,
      subjectLevels,
      learningStyle,
      needs,
      accommodations: Object.keys(accommodations).filter((key) => chosen.includes(key)),
      otherSupport,
      subjectTeachers,
    },
  };
}

/* ---------- permissions ---------- */

// Columns in home_school_permissions. The leaderboard uses the existing consent record.
const permissionColumns = { aiTutor: "ai_tutor", teacherMessaging: "teacher_messaging", liveRecording: "live_recording", lessonPlans: "lesson_plans" };
const permissionKeys = [...Object.keys(permissionColumns), "leaderboard"];
const permissionLabels = {
  aiTutor: "AI tutor",
  teacherMessaging: "Messages with teachers",
  liveRecording: "Live-class recordings",
  lessonPlans: "Making lesson plans",
  leaderboard: "Leaderboard",
};

function normalizePermissionChange(input) {
  const key = String(input?.key || "");
  if (!permissionKeys.includes(key)) return { error: "Choose a permission." };
  if (typeof input?.allowed !== "boolean") return { error: "Choose allow or not allow." };
  let displayName = "";
  if (key === "leaderboard" && input.allowed) {
    displayName = text(input.displayName, 40);
    if (!displayName || displayName.length < 2) return { error: "Write the name to show on the leaderboard (2 to 40 characters)." };
  }
  return { value: { key, allowed: input.allowed, displayName } };
}

/* ---------- learning plan and goals ---------- */

const goalStatuses = ["not_started", "in_progress", "achieved"];
const MAX_TERM_DAYS = 400;

function daysBetween(start, end) {
  return Math.round((Date.parse(`${end}T00:00:00Z`) - Date.parse(`${start}T00:00:00Z`)) / 86400000);
}

function addDaysTo(day, days) {
  return new Date(Date.parse(`${day}T00:00:00Z`) + days * 86400000).toISOString().slice(0, 10);
}

function normalizePlan(input, { partial = false } = {}) {
  const value = input && typeof input === "object" ? input : {};
  const out = {};
  if (!partial || value.title !== undefined) {
    const title = text(value.title, 120);
    if (!title) return { error: "Give the plan a name, for example \"Term 1 2026\"." };
    out.title = title;
  }
  if (!partial || value.startDate !== undefined || value.endDate !== undefined) {
    const startDate = dayValue(value.startDate);
    const endDate = dayValue(value.endDate);
    if (!startDate || !endDate) return { error: "Choose the term's start and end dates." };
    const length = daysBetween(startDate, endDate);
    if (length < 6) return { error: "The term should be at least one week long." };
    if (length > MAX_TERM_DAYS) return { error: "The term can be up to about 13 months long." };
    out.startDate = startDate;
    out.endDate = endDate;
  }
  if (value.status !== undefined) {
    if (!["active", "archived"].includes(value.status)) return { error: "Choose the plan status again." };
    out.status = value.status;
  }
  if (value.sharedWith !== undefined) {
    const ids = [...new Set(list(value.sharedWith).map(Number))];
    if (ids.length > 20 || ids.some((id) => !Number.isSafeInteger(id) || id < 1)) return { error: "Choose the teachers again." };
    out.sharedWith = ids;
  }
  return { value: out };
}

function normalizeGoal(input, { partial = false } = {}) {
  const value = input && typeof input === "object" ? input : {};
  const out = {};
  if (!partial || value.subjectName !== undefined) {
    const subjectName = text(value.subjectName, 120);
    if (!subjectName) return { error: "Choose the subject." };
    out.subjectName = subjectName;
  }
  if (!partial || value.title !== undefined) {
    const title = text(value.title, 200);
    if (!title) return { error: "Write the goal." };
    out.title = title;
  }
  if (value.subjectId !== undefined) {
    if (value.subjectId && !isUuid(value.subjectId)) return { error: "Choose the subject again." };
    out.subjectId = value.subjectId || null;
  }
  if (value.chapterId !== undefined) {
    if (value.chapterId && !isUuid(value.chapterId)) return { error: "Choose the chapter again." };
    out.chapterId = value.chapterId || null;
  }
  if (value.objectiveIds !== undefined) {
    const ids = [...new Set(list(value.objectiveIds).map(String))];
    if (ids.length > 20 || ids.some((id) => !isUuid(id))) return { error: "Choose up to 20 objectives." };
    out.objectiveIds = ids;
  }
  if (value.targetDate !== undefined) {
    const targetDate = dayValue(value.targetDate);
    if (targetDate === null) return { error: "Choose a valid target date." };
    out.targetDate = targetDate || null;
  }
  if (value.status !== undefined) {
    if (!goalStatuses.includes(value.status)) return { error: "Choose the goal status again." };
    out.status = value.status;
  }
  if (value.notes !== undefined) {
    const notes = longText(value.notes, 1500);
    if (notes === null) return { error: "The goal notes are too long (1,500 characters)." };
    out.notes = notes;
  }
  return { value: out };
}

// Spreads each subject's chapters across the term's weeks.
// subjects: [{ subjectId, subjectName, level: "below"|"at"|"above"|null, chapters: [{ id, number, title }] }]
function suggestPace({ startDate, endDate, subjects }) {
  const weeks = Math.max(1, Math.ceil((daysBetween(startDate, endDate) + 1) / 7));
  const weekEnd = (week) => {
    const day = addDaysTo(startDate, week * 7 - 1);
    return day > endDate ? endDate : day;
  };
  const goals = [];
  const notes = [];
  for (const subject of subjects) {
    const chapters = list(subject.chapters);
    if (!chapters.length) continue;
    let firstWeek = 1;
    let span = weeks;
    if (subject.level === "below" && weeks > 1) {
      goals.push({
        subjectId: subject.subjectId, subjectName: subject.subjectName, chapterId: null,
        title: `Revise the basics of ${subject.subjectName}`, week: 1, targetDate: weekEnd(1), kind: "revision",
      });
      firstWeek = 2;
      span = weeks - 1;
      notes.push(`${subject.subjectName}: the starting check was below class level, so week 1 is revision.`);
    } else if (subject.level === "above") {
      span = Math.max(1, Math.round(weeks * 0.8));
      notes.push(`${subject.subjectName}: the starting check was above class level, so the chapters finish early and leave time for extension work.`);
    }
    chapters.forEach((chapter, index) => {
      const week = firstWeek + Math.floor((index * span) / chapters.length);
      goals.push({
        subjectId: subject.subjectId, subjectName: subject.subjectName, chapterId: chapter.id,
        title: `Chapter ${chapter.number}: ${chapter.title}`, week, targetDate: weekEnd(week), kind: "chapter",
      });
    });
  }
  goals.sort((a, b) => a.week - b.week || a.subjectName.localeCompare(b.subjectName));
  return { weeks, goals, notes };
}

/* ---------- teaching log (timetable "done / skipped", "Log activity") ---------- */

function normalizeLog(input) {
  const value = input && typeof input === "object" ? input : {};
  const learnerId = Number(value.learnerId);
  if (!Number.isSafeInteger(learnerId) || learnerId < 1) return { error: "Choose the child." };
  const day = dayValue(value.day);
  if (!day) return { error: "Choose the day." };
  const status = value.status === "skipped" ? "skipped" : "done";
  const subjectName = text(value.subjectName, 120);
  if (!subjectName) return { error: "Choose the subject." };
  const title = text(value.title, 160);
  if (!title) return { error: "Write what was done." };
  const minutes = status === "skipped" ? 0 : Number(value.minutes);
  if (status === "done" && (!Number.isInteger(minutes) || minutes < 1 || minutes > 600)) return { error: "Time spent should be 1 to 600 minutes." };
  const planId = value.planId ? (isUuid(value.planId) ? value.planId : undefined) : null;
  const goalId = value.goalId ? (isUuid(value.goalId) ? value.goalId : undefined) : null;
  if (planId === undefined || goalId === undefined) return { error: "Choose the lesson or goal again." };
  const note = longText(value.note, 1000);
  if (note === null) return { error: "The note is too long (1,000 characters)." };
  return { value: { learnerId, day, status, subjectName, title, minutes, planId, goalId, note } };
}

/* ---------- assigned work ---------- */

function normalizeWork(input, now = Date.now()) {
  const value = input && typeof input === "object" ? input : {};
  const title = text(value.title, 180);
  if (!title) return { error: "Give the work a title." };
  const description = longText(value.description, 4000);
  if (description === null) return { error: "The instructions are too long (4,000 characters)." };
  const dueAt = new Date(value.dueAt);
  if (Number.isNaN(dueAt.getTime()) || dueAt.getTime() <= now) return { error: "Choose a due date in the future." };
  if (dueAt.getTime() > now + 366 * 86400000) return { error: "The due date can be up to a year away." };
  const maxScore = value.maxScore === undefined || value.maxScore === "" ? 10 : Number(value.maxScore);
  if (!Number.isInteger(maxScore) || maxScore < 1 || maxScore > 1000) return { error: "Marks out of should be 1 to 1000." };
  const learnerIds = [...new Set(list(value.learnerIds).map(Number))];
  if (!learnerIds.length || learnerIds.length > 20 || learnerIds.some((id) => !Number.isSafeInteger(id) || id < 1)) return { error: "Choose at least one child." };
  const subjectName = text(value.subjectName, 120);
  if (subjectName === null) return { error: "The subject name is too long." };
  const goalId = value.goalId ? (isUuid(value.goalId) ? value.goalId : undefined) : null;
  if (goalId === undefined) return { error: "Choose the goal again." };
  return { value: { title, description, dueAt: dueAt.toISOString(), maxScore, learnerIds, subjectName, goalId } };
}

/* ---------- portfolio ---------- */

const ratings = { needs_work: "Needs more work", good: "Good", excellent: "Excellent" };

function normalizePortfolio(input, { partial = false } = {}) {
  const value = input && typeof input === "object" ? input : {};
  const out = {};
  if (!partial || value.title !== undefined) {
    const title = text(value.title, 160);
    if (!title) return { error: "Give the entry a title." };
    out.title = title;
  }
  if (!partial || value.subjectName !== undefined) {
    const subjectName = text(value.subjectName, 120);
    if (subjectName === null) return { error: "The subject name is too long." };
    out.subjectName = subjectName;
  }
  if (!partial || value.entryDate !== undefined) {
    const entryDate = dayValue(value.entryDate);
    if (!entryDate) return { error: "Choose the date." };
    out.entryDate = entryDate;
  }
  if (value.goalId !== undefined) {
    if (value.goalId && !isUuid(value.goalId)) return { error: "Choose the goal again." };
    out.goalId = value.goalId || null;
  }
  if (value.note !== undefined) {
    const note = longText(value.note, 2000);
    if (note === null) return { error: "The note is too long (2,000 characters)." };
    out.note = note;
  }
  if (value.materialIds !== undefined) {
    const ids = [...new Set(list(value.materialIds).map(String))];
    if (ids.length > 10 || ids.some((id) => !isUuid(id))) return { error: "Attach up to 10 files." };
    out.materialIds = ids;
  }
  if (value.rating !== undefined) {
    if (value.rating && !ratings[value.rating]) return { error: "Choose the rating again." };
    out.rating = value.rating || null;
  }
  if (value.parentComment !== undefined) {
    const parentComment = longText(value.parentComment, 1500);
    if (parentComment === null) return { error: "The comment is too long (1,500 characters)." };
    out.parentComment = parentComment;
  }
  return { value: out };
}

/* ---------- starting check ---------- */

const levels = { below: "Below class level", at: "At class level", above: "Above class level" };

function levelFromPercent(percent) {
  if (!Number.isFinite(percent)) return null;
  return percent >= 80 ? "above" : percent >= 50 ? "at" : "below";
}

function normalizeOfflineCheck(input) {
  const value = input && typeof input === "object" ? input : {};
  const learnerId = Number(value.learnerId);
  if (!Number.isSafeInteger(learnerId) || learnerId < 1) return { error: "Choose the child." };
  const subjectName = text(value.subjectName, 120);
  if (!subjectName) return { error: "Choose the subject." };
  let score = null;
  let total = null;
  if (value.total !== undefined && value.total !== null && value.total !== "") {
    score = Number(value.score);
    total = Number(value.total);
    if (!Number.isInteger(total) || total < 1 || total > 1000 || !Number.isInteger(score) || score < 0 || score > total) {
      return { error: "The score should be a whole number between 0 and the total." };
    }
  }
  const level = value.level ? String(value.level) : total ? levelFromPercent(Math.round((score / total) * 100)) : "";
  if (!levels[level]) return { error: "Choose the starting level." };
  const note = longText(value.note, 1000);
  if (note === null) return { error: "The note is too long (1,000 characters)." };
  const checkedOn = dayValue(value.checkedOn);
  if (!checkedOn) return { error: "Choose the date of the check." };
  return { value: { learnerId, subjectName, score, total, level, note, checkedOn } };
}

// Picks up to `count` questions across chapters, taking them in turn from each chapter.
function pickQuestions(pools, count) {
  const queues = pools.map((questions) => [...questions]).filter((queue) => queue.length);
  const picked = [];
  while (picked.length < count && queues.some((queue) => queue.length)) {
    for (const queue of queues) {
      if (picked.length >= count) break;
      const next = queue.shift();
      if (next) picked.push(next);
    }
  }
  return picked;
}

/* ---------- help requests ---------- */

const helpTopics = {
  plan_review: "Review my learning plan",
  subject_help: "Help with a subject",
  assessment: "Checking my child's level",
  resources: "Books and materials",
  other: "Something else",
};

function normalizeHelp(input) {
  const value = input && typeof input === "object" ? input : {};
  const topic = String(value.topic || "");
  if (!helpTopics[topic]) return { error: "Choose what you need help with." };
  const details = longText(value.details, 2000);
  if (!details || details.length < 10) return { error: "Describe what you need (at least 10 characters)." };
  const learnerId = value.learnerId ? Number(value.learnerId) : null;
  if (learnerId !== null && (!Number.isSafeInteger(learnerId) || learnerId < 1)) return { error: "Choose the child again." };
  const target = value.target === "teacher" ? "teacher" : "admin";
  const teacherId = target === "teacher" ? Number(value.teacherId) : null;
  if (target === "teacher" && (!Number.isSafeInteger(teacherId) || teacherId < 1)) return { error: "Choose the teacher." };
  const planId = value.planId ? (isUuid(value.planId) ? value.planId : undefined) : null;
  if (planId === undefined) return { error: "Choose the plan again." };
  const reportPeriod = value.reportPeriod ? String(value.reportPeriod) : "";
  if (reportPeriod && !reportPeriods.includes(reportPeriod)) return { error: "Choose the report again." };
  return { value: { topic, details, learnerId, target, teacherId, planId, reportPeriod } };
}

/* ---------- reports ---------- */

const reportPeriods = ["week", "term", "year"];

// Monday of the week containing `day` (YYYY-MM-DD).
function mondayOf(day) {
  const date = new Date(`${day}T00:00:00Z`);
  return addDaysTo(day, -((date.getUTCDay() + 6) % 7));
}

// The date range a report covers. `plan` is the learning plan whose term contains the day, if any.
function reportRange(period, day, plan = null) {
  if (period === "week") {
    const start = mondayOf(day);
    return { start, end: addDaysTo(start, 6), label: "Week" };
  }
  if (period === "term") {
    if (!plan) return { error: "Make a learning plan with term dates first. The term report covers the plan's term." };
    return { start: plan.startDate, end: plan.endDate, label: plan.title };
  }
  return { start: addDaysTo(day, -364), end: day, label: "Last 12 months" };
}

// Gives a connected teacher exactly these subjects of a child ("who teaches each subject" in the home-school
// profile). A subject they no longer teach goes back to the parent. keyOf matches different spellings of a subject.
function setTeacherSubjects(current, teacherId, subjects, keyOf = (name) => String(name).toLowerCase()) {
  const wanted = new Map();
  for (const raw of list(subjects)) {
    const subject = text(raw, 120);
    if (subject === null) return { error: "A subject name is too long." };
    if (subject && !wanted.has(keyOf(subject))) wanted.set(keyOf(subject), subject);
  }
  const rows = list(current).map((row) => {
    if (wanted.delete(keyOf(row.subject))) return { subject: row.subject, who: "teacher", name: "", teacherId };
    const theirs = row.who === "teacher" && Number(row.teacherId) === teacherId;
    return theirs ? { subject: row.subject, who: "parent", name: "", teacherId: null } : row;
  });
  for (const subject of wanted.values()) rows.push({ subject, who: "teacher", name: "", teacherId });
  if (rows.length > 30) return { error: "Add up to 30 subjects." };
  return { value: rows };
}

// Which teachers gained or lost subjects between two "who teaches" lists: [{ teacherId, added, ended }].
function teacherSubjectChanges(before, after, keyOf = (name) => String(name).toLowerCase()) {
  const byTeacher = (rows) => {
    const found = new Map();
    for (const row of list(rows).filter((item) => item.who === "teacher")) {
      const id = Number(row.teacherId);
      if (!found.has(id)) found.set(id, new Map());
      found.get(id).set(keyOf(row.subject), row.subject);
    }
    return found;
  };
  const [old, now] = [byTeacher(before), byTeacher(after)];
  const missing = (from, other) => [...(from || new Map())].filter(([key]) => !other?.has(key)).map(([, subject]) => subject);
  return [...new Set([...old.keys(), ...now.keys()])]
    .map((teacherId) => ({ teacherId, added: missing(now.get(teacherId), old.get(teacherId)), ended: missing(old.get(teacherId), now.get(teacherId)) }))
    .filter((item) => item.added.length || item.ended.length);
}

module.exports = {
  setTeacherSubjects, teacherSubjectChanges,
  isUuid,
  dayValue,
  addDaysTo,
  daysBetween,
  mondayOf,
  schoolDays,
  learningStyles,
  accommodations,
  normalizeProfile,
  permissionColumns,
  permissionKeys,
  permissionLabels,
  normalizePermissionChange,
  goalStatuses,
  normalizePlan,
  normalizeGoal,
  suggestPace,
  normalizeLog,
  normalizeWork,
  ratings,
  normalizePortfolio,
  levels,
  levelFromPercent,
  normalizeOfflineCheck,
  pickQuestions,
  helpTopics,
  normalizeHelp,
  reportPeriods,
  reportRange,
};
