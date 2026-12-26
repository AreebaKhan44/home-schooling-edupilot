// Board ▾ → Class ▾ → Medium ▾ → Group ▾ → Subjects, from the curriculum
// library. Used when a parent adds a child, in the child's curriculum section
// and in the student's My profile. "Other / not listed" lets a family type
// their own details; those go to the Super Admin for review.
// Lists: GET /api/curriculum/options. Styles: cp-* in client/styles/curriculum.css.
import { icon, escapeHtml } from "../utils.js";

let optionsCache = null;

export async function loadCurriculumOptions() {
  optionsCache = await window.edupilotApi.request("/api/curriculum/options");
  return optionsCache;
}

export function curriculumOptions() {
  return optionsCache;
}

const findBoard = (state) => optionsCache?.boards.find((board) => board.slug === state.board) || null;
const findGrade = (state) => findBoard(state)?.grades.find((grade) => grade.code === state.grade) || null;
const availableSubjects = (grade, group) => (grade?.subjects || []).filter((subject) => !subject.groups?.length || subject.groups.includes(group));
const splitNames = (value) => String(value || "").split(",").map((item) => item.trim()).filter(Boolean);

// "2026-27" → "2027-28".
function nextAcademicYear(value) {
  const text = String(value || "").trim();
  const range = text.match(/^(\d{4})\s*[-/]\s*(\d{2}|\d{4})$/);
  if (range) {
    const end = range[2].length === 2 ? String((Number(range[2]) + 1) % 100).padStart(2, "0") : String(Number(range[2]) + 1);
    return `${Number(range[1]) + 1}-${end}`;
  }
  return /^\d{4}$/.test(text) ? String(Number(text) + 1) : text;
}

// The picker's starting values from a saved academic profile.
export function pickerStateFrom(academic) {
  const boards = optionsCache?.boards || [];
  const base = { medium: academic?.medium || "English", academicYear: academic?.academicYear || "", group: "", subjectIds: null, extraSubjects: "" };
  if (!academic || (!academic.board && !academic.boardSlug)) {
    return { ...base, board: boards.length === 1 ? boards[0].slug : "", grade: "" };
  }
  const board = boards.find((item) => item.slug === academic.boardSlug);
  const grade = board?.grades.find((item) => item.code === academic.gradeCode);
  if (board && grade) {
    if (academic.source === "library") {
      return {
        ...base, board: board.slug, grade: grade.code, group: academic.group || "",
        subjectIds: Array.isArray(academic.subjectIds) ? academic.subjectIds : [],
        extraSubjects: (academic.extraSubjects || []).join(", "),
      };
    }
    // An older typed record: tick the subjects whose names match.
    const names = (Array.isArray(academic.subjects) ? academic.subjects : splitNames(academic.subjects)).map(String);
    const matched = grade.subjects.filter((subject) => names.some((name) => name.toLowerCase() === subject.name.toLowerCase()));
    return {
      ...base, board: board.slug, grade: grade.code,
      subjectIds: matched.map((subject) => subject.id),
      extraSubjects: names.filter((name) => !matched.some((subject) => subject.name.toLowerCase() === name.toLowerCase())).join(", "),
    };
  }
  return {
    ...base, board: "other", grade: "",
    otherBoard: academic.board || "", otherGrade: academic.grade || "",
    otherSubjects: (Array.isArray(academic.subjects) ? academic.subjects : splitNames(academic.subjects)).join(", "),
  };
}

const option = (value, label, selected) => `<option value="${escapeHtml(value)}" ${String(value) === String(selected ?? "") ? "selected" : ""}>${escapeHtml(label)}</option>`;

