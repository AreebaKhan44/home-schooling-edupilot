// A66 Academic year (Parent portal → Teach my children, route #academic-year).
// The parent sets each child's school year once: dates, school days, terms, holidays and breaks.
// The timetables mark the days off, attendance doesn't count them as absences, and a new learning
// plan can take its dates from a term. Teachers and children see it, view only, in Learning week.
// Server: /api/teach/academic-year (academic-year-routes.js). Styles: ay-* in client/styles/teach.css.
import { icon, escapeHtml } from "../utils.js";
import { epBadge, epEmptyState, epProgress, epStat } from "../components/ui-kit.js";
import {
  api, toast, currentRoute, role, teachShell, hero, messageCard, errorCard, loading, modalFrame, setModal, closeModal, setStatus,
  loadLearners, chosenLearner, chooseLearner, learnerPicker, formatDay, daysAway, dateRange, formObject, busy,
} from "../components/teach-common.js";

export const academicYearRoutes = new Set(["academic-year"]);

const title = "Academic year";
const subtitle = "TEACH · SCHOOL YEAR, TERMS AND HOLIDAYS FOR EACH CHILD";
const dayNames = [["mon", "Mon"], ["tue", "Tue"], ["wed", "Wed"], ["thu", "Thu"], ["fri", "Fri"], ["sat", "Sat"], ["sun", "Sun"]];
// Names only: the parent enters the dates, because they change every year.
const holidayNames = ["Eid ul-Fitr", "Eid ul-Adha", "Ashura", "Eid Milad un-Nabi", "Pakistan Day", "Independence Day", "Iqbal Day", "Quaid-e-Azam Day", "Kashmir Day", "Labour Day", "Summer break", "Winter break", "Spring break", "Family trip"];

const state = { learners: [], learner: null, data: null, earlier: [], yearId: null, error: null };
let loadToken = 0;

export async function renderAcademicYearPage({ quiet = false } = {}) {
  const token = ++loadToken;
  if (!quiet) teachShell(title, subtitle, loading("Loading the school year…"));
  try {
    state.learners = await loadLearners();
    state.learner = chosenLearner(state.learners);
    state.error = null;
    if (state.learner) {
      [state.data, state.earlier] = await Promise.all([
        api(`/api/teach/academic-year?learnerId=${state.learner.id}`),
        // Plans sent through the old form that this screen replaced. They stay readable.
        api("/api/home-school/family-records?kind=academic_plan").then((result) => result.records).catch(() => []),
      ]);
    }
  } catch (error) {
    state.error = error;
  }
  if (token !== loadToken || !academicYearRoutes.has(currentRoute())) return;
  if (state.error) teachShell(title, subtitle, errorCard(state.error));
  else if (!state.learner) {
    teachShell(title, subtitle, messageCard("Add your child first", "Link or create your child's account in Child access, then set their school year.",
      '<a class="ep-button ep-button-primary" href="#family-setup">Open Child access</a>'));
  } else teachShell(title, subtitle, view());
}

const refresh = () => void renderAcademicYearPage({ quiet: true });

export function handleAcademicYearRealtime(message) {
  if (message.type !== "teach-updated" || !academicYearRoutes.has(currentRoute()) || role() !== "parent") return;
  if (!document.querySelector("[data-th-modal-host] .cl-modal")) refresh();
}

/* ---------- the page ---------- */

// The year picked, else the current one, else the next, else the latest.
function chosenYear() {
  const { years, today } = state.data;
  return years.find((year) => year.id === state.yearId) || years.find((year) => year.endDate >= today) || years.at(-1) || null;
}

function view() {
  const { years } = state.data;
  const year = chosenYear();
  return `${hero("book-open", title, `Set ${state.learner.name}'s school year once. Holidays then show in the timetable and never count as absences.`,
    year ? `<button class="ep-button ep-button-secondary" type="button" data-ay-new>${icon("plus")}New school year</button>` : "")}
    <div class="ep-card lh-bar">
      ${years.length > 1 ? `<label class="lh-learner"><span>${icon("calendar")}School year</span><select data-ay-year>${years.map((item) => `<option value="${item.id}" ${item.id === year.id ? "selected" : ""}>${escapeHtml(item.title)}</option>`).join("")}</select></label>`
        : `<span class="cl-muted">${years.length ? "" : "No school year yet"}</span>`}
      ${learnerPicker(state.learners, state.learner)}
    </div>
    ${year ? yearView(year) : emptyView()}
    ${earlierView()}`;
}

function emptyView() {
  const ready = state.data.otherChildren.filter((child) => child.years.length);
  return epEmptyState({
    title: "No school year yet",
    text: `Choose when ${state.learner.name}'s school year starts and ends and the days you teach, then add terms and holidays.`,
    action: `<div class="cl-actions ay-empty-actions"><button class="ep-button ep-button-primary" type="button" data-ay-new>${icon("plus")}Set up the school year</button>
      ${ready.map((child) => `<button class="ep-button ep-button-secondary" type="button" data-ay-use="${child.years.at(-1).id}">${icon("users")}Use ${escapeHtml(child.name)}'s ${escapeHtml(child.years.at(-1).title)}</button>`).join("")}</div>`,
  });
}

