// Admins and the Super Admin: chapter content (curriculum Phases 3 and 6).
// Review AI and hand-written Learn notes and Practice quizzes, review teachers'
// chapter notes, draft the starting set with AI, and see content gaps.
// Route #curriculum-content. Server: /api/curriculum/content*, /api/progress/content-gaps.
import { icon, escapeHtml } from "../utils.js";
import { epBadge, epEmptyState, epLoadingState, epPage, epStat, epNotice } from "../components/ui-kit.js";
import { loadCurriculumOptions, curriculumOptions } from "../components/curriculum-picker.js";
import { api, toast, currentRoute, role, openChapter, errorCard } from "../components/learning-common.js";

export const curriculumContentRoutes = new Set(["curriculum-content"]);

const state = {
  tab: "draft",
  items: null,
  chapter: null,
  gaps: null,
  gapBoard: "",
  editing: null,
  batch: { board: "sindh", grades: ["class-1", "class-2", "class-3", "class-4", "class-5"], subjects: ["Mathematics", "English", "General Science"], running: false, made: 0, failed: [], remaining: null, stop: false },
};

const kindInfo = { learn: ["Learn notes", "blue", "sparkles"], practice: ["Practice quiz", "teal", "target"], note: ["Teacher note", "purple", "message"] };
const statusInfo = { draft: ["Waiting for review", "orange", "clock"], approved: ["Approved", "green", "circle-check"], rejected: ["Rejected", "red", "circle-x"] };

function shell(content) {
  document.querySelector("#app").innerHTML = window.appShared.renderShell(epPage(`<div class="lh-page cc-page">${content}</div>`), "Chapter content", "LEARN NOTES · PRACTICE QUIZZES · TEACHER NOTES");
}

function tabs() {
  const list = [
    ...(state.chapter ? [["chapter", "This chapter", "book-open"]] : []),
    ["draft", "Waiting for review", "clock"], ["approved", "Approved", "circle-check"], ["rejected", "Rejected", "circle-x"],
    ["batch", "Draft the starting set", "sparkles"], ["gaps", "Content gaps", "chart"],
  ];
  return `<nav class="lh-bar ep-card" aria-label="Chapter content"><div class="lh-tabs">${list.map(([key, label, iconName]) => `<button class="lh-tab ${state.tab === key ? "is-active" : ""}" type="button" data-cc-tab="${key}">${icon(iconName)}${label}</button>`).join("")}</div></nav>`;
}

/* ---------- previews ---------- */

function preview(item) {
  const content = item.content;
  if (item.kind === "learn") {
    return `<div class="cc-preview">
      <p>${escapeHtml(content.explanation)}</p>
      ${content.keyWords.length ? `<p class="cc-sub"><b>Key words:</b> ${content.keyWords.map((word) => `${escapeHtml(word.term)} (${escapeHtml(word.meaning)})`).join("; ")}</p>` : ""}
      ${content.examples.map((example, index) => `<div class="lc-example"><p class="lc-example-q"><b>Example ${index + 1}.</b> ${escapeHtml(example.problem)}</p>${example.steps.length ? `<ol>${example.steps.map((step) => `<li>${escapeHtml(step)}</li>`).join("")}</ol>` : ""}${example.answer ? `<p class="lc-example-a">${icon("circle-check")}<span>${escapeHtml(example.answer)}</span></p>` : ""}</div>`).join("")}
      <p class="cc-sub"><b>Summary:</b> ${escapeHtml(content.summary)}</p>
    </div>`;
  }
  if (item.kind === "practice") {
    return `<ol class="cc-preview cc-questions">${content.questions.map((question) => `<li><p><b>${escapeHtml(question.prompt)}</b></p>
      ${question.type === "choice" ? `<ul class="cc-options">${question.options.map((option, index) => `<li class="${index === question.answer ? "is-right" : ""}">${index === question.answer ? icon("check") : ""}${escapeHtml(option)}</li>`).join("")}</ul>` : `<p class="cc-sub">Accepted: ${question.answers.map(escapeHtml).join(", ")}</p>`}
      ${question.hint ? `<p class="cc-sub"><b>Hint:</b> ${escapeHtml(question.hint)}</p>` : ""}
      ${question.explanation ? `<p class="cc-sub"><b>Why:</b> ${escapeHtml(question.explanation)}</p>` : ""}
      ${question.objectiveId ? "" : '<p class="cc-sub cc-warn">Not linked to an objective</p>'}</li>`).join("")}</ol>`;
  }
  return `<div class="cc-preview"><p><b>${escapeHtml(content.title)}</b></p><p>${escapeHtml(content.body)}</p></div>`;
}

