// Shared helpers for the Teach screens (parent as teacher), the teacher's
// "Shared by families", the admins' "Family help requests" and the child's
// "Starting checks". Server: /api/teach (home-teaching-routes.js).
import { icon, escapeHtml } from "../utils.js";
import { currentApiUser } from "../session.js";
import { epBadge, epPage } from "./ui-kit.js";

export const api = (path, options) => window.edupilotApi.request(path, options);
export const toast = (message) => window.appShared.showDemoToast(message);
export const currentRoute = () => window.location.hash.slice(1);
export const role = () => currentApiUser()?.role || "";

/* ---------- page frame ---------- */

export function teachShell(title, subtitle, content, modal = "") {
  document.querySelector("#app").innerHTML = window.appShared.renderShell(
    epPage(`<div class="lh-page th-page">${content}</div><div data-th-modal-host>${modal}</div>`),
    title,
    subtitle,
  );
}

export function hero(iconName, title, text, action = "") {
  return `<section class="ep-card lh-hero th-hero">
    <span class="lh-hero-icon">${icon(iconName)}</span>
    <div><h2>${escapeHtml(title)}</h2><p>${escapeHtml(text)}</p></div>${action}
  </section>`;
}

export function messageCard(title, text, action = "") {
  return `<section class="ep-card ep-message th-message"><h2>${escapeHtml(title)}</h2><p>${escapeHtml(text)}</p>${action}</section>`;
}

export function errorCard(error) {
  return `<section class="ep-card ep-message th-message"><h2>Something went wrong</h2><p role="alert">${escapeHtml(error?.message || String(error))}</p>
    <button class="ep-button ep-button-secondary" type="button" data-th-retry>${icon("refresh")}Try again</button></section>`;
}

export function loading(label = "Loading…") {
  return `<div class="ep-card ep-loading" role="status"><span class="ep-skeleton ep-skeleton-tile" aria-hidden="true"></span><div><p>${escapeHtml(label)}</p><span class="ep-skeleton" aria-hidden="true"></span><span class="ep-skeleton" aria-hidden="true"></span></div></div>`;
}

export function modalFrame(title, eyebrow, body, { wide = false } = {}) {
  return `<div class="cl-modal" role="dialog" aria-modal="true" aria-labelledby="th-modal-title">
    <div class="ep-card cl-modal-card th-modal ${wide ? "is-wide" : ""}">
      <div class="cl-row"><div class="cl-grow"><p class="cl-eyebrow">${escapeHtml(eyebrow)}</p><h3 id="th-modal-title">${escapeHtml(title)}</h3></div>
        <button class="ep-icon-button" type="button" data-th-close aria-label="Close">${icon("close")}</button></div>
      ${body}
      <p class="cl-modal-status" data-th-status role="status"></p>
    </div>
  </div>`;
}

export function setModal(markup) {
  const host = document.querySelector("[data-th-modal-host]");
  if (host) host.innerHTML = markup;
  const first = host?.querySelector("input:not([type=hidden]),select,textarea");
  first?.focus();
}

export function closeModal() {
  setModal("");
}

export function setStatus(message) {
  const status = document.querySelector("[data-th-status]");
  if (status) status.textContent = message;
}

/* ---------- children ---------- */

let learnerCache = null;

export async function loadLearners({ fresh = false } = {}) {
  if (!learnerCache || fresh) learnerCache = (await api("/api/teach/learners")).learners;
  return learnerCache;
}

export function forgetLearners() {
  learnerCache = null;
}

export function chosenLearner(learners) {
  const saved = Number(sessionStorage.getItem("edupilotTeachLearner"));
  return learners.find((learner) => learner.id === saved) || learners[0] || null;
}

export function chooseLearner(id) {
  sessionStorage.setItem("edupilotTeachLearner", String(id));
}

export function learnerPicker(learners, chosen, { label = "Child" } = {}) {
  if (!learners.length) return "";
  if (learners.length === 1) {
    return `<span class="th-learner-one">${icon("user-round")}<strong>${escapeHtml(chosen.name)}</strong>${chosen.grade ? `<small>${escapeHtml(chosen.grade)}</small>` : ""}</span>`;
  }
  return `<label class="lh-learner"><span>${icon("users")}${escapeHtml(label)}</span>
    <select data-th-learner>${learners.map((learner) => `<option value="${learner.id}" ${learner.id === chosen?.id ? "selected" : ""}>${escapeHtml(learner.name)}${learner.grade ? ` · ${escapeHtml(learner.grade)}` : ""}</option>`).join("")}</select></label>`;
}

// Children with "I teach my children" on; the Teach screens work on these.
export const taughtLearners = (learners) => learners.filter((learner) => learner.teachingOn);

export function noTaughtChildren(learners) {
  if (!learners.length) {
    return messageCard("Add your child first", "Link or create your child's account in Child access. Then turn on \"I teach my children\" in Home-school setup.",
      '<a class="ep-button ep-button-primary" href="#family-setup">Open Child access</a>');
  }
  return messageCard("Turn on home teaching", "Open Home-school setup and turn on \"I teach my children\" for the child you teach at home. These screens then show their lessons and records.",
    `<a class="ep-button ep-button-primary" href="#teach-setup">${icon("settings")}Open Home-school setup</a>`);
}

/* ---------- labels and dates ---------- */

