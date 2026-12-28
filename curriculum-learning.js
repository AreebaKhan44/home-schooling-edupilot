// Chapter Learn notes, Practice quizzes, lesson plans and progress rules
// (curriculum Phases 3–6). Plain data and checks, so they can be tested alone.
const crypto = require("crypto");
const { jsonFromAi } = require("./curriculum-library");

const isUuid = (value) => /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(String(value || ""));
const text = (value, max) => {
  const result = String(value ?? "").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "").replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim();
  return result.length > max ? null : result;
};
const list = (value) => (Array.isArray(value) ? value : []);

/* ---------- Learn notes ---------- */

// { explanation, keyWords:[{term,meaning}], examples:[{problem,steps[],answer}], summary }
function normalizeLearnContent(input) {
  const value = input && typeof input === "object" ? input : {};
  const explanation = text(value.explanation, 5000);
  const summary = text(value.summary, 2000);
  if (!explanation) return { error: "Write the explanation." };
  if (!summary) return { error: "Write the summary." };
  const keyWords = list(value.keyWords).map((item) => ({ term: text(item?.term, 80), meaning: text(item?.meaning, 300) }))
    .filter((item) => item.term || item.meaning);
  if (keyWords.length > 20 || keyWords.some((item) => !item.term || !item.meaning)) return { error: "Each key word needs a word and its meaning (up to 20)." };
  const examples = list(value.examples).map((item) => ({
    problem: text(item?.problem, 800),
    steps: list(item?.steps).map((step) => text(step, 400)).filter((step) => step !== ""),
    answer: text(item?.answer, 400),
  })).filter((item) => item.problem || item.answer || item.steps.length);
  if (examples.length > 8 || examples.some((item) => !item.problem || item.steps.includes(null) || item.steps.length > 10 || item.answer === null)) {
    return { error: "Each worked example needs a question, up to 10 steps and an answer (up to 8 examples)." };
  }
  return { content: { explanation, keyWords, examples, summary } };
}

/* ---------- Practice quizzes ---------- */

// questions: [{ id, type: "choice"|"short", prompt, options[], answer (index) | answers[], hint, explanation, objectiveId }]
function normalizePracticeContent(input, objectiveIds = []) {
  const questions = list(input?.questions);
  if (!questions.length || questions.length > 25) return { error: "Add between 1 and 25 questions." };
  const out = [];
  for (const [index, raw] of questions.entries()) {
    const label = `Question ${index + 1}`;
    const type = raw?.type === "short" ? "short" : "choice";
    const prompt = text(raw?.prompt, 800);
    if (!prompt) return { error: `${label} needs a question.` };
    const hint = text(raw?.hint, 400);
    const explanation = text(raw?.explanation, 800);
    if (hint === null || explanation === null) return { error: `${label}: the hint or explanation is too long.` };
    const objectiveId = isUuid(raw?.objectiveId) && objectiveIds.includes(raw.objectiveId) ? raw.objectiveId : null;
    const question = { id: isUuid(raw?.id) ? raw.id : crypto.randomUUID(), type, prompt, hint, explanation, objectiveId };
    if (type === "choice") {
      const options = list(raw?.options).map((option) => text(option, 240)).filter((option) => option !== "");
      const answer = Number(raw?.answer);
      if (options.length < 2 || options.length > 6 || options.includes(null)) return { error: `${label} needs 2 to 6 choices.` };
      if (!Number.isInteger(answer) || answer < 0 || answer >= options.length) return { error: `${label}: choose which choice is correct.` };
      Object.assign(question, { options, answer });
    } else {
      const answers = list(raw?.answers ?? [raw?.answer]).map((item) => text(item, 160)).filter((item) => item);
      if (!answers.length || answers.length > 6) return { error: `${label} needs at least one accepted answer.` };
      question.answers = answers;
    }
    out.push(question);
  }
  return { content: { questions: out } };
}