function itemCard(item) {
  const [kindLabel, kindTone, kindIcon] = kindInfo[item.kind];
  const [statusLabel, statusTone, statusIcon] = statusInfo[item.status];
  const source = item.source === "ai" ? "AI draft" : item.source === "teacher" ? `By ${item.author || "a teacher"}` : "Written by hand";
  return `<article class="ep-card cc-item">
    <header class="cc-item-head">
      <span class="lp-type">${icon(kindIcon)}${kindLabel}</span>
      ${epBadge(source, item.source === "ai" ? "purple" : "slate", item.source === "ai" ? "sparkles" : "")}
      ${epBadge(statusLabel, statusTone, statusIcon)}
    </header>
    <p class="cc-place">${escapeHtml(`${item.place.board} · ${item.place.grade} · ${item.place.subject}${item.place.medium ? ` (${item.place.medium})` : ""}`)}<br><strong>${escapeHtml(item.place.chapter)}</strong></p>
    ${item.reviewNote ? `<p class="cc-sub">${icon("message")}${escapeHtml(item.reviewNote)}</p>` : ""}
    <details class="cc-details"><summary>${icon("eye")}Read it</summary>${preview(item)}</details>
    <div class="cc-actions">
      ${item.status !== "approved" ? `<button class="ep-button ep-button-primary cl-small" type="button" data-cc-status="approved" data-id="${item.id}">${icon("check")}Approve</button>` : ""}
      <button class="ep-button ep-button-secondary cl-small" type="button" data-cc-edit="${item.id}">${icon("pencil")}Edit</button>
      ${item.status !== "rejected" ? `<button class="ep-button ep-button-quiet cl-small" type="button" data-cc-status="rejected" data-id="${item.id}">${icon("circle-x")}Reject</button>` : ""}
      <button class="ep-button ep-button-quiet cl-small" type="button" data-cc-view="${item.chapterId}">${icon("external")}Chapter page</button>
      <button class="ep-button ep-button-danger cl-small" type="button" data-cc-delete="${item.id}">${icon("trash")}Delete</button>
    </div>
  </article>`;
}

function itemsView(items, emptyText) {
  return items.length ? `<div class="cc-grid">${items.map(itemCard).join("")}</div>` : epEmptyState({ title: "Nothing here", text: emptyText });
}

