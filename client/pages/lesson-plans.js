// Curriculum Phase 4: lesson plans.
//   lesson-plans      week, all plans, sample plans; academy plans for admins
//   lesson-plan       one plan: details, Start lesson (teaching mode), Mark as taught
//   lesson-plan-edit  create or edit: learners, chapter, objectives, start blank / copy / AI draft. Drafts save themselves.
// Students plan for themselves (My lessons) unless their parent turned it off.
// Server: /api/lesson-plans* in curriculum-learning-routes.js. Styles: lp-* in client/styles/learning.css.
import { icon, escapeHtml } from "../utils.js";
import { currentApiUserId } from "../session.js";
import { epBadge, epEmptyState, epLoadingState, epPage, epRecord, epStat, epNotice, epAvatar } from "../components/ui-kit.js";
import { loadCurriculumOptions, curriculumOptions } from "../components/curriculum-picker.js";
import {
  api, toast, currentRoute, role, isEducator, lessonTypeLabels, lessonTypeLabel, lengthText, planBadge, planStatus, objectiveInfo,
  planStatusInfo, dayKey, weekStart, parseDay, addDays, formatWhen, formatDay, localInputValue, openPlan, openPlanEditor, openChapter, errorCard,
} from "../components/learning-common.js";
import { registerDownload, downloadButton, block, chart, tally } from "../components/document-download.js";

export const lessonPlanRoutes = new Set(["lesson-plans", "lesson-plan", "lesson-plan-edit"]);

const titles = {
  "lesson-plans": ["Lesson plans", "PLAN · SCHEDULE · TEACH · TRACK"],
  "lesson-plan": ["Lesson plan", "STEPS · HOMEWORK · RESULTS"],
  "lesson-plan-edit": ["Plan a lesson", "LEARNERS · CHAPTER · OBJECTIVES · STEPS"],
};

const studentTitles = {
  "lesson-plans": ["My lessons", "PLANNED BY YOU, YOUR PARENTS AND TEACHERS"],
  "lesson-plan-edit": ["Plan a lesson", "TITLE · SUBJECT · STEPS"],
};

const state = {
  tab: null,
  week: null,
  filterStatus: "",
  filterLearner: "",
  list: null,
  plan: null,
  marking: false,
  revisionOffered: false,
  scheduling: false,
  teach: null,
  edit: null,
  canPlan: true,
};

function shell(route, content) {
  const [title, subtitle] = (role() === "student" && studentTitles[route]) || titles[route];
  document.querySelector("#app").innerHTML = window.appShared.renderShell(epPage(`<div class="lh-page lp-page">${content}</div>`), title, subtitle);
}

const isStudent = () => role() === "student";
// Plans made by admins and the Super Admin are samples for teachers and parents to copy.
const makesSamples = () => ["admin", "system"].includes(role());
const canAuthor = () => ["teacher", "tutor", "parent", "student", "admin", "system"].includes(role()) && state.canPlan;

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

const chapterLine = (plan) => (plan.chapter
  ? `${plan.chapter.subject.name} · ${plan.chapter.grade.label} · Ch ${plan.chapter.number}: ${plan.chapter.title}`
  : plan.subjectName || "No subject chosen");
const kindLine = (plan) => [lessonTypeLabel(plan.lessonType), lengthText(plan.durationMinutes)].filter(Boolean).join(" · ");
const stepsTotal = (plan) => plan.steps.reduce((sum, step) => sum + (step.minutes || 0), 0);
const stepsHeading = (plan) => ["Steps", lengthText(stepsTotal(plan))].filter(Boolean).join(" · ");

/* ================= Download ================= */

const statusText = (plan) => (plan.isSample ? "Sample" : planStatus(plan)[0]);

function planBlocks(plan) {
  const homework = plan.homework;
  return [
    ...block.section("Objectives", block.list([...plan.objectives.map((item) => [item.code, item.text].filter(Boolean).join(" · ")), ...plan.customObjectives])),
    ...block.section(stepsHeading(plan),
      block.list(plan.steps.map((step) => `${step.title}${step.minutes ? ` (${step.minutes} min)` : ""}${step.detail ? `\n${step.detail}` : ""}`), true)),
    ...block.section("Support", block.text(plan.support.struggle, "If they struggle"), block.text(plan.support.challenge, "To stretch them")),
    ...block.section("Materials", block.list(plan.materials.map((item) => [item.label, item.url].filter(Boolean).join(": ")))),
    ...block.section("Homework", homework ? block.text(homework.details || homework.title, homework.details ? homework.title : "") : null),
    ...block.section("Tip for parents", block.text(plan.parentTip)),
  ];
}

function outcomeBlocks(plan) {
  if (plan.status !== "taught" || !plan.outcome) return [];
  if (plan.outcome.selfMarked) return block.section("How the lesson went", block.text(`${plan.author.name} marked this lesson as done.`));
  return block.section("How the lesson went",
    block.text(plan.outcome.result === "well" ? "Went well" : "Needs another lesson"),
    block.text(plan.outcome.parentNote, "Note for parents"),
    block.table(["Learner", "Attendance", ...(plan.objectives.length ? ["Objective", "Result"] : [])], plan.learners.flatMap((learner) => {
      const absent = learner.attendance === "absent";
      const who = [learner.name, absent ? "Absent" : "Present"];
      if (!plan.objectives.length || absent) return [who];
      return plan.objectives.map((objective) => [...who, objective.text, objectiveInfo[learner.results[objective.id]]?.[0] || "Not marked"]);
    })));
}

// The same plan for the lesson template: a PDF, Word file or web page with a place for every part.
function planLesson(plan) {
  const when = !plan.isSample && plan.scheduledAt ? new Date(plan.scheduledAt) : null;
  const taught = plan.status === "taught" && plan.outcome && !plan.outcome.selfMarked;
  const present = taught ? plan.learners.filter((learner) => learner.attendance !== "absent") : [];
  const resultsOf = (status) => plan.objectives.flatMap((objective) => {
    const names = present.filter((learner) => learner.results[objective.id] === status).map((learner) => learner.name);
    return names.length ? [`${objective.text} (${names.join(", ")})`] : [];
  });
  return {
    title: plan.title,
    kind: lessonTypeLabel(plan.lessonType),
    duration: plan.durationMinutes ? `${plan.durationMinutes} minutes` : "",
    facts: [
      ["Class", plan.chapter?.grade.label],
      ["Subject", plan.chapter?.subject.name || plan.subjectName],
      ["Chapter", plan.chapter ? `${plan.chapter.number}: ${plan.chapter.title}` : ""],
      ["Date", when ? when.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric" }) : ""],
      ["Time", when ? formatWhen(plan.scheduledAt, { withDay: false }) : ""],
      ["Status", statusText(plan)],
      ["Learners", plan.learners.map((learner) => learner.name).join(", ")],
      ["Planned by", plan.author.name || "EduPilot"],
    ],
    objectives: [...plan.objectives.map((item) => [item.code, item.text].filter(Boolean).join(" · ")), ...plan.customObjectives],
    resources: plan.materials.map((item) => [item.label, item.url].filter(Boolean).join(": ")),
    steps: plan.steps,
    struggle: plan.support.struggle,
    challenge: plan.support.challenge,
    homework: plan.homework ? [plan.homework.title, plan.homework.details].filter(Boolean).join("\n") : "",
    tip: plan.parentTip,
    success: taught ? [plan.outcome.result === "well" ? "The lesson went well" : "", ...resultsOf("met")] : [],
    challenges: taught ? [...resultsOf("partly").map((text) => `Partly: ${text}`), ...resultsOf("not_yet").map((text) => `Not yet: ${text}`),
      ...plan.learners.filter((learner) => learner.attendance === "absent").map((learner) => `${learner.name} was absent`)] : [],
    forward: taught ? [plan.outcome.result === "well" ? "" : "Needs another lesson", plan.outcome.parentNote] : [],
  };
}
// The parts of a plan that the template already shows.
const inLesson = (blocks) => blocks.map((item) => ({ ...item, inLesson: true }));

function planDocument(plan, { includePrivate = false } = {}) {
  return {
    title: plan.title,
    subtitle: `Lesson plan · ${kindLine(plan)}`,
    fileName: `Lesson plan - ${plan.title}`,
    meta: [
      ["Chapter", chapterLine(plan)],
      ["When", plan.isSample ? "" : formatWhen(plan.scheduledAt)],
      ["Learners", plan.learners.map((learner) => learner.name).join(", ")],
      ["Planned by", plan.author.name || "EduPilot"],
      ["Status", statusText(plan)],
    ],
    lessons: [planLesson(plan)],
    blocks: [...inLesson(planBlocks(plan)), ...outcomeBlocks(plan), ...(includePrivate ? block.section("Private notes", block.text(plan.privateNotes)) : [])],
  };
}

// id: a plan on the list; without it, the open plan.
const buildPlan = ({ id, includePrivate }) => planDocument(id ? state.list.plans.find((plan) => plan.id === id) : state.plan.plan, { includePrivate });
buildPlan.hasPrivate = () => Boolean(currentRoute() === "lesson-plan" && state.plan?.mine && state.plan.plan.privateNotes);
registerDownload("lesson-plan", buildPlan);

const weekPlans = (plans, start) => plans.filter((plan) => plan.scheduledAt && plan.status !== "cancelled"
  && new Date(plan.scheduledAt) >= start && new Date(plan.scheduledAt) < addDays(start, 7));
const filteredPlans = (plans) => plans.filter((plan) => (!state.filterStatus || plan.status === state.filterStatus)
  && (!state.filterLearner || plan.learners.some((learner) => String(learner.id) === state.filterLearner)));

// Exports the plans on the open tab: one table, then each plan in full.
const fullPlansInExport = 100;
registerDownload("lesson-plans", () => {
  const start = state.week ? parseDay(state.week) : weekStart();
  const all = state.list.plans;
  const plans = (state.tab === "mine" ? all.filter((plan) => plan.status !== "draft") : state.tab === "week" ? weekPlans(all, start) : state.tab === "list" ? filteredPlans(all) : [...all])
    .sort((a, b) => new Date(a.scheduledAt || 0) - new Date(b.scheduledAt || 0));
  if (!plans.length) throw new Error("There are no lesson plans to export here.");
  const range = state.tab === "week" ? `Week of ${formatDay(start, { day: "numeric", month: "long", year: "numeric" })}` : tabsFor().find(([key]) => key === state.tab)[1];
  return {
    title: role() === "student" ? "My lessons" : "Lesson plans",
    subtitle: role() === "student" ? "" : range,
    fileName: role() === "student" ? "My lessons" : `Lesson plans - ${range}`,
    meta: [["Plans", String(plans.length)]],
    lessons: plans.slice(0, fullPlansInExport).map(planLesson),
    blocks: [
      block.charts(
        chart.donut("Plans by status", ["draft", "scheduled", "missed", "taught", "cancelled"].map((status) => [planStatusInfo[status]?.[0] || status, plans.filter((plan) => plan.status === status && !plan.isSample).length,
          { draft: "neutral", scheduled: "info", missed: "warn", taught: "good", cancelled: "bad" }[status]])),
        chart.bars("Plans by subject", Object.entries(tally(plans, (plan) => plan.chapter?.subject.name || plan.subjectName || "No subject")).sort((a, b) => b[1] - a[1]))),
      block.table(["When", "Lesson", "Subject and chapter", "Type", "Minutes", "Learners", "Status", "Planned by"], plans.map((plan) => [
        plan.isSample ? "" : formatWhen(plan.scheduledAt), plan.title, chapterLine(plan), lessonTypeLabel(plan.lessonType), plan.durationMinutes || "",
        plan.learners.map((learner) => learner.name).join(", "), statusText(plan), plan.author.name || "EduPilot"]), { primary: true }),
      ...plans.slice(0, fullPlansInExport).flatMap((plan, index) => {
        const [first, ...rest] = planBlocks(plan);
        const line = [chapterLine(plan), plan.isSample ? "" : formatWhen(plan.scheduledAt)].filter(Boolean).join(" · ");
        return first ? inLesson([block.heading(`${index + 1}. ${plan.title}`), block.text(line), first, ...rest].filter(Boolean)) : [];
      }),
    ],
    footer: plans.length > fullPlansInExport ? `The table lists all ${plans.length} plans. Full details are included for the first ${fullPlansInExport}.` : "",
  };
});

/* ================= List ================= */

function tabsFor() {
  if (role() === "student") return [["mine", "My lessons", "presentation"]];
  if (makesSamples()) return [["samples", "Sample plans", "book-open"], ["academy", role() === "admin" ? "Academy plans" : "All lesson plans", "layers"]];
  return [["week", "Week", "calendar"], ["list", "All my plans", "clipboard-list"], ["children", isEducator() ? "Learners' own plans" : "Children's own plans", "user-round"], ["samples", "Sample plans", "book-open"]];
}

function planCard(plan, { compact = false } = {}) {
  const mine = plan.author.id === currentApiUserId();
  return `<article class="ep-card lp-card ${compact ? "is-compact" : ""} ${plan.status === "missed" ? "is-missed" : ""}">
    <header class="lp-card-head">
      <span class="lp-type">${icon(plan.lessonType === "live" ? "video" : plan.lessonType === "test" ? "clipboard-check" : plan.lessonType === "revision" ? "refresh" : plan.lessonType === "home_activity" ? "house" : "book-open")}${escapeHtml(kindLine(plan))}</span>
      ${plan.isSample ? epBadge("Sample", "purple", "star") : planBadge(plan)}
    </header>
    <h3>${escapeHtml(plan.title)}</h3>
    <p class="lp-card-line">${icon("book")}${escapeHtml(chapterLine(plan))}</p>
    ${plan.isSample ? "" : `<p class="lp-card-line">${icon("clock")}${escapeHtml(formatWhen(plan.scheduledAt))}</p>`}
    ${plan.learners?.length && role() !== "student" ? `<p class="lp-card-line lp-learners">${plan.learners.slice(0, 4).map((learner) => epAvatar(learner.name)).join("")}<span>${escapeHtml(plan.learners.map((learner) => learner.name).join(", "))}</span></p>` : ""}
    ${!mine && !plan.isSample ? `<p class="lp-card-line">${icon("user-round")}${escapeHtml(plan.author.name)}</p>` : ""}
    <div class="lp-card-actions">
      <button class="ep-button ep-button-secondary cl-small" type="button" data-lp-open="${plan.id}">Open</button>
      ${role() === "student" ? downloadButton("lesson-plan", { id: plan.id, tone: "quiet", small: true }) : ""}
      ${plan.isSample && !makesSamples() && canAuthor() ? `<button class="ep-button ep-button-primary cl-small" type="button" data-lp-copy="${plan.id}">${icon("plus")}Use this plan</button>` : ""}
      ${plan.canEdit && canAuthor() ? `<button class="ep-button ep-button-quiet cl-small" type="button" data-lp-edit="${plan.id}">${icon("pencil")}${plan.status === "draft" && !plan.isSample ? "Continue" : "Edit"}</button>` : ""}
    </div>
  </article>`;
}

// The latest unfinished drafts, on top of the page, so nobody has to look for what they were writing.
const draftsShown = 3;
const latestDrafts = (plans) => plans.filter((plan) => plan.status === "draft" && !plan.isSample && plan.canEdit)
  .sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt)).slice(0, draftsShown);

