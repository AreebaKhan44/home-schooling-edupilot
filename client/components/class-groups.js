// Teacher groups in the Messages screen: the New group window, Group info, and adding students.
// Server: class-group-routes.js. The Messages page (client/pages/messages.js) owns the window and the chat.
import { icon, escapeHtml, hasWords } from "../utils.js";
import { epAvatar } from "./ui-kit.js";
import { photoField } from "./community-admin.js";
import { infoActions } from "./chat-options.js";

const types = [
  ["class", "Class group", "Students and their parents together", "teacher"],
  ["parents", "Parents only", "Fees, meetings and progress", "everyone"],
  ["student", "One student", "A private group with one student and their parents", "everyone"],
];

let page = null; // { api, toast, getChat, getModal, setModal, openChat, refreshChat, refreshList, closeChat }

const plural = (count, word) => `${count} ${word}${count === 1 ? "" : "s"}`;
const groupPath = (path = "") => `/api/class-groups/${encodeURIComponent(page.getChat().id)}${path}`;
const send = (path, method, body = {}) => page.api(path, { method, body: JSON.stringify(body) });

/* ---------- Choosing students ---------- */

function pickerRows() {
  const modal = page.getModal();
  if (!modal.options) return '<p class="tc-muted">Loading your students…</p>';
  const students = modal.options.students.filter((student) => !modal.exclude?.has(student.id));
  if (!students.length) {
    return `<p class="tc-muted">${modal.exclude?.size ? "All your students are already in this group." : "You have no students yet. Accept a request, or teach a course with enrolled students."}</p>`;
  }
  const found = students.filter((student) => hasWords(`${student.name} ${student.grade}`, modal.q));
  if (!found.length) return '<p class="tc-muted">No students match your search.</p>';
  const single = modal.groupType === "student";
  return `<ul class="mc-member-list">${found.map((student) => `<li><label class="cg-pick ${student.parents ? "" : "is-off"}">
      <input type="${single ? "radio" : "checkbox"}" name="cg-student" value="${student.id}" data-cg-pick ${modal.selected.has(student.id) ? "checked" : ""} ${student.parents ? "" : "disabled"}>
      <span class="mc-avatar is-small">${epAvatar(student.name)}</span>
      <span class="mc-member-copy"><strong>${escapeHtml(student.name)}</strong><small>${[student.grade, student.parents ? plural(student.parents, "parent") : "No parent linked yet"].filter(Boolean).map(escapeHtml).join(" · ")}</small></span>
    </label></li>`).join("")}</ul>`;
}

function picker() {
  const modal = page.getModal();
  const batches = modal.options?.batches || [];
  return `<div class="cg-picker">
      ${batches.length ? `<label class="ep-field" data-cg-batches ${modal.groupType === "student" ? "hidden" : ""}><span>Choose a batch <em>(optional)</em></span><select data-cg-batch><option value="">Pick students myself</option>${batches.map((batch) => `<option value="${escapeHtml(batch.id)}" ${modal.batch === batch.id ? "selected" : ""}>${escapeHtml(batch.name)}</option>`).join("")}</select></label>` : ""}
      <label class="mc-search"><span class="sr-only">Search students</span>${icon("search")}<input type="search" data-cg-search placeholder="Search students" maxlength="80" value="${escapeHtml(modal.q)}"></label>
      <div class="cg-list" id="cg-list">${pickerRows()}</div>
      <p class="tc-muted" id="cg-count" role="status">${countText()}</p>
    </div>`;
}

function countText() {
  const { selected, groupType } = page.getModal();
  if (!selected.size) return groupType === "student" ? "Choose one student." : "No students chosen.";
  return groupType === "parents" ? `Parents of ${plural(selected.size, "student")} will be added.` : `${plural(selected.size, "student")} and their parents will be added.`;
}

function updatePicker({ rows = true } = {}) {
  const list = document.querySelector("#cg-list");
  if (rows && list) list.innerHTML = pickerRows();
  const count = document.querySelector("#cg-count");
  if (count) count.textContent = countText();
}

/* ---------- Windows ---------- */

