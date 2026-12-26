// Parent portal → Family → Exam pathways (route #home-exams), and the child's read-only
// "Exams I'm preparing for" panel in Student → My subjects.
// A pathway is the parent's own record of an outside exam: board, country, subjects,
// eligibility, official source, registration deadline and exam date. EduPilot doesn't verify it.
// Server: /api/teach/exam-pathways (exam-pathway-routes.js). Styles: xp-* in client/styles/teach.css.
import { icon, escapeHtml } from "../utils.js";
import { epBadge, epEmptyState, epStat } from "../components/ui-kit.js";
import {
  api, toast, currentRoute, role, teachShell, hero, messageCard, errorCard, loading, modalFrame, setModal, closeModal, setStatus,
  loadLearners, chosenLearner, learnerPicker, formatDay, todayKey, formObject, busy,
} from "../components/teach-common.js";

export const examRoutes = new Set(["home-exams"]);

const TITLE = ["Exam pathways", "FAMILY · OUTSIDE EXAMS YOUR CHILD IS PREPARING FOR"];
const eligibilityTones = { not_checked: "slate", contacted: "orange", confirmed: "green" };
const registrationTones = { not_started: "slate", in_progress: "orange", registered: "green" };
const examSuggestions = ["Matric (SSC) Part I", "Matric (SSC) Part II", "Intermediate (HSSC) Part I", "Intermediate (HSSC) Part II", "O Level", "A Level", "IGCSE", "SAT"];

const state = { learners: [], learner: null, data: null, error: null };
let loadToken = 0;
const refresh = () => window.dispatchEvent(new Event("teach-refresh"));

