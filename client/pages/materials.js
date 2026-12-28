// My materials (every portal).
//   materials
//   - Students, parents, teachers and tutors: My files · Shared with me · Curriculum files.
//     Add a file from the device, share it, or send it to a parent or teacher for review.
//     The review loop: the reviewer edits it (new version, lesson plan) and sends it back;
//     the owner approves it or asks for changes; the reviewer finalizes it, which shares
//     it with the child. Every version and step is kept.
//   - Admins and the Super Admin: My uploads · All curriculum files. They publish files to
//     a board / class / subject / chapter; learners on that curriculum (and their parents
//     and teachers) see them. The Super Admin's appear in every academy.
// Server: /api/materials (materials-routes.js).
import { icon, escapeHtml } from "../utils.js";
import { epAvatar, epBadge, epEmptyState, epLoadingState, epPage } from "../components/ui-kit.js";
import { api, toast, currentRoute, role, openPlanEditor, lessonTypeLabel, lengthText, localInputValue } from "../components/learning-common.js";

export const materialRoutes = new Set(["materials"]);

const kindInfo = {
  image: ["Photo", "image", "teal"],
  pdf: ["PDF", "file", "red"],
  document: ["Word", "file", "blue"],
  spreadsheet: ["Excel", "file", "green"],
  slides: ["PowerPoint", "presentation", "orange"],
  video: ["Video", "video", "purple"],
  audio: ["Audio", "mic", "slate"],
};

const state = {
  tab: null,
  query: "",
  materials: null,
  options: null,
  modal: null, // { type: "add"|"open"|"edit"|"share", ... }
  error: "",
};

const formatSize = (bytes) => (bytes >= 1024 * 1024 * 1024 ? `${(bytes / (1024 * 1024 * 1024)).toFixed(1)} GB`
  : bytes >= 1024 * 1024 ? `${(bytes / (1024 * 1024)).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`);