function chapterView() {
  const chapter = state.chapter;
  const items = chapter.items;
  const hasLearn = items.some((item) => item.kind === "learn" && item.status !== "rejected");
  const hasPractice = items.some((item) => item.kind === "practice" && item.status !== "rejected");
  const info = chapter.info;
  return `<section class="ep-card cc-chapter-head">
      <div><p class="lh-kicker">${info ? escapeHtml(`${info.board.shortName} · ${info.grade.label} · ${info.subject.name}${info.book.medium ? ` (${info.book.medium})` : ""}`) : "Chapter"}</p><h2>${escapeHtml(info ? `${info.number}. ${info.title}` : "This chapter")}</h2>
      <p class="cl-muted">${chapter.objectives.length} learning objective${chapter.objectives.length === 1 ? "" : "s"}${chapter.objectives.length ? "" : " · add objectives in the library first so quiz questions can be linked to them"}</p></div>
      <div class="cc-actions">
        <button class="ep-button ep-button-primary cl-small" type="button" data-cc-ai="learn" ${chapter.busy ? "disabled" : ""}>${icon("sparkles")}${hasLearn ? "Draft Learn again" : "Draft Learn with AI"}</button>
        <button class="ep-button ep-button-primary cl-small" type="button" data-cc-ai="practice" ${chapter.busy ? "disabled" : ""}>${icon("sparkles")}${hasPractice ? "Draft Practice again" : "Draft Practice with AI"}</button>
        <button class="ep-button ep-button-secondary cl-small" type="button" data-cc-new="learn">${icon("pencil")}Write Learn notes</button>
        <button class="ep-button ep-button-secondary cl-small" type="button" data-cc-new="practice">${icon("pencil")}Write a quiz</button>
        <button class="ep-button ep-button-quiet cl-small" type="button" data-cc-view="${chapter.id}">${icon("external")}Chapter page</button>
      </div>
    </section>
    ${chapter.busy ? epLoadingState("AI is drafting. This can take up to a minute…") : ""}
    ${itemsView(items, "No content for this chapter yet. Draft it with AI or write it by hand.")}`;
}

/* ---------- starting set ---------- */

function batchView() {
  const library = curriculumOptions();
  const batch = state.batch;
  const board = library?.boards.find((item) => item.slug === batch.board);
  const grades = board?.grades || [];
  const subjectNames = [...new Set(grades.filter((grade) => batch.grades.includes(grade.code)).flatMap((grade) => grade.subjects.map((subject) => subject.name)))].sort();
  const chosen = (state.gaps?.rows || []).filter((row) => row.boardSlug === batch.board && batch.grades.includes(row.gradeCode) && (!batch.subjects.length || batch.subjects.includes(row.subject)));
  const chapters = chosen.reduce((sum, row) => sum + row.chapters, 0);
  const done = chosen.reduce((sum, row) => sum + Math.min(row.withLearn, row.withPractice), 0);
  return `${epNotice("How this works", "AI writes original Learn notes and a Practice quiz for each approved chapter that has none yet. Everything is saved as a draft for you to check here before learners see it. Textbook text is never copied.", { iconName: "sparkles", tone: "purple" })}
    <form class="ep-card lp-panel cc-batch" data-cc-batch>
      <div class="ep-fields lp-fields">
        <label class="ep-field"><span>Board</span><select data-cc-batch-board>${(library?.boards || []).map((item) => `<option value="${item.slug}" ${item.slug === batch.board ? "selected" : ""}>${escapeHtml(item.shortName)}</option>`).join("")}</select></label>
      </div>
      <fieldset class="cp-subjects"><legend>Classes</legend><div class="cp-chips">${grades.map((grade) => `<label class="cp-chip"><input type="checkbox" data-cc-batch-grade value="${grade.code}" ${batch.grades.includes(grade.code) ? "checked" : ""}><span>${icon("check")}${escapeHtml(grade.label)}</span></label>`).join("")}</div></fieldset>
      <fieldset class="cp-subjects"><legend>Subjects <small>none ticked means all</small></legend><div class="cp-chips">${subjectNames.map((name) => `<label class="cp-chip"><input type="checkbox" data-cc-batch-subject value="${escapeHtml(name)}" ${batch.subjects.includes(name) ? "checked" : ""}><span>${icon("check")}${escapeHtml(name)}</span></label>`).join("") || '<span class="cl-muted">Choose classes first.</span>'}</div></fieldset>
      <p class="cc-batch-count">${icon("book-open")}${chapters ? `${chapters} approved chapter${chapters === 1 ? "" : "s"} in this choice · ${done} already have approved Learn and Practice` : "No approved chapters in this choice yet. Add chapters in the Curriculum library (from a photo of the contents page) first."}</p>
      ${batch.running || batch.remaining !== null ? `<div class="cc-batch-progress" aria-live="polite">
        ${batch.running ? `<span class="cc-spinner" aria-hidden="true"></span>` : icon("circle-check")}
        <span><b>${batch.made}</b> drafted${batch.remaining !== null ? ` · <b>${batch.remaining}</b> still to draft` : ""}${batch.failed.length ? ` · <b>${batch.failed.length}</b> couldn't be drafted` : ""}</span></div>` : ""}
      <div class="ep-actions">
        ${batch.running ? `<button class="ep-button ep-button-secondary" type="button" data-cc-batch-stop>${icon("circle-x")}Stop</button>`
          : `<button class="ep-button ep-button-primary" type="submit" ${chapters ? "" : "disabled"}>${icon("sparkles")}Draft missing content</button>`}
        ${batch.made ? `<button class="ep-button ep-button-quiet" type="button" data-cc-tab="draft">Review the drafts</button>` : ""}
      </div>
    </form>`;
}