// "Holiday · now", "Next holiday · in 6 days".
const whenLabel = (name, item) => (!item ? `Next ${name} · none added` : item.now ? `${name[0].toUpperCase()}${name.slice(1)} · now` : `Next ${name} · ${daysAway(item.inDays)}`);

function yearView(year) {
  const { schoolDays, today, otherChildren } = state.data;
  const { progress } = year;
  const status = today < year.startDate ? epBadge("Not started yet", "blue", "clock") : today > year.endDate ? epBadge("Finished", "slate", "check") : epBadge("This year", "green", "circle-check");
  return `<section class="ep-card th-plan-head">
      <div class="cl-row"><div class="cl-grow"><p class="cl-eyebrow">${escapeHtml(dateRange(year.startDate, year.endDate))}</p><h3>${escapeHtml(year.title)}</h3></div>
        ${status}
        <div class="cl-actions">
          <button class="ep-button ep-button-secondary" type="button" data-ay-edit>${icon("pencil")}Edit</button>
          ${otherChildren.length ? `<button class="ep-button ep-button-secondary" type="button" data-ay-copy>${icon("users")}Copy to my other children</button>` : ""}
          <button class="ep-icon-button" type="button" data-ay-delete aria-label="Delete ${escapeHtml(year.title)}">${icon("trash")}</button>
        </div></div>
      <div class="ay-days" role="group" aria-label="School days">${dayNames.map(([key, label]) => `<span class="${schoolDays.includes(key) ? "is-on" : ""}">${label}<span class="sr-only">${schoolDays.includes(key) ? " school day" : " day off"}</span></span>`).join("")}
        ${schoolDays.length ? "" : `<small class="cl-muted">No school days chosen, so only holidays count as days off. Use Edit to choose them.</small>`}</div>
      ${progress.total ? epProgress(progress.done, progress.total, `${progress.done} of ${progress.total} school days done`) : ""}
    </section>
    <div class="ep-stats th-report-stats">
      ${epStat({ value: year.term ? year.term.title : "–", label: whenLabel("term", year.term), iconName: "book-open", tone: "blue" })}
      ${epStat({ value: year.holiday ? year.holiday.title : "–", label: whenLabel("holiday", year.holiday), iconName: "calendar", tone: "teal" })}
      ${epStat({ value: String(progress.left), label: "School days left", iconName: "clock", tone: "purple" })}
    </div>
    <div class="ay-columns">
      ${datesCard(year.terms, { kind: "term", heading: "Terms", iconName: "book-open", add: "Add term", empty: "Add your terms, and new learning plans can take their dates from them." })}
      ${datesCard(year.holidays, { kind: "holiday", heading: "Holidays and breaks", iconName: "calendar", add: "Add holiday", empty: "Add Eid, public holidays, breaks and family trips." })}
    </div>
    <p class="cl-muted th-note">${icon("info")}<span class="cl-grow">Used in <a href="#teach-timetable">Timetable</a>, <a href="#timetable-attendance">Attendance</a> and <a href="#teach-plan">Learning plan</a>. ${escapeHtml(state.learner.name)} sees the term and next holiday in My week.</span></p>`;
}

function datesCard(items, { kind, heading, iconName, add, empty }) {
  const { today } = state.data;
  return `<section class="ep-card at-card"><div class="cl-row"><h4 class="th-subhead cl-grow">${icon(iconName)}${heading}</h4>
      <button class="ep-button ep-button-primary cl-small" type="button" data-ay-add="${kind}">${icon("plus")}${add}</button></div>
    ${items.length ? `<ul class="th-list">${items.map((item) => `<li class="${item.endDate < today ? "ay-past" : ""}">
      <span class="th-grow"><strong>${escapeHtml(item.title)}</strong><small>${escapeHtml(dateRange(item.startDate, item.endDate))}</small></span>
      ${item.startDate <= today && item.endDate >= today ? epBadge("Now", "green") : ""}
      <span class="ay-actions"><button class="ep-icon-button" type="button" data-ay-change="${item.id}" aria-label="Edit ${escapeHtml(item.title)}">${icon("pencil")}</button>
      <button class="ep-icon-button" type="button" data-ay-remove="${item.id}" aria-label="Delete ${escapeHtml(item.title)}">${icon("trash")}</button></span></li>`).join("")}</ul>`
      : `<p class="cl-muted">${empty}</p>`}
  </section>`;
}