function subjectsBlock(state, grade) {
  const groups = grade.groups || [];
  if (groups.length && !state.group) {
    return `<p class="cp-hint">${icon("info")}Choose the group to see this class's subjects.</p>`;
  }
  const subjects = availableSubjects(grade, state.group);
  const chosen = new Set(state.subjectIds === null ? subjects.map((subject) => subject.id) : state.subjectIds);
  const count = subjects.filter((subject) => chosen.has(subject.id)).length;
  return `<fieldset class="cp-subjects">
    <legend><span>Subjects</span><small data-cp-count>${subjects.length ? `${count} of ${subjects.length} chosen` : "None listed yet"}</small>
      ${subjects.length ? `<button class="cp-link" type="button" data-cp-action="all">Select all</button><button class="cp-link" type="button" data-cp-action="none">Clear</button>` : ""}</legend>
    ${subjects.length
      ? `<div class="cp-chips">${subjects.map((subject) => `<label class="cp-chip"><input type="checkbox" data-cp-subject value="${escapeHtml(subject.id)}" ${chosen.has(subject.id) ? "checked" : ""}><span>${icon("check")}${escapeHtml(subject.name)}</span></label>`).join("")}</div>`
      : `<p class="cp-hint">${icon("info")}No subjects are listed for this class yet. Type them below.</p>`}
    <label class="ep-field cp-extra"><span>Subject not listed? <em class="ep-optional">Optional</em></span><input data-cp-field="extraSubjects" maxlength="900" value="${escapeHtml(state.extraSubjects || "")}" placeholder="e.g. Quran, Art"><small>Separate with commas. We'll ask the EduPilot team to add it to the list.</small></label>
  </fieldset>`;
}

function pickerBody(state) {
  const boards = optionsCache?.boards || [];
  const mediums = optionsCache?.mediums || ["English", "Urdu", "Sindhi"];
  const board = findBoard(state);
  const grade = findGrade(state);
  const mediumField = `<label class="ep-field"><span>Medium</span><select data-cp-field="medium">${mediums.map((item) => option(item, item, state.medium)).join("")}</select></label>`;
  const yearField = `<label class="ep-field"><span>Academic year <em class="ep-optional">Optional</em></span><input data-cp-field="academicYear" maxlength="20" value="${escapeHtml(state.academicYear || "")}" placeholder="e.g. 2026-27"></label>`;
  const boardField = `<label class="ep-field"><span>Board</span><select data-cp-field="board" required>${option("", "Choose board", state.board)}${boards.map((item) => option(item.slug, item.name, state.board)).join("")}${option("other", "Other / not listed", state.board)}</select></label>`;
  if (state.board === "other") {
    return `<div class="ep-fields cp-fields">${boardField}
        <label class="ep-field"><span>Board or curriculum name</span><input data-cp-field="otherBoard" maxlength="120" value="${escapeHtml(state.otherBoard || "")}" placeholder="e.g. Cambridge (CAIE)"></label>
        <label class="ep-field"><span>Class or level</span><input data-cp-field="otherGrade" maxlength="40" value="${escapeHtml(state.otherGrade || "")}" placeholder="e.g. O Level year 1"></label>
        ${mediumField}${yearField}
      </div>
      <label class="ep-field"><span>Subjects</span><input data-cp-field="otherSubjects" maxlength="1600" value="${escapeHtml(state.otherSubjects || "")}" placeholder="e.g. Mathematics, Physics, English"><small>Separate with commas.</small></label>
      <p class="cp-hint cp-hint-review">${icon("clipboard-check")}These details are saved for this learner and sent to the EduPilot team, who can add them to the list.</p>`;
  }
  const groups = grade?.groups || [];
  return `<div class="ep-fields cp-fields">${boardField}
      <label class="ep-field"><span>Class</span><select data-cp-field="grade" ${board ? "" : "disabled"} required>${option("", board ? "Choose class" : "Choose a board first", state.grade)}${(board?.grades || []).map((item) => option(item.code, item.label, state.grade)).join("")}</select></label>
      ${mediumField}
      ${groups.length ? `<label class="ep-field"><span>Group</span><select data-cp-field="group" required>${option("", "Choose group", state.group)}${groups.map((item) => option(item, item, state.group)).join("")}</select></label>` : ""}
      ${yearField}
    </div>
    ${grade ? subjectsBlock(state, grade) : ""}`;
}