const sectionNames = {
  who: "Title and children", chapter: "Subject and chapter", objectives: "Objectives", start: "How to start", lesson: "The lesson",
  steps: "Steps", materials: "Materials", support: "Support", homework: "Homework", check: "Check and notes",
};

function continueDrafts(plans) {
  const drafts = canAuthor() ? latestDrafts(plans) : [];
  if (!drafts.length) return "";
  return `<section class="ep-card lp-continue" aria-labelledby="lp-continue-title">
    <h2 class="lw-heading" id="lp-continue-title">${icon("file-pen-line")}Continue where you left off</h2>
    <ul>${drafts.map((plan) => `<li><div><strong>${escapeHtml(plan.title)}</strong>
        <small>${escapeHtml([isStudent() ? "" : plan.learners.map((learner) => learner.name).join(", "), `Saved ${formatWhen(plan.updatedAt)}`,
          sectionNames[plan.resumeSection] ? `You stopped at ${sectionNames[plan.resumeSection]}` : ""].filter(Boolean).join(" · "))}</small></div>
      <button class="ep-button ep-button-primary cl-small" type="button" data-lp-edit="${plan.id}">${icon("pencil")}Continue</button></li>`).join("")}</ul>
  </section>`;
}

function weekView(plans) {
  const start = state.week ? parseDay(state.week) : weekStart();
  const days = Array.from({ length: 7 }, (_, index) => addDays(start, index));
  const today = dayKey(new Date());
  const onTop = new Set(latestDrafts(plans).map((plan) => plan.id));
  const unscheduled = plans.filter((plan) => !plan.scheduledAt && plan.status === "draft" && !onTop.has(plan.id));
  const undated = plans.filter((plan) => !plan.scheduledAt && plan.status === "scheduled");
  const group = (title, iconName, list) => (list.length ? `<section class="lp-unscheduled"><h2 class="lw-heading">${icon(iconName)}${title}</h2><div class="lp-cards">${list.map((plan) => planCard(plan, { compact: true })).join("")}</div></section>` : "");
  return `<section class="ep-card lw-head">
      <div class="lw-range">
        <button class="ep-icon-button" type="button" data-lp-week="prev" aria-label="Previous week">${icon("chevron")}</button>
        <div><h2>${escapeHtml(formatDay(days[0], { day: "numeric", month: "short" }))} – ${escapeHtml(formatDay(days[6], { day: "numeric", month: "short", year: "numeric" }))}</h2></div>
        <button class="ep-icon-button lw-next" type="button" data-lp-week="next" aria-label="Next week">${icon("chevron")}</button>
        ${dayKey(start) === dayKey(weekStart()) ? "" : '<button class="ep-button ep-button-quiet" type="button" data-lp-week="today">This week</button>'}
      </div>
    </section>
    <div class="lw-grid">${days.map((day) => {
      const key = dayKey(day);
      const own = plans.filter((plan) => plan.scheduledAt && dayKey(new Date(plan.scheduledAt)) === key && plan.status !== "cancelled")
        .sort((a, b) => new Date(a.scheduledAt) - new Date(b.scheduledAt));
      return `<section class="lw-day ${key === today ? "is-today" : ""}" aria-label="${escapeHtml(formatDay(day, { weekday: "long", day: "numeric", month: "long" }))}">
        <header><span>${escapeHtml(formatDay(day, { weekday: "short" }))}</span><strong>${day.getDate()}</strong></header>
        ${own.length ? own.map((plan) => `<button class="lw-item ep-tone-${plan.status === "taught" ? "green" : plan.status === "missed" ? "orange" : "blue"} ${plan.status === "missed" ? "is-missed" : ""}" type="button" data-lp-open="${plan.id}">
          <span class="lw-item-top">${icon("presentation")}<span>${escapeHtml(lessonTypeLabel(plan.lessonType))}</span><time>${escapeHtml(formatWhen(plan.scheduledAt, { withDay: false }))}</time></span>
          <strong>${escapeHtml(plan.title)}</strong><small>${escapeHtml(plan.learners.map((learner) => learner.name.split(" ")[0]).join(", ") || chapterLine(plan))}</small>
          ${planBadge(plan)}</button>`).join("") : '<p class="lw-free">Free</p>'}
      </section>`;
    }).join("")}</div>
    ${group("No date yet", "calendar", undated)}
    ${group("Other drafts without a date", "file-pen-line", unscheduled)}`;
}

function listView(plans) {
  const learners = [...new Map(plans.flatMap((plan) => plan.learners || []).map((learner) => [learner.id, learner])).values()];
  const shown = filteredPlans(plans);
  return `<section class="ep-card lp-filters">
      <label class="ep-field"><span>Status</span><select data-lp-filter="status"><option value="">All</option>${["draft", "scheduled", "missed", "taught", "cancelled"].map((status) => `<option value="${status}" ${state.filterStatus === status ? "selected" : ""}>${status === "missed" ? "Needs rescheduling" : status[0].toUpperCase() + status.slice(1)}</option>`).join("")}</select></label>
      ${learners.length > 1 ? `<label class="ep-field"><span>Learner</span><select data-lp-filter="learner"><option value="">All learners</option>${learners.map((learner) => `<option value="${learner.id}" ${state.filterLearner === String(learner.id) ? "selected" : ""}>${escapeHtml(learner.name)}</option>`).join("")}</select></label>` : ""}
      <span class="cl-muted lp-count">${shown.length} of ${plans.length} plans</span>
    </section>
    ${shown.length ? `<div class="lp-cards">${shown.map((plan) => planCard(plan)).join("")}</div>` : epEmptyState({ title: "No plans match", text: "Change the filters, or plan a new lesson." })}`;
}

function academyView(data) {
  const plans = data.plans;
  const teachers = data.teachers || [];
  return `${teachers.length ? `<section class="ep-card lp-panel"><h2 class="lw-heading">${icon("users")}Plans by teacher</h2>
      <table class="ep-table lr-table"><thead><tr><th scope="col">Author</th><th scope="col">Role</th><th scope="col">Scheduled</th><th scope="col">Taught</th><th scope="col">Needs rescheduling</th><th scope="col">Drafts</th></tr></thead>
      <tbody>${teachers.map((row) => `<tr><th scope="row">${escapeHtml(row.name)}</th><td>${escapeHtml(row.role)}</td><td>${row.scheduled}</td><td>${row.taught}</td><td>${row.missed}</td><td>${row.draft}</td></tr>`).join("")}</tbody></table></section>` : ""}
    ${plans.length ? `<div class="lp-cards">${plans.map((plan) => planCard(plan)).join("")}</div>` : epEmptyState({ title: "No lesson plans yet", text: "Plans teachers and parents schedule appear here. Drafts stay private to their author." })}`;
}