async function runBatch() {
  const batch = state.batch;
  Object.assign(batch, { running: true, made: 0, failed: [], remaining: null, stop: false });
  draw();
  try {
    let rounds = 0;
    while (!batch.stop && rounds < 200) {
      rounds += 1;
      const result = await api("/api/curriculum/content/ai-batch", { method: "POST", body: JSON.stringify({ board: batch.board, grades: batch.grades, subjects: batch.subjects, limit: 2 }) });
      batch.made += result.made;
      batch.failed.push(...result.failed);
      batch.remaining = result.remaining;
      if (currentRoute() === "curriculum-content" && state.tab === "batch") draw();
      if (!result.remaining || (!result.made && result.failed.length)) break;
    }
  } catch (error) {
    toast(error.message);
  } finally {
    batch.running = false;
    state.gaps = await api("/api/progress/content-gaps").catch(() => state.gaps);
    if (currentRoute() === "curriculum-content") draw();
  }
}

/* ---------- gaps ---------- */

function gapsView() {
  const gaps = state.gaps;
  const boards = [...new Set(gaps.rows.map((row) => row.board))];
  const rows = gaps.rows.filter((row) => !state.gapBoard || row.board === state.gapBoard);
  const t = gaps.totals;
  return `<div class="ep-grid ep-stats lh-stats">
      ${epStat({ value: String(t.chapters), label: "Approved chapters", iconName: "book-open", tone: "blue" })}
      ${epStat({ value: String(t.learn), label: "With Learn notes", iconName: "sparkles", tone: "teal" })}
      ${epStat({ value: String(t.practice), label: "With Practice", iconName: "target", tone: "purple" })}
      ${epStat({ value: String(t.noChapters), label: "Subjects with books but no chapters", iconName: "triangle-alert", tone: "orange" })}
    </div>
    <section class="ep-card lp-panel">
      <div class="lp-panel-head"><h3>${icon("chart")}Content by subject</h3>
        <label class="ep-field cc-filter"><span>Board</span><select data-cc-gap-board><option value="">All boards</option>${boards.map((board) => `<option ${board === state.gapBoard ? "selected" : ""}>${escapeHtml(board)}</option>`).join("")}</select></label></div>
      <p class="cl-muted">${t.opens} chapter page visits and ${t.attempts} Practice quizzes taken so far.</p>
      <div class="cc-table-wrap"><table class="ep-table lr-table cc-gaps">
        <thead><tr><th scope="col">Board</th><th scope="col">Class</th><th scope="col">Subject</th><th scope="col">Books</th><th scope="col">Chapters</th><th scope="col">Learn</th><th scope="col">Practice</th><th scope="col">Drafts</th><th scope="col">Visits</th><th scope="col">Quizzes</th></tr></thead>
        <tbody>${rows.map((row) => {
          const gap = !row.books ? "No book" : !row.chapters ? "No chapters" : row.withLearn < row.chapters || row.withPractice < row.chapters ? "Missing content" : "";
          return `<tr class="${gap ? "is-gap" : ""}"><td>${escapeHtml(row.board)}</td><td>${escapeHtml(row.grade)}</td><th scope="row">${escapeHtml(row.subject)}${gap ? ` ${epBadge(gap, !row.books || !row.chapters ? "orange" : "slate")}` : ""}</th>
            <td>${row.books}</td><td>${row.chapters}</td><td>${row.withLearn}/${row.chapters}</td><td>${row.withPractice}/${row.chapters}</td><td>${row.drafts}</td><td>${row.opens}</td><td>${row.attempts}</td></tr>`;
        }).join("")}</tbody></table></div>
    </section>`;
}

