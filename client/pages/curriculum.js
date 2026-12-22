// Curriculum library, phase 1: Super Admin library, import and review
// screens, and the Admin's curriculum settings. Library items start as
// drafts; only approved items will reach families and teachers.
import { icon, escapeHtml } from "../utils.js";
import { currentApiUser } from "../session.js";
import { epBadge, epEmptyState, epLoadingState, epPage, epStat } from "../components/ui-kit.js";

export const curriculumRoutes = new Set(["curriculum-library", "curriculum-import", "curriculum-review", "curriculum-settings"]);

const pageTitles = {
  "curriculum-library": ["Curriculum library", "BOARDS · GRADES · SUBJECTS · BOOKS · CHAPTERS"],
  "curriculum-import": ["Curriculum import", "SINDH TEXTBOOK BOARD · SPREADSHEET · CONTENTS PAGES"],
  "curriculum-review": ["Curriculum review", "DRAFTS WAITING FOR APPROVAL"],
  "curriculum-settings": ["Curriculum settings", "BOARDS AND GRADES YOUR ACADEMY OFFERS"],
};

const sourceLabels = {
  seed: "Starting list", stbb: "Sindh Textbook Board", spreadsheet: "Spreadsheet",
  ai: "AI from contents page", manual: "Added by hand",
};

const saved = JSON.parse(sessionStorage.getItem("edupilotCurriculumPlace") || "{}");
const state = {
  board: saved.board || "sindh",
  grade: saved.grade || "class-5",
  draftsOnly: Boolean(saved.draftsOnly),
  open: new Set(),
  overview: null,
  library: null,
  editing: null,
  modal: null,
  stbbResult: null,
  sheetResult: null,
  transfer: null,
  review: null,
  settings: null,
};

function remember() {
  sessionStorage.setItem("edupilotCurriculumPlace", JSON.stringify({ board: state.board, grade: state.grade, draftsOnly: state.draftsOnly }));
}

function api(path, options) {
  return window.edupilotApi.request(path, options);
}

function toast(message) {
  window.appShared.showDemoToast(message);
}

function currentRoute() {
  return window.location.hash.slice(1);
}

function shell(route, content) {
  const [title, subtitle] = pageTitles[route];
  document.querySelector("#app").innerHTML = window.appShared.renderShell(epPage(content), title, subtitle);
}

function statusBadge(status) {
  return status === "approved" ? epBadge("Approved", "green", "circle-check") : epBadge("Draft", "orange", "clock");
}

function plural(count, word) {
  return `${count} ${word}${count === 1 ? "" : "s"}`;
}

function option(value, label, selected) {
  return `<option value="${escapeHtml(value)}" ${String(value) === String(selected) ? "selected" : ""}>${escapeHtml(label)}</option>`;
}

/* ---------- Library ---------- */

function hasDraft(item) {
  if (!item) return false;
  if (item.status === "draft") return true;
  return [...(item.books || []), ...(item.chapters || []), ...(item.topics || []), ...(item.objectives || [])].some(hasDraft);
}

function editingIs(kind, id) {
  return state.editing && state.editing.kind === kind && state.editing.id === id;
}

function addingIs(kind, parentId) {
  return state.editing && state.editing.kind === kind && state.editing.new && state.editing.parentId === parentId;
}

function itemActions(kind, item, extra = "") {
  return `<div class="cl-actions">
    ${extra}
    ${item.status === "draft" ? `<button class="ep-button ep-button-secondary cl-small" type="button" data-cl-action="approve" data-kind="${kind}" data-id="${item.id}">${icon("check")}Approve</button>` : ""}
    <button class="ep-icon-button" type="button" data-cl-action="edit" data-kind="${kind}" data-id="${item.id}" aria-label="Edit" title="Edit">${icon("pencil")}</button>
    <button class="ep-icon-button is-danger" type="button" data-cl-action="delete" data-kind="${kind}" data-id="${item.id}" aria-label="Delete" title="Delete">${icon("trash")}</button>
  </div>`;
}

function itemForm(kind, item = {}, parentId = "") {
  const groups = state.library?.grade.groups || [];
  const fields = {
    subjects: `<label class="ep-field"><span>Subject name</span><input name="name" maxlength="120" required value="${escapeHtml(item.name || "")}" placeholder="e.g. Mathematics"></label>
      ${groups.length ? `<fieldset class="cl-checks"><legend>Groups (leave empty if every student takes it)</legend>${groups.map((group) => `<label><input type="checkbox" name="groups" value="${escapeHtml(group)}" ${(item.groups || []).includes(group) ? "checked" : ""}>${escapeHtml(group)}</label>`).join("")}</fieldset>` : ""}`,
    books: `<label class="ep-field cl-wide"><span>Book title</span><input name="title" maxlength="180" required value="${escapeHtml(item.title || "")}" placeholder="As printed on the cover"></label>
      <label class="ep-field"><span>Medium</span><select name="medium">${option("", "Not set", item.medium || "")}${state.library.mediums.map((medium) => option(medium, medium, item.medium || "")).join("")}</select></label>
      <label class="ep-field"><span>Edition (optional)</span><input name="edition" maxlength="80" value="${escapeHtml(item.edition || "")}" placeholder="e.g. 2024"></label>
      <label class="ep-field cl-wide"><span>Official link (optional)</span><input name="officialUrl" type="url" maxlength="500" value="${escapeHtml(item.officialUrl || "")}" placeholder="https://"></label>`,
    chapters: `<label class="ep-field cl-number"><span>No.</span><input name="number" type="number" min="1" max="200" required value="${escapeHtml(item.number || "")}"></label>
      <label class="ep-field cl-wide"><span>Chapter title</span><input name="title" maxlength="200" required value="${escapeHtml(item.title || "")}"></label>`,
    topics: `<label class="ep-field cl-number"><span>No.</span><input name="number" type="number" min="1" max="200" required value="${escapeHtml(item.number || "")}"></label>
      <label class="ep-field cl-wide"><span>Topic</span><input name="title" maxlength="200" required value="${escapeHtml(item.title || "")}"></label>`,
    objectives: `<label class="ep-field cl-number"><span>Code</span><input name="code" maxlength="40" value="${escapeHtml(item.code || "")}" placeholder="Optional"></label>
      <label class="ep-field cl-wide"><span>Learning objective</span><input name="text" maxlength="500" required value="${escapeHtml(item.text || "")}" placeholder="Students will be able to…"></label>
      ${item.topics?.length ? `<label class="ep-field"><span>Topic (optional)</span><select name="topicId">${option("", "Whole chapter", item.topicId || "")}${item.topics.map((topic) => option(topic.id, `${topic.number}. ${topic.title}`, item.topicId || "")).join("")}</select></label>` : ""}`,
  };
  return `<form class="cl-form" data-cl-form="item" data-kind="${kind}" ${item.id ? `data-id="${item.id}"` : `data-parent="${escapeHtml(parentId)}"`}>
    <div class="cl-form-fields">${fields[kind]}</div>
    <div class="cl-form-actions">
      <button class="ep-button ep-button-primary cl-small" type="submit">${icon("check")}${item.id ? "Save" : "Add"}</button>
      <button class="ep-button ep-button-secondary cl-small" type="button" data-cl-action="cancel">Cancel</button>
    </div>
  </form>`;
}