function childrenView(plans) {
  const who = isEducator() ? "learners" : "children";
  return `${epNotice(`Lessons your ${who} planned themselves`, isEducator() ? "You can read them. Only the learner can change them, and they don't count as taught lessons."
    : `You can read them. Only your child can change them, and they don't count as taught lessons. To turn this off, open Permissions in <a href="#teach-setup">Home-school setup</a>.`, { iconName: "user-round" })}
    ${plans.length ? `<div class="lp-cards">${plans.map((plan) => planCard(plan)).join("")}</div>` : epEmptyState({ title: "No plans yet", text: `When one of your ${who} plans a lesson and shares it, it appears here.` })}`;
}

function samplesView(plans) {
  return `${makesSamples() ? epNotice("Sample plans", "Teachers and parents can copy these and adapt them. Sample plans have no learners or dates.", { iconName: "star", tone: "purple" }) : ""}
    ${plans.length ? `<div class="lp-cards">${plans.map((plan) => planCard(plan)).join("")}</div>`
      : epEmptyState({ title: "No sample plans yet", text: makesSamples() ? "Create a sample plan for a chapter so teachers and parents can start from it." : "EduPilot will add sample plans you can copy and adapt." })}`;
}

function renderList() {
  const tabs = tabsFor();
  const tab = state.tab;
  const plans = state.list.plans;
  const thisWeek = plans.filter((plan) => plan.scheduledAt && plan.status === "scheduled" && new Date(plan.scheduledAt) >= weekStart() && new Date(plan.scheduledAt) < addDays(weekStart(), 7)).length;
  const stats = ["samples", "children"].includes(tab) || makesSamples() ? "" : `<div class="ep-grid ep-stats lh-stats">
      ${epStat({ value: String(thisWeek), label: "Scheduled this week", iconName: "calendar", tone: "blue" })}
      ${epStat({ value: String(plans.filter((plan) => plan.status === "draft").length), label: "Drafts", iconName: "file-pen-line", tone: "slate" })}
      ${epStat({ value: String(plans.filter((plan) => plan.status === "missed").length), label: "Needs rescheduling", iconName: "triangle-alert", tone: "orange" })}
      ${epStat({ value: String(plans.filter((plan) => plan.status === "taught").length), label: "Taught", iconName: "circle-check", tone: "green" })}
    </div>`;
  const body = tab === "week" ? weekView(plans) : tab === "list" ? listView(plans) : tab === "samples" ? samplesView(plans) : tab === "children" ? childrenView(plans) : academyView(state.list);
  return `<nav class="lh-bar ep-card" aria-label="Lesson plan views">
      <div class="lh-tabs">${tabs.map(([key, label, iconName]) => `<button class="lh-tab ${key === tab ? "is-active" : ""}" type="button" data-lp-tab="${key}" ${key === tab ? 'aria-current="page"' : ""}>${icon(iconName)}${label}</button>`).join("")}</div>
      <div class="cl-actions">${plans.length ? downloadButton("lesson-plans", { label: "Export plans" }) : ""}
      ${canAuthor() && !["academy", "children"].includes(tab) ? `<button class="ep-button ep-button-primary" type="button" data-lp-new>${icon("plus")}${makesSamples() ? "New sample plan" : "New lesson plan"}</button>` : ""}</div>
    </nav>
    ${tab === "week" || tab === "list" ? continueDrafts(plans) : ""}
    ${stats}
    ${plans.some((plan) => plan.status === "missed") && !["samples", "academy", "children"].includes(tab) ? epNotice("Some lessons need rescheduling", "They weren't marked as taught after their time. Open each one to reschedule it, or mark it as taught.", { iconName: "triangle-alert", tone: "orange" }) : ""}
    ${body}`;
}

/* ---------- the child's lessons (My lessons, and a panel on Study plan) ---------- */

// Today and later first, soonest on top; then earlier lessons, newest on top.
function splitLessons(plans) {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const shared = plans.filter((plan) => plan.status !== "draft");
  const byTime = shared.filter((plan) => plan.scheduledAt).sort((a, b) => new Date(a.scheduledAt) - new Date(b.scheduledAt));
  const isNext = (plan) => plan.status === "scheduled" && new Date(plan.scheduledAt) >= today;
  const undated = shared.filter((plan) => !plan.scheduledAt);
  return {
    next: byTime.filter(isNext), undated: undated.filter((plan) => plan.status === "scheduled"),
    earlier: [...byTime.filter((plan) => !isNext(plan)).reverse(), ...undated.filter((plan) => plan.status !== "scheduled")],
  };
}

function myLessonsView(plans) {
  const newButton = canAuthor() ? `<button class="ep-button ep-button-primary" type="button" data-lp-new>${icon("plus")}New lesson plan</button>` : "";
  if (!plans.length) return epEmptyState({ title: "No lessons yet", text: `Lessons your parent or teacher plans for you appear here.${canAuthor() ? " You can also plan your own." : ""}`, action: `${newButton}<a class="ep-button ep-button-secondary" href="#learning-week">Open My week</a>` });
  const { next, undated, earlier } = splitLessons(plans);
  const shared = plans.length - plans.filter((plan) => plan.status === "draft").length;
  const group = (title, iconName, list) => (list.length ? `<section class="lp-unscheduled"><h2 class="lw-heading">${icon(iconName)}${title}</h2><div class="lp-cards">${list.map((plan) => planCard(plan)).join("")}</div></section>` : "");
  return `<nav class="lh-bar ep-card" aria-label="My lessons">
      <a class="ep-button ep-button-secondary" href="#learning-week">${icon("calendar")}My week</a>
      <div class="cl-actions">${shared ? downloadButton("lesson-plans", { label: "Download all" }) : ""}${newButton}</div>
    </nav>
    ${continueDrafts(plans)}
    <div class="ep-grid ep-stats lh-stats">
      ${epStat({ value: String(next.length), label: "Coming up", iconName: "calendar", tone: "blue" })}
      ${epStat({ value: String(plans.filter((plan) => plan.status === "taught").length), label: "Finished", iconName: "circle-check", tone: "green" })}
      ${epStat({ value: String(plans.filter((plan) => plan.status === "missed").length), label: "Needs rescheduling", iconName: "triangle-alert", tone: "orange" })}
    </div>
    ${next.length ? group("Today and coming up", "calendar", next) : epNotice("Nothing coming up", "No lesson has a date ahead of today.", { iconName: "calendar", tone: "blue" })}
    ${group("No date yet", "calendar", undated)}
    ${group("Other drafts", "file-pen-line", plans.filter((plan) => plan.status === "draft" && !(canAuthor() && latestDrafts(plans).includes(plan))))}
    ${group("Earlier lessons", "clock", earlier)}`;
}

async function showMyLessons({ quiet }) {
  const route = "lesson-plans";
  if (!quiet) shell(route, epLoadingState("Loading your lessons…"));
  try {
    const { plans, canPlan } = await api("/api/lesson-plans?view=learner");
    if (currentRoute() !== route) return;
    state.canPlan = canPlan;
    state.tab = "mine";
    state.list = { plans };
    shell(route, myLessonsView(plans));
  } catch (error) {
    if (currentRoute() === route) shell(route, errorCard("Lessons unavailable", error));
  }
}

// Study plan shows the next lessons and the latest earlier ones; My lessons has all of them.
const panelNext = 6;
const panelEarlier = 3;
export async function studyPlanLessons() {
  let body;
  try {
    const { plans } = await api("/api/lesson-plans?view=learner");
    const { next, undated, earlier } = splitLessons(plans);
    const total = next.length + undated.length + earlier.length;
    const row = (plan) => {
      const [label, tone, iconName] = planStatus(plan);
      return epRecord({
        title: plan.title, detail: [formatWhen(plan.scheduledAt), chapterLine(plan), plan.author.name].filter(Boolean).join(" · "),
        iconName, tone, badge: label, actions: `<button class="ep-button ep-button-secondary" type="button" data-lp-open="${plan.id}">Open</button>`,
      });
    };
    const shown = [...[...next, ...undated].slice(0, panelNext), ...earlier.slice(0, panelEarlier)];
    body = shown.length ? `<div class="ep-record-list">${shown.map(row).join("")}</div>
      <div class="ep-actions"><a class="ep-button ep-button-secondary" href="#lesson-plans">All my lessons (${total}) ${icon("arrow")}</a></div>`
      : '<p class="ep-empty-line">No lessons yet. When your parent or teacher schedules a lesson for you, it appears here.</p>';
  } catch (error) {
    body = `<p class="ep-empty-line" role="alert">Your lessons couldn't be loaded. ${escapeHtml(error.message)}</p>`;
  }
  return `<section class="ep-panel" data-lp-study-panel>${window.appShared.panelHeader("My lessons", "", "lesson")}<div class="ep-card ep-panel-body">${body}</div></section>`;
}

// Only the panel is redrawn, so an activity being typed on Study plan is kept.
async function refreshStudyPlanLessons() {
  const html = await studyPlanLessons();
  const panel = document.querySelector("[data-lp-study-panel]");
  if (panel && currentRoute() === "study-plan") panel.outerHTML = html;
}

async function showList({ quiet = false } = {}) {
  const route = "lesson-plans";
  if (role() === "student") return showMyLessons({ quiet });
  state.canPlan = true;
  const tabs = tabsFor();
  if (!tabs.some(([key]) => key === state.tab)) state.tab = tabs[0][0];
  if (!quiet) shell(route, epLoadingState("Loading lesson plans…"));
  try {
    const view = state.tab === "samples" ? "samples" : ["academy", "children"].includes(state.tab) ? state.tab : "mine";
    const [list, coverage] = await Promise.all([
      api(`/api/lesson-plans?view=${view}`),
      view === "academy" ? api("/api/progress/coverage").catch(() => ({ teachers: [] })) : null,
    ]);
    if (currentRoute() !== route) return;
    state.list = { plans: list.plans, teachers: coverage?.teachers };
    shell(route, renderList());
  } catch (error) {
    if (currentRoute() === route) shell(route, errorCard("Lesson plans unavailable", error));
  }
}

/* ================= One plan ================= */

function section(title, iconName, content) {
  return content ? `<section class="ep-card lp-panel"><h3>${icon(iconName)}${escapeHtml(title)}</h3>${content}</section>` : "";
}

function outcomeSection(plan) {
  if (plan.status !== "taught" || !plan.outcome) return "";
  if (plan.outcome.selfMarked) return section("How the lesson went", "circle-check", `<p>${isStudent() ? "You marked this lesson as done." : `${escapeHtml(plan.author.name)} marked this lesson as done. It isn't a teacher's result.`}</p>`);
  const objectives = plan.objectives;
  return section("How the lesson went", "circle-check", `
    <p class="lp-outcome ${plan.outcome.result === "well" ? "is-good" : "is-again"}">${icon(plan.outcome.result === "well" ? "circle-check" : "refresh")}${plan.outcome.result === "well" ? "Went well" : "Needs another lesson"}</p>
    ${plan.outcome.parentNote ? `<p class="lc-tip">${icon("message")}<span><b>Note for parents:</b> ${escapeHtml(plan.outcome.parentNote)}</span></p>` : ""}
    <ul class="lp-results">${plan.learners.map((learner) => {
      const met = Object.values(learner.results).filter((status) => status === "met").length;
      return `<li><div class="lp-result-head">${epAvatar(learner.name)}<strong>${escapeHtml(learner.name)}</strong>
          ${learner.attendance === "absent" ? epBadge("Absent", "red") : epBadge("Present", "green")}
          ${objectives.length && learner.attendance !== "absent" ? `<span class="lw-goals">${icon("target")}${role() === "student" ? "You" : "Met"} ${role() === "student" ? "met " : ""}${met} of ${objectives.length} goals</span>` : ""}</div>
        ${objectives.length && learner.attendance !== "absent" ? `<ul class="lm-objectives">${objectives.map((objective) => {
          const status = learner.results[objective.id];
          return `<li><span>${escapeHtml(objective.text)}</span>${status ? epBadge(objectiveInfo[status][0], objectiveInfo[status][1]) : epBadge("Not marked", "slate")}</li>`;
        }).join("")}</ul>` : ""}</li>`;
    }).join("")}</ul>`);
}

function authorActions(plan) {
  const buttons = [];
  if (plan.isSample) {
    buttons.push(`<button class="ep-button ep-button-primary" type="button" data-lp-edit="${plan.id}">${icon("pencil")}Edit</button>`);
    buttons.push(`<button class="ep-button ep-button-danger" type="button" data-lp-delete>${icon("trash")}Delete</button>`);
    return buttons.join("");
  }
  if (["scheduled", "missed"].includes(plan.status)) {
    buttons.push(`<button class="ep-button ep-button-primary" type="button" data-lp-teach>${icon("play")}Start lesson</button>`);
    buttons.push(`<button class="ep-button ep-button-secondary" type="button" data-lp-mark>${icon("circle-check")}${isStudent() ? "Mark as done" : "Mark as taught"}</button>`);
  }
  if (canAuthor()) {
    if (plan.status === "draft") {
      buttons.push(`<button class="ep-button ep-button-primary" type="button" data-lp-edit="${plan.id}">${icon("pencil")}Continue</button>`);
      if (!plan.untitled && plan.learners.length) buttons.push(`<button class="ep-button ep-button-secondary" type="button" data-lp-schedule>${icon("send")}${isStudent() ? "Add to my lessons" : "Share"}</button>`);
    } else {
      if (plan.canEdit) buttons.push(`<button class="ep-button ep-button-quiet" type="button" data-lp-schedule>${icon("calendar")}${plan.scheduledAt ? "Change the date" : "Add a date"}</button>`);
      if (plan.canEdit) buttons.push(`<button class="ep-button ep-button-quiet" type="button" data-lp-edit="${plan.id}">${icon("pencil")}Edit</button>`);
    }
    buttons.push(`<button class="ep-button ep-button-quiet" type="button" data-lp-copy="${plan.id}">${icon("plus")}Copy</button>`);
  }
  if (["scheduled", "missed"].includes(plan.status)) buttons.push(`<button class="ep-button ep-button-quiet" type="button" data-lp-cancel>${icon("circle-x")}Cancel lesson</button>`);
  if (["draft", "cancelled"].includes(plan.status)) buttons.push(`<button class="ep-button ep-button-danger" type="button" data-lp-delete>${icon("trash")}Delete</button>`);
  return buttons.join("");
}

function scheduleForm(plan) {
  if (!state.scheduling) return "";
  return `<form class="ep-card lp-panel lp-inline-form" data-lp-schedule-form>
    <h3>${icon("calendar")}${plan.status === "draft" ? (isStudent() ? "Add to my lessons" : "Share this lesson") : "Choose the date"}</h3>
    <p class="cl-muted">${isStudent() ? "Your parent and connected teachers can see it." : `Families of ${escapeHtml(plan.learners.map((learner) => learner.name).join(", "))} will be told.`}</p>
    <label class="ep-field"><span>Date and time (optional)</span><input type="datetime-local" name="scheduledAt" value="${escapeHtml(localInputValue(plan.scheduledAt && new Date(plan.scheduledAt) > new Date() ? plan.scheduledAt : ""))}"></label>
    <div class="ep-actions"><button class="ep-button ep-button-primary" type="submit">${icon("check")}${plan.status === "draft" ? (isStudent() ? "Add" : "Share") : "Save the date"}</button><button class="ep-button ep-button-quiet" type="button" data-lp-schedule-close>Close</button></div>
  </form>`;
}