/* ---------- editing ---------- */

const keyWordsText = (words) => words.map((word) => `${word.term}: ${word.meaning}`).join("\n");
const examplesText = (examples) => examples.map((example) => [example.problem, ...example.steps.map((step) => `- ${step}`), example.answer ? `Answer: ${example.answer}` : ""].filter(Boolean).join("\n")).join("\n\n");

function parseKeyWords(text) {
  return text.split("\n").map((line) => line.trim()).filter(Boolean).map((line) => {
    const at = line.indexOf(":");
    return at < 0 ? { term: line, meaning: "" } : { term: line.slice(0, at).trim(), meaning: line.slice(at + 1).trim() };
  });
}

function parseExamples(text) {
  return text.split(/\n\s*\n/).map((block) => block.split("\n").map((line) => line.trim()).filter(Boolean)).filter((lines) => lines.length).map((lines) => {
    const answer = lines.find((line) => /^answer\s*:/i.test(line));
    return {
      problem: lines.filter((line) => !line.startsWith("- ") && line !== answer).join(" "),
      steps: lines.filter((line) => line.startsWith("- ")).map((line) => line.slice(2).trim()),
      answer: answer ? answer.replace(/^answer\s*:\s*/i, "") : "",
    };
  });
}

function questionFields(question, index, objectives) {
  return `<fieldset class="cc-q" data-cc-q="${index}">
    <legend>Question ${index + 1}<button class="ep-icon-button" type="button" data-cc-q-remove="${index}" aria-label="Remove question ${index + 1}">${icon("trash")}</button></legend>
    <div class="ep-fields lp-fields">
      <label class="ep-field lp-wide"><span>Question</span><textarea data-q="prompt" rows="2" maxlength="800">${escapeHtml(question.prompt || "")}</textarea></label>
      <label class="ep-field"><span>Type</span><select data-q="type"><option value="choice" ${question.type !== "short" ? "selected" : ""}>Multiple choice</option><option value="short" ${question.type === "short" ? "selected" : ""}>Short answer</option></select></label>
      ${question.type === "short"
        ? `<label class="ep-field"><span>Accepted answers (one per line)</span><textarea data-q="answers" rows="2">${escapeHtml((question.answers || []).join("\n"))}</textarea></label>`
        : `<label class="ep-field"><span>Choices (one per line)</span><textarea data-q="options" rows="4">${escapeHtml((question.options || []).join("\n"))}</textarea></label>
           <label class="ep-field"><span>Correct choice number</span><input data-q="answer" type="number" min="1" max="6" value="${Number.isInteger(question.answer) ? question.answer + 1 : 1}"></label>`}
      <label class="ep-field"><span>Hint</span><input data-q="hint" maxlength="400" value="${escapeHtml(question.hint || "")}"></label>
      <label class="ep-field"><span>Explanation</span><input data-q="explanation" maxlength="800" value="${escapeHtml(question.explanation || "")}"></label>
      <label class="ep-field lp-wide"><span>Objective it checks</span><select data-q="objectiveId"><option value="">None</option>${objectives.map((objective) => `<option value="${objective.id}" ${objective.id === question.objectiveId ? "selected" : ""}>${escapeHtml(`${objective.code ? `${objective.code} ` : ""}${objective.text}`.slice(0, 120))}</option>`).join("")}</select></label>
    </div>
    <input type="hidden" data-q="id" value="${escapeHtml(question.id || "")}">
  </fieldset>`;
}