function addButton(kind, parentId, label) {
  if (addingIs(kind, parentId)) return "";
  return `<button class="cl-add" type="button" data-cl-action="add" data-kind="${kind}" data-parent="${escapeHtml(parentId)}">${icon("plus")}${label}</button>`;
}

function renderChapter(chapter, book) {
  if (state.draftsOnly && !hasDraft(chapter)) return "";
  if (editingIs("chapters", chapter.id)) return `<li class="cl-chapter is-editing">${itemForm("chapters", chapter)}</li>`;
  const open = state.open.has(chapter.id);
  const topics = chapter.topics.filter((topic) => !state.draftsOnly || topic.status === "draft");
  const objectives = chapter.objectives.filter((objective) => !state.draftsOnly || objective.status === "draft");
  return `<li class="cl-chapter ${open ? "is-open" : ""}">
    <div class="cl-row">
      <button class="cl-toggle" type="button" data-cl-action="toggle" data-id="${chapter.id}" aria-expanded="${open}">
        ${icon("chevron")}<span class="cl-chapter-no">${chapter.number}</span><strong>${escapeHtml(chapter.title)}</strong>
      </button>
      <span class="cl-muted">${plural(chapter.topics.length, "topic")} · ${plural(chapter.objectives.length, "objective")}</span>
      ${statusBadge(chapter.status)}
      ${itemActions("chapters", chapter)}
    </div>
    ${open ? `<div class="cl-chapter-body">
      <div class="cl-sub">
        <h4>Topics</h4>
        ${topics.length ? `<ul class="cl-list">${topics.map((topic) => (editingIs("topics", topic.id)
    ? `<li>${itemForm("topics", topic)}</li>`
    : `<li class="cl-row"><span class="cl-chapter-no is-small">${topic.number}</span><span class="cl-grow">${escapeHtml(topic.title)}</span>${statusBadge(topic.status)}${itemActions("topics", topic)}</li>`)).join("")}</ul>` : '<p class="cl-muted">No topics yet.</p>'}
        ${addingIs("topics", chapter.id) ? itemForm("topics", { number: chapter.topics.length + 1 }, chapter.id) : addButton("topics", chapter.id, "Add topic")}
      </div>
      <div class="cl-sub">
        <h4>Learning objectives</h4>
        ${objectives.length ? `<ul class="cl-list">${objectives.map((objective) => (editingIs("objectives", objective.id)
    ? `<li>${itemForm("objectives", { ...objective, topics: chapter.topics })}</li>`
    : `<li class="cl-row">${objective.code ? `<span class="cl-code">${escapeHtml(objective.code)}</span>` : ""}<span class="cl-grow">${escapeHtml(objective.text)}${objective.topicId ? `<small class="cl-muted"> · ${escapeHtml(chapter.topics.find((topic) => topic.id === objective.topicId)?.title || "")}</small>` : ""}</span>${statusBadge(objective.status)}${itemActions("objectives", objective)}</li>`)).join("")}</ul>` : '<p class="cl-muted">No objectives yet.</p>'}
        <div class="cl-inline-actions">
          ${addingIs("objectives", chapter.id) ? itemForm("objectives", { topics: chapter.topics }, chapter.id) : `${addButton("objectives", chapter.id, "Add objective")}
          <button class="cl-add" type="button" data-cl-action="objectives-ai" data-id="${chapter.id}" data-title="${escapeHtml(chapter.title)}">${icon("sparkles")}Add from curriculum document</button>`}
        </div>
      </div>
      <div class="cl-sub cl-content-link">
        <h4>Learn and Practice</h4>
        <p class="cl-muted">EduPilot's own notes and quiz for this chapter, drafted with AI and checked by you.</p>
        <button class="ep-button ep-button-secondary cl-small" type="button" data-cl-action="chapter-content" data-id="${chapter.id}">${icon("sparkles")}Open chapter content</button>
      </div>
    </div>` : ""}
  </li>`;
}

function renderBook(book) {
  if (state.draftsOnly && !hasDraft(book)) return "";
  if (editingIs("books", book.id)) return `<div class="cl-book is-editing">${itemForm("books", book)}</div>`;
  const chapters = book.chapters.map((chapter) => renderChapter(chapter, book)).join("");
  return `<div class="cl-book">
    <div class="cl-row cl-book-head">
      <span class="cl-book-icon">${icon("book-open")}</span>
      <div class="cl-grow cl-book-title">
        <strong>${escapeHtml(book.title)}</strong>
        <span class="cl-muted">${[book.medium ? `${book.medium} medium` : "Medium not set", book.edition, sourceLabels[book.source] || ""].filter(Boolean).map(escapeHtml).join(" · ")}</span>
      </div>
      ${book.officialUrl ? `<a class="cl-link" href="${escapeHtml(book.officialUrl)}" target="_blank" rel="noopener noreferrer">${icon("external")}Official book</a>` : ""}
      ${statusBadge(book.status)}
      ${itemActions("books", book, `<button class="ep-button ep-button-primary cl-small" type="button" data-cl-action="chapters-ai" data-id="${book.id}" data-title="${escapeHtml(book.title)}">${icon("sparkles")}Add chapters</button>`)}
    </div>
    ${chapters ? `<ol class="cl-chapters">${chapters}</ol>` : `<p class="cl-muted cl-empty-line">${book.chapters.length ? "No drafts in this book." : "No chapters yet. Use Add chapters to read them from a photo of the contents page."}</p>`}
    ${addingIs("chapters", book.id) ? itemForm("chapters", { number: book.chapters.length + 1 }, book.id) : addButton("chapters", book.id, "Add one chapter")}
  </div>`;
}

function renderSubject(subject) {
  if (state.draftsOnly && !hasDraft(subject)) return "";
  if (editingIs("subjects", subject.id)) return `<article class="ep-card cl-subject is-editing">${itemForm("subjects", subject)}</article>`;
  const open = state.open.has(subject.id);
  const chapterCount = subject.books.reduce((total, book) => total + book.chapters.length, 0);
  return `<article class="ep-card cl-subject ${open ? "is-open" : ""}">
    <header class="cl-row cl-subject-head">
      <button class="cl-toggle" type="button" data-cl-action="toggle" data-id="${subject.id}" aria-expanded="${open}">
        ${icon("chevron")}<strong>${escapeHtml(subject.name)}</strong>
      </button>
      ${subject.groups.length ? `<span class="cl-groups">${subject.groups.map((group) => `<span>${escapeHtml(group)}</span>`).join("")}</span>` : ""}
      <span class="cl-muted cl-grow">${plural(subject.books.length, "book")} · ${plural(chapterCount, "chapter")} · ${escapeHtml(sourceLabels[subject.source] || "")}</span>
      ${statusBadge(subject.status)}
      ${itemActions("subjects", subject)}
    </header>
    ${open ? `<div class="cl-subject-body">
      ${subject.books.map(renderBook).join("") || '<p class="cl-muted cl-empty-line">No books yet.</p>'}
      ${addingIs("books", subject.id) ? `<div class="cl-book is-editing">${itemForm("books", {}, subject.id)}</div>` : addButton("books", subject.id, "Add book")}
    </div>` : ""}
  </article>`;
}

