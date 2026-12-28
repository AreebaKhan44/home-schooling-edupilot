import { icon, escapeHtml, searchWords, hasWords } from "../utils.js";
import { currentApiUser } from "../session.js";
import { chooseLearner, openChapter, openSubject, openPlan } from "./learning-common.js";
import { setPeopleFilters } from "../pages/admin-people.js";

/*
 * "Search anything" in the portal header: menu pages plus the person's own
 * records (GET /api/search and My materials). Styles: styles.css
 * (.workspace-search-results).
 */

const INPUT = '.topbar .search-box input[type="search"]';
const groupInfo = {
  learners: ["Children", "users"], people: ["People", "users"], subjects: ["Subjects", "book-open"], chapters: ["Chapters", "book"],
  lessons: ["Lessons", "presentation"], classes: ["Live classes", "video"], schoolwork: ["Homework and exams", "clipboard-check"],
  courses: ["Courses", "graduation-cap"], teachers: ["Teachers", "user-round"], files: ["My materials", "folder-open"],
};
const lessonStatus = { draft: "Draft", scheduled: "Planned", taught: "Done", missed: "Missed", cancelled: "Cancelled" };
const page = { menuPages: () => [], openLiveClass: () => {} };
const state = { query: "", open: false, groups: [], loading: false, failed: false, index: -1, enter: false };
let timer = 0;
let token = 0;

// menuPages(): [{ route, label, area, keywords }]; openLiveClass(id) selects a class before its page opens.
export function setupPortalSearch(options) {
  Object.assign(page, options);
}

// Pages named like the search come first; pages that only mention it are a fallback, listed last.
function menuMatches() {
  if (!searchWords(state.query).length) return { named: [], related: [] };
  const pages = page.menuPages();
  const named = pages.filter((item) => hasWords(item.label, state.query)).slice(0, 5);
  return { named, related: named.length ? [] : pages.filter((item) => hasWords(`${item.label} ${item.keywords}`, state.query)).slice(0, 3) };
}

function dateText(at) {
  return at ? new Date(at).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" }) : "";
}

function render() {
  const panel = document.querySelector("#workspace-search-results");
  const input = document.querySelector(INPUT);
  if (!panel || !input) return;
  const query = state.query.trim();
  const open = state.open && Boolean(query);
  panel.hidden = !open;
  input.setAttribute("aria-expanded", String(open));
  if (!open) {
    panel.innerHTML = "";
    input.removeAttribute("aria-activedescendant");
    return;
  }
  let number = 0;
  const option = (attributes, iconName, title, detail) => `<a role="option" id="portal-search-${number}" aria-selected="${state.index === number++}" ${attributes}>
      ${icon(iconName)}<span><b dir="auto">${escapeHtml(title)}</b>${detail ? `<small dir="auto">${escapeHtml(detail)}</small>` : ""}</span></a>`;
  const { named, related } = menuMatches();
  const sections = [];
  const addPages = (heading, pages) => pages.length
    && sections.push(`<strong>${heading}</strong>${pages.map((item) => option(`href="#${escapeHtml(item.route)}"`, "grid", item.label, "")).join("")}`);
  addPages("Pages", named);
  for (const [groupIndex, { kind, items }] of state.groups.entries()) {
    const [label, iconName] = groupInfo[kind] || [kind, "search"];
    const heading = kind === "learners" && currentApiUser()?.role !== "parent" ? "Learners" : label;
    sections.push(`<strong>${heading}</strong>${items.map((item, itemIndex) => option(
      `href="#" data-portal-result="${groupIndex}:${itemIndex}"`, iconName, item.title,
      [item.detail, lessonStatus[item.status], dateText(item.at)].filter(Boolean).join(" · "),
    )).join("")}`);
  }
  addPages("Related pages", related);
  const note = [...query].length < 2 ? "Type at least 2 letters to search your records."
    : state.loading ? "Searching…"
      : state.failed ? "Your records could not be searched. Check your connection and try again."
        : sections.length ? "" : `Nothing found for “${query}”. Try fewer words or another spelling.`;
  panel.innerHTML = `${sections.join("")}${note ? `<p role="status">${escapeHtml(note)}</p>` : ""}`;
  const active = panel.querySelector('[aria-selected="true"]');
  if (active) {
    input.setAttribute("aria-activedescendant", active.id);
    active.scrollIntoView({ block: "nearest" });
  } else input.removeAttribute("aria-activedescendant");
}

async function load(query, mine) {
  const request = (path) => window.edupilotApi.request(path);
  const q = encodeURIComponent(query);
  const [records, files] = await Promise.allSettled([request(`/api/search?q=${q}`), request(`/api/materials?view=all&q=${q}`)]);
  if (mine !== token) return;
  state.loading = false;
  state.failed = records.status === "rejected";
  state.groups = records.value?.groups || [];
  const found = (files.value?.materials || []).slice(0, 5);
  if (found.length) {
    state.groups = [...state.groups, { kind: "files", items: found.map((item) => ({ id: item.id, title: item.title, detail: item.subject || "" })) }];
  }
  render();
  if (state.enter && state.open && state.index < 0) document.querySelector('#workspace-search-results [role="option"]')?.click();
}