function readQuestions(root) {
  return [...root.querySelectorAll("[data-cc-q]")].map((set) => {
    const value = (key) => set.querySelector(`[data-q="${key}"]`)?.value ?? "";
    const type = value("type");
    const base = { id: value("id") || undefined, type, prompt: value("prompt"), hint: value("hint"), explanation: value("explanation"), objectiveId: value("objectiveId") || null };
    return type === "short"
      ? { ...base, answers: value("answers").split("\n").map((line) => line.trim()).filter(Boolean) }
      : { ...base, options: value("options").split("\n").map((line) => line.trim()).filter(Boolean), answer: Number(value("answer")) - 1 };
  });
}

function editorModal() {
  const editing = state.editing;
  if (!editing) return "";
  const content = editing.content;
  const [kindLabel] = kindInfo[editing.kind];
  const body = editing.kind === "learn" ? `
      <label class="ep-field"><span>Explanation</span><textarea name="explanation" rows="8" maxlength="5000">${escapeHtml(content.explanation || "")}</textarea></label>
      <label class="ep-field"><span>Key words (one per line, "word: meaning")</span><textarea name="keyWords" rows="5">${escapeHtml(keyWordsText(content.keyWords || []))}</textarea></label>
      <label class="ep-field"><span>Worked examples (a blank line between examples; steps start with "- "; last line "Answer: …")</span><textarea name="examples" rows="8">${escapeHtml(examplesText(content.examples || []))}</textarea></label>
      <label class="ep-field"><span>Summary</span><textarea name="summary" rows="3" maxlength="2000">${escapeHtml(content.summary || "")}</textarea></label>`
    : editing.kind === "practice" ? `<div class="cc-questions-edit">${(content.questions || []).map((question, index) => questionFields(question, index, editing.objectives)).join("")}</div>
      <button class="cl-add" type="button" data-cc-q-add>${icon("plus")}Add question</button>`
      : `<label class="ep-field"><span>Title</span><input name="title" maxlength="120" value="${escapeHtml(content.title || "")}"></label>
      <label class="ep-field"><span>Note</span><textarea name="body" rows="8" maxlength="5000">${escapeHtml(content.body || "")}</textarea></label>`;
  return `<div class="cl-modal" role="dialog" aria-modal="true" aria-labelledby="cc-edit-title">
    <form class="ep-card cl-modal-card" data-cc-edit-form>
      <div class="cl-row"><div class="cl-grow"><p class="cl-eyebrow">${editing.id ? "Edit" : "Write"} · ${kindLabel}</p><h3 id="cc-edit-title">${escapeHtml(editing.place || "")}</h3></div>
        <button class="ep-icon-button" type="button" data-cc-close aria-label="Close">${icon("close")}</button></div>
      <p class="cl-muted">Write in your own words. Don't copy text from the textbook.</p>
      ${body}
      <div class="ep-actions"><button class="ep-button ep-button-primary" type="submit">${icon("check")}${editing.id ? "Save changes" : "Save as draft"}</button>
        ${editing.id && editing.status !== "approved" ? `<button class="ep-button ep-button-secondary" type="submit" data-approve>${icon("circle-check")}Save and approve</button>` : ""}
        <button class="ep-button ep-button-quiet" type="button" data-cc-close>Cancel</button></div>
    </form>
  </div>`;
}

function readEditorContent(form) {
  const editing = state.editing;
  if (editing.kind === "practice") return { questions: readQuestions(form) };
  const data = new FormData(form);
  if (editing.kind === "learn") {
    return { explanation: data.get("explanation"), keyWords: parseKeyWords(String(data.get("keyWords") || "")), examples: parseExamples(String(data.get("examples") || "")), summary: data.get("summary") };
  }
  return { title: data.get("title"), body: data.get("body") };
}