function renderGroups(grade) {
  if (state.editing?.kind === "groups") {
    return `<form class="cl-form cl-groups-form" data-cl-form="groups">
      <label class="ep-field cl-wide"><span>Groups for ${escapeHtml(grade.label)} (one per line)</span><textarea name="groups" rows="4" placeholder="e.g. Pre-Medical">${escapeHtml(grade.groups.join("\n"))}</textarea></label>
      <div class="cl-form-actions"><button class="ep-button ep-button-primary cl-small" type="submit">${icon("check")}Save groups</button><button class="ep-button ep-button-secondary cl-small" type="button" data-cl-action="cancel">Cancel</button></div>
    </form>`;
  }
  return `<div class="cl-row cl-group-row">
    <span class="cl-label">Groups</span>
    ${grade.groups.length ? `<span class="cl-groups">${grade.groups.map((group) => `<span>${escapeHtml(group)}</span>`).join("")}</span>` : '<span class="cl-muted">None: every student takes the same subjects.</span>'}
    <button class="ep-text-button cl-small-link" type="button" data-cl-action="edit-groups">${icon("pencil")}Edit</button>
  </div>`;
}

function renderLibrary() {
  const { overview, library } = state;
  const board = overview.boards.find((item) => item.slug === state.board);
  const gradeInfo = board.grades.find((grade) => grade.code === state.grade);
  const boardDrafts = (item) => item.grades.reduce((total, grade) => total + grade.drafts, 0);
  const subjects = library.subjects.map(renderSubject).join("");
  const gradeDrafts = library.subjects.some(hasDraft);
  return `<div class="ep-portal cl-page">
    <section class="ep-card cl-toolbar">
      <div class="cl-toolbar-top">
        <div class="cl-boards" role="tablist" aria-label="Board">
          ${overview.boards.map((item) => `<button type="button" role="tab" aria-selected="${item.slug === state.board}" class="cl-board ${item.slug === state.board ? "is-active" : ""}" data-cl-action="board" data-board="${item.slug}">
            <strong>${escapeHtml(item.shortName)}</strong><small>${escapeHtml(item.name.replace(/^[^(]*\(|\)$/g, "") || item.region)}</small>${boardDrafts(item) ? `<span class="cl-dot" title="${boardDrafts(item)} drafts">${boardDrafts(item)}</span>` : ""}
          </button>`).join("")}
        </div>
        <div class="cl-toolbar-actions">
          <label class="cl-switch"><input type="checkbox" data-cl-drafts ${state.draftsOnly ? "checked" : ""}><span></span>Drafts only</label>
          <a class="ep-button ep-button-secondary" href="#curriculum-import">${icon("upload")}Import</a>
          <a class="ep-button ep-button-primary" href="#curriculum-review">${icon("check")}Review${overview.drafts ? ` · ${overview.drafts}` : ""}</a>
        </div>
      </div>
      <div class="cl-grades" role="tablist" aria-label="Grade">
        ${board.grades.map((grade) => `<button type="button" role="tab" aria-selected="${grade.code === state.grade}" class="cl-grade ${grade.code === state.grade ? "is-active" : ""}" data-cl-action="grade" data-grade="${grade.code}">
          ${escapeHtml(grade.label)}${grade.drafts ? '<span class="cl-dot-small" aria-label="has drafts"></span>' : ""}
        </button>`).join("")}
      </div>
    </section>

    <section class="ep-card cl-grade-head">
      <div class="cl-row">
        <div class="cl-grow">
          <p class="cl-eyebrow">${escapeHtml(board.name)}</p>
          <h2>${escapeHtml(gradeInfo.label)}</h2>
        </div>
        ${board.officialUrl ? `<a class="cl-link" href="${escapeHtml(board.officialUrl)}" target="_blank" rel="noopener noreferrer">${icon("external")}Official site</a>` : ""}
        ${gradeDrafts ? `<button class="ep-button ep-button-primary" type="button" data-cl-action="approve-grade">${icon("circle-check")}Approve all drafts in ${escapeHtml(gradeInfo.label)}</button>` : ""}
      </div>
      <div class="ep-grid cl-stats">
        ${epStat({ value: gradeInfo.subjects, label: "Subjects", iconName: "layers", tone: "blue" })}
        ${epStat({ value: gradeInfo.books, label: "Books", iconName: "book-open", tone: "teal" })}
        ${epStat({ value: gradeInfo.chapters, label: "Chapters", iconName: "clipboard-list", tone: "purple" })}
        ${epStat({ value: gradeInfo.drafts, label: "Drafts to review", iconName: "clock", tone: "orange" })}
      </div>
      ${renderGroups(library.grade)}
    </section>

    ${subjects || (state.draftsOnly
    ? epEmptyState({ title: "No drafts here", text: `Everything in ${gradeInfo.label} is approved. Turn off "Drafts only" to see it.` })
    : epEmptyState({ title: "No subjects yet", text: "Add a subject below, or import books from the Sindh Textbook Board or a spreadsheet." }))}
    ${state.draftsOnly ? "" : addingIs("subjects", "grade") ? `<article class="ep-card cl-subject is-editing">${itemForm("subjects", {}, "grade")}</article>` : `<button class="cl-add cl-add-subject" type="button" data-cl-action="add" data-kind="subjects" data-parent="grade">${icon("plus")}Add subject to ${escapeHtml(gradeInfo.label)}</button>`}
    <div id="cl-modal-root">${renderModal()}</div>
  </div>`;
}

/* ---------- AI / manual chapter and objective modal ---------- */

function renderModal() {
  const modal = state.modal;
  if (!modal) return "";
  const isChapters = modal.type === "chapters";
  const tabs = isChapters
    ? [["photo", "Photo of contents page", "image"], ["paste", "Paste text", "file"], ["type", "Type them", "pencil"]]
    : [["paste", "Paste from curriculum document", "file"], ["type", "Type them", "pencil"]];
  const preview = modal.preview;
  const input = preview ? "" : modal.tab === "photo"
    ? `<div class="cl-photo-drop">
        <label class="ep-button ep-button-secondary">${icon("image")}Choose photos<input type="file" accept="image/jpeg,image/png,image/webp" multiple data-cl-photos hidden></label>
        <p class="cl-muted">Up to 3 clear photos of the contents page. They're made smaller before sending.</p>
        ${modal.images.length ? `<div class="cl-thumbs">${modal.images.map((image, index) => `<figure><img src="${image}" alt="Contents page photo ${index + 1}"><button type="button" class="ep-icon-button" data-cl-action="remove-photo" data-index="${index}" aria-label="Remove photo">${icon("close")}</button></figure>`).join("")}</div>` : ""}
      </div>`
    : modal.tab === "paste"
      ? `<label class="ep-field"><span>${isChapters ? "Contents page text" : "Learning objectives text (from the official curriculum)"}</span><textarea rows="9" data-cl-paste maxlength="${isChapters ? 12000 : 15000}" placeholder="${isChapters ? "Copy the contents page here…" : "Copy the SLOs for this chapter here…"}">${escapeHtml(modal.text)}</textarea></label>`
      : "";
  const rows = preview ? (isChapters
    ? preview.map((row, index) => `<tr>
        <td><input class="cl-cell cl-cell-no" type="number" min="1" max="200" value="${escapeHtml(row.number)}" data-col="number" aria-label="Chapter number"></td>
        <td><input class="cl-cell" maxlength="200" value="${escapeHtml(row.title)}" data-col="title" aria-label="Chapter title"></td>
        <td><input class="cl-cell" value="${escapeHtml((row.topics || []).join("; "))}" data-col="topics" aria-label="Topics, separated by semicolons" placeholder="Optional; separate with ;"></td>
        <td><button type="button" class="ep-icon-button is-danger" data-cl-action="remove-row" data-index="${index}" aria-label="Remove row">${icon("trash")}</button></td>
      </tr>`).join("")
    : preview.map((row, index) => `<tr>
        <td><input class="cl-cell cl-cell-code" maxlength="40" value="${escapeHtml(row.code)}" data-col="code" aria-label="Objective code" placeholder="Code"></td>
        <td><input class="cl-cell" maxlength="500" value="${escapeHtml(row.text)}" data-col="text" aria-label="Objective"></td>
        <td><button type="button" class="ep-icon-button is-danger" data-cl-action="remove-row" data-index="${index}" aria-label="Remove row">${icon("trash")}</button></td>
      </tr>`).join("")) : "";
  return `<div class="cl-modal" role="dialog" aria-modal="true" aria-labelledby="cl-modal-title">
    <div class="ep-card cl-modal-card">
      <header class="cl-row">
        <div class="cl-grow"><p class="cl-eyebrow">${isChapters ? "Add chapters" : "Add learning objectives"}</p><h3 id="cl-modal-title">${escapeHtml(modal.title)}</h3></div>
        <button type="button" class="ep-icon-button" data-cl-action="close-modal" aria-label="Close">${icon("close")}</button>
      </header>
      ${preview ? "" : `<div class="cl-tabs" role="tablist">${tabs.map(([key, label, iconName]) => `<button type="button" role="tab" aria-selected="${modal.tab === key}" class="${modal.tab === key ? "is-active" : ""}" data-cl-action="modal-tab" data-tab="${key}">${icon(iconName)}${label}</button>`).join("")}</div>`}
      ${input}
      ${preview ? `<div class="ep-notice ep-notice-line ep-tone-orange">${icon("warning")}<span>${modal.source === "ai" ? "AI can misread a page. Check every row against the book before saving." : "Type each row. You can add as many as you need."} Everything is saved as a draft for review.</span></div>
        <div class="ep-table-wrap cl-preview"><table class="ep-table">
          <thead><tr>${isChapters ? "<th>No.</th><th>Chapter title</th><th>Topics</th>" : "<th>Code</th><th>Objective</th>"}<th><span class="sr-only">Remove</span></th></tr></thead>
          <tbody>${rows}</tbody></table></div>
        <button class="cl-add" type="button" data-cl-action="add-row">${icon("plus")}Add row</button>` : ""}
      <p class="cl-modal-status" role="status" aria-live="polite">${escapeHtml(modal.status || "")}</p>
      <footer class="cl-form-actions">
        ${preview
    ? `<button class="ep-button ep-button-primary" type="button" data-cl-action="save-preview" ${modal.busy ? "disabled" : ""}>${icon("check")}Save ${plural(preview.length, isChapters ? "chapter" : "objective")} as drafts</button>
           <button class="ep-button ep-button-secondary" type="button" data-cl-action="restart-modal">Start again</button>`
    : modal.tab === "type"
      ? ""
      : `<button class="ep-button ep-button-primary" type="button" data-cl-action="read-ai" ${modal.busy ? "disabled" : ""}>${icon("sparkles")}${modal.busy ? "Reading…" : isChapters ? "Read chapters" : "Find objectives"}</button>`}
        <button class="ep-button ep-button-secondary" type="button" data-cl-action="close-modal">Cancel</button>
      </footer>
    </div>
  </div>`;
}

function refreshModal() {
  const root = document.querySelector("#cl-modal-root");
  if (root) root.innerHTML = renderModal();
}

function syncPreviewFromDom() {
  const modal = state.modal;
  if (!modal?.preview) return;
  const rows = [...document.querySelectorAll(".cl-preview tbody tr")];
  modal.preview = rows.map((row) => {
    const value = (col) => row.querySelector(`[data-col="${col}"]`)?.value ?? "";
    return modal.type === "chapters"
      ? { number: value("number"), title: value("title").trim(), topics: value("topics").split(";").map((topic) => topic.trim()).filter(Boolean) }
      : { code: value("code").trim(), text: value("text").trim() };
  });
}

function openModal(type, id, title) {
  state.modal = {
    type, id, title, tab: type === "chapters" ? "photo" : "paste",
    images: [], text: "", preview: null, source: "ai", busy: false, status: "",
  };
  refreshModal();
}

async function shrinkImage(file) {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d").drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close?.();
  return canvas.toDataURL("image/jpeg", 0.82);
}

/* ---------- Import ---------- */

function renderCreated(created) {
  const parts = Object.entries(created || {}).filter(([, count]) => count);
  return parts.length ? `<div class="cl-created">${parts.map(([kind, count]) => `<span><strong>${count}</strong> ${escapeHtml(count === 1 ? kind.slice(0, -1) : kind)}</span>`).join("")}</div>` : "";
}

const transferLabels = {
  grades: "Grades", subjects: "Subjects", books: "Books", chapters: "Chapters", topics: "Topics",
  objectives: "Objectives", content: "Learn and Practice", samplePlans: "Sample lesson plans",
};
const libraryFileMaxMb = 30;

// Export the whole library to a file, or import such a file from another server.
function renderTransfer() {
  const transfer = state.transfer || {};
  const result = transfer.result;
  const rows = result ? Object.keys(transferLabels).filter((kind) => {
    const count = result.counts[kind];
    return count.added || count.updated || count.unchanged || result.notInFile[kind];
  }) : [];
  return `<section class="ep-card cl-import-card cl-transfer">
    <span class="cl-import-icon ep-tone-teal">${icon("refresh")}</span>
    <h3>Move the library to another server</h3>
    <p>Export saves the whole library to one file: grades and groups, subjects, books, chapters, topics, objectives, Learn and Practice content (drafts and approved) and sample lesson plans. Import that file on the live server to add what's new and update what changed. Nothing is deleted, and each item keeps its draft or approved status.</p>
    <div class="cl-transfer-row">
      <a class="ep-button ep-button-secondary" href="/api/curriculum/library/export" download>${icon("download")}Export library</a>
      <form class="cl-upload" data-cl-form="library-file">
        <label class="ep-field"><span>Library file (.json)</span><input type="file" name="file" accept=".json,application/json" required></label>
        <button class="ep-button ep-button-primary" type="submit" ${transfer.busy ? "disabled" : ""}>${icon("eye")}${transfer.busy === "preview" ? "Checking…" : "Check file"}</button>
      </form>
    </div>
    ${transfer.fileName && result ? `<div class="cl-result ${result.preview ? "is-preview" : ""}" role="status">
      <p>${escapeHtml(result.message)}</p>
      <small class="cl-muted">${escapeHtml(transfer.fileName)}${result.exportedAt ? ` · exported ${escapeHtml(new Date(result.exportedAt).toLocaleString())}` : ""}</small>
      ${rows.length ? `<div class="ep-table-wrap"><table class="ep-table cl-transfer-table">
        <thead><tr><th>Item</th><th>New</th><th>Updated</th><th>Unchanged</th><th>Only on this server</th></tr></thead>
        <tbody>${rows.map((kind) => `<tr><td>${transferLabels[kind]}</td><td>${result.counts[kind].added}</td><td>${result.counts[kind].updated}</td><td>${result.counts[kind].unchanged}</td><td>${result.notInFile[kind]}</td></tr>`).join("")}</tbody>
      </table></div>` : ""}
      ${result.preview && rows.some((kind) => result.notInFile[kind]) ? '<p class="cl-muted cl-note">"Only on this server" items stay as they are. Delete them in the library if they aren\'t needed.</p>' : ""}
      ${result.preview && rows.some((kind) => result.counts[kind].added || result.counts[kind].updated) ? `<div class="cl-actions">
        <button class="ep-button ep-button-primary" type="button" data-cl-action="library-import" ${transfer.busy ? "disabled" : ""}>${icon("upload")}${transfer.busy === "import" ? "Importing…" : "Import now"}</button>
        <button class="ep-button ep-button-secondary" type="button" data-cl-action="library-cancel" ${transfer.busy ? "disabled" : ""}>Cancel</button>
      </div>` : ""}
    </div>` : ""}
    ${transfer.error ? `<p class="cl-error" role="alert">${escapeHtml(transfer.error)}</p>` : ""}
    ${transfer.problems?.length ? `<details open><summary>${plural(transfer.problemCount || transfer.problems.length, "problem")}${transfer.problemCount > transfer.problems.length ? ` (first ${transfer.problems.length} shown)` : ""}</summary><div class="ep-table-wrap"><table class="ep-table cl-problems"><thead><tr><th>Item</th><th>Problem</th></tr></thead><tbody>${transfer.problems.map((problem) => `<tr><td>${escapeHtml(problem.where)}</td><td>${escapeHtml(problem.message)}</td></tr>`).join("")}</tbody></table></div></details>` : ""}
  </section>`;
}

async function sendLibraryFile(preview) {
  const transfer = state.transfer;
  transfer.busy = preview ? "preview" : "import";
  transfer.error = "";
  transfer.problems = [];
  shell("curriculum-import", renderImport());
  try {
    transfer.result = await api(`/api/curriculum/library/import${preview ? "?preview=1" : ""}`, {
      method: "POST",
      headers: { "Content-Type": "application/octet-stream" },
      body: transfer.file,
    });
    if (!preview) {
      transfer.file = null;
      toast(transfer.result.message);
    }
  } catch (error) {
    transfer.result = null;
    transfer.error = error.message;
    transfer.problems = error.body?.problems || [];
    transfer.problemCount = error.body?.problemCount || 0;
  }
  transfer.busy = "";
  if (currentRoute() === "curriculum-import") shell("curriculum-import", renderImport());
}

function renderImport() {
  const stbb = state.stbbResult;
  const sheet = state.sheetResult;
  return `<div class="ep-portal cl-page">
    <div class="ep-notice ep-notice-line ep-tone-blue">${icon("info")}<span>Everything imported is saved as a <strong>draft</strong>. Families and teachers only see items after they're approved in <a href="#curriculum-review">Curriculum review</a>.</span></div>
    <div class="cl-import-grid">
      <section class="ep-card cl-import-card">
        <span class="cl-import-icon ep-tone-teal">${icon("book-open")}</span>
        <h3>Sindh Textbook Board</h3>
        <p>Reads the board's eBooks site and adds every book from KG to Class 12, with its subject, medium and official link. Class 11–12 books go under BIEK.</p>
        <button class="ep-button ep-button-primary" type="button" data-cl-action="sync-stbb" ${stbb?.busy ? "disabled" : ""}>${icon("refresh")}${stbb?.busy ? "Syncing… this takes about a minute" : "Sync now"}</button>
        ${stbb?.message ? `<div class="cl-result" role="status"><p>${escapeHtml(stbb.message)}</p>${renderCreated(stbb.created)}
          ${stbb.unmatched?.length ? `<details><summary>${plural(stbb.unmatched.length, "book")} couldn't be matched to a subject</summary><ul>${stbb.unmatched.map((item) => `<li>${escapeHtml(item)}</li>`).join("")}</ul><p class="cl-muted">Add these by hand in the library if they're needed.</p></details>` : ""}</div>` : ""}
        ${stbb?.error ? `<p class="cl-error" role="alert">${escapeHtml(stbb.error)}</p>` : ""}
      </section>
      <section class="ep-card cl-import-card">
        <span class="cl-import-icon ep-tone-blue">${icon("file-up")}</span>
        <h3>Spreadsheet</h3>
        <p>For any board or book: one row per subject, book, chapter, topic or objective. Fill in the template in Excel or Google Sheets and save it as CSV.</p>
        <a class="ep-button ep-button-secondary" href="/api/curriculum/import/template.csv" download>${icon("download")}Download template</a>
        <form class="cl-upload" data-cl-form="sheet">
          <label class="ep-field"><span>CSV file</span><input type="file" name="file" accept=".csv,text/csv" required></label>
          <button class="ep-button ep-button-primary" type="submit" ${sheet?.busy ? "disabled" : ""}>${icon("upload")}${sheet?.busy ? "Uploading…" : "Upload"}</button>
        </form>
        ${sheet?.message ? `<div class="cl-result" role="status"><p>${escapeHtml(sheet.message)}</p>${renderCreated(sheet.created)}</div>` : ""}
        ${sheet?.error ? `<p class="cl-error" role="alert">${escapeHtml(sheet.error)}</p>` : ""}
        ${sheet?.problems?.length ? `<details open><summary>${plural(sheet.problemCount || sheet.problems.length, "row")} skipped</summary><div class="ep-table-wrap"><table class="ep-table cl-problems"><thead><tr><th>Line</th><th>Problem</th></tr></thead><tbody>${sheet.problems.map((problem) => `<tr><td>${problem.line}</td><td>${escapeHtml(problem.message)}</td></tr>`).join("")}</tbody></table></div></details>` : ""}
      </section>
      <section class="ep-card cl-import-card">
        <span class="cl-import-icon ep-tone-purple">${icon("sparkles")}</span>
        <h3>Chapters from a contents page</h3>
        <p>Open a book in the library and choose <strong>Add chapters</strong>. Take a photo of the contents page or paste its text, and AI lists the chapters for you to check before saving.</p>
        <a class="ep-button ep-button-secondary" href="#curriculum-library">${icon("book")}Open the library</a>
        <p class="cl-muted cl-note">The Sindh Textbook Board site doesn't allow other apps to download its PDFs, so chapters can't be read from the books automatically.</p>
      </section>
    </div>
    ${renderTransfer()}
  </div>`;
}

/* ---------- Review ---------- */

function renderReview() {
  const groups = state.review.groups;
  const total = groups.reduce((sum, group) => sum + group.total, 0);
  return `<div class="ep-portal cl-page">
    <div class="ep-grid cl-stats">
      ${epStat({ value: total, label: "Drafts waiting", iconName: "clock", tone: "orange" })}
      ${epStat({ value: groups.length, label: "Grades with drafts", iconName: "layers", tone: "blue" })}
      ${epStat({ value: state.review.requests.length, label: "Requests from families", iconName: "users", tone: "purple" })}
    </div>
    <div class="ep-notice ep-notice-line ep-tone-blue">${icon("shield")}<span>Check each item against the official book before approving. Approved subjects, books and chapters will appear in the dropdowns and chapter lists that families and teachers use.</span></div>
    <section class="ep-card ep-panel-body">
      ${groups.length ? `<div class="ep-table-wrap"><table class="ep-table cl-review-table">
        <thead><tr><th>Board</th><th>Grade</th><th>Subjects</th><th>Books</th><th>Chapters</th><th>Topics</th><th>Objectives</th><th><span class="sr-only">Actions</span></th></tr></thead>
        <tbody>${groups.map((group) => `<tr>
          <td><strong>${escapeHtml(group.boardName)}</strong></td><td>${escapeHtml(group.gradeLabel)}</td>
          ${["subjects", "books", "chapters", "topics", "objectives"].map((kind) => `<td>${group.counts[kind] || '<span class="cl-muted">–</span>'}</td>`).join("")}
          <td><div class="cl-actions">
            <button class="ep-button ep-button-secondary cl-small" type="button" data-cl-action="open-review" data-board="${group.board}" data-grade="${group.grade}">${icon("eye")}Open</button>
            <button class="ep-button ep-button-primary cl-small" type="button" data-cl-action="approve-group" data-board="${group.board}" data-grade="${group.grade}" data-label="${escapeHtml(`${group.boardName} ${group.gradeLabel}`)}" data-total="${group.total}">${icon("check")}Approve all</button>
          </div></td>
        </tr>`).join("")}</tbody></table></div>`
    : epEmptyState({ title: "Nothing waiting for review", text: "New imports, AI chapter lists and items added by hand will appear here as drafts." })}
    </section>
    ${renderRequests(state.review.requests)}
  </div>`;
}

// Boards, classes and subjects families typed because they weren't listed.
function renderRequests(requests) {
  return `<section class="ep-panel cl-requests">
    <div class="ep-panel-head"><h2 class="ep-section-label">${icon("users")}<span>Requests from families</span></h2></div>
    <div class="ep-card ep-panel-body">
      <p class="ep-caption">When a parent or student chooses <strong>Other / not listed</strong> or types a subject that isn't in the list, it shows here. Add it to the library if it's right, then mark it as added.</p>
      ${requests.length ? `<ul class="cl-request-list">${requests.map((request) => `<li class="cl-request">
        <span class="cl-request-copy"><strong>${escapeHtml(request.board)}${request.grade ? ` · ${escapeHtml(request.grade)}` : ""}</strong>
          <span class="cl-request-subjects">${request.subjects.map((subject) => `<span class="cl-pill">${escapeHtml(subject)}</span>`).join("")}</span>
          <small>${escapeHtml([request.organization, request.requestedBy && `asked by ${request.requestedBy}`, new Date(request.createdAt).toLocaleDateString()].filter(Boolean).join(" · "))}</small></span>
        <span class="cl-actions">
          <button class="ep-button ep-button-primary cl-small" type="button" data-cl-action="request" data-id="${request.id}" data-status="added">${icon("check")}Added</button>
          <button class="ep-button ep-button-secondary cl-small" type="button" data-cl-action="request" data-id="${request.id}" data-status="dismissed">Dismiss</button>
        </span>
      </li>`).join("")}</ul>` : '<p class="ep-empty-line">No requests right now.</p>'}
    </div>
  </section>`;
}

/* ---------- Settings (Admin) ---------- */

function renderSettings() {
  return `<div class="ep-portal cl-page">
    <div class="ep-notice ep-notice-line ep-tone-blue">${icon("info")}<span>Choose the boards and grades your academy offers. Parents and teachers in your academy will choose from these when they set up a child or a teaching profile.</span></div>
    <form class="cl-settings" data-cl-form="settings">
      ${state.settings.boards.map((board) => `<section class="ep-card cl-setting ${board.enabled ? "" : "is-off"}" data-board="${board.slug}">
        <header class="cl-row">
          <div class="cl-grow"><h3>${escapeHtml(board.name)}</h3><p class="cl-muted">${escapeHtml(board.description)}</p></div>
          <label class="cl-switch"><input type="checkbox" name="enabled" ${board.enabled ? "checked" : ""} data-cl-board-toggle><span></span>Offered</label>
        </header>
        <fieldset class="cl-grade-checks" ${board.enabled ? "" : "disabled"}>
          <legend class="cl-label">Grades</legend>
          ${board.grades.map((grade) => `<label class="cl-chip-check"><input type="checkbox" name="grade" value="${grade.code}" ${grade.enabled ? "checked" : ""}><span>${escapeHtml(grade.label)}</span></label>`).join("")}
          <button type="button" class="ep-text-button cl-small-link" data-cl-action="all-grades">Select all</button>
        </fieldset>
      </section>`).join("")}
      <div class="cl-form-actions"><button class="ep-button ep-button-primary" type="submit">${icon("check")}Save settings</button></div>
    </form>
  </div>`;
}

/* ---------- Loading ---------- */

export async function renderCurriculumPage(route, { quiet = false } = {}) {
  const user = currentApiUser();
  const allowed = route === "curriculum-settings" ? ["admin", "system"] : ["system"];
  if (!user || !allowed.includes(user.role)) {
    shell(route, `<section class="ep-card ep-message"><h2>${route === "curriculum-settings" ? "Admins only" : "Super Admin only"}</h2><p>Sign in with the right account to use this screen.</p></section>`);
    return;
  }
  const scroll = window.scrollY;
  if (!quiet) shell(route, epLoadingState("Loading the curriculum…"));
  try {
    let content;
    if (route === "curriculum-library") {
      state.overview = await api("/api/curriculum/overview");
      const board = state.overview.boards.find((item) => item.slug === state.board) || state.overview.boards[0];
      state.board = board.slug;
      if (!board.grades.some((grade) => grade.code === state.grade)) state.grade = board.grades[0]?.code;
      remember();
      state.library = await api(`/api/curriculum/library?board=${encodeURIComponent(state.board)}&grade=${encodeURIComponent(state.grade)}`);
      content = renderLibrary();
    } else if (route === "curriculum-import") {
      content = renderImport();
    } else if (route === "curriculum-review") {
      const [review, requests] = await Promise.all([api("/api/curriculum/review"), api("/api/curriculum/requests")]);
      state.review = { ...review, requests: requests.requests };
      content = renderReview();
    } else {
      state.settings = await api("/api/curriculum/settings");
      content = renderSettings();
    }
    if (currentRoute() !== route) return;
    shell(route, content);
    if (quiet) window.scrollTo({ top: scroll });
  } catch (error) {
    if (currentRoute() !== route) return;
    shell(route, `<section class="ep-card ep-message"><h2>Curriculum unavailable</h2><p role="alert">${escapeHtml(error.message)}</p></section>`);
  }
}

function reload() {
  return renderCurriculumPage(currentRoute(), { quiet: true });
}

export function handleCurriculumRealtime(message) {
  if (message.type !== "curriculum-library-updated") return;
  const route = currentRoute();
  if (!["curriculum-library", "curriculum-review"].includes(route) || state.editing || state.modal) return;
  void reload();
}

/* ---------- Events ---------- */

function findItem(kind, id) {
  for (const subject of state.library?.subjects || []) {
    if (kind === "subjects" && subject.id === id) return subject;
    for (const book of subject.books) {
      if (kind === "books" && book.id === id) return book;
      for (const chapter of book.chapters) {
        if (kind === "chapters" && chapter.id === id) return chapter;
        if (kind === "topics") { const topic = chapter.topics.find((item) => item.id === id); if (topic) return topic; }
        if (kind === "objectives") { const objective = chapter.objectives.find((item) => item.id === id); if (objective) return objective; }
      }
    }
  }
  return null;
}

const labels = { subjects: "subject", books: "book", chapters: "chapter", topics: "topic", objectives: "objective" };

document.addEventListener("click", async (event) => {
  const button = event.target.closest("[data-cl-action]");
  if (!button || !curriculumRoutes.has(currentRoute())) return;
  const action = button.dataset.clAction;
  const { kind, id } = button.dataset;
  try {
    if (action === "board") {
      state.board = button.dataset.board;
      state.editing = null;
      state.open.clear();
      return void renderCurriculumPage("curriculum-library");
    }
    if (action === "grade") {
      state.grade = button.dataset.grade;
      state.editing = null;
      state.open.clear();
      return void renderCurriculumPage("curriculum-library");
    }
    if (action === "toggle") {
      if (state.open.has(id)) state.open.delete(id);
      else state.open.add(id);
      return void shell("curriculum-library", renderLibrary());
    }
    if (action === "edit" || action === "add" || action === "edit-groups" || action === "cancel") {
      state.editing = action === "edit" ? { kind, id } : action === "add" ? { kind, new: true, parentId: button.dataset.parent } : action === "edit-groups" ? { kind: "groups" } : null;
      if (action === "add" && button.dataset.parent !== "grade") state.open.add(button.dataset.parent);
      shell("curriculum-library", renderLibrary());
      document.querySelector(".cl-form input, .cl-form textarea")?.focus();
      return;
    }
    if (action === "approve") {
      const result = await api(`/api/curriculum/${kind}/${id}`, { method: "PATCH", body: JSON.stringify({ status: "approved" }) });
      toast(result.message);
      return void reload();
    }
    if (action === "delete") {
      const item = findItem(kind, id);
      const below = kind === "subjects" ? " and all its books and chapters" : kind === "books" ? " and all its chapters" : kind === "chapters" ? " and its topics and objectives" : "";
      if (!window.confirm(`Delete this ${labels[kind]}${below}? This can't be undone.${item?.status === "approved" ? " It's already approved." : ""}`)) return;
      const result = await api(`/api/curriculum/${kind}/${id}`, { method: "DELETE" });
      toast(result.message);
      return void reload();
    }
    if (action === "approve-grade") {
      const label = state.library.grade.label;
      if (!window.confirm(`Approve every draft in ${state.library.board.shortName} ${label}? Check them against the official books first.`)) return;
      const result = await api("/api/curriculum/review/approve", { method: "POST", body: JSON.stringify({ board: state.board, grade: state.grade }) });
      toast(result.message);
      return void reload();
    }
    if (action === "chapters-ai") return openModal("chapters", id, button.dataset.title);
    if (action === "chapter-content") {
      sessionStorage.setItem("edupilotContentChapter", id);
      window.location.hash = "curriculum-content";
      return;
    }
    if (action === "objectives-ai") return openModal("objectives", id, button.dataset.title);
    if (action === "close-modal") {
      state.modal = null;
      return refreshModal();
    }
    if (action === "modal-tab") {
      state.modal.tab = button.dataset.tab;
      state.modal.status = "";
      if (state.modal.tab === "type") {
        state.modal.source = "manual";
        state.modal.preview = state.modal.type === "chapters" ? [{ number: 1, title: "", topics: [] }] : [{ code: "", text: "" }];
      }
      return refreshModal();
    }
    if (action === "remove-photo") {
      state.modal.images.splice(Number(button.dataset.index), 1);
      return refreshModal();
    }
    if (action === "restart-modal") {
      state.modal.preview = null;
      state.modal.status = "";
      state.modal.tab = state.modal.type === "chapters" ? "photo" : "paste";
      state.modal.source = "ai";
      return refreshModal();
    }
    if (action === "add-row" || action === "remove-row") {
      syncPreviewFromDom();
      const { preview, type } = state.modal;
      if (action === "remove-row") preview.splice(Number(button.dataset.index), 1);
      else preview.push(type === "chapters" ? { number: (Number(preview.at(-1)?.number) || 0) + 1, title: "", topics: [] } : { code: "", text: "" });
      return refreshModal();
    }
    if (action === "read-ai") {
      const modal = state.modal;
      if (modal.tab === "paste") modal.text = document.querySelector("[data-cl-paste]")?.value || "";
      modal.busy = true;
      modal.status = "Reading… this can take up to half a minute.";
      refreshModal();
      try {
        const result = modal.type === "chapters"
          ? await api("/api/curriculum/ai/chapters", { method: "POST", body: JSON.stringify({ bookId: modal.id, ...(modal.tab === "photo" ? { images: modal.images } : { text: modal.text }) }) })
          : await api("/api/curriculum/ai/objectives", { method: "POST", body: JSON.stringify({ chapterId: modal.id, text: modal.text }) });
        modal.preview = modal.type === "chapters" ? result.chapters : result.objectives;
        modal.source = "ai";
        modal.status = result.message;
      } catch (error) {
        modal.status = error.message;
      }
      modal.busy = false;
      return refreshModal();
    }
    if (action === "save-preview") {
      syncPreviewFromDom();
      const modal = state.modal;
      const rows = modal.type === "chapters" ? modal.preview.filter((row) => row.title) : modal.preview.filter((row) => row.text);
      if (!rows.length) {
        modal.status = "Add at least one row with text.";
        return refreshModal();
      }
      modal.busy = true;
      refreshModal();
      try {
        const result = modal.type === "chapters"
          ? await api(`/api/curriculum/books/${modal.id}/chapters/bulk`, { method: "POST", body: JSON.stringify({ chapters: rows, source: modal.source }) })
          : await api(`/api/curriculum/chapters/${modal.id}/objectives/bulk`, { method: "POST", body: JSON.stringify({ objectives: rows, source: modal.source }) });
        state.open.add(modal.id);
        state.modal = null;
        toast(result.message);
        return void reload();
      } catch (error) {
        modal.busy = false;
        modal.status = error.message;
        return refreshModal();
      }
    }
    if (action === "sync-stbb") {
      state.stbbResult = { busy: true };
      shell("curriculum-import", renderImport());
      try {
        state.stbbResult = await api("/api/curriculum/import/stbb", { method: "POST", body: "{}" });
      } catch (error) {
        state.stbbResult = { error: error.message };
      }
      if (currentRoute() === "curriculum-import") shell("curriculum-import", renderImport());
      return;
    }
    if (action === "library-import") {
      if (!state.transfer?.file) return;
      if (!window.confirm("Import this library file now? New items are added and changed items are updated. Nothing is deleted.")) return;
      return void sendLibraryFile(false);
    }
    if (action === "library-cancel") {
      state.transfer = null;
      return void shell("curriculum-import", renderImport());
    }
    if (action === "open-review") {
      state.board = button.dataset.board;
      state.grade = button.dataset.grade;
      state.draftsOnly = true;
      state.open.clear();
      remember();
      window.location.hash = "curriculum-library";
      return;
    }
    if (action === "approve-group") {
      if (!window.confirm(`Approve all ${button.dataset.total} drafts in ${button.dataset.label}? Check them against the official books first.`)) return;
      const result = await api("/api/curriculum/review/approve", { method: "POST", body: JSON.stringify({ board: button.dataset.board, grade: button.dataset.grade }) });
      toast(result.message);
      return void reload();
    }
    if (action === "request") {
      const result = await api(`/api/curriculum/requests/${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify({ status: button.dataset.status }) });
      toast(result.message);
      return void reload();
    }
    if (action === "all-grades") {
      button.closest("fieldset").querySelectorAll('input[name="grade"]').forEach((input) => { input.checked = true; });
    }
  } catch (error) {
    toast(error.message);
  }
});

document.addEventListener("change", async (event) => {
  if (!curriculumRoutes.has(currentRoute())) return;
  if (event.target.matches("[data-cl-drafts]")) {
    state.draftsOnly = event.target.checked;
    remember();
    shell("curriculum-library", renderLibrary());
    return;
  }
  if (event.target.matches("[data-cl-board-toggle]")) {
    const card = event.target.closest(".cl-setting");
    card.classList.toggle("is-off", !event.target.checked);
    card.querySelector("fieldset").disabled = !event.target.checked;
    return;
  }
  if (event.target.matches("[data-cl-photos]")) {
    const modal = state.modal;
    const files = [...event.target.files].slice(0, 3 - modal.images.length);
    modal.status = "Preparing photos…";
    refreshModal();
    try {
      for (const file of files) {
        if (!/^image\/(jpeg|png|webp)$/.test(file.type)) throw new Error("Choose JPEG, PNG or WebP photos.");
        const image = await shrinkImage(file);
        if (image.length > 1.9 * 1024 * 1024) throw new Error("That photo is too large even after shrinking. Crop it to the contents page.");
        modal.images.push(image);
      }
      modal.status = modal.images.length ? `${plural(modal.images.length, "photo")} ready.` : "";
    } catch (error) {
      modal.status = error.message;
    }
    if (modal.images.reduce((total, image) => total + image.length, 0) > 1.9 * 1024 * 1024) {
      modal.images.pop();
      modal.status = "Those photos are too large together. Use fewer or crop them.";
    }
    refreshModal();
  }
});

document.addEventListener("submit", async (event) => {
  const form = event.target.closest("[data-cl-form]");
  if (!form || !curriculumRoutes.has(currentRoute())) return;
  event.preventDefault();
  const submit = form.querySelector('[type="submit"]');
  if (submit) submit.disabled = true;
  try {
    const type = form.dataset.clForm;
    const data = new FormData(form);
    if (type === "item") {
      const { kind, id, parent } = form.dataset;
      const body = {};
      for (const [key, value] of data.entries()) if (key !== "groups") body[key] = value;
      if (kind === "subjects") body.groups = data.getAll("groups");
      if (kind === "objectives" && "topicId" in body && !body.topicId) body.topicId = null;
      if (!id) {
        if (kind === "subjects") Object.assign(body, { board: state.board, grade: state.grade });
        else body[{ books: "subjectId", chapters: "bookId", topics: "chapterId", objectives: "chapterId" }[kind]] = parent;
      }
      const result = await api(id ? `/api/curriculum/${kind}/${id}` : `/api/curriculum/${kind}`, { method: id ? "PATCH" : "POST", body: JSON.stringify(body) });
      if (!id && kind === "subjects") state.open.add(result.id);
      state.editing = null;
      toast(result.message);
      return void reload();
    }
    if (type === "groups") {
      const groups = String(data.get("groups") || "").split("\n").map((group) => group.trim()).filter(Boolean);
      const result = await api(`/api/curriculum/boards/${state.board}/grades/${state.grade}`, { method: "PATCH", body: JSON.stringify({ groups }) });
      state.editing = null;
      toast(result.message);
      return void reload();
    }
    if (type === "sheet") {
      const file = data.get("file");
      if (!file?.size) throw new Error("Choose a CSV file.");
      if (file.size > 1.5 * 1024 * 1024) throw new Error("The file is larger than 1.5 MB. Split it into smaller files.");
      state.sheetResult = { busy: true };
      shell("curriculum-import", renderImport());
      try {
        state.sheetResult = await api("/api/curriculum/import/spreadsheet", { method: "POST", body: JSON.stringify({ csv: await file.text() }) });
      } catch (error) {
        state.sheetResult = { error: error.message, problems: error.body?.problems || [] };
      }
      shell("curriculum-import", renderImport());
      return;
    }
    if (type === "library-file") {
      const file = data.get("file");
      if (!file?.size) throw new Error("Choose the library file.");
      if (file.size > libraryFileMaxMb * 1024 * 1024) throw new Error(`The file is larger than ${libraryFileMaxMb} MB.`);
      state.transfer = { file, fileName: file.name };
      await sendLibraryFile(true);
      return;
    }
    if (type === "settings") {
      const boards = [...form.querySelectorAll(".cl-setting")].map((card) => ({
        slug: card.dataset.board,
        enabled: card.querySelector('[name="enabled"]').checked,
        grades: [...card.querySelectorAll('[name="grade"]:checked')].map((input) => input.value),
      }));
      const result = await api("/api/curriculum/settings", { method: "PUT", body: JSON.stringify({ boards }) });
      toast(result.message);
      return void reload();
    }
  } catch (error) {
    toast(error.message);
  } finally {
    if (submit?.isConnected) submit.disabled = false;
  }
});