// The picker markup. Its fields use data-cp-field, not name, so the
// surrounding form's other values stay as they were.
export function curriculumPicker(state, { note = "" } = {}) {
  if (!optionsCache) return `<p class="cp-hint">${icon("info")}The board and class lists could not be loaded.</p>`;
  return `<div class="cp" data-cp data-cp-state="${escapeHtml(JSON.stringify(state))}">${pickerBody(state)}${note ? `<p class="ep-caption">${note}</p>` : ""}</div>`;
}

function readState(root) {
  const state = JSON.parse(root.dataset.cpState || "{}");
  root.querySelectorAll("[data-cp-field]").forEach((input) => { state[input.dataset.cpField] = input.value; });
  if (root.querySelector("[data-cp-subject]")) {
    state.subjectIds = [...root.querySelectorAll("[data-cp-subject]:checked")].map((input) => input.value);
  }
  return state;
}

function redraw(root, state, focusField) {
  const note = root.querySelector(":scope > .ep-caption")?.outerHTML || "";
  root.dataset.cpState = JSON.stringify(state);
  root.innerHTML = pickerBody(state) + note;
  if (focusField) root.querySelector(`[data-cp-field="${focusField}"]`)?.focus();
}

// The choice to send to the server as curriculumChoice. Throws a message the
// form can show when something is missing.
export function readCurriculumChoice(container) {
  const root = container.querySelector("[data-cp]");
  if (!root) return null;
  const state = readState(root);
  if (!state.board) throw new Error("Choose the learner's board.");
  if (state.board === "other") {
    if (!String(state.otherBoard || "").trim()) throw new Error("Type the board or curriculum name.");
    if (!String(state.otherGrade || "").trim()) throw new Error("Type the learner's class or level.");
    if (!splitNames(state.otherSubjects).length) throw new Error("Type at least one subject.");
    return {
      board: "other", medium: state.medium, academicYear: String(state.academicYear || "").trim(),
      otherBoard: state.otherBoard.trim(), otherGrade: state.otherGrade.trim(), otherSubjects: state.otherSubjects,
    };
  }
  const grade = findGrade(state);
  if (!grade) throw new Error("Choose the learner's class.");
  if (grade.groups?.length && !state.group) throw new Error("Choose the learner's group.");
  const subjectIds = state.subjectIds === null ? availableSubjects(grade, state.group).map((subject) => subject.id) : state.subjectIds;
  if (!subjectIds.length && !splitNames(state.extraSubjects).length) throw new Error("Choose at least one subject.");
  return {
    board: state.board, grade: state.grade, medium: state.medium, group: state.group || "",
    subjectIds, extraSubjects: state.extraSubjects || "", academicYear: String(state.academicYear || "").trim(),
  };
}

// Replaces the picker's choices, for example with values read from an
// imported document. Returns false when the container has no picker.
export function setCurriculumPickerState(container, state) {
  const root = container.querySelector("[data-cp]");
  if (!root || !state) return false;
  redraw(root, { ...readState(root), ...state });
  return true;
}

// Year end: the next class on the same board, all its subjects ticked.
// Returns the new class's label, or throws a message.
export function moveToNextClass(container) {
  const root = container.querySelector("[data-cp]");
  if (!root) throw new Error("The class picker isn't open.");
  const state = readState(root);
  const board = findBoard(state);
  if (!board || !state.grade) throw new Error("Choose the current board and class first.");
  const index = board.grades.findIndex((grade) => grade.code === state.grade);
  const next = board.grades[index + 1];
  if (!next) throw new Error(`${board.shortName} has no class after this one here. Choose another board if the learner is moving on.`);
  const group = next.groups?.includes(state.group) ? state.group : "";
  redraw(root, { ...state, grade: next.code, group, subjectIds: null, academicYear: nextAcademicYear(state.academicYear) });
  return next.label;
}