/* ---------- drawing and loading ---------- */

function draw() {
  const body = state.tab === "chapter" ? chapterView()
    : state.tab === "batch" ? batchView()
      : state.tab === "gaps" ? gapsView()
        : itemsView(state.items || [], state.tab === "draft" ? "New AI drafts, hand-written content and teachers' notes appear here for review." : "Nothing in this list.");
  shell(`${tabs()}${body}${editorModal()}`);
}

async function loadTab() {
  if (state.tab === "chapter") {
    const id = state.chapter.id;
    const data = await api(`/api/curriculum/chapters/${encodeURIComponent(id)}/content`);
    Object.assign(state.chapter, { items: data.items, objectives: data.objectives, info: data.chapter });
  } else if (["draft", "approved", "rejected"].includes(state.tab)) {
    state.items = (await api(`/api/curriculum/content?status=${state.tab}`)).items;
  } else {
    await loadCurriculumOptions().catch(() => null);
    state.gaps = await api("/api/progress/content-gaps");
  }
}

export async function renderCurriculumContentPage(route, { quiet = false } = {}) {
  if (!["admin", "system"].includes(role())) return shell(epEmptyState({ title: "Admins only", text: "Chapter content is managed by admins." }));
  const focus = sessionStorage.getItem("edupilotContentChapter");
  if (focus && focus !== state.chapter?.id) {
    state.chapter = { id: focus, items: [], objectives: [], info: null };
    state.tab = "chapter";
  }
  if (!quiet) shell(`${tabs()}${epLoadingState("Loading…")}`);
  try {
    await loadTab();
    if (currentRoute() === route) draw();
  } catch (error) {
    if (currentRoute() === route) shell(`${tabs()}${errorCard("Content unavailable", error)}`);
  }
}

export function handleCurriculumContentRealtime(message) {
  if (message.type !== "curriculum-library-updated" || currentRoute() !== "curriculum-content") return;
  if (state.editing || state.batch.running || state.chapter?.busy) return;
  void renderCurriculumContentPage("curriculum-content", { quiet: true });
}

function findItem(id) {
  return [...(state.items || []), ...(state.chapter?.items || [])].find((item) => item.id === id);
}