function markForm(plan) {
  if (!state.marking) return "";
  return `<div class="cl-modal" role="dialog" aria-modal="true" aria-labelledby="lp-mark-title">
    <form class="ep-card cl-modal-card lp-mark" data-lp-mark-form>
      <div class="cl-row"><div class="cl-grow"><p class="cl-eyebrow">After the lesson</p><h3 id="lp-mark-title">${escapeHtml(plan.title)}</h3></div>
        <button class="ep-icon-button" type="button" data-lp-mark-close aria-label="Close">${icon("close")}</button></div>
      <fieldset class="lp-choice"><legend>How did it go?</legend>
        <label><input type="radio" name="result" value="well" required><span>${icon("circle-check")}Went well</span></label>
        <label><input type="radio" name="result" value="again"><span>${icon("refresh")}Needs another lesson</span></label>
      </fieldset>
      ${plan.learners.map((learner) => `<fieldset class="lp-learner-mark" data-learner="${learner.id}">
        <legend>${epAvatar(learner.name)}${escapeHtml(learner.name)}</legend>
        <div class="lp-attend">
          <label><input type="radio" name="attend-${learner.id}" value="present" ${learner.joinedLive === false ? "" : "checked"}><span>Present</span></label>
          <label><input type="radio" name="attend-${learner.id}" value="absent" ${learner.joinedLive === false ? "checked" : ""}><span>Absent</span></label>
          ${learner.joinedLive === true ? `<small class="cl-muted">${icon("video")}Joined the live class</small>` : learner.joinedLive === false ? `<small class="cl-muted">${icon("video")}Didn't join the live class</small>` : ""}
        </div>
        ${plan.objectives.length ? `<div class="lp-objective-marks">${plan.objectives.map((objective) => `<label class="lp-objective-mark"><span>${escapeHtml(objective.text)}</span>
          <select name="obj-${learner.id}-${objective.id}"><option value="">Not checked</option><option value="met">Met</option><option value="partly">Partly</option><option value="not_yet">Not yet</option></select></label>`).join("")}</div>` : ""}
      </fieldset>`).join("")}
      <label class="ep-field"><span>Note for parents (optional)</span><textarea name="parentNote" rows="3" maxlength="1500" placeholder="What went well, and what to practise at home"></textarea></label>
      <div class="ep-actions"><button class="ep-button ep-button-primary" type="submit">${icon("check")}Mark as taught</button><button class="ep-button ep-button-quiet" type="button" data-lp-mark-close>Cancel</button></div>
    </form>
  </div>`;
}

function teachOverlay(plan) {
  const teach = state.teach;
  if (!teach) return "";
  const step = plan.steps[teach.index];
  const mm = String(Math.floor(Math.max(0, teach.remaining) / 60)).padStart(2, "0");
  const ss = String(Math.max(0, teach.remaining) % 60).padStart(2, "0");
  return `<div class="lp-teach" role="dialog" aria-modal="true" aria-labelledby="lp-teach-title">
    <header class="lp-teach-head"><div><p class="cl-eyebrow">${isStudent() ? "Learning" : "Teaching"} · ${escapeHtml(lessonTypeLabel(plan.lessonType))}</p><h2 id="lp-teach-title">${escapeHtml(plan.title)}</h2></div>
      <button class="ep-button ep-button-quiet" type="button" data-lp-teach-close>${icon("close")}Close</button></header>
    <div class="lp-teach-body">
      <ol class="lp-teach-steps">${plan.steps.map((item, index) => `<li><button type="button" class="${index === teach.index ? "is-current" : ""} ${teach.done.includes(index) ? "is-done" : ""}" data-lp-step="${index}">
        <span class="lp-tick">${teach.done.includes(index) ? icon("check") : index + 1}</span><span>${escapeHtml(item.title)}</span><small>${lengthText(item.minutes)}</small></button></li>`).join("")}</ol>
      ${step ? `<section class="lp-teach-now">
        <p class="cl-eyebrow">Step ${teach.index + 1} of ${plan.steps.length}</p><h3>${escapeHtml(step.title)}</h3>
        <p class="lp-teach-detail">${escapeHtml(step.detail || "")}</p>
        <div class="lp-clock ${teach.remaining < 0 ? "is-over" : ""}" data-lp-clock aria-live="off">${teach.remaining < 0 ? "+" : ""}${mm}:${ss}</div>
        <div class="ep-actions">
          <button class="ep-button ep-button-secondary" type="button" data-lp-timer>${icon(teach.running ? "clock" : "play")}${teach.running ? "Pause" : "Start timer"}</button>
          <button class="ep-button ep-button-primary" type="button" data-lp-next>${icon("check")}${teach.index === plan.steps.length - 1 ? "Finish lesson" : "Done, next step"}</button>
        </div>
        ${plan.support.struggle || plan.support.challenge ? `<div class="lp-teach-support">${plan.support.struggle ? `<p><b>If they struggle:</b> ${escapeHtml(plan.support.struggle)}</p>` : ""}${plan.support.challenge ? `<p><b>To stretch them:</b> ${escapeHtml(plan.support.challenge)}</p>` : ""}</div>` : ""}
      </section>` : `<section class="lp-teach-now"><h3>No steps in this plan</h3><p>Edit the plan to add its steps.</p></section>`}
    </div>
  </div>`;
}

// Where "back" goes. A child returns to the page the lesson was opened from.
function backLink(plan, mine) {
  const places = { "learning-week": "Week", "lesson-plans": role() === "student" ? "My lessons" : "Lesson plans", "study-plan": "Study plan" };
  const from = sessionStorage.getItem("edupilotPlanFrom");
  const route = isStudent() ? (places[from] ? from : "lesson-plans")
    : !mine && !plan.isSample && ["learning-week", "lesson-plans"].includes(from) ? from
      : !mine && role() === "parent" && !plan.isSample ? "learning-week" : "lesson-plans";
  return `<a class="lh-back" href="#${route}">${icon("arrow")}${places[route]}</a>`;
}