const earlierLabels = { academicYear: "Academic year", semester: "Term", curriculum: "Curriculum", board: "Board", schoolName: "School", grade: "Grade", subjects: "Subjects", books: "Books", annualGoal: "Annual goals", weeklyHours: "Hours per week", chapter: "Topic", objectives: "Objectives" };

function earlierView() {
  const own = state.earlier.filter((record) => Number(record.learner_id) === state.learner.id);
  if (!own.length) return "";
  return `<details class="ep-card ay-earlier"><summary>Earlier academic plans (${own.length})</summary>
    <p class="cl-muted">Sent with the old form. They are kept here to read.</p>
    ${own.map((record) => `<article><h4>${escapeHtml(record.title)}</h4><small class="cl-muted">${escapeHtml(formatDay(record.created_at))}</small>
      <dl>${Object.entries(record.details || {}).filter(([key, value]) => earlierLabels[key] && value).map(([key, value]) => `<div><dt>${earlierLabels[key]}</dt><dd class="th-pre">${escapeHtml(String(value))}</dd></div>`).join("")}</dl>
      ${(record.messages || []).map((item) => `<p class="th-comment">${icon("message")}<span><strong>${escapeHtml(item.authorName)}:</strong> ${escapeHtml(item.message)}</span></p>`).join("")}</article>`).join("")}
  </details>`;
}

/* ---------- forms ---------- */

const eyebrow = () => `TEACH · ${state.learner.name.toUpperCase()}`;

function yearForm(year = null) {
  const days = state.data.schoolDays.length || year ? state.data.schoolDays : ["mon", "tue", "wed", "thu", "fri"];
  setModal(modalFrame(year ? "Edit school year" : "New school year", eyebrow(), `<form class="cl-form" data-ay-form="year" data-id="${year?.id || ""}">
    <div class="cl-form-fields"><label class="ep-field"><span>First day</span><input type="date" name="startDate" required value="${year?.startDate || ""}"></label>
      <label class="ep-field"><span>Last day</span><input type="date" name="endDate" required value="${year?.endDate || ""}"></label></div>
    <label class="ep-field"><span>Name (optional)</span><input name="title" maxlength="120" value="${escapeHtml(year?.title || "")}" placeholder="For example: 2026–27"></label>
    <fieldset class="th-fieldset"><legend>School days</legend><div class="th-checks">${dayNames.map(([key, label]) => `<label class="th-check"><input type="checkbox" name="schoolDays" value="${key}" ${days.includes(key) ? "checked" : ""}><span>${label}</span></label>`).join("")}</div>
      <small class="cl-muted">The same school days as in Home-school setup. Changing them here changes them there too.</small></fieldset>
    <div class="cl-form-actions"><button class="ep-button ep-button-primary" type="submit">${icon("check")}Save</button></div>
  </form>`));
}

function dateForm(kind, item = null) {
  const year = chosenYear();
  const term = kind === "term";
  const limits = `min="${year.startDate}" max="${year.endDate}"`;
  const nextTerm = `Term ${year.terms.length + 1}`;
  setModal(modalFrame(`${item ? "Edit" : "Add"} ${term ? "term" : "holiday or break"}`, eyebrow(), `<form class="cl-form" data-ay-form="date" data-kind="${kind}" data-id="${item?.id || ""}">
    <label class="ep-field"><span>Name</span><input name="title" maxlength="120" value="${escapeHtml(item?.title || (term ? nextTerm : ""))}" ${term ? "" : 'list="ay-holidays"'} placeholder="${term ? "For example: Term 1" : "For example: Winter break"}">
      ${term ? "" : `<datalist id="ay-holidays">${holidayNames.map((name) => `<option value="${escapeHtml(name)}"></option>`).join("")}</datalist>`}</label>
    <div class="cl-form-fields"><label class="ep-field"><span>First day</span><input type="date" name="startDate" required ${limits} value="${item?.startDate || ""}"></label>
      <label class="ep-field"><span>Last day${term ? "" : " (leave empty for one day)"}</span><input type="date" name="endDate" ${term ? "required" : ""} ${limits} value="${item && (term || item.endDate !== item.startDate) ? item.endDate : ""}"></label></div>
    <p class="cl-muted">Inside the school year: ${escapeHtml(dateRange(year.startDate, year.endDate))}.</p>
    <div class="cl-form-actions"><button class="ep-button ep-button-primary" type="submit">${icon("check")}Save</button></div>
  </form>`));
}

const clashOf = (child, year) => child.years.filter((item) => item.startDate <= year.endDate && year.startDate <= item.endDate);