document.addEventListener("click", async (event) => {
  if (currentRoute() !== "curriculum-content") return;
  const target = event.target.closest("button");
  if (!target) return;
  const data = target.dataset;
  try {
    if (data.ccTab) {
      state.tab = data.ccTab;
      return void renderCurriculumContentPage("curriculum-content");
    }
    if (data.ccView) return openChapter(data.ccView);
    if (data.ccStatus) {
      const item = findItem(data.id);
      let reviewNote;
      if (data.ccStatus === "rejected") {
        reviewNote = window.prompt(item?.kind === "note" ? "Tell the teacher what to change (they'll be notified):" : "Why is this rejected? (optional)", "");
        if (reviewNote === null) return;
      }
      toast((await api(`/api/curriculum/content/${data.id}`, { method: "PATCH", body: JSON.stringify({ status: data.ccStatus, ...(reviewNote !== undefined ? { reviewNote } : {}) }) })).message);
      return void renderCurriculumContentPage("curriculum-content", { quiet: true });
    }
    if (data.ccDelete) {
      if (!window.confirm("Delete this item? This can't be undone.")) return;
      toast((await api(`/api/curriculum/content/${data.ccDelete}`, { method: "DELETE" })).message);
      return void renderCurriculumContentPage("curriculum-content", { quiet: true });
    }
    if (data.ccEdit) {
      const item = findItem(data.ccEdit);
      const objectives = item.kind === "practice" ? (await api(`/api/curriculum/chapters/${item.chapterId}/content`)).objectives : [];
      state.editing = { id: item.id, kind: item.kind, status: item.status, chapterId: item.chapterId, content: structuredClone(item.content), objectives, place: item.place.chapter };
      return draw();
    }
    if (data.ccNew) {
      state.editing = {
        id: null, kind: data.ccNew, chapterId: state.chapter.id, objectives: state.chapter.objectives, place: state.chapter.info ? `${state.chapter.info.number}. ${state.chapter.info.title}` : "",
        content: data.ccNew === "learn" ? { explanation: "", keyWords: [], examples: [], summary: "" } : { questions: [{ type: "choice", prompt: "", options: [], answer: 0 }] },
      };
      return draw();
    }
    if ("ccClose" in data) {
      state.editing = null;
      return draw();
    }
    if ("ccQAdd" in data || data.ccQRemove !== undefined) {
      const form = target.closest("form");
      const questions = readQuestions(form);
      if ("ccQAdd" in data) questions.push({ type: "choice", prompt: "", options: [], answer: 0 });
      else questions.splice(Number(data.ccQRemove), 1);
      state.editing.content = { questions };
      return draw();
    }
    if (data.ccAi) {
      state.chapter.busy = true;
      draw();
      try {
        toast((await api(`/api/curriculum/chapters/${state.chapter.id}/content/ai`, { method: "POST", body: JSON.stringify({ kind: data.ccAi }) })).message);
      } finally {
        state.chapter.busy = false;
      }
      return void renderCurriculumContentPage("curriculum-content", { quiet: true });
    }
    if ("ccBatchStop" in data) {
      state.batch.stop = true;
      toast("Stopping after the current chapter…");
    }
  } catch (error) {
    toast(error.message);
    if (currentRoute() === "curriculum-content") draw();
  }
});

document.addEventListener("change", (event) => {
  if (currentRoute() !== "curriculum-content") return;
  const target = event.target;
  const batch = state.batch;
  if (target.matches("[data-cc-batch-board]")) {
    Object.assign(batch, { board: target.value, grades: [], subjects: [] });
    return draw();
  }
  if (target.matches("[data-cc-batch-grade]")) {
    batch.grades = [...document.querySelectorAll("[data-cc-batch-grade]:checked")].map((input) => input.value);
    return draw();
  }
  if (target.matches("[data-cc-batch-subject]")) {
    batch.subjects = [...document.querySelectorAll("[data-cc-batch-subject]:checked")].map((input) => input.value);
    return draw();
  }
  if (target.matches("[data-cc-gap-board]")) {
    state.gapBoard = target.value;
    return draw();
  }
  if (target.matches('[data-q="type"]') && state.editing) {
    state.editing.content = { questions: readQuestions(target.closest("form")) };
    return draw();
  }
});

document.addEventListener("submit", async (event) => {
  if (currentRoute() !== "curriculum-content") return;
  const batchForm = event.target.closest("[data-cc-batch]");
  const editForm = event.target.closest("[data-cc-edit-form]");
  if (!batchForm && !editForm) return;
  event.preventDefault();
  if (batchForm) return void runBatch();
  const buttons = [...editForm.querySelectorAll('[type="submit"]')];
  buttons.forEach((button) => { button.disabled = true; });
  try {
    const editing = state.editing;
    const content = readEditorContent(editForm);
    if (editing.id) {
      const approve = event.submitter?.hasAttribute("data-approve");
      toast((await api(`/api/curriculum/content/${editing.id}`, { method: "PATCH", body: JSON.stringify({ content, ...(approve ? { status: "approved" } : {}) }) })).message);
    } else {
      toast((await api(`/api/curriculum/chapters/${editing.chapterId}/content`, { method: "POST", body: JSON.stringify({ kind: editing.kind, content }) })).message);
    }
    state.editing = null;
    await renderCurriculumContentPage("curriculum-content", { quiet: true });
  } catch (error) {
    toast(error.message);
  } finally {
    buttons.forEach((button) => { if (button.isConnected) button.disabled = false; });
  }
});