function search(query) {
  clearTimeout(timer);
  const mine = ++token;
  Object.assign(state, { query, open: true, index: -1, failed: false, enter: false });
  const text = query.trim().slice(0, 100);
  state.loading = [...text].length >= 2;
  if (state.loading) timer = setTimeout(() => void load(text, mine), 250);
  else state.groups = [];
  render();
}

function close() {
  if (!state.open) return;
  state.open = false;
  state.index = -1;
  render();
}

function reset() {
  clearTimeout(timer);
  token += 1;
  Object.assign(state, { query: "", open: false, groups: [], loading: false, failed: false, index: -1, enter: false });
  const input = document.querySelector(INPUT);
  if (input?.value) {
    input.value = "";
    input.dispatchEvent(new Event("input", { bubbles: true }));
  }
  state.open = false;
  render();
}

// Opens a page that may be the one already on screen.
function go(route) {
  if (window.location.hash === `#${route}`) window.dispatchEvent(new HashChangeEvent("hashchange"));
  else window.location.hash = route;
}

function openResult(kind, item) {
  const store = (key, value) => sessionStorage.setItem(key, String(value));
  const parent = currentApiUser()?.role === "parent";
  if (item.learnerId && parent) chooseLearner(item.learnerId);
  if (kind === "learners") {
    if (parent) {
      chooseLearner(item.id);
      return go("learning-map");
    }
    return go("tutor-roster");
  }
  if (kind === "people") {
    const route = `people-${item.role}s`;
    setPeopleFilters(route, { q: item.email, status: "all", source: "all", page: 1 });
    return go(route);
  }
  if (kind === "subjects") openSubject(item.id);
  else if (kind === "chapters") openChapter(item.id, item.subjectId);
  else if (kind === "lessons") openPlan(item.id);
  else if (kind === "classes") {
    page.openLiveClass(item.id);
    return go("class-details");
  } else if (kind === "schoolwork") return go(item.kind === "exam" ? "exams-reports" : "assignments-hub");
  else if (kind === "courses") {
    store("edupilotLearningCourseId", item.id);
    return go("course-detail");
  } else if (kind === "teachers") {
    store("edupilotViewTeacher", item.id);
    return go("teacher-view");
  } else if (kind === "files") {
    store("edupilotMaterialOpen", item.id);
    return go("materials");
  }
  // Subject, chapter and lesson pages set the address themselves; show the new record if it was already open.
  const route = { subjects: "learn-subject", chapters: "learn-chapter", lessons: "lesson-plan" }[kind];
  if (openedFrom === `#${route}`) window.dispatchEvent(new HashChangeEvent("hashchange"));
  return undefined;
}

let openedFrom = "";

// Keeps the text and results when the page behind the search box loads and redraws the header.
export function restorePortalSearch() {
  const input = document.querySelector(INPUT);
  if (!input || !state.open || !state.query || input.value) return;
  input.value = state.query;
  input.focus({ preventScroll: true });
  input.setSelectionRange(state.query.length, state.query.length);
  render();
}

document.addEventListener("input", (event) => {
  if (event.target.matches(INPUT)) search(event.target.value);
});

document.addEventListener("focusin", (event) => {
  if (state.open && !event.target.closest?.(".topbar .search-box, #workspace-search-results")) close();
  if (!event.target.matches?.(INPUT) || state.open || !event.target.value) return;
  state.open = true;
  render();
});

document.addEventListener("keydown", (event) => {
  if (!event.target.matches?.(INPUT)) return;
  if (event.key === "Escape") {
    close();
    return;
  }
  if (!["ArrowDown", "ArrowUp", "Enter"].includes(event.key) || event.isComposing) return;
  const options = [...document.querySelectorAll('#workspace-search-results [role="option"]')];
  event.preventDefault();
  if (event.key === "Enter") {
    // While records are loading, wait for them and then open the first result.
    if (state.index < 0 && state.loading) {
      state.enter = true;
      return;
    }
    options[Math.max(0, state.index)]?.click();
    return;
  }
  if (!options.length) return;
  state.open = true;
  state.index = event.key === "ArrowDown" ? (state.index + 1) % options.length : (state.index <= 0 ? options.length : state.index) - 1;
  render();
});

document.addEventListener("click", (event) => {
  const option = event.target.closest('#workspace-search-results [role="option"]');
  if (option) {
    if (event.ctrlKey || event.metaKey || event.shiftKey) return;
    event.preventDefault();
    const route = option.getAttribute("href").slice(1);
    const key = option.dataset.portalResult;
    const [group, index] = (key || "").split(":").map(Number);
    const kind = key ? state.groups[group]?.kind : "";
    const item = key ? state.groups[group]?.items[index] : null;
    openedFrom = window.location.hash;
    reset();
    if (item) openResult(kind, item);
    else if (route) go(route);
    return;
  }
  if (!event.target.closest(".topbar .search-box, #workspace-search-results")) close();
});

window.addEventListener("hashchange", () => {
  if (state.query) reset();
});