function renderPlan() {
  const plan = state.plan.plan;
  const mine = state.plan.mine;
  const objectives = [...plan.objectives.map((item) => `<li>${item.code ? `<span class="cl-code">${escapeHtml(item.code)}</span>` : ""}<span>${escapeHtml(item.text)}</span></li>`), ...plan.customObjectives.map((item) => `<li><span>${escapeHtml(item)}</span></li>`)];
  return `${backLink(plan, mine)}
    ${state.revisionOffered ? epNotice("Plan a revision lesson?", `Some objectives weren't fully met. <button class="ep-button ep-button-primary cl-small" type="button" data-lp-revision>${icon("refresh")}Draft a revision plan</button>`, { iconName: "refresh", tone: "orange" }) : ""}
    ${mine && plan.aiDrafted && plan.status === "draft" ? epNotice("AI draft: check before sharing", "Parts of this plan were drafted by AI. Read every step before you schedule it.", { iconName: "sparkles", tone: "purple" }) : ""}
    <section class="ep-card lp-hero">
      <div class="lp-hero-top"><span class="lp-type">${icon("presentation")}${escapeHtml(kindLine(plan))}</span>${plan.isSample ? epBadge("Sample", "purple", "star") : planBadge(plan)}</div>
      <h2>${escapeHtml(plan.title)}</h2>
      <ul class="lp-facts">
        ${plan.isSample ? "" : `<li>${icon("clock")}${escapeHtml(formatWhen(plan.scheduledAt))}</li>`}
        <li>${icon("book")}${plan.chapter ? `<button class="cp-link" type="button" data-lp-chapter="${plan.chapter.id}" data-subject="${plan.chapter.subject.id}">${escapeHtml(chapterLine(plan))}</button>` : escapeHtml(chapterLine(plan))}</li>
        ${plan.learners.length ? `<li>${icon("users")}${escapeHtml(plan.learners.map((learner) => learner.name).join(", "))}</li>` : ""}
        <li>${icon("user-round")}Planned by ${escapeHtml(plan.author.name || "EduPilot")}</li>
        ${plan.liveClass ? `<li>${icon("video")}<a href="#live-classes">${escapeHtml(plan.liveClass.title)}</a></li>` : ""}
      </ul>
      <div class="lp-hero-actions">${mine ? authorActions(plan) : ""}
        ${!mine && plan.isSample && canAuthor() ? `<button class="ep-button ep-button-primary" type="button" data-lp-copy="${plan.id}">${icon("plus")}Use this plan</button>` : ""}
        ${downloadButton("lesson-plan")}</div>
    </section>
    ${scheduleForm(plan)}
    ${outcomeSection(plan)}
    <div class="lp-detail-grid">
      <div class="lp-detail-main">
        ${section("Objectives", "target", objectives.length ? `<ul class="lm-objectives">${objectives.join("")}</ul>` : "")}
        ${section(stepsHeading(plan), "workflow", plan.steps.length ? `<ol class="lp-steps">${plan.steps.map((step) => `<li><div class="lp-step-head"><strong>${escapeHtml(step.title)}</strong><span>${lengthText(step.minutes)}</span></div>${step.detail ? `<p>${escapeHtml(step.detail)}</p>` : ""}</li>`).join("")}</ol>` : "")}
        ${section("Support", "help", plan.support.struggle || plan.support.challenge ? `${plan.support.struggle ? `<p><b>If they struggle:</b> ${escapeHtml(plan.support.struggle)}</p>` : ""}${plan.support.challenge ? `<p><b>To stretch them:</b> ${escapeHtml(plan.support.challenge)}</p>` : ""}` : "")}
      </div>
      <div class="lp-detail-side">
        ${section("Tip for parents", "info", plan.parentTip ? `<p>${escapeHtml(plan.parentTip)}</p>` : "")}
        ${section("Materials", "folder-open", plan.materials.length ? `<ul class="lc-materials">${plan.materials.map((item) => `<li>${item.url ? `<a href="${escapeHtml(item.url)}" target="_blank" rel="noopener noreferrer">${icon("external")}${escapeHtml(item.label)}</a>` : `${icon("file")}${escapeHtml(item.label)}`}</li>`).join("")}</ul>` : "")}
        ${section("Homework", "clipboard", plan.homework ? `<p><b>${escapeHtml(plan.homework.title)}</b></p>${plan.homework.details ? `<p>${escapeHtml(plan.homework.details)}</p>` : ""}${plan.schoolworkItemId ? `<a class="cl-link" href="#assignments-hub">${icon("external")}Open in Schoolwork</a>` : `<p class="cl-muted">Goes to Schoolwork when the lesson is scheduled.</p>`}` : "")}
        ${section("Check", "clipboard-check", plan.checkContentId && plan.chapter ? `<p>The chapter's Practice quiz checks the objectives.</p><button class="cp-link" type="button" data-lp-chapter="${plan.chapter.id}" data-subject="${plan.chapter.subject.id}" data-tab="practice">Open Practice</button>` : "")}
        ${mine ? section("Private notes", "lock", plan.privateNotes ? `<p>${escapeHtml(plan.privateNotes)}</p><small class="cl-muted">Only you can see these.</small>` : "") : ""}
      </div>
    </div>
    ${markForm(plan)}
    ${teachOverlay(plan)}`;
}

function redrawPlan() {
  shell("lesson-plan", renderPlan());
}

async function showPlan({ quiet = false } = {}) {
  const route = "lesson-plan";
  const id = sessionStorage.getItem("edupilotPlanId");
  if (!id) return shell(route, epEmptyState({ title: "Choose a lesson", text: "Open a lesson from Lesson plans or the week.", action: '<a class="ep-button ep-button-primary" href="#lesson-plans">Open Lesson plans</a>' }));
  if (state.plan?.plan.id !== id) Object.assign(state, { marking: false, revisionOffered: false, scheduling: false, teach: null });
  if (!quiet) shell(route, epLoadingState("Loading the lesson…"));
  try {
    const { plan, canPlan } = await api(`/api/lesson-plans/${encodeURIComponent(id)}`);
    if (currentRoute() !== route) return;
    state.canPlan = canPlan;
    state.plan = { plan, mine: "privateNotes" in plan };
    redrawPlan();
  } catch (error) {
    if (currentRoute() === route) shell(route, errorCard("Lesson unavailable", error));
  }
}

let clockTimer = null;
function tickClock() {
  if (!state.teach?.running || currentRoute() !== "lesson-plan") {
    clearInterval(clockTimer);
    clockTimer = null;
    return;
  }
  state.teach.remaining -= 1;
  const clock = document.querySelector("[data-lp-clock]");
  if (!clock) return;
  const value = Math.abs(state.teach.remaining);
  clock.textContent = `${state.teach.remaining < 0 ? "+" : ""}${String(Math.floor(value / 60)).padStart(2, "0")}:${String(value % 60).padStart(2, "0")}`;
  clock.classList.toggle("is-over", state.teach.remaining < 0);
}

function goToStep(index) {
  const steps = state.plan.plan.steps;
  state.teach.index = Math.max(0, Math.min(steps.length - 1, index));
  state.teach.remaining = (steps[state.teach.index]?.minutes || 0) * 60;
  redrawPlan();
}

/* ================= Editor ================= */

function emptyForm(prefill = {}) {
  return {
    id: null, status: "draft", title: prefill.title || "", lessonType: prefill.lessonType || (isStudent() ? "self_study" : "live"),
    durationMinutes: isStudent() ? "" : 40, scheduledAt: "", learnerIds: prefill.learnerIds || [], batchId: "", liveClassId: "",
    subjectId: prefill.subjectId || "", subjectMode: !prefill.subjectId && !prefill.chapterId && prefill.subjectName ? "typed" : "list", otherBoard: "", otherGrade: "",
    subjectName: !prefill.subjectId && !prefill.chapterId ? prefill.subjectName || "" : "",
    chapterId: prefill.chapterId || "", topicId: "", objectiveIds: [], customObjectives: "",
    materials: [], steps: isStudent() ? [] : defaultSteps(40), support: { struggle: "", challenge: "" },
    homeworkOn: false, homework: { title: "", details: "", dueAt: "" },
    checkContentId: "", parentTip: "", privateNotes: "", aiDrafted: false,
  };
}

function formFromPlan(plan) {
  return {
    ...emptyForm(), id: plan.id, status: plan.status, title: plan.untitled ? "" : plan.title, lessonType: plan.lessonType || "", durationMinutes: plan.durationMinutes || "",
    scheduledAt: localInputValue(plan.scheduledAt), learnerIds: plan.learners.map((learner) => learner.id), batchId: plan.batchId || "",
    liveClassId: plan.liveClassId || "", subjectId: plan.chapter?.subject.id || plan.subjectId || "", subjectName: plan.chapter || plan.subjectId ? "" : plan.subjectName,
    subjectMode: plan.chapter || plan.subjectId ? "list" : plan.subjectName ? "typed" : "list",
    chapterId: plan.chapterId || "", topicId: plan.topicId || "", objectiveIds: plan.objectiveIds, customObjectives: plan.customObjectives.join("\n"),
    materials: plan.materials, steps: plan.steps, support: plan.support,
    homeworkOn: Boolean(plan.homework), homework: plan.homework ? { ...plan.homework, dueAt: localInputValue(plan.homework.dueAt) } : { title: "", details: "", dueAt: "" },
    checkContentId: plan.checkContentId || "", parentTip: plan.parentTip, privateNotes: plan.privateNotes || "", aiDrafted: plan.aiDrafted,
  };
}

function editorChapters() {
  return (state.edit.chapters?.books || []).flatMap((book) => book.chapters.map((chapter) => ({ ...chapter, book })));
}

function subjectChoices() {
  const edit = state.edit;
  const own = edit.options.subjects;
  const library = curriculumOptions();
  const libraryName = (id) => {
    for (const board of library?.boards || []) for (const grade of board.grades) {
      const subject = grade.subjects.find((item) => item.id === id);
      if (subject) return `${subject.name} · ${grade.label} · ${board.shortName}`;
    }
    return "";
  };
  const selectedOther = edit.form.subjectMode === "list" && edit.form.subjectId && !own.some((subject) => subject.id === edit.form.subjectId) ? libraryName(edit.form.subjectId) : "";
  return `<label class="ep-field"><span>Subject</span><select data-lp-subject>
      <option value="">Choose a subject</option>
      ${own.length ? `<optgroup label="${isStudent() ? "My subjects" : role() === "parent" ? "Your children's subjects" : "Your learners' subjects"}">${own.map((subject) => `<option value="${subject.id}" ${edit.form.subjectMode === "list" && edit.form.subjectId === subject.id ? "selected" : ""}>${escapeHtml(`${subject.name} · ${subject.grade} · ${subject.board}`)}</option>`).join("")}</optgroup>` : ""}
      ${selectedOther ? `<option value="${edit.form.subjectId}" selected>${escapeHtml(selectedOther)}</option>` : ""}
      <option value="__other" ${edit.form.subjectMode === "other" ? "selected" : ""}>Another class or board…</option>
      <option value="__typed" ${edit.form.subjectMode === "typed" ? "selected" : ""}>A subject not in the library…</option>
    </select></label>
    ${edit.form.subjectMode === "other" ? otherSubjectPicker() : ""}
    ${edit.form.subjectMode === "typed" ? `<label class="ep-field"><span>Subject name</span><input data-lp-field="subjectName" maxlength="120" value="${escapeHtml(edit.form.subjectName)}" placeholder="For example: Quran / Nazra"></label>` : ""}`;
}

function otherSubjectPicker() {
  const library = curriculumOptions();
  const form = state.edit.form;
  const board = library?.boards.find((item) => item.slug === form.otherBoard);
  const grade = board?.grades.find((item) => item.code === form.otherGrade);
  return `<div class="lp-other">
    <label class="ep-field"><span>Board</span><select data-lp-other="board"><option value="">Choose</option>${(library?.boards || []).map((item) => `<option value="${item.slug}" ${item.slug === form.otherBoard ? "selected" : ""}>${escapeHtml(item.shortName)}</option>`).join("")}</select></label>
    <label class="ep-field"><span>Class</span><select data-lp-other="grade" ${board ? "" : "disabled"}><option value="">Choose</option>${(board?.grades || []).map((item) => `<option value="${item.code}" ${item.code === form.otherGrade ? "selected" : ""}>${escapeHtml(item.label)}</option>`).join("")}</select></label>
    <label class="ep-field"><span>Subject</span><select data-lp-other="subject" ${grade ? "" : "disabled"}><option value="">Choose</option>${(grade?.subjects || []).map((item) => `<option value="${item.id}" ${item.id === form.subjectId ? "selected" : ""}>${escapeHtml(item.name)}</option>`).join("")}</select></label>
  </div>`;
}

function rowsEditor(kind, rows) {
  if (kind === "materials") {
    return `<div class="lp-rows">${rows.map((row, index) => `<div class="lp-row" data-lp-row="materials" data-index="${index}">
      <input data-k="label" maxlength="160" placeholder="What it is (e.g. Counting beads)" value="${escapeHtml(row.label)}" aria-label="Material ${index + 1}">
      <input data-k="url" maxlength="500" placeholder="Link (optional, https://…)" value="${escapeHtml(row.url || "")}" aria-label="Link ${index + 1}">
      <button class="ep-icon-button" type="button" data-lp-remove="materials" data-index="${index}" aria-label="Remove">${icon("trash")}</button></div>`).join("")}
      <button class="cl-add" type="button" data-lp-add="materials">${icon("plus")}Add material</button></div>`;
  }
  return `<ol class="lp-rows lp-step-rows">${rows.map((row, index) => `<li class="lp-row lp-step-row" data-lp-row="steps" data-index="${index}">
      <span class="lp-tick">${index + 1}</span>
      <input data-k="title" maxlength="120" placeholder="Step name" value="${escapeHtml(row.title)}" aria-label="Step ${index + 1} name">
      <label class="lp-minutes"><input data-k="minutes" type="number" min="1" max="240" value="${row.minutes || ""}" aria-label="Step ${index + 1} minutes"><span>min</span></label>
      <div class="lp-row-tools">
        <button class="ep-icon-button" type="button" data-lp-move="up" data-index="${index}" aria-label="Move up" ${index === 0 ? "disabled" : ""}>${icon("chevron", "lp-up")}</button>
        <button class="ep-icon-button" type="button" data-lp-remove="steps" data-index="${index}" aria-label="Remove">${icon("trash")}</button>
      </div>
      <textarea data-k="detail" rows="2" maxlength="1500" placeholder="${isStudent() ? "What I will do" : "What the teacher and learner do"}" aria-label="Step ${index + 1} details">${escapeHtml(row.detail || "")}</textarea>
    </li>`).join("")}</ol>
    <button class="cl-add" type="button" data-lp-add="steps">${icon("plus")}Add step</button>`;
}

// Minutes of the steps next to the lesson's length.
function stepMinutes(form) {
  const total = form.steps.reduce((sum, step) => sum + (Number(step.minutes) || 0), 0);
  const length = Number(form.durationMinutes) || 0;
  return { text: length ? `${total} of ${length} minutes` : `${total} minutes`, ok: !length || total === length };
}

// Only a few children need no search; a teacher can have many.
const searchFrom = 7;
function learnerPicker(options, form, batch) {
  const { learners } = options;
  const chosen = learners.filter((learner) => form.learnerIds.includes(learner.id) || batch?.learnerIds.includes(learner.id)).length;
  return `<fieldset class="cp-subjects lp-learner-picker"><legend>${role() === "parent" ? "Children" : "Learners"} <small>needed to share</small>${batch ? ` <small>${escapeHtml(batch.name)} members are included</small>` : ""}</legend>
    ${learners.length > 1 ? `<div class="lp-picker-tools">
      ${learners.length >= searchFrom ? `<label class="lp-picker-search">${icon("search")}<input type="search" data-lp-learner-search placeholder="Search by name or class" aria-label="Search ${role() === "parent" ? "children" : "learners"}"></label>` : ""}
      <button class="ep-button ep-button-secondary cl-small" type="button" data-lp-all="on">${icon("check")}Select all</button>
      <button class="ep-button ep-button-quiet cl-small" type="button" data-lp-all="off">Clear</button>
      <span class="cl-muted" data-lp-chosen aria-live="polite">${chosen} of ${learners.length} chosen</span></div>` : ""}
    <div class="cp-chips">${learners.map((learner) => `<label class="cp-chip" data-lp-name="${escapeHtml(`${learner.name} ${learner.grade || ""}`.toLowerCase())}"><input type="checkbox" data-lp-learner value="${learner.id}" ${form.learnerIds.includes(learner.id) || batch?.learnerIds.includes(learner.id) ? "checked" : ""}><span>${icon("check")}${escapeHtml(learner.name)}${learner.grade ? ` · ${escapeHtml(learner.grade)}` : ""}</span></label>`).join("")}</div>
    <p class="cl-muted" data-lp-none hidden>No one matches that search.</p>
    ${learners.length > 1 ? '<p class="ep-caption">Everyone you choose shares this one plan, so an edit reaches them all. Attendance and results stay separate.</p>' : ""}</fieldset>`;
}

function renderEditor() {
  const edit = state.edit;
  const form = edit.form;
  const options = edit.options;
  const chapters = editorChapters();
  const chapter = chapters.find((item) => item.id === form.chapterId);
  const books = edit.chapters?.books || [];
  const minutes = stepMinutes(form);
  const isSample = makesSamples();
  const student = isStudent();
  let number = 0;
  const numbered = () => `<span class="lp-step-no">${number += 1}</span>`;
  const batch = options.batches.find((item) => item.id === form.batchId);
  const field = (name, label, input) => `<label class="ep-field"><span>${label}</span>${input}</label>`;
  return `<a class="lh-back" href="#lesson-plans">${icon("arrow")}${student ? "My lessons" : "Lesson plans"}</a>
    ${form.aiDrafted ? epNotice("AI draft: check before sharing", "AI suggested the steps, materials and homework from the class, chapter and objectives only — never your learners' names. Edit anything that doesn't fit.", { iconName: "sparkles", tone: "purple" }) : ""}
    <form class="lp-editor" data-lp-editor novalidate>
      <section class="ep-card lp-panel" data-lp-section="who">
        <h3>${numbered()}${isSample ? "Sample plan" : student ? "What is the lesson?" : "Title and who it's for"}</h3>
        ${isSample ? "" : `<p class="cl-muted">${student ? "Only the title is needed. Everything else is optional." : "Only the title and a child are needed. Everything else is optional."}</p>`}
        ${field("title", "Title", `<input data-lp-field="title" maxlength="160" required value="${escapeHtml(form.title)}" placeholder="${escapeHtml(chapter ? `${chapter.title}: …` : "For example: Adding tens and ones")}">`)}
        ${isSample ? '<p class="cl-muted">Sample plans have no learners or dates. Teachers and parents copy them and adapt them.</p>' : student ? ""
          : options.learners.length ? `${options.batches.length ? field("batch", "Batch (optional)", `<select data-lp-field="batchId"><option value="">No batch</option>${options.batches.map((item) => `<option value="${item.id}" ${item.id === form.batchId ? "selected" : ""}>${escapeHtml(item.name)} · ${item.learnerIds.length} learners</option>`).join("")}</select>`) : ""}
            ${learnerPicker(options, form, batch)}`
            : `<p class="cp-hint">${icon("info")}${role() === "parent" ? "Add a child in Child access to plan lessons for them. You can still save a draft." : "Accept a learner's request to plan lessons for them. You can still save a draft."}</p>`}
      </section>

      <section class="ep-card lp-panel" data-lp-section="chapter">
        <h3>${numbered()}Subject and chapter</h3>
        <div class="ep-fields lp-fields">
          ${subjectChoices()}
          ${form.subjectMode !== "typed" && form.subjectId ? field("chapter", "Chapter", edit.loadingChapters ? '<select disabled><option>Loading…</option></select>'
            : `<select data-lp-chapter><option value="">${chapters.length ? "Choose a chapter" : "No chapters in the library yet"}</option>${books.map((book) => `${books.length > 1 ? `<optgroup label="${escapeHtml(book.medium ? `${book.medium} medium` : book.title)}">` : ""}${book.chapters.map((item) => `<option value="${item.id}" ${item.id === form.chapterId ? "selected" : ""}>${item.number}. ${escapeHtml(item.title)}</option>`).join("")}${books.length > 1 ? "</optgroup>" : ""}`).join("")}</select>`) : ""}
          ${chapter?.topics.length ? field("topic", "Topic (optional)", `<select data-lp-field="topicId"><option value="">Whole chapter</option>${chapter.topics.map((topic) => `<option value="${topic.id}" ${topic.id === form.topicId ? "selected" : ""}>${escapeHtml(topic.title)}</option>`).join("")}</select>`) : ""}
        </div>
      </section>

      <section class="ep-card lp-panel" data-lp-section="objectives">
        <h3>${numbered()}${student ? "What I want to learn" : "Objectives"}</h3>
        ${chapter?.objectives.length ? `<div class="lp-checks">${chapter.objectives.map((objective) => `<label class="ep-check lp-check"><input type="checkbox" data-lp-objective value="${objective.id}" ${form.objectiveIds.includes(objective.id) ? "checked" : ""}><span>${objective.code ? `<b>${escapeHtml(objective.code)}</b> ` : ""}${escapeHtml(objective.text)}</span></label>`).join("")}</div>`
          : `<p class="cl-muted">${chapter ? "This chapter has no objectives in the library yet." : "Choose a chapter to pick its objectives."}</p>`}
        ${field("custom", student ? "My goals (one per line)" : "Your own objectives (one per line)", `<textarea data-lp-field="customObjectives" rows="2" maxlength="3000" placeholder="${student ? "By the end, I can…" : "By the end, the learner can…"}">${escapeHtml(form.customObjectives)}</textarea>`)}
      </section>

      ${edit.isNew ? `<section class="ep-card lp-panel lp-start" data-lp-section="start">
        <h3>${numbered()}How do you want to start?</h3>
        <div class="lp-start-options">
          <button type="button" class="lp-start-option" data-lp-start="blank">${icon("file")}<strong>Standard steps</strong><small>Warm-up, teach, practise, check</small></button>
          <button type="button" class="lp-start-option" data-lp-start="copy">${icon("layers")}<strong>Copy a plan</strong><small>One of yours or a sample</small></button>
          ${student ? "" : `<button type="button" class="lp-start-option" data-lp-start="ai" ${edit.aiBusy ? "disabled" : ""}>${icon("sparkles")}<strong>${edit.aiBusy ? "Drafting…" : "Draft with AI"}</strong><small>Uses the class, chapter and objectives only</small></button>`}
        </div>
        ${edit.copyList ? `<div class="lp-copy-list">${edit.copyList.length ? edit.copyList.map((plan) => `<button type="button" class="lp-copy-item" data-lp-copy-from="${plan.id}">${plan.isSample ? epBadge("Sample", "purple") : planBadge(plan)}<strong>${escapeHtml(plan.title)}</strong><small>${escapeHtml(chapterLine(plan))}</small></button>`).join("") : '<p class="cl-muted">No plans to copy yet.</p>'}</div>` : ""}
      </section>` : ""}

      <section class="ep-card lp-panel" data-lp-section="lesson">
        <h3>${numbered()}The lesson</h3>
        <div class="ep-fields lp-fields">
          ${field("type", "Lesson type", `<select data-lp-field="lessonType"><option value="">Not chosen</option>${Object.entries(lessonTypeLabels).map(([key, label]) => `<option value="${key}" ${key === form.lessonType ? "selected" : ""}>${label}</option>`).join("")}</select>`)}
          ${field("duration", "Length (minutes)", `<input data-lp-field="durationMinutes" type="number" min="5" max="240" value="${escapeHtml(form.durationMinutes || "")}">`)}
          ${isSample ? "" : field("when", "Date and time (can be added later)", `<input data-lp-field="scheduledAt" type="datetime-local" value="${escapeHtml(form.scheduledAt)}">`)}
          ${isEducator() && form.lessonType === "live" && options.liveClasses.length ? field("live", "Live class (optional)", `<select data-lp-field="liveClassId"><option value="">Not linked</option>${options.liveClasses.map((item) => `<option value="${item.id}" ${item.id === form.liveClassId ? "selected" : ""}>${escapeHtml(item.title)} · ${escapeHtml(formatWhen(item.scheduledAt))}</option>`).join("")}</select>`) : ""}
        </div>
      </section>

      <section class="ep-card lp-panel" data-lp-section="steps">
        <div class="lp-panel-head"><h3>${icon("workflow")}Steps</h3><span class="lp-total ${minutes.ok ? "is-ok" : "is-off"}" data-lp-total>${minutes.text}</span></div>
        ${rowsEditor("steps", form.steps)}
      </section>

      <section class="ep-card lp-panel" data-lp-section="materials"><h3>${icon("folder-open")}Materials</h3>${rowsEditor("materials", form.materials)}</section>

      ${student ? "" : `<section class="ep-card lp-panel" data-lp-section="support">
        <h3>${icon("help")}Support</h3>
        <div class="ep-fields lp-fields">
          ${field("struggle", "If they struggle", `<textarea data-lp-support="struggle" rows="3" maxlength="1500">${escapeHtml(form.support.struggle)}</textarea>`)}
          ${field("challenge", "To stretch them", `<textarea data-lp-support="challenge" rows="3" maxlength="1500">${escapeHtml(form.support.challenge)}</textarea>`)}
        </div>
      </section>

      <section class="ep-card lp-panel" data-lp-section="homework">
        <label class="cl-switch"><input type="checkbox" data-lp-homework ${form.homeworkOn ? "checked" : ""}><span></span>Set homework</label>
        ${form.homeworkOn ? `<div class="ep-fields lp-fields">
          ${field("hw-title", "Homework title", `<input data-lp-hw="title" maxlength="160" value="${escapeHtml(form.homework.title)}">`)}
          ${isSample ? "" : field("hw-due", "Due (optional, 3 days after the lesson if empty)", `<input data-lp-hw="dueAt" type="datetime-local" value="${escapeHtml(form.homework.dueAt || "")}">`)}
          <label class="ep-field lp-wide"><span>What to do</span><textarea data-lp-hw="details" rows="3" maxlength="3000">${escapeHtml(form.homework.details)}</textarea></label>
        </div><p class="ep-caption">When the lesson is shared, the homework goes to the learners' Schoolwork. If neither the lesson nor the homework has a date, it goes there once you add one.</p>` : ""}
      </section>`}

      ${student && !chapter?.quizzes.length ? "" : `<section class="ep-card lp-panel" data-lp-section="check">
        <h3>${icon("clipboard-check")}${student ? "Check what I learned" : "Check and notes"}</h3>
        <div class="ep-fields lp-fields">
          ${chapter?.quizzes.length ? field("check", "Check with the chapter's Practice quiz", `<select data-lp-field="checkContentId"><option value="">No quiz</option>${chapter.quizzes.map((quiz) => `<option value="${quiz.id}" ${quiz.id === form.checkContentId ? "selected" : ""}>Practice quiz · ${quiz.questions} questions</option>`).join("")}</select>`) : ""}
          ${student ? "" : `<label class="ep-field lp-wide"><span>Tip for parents</span><textarea data-lp-field="parentTip" rows="2" maxlength="1500" placeholder="How a parent can help at home">${escapeHtml(form.parentTip)}</textarea></label>
          <label class="ep-field lp-wide"><span>${icon("lock")}Private notes (only you see these)</span><textarea data-lp-field="privateNotes" rows="2" maxlength="3000">${escapeHtml(form.privateNotes)}</textarea></label>`}
        </div>
      </section>`}

      <div class="ep-card lp-save">
        ${state.edit.materialId ? `<p class="ep-caption lp-wide">${icon("folder-open")}This plan goes with a file under review. It's shared and scheduled when the file is finalized.</p>
        <button class="ep-button ep-button-primary" type="submit" data-lp-save="draft">${icon("check")}${form.id ? "Save the plan" : "Save and add to the file"}</button>
        <a class="ep-button ep-button-quiet" href="#materials" data-lp-material-back="${escapeHtml(state.edit.materialId)}">Cancel</a>` : `
        ${!isSample && form.status === "draft" ? `<button class="ep-button ep-button-primary" type="submit" data-lp-save="schedule">${icon("send")}${student ? "Add to my lessons" : "Save and share"}</button>` : ""}
        <button class="ep-button ep-button-${isSample || form.status !== "draft" ? "primary" : "secondary"}" type="submit" data-lp-save="draft">${icon("file")}${form.id && form.status !== "draft" ? "Save changes" : isSample ? "Save sample plan" : "Save as draft"}</button>
        ${autosaves(edit) ? `<button class="ep-button ep-button-quiet" type="button" data-lp-discard aria-label="Delete draft" ${form.id ? "" : "hidden"}>${icon("trash")}Delete draft</button>` : '<a class="ep-button ep-button-quiet" href="#lesson-plans">Cancel</a>'}`}
        <p class="lp-saved ${edit.saveError ? "is-error" : ""}" data-lp-saved role="status">${escapeHtml(edit.saveText || startText(edit))}</p>
      </div>
    </form>`;
}

// Copies what's typed into the form state, so redraws keep it.
function readEditor() {
  const root = document.querySelector("[data-lp-editor]");
  if (!root || !state.edit) return;
  const form = state.edit.form;
  root.querySelectorAll("[data-lp-field]").forEach((input) => { form[input.dataset.lpField] = input.value; });
  root.querySelectorAll("[data-lp-support]").forEach((input) => { form.support[input.dataset.lpSupport] = input.value; });
  root.querySelectorAll("[data-lp-hw]").forEach((input) => { form.homework[input.dataset.lpHw] = input.value; });
  const learnerBoxes = [...root.querySelectorAll("[data-lp-learner]")];
  if (learnerBoxes.length) form.learnerIds = learnerBoxes.filter((box) => box.checked).map((box) => Number(box.value));
  const objectiveBoxes = [...root.querySelectorAll("[data-lp-objective]")];
  if (objectiveBoxes.length) form.objectiveIds = objectiveBoxes.filter((box) => box.checked).map((box) => box.value);
  for (const kind of ["steps", "materials"]) {
    form[kind] = [...root.querySelectorAll(`[data-lp-row="${kind}"]`)].map((row) => {
      const value = Object.fromEntries([...row.querySelectorAll("[data-k]")].map((input) => [input.dataset.k, input.value]));
      return kind === "steps" ? { title: value.title, minutes: Number(value.minutes) || 0, detail: value.detail } : { label: value.label, url: value.url };
    });
  }
}

function redrawEditor() {
  if (currentRoute() === "lesson-plan-edit") shell("lesson-plan-edit", renderEditor());
}

/* ---------- drafts save themselves ---------- */

const autosaveDelay = 2000;
const retryDelay = 15000;
// Changes to a shared lesson aren't saved while typing. They're kept here if someone leaves, until the page is reloaded.
const unsavedEdits = new Map();

// Sample plans are public at once, a shared lesson is already with families, and a draft in review is read by others: none of them save themselves.
const autosaves = (edit) => edit.form.status === "draft" && !makesSamples() && !edit.inReview;

function startText(edit) {
  if (autosaves(edit)) return edit.form.id ? "Draft. It saves by itself, and only you can see it." : "Saves by itself as a draft that only you can see.";
  return edit.form.id && !makesSamples() ? "Others can see this plan, so changes are saved only when you press Save." : "";
}

function saveStatus(edit, message, error = false) {
  Object.assign(edit, { saveText: message, saveError: error });
  if (edit !== state.edit) return;
  const line = document.querySelector("[data-lp-saved]");
  if (line) {
    line.textContent = message;
    line.classList.toggle("is-error", error);
  }
  const discard = document.querySelector("[data-lp-discard]");
  if (discard) discard.hidden = !edit.form.id;
}

// Something in the form changed.
function touchEditor() {
  const edit = state.edit;
  if (!edit) return;
  edit.dirty = true;
  if (!autosaves(edit)) return;
  clearTimeout(edit.timer);
  edit.timer = setTimeout(() => void saveDraft(edit), autosaveDelay);
}

// Saves one after another, so a new plan is never created twice. closing: the page may be about to go away.
function saveDraft(edit, { closing = false } = {}) {
  clearTimeout(edit.timer);
  if (!edit.dirty || !autosaves(edit)) return edit.saving;
  edit.saving = edit.saving.then(async () => {
    if (!edit.dirty || edit.done || edit.userId !== currentApiUserId()) return;
    const { form } = edit;
    const body = JSON.stringify({ ...planBody(edit), draft: true });
    edit.dirty = false;
    saveStatus(edit, "Saving…");
    try {
      // A browser finishes a small request even when the page closes.
      const options = { body, keepalive: closing && body.length < 20000 };
      if (form.id) await api(`/api/lesson-plans/${form.id}`, { method: "PUT", ...options });
      else {
        form.id = (await api("/api/lesson-plans", { method: "POST", ...options })).id;
        rememberDraft(edit);
      }
      saveStatus(edit, `Saved as a draft at ${formatWhen(new Date().toISOString(), { withDay: false })}.`);
    } catch (error) {
      edit.dirty = true;
      saveStatus(edit, `Not saved yet: ${error.message}`, true);
      if (!edit.left) edit.timer = setTimeout(() => void saveDraft(edit), retryDelay);
    }
  });
  return edit.saving;
}

// Reloading the page opens this draft again instead of an empty form.
function rememberDraft(edit) {
  if (edit !== state.edit || edit.left) return;
  edit.key = JSON.stringify({ id: edit.form.id, ...(edit.materialId ? { materialId: edit.materialId } : {}) });
  sessionStorage.setItem("edupilotPlanEdit", edit.key);
}

function leaveEditor() {
  const edit = state.edit;
  if (!edit || edit.left || edit.done) return;
  edit.left = true;
  if (autosaves(edit)) void saveDraft(edit);
  else if (edit.dirty && edit.form.id) {
    unsavedEdits.set(edit.form.id, { userId: edit.userId, form: edit.form });
    toast("Your changes aren't saved yet. Open Edit again to finish them.");
  }
}

window.addEventListener("hashchange", () => {
  if (currentRoute() !== "lesson-plan-edit") leaveEditor();
});
// Switching to another app on a phone can be the last thing the page hears.
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "hidden" && state.edit && !state.edit.left) void saveDraft(state.edit, { closing: true });
});
window.addEventListener("pagehide", () => {
  if (state.edit && !state.edit.left) void saveDraft(state.edit, { closing: true });
});
window.addEventListener("beforeunload", (event) => {
  const edit = state.edit;
  if ((edit && !edit.left && !edit.done && edit.dirty && !autosaves(edit)) || unsavedEdits.size) event.preventDefault();
});