export const goalStatusInfo = {
  not_started: ["Not started", "slate", "circle-dot"],
  in_progress: ["In progress", "blue", "play-circle"],
  achieved: ["Achieved", "green", "circle-check"],
};
export const goalBadge = (status) => {
  const [label, tone, iconName] = goalStatusInfo[status] || goalStatusInfo.not_started;
  return epBadge(label, tone, iconName);
};

export const levelInfo = {
  below: ["Below class level", "orange"],
  at: ["At class level", "blue"],
  above: ["Above class level", "green"],
};
export const levelBadge = (level) => (level && levelInfo[level] ? epBadge(levelInfo[level][0], levelInfo[level][1]) : epBadge("Not checked", "slate"));

export const ratingInfo = { needs_work: ["Needs more work", "orange"], good: ["Good", "blue"], excellent: ["Excellent", "green"] };

const pad = (value) => String(value).padStart(2, "0");
export const dayKey = (date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
export const todayKey = () => dayKey(new Date());
export function parseDay(key) {
  const [year, month, day] = String(key).split("-").map(Number);
  return new Date(year, month - 1, day);
}
export function addDays(date, days) {
  const next = new Date(date);
  next.setDate(next.getDate() + days);
  return next;
}
export function mondayOf(date = new Date()) {
  const start = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  start.setDate(start.getDate() - ((start.getDay() + 6) % 7));
  return start;
}
export function formatDay(key, options = { day: "numeric", month: "short", year: "numeric" }) {
  if (!key) return "No date";
  return parseDay(String(key).slice(0, 10)).toLocaleDateString("en-GB", options);
}
export function formatWhen(iso) {
  if (!iso) return "";
  return new Date(iso).toLocaleString("en-GB", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
}
export function formatTime(iso) {
  return iso ? new Date(iso).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" }) : "";
}
export function minutesText(minutes) {
  const total = Math.round(Number(minutes) || 0);
  if (total < 60) return `${total} min`;
  const hours = Math.floor(total / 60);
  const rest = total % 60;
  return rest ? `${hours} h ${rest} min` : `${hours} h`;
}
export function localInputValue(iso) {
  if (!iso) return "";
  const date = new Date(iso);
  return `${dayKey(date)}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

// "21 Dec 2026 – 1 Jan 2027", or one date when both are the same.
export function dateRange(start, end) {
  if (start === end) return formatDay(start, { weekday: "short", day: "numeric", month: "short", year: "numeric" });
  return `${formatDay(start, start.slice(0, 4) === end.slice(0, 4) ? { day: "numeric", month: "short" } : undefined)} – ${formatDay(end)}`;
}
export const daysAway = (days) => (days === 1 ? "tomorrow" : `in ${days} days`);

/* ---------- days off (Academic year) ---------- */

// The name of a holiday, or "No school", at the top of a timetable day. `off` is one entry of daysOff.
export function dayOffTag(off) {
  if (!off) return "";
  return `<p class="ay-off ${off.kind === "holiday" ? "is-holiday" : ""}">${off.kind === "holiday" ? `${icon("calendar")}${escapeHtml(off.title)}` : "No school"}</p>`;
}

// "Term 1" and the next holiday, for the child's Learning week. View only.
export function schoolYearStrip(year) {
  if (!year || (!year.term && !year.holiday)) return "";
  const part = (label, iconName, item) => (item ? `<span class="ay-strip-item">${icon(iconName)}<span><small>${label} · ${item.now ? "now" : daysAway(item.inDays)}</small><strong>${escapeHtml(item.title)}</strong><small>${escapeHtml(dateRange(item.startDate, item.endDate))}</small></span></span>` : "");
  return `<section class="ep-card ay-strip" aria-label="School year">${part(year.term?.now ? "Term" : "Next term", "book-open", year.term)}${part(year.holiday?.now ? "Holiday" : "Next holiday", "calendar", year.holiday)}</section>`;
}

// Subject names for a child: their chosen subjects, plus any extra names already used.
export function subjectOptions(learner, extra = []) {
  return [...new Set([...(learner?.subjects || []), ...extra].filter(Boolean))];
}

export function subjectField(learner, value = "", { name = "subjectName", required = true, label = "Subject" } = {}) {
  const options = subjectOptions(learner, value ? [value] : []);
  return `<label class="ep-field"><span>${escapeHtml(label)}</span>
    <input name="${name}" list="th-subjects-${learner?.id || 0}" value="${escapeHtml(value)}" maxlength="120" ${required ? "required" : ""} placeholder="${options.length ? "Choose or type a subject" : "Type a subject"}">
    <datalist id="th-subjects-${learner?.id || 0}">${options.map((option) => `<option value="${escapeHtml(option)}"></option>`).join("")}</datalist></label>`;
}

export function formObject(form) {
  return Object.fromEntries(new FormData(form).entries());
}

export async function busy(button, task) {
  if (button) button.disabled = true;
  try {
    return await task();
  } finally {
    if (button && button.isConnected) button.disabled = false;
  }
}

/* ---------- the child's permissions (student portal) ---------- */

let myPermissions = null;
let permissionsLoading = null;

// Loaded once per sign-in for students; the menu hides what a parent turned off.
export function studentPermissions() {
  if (role() !== "student") return null;
  if (!myPermissions && !permissionsLoading) {
    permissionsLoading = api("/api/teach/my-permissions")
      .then((data) => {
        myPermissions = data.permissions;
        if (myPermissions.aiTutor === false) window.render?.();
      })
      .catch(() => { myPermissions = null; })
      .finally(() => { permissionsLoading = null; });
  }
  return myPermissions;
}

export function forgetStudentPermissions() {
  myPermissions = null;
}