function newGroup() {
  const modal = page.getModal();
  return `<form data-cg-form="create" class="mc-modal-form cg-form"><h2>${icon("users")}New group</h2>
      <fieldset class="cg-types"><legend class="sr-only">Kind of group</legend>${types.map(([value, label, text]) => `<label class="cg-type"><input type="radio" name="type" value="${value}" ${modal.groupType === value ? "checked" : ""}><span><strong>${label}</strong><small>${text}</small></span></label>`).join("")}</fieldset>
      ${picker()}
      <label class="ep-field"><span>Group name</span><input name="name" required minlength="2" maxlength="60" value="${escapeHtml(modal.name)}" placeholder="For example, Grade 6 Maths"></label>
      ${postingField(modal.posting)}
      <p class="mock-feedback" role="status"></p>
      <div class="mc-modal-actions"><button type="button" class="ep-button ep-button-secondary" data-mc-action="close-modal">Cancel</button><button type="submit" class="ep-button ep-button-primary">Create group</button></div></form>`;
}

function postingField(value) {
  return `<label class="ep-field"><span>Who can send messages</span><select name="posting"><option value="teacher" ${value === "teacher" ? "selected" : ""}>Only me</option><option value="everyone" ${value === "everyone" ? "selected" : ""}>Everyone in the group</option></select></label>`;
}

function memberRows() {
  const chat = page.getChat();
  const { people } = page.getModal();
  if (!people) return '<p class="tc-muted">Loading members…</p>';
  const parentsOnly = chat.groupType === "parents";
  return `<ul class="mc-member-list">
    <li><span class="mc-avatar is-small">${epAvatar(people.teacher)}</span><span class="mc-member-copy"><strong>${escapeHtml(people.teacher)}</strong><small>Teacher</small></span></li>
    ${people.students.map((student) => {
      const parents = student.parents.join(", ");
      const title = parentsOnly && parents ? parents : student.name;
      const detail = student.note || (parentsOnly ? `${student.parents.length === 1 ? "Parent" : "Parents"} of ${student.name}` : `Student · with ${parents}`);
      const label = escapeHtml(student.name);
      let action = "";
      if (chat.canManage && chat.groupType !== "student" && !student.takenOut) action = `<button type="button" class="ep-button ep-button-secondary" data-cg-remove="${student.id}" aria-label="Remove ${label}">Remove</button>`;
      else if (chat.canLeave && student.mine && student.takenOut) action = `<button type="button" class="ep-button ep-button-secondary" data-cg-rejoin="${escapeHtml(chat.id)}" aria-label="Add ${label} back">Add back</button>`;
      else if (chat.canLeave && student.mine && !student.note) action = `<button type="button" class="ep-button ep-button-secondary" data-cg-remove="${student.id}" aria-label="Take ${label} out">Take out</button>`;
      return `<li class="${student.note ? "is-removed" : ""}"><span class="mc-avatar is-small">${epAvatar(title)}</span>
        <span class="mc-member-copy cg-wrap"><strong>${escapeHtml(title)}</strong><small>${escapeHtml(detail)}</small></span>${action}</li>`;
    }).join("")}</ul>`;
}

function groupInfo() {
  const chat = page.getChat();
  const modal = page.getModal();
  if (modal.adding) {
    return `<form data-cg-form="add" class="mc-modal-form cg-form"><h2>${icon("users")}Add students</h2>${picker()}
      <p class="mock-feedback" role="status"></p>
      <div class="mc-modal-actions"><button type="button" class="ep-button ep-button-secondary" data-cg-action="info">Back</button><button type="submit" class="ep-button ep-button-primary">Add</button></div></form>`;
  }
  const members = `<h3 class="mc-members-title">Members</h3><div id="mc-members">${memberRows()}</div>`;
  if (!chat.canManage) {
    return `<div class="mc-modal-form"><h2>${icon("users")}${escapeHtml(chat.other.name)}</h2>
      ${chat.other.photoUrl ? `<img class="cm-large-photo" src="${escapeHtml(chat.other.photoUrl)}" alt="">` : ""}
      ${chat.description ? `<p class="mc-community-about">${escapeHtml(chat.description)}</p>` : ""}
      <p class="tc-muted">${chat.isAdmin ? "You are a group admin. You can post, pin messages and delete any message. " : ""}Phone numbers and emails are never shown.</p>
      ${infoActions(chat)}
      ${members}
      <div class="mc-modal-actions">${chat.canLeave ? '<button type="button" class="ep-button ep-button-danger" data-cg-action="leave">Leave group</button>' : ""}<button type="button" class="ep-button ep-button-primary" data-mc-action="close-modal">Close</button></div></div>`;
  }
  return `<form data-cg-form="save" class="mc-modal-form"><h2>${icon("users")}Group info</h2>
      ${photoField(chat.other.photoUrl, chat)}
      ${infoActions(chat)}
      <label class="ep-field"><span>Name</span><input name="name" minlength="2" maxlength="60" required value="${escapeHtml(chat.other.name)}"></label>
      <label class="ep-field"><span>Description</span><textarea name="description" rows="2" maxlength="500">${escapeHtml(chat.description)}</textarea></label>
      ${postingField(chat.posting)}
      <p class="mock-feedback" role="status"></p>
      <div class="mc-modal-actions"><button type="button" class="ep-button ep-button-secondary" data-mc-action="close-modal">Close</button><button type="submit" class="ep-button ep-button-primary">Save</button></div>
      ${members}
      <div class="mc-modal-actions"><button type="button" class="ep-button ep-button-danger" data-cg-action="delete">Delete group</button>${chat.groupType === "student" ? "" : '<button type="button" class="ep-button ep-button-secondary" data-cg-action="add">Add students</button>'}</div></form>`;
}