// Goes back to the part of the form where the author stopped.
function openSection(name) {
  const target = name && name !== "who" ? document.querySelector(`[data-lp-section="${name}"]`) : null;
  if (!target) return;
  target.scrollIntoView({ block: "start" });
  target.classList.add("is-resumed");
  target.querySelector("input, select, textarea, button")?.focus({ preventScroll: true });
}

function planBody(edit = state.edit) {
  const { form } = edit;
  const chapterId = form.subjectMode === "typed" ? null : form.chapterId || null;
  const toIso = (value) => (value ? new Date(value).toISOString() : null);
  return {
    title: form.title.trim(), lessonType: form.lessonType || null, durationMinutes: Number(form.durationMinutes) || null,
    scheduledAt: makesSamples() ? null : toIso(form.scheduledAt),
    learnerIds: form.learnerIds,
    batchId: form.batchId || null, liveClassId: form.lessonType === "live" ? form.liveClassId || null : null,
    chapterId, topicId: chapterId ? form.topicId || null : null, subjectId: form.subjectMode === "typed" ? null : form.subjectId || null,
    subjectName: form.subjectMode === "typed" ? form.subjectName.trim() : "",
    objectiveIds: chapterId ? form.objectiveIds : [],
    customObjectives: form.customObjectives.split("\n").map((line) => line.trim()).filter(Boolean),
    materials: form.materials.filter((item) => item.label || item.url), steps: form.steps.filter((step) => step.title || step.detail).map((step) => ({ ...step, minutes: step.minutes || null })),
    support: form.support,
    homework: form.homeworkOn ? { title: form.homework.title, details: form.homework.details, dueAt: toIso(form.homework.dueAt) } : null,
    checkContentId: chapterId ? form.checkContentId || null : null, parentTip: form.parentTip, privateNotes: form.privateNotes, aiDrafted: form.aiDrafted,
    resumeSection: edit.section || "", materialId: edit.linked ? null : edit.materialId,
  };
}