document.addEventListener("change", (event) => {
  const root = event.target.closest?.("[data-cp]");
  if (!root) return;
  const field = event.target.dataset.cpField;
  if (event.target.matches("[data-cp-subject]")) {
    const all = root.querySelectorAll("[data-cp-subject]");
    const count = root.querySelector("[data-cp-count]");
    if (count) count.textContent = `${root.querySelectorAll("[data-cp-subject]:checked").length} of ${all.length} chosen`;
    return;
  }
  if (!["board", "grade", "group"].includes(field)) return;
  const state = readState(root);
  if (field === "board") {
    const board = findBoard(state);
    if (!board?.grades.some((grade) => grade.code === state.grade)) state.grade = "";
    state.group = "";
    state.subjectIds = null;
  } else if (field === "grade") {
    if (!findGrade(state)?.groups?.includes(state.group)) state.group = "";
    state.subjectIds = null;
  } else {
    state.subjectIds = null;
  }
  redraw(root, state, field);
});

document.addEventListener("click", (event) => {
  const button = event.target.closest?.("[data-cp-action]");
  if (!button) return;
  const root = button.closest("[data-cp]");
  const checked = button.dataset.cpAction === "all";
  root.querySelectorAll("[data-cp-subject]").forEach((input) => { input.checked = checked; });
  const count = root.querySelector("[data-cp-count]");
  const total = root.querySelectorAll("[data-cp-subject]").length;
  if (count) count.textContent = `${checked ? total : 0} of ${total} chosen`;
});

// Child access: each of the child's subjects marked "Linked to library" or
// "Not in library", with a picker to link a typed subject by hand. The form
// (data-form="family-subject-link") is handled in app.js.
export function subjectLibraryStatus(academic, learnerId) {
  if (!academic) return "";
  const board = optionsCache?.boards.find((item) => item.slug === academic.boardSlug);
  const grade = board?.grades.find((item) => item.code === academic.gradeCode);
  const fromLibrary = academic.source === "library";
  const names = Array.isArray(academic.subjects) ? academic.subjects.map(String) : splitNames(academic.subjects);
  const ids = fromLibrary && Array.isArray(academic.subjectIds) ? academic.subjectIds.map(String) : [];
  const allSubjects = grade?.subjects || [];
  const linked = ids.map((id, index) => ({ name: names[index] || allSubjects.find((item) => item.id === id)?.name || "Subject", library: allSubjects.find((item) => item.id === id)?.name || "" }));
  const typed = fromLibrary ? (Array.isArray(academic.extraSubjects) ? academic.extraSubjects.map(String) : []) : names;
  if (!linked.length && !typed.length) return "";
  const choices = availableSubjects(grade, academic.group || "").filter((item) => !ids.includes(item.id));
  const linkedRows = linked.map((item) => `<li class="cp-status-row"><span class="cp-status-name">${escapeHtml(item.name)}${item.library && item.library.toLowerCase() !== item.name.toLowerCase() ? `<small>Library: ${escapeHtml(item.library)}</small>` : ""}</span>
      <span class="ep-badge ep-tone-green">${icon("check")}Linked to library</span></li>`).join("");
  const typedRows = typed.map((name) => `<li class="cp-status-row is-unlinked"><span class="cp-status-name">${escapeHtml(name)}</span>
      <span class="ep-badge ep-tone-orange">Not in library</span>
      ${grade && choices.length ? `<form class="cp-link-form" data-form="family-subject-link" data-learner-id="${escapeHtml(learnerId)}">
        <input type="hidden" name="name" value="${escapeHtml(name)}">
        <select name="subjectId" aria-label="Library subject for ${escapeHtml(name)}" required><option value="">Link to…</option>${choices.map((item) => `<option value="${escapeHtml(item.id)}">${escapeHtml(item.name)}</option>`).join("")}</select>
        <button class="ep-button ep-button-secondary cl-small" type="submit">Link</button><span class="mock-feedback" role="status" aria-live="polite"></span>
      </form>` : ""}</li>`).join("");
  const note = !grade
    ? "This board or class isn't in the curriculum library yet, so its subjects can't be linked. The EduPilot team has been asked to add it."
    : typed.length
      ? "A linked subject gets its chapters in the Syllabus map, Practice and plan suggestions. Link a subject that has another name in the library, or leave it as your own."
      : "Every subject is linked. Their chapters appear in the Syllabus map, Practice and plan suggestions.";
  return `<div class="cp-status"><ul class="cp-status-list">${linkedRows}${typedRows}</ul><p class="ep-caption">${note}</p></div>`;
}