export function classGroupModal(modal) {
  return modal.type === "new-group" ? newGroup() : groupInfo();
}

/* ---------- Chat list ---------- */

export function newGroupButton() {
  return `<button type="button" class="mc-icon-button" data-cg-action="new" aria-label="New group" title="New group">${icon("plus")}</button>`;
}

export function emptyGroups() {
  return '<p class="mc-empty-list">No groups yet. Make one for a class, its parents, or one student.<br><button type="button" class="ep-button ep-button-secondary cg-first" data-cg-action="new">New group</button></p>';
}

export function leftGroupRows(groups) {
  return `<ul class="mc-member-list cg-left">${groups.map((group) => `<li><span class="mc-avatar mc-avatar-group is-class is-small">${icon("users")}</span>
    <span class="mc-member-copy"><strong>${escapeHtml(group.name)}</strong><small>${escapeHtml(group.teacherName)}</small></span>
    <button type="button" class="ep-button ep-button-secondary" data-cg-rejoin="${escapeHtml(group.id)}" aria-label="Rejoin ${escapeHtml(group.name)}">Rejoin</button></li>`).join("")}</ul>`;
}

/* ---------- Actions ---------- */

async function loadOptions() {
  const modal = page.getModal();
  const options = await page.api("/api/class-groups/options");
  if (page.getModal() !== modal) return;
  // Keep what was typed while the students were loading.
  const name = document.querySelector('[data-cg-form="create"] [name="name"]');
  if (name) modal.name = name.value;
  modal.options = options;
  page.setModal(modal);
}

async function loadPeople() {
  const modal = page.getModal();
  const people = await page.api(groupPath("/members"));
  if (page.getModal() !== modal) return;
  modal.people = people;
  const list = document.querySelector("#mc-members");
  if (list) list.innerHTML = memberRows();
}

export async function openGroupInfo() {
  page.setModal({ type: "group-info", people: null });
  await loadPeople();
}

// Fills in a name from the batch or the student until the teacher types their own.
function suggestName() {
  const modal = page.getModal();
  const batch = modal.options?.batches.find((item) => item.id === modal.batch);
  const student = modal.options?.students.find((item) => modal.selected.has(item.id));
  const name = modal.groupType === "student" ? (student ? `${student.name} and parents` : "") : batch?.name || "";
  const input = document.querySelector('[data-cg-form="create"] [name="name"]');
  if (!input || modal.nameTouched) return;
  input.value = name.slice(0, 60);
}

const actions = {
  async new() {
    page.setModal({ type: "new-group", groupType: "class", posting: "teacher", name: "", q: "", batch: "", selected: new Set(), options: null });
    await loadOptions();
  },
  async add() {
    const { people } = page.getModal();
    if (!people) return;
    page.setModal({ type: "group-info", adding: true, groupType: page.getChat().groupType, q: "", batch: "", selected: new Set(), options: null, exclude: new Set(people.students.map((student) => student.id)) });
    await loadOptions();
  },
  info: openGroupInfo,
  async delete() {
    if (!window.confirm(`Delete "${page.getChat().other.name}" for everyone? This can't be undone.`)) return;
    page.toast((await send(groupPath(), "DELETE")).message);
    page.closeChat();
  },
  async leave() {
    const chat = page.getChat();
    const alone = chat.groupType === "parents" ? "" : " If you are the only parent in the group, your child leaves too.";
    if (!window.confirm(`Leave "${chat.other.name}"?${alone}`)) return;
    page.toast((await send(groupPath("/leave"), "POST")).message);
    page.closeChat();
  },
};