async function loadEditorChapters() {
  const edit = state.edit;
  if (!edit.form.subjectId || edit.form.subjectMode === "typed") {
    edit.chapters = null;
    return;
  }
  edit.loadingChapters = true;
  redrawEditor();
  try {
    edit.chapters = await api(`/api/lesson-plans/chapters?subjectId=${encodeURIComponent(edit.form.subjectId)}`);
  } catch (error) {
    toast(error.message);
    edit.chapters = null;
  } finally {
    edit.loadingChapters = false;
  }
  if (!editorChapters().some((chapter) => chapter.id === edit.form.chapterId)) Object.assign(edit.form, { chapterId: "", topicId: "", objectiveIds: [], checkContentId: "" });
}

async function showEditor() {
  const route = "lesson-plan-edit";
  const key = sessionStorage.getItem("edupilotPlanEdit") || "{}";
  const previous = state.edit;
  // The page was drawn again while someone was typing: keep the form as it is.
  if (previous && !previous.left && !previous.done && previous.key === key && previous.userId === currentApiUserId()) return redrawEditor();
  state.edit = null;
  shell(route, epLoadingState("Opening the planner…"));
  try {
    await previous?.saving;
    const prefill = JSON.parse(key);
    const [options] = await Promise.all([api("/api/lesson-plans/options"), loadCurriculumOptions().catch(() => null)]);
    state.canPlan = true;
    if (prefill.chapterId && !prefill.subjectId && !prefill.id) {
      prefill.subjectId = (await api(`/api/learn/chapters/${encodeURIComponent(prefill.chapterId)}`)).chapter.subject.id;
    }
    let form = emptyForm(prefill);
    let plan = null;
    if (prefill.id) {
      ({ plan } = await api(`/api/lesson-plans/${encodeURIComponent(prefill.id)}`));
      if (!plan.canEdit) throw new Error("This lesson can't be changed. Copy it instead.");
      form = formFromPlan(plan);
    } else if (options.learners.length === 1 && !form.learnerIds.length) form.learnerIds = [options.learners[0].id];
    const unsaved = unsavedEdits.get(form.id);
    if (unsaved?.userId === currentApiUserId()) {
      form = { ...unsaved.form, status: form.status };
      toast("Your unsaved changes are back. Press Save changes to keep them.");
    }
    if (form.subjectId && form.subjectMode === "list" && !options.subjects.some((subject) => subject.id === form.subjectId)) {
      const library = curriculumOptions();
      for (const board of library?.boards || []) for (const grade of board.grades) {
        if (grade.subjects.some((subject) => subject.id === form.subjectId)) Object.assign(form, { subjectMode: "other", otherBoard: board.slug, otherGrade: grade.code });
      }
    }
    if (currentRoute() !== route) return;
    const edit = {
      form, options, chapters: null, copyList: null, aiBusy: false, key, userId: currentApiUserId(), isNew: !prefill.id,
      // linked: the file already has this plan. A draft that never got that far still remembers its file.
      materialId: prefill.materialId || plan?.materialId || null, linked: Boolean(plan?.inReview),
      inReview: Boolean(plan?.inReview), section: plan?.resumeSection || "", saving: Promise.resolve(), dirty: Boolean(unsaved),
    };
    state.edit = edit;
    unsavedEdits.delete(form.id);
    await loadEditorChapters();
    if (prefill.chapterId && !prefill.id) {
      const chapter = editorChapters().find((item) => item.id === prefill.chapterId);
      if (chapter) form.objectiveIds = chapter.objectives.map((objective) => objective.id);
    }
    if (currentRoute() !== route || state.edit !== edit) return;
    redrawEditor();
    if (plan?.status === "draft") openSection(edit.section);
  } catch (error) {
    if (currentRoute() === route) shell(route, errorCard("Planner unavailable", error));
  }
}

async function aiDraft() {
  readEditor();
  const edit = state.edit;
  const form = edit.form;
  const chapter = editorChapters().find((item) => item.id === form.chapterId);
  if (!chapter && !(form.subjectMode === "typed" && form.subjectName.trim())) return toast("Choose the chapter first, or type the subject.");
  edit.aiBusy = true;
  redrawEditor();
  try {
    const batch = edit.options.batches.find((item) => item.id === form.batchId);
    const learnerCount = new Set([...form.learnerIds, ...(batch?.learnerIds || [])]).size || 1;
    const { draft, message } = await api("/api/lesson-plans/ai-draft", {
      method: "POST",
      body: JSON.stringify({
        chapterId: chapter?.id || null, topicId: form.topicId || null, objectiveIds: form.objectiveIds, subjectName: form.subjectName,
        customObjectives: form.customObjectives.split("\n").map((line) => line.trim()).filter(Boolean),
        durationMinutes: Number(form.durationMinutes) || 40, lessonType: form.lessonType, learnerCount,
      }),
    });
    Object.assign(form, {
      title: form.title || draft.title, steps: draft.steps, materials: draft.materials.length ? draft.materials : form.materials,
      support: draft.support, parentTip: draft.parentTip || form.parentTip, aiDrafted: true,
    });
    touchEditor();
    if (draft.homework) Object.assign(form, { homeworkOn: true, homework: { ...form.homework, title: draft.homework.title, details: draft.homework.details } });
    toast(message);
  } catch (error) {
    toast(error.message);
  } finally {
    edit.aiBusy = false;
    if (edit === state.edit) redrawEditor();
  }
}

// Opens the part of the form with the missing answer.
function askFor(selector, message) {
  const input = document.querySelector(selector);
  input?.scrollIntoView({ block: "center" });
  input?.focus({ preventScroll: true });
  throw new Error(message);
}

async function saveEditor(mode) {
  readEditor();
  const edit = state.edit;
  const { form } = edit;
  const wasSaved = Boolean(form.id) && !edit.isNew;
  // "Save as draft" takes an unfinished plan; sharing, a file's plan and a sample need the title.
  const unfinished = mode === "draft" && autosaves(edit) && !edit.materialId;
  const body = planBody(edit);
  if (!unfinished && !body.title) askFor('[data-lp-field="title"]', "Give the lesson a title.");
  if ((mode === "schedule" || (form.id && form.status !== "draft")) && !isStudent() && !makesSamples() && !body.learnerIds.length && !body.batchId) {
    askFor("[data-lp-learner]", "Choose at least one child.");
  }
  clearTimeout(edit.timer);
  await edit.saving;
  const saved = JSON.stringify(unfinished ? { ...body, draft: true } : body);
  let result = {};
  if (form.id) result = await api(`/api/lesson-plans/${form.id}`, { method: "PUT", body: saved });
  else {
    form.id = (await api("/api/lesson-plans", { method: "POST", body: saved })).id;
    rememberDraft(edit);
  }
  const { id } = form;
  if (edit.materialId) {
    // A plan made from a file under review stays a draft; it's scheduled when the file is finalized.
    const { materialId } = edit;
    if (!edit.linked) await api(`/api/materials/${encodeURIComponent(materialId)}/plan`, { method: "POST", body: JSON.stringify({ planId: id }) });
    toast(edit.linked ? "Lesson plan saved." : "Lesson plan added to the file.");
    edit.done = true;
    sessionStorage.removeItem("edupilotPlanEdit");
    sessionStorage.setItem("edupilotMaterialOpen", materialId);
    window.location.hash = "materials";
    return;
  }
  if (mode === "schedule") {
    const shared = await api(`/api/lesson-plans/${id}/schedule`, { method: "POST", body: JSON.stringify({ scheduledAt: body.scheduledAt }) });
    toast(shared.message);
  } else {
    toast(form.status !== "draft" ? result.message : makesSamples() ? (wasSaved ? "Lesson plan saved." : "Sample plan saved.") : "Saved as a draft.");
  }
  edit.done = true;
  sessionStorage.removeItem("edupilotPlanEdit");
  openPlan(id);
}

/* ================= Entry, realtime, events ================= */

export async function renderLessonPlansPage(route, options = {}) {
  if (route === "lesson-plans") return showList(options);
  if (route === "lesson-plan") return showPlan(options);
  if (route === "lesson-plan-edit") return showEditor();
}

export function handleLessonPlansRealtime(message) {
  if (message.type !== "lesson-plans-updated") return;
  const route = currentRoute();
  if (route === "lesson-plans") void showList({ quiet: true });
  if (route === "study-plan" && role() === "student") void refreshStudyPlanLessons();
  if (route === "lesson-plan" && !state.marking && !state.teach && !state.scheduling) void showPlan({ quiet: true });
}

// A student ticks off their own lesson; there is nothing to fill in.
async function markOwnDone(plan) {
  toast((await api(`/api/lesson-plans/${plan.id}/taught`, { method: "POST", body: JSON.stringify({ result: "well" }) })).message);
  await showPlan({ quiet: true });
}

async function copyAndEdit(id) {
  const result = await api(`/api/lesson-plans/${id}/copy`, { method: "POST", body: JSON.stringify({}) });
  toast(result.message);
  openPlanEditor({ id: result.id });
}