// "3/4" → 0.75, "1,200" → 1200, "  2.50 " → 2.5; anything else → null.
function numberValue(value) {
  const cleaned = String(value ?? "").trim().replace(/,/g, "");
  const fraction = cleaned.match(/^(-?\d+(?:\.\d+)?)\s*\/\s*(-?\d+(?:\.\d+)?)$/);
  if (fraction) return Number(fraction[2]) === 0 ? null : Number(fraction[1]) / Number(fraction[2]);
  return /^-?\d+(?:\.\d+)?$/.test(cleaned) ? Number(cleaned) : null;
}

const plain = (value) => String(value ?? "").toLowerCase().normalize("NFKC").replace(/[\s.,;:!?'"()\-]/g, "");

function answerMatches(given, accepted) {
  const givenNumber = numberValue(given);
  return accepted.some((answer) => {
    const expected = numberValue(answer);
    if (givenNumber !== null && expected !== null) return Math.abs(givenNumber - expected) < 1e-9;
    return plain(given) !== "" && plain(given) === plain(answer);
  });
}

// answers: { [questionId]: index | text }. Returns the marking and a score per objective.
function markPractice(questions, answers = {}) {
  const results = questions.map((question) => {
    const given = answers?.[question.id];
    const correct = question.type === "choice"
      ? Number.isInteger(Number(given)) && given !== "" && given !== null && Number(given) === question.answer
      : answerMatches(given, question.answers || []);
    return { questionId: question.id, given: given ?? null, correct };
  });
  const byObjective = {};
  for (const [index, question] of questions.entries()) {
    if (!question.objectiveId) continue;
    byObjective[question.objectiveId] ||= { correct: 0, total: 0 };
    byObjective[question.objectiveId].total += 1;
    if (results[index].correct) byObjective[question.objectiveId].correct += 1;
  }
  const score = results.filter((result) => result.correct).length;
  return { results, score, total: questions.length, percent: questions.length ? Math.round((score / questions.length) * 100) : 0, byObjective };
}

const objectiveStatuses = ["met", "partly", "not_yet"];
function objectiveStatusFromScore(correct, total) {
  if (!total) return null;
  const ratio = correct / total;
  return ratio >= 0.8 ? "met" : ratio >= 0.5 ? "partly" : "not_yet";
}

// The learner's view of a quiz: no answers until it's marked.
function practiceForLearner(questions) {
  return questions.map(({ answer, answers, explanation, ...question }) => question);
}

/* ---------- Teacher notes ---------- */

function normalizeTeacherNote(input) {
  const title = text(input?.title, 120);
  const body = text(input?.body, 5000);
  if (!title) return { error: "Give the note a title." };
  if (!body || body.length < 20) return { error: "Write the note (at least 20 characters)." };
  return { content: { title, body } };
}

/* ---------- Chapter status (Phase 3 and 6) ---------- */

const chapterStatuses = ["not_started", "in_progress", "taught", "practised", "mastered"];
const chapterStatusLabels = {
  not_started: "Not started", in_progress: "In progress", taught: "Taught", practised: "Practised", mastered: "Mastered",
};

// progress: { openedAt, taughtAt, bestPercent, practiceCount }; objectives: [{status}]
function chapterStatus(progress = {}, objectives = []) {
  const met = objectives.filter((item) => item.status === "met").length;
  const allMet = objectives.length > 0 && met === objectives.length;
  if ((progress.bestPercent ?? -1) >= 80 && (allMet || !objectives.length || objectives.every((item) => item.status !== "not_yet"))) return "mastered";
  if (allMet) return "mastered";
  if (progress.practiceCount > 0) return "practised";
  if (progress.taughtAt) return "taught";
  if (progress.openedAt) return "in_progress";
  return "not_started";
}

/* ---------- AI prompts (no child names or personal details ever) ---------- */

function chapterContext(ctx) {
  return [
    `Board: ${ctx.board}`, `Class: ${ctx.grade}`, `Subject: ${ctx.subject}`, `Book: ${ctx.book}`,
    `Chapter ${ctx.chapterNumber}: ${ctx.chapterTitle}`,
    ctx.topics?.length ? `Topics: ${ctx.topics.join("; ")}` : "",
    ctx.objectives?.length ? `Learning objectives:\n${ctx.objectives.map((item) => `- [${item.id}] ${item.text}`).join("\n")}` : "",
    `Write in ${ctx.language || "English"}.`,
  ].filter(Boolean).join("\n");
}

const learnSystemPrompt = `You write short, original study notes for school children in Pakistan.
Never copy or quote textbook text; explain in your own words at the child's level.
Reply with JSON only: {"explanation": "...", "keyWords": [{"term": "...", "meaning": "..."}],
"examples": [{"problem": "...", "steps": ["..."], "answer": "..."}], "summary": "..."}.
explanation: 120-300 words in short paragraphs. 4-8 key words. 2-3 worked examples with clear steps
(for subjects without calculations, use short "how to answer" examples). summary: 3-5 sentences.`;

const practiceSystemPrompt = `You write original practice questions for school children in Pakistan.
Never copy textbook exercises. Reply with JSON only: {"questions": [{"type": "choice", "prompt": "...",
"options": ["...", "..."], "answer": 0, "hint": "...", "explanation": "...", "objectiveId": "..."},
{"type": "short", "prompt": "...", "answers": ["..."], "hint": "...", "explanation": "...", "objectiveId": "..."}]}.
Write 8 questions: about 6 multiple choice (4 options, "answer" is the index of the correct option) and 2 short-answer
questions whose answer is one word or one number. Give each a helpful hint that doesn't reveal the answer and a
one-sentence explanation. Put the id of the learning objective each question checks in objectiveId, or null.`;

function parseAiLearn(reply) {
  const data = jsonFromAi(reply);
  return data ? normalizeLearnContent(data) : { error: "The AI reply couldn't be read. Try again." };
}

function parseAiPractice(reply, objectiveIds = []) {
  const data = jsonFromAi(reply);
  if (!data) return { error: "The AI reply couldn't be read. Try again." };
  // Models sometimes reply with a bare array or another key ("practice", "items"); take the first list.
  const found = Array.isArray(data) ? data : Array.isArray(data.questions) ? data.questions : Object.values(data).find(Array.isArray);
  const questions = list(found).slice(0, 25).map((question) => {
    // An answer given as the option's text instead of its index.
    if (question && Array.isArray(question.options) && typeof question.answer === "string" && !/^\d+$/.test(question.answer.trim())) {
      const index = question.options.findIndex((option) => String(option).trim().toLowerCase() === question.answer.trim().toLowerCase());
      return index >= 0 ? { ...question, answer: index } : question;
    }
    return question;
  });
  // Drop any question the model got wrong rather than failing the whole set.
  const kept = questions.filter((question) => !normalizePracticeContent({ questions: [question] }, objectiveIds).error);
  return kept.length ? normalizePracticeContent({ questions: kept }, objectiveIds) : { error: "The AI didn't return usable questions. Try again." };
}

/* ---------- Lesson plans (Phase 4) ---------- */

const lessonTypes = ["live", "self_study", "home_activity", "revision", "test"];
const lessonTypeLabels = { live: "Live class", self_study: "Self-study", home_activity: "Home activity", revision: "Revision", test: "Test" };
const planStatuses = ["draft", "scheduled", "taught", "missed", "cancelled"];

function defaultSteps(minutes = 40) {
  const total = Math.max(10, Math.min(240, Number(minutes) || 40));
  const parts = [["Warm-up", 0.1, "A quick question or game to bring back what the learner already knows."],
    ["Teach", 0.3, "Explain the new idea with an example."],
    ["Practise together", 0.25, "Work through examples together; the learner explains each step."],
    ["Practise alone", 0.25, "The learner tries questions on their own."],
    ["Quick check", 0.1, "Two or three questions to see if the objectives were met."]];
  const steps = parts.map(([title, share, detail]) => ({ title, minutes: Math.max(1, Math.round(total * share)), detail }));
  steps[2].minutes += total - steps.reduce((sum, step) => sum + step.minutes, 0);
  return steps;
}

function isoOrNull(value) {
  if (value === null || value === undefined || value === "") return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? undefined : date.toISOString();
}

// A link typed without https:// gets it; anything else that isn't a web link gives undefined.
function materialUrl(value) {
  const typed = String(value || "").trim();
  if (!typed) return "";
  const url = /^http:\/\//i.test(typed) ? `https://${typed.slice(7)}` : /^[\w-]+(\.[\w-]+)+([/?#]\S*)?$/.test(typed) ? `https://${typed}` : typed;
  return /^https:\/\/[^\s]{3,500}$/.test(url) ? url : undefined;
}

// Returns { plan } or { error }. Only the title is needed here; the child is checked when the plan is shared.
// draft: an unfinished plan saved while someone is still typing. It needs nothing at all, and a value
// that isn't usable yet (half a date, half a link) is left out instead of stopping the save.
function normalizeLessonPlan(input, { draft = false } = {}) {
  const value = input && typeof input === "object" ? input : {};
  const fail = (message) => ({ error: message });
  const words = (raw, max) => text(draft ? String(raw ?? "").trim().slice(0, max) : raw, max);
  // An empty number is fine; undefined means it can't be used.
  const minutes = (raw, min) => {
    if (raw === undefined || raw === null || raw === "" || Number(raw) === 0) return null;
    const number = Number(raw);
    return Number.isInteger(number) && number >= min && number <= 240 ? number : draft ? null : undefined;
  };
  const title = words(value.title, 160);
  if (title === null) return fail("The title is too long.");
  if (!title && !draft) return fail("Give the lesson a title.");
  const durationMinutes = minutes(value.durationMinutes, 5);
  if (durationMinutes === undefined) return fail("The lesson should last 5 to 240 minutes, or leave the length empty.");
  const lessonType = lessonTypes.includes(value.lessonType) ? value.lessonType : null;
  if (value.lessonType && !lessonType) return fail("Choose the lesson type.");
  const chapterId = value.chapterId ? (isUuid(value.chapterId) ? value.chapterId : undefined) : null;
  const topicId = value.topicId ? (isUuid(value.topicId) ? value.topicId : undefined) : null;
  if (chapterId === undefined || topicId === undefined) return fail("Choose the chapter again.");
  const subjectId = value.subjectId ? (isUuid(value.subjectId) ? value.subjectId : undefined) : null;
  if (subjectId === undefined) return fail("Choose the subject again.");
  const subjectName = words(value.subjectName, 120);
  if (subjectName === null) return fail("The subject name is too long.");
  const objectiveIds = [...new Set(list(value.objectiveIds).map(String))];
  if (objectiveIds.length > 20 || objectiveIds.some((id) => !isUuid(id))) return fail("Choose up to 20 objectives.");
  const customObjectives = list(value.customObjectives).map((item) => words(item, 300)).filter((item) => item !== "");
  if (customObjectives.length > 10 || customObjectives.includes(null)) return fail("Add up to 10 of your own objectives.");
  const materials = [];
  for (const item of list(value.materials)) {
    const label = words(item?.label, 160);
    const typedUrl = String(item?.url || "").trim();
    const url = materialUrl(typedUrl);
    if (label === null) return fail("A material's name is too long.");
    if (url === undefined && !draft) return fail("A material's link must be a web address, for example https://example.com.");
    // A half-typed link stays as words, so nothing typed is lost and only real links can be opened.
    if (url === undefined) materials.push({ label: `${label} ${typedUrl}`.trim().slice(0, 160), url: "" });
    else if (label || url) materials.push({ label: label || url.slice(0, 160), url });
  }
  if (materials.length > 15) return fail("Add up to 15 materials.");
  const steps = list(value.steps).filter((item) => String(item?.title ?? "").trim() || String(item?.detail ?? "").trim())
    .map((item, index) => ({ title: words(item?.title, 120) === "" ? `Step ${index + 1}` : words(item?.title, 120), minutes: minutes(item?.minutes, 1), detail: words(item?.detail, 1500) }));
  if (steps.length > 15) return fail("Add up to 15 steps.");
  if (steps.some((item) => item.title === null || item.detail === null)) return fail("A step's name or details are too long.");
  if (steps.some((item) => item.minutes === undefined)) return fail("A step can last 1 to 240 minutes, or leave its minutes empty.");
  const support = { struggle: words(value.support?.struggle, 1500), challenge: words(value.support?.challenge, 1500) };
  if (support.struggle === null || support.challenge === null) return fail("The support notes are too long.");
  let homework = null;
  if (value.homework && (String(value.homework.title || "").trim() || String(value.homework.details || "").trim())) {
    const dueAt = isoOrNull(value.homework.dueAt);
    if (dueAt === undefined && !draft) return fail("Choose a valid due date for the homework, or leave it empty.");
    homework = { title: words(value.homework.title, 160), details: words(value.homework.details, 3000), dueAt: dueAt || null };
    if (homework.title === null || homework.details === null) return fail("The homework is too long.");
    homework.title ||= "Homework";
  }
  const checkContentId = value.checkContentId ? (isUuid(value.checkContentId) ? value.checkContentId : undefined) : null;
  if (checkContentId === undefined) return fail("Choose the Practice quiz again.");
  const parentTip = words(value.parentTip, 1500);
  const privateNotes = words(value.privateNotes, 3000);
  if (parentTip === null || privateNotes === null) return fail("The tip for parents or the private notes are too long.");
  const scheduledAt = isoOrNull(value.scheduledAt);
  if (scheduledAt === undefined && !draft) return fail("Choose a valid date and time.");
  const learnerIds = [...new Set(list(value.learnerIds).map(Number))];
  if (learnerIds.some((id) => !Number.isSafeInteger(id) || id < 1)) return fail("Choose the learners again.");
  if (learnerIds.length > 200) return fail("Choose up to 200 learners.");
  const batchId = value.batchId ? (isUuid(value.batchId) ? value.batchId : undefined) : null;
  const liveClassId = value.liveClassId ? (isUuid(value.liveClassId) ? value.liveClassId : undefined) : null;
  if (batchId === undefined || liveClassId === undefined) return fail("Choose the batch or live class again.");
  return {
    plan: {
      title, durationMinutes, lessonType, chapterId, topicId, subjectId, subjectName, objectiveIds, customObjectives, materials, steps,
      support, homework, checkContentId, parentTip, privateNotes, scheduledAt: scheduledAt || null, learnerIds, batchId, liveClassId,
      aiDrafted: value.aiDrafted === true,
      // Where the author stopped, and the file the draft is for. Kept on drafts only.
      resumeSection: draft && /^[a-z]{2,20}$/.test(value.resumeSection || "") ? value.resumeSection : "",
      materialId: draft && isUuid(value.materialId) ? value.materialId : null,
    },
  };
}

const lessonPlanSystemPrompt = `You help teachers and parents in Pakistan plan one lesson. Never copy textbook text.
Reply with JSON only: {"title": "...", "steps": [{"title": "...", "minutes": 5, "detail": "..."}],
"materials": [{"label": "..."}], "support": {"struggle": "...", "challenge": "..."},
"homework": {"title": "...", "details": "..."}, "parentTip": "..."}.
Use 4-6 steps (warm-up, teach, practise together, practise alone, quick check) whose minutes add up to the lesson length.
Each step's detail says exactly what the teacher and learner do. Keep everything practical, short and suitable for the class.`;

function lessonPlanContext(ctx) {
  return [
    `Lesson type: ${lessonTypeLabels[ctx.lessonType] || "Live class"}`, `Length: ${ctx.durationMinutes} minutes`,
    ctx.board ? `Board: ${ctx.board}` : "", ctx.grade ? `Class: ${ctx.grade}` : "", ctx.subject ? `Subject: ${ctx.subject}` : "",
    ctx.chapterTitle ? `Chapter: ${ctx.chapterTitle}` : "", ctx.topic ? `Topic: ${ctx.topic}` : "",
    ctx.objectives?.length ? `Objectives this lesson covers:\n${ctx.objectives.map((item) => `- ${item}`).join("\n")}` : "",
    ctx.learnerCount > 1 ? `Taught to a group of ${ctx.learnerCount} learners.` : "Taught to one learner.",
  ].filter(Boolean).join("\n");
}

function parseAiLessonPlan(reply, durationMinutes) {
  const data = jsonFromAi(reply);
  if (!data) return { error: "The AI reply couldn't be read. Try again." };
  const steps = list(data.steps).slice(0, 8).map((step) => ({
    title: text(step?.title, 120) || "Step", minutes: Math.max(1, Math.min(240, Math.round(Number(step?.minutes) || 5))), detail: text(step?.detail, 1500) || "",
  }));
  return {
    draft: {
      title: text(data.title, 160) || "",
      steps: steps.length ? steps : defaultSteps(durationMinutes),
      materials: list(data.materials).slice(0, 10).map((item) => ({ label: text(item?.label ?? item, 160) || "", url: "" })).filter((item) => item.label),
      support: { struggle: text(data.support?.struggle, 1500) || "", challenge: text(data.support?.challenge, 1500) || "" },
      homework: data.homework?.title ? { title: text(data.homework.title, 160) || "", details: text(data.homework.details, 3000) || "", dueAt: null } : null,
      parentTip: text(data.parentTip, 1500) || "",
    },
  };
}

// What a learner or parent may see of a plan: never the author's private notes or draft details.
function planForFamily(plan) {
  const { privateNotes, resumeSection, materialId, ...rest } = plan;
  return rest;
}

// A scheduled lesson not marked taught two hours after it should have ended.
function isMissed(plan, now = new Date()) {
  if (plan.status !== "scheduled" || !plan.scheduledAt) return false;
  const end = new Date(plan.scheduledAt).getTime() + (Number(plan.durationMinutes) || 0) * 60000;
  return now.getTime() > end + 2 * 3600000;
}

/* ---------- Reports (Phase 6) ---------- */

// Pakistan's school year: Term 1 Apr–Aug, Term 2 Sep–Dec, Term 3 Jan–Mar.
function reportPeriod(kind, dateText) {
  const date = /^\d{4}-\d{2}(-\d{2})?$/.test(String(dateText || "")) ? new Date(`${String(dateText).slice(0, 7)}-01T00:00:00Z`) : new Date();
  const year = date.getUTCFullYear();
  const month = date.getUTCMonth();
  if (kind === "term") {
    const [startMonth, endMonth, label] = month >= 3 && month <= 7 ? [3, 8, "Term 1"] : month >= 8 ? [8, 12, "Term 2"] : [0, 3, "Term 3"];
    const from = new Date(Date.UTC(year, startMonth, 1));
    const to = new Date(Date.UTC(year, endMonth, 1));
    return { from: from.toISOString(), to: to.toISOString(), label: `${label} ${year}` };
  }
  const from = new Date(Date.UTC(year, month, 1));
  const to = new Date(Date.UTC(year, month + 1, 1));
  return { from: from.toISOString(), to: to.toISOString(), label: from.toLocaleString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" }) };
}

module.exports = {
  isUuid,
  normalizeLearnContent,
  normalizePracticeContent,
  normalizeTeacherNote,
  numberValue,
  answerMatches,
  markPractice,
  practiceForLearner,
  objectiveStatuses,
  objectiveStatusFromScore,
  chapterStatuses,
  chapterStatusLabels,
  chapterStatus,
  chapterContext,
  learnSystemPrompt,
  practiceSystemPrompt,
  parseAiLearn,
  parseAiPractice,
  lessonTypes,
  lessonTypeLabels,
  planStatuses,
  defaultSteps,
  normalizeLessonPlan,
  lessonPlanSystemPrompt,
  lessonPlanContext,
  parseAiLessonPlan,
  planForFamily,
  isMissed,
  reportPeriod,
};