async function removeStudent(button) {
  const chat = page.getChat();
  const student = page.getModal().people.students.find((item) => item.id === Number(button.dataset.cgRemove));
  const question = chat.canManage ? `Remove ${student.name} and their parents from this group?` : `Take ${student.name} out of this group? The teacher can't add them back; only a parent can.`;
  if (!window.confirm(question)) return;
  button.disabled = true;
  page.toast((await send(groupPath(`/students/${student.id}`), "DELETE")).message);
  await page.refreshChat();
  page.refreshList();
  // A parent whose only child is out has left the group as well.
  if (page.getChat()) await loadPeople();
  else page.setModal(null);
}

document.addEventListener("click", async (event) => {
  const button = event.target.closest("[data-cg-action], [data-cg-remove], [data-cg-rejoin]");
  if (!button || !page) return;
  try {
    if (button.dataset.cgAction) await actions[button.dataset.cgAction]();
    else if (button.dataset.cgRemove) await removeStudent(button);
    else {
      button.disabled = true;
      const id = button.dataset.cgRejoin;
      page.toast((await send(`/api/class-groups/${encodeURIComponent(id)}/rejoin`, "POST")).message);
      page.setModal(null);
      await page.openChat(id);
    }
  } catch (error) {
    page.toast(error.message);
    button.disabled = false;
  }
});

document.addEventListener("input", (event) => {
  if (event.target.matches("[data-cg-search]")) {
    page.getModal().q = event.target.value;
    updatePicker();
  } else if (event.target.matches('[data-cg-form="create"] [name="name"]')) {
    page.getModal().nameTouched = Boolean(event.target.value.trim());
  }
});

document.addEventListener("change", (event) => {
  const { target } = event;
  if (target.matches('[data-cg-form="create"] [name="type"]')) {
    const modal = page.getModal();
    modal.groupType = target.value;
    const batch = document.querySelector("[data-cg-batch]");
    if (target.value === "student") {
      // Only one student stays chosen, so the batch no longer applies.
      modal.selected = new Set([...modal.selected].slice(0, 1));
      modal.batch = "";
      if (batch) batch.value = "";
    }
    if (!modal.postingTouched) target.form.posting.value = types.find(([value]) => value === target.value)[3];
    const batches = document.querySelector("[data-cg-batches]");
    if (batches) batches.hidden = target.value === "student";
    suggestName();
    updatePicker();
  } else if (target.matches('[data-cg-form="create"] [name="posting"]')) {
    page.getModal().postingTouched = true;
  } else if (target.matches("[data-cg-pick]")) {
    const modal = page.getModal();
    const id = Number(target.value);
    if (modal.groupType === "student") {
      modal.selected = new Set([id]);
      suggestName();
    } else if (target.checked) modal.selected.add(id);
    else modal.selected.delete(id);
    updatePicker({ rows: false });
  } else if (target.matches("[data-cg-batch]")) {
    const modal = page.getModal();
    const batch = modal.options.batches.find((item) => item.id === target.value);
    modal.batch = target.value;
    const available = new Set(modal.options.students.filter((student) => student.parents && !modal.exclude?.has(student.id)).map((student) => student.id));
    modal.selected = new Set((batch?.studentIds || []).filter((id) => available.has(id)));
    suggestName();
    updatePicker();
  }
});

document.addEventListener("submit", async (event) => {
  const form = event.target.closest("[data-cg-form]");
  if (!form) return;
  event.preventDefault();
  const submit = form.querySelector('button[type="submit"]');
  submit.disabled = true;
  const studentIds = [...(page.getModal().selected || [])];
  try {
    if (form.dataset.cgForm === "create") {
      if (!studentIds.length) throw new Error("Choose at least one student.");
      const result = await send("/api/class-groups", "POST", { type: form.type.value, name: form.name.value, posting: form.posting.value, studentIds });
      page.toast(result.message);
      page.setModal(null);
      await page.openChat(result.id);
    } else if (form.dataset.cgForm === "add") {
      if (!studentIds.length) throw new Error("Choose at least one student.");
      page.toast((await send(groupPath("/students"), "POST", { studentIds })).message);
      await page.refreshChat();
      await openGroupInfo();
    } else {
      page.toast((await send(groupPath(), "PATCH", { name: form.name.value, description: form.description.value, posting: form.posting.value })).message);
      page.setModal(null);
      await page.refreshChat({ keepComposer: false });
      page.refreshList();
    }
  } catch (error) {
    form.querySelector(".mock-feedback").textContent = error.message;
    submit.disabled = false;
  }
});

export function connectClassGroups(context) {
  page = context;
}