document.addEventListener("click", async (event) => {
  const studyPlanLesson = currentRoute() === "study-plan" && event.target.closest("[data-lp-open]");
  if (studyPlanLesson) return openPlan(studyPlanLesson.dataset.lpOpen);
  if (!lessonPlanRoutes.has(currentRoute())) return;
  const target = event.target.closest("button, a");
  if (!target) return;
  const data = target.dataset;
  try {
    if (data.lpTab) {
      state.tab = data.lpTab;
      return void showList();
    }
    if ("lpNew" in data) return openPlanEditor({});
    if (data.lpWeek) {
      const current = state.week ? parseDay(state.week) : weekStart();
      state.week = data.lpWeek === "today" ? dayKey(weekStart()) : dayKey(addDays(current, data.lpWeek === "next" ? 7 : -7));
      return void shell("lesson-plans", renderList());
    }
    if (data.lpOpen) return openPlan(data.lpOpen);
    if (data.lpEdit) return openPlanEditor({ id: data.lpEdit });
    if (data.lpCopy) return void await copyAndEdit(data.lpCopy);
    if (data.lpChapter) {
      if (data.tab) sessionStorage.setItem("edupilotChapterTab", data.tab);
      return openChapter(data.lpChapter, data.subject);
    }
    const plan = state.plan?.plan;
    if ("lpSchedule" in data) {
      state.scheduling = true;
      redrawPlan();
      return document.querySelector("[data-lp-schedule-form] input")?.focus();
    }
    if ("lpScheduleClose" in data) {
      state.scheduling = false;
      return redrawPlan();
    }
    if ("lpMark" in data && isStudent()) return void await markOwnDone(plan);
    if ("lpMark" in data) {
      state.marking = true;
      return redrawPlan();
    }
    if ("lpMarkClose" in data) {
      state.marking = false;
      return redrawPlan();
    }
    if ("lpTeach" in data) {
      state.teach = { index: 0, remaining: (plan.steps[0]?.minutes || 0) * 60, running: false, done: [] };
      return redrawPlan();
    }
    if ("lpTeachClose" in data) {
      state.teach = null;
      return redrawPlan();
    }
    if (data.lpStep !== undefined) return goToStep(Number(data.lpStep));
    if ("lpTimer" in data) {
      state.teach.running = !state.teach.running;
      if (state.teach.running && !clockTimer) clockTimer = setInterval(tickClock, 1000);
      return redrawPlan();
    }
    if ("lpNext" in data) {
      if (!state.teach.done.includes(state.teach.index)) state.teach.done.push(state.teach.index);
      if (state.teach.index >= plan.steps.length - 1) {
        state.teach = null;
        if (isStudent()) return void await markOwnDone(plan);
        state.marking = true;
        return redrawPlan();
      }
      return goToStep(state.teach.index + 1);
    }
    if ("lpCancel" in data) {
      if (!window.confirm(isStudent() ? "Cancel this lesson?" : "Cancel this lesson? Families will be told.")) return;
      toast((await api(`/api/lesson-plans/${plan.id}/cancel`, { method: "POST", body: "{}" })).message);
      return void showPlan({ quiet: true });
    }
    if ("lpDelete" in data) {
      if (!window.confirm("Delete this plan? This can't be undone.")) return;
      toast((await api(`/api/lesson-plans/${plan.id}`, { method: "DELETE" })).message);
      window.location.hash = "lesson-plans";
      return;
    }
    if ("lpRevision" in data) {
      const result = await api(`/api/lesson-plans/${plan.id}/revision`, { method: "POST", body: "{}" });
      toast(result.message);
      state.revisionOffered = false;
      return openPlanEditor({ id: result.id });
    }
    // Editor
    if (!state.edit || currentRoute() !== "lesson-plan-edit") return;
    if ("lpDiscard" in data) {
      if (!window.confirm("Delete this draft? This can't be undone.")) return;
      const edit = state.edit;
      edit.done = true;
      clearTimeout(edit.timer);
      try {
        await edit.saving;
        toast((await api(`/api/lesson-plans/${edit.form.id}`, { method: "DELETE" })).message);
      } catch (error) {
        edit.done = false;
        throw error;
      }
      sessionStorage.removeItem("edupilotPlanEdit");
      window.location.hash = "lesson-plans";
      return;
    }
    if (data.lpAll) {
      // With a search, only the names shown are chosen or cleared.
      document.querySelectorAll("[data-lp-name]").forEach((chip) => {
        if (!chip.hidden) chip.querySelector("input").checked = data.lpAll === "on";
      });
      readEditor();
      showChosen();
      return touchEditor();
    }
    if (data.lpAdd) {
      readEditor();
      state.edit.form[data.lpAdd].push(data.lpAdd === "steps" ? { title: "", minutes: 5, detail: "" } : { label: "", url: "" });
      touchEditor();
      return redrawEditor();
    }
    if (data.lpRemove) {
      readEditor();
      state.edit.form[data.lpRemove].splice(Number(data.index), 1);
      touchEditor();
      return redrawEditor();
    }
    if (data.lpMove) {
      readEditor();
      const steps = state.edit.form.steps;
      const index = Number(data.index);
      [steps[index - 1], steps[index]] = [steps[index], steps[index - 1]];
      touchEditor();
      return redrawEditor();
    }
    if (data.lpStart === "blank") {
      readEditor();
      state.edit.form.steps = defaultSteps(state.edit.form.durationMinutes);
      state.edit.copyList = null;
      touchEditor();
      redrawEditor();
      return toast("Standard steps added. Edit them to fit your lesson.");
    }
    if (data.lpStart === "copy") {
      readEditor();
      const [mine, samples] = await Promise.all([api("/api/lesson-plans?view=mine"), api("/api/lesson-plans?view=samples")]);
      const chapterId = state.edit.form.chapterId;
      state.edit.copyList = [...samples.plans, ...mine.plans.filter((item) => item.status !== "cancelled" && item.id !== state.edit.form.id)]
        .sort((a, b) => Number(b.chapterId === chapterId) - Number(a.chapterId === chapterId)).slice(0, 30);
      return redrawEditor();
    }
    if (data.lpCopyFrom) {
      readEditor();
      const { plan: source } = await api(`/api/lesson-plans/${data.lpCopyFrom}`);
      const keep = state.edit.form;
      const copied = formFromPlan(source);
      state.edit.form = {
        ...copied, id: keep.id, status: "draft", title: copied.title || keep.title, scheduledAt: keep.scheduledAt, learnerIds: keep.learnerIds, batchId: keep.batchId, liveClassId: "",
        subjectId: copied.subjectId || keep.subjectId, subjectMode: copied.subjectId ? "list" : copied.subjectMode, otherBoard: keep.otherBoard, otherGrade: keep.otherGrade,
        privateNotes: "", aiDrafted: false,
      };
      if (state.edit.form.subjectId && !state.edit.options.subjects.some((subject) => subject.id === state.edit.form.subjectId)) state.edit.form.subjectMode = "other";
      state.edit.copyList = null;
      await loadEditorChapters();
      touchEditor();
      redrawEditor();
      return toast("Copied. Check it and change anything you need.");
    }
    if (data.lpStart === "ai") return void await aiDraft();
  } catch (error) {
    toast(error.message);
  }
});

document.addEventListener("change", async (event) => {
  const target = event.target;
  if (target.closest?.("[data-lp-filter]")) {
    if (target.dataset.lpFilter === "status") state.filterStatus = target.value;
    else state.filterLearner = target.value;
    return shell("lesson-plans", renderList());
  }
  if (!state.edit || currentRoute() !== "lesson-plan-edit") return;
  const form = state.edit.form;
  if (target.matches("[data-lp-subject]")) {
    readEditor();
    if (target.value === "__other") Object.assign(form, { subjectMode: "other", subjectId: "", chapterId: "" });
    else if (target.value === "__typed") Object.assign(form, { subjectMode: "typed", subjectId: "", chapterId: "", objectiveIds: [] });
    else Object.assign(form, { subjectMode: "list", subjectId: target.value, chapterId: "" });
    await loadEditorChapters();
    return redrawEditor();
  }
  if (target.matches("[data-lp-other]")) {
    readEditor();
    const which = target.dataset.lpOther;
    if (which === "board") Object.assign(form, { otherBoard: target.value, otherGrade: "", subjectId: "", chapterId: "" });
    if (which === "grade") Object.assign(form, { otherGrade: target.value, subjectId: "", chapterId: "" });
    if (which === "subject") Object.assign(form, { subjectId: target.value, chapterId: "" });
    if (which === "subject") await loadEditorChapters();
    return redrawEditor();
  }
  if (target.matches("[data-lp-chapter]")) {
    readEditor();
    form.chapterId = target.value;
    const chapter = editorChapters().find((item) => item.id === form.chapterId);
    Object.assign(form, { topicId: "", objectiveIds: chapter ? chapter.objectives.map((objective) => objective.id) : [], checkContentId: chapter?.quizzes[0]?.id || "" });
    if (chapter && !form.title) form.title = chapter.title;
    return redrawEditor();
  }
  if (target.matches("[data-lp-homework]")) {
    readEditor();
    form.homeworkOn = target.checked;
    return redrawEditor();
  }
  if (target.matches('[data-lp-field="lessonType"], [data-lp-field="batchId"]')) {
    readEditor();
    return redrawEditor();
  }
});

function showChosen() {
  const boxes = [...document.querySelectorAll("[data-lp-learner]")];
  const line = document.querySelector("[data-lp-chosen]");
  if (line) line.textContent = `${boxes.filter((box) => box.checked).length} of ${boxes.length} chosen`;
}

// Every keystroke and choice in the form is kept, so nothing is lost when the page changes.
document.addEventListener("input", (event) => {
  if (!state.edit || !event.target.closest?.("[data-lp-editor]")) return;
  if (event.target.matches("[data-lp-learner-search]")) {
    const words = event.target.value.toLowerCase().split(/\s+/).filter(Boolean);
    const chips = [...document.querySelectorAll("[data-lp-name]")];
    chips.forEach((chip) => { chip.hidden = !words.every((word) => chip.dataset.lpName.includes(word)); });
    document.querySelector("[data-lp-none]").hidden = chips.some((chip) => !chip.hidden);
    return;
  }
  readEditor();
  if (event.target.matches("[data-lp-learner]")) showChosen();
  if (event.target.matches('[data-lp-field="durationMinutes"], [data-k="minutes"]')) {
    const total = document.querySelector("[data-lp-total]");
    const minutes = stepMinutes(state.edit.form);
    total.textContent = minutes.text;
    total.classList.toggle("is-ok", minutes.ok);
    total.classList.toggle("is-off", !minutes.ok);
  }
  touchEditor();
});

// Remembers the part of the form someone is working in, to reopen the draft there.
document.addEventListener("focusin", (event) => {
  const section = event.target.closest?.("[data-lp-editor] [data-lp-section]");
  if (section && state.edit) state.edit.section = section.dataset.lpSection;
});

document.addEventListener("submit", async (event) => {
  const editor = event.target.closest("[data-lp-editor]");
  const schedule = event.target.closest("[data-lp-schedule-form]");
  const mark = event.target.closest("[data-lp-mark-form]");
  if (!editor && !schedule && !mark) return;
  event.preventDefault();
  const buttons = [...event.target.querySelectorAll('[type="submit"]')];
  buttons.forEach((button) => { button.disabled = true; });
  try {
    if (editor) return void await saveEditor(event.submitter?.dataset.lpSave || "draft");
    const plan = state.plan.plan;
    if (schedule) {
      const value = new FormData(schedule).get("scheduledAt");
      const result = await api(`/api/lesson-plans/${plan.id}/schedule`, { method: "POST", body: JSON.stringify({ scheduledAt: value ? new Date(value).toISOString() : null }) });
      state.scheduling = false;
      toast(result.message);
      return void await showPlan({ quiet: true });
    }
    const data = new FormData(mark);
    const attendance = {};
    const objectiveResults = {};
    for (const learner of plan.learners) {
      attendance[learner.id] = data.get(`attend-${learner.id}`) || "present";
      objectiveResults[learner.id] = {};
      for (const objective of plan.objectives) {
        const value = data.get(`obj-${learner.id}-${objective.id}`);
        if (value) objectiveResults[learner.id][objective.id] = value;
      }
    }
    const result = await api(`/api/lesson-plans/${plan.id}/taught`, {
      method: "POST", body: JSON.stringify({ result: data.get("result"), parentNote: data.get("parentNote"), attendance, objectiveResults }),
    });
    state.marking = false;
    state.revisionOffered = result.revisionOffered;
    toast(result.message);
    await showPlan({ quiet: true });
  } catch (error) {
    toast(error.message);
  } finally {
    buttons.forEach((button) => { if (button.isConnected) button.disabled = false; });
  }
});

// Cancel from a plan made for a file goes back to that file.
document.addEventListener("click", (event) => {
  const back = event.target.closest?.("[data-lp-material-back]");
  if (!back) return;
  sessionStorage.removeItem("edupilotPlanEdit");
  sessionStorage.setItem("edupilotMaterialOpen", back.dataset.lpMaterialBack);
});