const formatDate = (value) => new Date(value).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
const formatTime = (value) => new Date(value).toLocaleString(undefined, { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
const publishes = () => ["admin", "finance", "content", "system"].includes(role());

/* ---------- review status, as each person reads it ---------- */

function reviewInfo(material) {
  const { status, reviewer } = material.review;
  const me = material.myRole;
  const reviewerName = reviewer?.name || "the reviewer";
  if (status === "with_reviewer") {
    return me === "reviewer" ? ["Your turn: review it", "blue", "pencil"] : me === "owner" ? [`With ${reviewerName} for review`, "orange", "clock"] : ["Being reviewed", "slate", "clock"];
  }
  if (status === "with_owner") {
    return me === "owner" ? ["Your turn: check it", "blue", "eye"] : me === "reviewer" ? [`Sent back to ${material.owner.name}`, "slate", "send"] : ["Being reviewed", "slate", "clock"];
  }
  if (status === "approved") {
    return me === "reviewer" ? ["Approved: finalize it", "blue", "circle-check"] : me === "owner" ? [`Approved · ${reviewerName} finalizes it`, "green", "circle-check"] : ["Approved", "green", "circle-check"];
  }
  if (status === "final") return ["Final", "green", "circle-check"];
  return null;
}

const eventText = {
  added: () => "added the file",
  published: () => "published the file",
  sent: () => "sent it for review",
  returned: () => "sent it back",
  changes_requested: () => "asked for changes",
  approved: () => "approved it",
  finalized: () => "finalized it",
  shared: (message) => `shared it with ${message || "the child"}`,
  stopped: () => "stopped the review",
  version: (message) => `added ${message ? message.toLowerCase() : "a new version"}`,
  plan: () => "linked a lesson plan",
  plan_removed: () => "removed the lesson plan",
  edited: () => "edited the details",
};
const quoted = new Set(["sent", "returned", "changes_requested", "approved"]);

/* ---------- page ---------- */

function shell(content) {
  document.querySelector("#app").innerHTML = window.appShared.renderShell(
    epPage(`<div class="lh-page mt-page">${content}</div><div data-mt-modal-host>${modalMarkup()}</div>`),
    "My materials",
    publishes() ? "PUBLISH TO A BOARD, CLASS OR CHAPTER" : "ADD FROM YOUR DEVICE · SHARE · REVIEW TOGETHER",
  );
}

function tabs() {
  return publishes()
    ? [["mine", "My uploads", "upload"], ["curriculum", "All curriculum files", "layers"]]
    : [["mine", "My files", "folder-open"], ["shared", "Shared with me", "users"], ["curriculum", "Curriculum files", "layers"]];
}

function intro() {
  if (role() === "system") return "Add files to a board, class, subject or chapter. They appear for every learner on that curriculum, in every academy, and for their parents and teachers.";
  if (publishes()) return "Add files to a board, class, subject or chapter. They appear for learners in your academy on that curriculum, and for their parents and teachers.";
  return {
    student: "Add files from your phone or computer. Share them with your parents and teachers, or send them for review.",
    parent: "Add files from your phone or computer. Share them, or send one to a teacher to review and make a plan from.",
  }[role()] || "Add files from your phone or computer. Share them with your learners and their parents, or send one to a parent to review.";
}

function quotaBar() {
  const quota = state.options?.quota;
  if (!quota) return "";
  const percent = Math.min(100, Math.round((quota.usedBytes / quota.totalBytes) * 100));
  return `<div class="mt-quota" title="${percent}% used"><span>${formatSize(quota.usedBytes)} of ${formatSize(quota.totalBytes)} used</span>
    <span class="mt-quota-bar" role="progressbar" aria-valuenow="${percent}" aria-valuemin="0" aria-valuemax="100" aria-label="Space used"><i style="width:${percent}%"></i></span></div>`;
}

function targetBadges(target) {
  if (!target) return "";
  return [
    target.board ? epBadge(target.board.shortName || target.board.name, "blue", "layers") : "",
    epBadge(target.grade ? target.grade.label : "All classes", "teal", "graduation-cap"),
    target.subject ? epBadge(target.subject.name, "teal", "book-open") : "",
  ].join("");
}

function card(material) {
  const [kindLabel, kindIcon, tone] = kindInfo[material.kind] || kindInfo.document;
  const preview = material.kind === "image"
    ? `<img src="${escapeHtml(material.fileUrl)}" alt="" loading="lazy">`
    : `<span class="mt-thumb-icon ep-tone-${tone}">${icon(kindIcon)}<b>${escapeHtml(kindLabel)}</b></span>`;
  const review = reviewInfo(material);
  const links = [
    review ? epBadge(review[0], review[1], review[2]) : "",
    material.scope === "curriculum" ? targetBadges(material.target) : "",
    material.learner && role() !== "student" ? epBadge(material.learner.name, "blue", "user-round") : "",
    material.scope === "personal" && material.subject ? epBadge(material.subject, "teal", "book-open") : "",
    material.chapter ? epBadge(`Ch ${material.chapter.number}: ${material.chapter.title}`, "purple", "layers") : "",
    material.plan ? epBadge("Lesson plan", "purple", "presentation") : "",
  ].join("");
  const who = material.scope === "curriculum"
    ? `${icon("globe")}${material.target?.everyAcademy ? "Every academy" : "Your academy"} · ${escapeHtml(material.owner.name)}`
    : material.isOwner
      ? (material.sharedWith.length ? `${icon("users")}Shared with ${material.sharedWith.length === 1 ? escapeHtml(material.sharedWith[0].name) : `${material.sharedWith.length} people`}` : `${icon("lock")}Only you`)
      : `${icon("user-round")}From ${escapeHtml(material.owner.name)} · ${escapeHtml(material.owner.roleLabel)}`;
  return `<article class="ep-card mt-card">
    <button class="mt-thumb" type="button" data-mt-open="${material.id}" aria-label="Open ${escapeHtml(material.title)}">${preview}</button>
    <div class="mt-card-body">
      <h3><button class="cp-link" type="button" data-mt-open="${material.id}">${escapeHtml(material.title)}</button></h3>
      <small class="mt-file">${escapeHtml(material.fileName)} · ${formatSize(material.sizeBytes)} · ${formatDate(material.updatedAt)}${material.versionCount > 1 ? ` · version ${material.versionCount}` : ""}</small>
      ${links ? `<div class="mt-links">${links}</div>` : ""}
      <p class="mt-who"><span>${who}</span>${material.commentCount ? `<span>${icon("message")}${material.commentCount}</span>` : ""}</p>
    </div>
    <div class="mt-card-actions">
      <button class="ep-button ep-button-secondary cl-small" type="button" data-mt-open="${material.id}">${icon("eye")}Open</button>
      <a class="ep-button ep-button-quiet cl-small" href="${escapeHtml(material.fileUrl)}?download=1" download>${icon("download")}Download</a>
    </div>
  </article>`;
}

function emptyList() {
  if (state.query) return epEmptyState({ title: "No files match", text: "Try another word, or clear the search." });
  const add = `<button class="ep-button ep-button-primary" type="button" data-mt-add>${icon("upload")}Add a file</button>`;
  if (state.tab === "mine") {
    return publishes()
      ? epEmptyState({ title: "Nothing published yet", text: "Add books, worksheets, notes or videos to a board, class, subject or chapter.", action: add })
      : epEmptyState({ title: "No files yet", text: "Add worksheets, photos of homework, notes, videos or recordings from your phone or computer.", action: add });
  }
  if (state.tab === "shared") return epEmptyState({ title: "Nothing shared with you yet", text: "Files that others share or send you to review appear here, and you're notified." });
  return epEmptyState({ title: "No curriculum files yet", text: publishes() ? "Files published to a board, class or subject appear here." : "Files EduPilot or your academy adds for your board, class and subjects appear here." });
}

function listMarkup() {
  if (state.error) return `<div class="ep-card">${epEmptyState({ title: "Files unavailable", text: state.error, action: '<button class="ep-button ep-button-primary" type="button" data-mt-retry>Try again</button>' })}</div>`;
  if (!state.materials) return epLoadingState("Loading files…");
  if (!state.materials.length) return emptyList();
  const waiting = state.materials.filter((material) => ["Your turn: review it", "Your turn: check it", "Approved: finalize it"].includes(reviewInfo(material)?.[0])).length;
  return `${waiting ? `<p class="mt-waiting">${icon("bell")}${waiting} ${waiting === 1 ? "file is" : "files are"} waiting for you.</p>` : ""}
    <div class="mt-grid">${state.materials.map(card).join("")}</div>`;
}

function render() {
  if (!state.tab || !tabs().some(([key]) => key === state.tab)) state.tab = "mine";
  shell(`<section class="ep-card lh-hero mt-hero">
      <span class="lh-hero-icon">${icon("folder-open")}</span>
      <div><h2>My materials</h2><p>${escapeHtml(intro())}</p>${quotaBar()}</div>
      <button class="ep-button ep-button-primary" type="button" data-mt-add>${icon("upload")}${publishes() ? "Publish a file" : "Add a file"}</button>
    </section>
    <div class="mt-bar">
      <div class="lh-tabs">${tabs().map(([key, label, iconName]) => `<button class="lh-tab ${key === state.tab ? "is-active" : ""}" type="button" data-mt-tab="${key}" ${key === state.tab ? 'aria-current="page"' : ""}>${icon(iconName)}${label}</button>`).join("")}</div>
      <label class="mt-search">${icon("search")}<input type="search" data-mt-search placeholder="Search by title, subject or file name" value="${escapeHtml(state.query)}" aria-label="Search files"></label>
    </div>
    <div data-mt-list>${listMarkup()}</div>`);
}

function redrawList() {
  const host = document.querySelector("[data-mt-list]");
  if (host) host.innerHTML = listMarkup();
}

function redrawModal() {
  const host = document.querySelector("[data-mt-modal-host]");
  if (host) host.innerHTML = modalMarkup();
}

let searchTimer = null;
async function loadList() {
  const params = new URLSearchParams({ view: state.tab || "mine" });
  if (state.query) params.set("q", state.query);
  try {
    const data = await api(`/api/materials?${params}`);
    state.materials = data.materials;
    state.error = "";
  } catch (error) {
    state.error = error.message;
  }
}

async function loadOptions() {
  try {
    state.options = await api("/api/materials/options");
  } catch (error) {
    state.options = null;
    state.error = error.message;
  }
}

// A file to open, or an Add form to prefill, asked for by another page. Kept until the latest
// render of this page has loaded, so a second render on arrival doesn't drop it.
const pending = { openId: null, prefill: null };
let loadToken = 0;

export async function renderMaterialsPage({ quiet = false } = {}) {
  const token = ++loadToken;
  for (const [key, field] of [["edupilotMaterialOpen", "openId"], ["edupilotMaterialNew", "prefill"]]) {
    const value = sessionStorage.getItem(key);
    if (value) {
      pending[field] = value;
      sessionStorage.removeItem(key);
    }
  }
  if (!quiet) {
    state.materials = null;
    state.modal = null;
  }
  if (!state.tab || !tabs().some(([key]) => key === state.tab)) state.tab = "mine";
  render();
  await Promise.all([loadList(), loadOptions()]);
  if (currentRoute() !== "materials" || token !== loadToken) return;
  render();
  const { openId, prefill } = pending;
  pending.openId = null;
  pending.prefill = null;
  if (openId) return openMaterial(openId);
  if (prefill) {
    try {
      openAdd(JSON.parse(prefill));
    } catch {
      /* ignore a broken prefill */
    }
  }
}

export function handleMaterialsRealtime(message) {
  if (message.type !== "materials-updated" || currentRoute() !== "materials") return;
  // Don't disturb a form being filled in; refresh the list and an open file.
  void (async () => {
    await Promise.all([loadList(), loadOptions()]);
    if (currentRoute() !== "materials") return;
    redrawList();
    const modal = state.modal;
    if (modal?.type === "open" && !modal.composing && !modal.form) {
      try {
        Object.assign(modal, await api(`/api/materials/${modal.id}`));
        redrawModal();
      } catch {
        state.modal = null;
        redrawModal();
        toast("This file is no longer available to you.");
      }
    }
  })();
}

/* ---------- modals ---------- */

function modalFrame(title, eyebrow, body, { wide = false } = {}) {
  return `<div class="cl-modal" role="dialog" aria-modal="true" aria-labelledby="mt-modal-title">
    <div class="ep-card cl-modal-card mt-modal ${wide ? "is-wide" : ""}">
      <div class="cl-row"><div class="cl-grow"><p class="cl-eyebrow">${escapeHtml(eyebrow)}</p><h3 id="mt-modal-title">${escapeHtml(title)}</h3></div>
        <button class="ep-icon-button" type="button" data-mt-close aria-label="Close">${icon("close")}</button></div>
      ${body}
    </div>
  </div>`;
}

function modalMarkup() {
  const modal = state.modal;
  if (!modal) return "";
  if (modal.type === "add") return addMarkup(modal);
  if (modal.type === "open") return openMarkup(modal);
  if (modal.type === "edit") return modalFrame(modal.material.title, "Edit details", `<form class="mt-form" data-mt-edit-form>${modal.material.scope === "curriculum" ? targetFields(modal) : detailFields(modal, modal.material.myRole === "owner")}
      <p class="cl-modal-status" data-mt-status role="status"></p>
      <div class="ep-actions"><button class="ep-button ep-button-primary" type="submit">${icon("check")}Save</button><button class="ep-button ep-button-quiet" type="button" data-mt-back>Cancel</button></div>
    </form>`);
  if (modal.type === "share") return modalFrame(modal.material.title, "Share", `<form class="mt-form" data-mt-share-form>
      ${peoplePicker(modal, modal.material.sharedWith.map((person) => person.id), { hideChildren: ["with_reviewer", "with_owner", "approved"].includes(modal.material.review.status) })}
      <p class="cl-modal-status" data-mt-status role="status"></p>
      <div class="ep-actions"><button class="ep-button ep-button-primary" type="submit">${icon("send")}Share</button><button class="ep-button ep-button-quiet" type="button" data-mt-back>Cancel</button></div>
    </form>`);
  return "";
}

const titleField = (form) => `<label class="ep-field"><span>Title</span><input name="title" maxlength="160" required value="${escapeHtml(form.title)}" data-mt-field="title"></label>
  <label class="ep-field"><span>Note (optional)</span><textarea name="note" rows="3" maxlength="2000" data-mt-field="note" placeholder="What is it for? Any instructions?">${escapeHtml(form.note)}</textarea></label>`;

function chapterField(form) {
  if (form.chapters?.length) {
    return `<label class="ep-field"><span>Chapter (optional)</span><select data-mt-field="chapterId"><option value="">Whole subject</option>${form.chapters.map((chapter) => `<option value="${chapter.id}" ${chapter.id === form.chapterId ? "selected" : ""}>${escapeHtml(chapter.book)}${chapter.book ? " · " : ""}Ch ${chapter.number}: ${escapeHtml(chapter.title)}</option>`).join("")}</select></label>`;
  }
  return form.chapterId && form.chapterTitle ? `<p class="mt-fixed-chapter">${icon("layers")}Chapter: ${escapeHtml(form.chapterTitle)} <button class="cp-link" type="button" data-mt-clear-chapter>Remove</button></p>` : "";
}

// Child, subject and chapter, for families and teachers. `form` holds the current values.
function detailFields(modal, canSetChild = true) {
  const form = modal.form;
  const learners = state.options?.learners || [];
  const learner = learners.find((item) => String(item.id) === String(form.learnerId));
  const librarySubjects = state.options?.subjects || [];
  const subjectChoices = role() === "student" ? librarySubjects : learner ? librarySubjects.filter((subject) => learner.subjectIds.includes(subject.id)) : [];
  const showChild = learners.length && role() !== "student" && canSetChild;
  return `${titleField(form)}
    <div class="mt-form-row">
      ${showChild ? `<label class="ep-field"><span>For which child (optional)</span><select data-mt-field="learnerId"><option value="">Not for one child</option>${learners.map((item) => `<option value="${item.id}" ${String(item.id) === String(form.learnerId) ? "selected" : ""}>${escapeHtml(item.name)}</option>`).join("")}</select></label>` : ""}
      ${subjectChoices.length ? `<label class="ep-field"><span>Subject (optional)</span><select data-mt-field="subjectId">
          <option value="">No subject</option>
          ${subjectChoices.map((subject) => `<option value="${subject.id}" ${form.subjectId === subject.id ? "selected" : ""}>${escapeHtml(subject.name)}</option>`).join("")}
          <option value="other" ${form.subjectId === "other" ? "selected" : ""}>Another subject…</option></select></label>` : ""}
      ${!subjectChoices.length || form.subjectId === "other" ? `<label class="ep-field"><span>${subjectChoices.length ? "Subject name" : "Subject (optional)"}</span><input maxlength="120" data-mt-field="subject" value="${escapeHtml(form.subject)}" placeholder="For example: Mathematics"></label>` : ""}
    </div>
    ${chapterField(form)}`;
}

// Board, class, subject and chapter, for files admins and the Super Admin publish.
function targetFields(modal) {
  const form = modal.form;
  const library = state.options?.library || [];
  const board = library.find((item) => String(item.id) === String(form.boardId));
  const grade = board?.grades.find((item) => item.code === form.gradeCode);
  return `${titleField(form)}
    <fieldset class="mt-people mt-target"><legend>Where it appears</legend>
      <div class="mt-form-row">
        <label class="ep-field"><span>Board</span><select data-mt-field="boardId" required><option value="">Choose a board</option>${library.map((item) => `<option value="${item.id}" ${String(item.id) === String(form.boardId) ? "selected" : ""}>${escapeHtml(item.name)}</option>`).join("")}</select></label>
        <label class="ep-field"><span>Class</span><select data-mt-field="gradeCode" ${board ? "" : "disabled"}><option value="">All classes</option>${(board?.grades || []).map((item) => `<option value="${item.code}" ${item.code === form.gradeCode ? "selected" : ""}>${escapeHtml(item.label)}</option>`).join("")}</select></label>
        <label class="ep-field"><span>Subject</span><select data-mt-field="subjectId" ${grade ? "" : "disabled"}><option value="">All subjects</option>${(grade?.subjects || []).map((item) => `<option value="${item.id}" ${item.id === form.subjectId ? "selected" : ""}>${escapeHtml(item.name)}</option>`).join("")}</select></label>
      </div>
      ${chapterField(form)}
      <p class="cl-muted mt-target-note">${icon("globe")}${state.options?.everyAcademy ? "Learners on this curriculum in every academy, their parents and their teachers will see it." : "Learners on this curriculum in your academy, their parents and their teachers will see it."}</p>
    </fieldset>`;
}

function personRow(person, checked, disabled = false) {
  return `<label class="mt-person ${disabled ? "is-done" : ""}"><input type="checkbox" value="${person.id}" data-mt-person ${checked || disabled ? "checked" : ""} ${disabled ? "disabled" : ""}>
    ${epAvatar(person.name)}<span><strong>${escapeHtml(person.name)}</strong><small>${escapeHtml(person.relation || person.roleLabel)}${disabled ? " · already shared" : ""}</small></span></label>`;
}

function peoplePicker(modal, alreadyShared = [], { hideChildren = false } = {}) {
  const people = (state.options?.people || []).filter((person) => !(hideChildren && person.role === "student"));
  if (!people.length) {
    return `<p class="cl-muted mt-nobody">${icon("info")}${role() === "student" ? "Once your parents or teachers are linked to your account, you can share with them." : role() === "parent" ? "Link a child, or connect a teacher, to share files with them." : "Once you accept learners, you can share with them and their parents."}</p>`;
  }
  return `<fieldset class="mt-people"><legend>Share with</legend>
    <div class="mt-people-list">${people.map((person) => personRow(person, modal.picked.has(person.id), alreadyShared.includes(person.id))).join("")}</div>
    ${hideChildren ? `<p class="cl-muted">${icon("info")}The child sees it once the review is finished.</p>` : ""}
  </fieldset>`;
}

function reviewerSelect(selected, name = "reviewerId") {
  const reviewers = state.options?.reviewers || [];
  return `<label class="ep-field"><span>Send to</span><select data-mt-field="${name}" required><option value="">Choose a ${role() === "parent" ? "teacher" : role() === "student" ? "parent or teacher" : "parent"}</option>
    ${reviewers.map((person) => `<option value="${person.id}" ${String(person.id) === String(selected) ? "selected" : ""}>${escapeHtml(person.name)} · ${escapeHtml(person.relation)}</option>`).join("")}</select></label>`;
}

function addMarkup(modal) {
  const file = modal.file;
  const accept = state.options?.accept || "";
  const form = modal.form;
  const reviewers = state.options?.reviewers || [];
  const next = publishes() ? "" : `<fieldset class="mt-next"><legend>What next?</legend>
      <div class="mt-next-choices">
        <label><input type="radio" name="next" value="keep" data-mt-next ${form.next === "keep" ? "checked" : ""}><span>${icon("lock")}Keep it for now</span></label>
        <label><input type="radio" name="next" value="share" data-mt-next ${form.next === "share" ? "checked" : ""}><span>${icon("users")}Share it</span></label>
        ${reviewers.length ? `<label><input type="radio" name="next" value="review" data-mt-next ${form.next === "review" ? "checked" : ""}><span>${icon("send")}Send for review</span></label>` : ""}
      </div>
      ${form.next === "share" ? peoplePicker(modal) : ""}
      ${form.next === "review" ? `<div class="mt-review-start">${reviewerSelect(form.reviewerId)}
          <label class="ep-field"><span>Message (optional)</span><textarea rows="2" maxlength="1000" data-mt-field="message" placeholder="${role() === "parent" ? "For example: Please make a lesson plan from this worksheet." : "What should they look at?"}">${escapeHtml(form.message || "")}</textarea></label>
          <p class="cl-muted">${icon("info")}They can add a new version or a lesson plan and send it back to you. When you approve it, they finalize it and it's shared with the child.</p></div>` : ""}
    </fieldset>`;
  return modalFrame(publishes() ? "Publish a file" : "Add a file", "From your device", `<form class="mt-form" data-mt-add-form>
      <label class="mt-drop ${file ? "has-file" : ""}" data-mt-drop>
        <input type="file" data-mt-file accept="${escapeHtml(accept)}" ${modal.busy ? "disabled" : ""}>
        ${file ? `${icon("file")}<span><strong>${escapeHtml(file.name)}</strong><small>${formatSize(file.size)} · <u>choose another file</u></small></span>`
          : `${icon("upload")}<span><strong>Choose a file or drop it here</strong><small>Photos, PDF, Word, Excel, PowerPoint, video (MP4, WebM) or audio</small></span>`}
      </label>
      ${publishes() ? targetFields(modal) : detailFields(modal)}
      ${next}
      ${modal.busy ? `<div class="mt-progress" role="progressbar" aria-valuenow="${Math.round(modal.progress * 100)}" aria-valuemin="0" aria-valuemax="100" aria-label="Upload progress"><i style="width:${Math.round(modal.progress * 100)}%"></i></div>` : ""}
      <p class="cl-modal-status" data-mt-status role="status">${escapeHtml(modal.status || "")}</p>
      <div class="ep-actions"><button class="ep-button ep-button-primary" type="submit" ${modal.busy ? "disabled" : ""}>${icon("upload")}${modal.busy ? "Adding…" : publishes() ? "Publish" : form.next === "review" ? "Add and send" : "Add file"}</button><button class="ep-button ep-button-quiet" type="button" data-mt-close>Cancel</button></div>
    </form>`, { wide: true });
}

function previewMarkup(material) {
  if (material.kind === "image") return `<img class="mt-preview-media" src="${escapeHtml(material.fileUrl)}" alt="${escapeHtml(material.title)}">`;
  if (material.kind === "video") return `<video class="mt-preview-media" src="${escapeHtml(material.fileUrl)}" controls preload="metadata"></video>`;
  if (material.kind === "audio") return `<audio class="mt-preview-audio" src="${escapeHtml(material.fileUrl)}" controls preload="metadata"></audio>`;
  const [kindLabel, kindIcon, tone] = kindInfo[material.kind] || kindInfo.document;
  return `<div class="mt-preview-file"><span class="mt-thumb-icon ep-tone-${tone}">${icon(kindIcon)}<b>${escapeHtml(kindLabel)}</b></span>
    <div><strong>${escapeHtml(material.fileName)}</strong><small>${formatSize(material.sizeBytes)} · Download to open it on your device.</small></div></div>`;
}

function planMarkup(modal) {
  const plan = modal.plan;
  const material = modal.material;
  if (!plan) return "";
  return `<section class="mt-plan" aria-label="Lesson plan">
    <header><div><p class="cl-eyebrow">Lesson plan · ${escapeHtml([lessonTypeLabel(plan.lessonType), lengthText(plan.durationMinutes)].filter(Boolean).join(" · "))}${plan.scheduledAt ? ` · ${escapeHtml(formatTime(plan.scheduledAt))}` : ""}</p>
      <h4>${escapeHtml(plan.title)}</h4><small>By ${escapeHtml(plan.author.name)}${plan.status === "draft" ? " · draft until the file is final" : ""}</small></div>
      ${plan.isMine && material.canChange ? `<button class="ep-button ep-button-secondary cl-small" type="button" data-mt-plan-edit>${icon("pencil")}Edit the plan</button>` : ""}</header>
    ${plan.objectives.length ? `<div><b>Goals</b><ul>${plan.objectives.map((objective) => `<li>${escapeHtml(objective)}</li>`).join("")}</ul></div>` : ""}
    ${plan.steps.length ? `<div><b>Steps</b><ol>${plan.steps.map((step) => `<li><span>${escapeHtml(step.title)}</span><small>${lengthText(step.minutes)}</small>${step.detail ? `<p>${escapeHtml(step.detail)}</p>` : ""}</li>`).join("")}</ol></div>` : ""}
    ${plan.homework ? `<p class="lc-tip lc-tip-hw">${icon("clipboard")}<span><b>Homework:</b> ${escapeHtml(plan.homework.title)}${plan.homework.details ? ` · ${escapeHtml(plan.homework.details)}` : ""}</span></p>` : ""}
    ${plan.parentTip ? `<p class="lc-tip">${icon("info")}<span><b>Tip for home:</b> ${escapeHtml(plan.parentTip)}</span></p>` : ""}
  </section>`;
}

// What this person can do next in the review, as a small form.
function reviewActions(modal) {
  const material = modal.material;
  const { status } = material.review;
  const me = material.myRole;
  const ownerName = material.owner.name;
  const reviewerName = material.review.reviewer?.name || "the reviewer";
  const childName = material.learner?.name;
  const message = (placeholder, required = false) => `<label class="ep-field"><span>Message${required ? "" : " (optional)"}</span><textarea rows="2" maxlength="1000" data-mt-review-message ${required ? "required" : ""} placeholder="${escapeHtml(placeholder)}"></textarea></label>`;
  if (material.scope !== "personal") return "";
  if (me === "owner" && ["none", "final"].includes(status)) {
    if (!(state.options?.reviewers || []).length) return "";
    if (!modal.sending) return `<div class="mt-review-actions"><button class="ep-button ep-button-secondary" type="button" data-mt-review-open>${icon("send")}Send for review</button></div>`;
    return `<form class="mt-review-form" data-mt-review-form data-action="send">${reviewerSelect("", "reviewer")}${message("What should they do with it?")}
      <div class="ep-actions"><button class="ep-button ep-button-primary" type="submit">${icon("send")}Send</button><button class="ep-button ep-button-quiet" type="button" data-mt-review-cancel>Cancel</button></div></form>`;
  }
  if (me === "reviewer" && status === "with_reviewer") {
    const plan = modal.plan;
    return `<div class="mt-review-turn">
      <p><b>Your turn.</b> Add an edited version${state.options?.canPlan ? " or make a lesson plan from it" : ""}, then send it back to ${escapeHtml(ownerName)}.</p>
      <div class="mt-review-actions">
        <label class="ep-button ep-button-secondary mt-replace">${icon("upload")}Upload an edited version<input type="file" data-mt-replace accept="${escapeHtml(state.options?.accept || "")}"></label>
        ${state.options?.canPlan && !plan ? `<button class="ep-button ep-button-secondary" type="button" data-mt-plan-make>${icon("presentation")}Make a lesson plan from this</button>` : ""}
      </div>
      <form class="mt-review-form" data-mt-review-form data-action="return">${message(`For example: I've made a plan for the week. Please check it.`)}
        <div class="ep-actions"><button class="ep-button ep-button-primary" type="submit">${icon("send")}Send back to ${escapeHtml(ownerName)}</button></div></form>
    </div>`;
  }
  if (me === "owner" && status === "with_owner") {
    return `<div class="mt-review-turn">
      <p><b>Your turn.</b> ${escapeHtml(reviewerName)} sent it back. Read it, then approve it or ask for changes.</p>
      <form class="mt-review-form" data-mt-review-form data-action="approve">${message("Anything to add?")}
        <div class="ep-actions"><button class="ep-button ep-button-primary" type="submit">${icon("circle-check")}Approve as final</button>
          <button class="ep-button ep-button-secondary" type="button" data-mt-review-changes>${icon("refresh")}Ask for changes</button></div></form>
    </div>`;
  }
  if (me === "reviewer" && status === "approved") {
    const plan = modal.plan;
    const needsDate = plan && plan.isMine && plan.status === "draft";
    return `<div class="mt-review-turn">
      <p><b>Approved by ${escapeHtml(ownerName)}.</b> Finalize it to ${childName ? `share it with ${escapeHtml(childName)}` : "finish the review"}${needsDate ? " and schedule the lesson" : ""}.</p>
      <form class="mt-review-form" data-mt-review-form data-action="finalize">
        ${needsDate ? `<label class="ep-field"><span>Lesson date and time</span><input type="datetime-local" data-mt-lesson-at required value="${escapeHtml(plan.scheduledAt && new Date(plan.scheduledAt) > new Date() ? localInputValue(plan.scheduledAt) : "")}"></label>` : ""}
        <div class="ep-actions"><button class="ep-button ep-button-primary" type="submit">${icon("circle-check")}${childName ? `Finalize and share with ${escapeHtml(childName)}` : "Finalize"}</button></div></form>
    </div>`;
  }
  if (me === "owner" && status === "with_reviewer") return `<p class="cl-muted">${icon("clock")}Waiting for ${escapeHtml(reviewerName)} to review it.</p>`;
  if (me === "owner" && status === "approved") return `<p class="cl-muted">${icon("clock")}Waiting for ${escapeHtml(reviewerName)} to finalize it.</p>`;
  if (me === "reviewer" && status === "with_owner") return `<p class="cl-muted">${icon("clock")}Waiting for ${escapeHtml(ownerName)} to check it.</p>`;
  return "";
}

function reviewPanel(modal) {
  const material = modal.material;
  if (material.scope !== "personal" || (!modal.timeline.length && material.review.status === "none" && !reviewActions(modal))) return "";
  const info = reviewInfo(material);
  const inReview = ["with_reviewer", "with_owner", "approved"].includes(material.review.status);
  return `<section class="mt-review" aria-label="Review">
    <header><h4>${icon("workflow")}Review</h4>${info ? epBadge(info[0], info[1], info[2]) : ""}</header>
    ${reviewActions(modal)}
    ${material.myRole === "owner" && inReview ? `<button class="cp-link mt-stop" type="button" data-mt-review-stop>Stop the review</button>` : ""}
    ${modal.timeline.length ? `<ol class="mt-timeline">${modal.timeline.map((event) => `<li><span class="mt-dot"></span><div><p><b>${escapeHtml(event.by)}</b> ${escapeHtml((eventText[event.action] || (() => event.action))(event.message))} <small>${formatTime(event.at)}</small></p>
        ${event.message && quoted.has(event.action) ? `<blockquote>${escapeHtml(event.message)}</blockquote>` : ""}</div></li>`).join("")}</ol>` : ""}
  </section>`;
}

function versionsMarkup(modal) {
  if (modal.versions.length < 2) return "";
  return `<section class="mt-versions" aria-label="Versions"><h4>${icon("layers")}Versions</h4><ul>${modal.versions.map((version) => `<li>
      <span><strong>Version ${version.number}${version.isCurrent ? " · current" : ""}</strong><small>${escapeHtml(version.fileName)} · ${formatSize(version.sizeBytes)} · ${escapeHtml(version.addedBy)} · ${formatTime(version.createdAt)}</small></span>
      <a class="ep-button ep-button-quiet cl-small" href="${escapeHtml(version.fileUrl)}" download>${icon("download")}Download</a></li>`).join("")}</ul></section>`;
}

function openMarkup(modal) {
  const material = modal.material;
  if (!material) return modalFrame("Loading…", "File", epLoadingState("Opening the file…"));
  const owner = material.isOwner;
  const curriculum = material.scope === "curriculum";
  const inReview = ["with_reviewer", "with_owner", "approved"].includes(material.review.status);
  const links = [
    curriculum && material.target ? `<li>${icon("layers")}${escapeHtml([material.target.board?.name, material.target.grade?.label || "All classes", material.target.subject?.name].filter(Boolean).join(" · "))}</li>` : "",
    material.learner ? `<li>${icon("user-round")}For ${escapeHtml(material.learner.name)}</li>` : "",
    !curriculum && material.subject ? `<li>${icon("book-open")}${escapeHtml(material.subject)}</li>` : "",
    material.chapter ? `<li>${icon("layers")}<button class="cp-link" type="button" data-mt-chapter="${material.chapter.id}">Chapter ${material.chapter.number}: ${escapeHtml(material.chapter.title)}</button></li>` : "",
  ].join("");
  const eyebrow = curriculum ? (material.target?.everyAcademy ? "Curriculum file · every academy" : "Curriculum file · your academy")
    : owner ? "Your file" : material.myRole === "reviewer" ? `${material.owner.name} sent this for review` : `Shared by ${material.owner.name}`;
  return modalFrame(material.title, eyebrow, `<div class="mt-open ${curriculum ? "is-single" : ""}">
      <div class="mt-open-main">
        ${previewMarkup(material)}
        ${material.note ? `<p class="mt-note">${escapeHtml(material.note)}</p>` : ""}
        ${links ? `<ul class="mt-open-links">${links}</ul>` : ""}
        <p class="cl-muted mt-open-meta">${owner ? "Added" : `From ${escapeHtml(material.owner.name)} · ${escapeHtml(material.owner.roleLabel)} ·`} ${formatDate(material.createdAt)}${material.versionCount > 1 ? ` · version ${material.versionCount}` : ""}</p>
        <div class="ep-actions mt-open-actions">
          <a class="ep-button ep-button-primary" href="${escapeHtml(material.fileUrl)}?download=1" download>${icon("download")}Download</a>
          ${material.canShare && !inReview ? `<button class="ep-button ep-button-secondary" type="button" data-mt-share>${icon("users")}Share</button>` : ""}
          ${material.canChange ? `<button class="ep-button ep-button-secondary" type="button" data-mt-edit>${icon("pencil")}Edit details</button>` : ""}
          ${material.canChange && material.myRole !== "reviewer" ? `<label class="ep-button ep-button-secondary mt-replace">${icon("refresh")}New version<input type="file" data-mt-replace accept="${escapeHtml(state.options?.accept || "")}"></label>` : ""}
          ${material.canDelete ? `<button class="ep-button ep-button-quiet mt-danger" type="button" data-mt-delete>${icon("trash")}Delete</button>` : ""}
          ${!owner && !curriculum && !(material.myRole === "reviewer" && inReview) ? `<button class="ep-button ep-button-quiet" type="button" data-mt-leave>${icon("close")}Remove from my list</button>` : ""}
        </div>
        <p class="cl-modal-status" data-mt-status role="status"></p>
        ${planMarkup(modal)}
        ${versionsMarkup(modal)}
        ${owner && !curriculum ? `<section class="mt-shared"><h4>${icon("users")}Who can see it</h4>${material.sharedWith.length
          ? `<ul>${material.sharedWith.map((person) => `<li>${epAvatar(person.name)}<span><strong>${escapeHtml(person.name)}</strong><small>${escapeHtml(person.roleLabel)}${material.review.reviewer?.id === person.id && inReview ? " · reviewing" : ""}</small></span>${material.review.reviewer?.id === person.id && inReview ? "" : `<button class="ep-button ep-button-quiet cl-small" type="button" data-mt-unshare="${person.id}">Stop sharing</button>`}</li>`).join("")}</ul>`
          : `<p class="cl-muted">Only you.</p>`}</section>` : ""}
      </div>
      ${curriculum ? "" : `<div class="mt-open-side">
        ${reviewPanel(modal)}
        <section class="mt-comments" aria-label="Comments">
          <h4>${icon("message")}Comments</h4>
          ${modal.comments.length ? `<ol>${modal.comments.map((comment) => `<li>${epAvatar(comment.author.name)}<div><p><strong>${escapeHtml(comment.author.name)}</strong> <small>${escapeHtml(comment.author.roleLabel)} · ${formatTime(comment.createdAt)}</small></p><p>${escapeHtml(comment.body)}</p>
              ${comment.canDelete ? `<button class="cp-link mt-comment-delete" type="button" data-mt-comment-delete="${comment.id}">Delete</button>` : ""}</div></li>`).join("")}</ol>`
            : `<p class="cl-muted">No comments yet.</p>`}
          <form class="mt-comment-form" data-mt-comment-form>
            <label class="ep-field"><span class="sr-only">Write a comment</span><textarea name="body" rows="2" maxlength="1000" required placeholder="Write a comment" data-mt-compose></textarea></label>
            <button class="ep-button ep-button-secondary cl-small" type="submit">${icon("send")}Post</button>
          </form>
        </section>
      </div>`}
    </div>`, { wide: true });
}

/* ---------- actions ---------- */

function blankForm(prefill = {}) {
  return {
    title: prefill.title || "", note: "", learnerId: prefill.learnerId ? String(prefill.learnerId) : "",
    subjectId: prefill.subjectId || "", subject: prefill.subject || "", chapterId: prefill.chapterId || "",
    chapterTitle: prefill.chapterTitle || "", chapters: null,
    boardId: prefill.boardId ? String(prefill.boardId) : "", gradeCode: prefill.gradeCode || "",
    next: "keep", reviewerId: "", message: "",
  };
}

function openAdd(prefill = {}) {
  state.modal = { type: "add", form: blankForm(prefill), picked: new Map(), file: null, busy: false, progress: 0, status: "" };
  if (prefill.subjectId && prefill.subjectId !== "other") void loadChapters(state.modal);
  redrawModal();
}

async function loadChapters(modal) {
  const subjectId = modal.form.subjectId;
  if (!subjectId || subjectId === "other") {
    modal.form.chapters = null;
    return;
  }
  try {
    const data = await api(`/api/materials/chapters?subjectId=${encodeURIComponent(subjectId)}`);
    if (state.modal !== modal || modal.form.subjectId !== subjectId) return;
    modal.form.chapters = data.chapters;
    if (modal.form.chapterId && !data.chapters.some((chapter) => chapter.id === modal.form.chapterId)) modal.form.chapters.unshift({ id: modal.form.chapterId, number: "", title: modal.form.chapterTitle || "Linked chapter", book: "" });
    syncFormFromDom();
    redrawModal();
  } catch {
    /* chapters are optional */
  }
}

// Copies what the user typed into state before a redraw.
function syncFormFromDom() {
  const modal = state.modal;
  const host = document.querySelector("[data-mt-modal-host]");
  if (!modal?.form || !host) return;
  for (const field of host.querySelectorAll("[data-mt-field]")) modal.form[field.dataset.mtField] = field.value;
}

function subjectName(form) {
  if (form.subjectId && form.subjectId !== "other") return (state.options?.subjects || []).find((subject) => subject.id === form.subjectId)?.name || form.subject;
  return form.subject.trim();
}

function setStatus(message) {
  const status = document.querySelector("[data-mt-status]");
  if (status) status.textContent = message;
}

function sendFile(url, method, file, onProgress) {
  return new Promise((resolve, reject) => {
    const request = new XMLHttpRequest();
    request.open(method, url);
    request.withCredentials = true;
    request.setRequestHeader("Content-Type", "application/octet-stream");
    request.setRequestHeader("x-original-name", encodeURIComponent(file.name));
    request.upload.onprogress = (event) => { if (event.lengthComputable) onProgress(event.loaded / event.total); };
    request.onload = () => {
      let data = {};
      try { data = JSON.parse(request.responseText); } catch { data = {}; }
      if (request.status >= 200 && request.status < 300) resolve(data);
      else reject(new Error(data.error || "The file couldn't be added. Try again."));
    };
    request.onerror = () => reject(new Error("The upload was interrupted. Check your connection and try again."));
    request.send(file);
  });
}

// Checks type and size in the browser first, so a large wrong file isn't sent for nothing.
function fileProblem(file) {
  const extension = file.name.toLowerCase().split(".").pop();
  const limit = state.options?.limits?.[extension];
  if (!limit) return "Add a photo, PDF, Word, Excel or PowerPoint file, a video (MP4, WebM) or audio (MP3, M4A, OGG, WAV).";
  if (file.size > limit) return `This file is too large. The limit for .${extension} files is ${formatSize(limit)}.`;
  if (!file.size) return "This file is empty.";
  return "";
}

function chooseFile(file) {
  const modal = state.modal;
  if (!modal || modal.type !== "add" || !file) return;
  syncFormFromDom();
  const problem = fileProblem(file);
  modal.status = problem;
  if (!problem) {
    modal.file = file;
    if (!modal.form.title) modal.form.title = file.name.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ").trim().slice(0, 160);
  }
  redrawModal();
}

function addBody(form, fileId) {
  if (publishes()) {
    return {
      fileId, title: form.title, note: form.note, boardId: form.boardId || null, gradeCode: form.gradeCode || null,
      subjectId: form.subjectId || null, chapterId: form.chapterId || null,
    };
  }
  return {
    fileId, title: form.title, note: form.note,
    learnerId: role() === "student" ? null : form.learnerId || null,
    subject: subjectName(form), chapterId: form.chapterId || null,
    shareWith: form.next === "share" ? [...state.modal.picked.keys()] : [],
  };
}

async function submitAdd() {
  const modal = state.modal;
  syncFormFromDom();
  const form = modal.form;
  const problem = !modal.file ? "Choose a file first." : !form.title.trim() ? "Give the file a title."
    : publishes() && !form.boardId ? "Choose the board it's for."
      : form.next === "review" && !form.reviewerId ? "Choose who to send it to." : "";
  if (problem) {
    modal.status = problem;
    return redrawModal();
  }
  Object.assign(modal, { busy: true, progress: 0, status: "Sending the file…" });
  redrawModal();
  try {
    const sent = await sendFile("/api/materials/files", "POST", modal.file, (progress) => {
      modal.progress = progress;
      const bar = document.querySelector(".mt-progress i");
      if (bar) bar.style.width = `${Math.round(progress * 100)}%`;
    });
    modal.status = "Saving…";
    setStatus(modal.status);
    const result = await api("/api/materials", { method: "POST", body: JSON.stringify(addBody(form, sent.fileId)) });
    let message = publishes() ? "File published." : result.shared ? `File added and shared with ${result.shared} ${result.shared === 1 ? "person" : "people"}.` : "File added.";
    if (form.next === "review") {
      await api(`/api/materials/${result.id}/review`, { method: "POST", body: JSON.stringify({ action: "send", reviewerId: Number(form.reviewerId), message: form.message }) });
      const reviewer = (state.options?.reviewers || []).find((person) => String(person.id) === String(form.reviewerId));
      message = `File added and sent to ${reviewer?.name || "them"} for review.`;
    }
    state.modal = null;
    state.tab = "mine";
    toast(message);
    await renderMaterialsPage({ quiet: true });
  } catch (error) {
    Object.assign(modal, { busy: false, status: error.message });
    redrawModal();
  }
}

async function openMaterial(id) {
  state.modal = { type: "open", id, material: null, comments: [], versions: [], timeline: [], plan: null };
  redrawModal();
  try {
    Object.assign(state.modal, await api(`/api/materials/${encodeURIComponent(id)}`));
  } catch (error) {
    state.modal = null;
    toast(error.message);
  }
  redrawModal();
}

function editFormFor(material) {
  if (material.scope === "curriculum") {
    return {
      ...blankForm(), title: material.title, note: material.note, boardId: material.target?.board ? String(material.target.board.id) : "",
      gradeCode: material.target?.grade?.code || "", subjectId: material.target?.subject?.id || "",
      chapterId: material.chapter?.id || "", chapterTitle: material.chapter ? `Ch ${material.chapter.number}: ${material.chapter.title}` : "",
    };
  }
  const subject = (state.options?.subjects || []).find((item) => item.name === material.subject);
  return {
    ...blankForm(), title: material.title, note: material.note, learnerId: material.learner ? String(material.learner.id) : "",
    subjectId: subject ? subject.id : material.subject ? "other" : "", subject: material.subject,
    chapterId: material.chapter?.id || "", chapterTitle: material.chapter ? `Ch ${material.chapter.number}: ${material.chapter.title}` : "",
  };
}

async function review(material, action, extra = {}) {
  try {
    const result = await api(`/api/materials/${material.id}/review`, { method: "POST", body: JSON.stringify({ action, ...extra }) });
    toast({
      send: "Sent for review. They've been told.",
      return: `Sent back to ${material.owner.name}.`,
      request_changes: "Changes asked for. They've been told.",
      approve: "Approved. They'll finalize it.",
      finalize: result.sharedWithChild ? `Finalized and shared with ${material.learner?.name || "the child"}.` : "Finalized.",
      stop: "Review stopped.",
    }[action]);
    return openMaterial(material.id);
  } catch (error) {
    return setStatus(error.message);
  }
}

/* ---------- events ---------- */

document.addEventListener("click", async (event) => {
  if (currentRoute() !== "materials") return;
  const target = event.target.closest("button, a, [data-mt-drop]");
  if (!target) {
    if (event.target.classList?.contains("cl-modal") && !state.modal?.busy) {
      state.modal = null;
      redrawModal();
    }
    return;
  }
  const data = target.dataset;
  if ("mtAdd" in data) return openAdd();
  if ("mtRetry" in data) return renderMaterialsPage();
  if ("mtTab" in data) {
    state.tab = data.mtTab;
    state.materials = null;
    render();
    await loadList();
    return redrawList();
  }
  if ("mtOpen" in data) return openMaterial(data.mtOpen);
  if ("mtClose" in data) {
    if (state.modal?.busy) return;
    state.modal = null;
    return redrawModal();
  }
  if ("mtBack" in data) return openMaterial(state.modal.material.id);
  if ("mtClearChapter" in data) {
    syncFormFromDom();
    Object.assign(state.modal.form, { chapterId: "", chapterTitle: "" });
    return redrawModal();
  }
  if ("mtChapter" in data) {
    sessionStorage.setItem("edupilotLearnChapter", data.mtChapter);
    sessionStorage.setItem("edupilotChapterTab", "teacher");
    state.modal = null;
    window.location.hash = "learn-chapter";
    return;
  }
  const modal = state.modal;
  if (!modal?.material) return;
  const material = modal.material;
  if ("mtEdit" in data) {
    state.modal = { type: "edit", material, form: editFormFor(material) };
    if (state.modal.form.subjectId && state.modal.form.subjectId !== "other") void loadChapters(state.modal);
    return redrawModal();
  }
  if ("mtShare" in data) {
    state.modal = { type: "share", material, picked: new Map() };
    return redrawModal();
  }
  if ("mtReviewOpen" in data) {
    modal.sending = true;
    return redrawModal();
  }
  if ("mtReviewCancel" in data) {
    modal.sending = false;
    return redrawModal();
  }
  if ("mtReviewChanges" in data) {
    const text = document.querySelector("[data-mt-review-message]")?.value.trim();
    if (!text) {
      setStatus("Write what should change in the message box, then press Ask for changes.");
      document.querySelector("[data-mt-review-message]")?.focus();
      return;
    }
    return review(material, "request_changes", { message: text });
  }
  if ("mtReviewStop" in data) {
    if (!window.confirm(`Stop the review of "${material.title}"? ${material.review.reviewer?.name || "The reviewer"} can still see it.`)) return;
    return review(material, "stop");
  }
  if ("mtPlanMake" in data) {
    return openPlanEditor({
      materialId: material.id, title: material.title, chapterId: material.chapter?.id || undefined, subjectName: material.subject || undefined,
      learnerIds: material.learner ? [material.learner.id] : [],
    });
  }
  if ("mtPlanEdit" in data) return openPlanEditor({ id: modal.plan.id, materialId: material.id });
  if ("mtDelete" in data) {
    if (!window.confirm(`Delete "${material.title}"? It is removed for everyone who can see it, with all its versions.`)) return;
    try {
      await api(`/api/materials/${material.id}`, { method: "DELETE" });
      state.modal = null;
      toast("File deleted.");
      return renderMaterialsPage({ quiet: true });
    } catch (error) {
      return setStatus(error.message);
    }
  }
  if ("mtLeave" in data) {
    if (!window.confirm(`Remove "${material.title}" from your list? ${material.owner.name} can share it again.`)) return;
    try {
      await api(`/api/materials/${material.id}/shares/me`, { method: "DELETE" });
      state.modal = null;
      toast("Removed from your list.");
      return renderMaterialsPage({ quiet: true });
    } catch (error) {
      return setStatus(error.message);
    }
  }
  if ("mtUnshare" in data) {
    const person = material.sharedWith.find((item) => String(item.id) === data.mtUnshare);
    if (!window.confirm(`Stop sharing "${material.title}" with ${person?.name || "this person"}?`)) return;
    try {
      await api(`/api/materials/${material.id}/shares/${encodeURIComponent(data.mtUnshare)}`, { method: "DELETE" });
      toast("Stopped sharing.");
      return openMaterial(material.id);
    } catch (error) {
      return setStatus(error.message);
    }
  }
  if ("mtCommentDelete" in data) {
    try {
      await api(`/api/materials/${material.id}/comments/${encodeURIComponent(data.mtCommentDelete)}`, { method: "DELETE" });
      return openMaterial(material.id);
    } catch (error) {
      return setStatus(error.message);
    }
  }
});

document.addEventListener("change", async (event) => {
  if (currentRoute() !== "materials") return;
  const field = event.target;
  if (field.matches("[data-mt-file]")) return chooseFile(field.files?.[0]);
  if (field.matches("[data-mt-next]")) {
    syncFormFromDom();
    state.modal.form.next = field.value;
    return redrawModal();
  }
  if (field.matches("[data-mt-person]")) {
    const modal = state.modal;
    const id = Number(field.value);
    const person = (state.options?.people || []).find((item) => item.id === id);
    if (field.checked && person) modal.picked.set(id, person);
    else modal.picked.delete(id);
    return;
  }
  if (field.matches("[data-mt-replace]")) {
    const file = field.files?.[0];
    const material = state.modal?.material;
    if (!file || !material) return;
    const problem = fileProblem(file);
    if (problem) return setStatus(problem);
    setStatus("Adding the new version…");
    try {
      const result = await sendFile(`/api/materials/${material.id}/file`, "PUT", file, (progress) => setStatus(`Adding the new version… ${Math.round(progress * 100)}%`));
      toast(`Version ${result.version} added. The earlier versions are kept.`);
      return openMaterial(material.id);
    } catch (error) {
      return setStatus(error.message);
    }
  }
  const key = field.dataset?.mtField;
  if (["learnerId", "subjectId", "boardId", "gradeCode"].includes(key)) {
    syncFormFromDom();
    const form = state.modal.form;
    const reset = { learnerId: { subjectId: "" }, boardId: { gradeCode: "", subjectId: "" }, gradeCode: { subjectId: "" }, subjectId: {} }[key];
    Object.assign(form, reset, { chapterId: "", chapterTitle: "", chapters: null });
    redrawModal();
    if (key === "subjectId") void loadChapters(state.modal);
  }
});

document.addEventListener("input", (event) => {
  if (currentRoute() !== "materials") return;
  const field = event.target;
  if (field.matches("[data-mt-search]")) {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(async () => {
      state.query = field.value.trim();
      await loadList();
      redrawList();
    }, 300);
    return;
  }
  if (field.matches("[data-mt-compose], [data-mt-review-message]") && state.modal) state.modal.composing = Boolean(field.value.trim());
});

document.addEventListener("submit", async (event) => {
  if (currentRoute() !== "materials") return;
  const form = event.target;
  if (form.matches("[data-mt-add-form]")) {
    event.preventDefault();
    return submitAdd();
  }
  const modal = state.modal;
  if (form.matches("[data-mt-edit-form]")) {
    event.preventDefault();
    syncFormFromDom();
    const values = modal.form;
    const body = modal.material.scope === "curriculum"
      ? { title: values.title, note: values.note, boardId: values.boardId || null, gradeCode: values.gradeCode || null, subjectId: values.subjectId || null, chapterId: values.chapterId || null }
      : { title: values.title, note: values.note, subject: subjectName(values), chapterId: values.chapterId || null, ...(role() !== "student" && modal.material.myRole === "owner" ? { learnerId: values.learnerId || null } : {}) };
    try {
      await api(`/api/materials/${modal.material.id}`, { method: "PATCH", body: JSON.stringify(body) });
      toast("Details saved.");
      return openMaterial(modal.material.id);
    } catch (error) {
      return setStatus(error.message);
    }
  }
  if (form.matches("[data-mt-share-form]")) {
    event.preventDefault();
    if (!modal.picked.size) return setStatus("Choose who to share with.");
    try {
      const result = await api(`/api/materials/${modal.material.id}/shares`, { method: "POST", body: JSON.stringify({ userIds: [...modal.picked.keys()] }) });
      toast(result.added ? `Shared with ${result.added} ${result.added === 1 ? "person" : "people"}. They've been told.` : "Already shared with them.");
      return openMaterial(modal.material.id);
    } catch (error) {
      return setStatus(error.message);
    }
  }
  if (form.matches("[data-mt-review-form]")) {
    event.preventDefault();
    const material = modal.material;
    const message = form.querySelector("[data-mt-review-message]")?.value.trim() || "";
    const action = form.dataset.action;
    modal.composing = false;
    if (action === "send") {
      const reviewerId = Number(form.querySelector("[data-mt-field='reviewer']")?.value);
      if (!reviewerId) return setStatus("Choose who to send it to.");
      return review(material, "send", { reviewerId, message });
    }
    if (action === "finalize") {
      const at = form.querySelector("[data-mt-lesson-at]");
      if (at) {
        const when = new Date(at.value);
        if (!at.value || Number.isNaN(when.getTime()) || when <= new Date()) return setStatus("Choose a lesson date and time in the future.");
        try {
          await api(`/api/lesson-plans/${modal.plan.id}/schedule`, { method: "POST", body: JSON.stringify({ scheduledAt: when.toISOString() }) });
        } catch (error) {
          return setStatus(error.message);
        }
      }
      return review(material, "finalize");
    }
    return review(material, action, { message });
  }
  if (form.matches("[data-mt-comment-form]")) {
    event.preventDefault();
    const body = form.elements.body.value.trim();
    if (!body) return;
    try {
      await api(`/api/materials/${modal.material.id}/comments`, { method: "POST", body: JSON.stringify({ body }) });
      modal.composing = false;
      return openMaterial(modal.material.id);
    } catch (error) {
      return setStatus(error.message);
    }
  }
});

// Drag and drop onto the Add form.
document.addEventListener("dragover", (event) => {
  if (currentRoute() !== "materials" || !event.target.closest?.("[data-mt-drop]")) return;
  event.preventDefault();
  event.target.closest("[data-mt-drop]").classList.add("is-over");
});
document.addEventListener("dragleave", (event) => {
  event.target.closest?.("[data-mt-drop]")?.classList.remove("is-over");
});
document.addEventListener("drop", (event) => {
  if (currentRoute() !== "materials" || !event.target.closest?.("[data-mt-drop]")) return;
  event.preventDefault();
  chooseFile(event.dataTransfer?.files?.[0]);
});

document.addEventListener("keydown", (event) => {
  if (event.key !== "Escape" || currentRoute() !== "materials" || !state.modal || state.modal.busy) return;
  state.modal = null;
  redrawModal();
});

// Opens My materials with the Add form filled in, e.g. from a chapter page.
export function addMaterialFor(prefill) {
  sessionStorage.setItem("edupilotMaterialNew", JSON.stringify(prefill));
  if (window.location.hash === "#materials") void renderMaterialsPage();
  else window.location.hash = "materials";
}