const daysUntil = (key, today) => Math.round((Date.parse(`${key}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86400000);

function deadlineBadge(pathway, today) {
  if (!pathway.registrationDeadline) return "";
  if (pathway.registrationStatus === "registered") return epBadge("Registered", "green", "check");
  const days = daysUntil(pathway.registrationDeadline, today);
  if (days < 0) return epBadge("Deadline passed", "slate", "clock");
  if (days === 0) return epBadge("Closes today", "orange", "clock");
  return epBadge(days === 1 ? "Closes tomorrow" : `Closes in ${days} days`, days <= 14 ? "orange" : "blue", "clock");
}

const isLink = (text) => /^https:\/\/\S+$/i.test(text);

function sourceMarkup(source) {
  if (!source) return "";
  return isLink(source)
    ? `<a href="${escapeHtml(source)}" target="_blank" rel="noopener noreferrer">${icon("external")}${escapeHtml(source.replace(/^https:\/\//i, ""))}</a>`
    : escapeHtml(source);
}

function datesList(pathway) {
  const rows = [
    ["calendar-check", "Registration deadline", pathway.registrationDeadline ? formatDay(pathway.registrationDeadline) : "Not recorded"],
    ["calendar", "Exam date", pathway.examDate ? formatDay(pathway.examDate) : "Not recorded"],
    ["clock", "Last checked with the provider", pathway.lastChecked ? formatDay(pathway.lastChecked) : "Not recorded"],
  ];
  return `<dl class="xp-dates">${rows.map(([iconName, label, value]) => `<div><dt>${icon(iconName)}${label}</dt><dd>${escapeHtml(value)}</dd></div>`).join("")}</dl>`;
}

function checklistMarkup(pathway) {
  const done = pathway.checklist.filter((item) => item.done).length;
  return `<div class="xp-checklist"><p class="xp-checklist-head"><strong>Checklist</strong><small>${done} of ${pathway.checklist.length} recorded</small></p>
    <ul>${pathway.checklist.map((item) => `<li class="${item.done ? "is-done" : ""}">${icon(item.done ? "circle-check" : "help")}<span>${escapeHtml(item.label)}</span></li>`).join("")}</ul></div>`;
}

function pathwayCard(pathway, today) {
  return `<article class="ep-card xp-card">
    <header class="xp-head">
      <div class="xp-title"><h3>${escapeHtml(pathway.examName)}</h3><small>${escapeHtml(pathway.board)} · ${escapeHtml(pathway.jurisdiction)}</small></div>
      <div class="xp-badges">${deadlineBadge(pathway, today)}</div>
    </header>
    <div class="xp-status">
      ${epBadge(`Eligibility: ${pathway.eligibilityLabel}`, eligibilityTones[pathway.eligibility], "shield")}
      ${epBadge(`Registration: ${pathway.registrationLabel}`, registrationTones[pathway.registrationStatus], "flag")}
    </div>
    ${pathway.subjects.length ? `<div class="th-chips">${pathway.subjects.map((subject) => `<span class="ep-badge ep-tone-blue">${escapeHtml(subject)}</span>`).join("")}</div>` : ""}
    <div class="xp-body">
      <div>${datesList(pathway)}
        ${pathway.source ? `<p class="xp-source">${icon("globe")}<span><strong>Official source or contact:</strong> ${sourceMarkup(pathway.source)}</span></p>` : ""}
        ${pathway.notes ? `<p class="th-pre xp-notes">${escapeHtml(pathway.notes)}</p>` : ""}
      </div>
      ${checklistMarkup(pathway)}
    </div>
    <footer class="xp-foot">
      <small class="cl-muted">${pathway.updatedBy ? `Last changed by ${escapeHtml(pathway.updatedBy)}` : ""}</small>
      <span class="cl-actions">
        <button class="ep-button ep-button-secondary" type="button" data-xp-edit="${pathway.id}">${icon("pencil")}Edit</button>
        <button class="ep-button ep-button-ghost" type="button" data-xp-delete="${pathway.id}">${icon("trash")}Delete</button>
      </span>
    </footer>
  </article>`;
}

function pageView() {
  const { pathways, today } = state.data;
  const learner = state.learner;
  const registered = pathways.filter((pathway) => pathway.registrationStatus === "registered").length;
  const upcoming = pathways
    .filter((pathway) => pathway.registrationDeadline && pathway.registrationStatus !== "registered" && daysUntil(pathway.registrationDeadline, today) >= 0)
    .sort((a, b) => a.registrationDeadline.localeCompare(b.registrationDeadline))[0];
  return `${hero("award", "Exam pathways", `Keep track of the outside exams ${learner.name} is preparing for: the board, eligibility, registration and dates. You get a reminder 14 days and 3 days before a registration deadline.`,
    `<button class="ep-button ep-button-primary" type="button" data-xp-new>${icon("plus")}Add an exam</button>`)}
    <div class="ep-card lh-bar">${learnerPicker(state.learners, learner)}</div>
    <div class="ep-notice ep-notice-line ep-tone-blue">${icon("shield")}<span>EduPilot is not a registered school or exam board and doesn't check these details. Confirm eligibility, subjects, practicals and registration with the board or provider and your local authority.</span></div>
    ${pathways.length ? `<div class="ep-grid ep-stats">
        ${epStat({ value: String(pathways.length), label: pathways.length === 1 ? "Exam recorded" : "Exams recorded", iconName: "award", tone: "blue" })}
        ${epStat({ value: String(registered), label: "Registered", iconName: "circle-check", tone: "green" })}
        ${epStat({ value: upcoming ? formatDay(upcoming.registrationDeadline, { day: "numeric", month: "short" }) : "None", label: upcoming ? `Next deadline · ${upcoming.examName}` : "No deadline coming up", iconName: "calendar-check", tone: "orange" })}
      </div>
      <div class="xp-list">${pathways.map((pathway) => pathwayCard(pathway, today)).join("")}</div>`
      : epEmptyState({
        title: "No exams recorded yet",
        text: `Add an exam ${learner.name} will sit, such as Matric, O Level or IGCSE, with its board and registration deadline.`,
        action: `<button class="ep-button ep-button-primary" type="button" data-xp-new>${icon("plus")}Add an exam</button>`,
      })}`;
}

function options(labels, chosen) {
  return Object.entries(labels).map(([value, label]) => `<option value="${value}" ${value === chosen ? "selected" : ""}>${escapeHtml(label)}</option>`).join("");
}

function pathwayForm(pathway = null) {
  const learner = state.learner;
  const value = pathway || { jurisdiction: "Pakistan", subjects: [], eligibility: "not_checked", registrationStatus: "not_started" };
  const known = learner.subjects || [];
  const others = value.subjects.filter((subject) => !known.some((name) => name.toLowerCase() === subject.toLowerCase()));
  const field = (name, label, attrs = "") => `<label class="ep-field"><span>${label}</span><input name="${name}" value="${escapeHtml(value[name] || "")}" ${attrs}></label>`;
  setModal(modalFrame(pathway ? "Edit exam" : "Add an exam", `EXAM PATHWAYS · ${learner.name.toUpperCase()}`, `<form class="cl-form" data-xp-form="${pathway ? pathway.id : ""}">
    <div class="cl-form-fields">
      ${field("examName", "Exam or qualification", 'maxlength="160" required minlength="2" list="xp-exams" placeholder="For example: Matric (SSC) Part I"')}
      ${field("board", "Exam board or provider", 'maxlength="160" required minlength="2" placeholder="For example: BISE Karachi or Cambridge"')}
      ${field("jurisdiction", "Country or region", 'maxlength="120" required minlength="2"')}
    </div>
    <datalist id="xp-exams">${examSuggestions.map((name) => `<option value="${escapeHtml(name)}"></option>`).join("")}</datalist>
    <fieldset class="th-fieldset"><legend>Subjects for this exam</legend>
      ${known.length ? `<div class="th-checks">${known.map((subject) => `<label class="th-check"><input type="checkbox" name="subjects" value="${escapeHtml(subject)}" ${value.subjects.some((name) => name.toLowerCase() === subject.toLowerCase()) ? "checked" : ""}><span>${escapeHtml(subject)}</span></label>`).join("")}</div>` : ""}
      <label class="ep-field"><span>${known.length ? "Other subjects (separate with commas)" : "Subjects (separate with commas)"}</span><input name="otherSubjects" maxlength="600" value="${escapeHtml(others.join(", "))}"></label>
    </fieldset>
    <div class="cl-form-fields">
      <label class="ep-field"><span>Private-candidate eligibility</span><select name="eligibility">${options(state.data.eligibilityLabels, value.eligibility)}</select></label>
      <label class="ep-field"><span>Registration</span><select name="registrationStatus">${options(state.data.registrationLabels, value.registrationStatus)}</select></label>
    </div>
    <div class="cl-form-fields">
      <label class="ep-field"><span>Registration deadline</span><input type="date" name="registrationDeadline" value="${escapeHtml(value.registrationDeadline || "")}"></label>
      <label class="ep-field"><span>Exam date</span><input type="date" name="examDate" value="${escapeHtml(value.examDate || "")}"></label>
      <label class="ep-field"><span>Last checked with the provider</span><input type="date" name="lastChecked" max="${todayKey()}" value="${escapeHtml(value.lastChecked || "")}"></label>
    </div>
    ${field("source", "Official source or contact", 'maxlength="300" placeholder="Board website (https://…) or office and phone number"')}
    <label class="ep-field"><span>Notes (only you can see these)</span><textarea name="notes" rows="3" maxlength="2000">${escapeHtml(value.notes || "")}</textarea></label>
    <p class="cl-muted th-note">${icon("info")}This is your own record. EduPilot doesn't check it with the board.</p>
    <div class="cl-actions"><button class="ep-button ep-button-ghost" type="button" data-th-close>Cancel</button><button class="ep-button ep-button-primary" type="submit">${icon("check")}Save</button></div>
  </form>`, { wide: true }));
}

export async function renderExamPathwaysPage(route, { quiet = false } = {}) {
  const [title, subtitle] = TITLE;
  if (role() !== "parent") {
    teachShell(title, subtitle, messageCard("Parents only", "Sign in with a parent account to record your children's exam pathways."));
    return;
  }
  const token = ++loadToken;
  if (!quiet) teachShell(title, subtitle, loading("Loading exam pathways…"));
  try {
    state.learners = await loadLearners();
    state.learner = chosenLearner(state.learners);
    state.error = null;
    state.data = state.learner ? await api(`/api/teach/exam-pathways?learnerId=${state.learner.id}`) : null;
  } catch (error) {
    state.error = error;
  }
  if (token !== loadToken || currentRoute() !== route) return;
  if (state.error) return teachShell(title, subtitle, errorCard(state.error));
  if (!state.learner) {
    return teachShell(title, subtitle, messageCard("Add your child first", "Link or create your child's account in Child access, then record the exams they are preparing for.",
      '<a class="ep-button ep-button-primary" href="#family-setup">Open Child access</a>'));
  }
  teachShell(title, subtitle, pageView());
}

/* ---------- events ---------- */

const findPathway = (id) => state.data?.pathways.find((pathway) => pathway.id === id);

document.addEventListener("click", async (event) => {
  const target = event.target.closest("button, a");
  if (!target || !examRoutes.has(currentRoute()) || !state.data) return;
  const data = target.dataset;
  if ("xpNew" in data) return pathwayForm();
  if (data.xpEdit) {
    const pathway = findPathway(data.xpEdit);
    if (pathway) pathwayForm(pathway);
    return;
  }
  if (data.xpDelete) {
    const pathway = findPathway(data.xpDelete);
    if (!pathway || !window.confirm(`Delete "${pathway.examName}" from ${state.learner.name}'s exam pathways?`)) return;
    try {
      toast((await api(`/api/teach/exam-pathways/${pathway.id}`, { method: "DELETE" })).message);
      refresh();
    } catch (error) { toast(error.message); }
  }
});

document.addEventListener("submit", async (event) => {
  const form = event.target.closest("[data-xp-form]");
  if (!form) return;
  event.preventDefault();
  const id = form.dataset.xpForm;
  const body = formObject(form);
  const subjects = [...new FormData(form).getAll("subjects"), ...String(body.otherSubjects || "").split(",")].map((item) => item.trim()).filter(Boolean);
  const payload = {
    learnerId: state.learner.id, examName: body.examName, board: body.board, jurisdiction: body.jurisdiction, subjects,
    eligibility: body.eligibility, registrationStatus: body.registrationStatus, registrationDeadline: body.registrationDeadline,
    examDate: body.examDate, lastChecked: body.lastChecked, source: body.source, notes: body.notes,
  };
  await busy(form.querySelector("[type=submit]"), async () => {
    try {
      const result = await api(id ? `/api/teach/exam-pathways/${id}` : "/api/teach/exam-pathways", { method: id ? "PATCH" : "POST", body: JSON.stringify(payload) });
      closeModal();
      toast(result.message);
      refresh();
    } catch (error) {
      setStatus(error.message);
    }
  });
});

/* ---------- the child's view (Student → My subjects) ---------- */

export function myExamPathwaysPanel(pathways) {
  if (!pathways?.length) return "";
  const today = todayKey();
  return `<section class="ep-card xp-mine">
    <h3 class="th-subhead">${icon("award")}Exams I'm preparing for</h3>
    <ul class="xp-mine-list">${pathways.map((pathway) => `<li>
      <span class="th-grow"><strong>${escapeHtml(pathway.examName)}</strong>
        <small>${escapeHtml([pathway.board, pathway.subjects.join(", "), pathway.examDate ? `Exam ${formatDay(pathway.examDate)}` : ""].filter(Boolean).join(" · "))}</small></span>
      ${pathway.registrationStatus === "registered" ? epBadge("Registered", "green", "check") : deadlineBadge(pathway, today) || epBadge(`Registration: ${pathway.registrationLabel}`, registrationTones[pathway.registrationStatus], "flag")}
    </li>`).join("")}</ul>
    <p class="cl-muted th-note">${icon("info")}Your parent keeps this list. Ask them if something looks wrong.</p>
  </section>`;
}