function copyForm() {
  const year = chosenYear();
  setModal(modalFrame("Copy to my other children", year.title.toUpperCase(), `<form class="cl-form" data-ay-form="copy">
    <p class="cl-muted">Copies the dates, school days, terms and holidays. You can then change them for each child.</p>
    <div class="th-suggest-list">${state.data.otherChildren.map((child) => {
      const clash = clashOf(child, year);
      return `<label class="th-check"><input type="checkbox" name="child" value="${child.id}" ${clash.length ? "" : "checked"}><span class="th-grow"><strong>${escapeHtml(child.name)}</strong>
        ${clash.length ? `<small>Replaces ${escapeHtml(clash.map((item) => item.title).join(", "))}, with its terms and holidays</small>` : ""}</span></label>`;
    }).join("")}</div>
    <div class="cl-form-actions"><button class="ep-button ep-button-primary" type="submit">${icon("users")}Copy</button></div>
  </form>`));
}

/* ---------- events ---------- */

const active = () => academicYearRoutes.has(currentRoute()) && role() === "parent";
const findDate = (id) => {
  const year = chosenYear();
  const term = year?.terms.find((item) => item.id === id);
  return term ? { kind: "term", item: term } : { kind: "holiday", item: year?.holidays.find((item) => item.id === id) };
};

async function run(button, task) {
  await busy(button, async () => {
    try {
      toast((await task()).message);
      refresh();
    } catch (error) { toast(error.message); }
  });
}

document.addEventListener("click", async (event) => {
  const target = event.target.closest("button");
  if (!target || !active()) return;
  const data = target.dataset;
  if ("thClose" in data) return closeModal();
  if ("thRetry" in data) return void renderAcademicYearPage();
  if (!state.data) return;
  const year = chosenYear();
  if ("ayNew" in data) return yearForm();
  if ("ayEdit" in data && year) return yearForm(year);
  if ("ayCopy" in data && year) return copyForm();
  if (data.ayAdd && year) return dateForm(data.ayAdd);
  if (data.ayChange) {
    const { kind, item } = findDate(data.ayChange);
    if (item) dateForm(kind, item);
    return;
  }
  if (data.ayUse) {
    return run(target, () => api(`/api/teach/academic-year/${data.ayUse}/copy`, { method: "POST", body: JSON.stringify({ learnerIds: [state.learner.id] }) }));
  }
  if (data.ayRemove) {
    const { item } = findDate(data.ayRemove);
    if (!item || !window.confirm(`Delete "${item.title}"?`)) return;
    return run(target, () => api(`/api/teach/academic-dates/${item.id}`, { method: "DELETE" }));
  }
  if ("ayDelete" in data && year) {
    if (!window.confirm(`Delete ${state.learner.name}'s school year "${year.title}" with its terms and holidays? Lessons and attendance records stay.`)) return;
    return run(target, () => api(`/api/teach/academic-year/${year.id}`, { method: "DELETE" }));
  }
});

document.addEventListener("change", (event) => {
  if (!active()) return;
  if (event.target.matches("[data-th-learner]")) {
    chooseLearner(event.target.value);
    state.yearId = null;
    refresh();
  } else if (event.target.matches("[data-ay-year]")) {
    state.yearId = event.target.value;
    refresh();
  }
});

document.addEventListener("submit", async (event) => {
  const form = event.target.closest("[data-ay-form]");
  if (!form) return;
  event.preventDefault();
  const kind = form.dataset.ayForm;
  const { id } = form.dataset;
  const body = formObject(form);
  const year = chosenYear();
  await busy(form.querySelector("[type=submit]"), async () => {
    try {
      let result;
      if (kind === "year") {
        const payload = { learnerId: state.learner.id, title: body.title, startDate: body.startDate, endDate: body.endDate, schoolDays: new FormData(form).getAll("schoolDays") };
        result = await api(id ? `/api/teach/academic-year/${id}` : "/api/teach/academic-year", { method: id ? "PATCH" : "POST", body: JSON.stringify(payload) });
        if (result.id) state.yearId = result.id;
      } else if (kind === "date") {
        const payload = { kind: form.dataset.kind, title: body.title, startDate: body.startDate, endDate: body.endDate };
        result = await api(id ? `/api/teach/academic-dates/${id}` : `/api/teach/academic-year/${year.id}/dates`, { method: id ? "PATCH" : "POST", body: JSON.stringify(payload) });
      } else {
        const learnerIds = new FormData(form).getAll("child").map(Number);
        if (!learnerIds.length) return setStatus("Tick at least one child.");
        // The form has already said which years would be replaced.
        result = await api(`/api/teach/academic-year/${year.id}/copy`, { method: "POST", body: JSON.stringify({ learnerIds, replace: true }) });
      }
      closeModal();
      toast(result.message);
      refresh();
    } catch (error) {
      setStatus(error.message);
    }
  });
});
