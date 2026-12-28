// Communities in the Messages screen: the New community window, Community info, settings, members and photo.
// Server: community-routes.js. The Messages page (client/pages/messages.js) owns the window and the chat.
import { icon, escapeHtml } from "../utils.js";
import { epAvatar } from "./ui-kit.js";
import { joiningField } from "./community-groups.js";
import { infoActions } from "./chat-options.js";

const accountTypes = [["student", "Students"], ["parent", "Parents"], ["teacher", "Teachers"], ["tutor", "Tutors"]];
const roleNames = { student: "Student", parent: "Parent", teacher: "Teacher", tutor: "Tutor" };
const PHOTO_MAX_BYTES = 5 * 1048576;

let page = null; // { api, toast, getChat, getModal, setModal, openChat, refreshChat, refreshList, closeChat }

const plural = (count, one, many) => `${count} ${count === 1 ? one : many}`;
const communityPath = (path = "") => `/api/communities/${encodeURIComponent(page.getChat().id)}${path}`;
const send = (path, method, body = {}) => page.api(path, { method, body: JSON.stringify(body) });
const roleText = (person) => [person.role, person.secondaryRole].filter(Boolean).map((role) => roleNames[role] || role).join(" and ");

/* ---------- Parts shared by the windows ---------- */

// chat: the group it belongs to; left out for a new community.
export function photoField(url, chat = null) {
  const group = Boolean(chat?.classGroup || chat?.parentId);
  return `<div class="cm-photo" id="cm-photo">
      ${url ? `<img class="mc-avatar" src="${escapeHtml(url)}" alt="${group ? "Group" : "Community"} photo">` : `<span class="mc-avatar mc-avatar-group ${group ? "is-class" : ""}">${icon(group ? "users" : "megaphone")}</span>`}
      <span class="cm-photo-actions">
        <button type="button" class="ep-button ep-button-secondary" data-cm-action="pick-photo">${url ? "Change photo" : "Add photo"}</button>
        ${url ? '<button type="button" class="ep-button ep-button-secondary" data-cm-action="remove-photo">Remove</button>' : ""}
      </span>
      <input type="file" data-cm-photo accept="image/png,image/jpeg,image/webp" hidden aria-label="Photo">
    </div>`;
}

function settingsFields({ name = "", description = "", roles = [], posting = "admins", reactions = true, joining = "open", suggestions = true, parentId = null, isGeneral = false } = {}) {
  const place = parentId ? "group" : "community";
  return `<label class="ep-field"><span>Name</span><input name="name" required minlength="2" maxlength="60" value="${escapeHtml(name)}" placeholder="For example, Grade 6 families"></label>
      <label class="ep-field"><span>Description <em>(optional)</em></span><textarea name="description" rows="2" maxlength="500">${escapeHtml(description)}</textarea></label>
      ${parentId ? (isGeneral ? "" : joiningField(joining)) : `<fieldset class="cm-roles"><legend>Who joins automatically</legend>
        ${accountTypes.map(([value, label]) => `<label><input type="checkbox" name="roles" value="${value}" ${roles.includes(value) ? "checked" : ""}><span>${label}</span></label>`).join("")}
        <small>Includes new accounts. Leave all empty to choose people yourself.</small></fieldset>`}
      <label class="ep-field"><span>Who can send messages</span><select name="posting"><option value="admins">Only admins</option><option value="everyone" ${posting === "everyone" ? "selected" : ""}>Everyone in the ${place}</option></select></label>
      <p class="cm-note" data-cm-open-note ${posting === "everyone" ? "" : "hidden"}>${icon("shield")}<span>Members will see the name and messages of everyone who writes, including students.</span></p>
      <label class="mc-switch"><input type="checkbox" name="reactions" ${reactions ? "checked" : ""}><span><strong>Reactions</strong><small>Members can react to messages.</small></span></label>
      ${parentId ? "" : `<label class="mc-switch"><input type="checkbox" name="suggestions" ${suggestions ? "checked" : ""}><span><strong>Group suggestions</strong><small>Members can suggest groups. An admin approves them.</small></span></label>`}`;
}

function readSettings(form) {
  return {
    name: form.elements.name.value,
    description: form.elements.description.value,
    roles: [...form.querySelectorAll('[name="roles"]:checked')].map((input) => input.value),
    posting: form.elements.posting.value,
    reactions: form.elements.reactions.checked,
    ...(form.elements.suggestions ? { suggestions: form.elements.suggestions.checked } : {}),
    ...(form.elements.joining ? { joining: form.elements.joining.value } : {}),
  };
}

/* ---------- Choosing people ---------- */

function peopleRows() {
  const { found, more, selected, q } = page.getModal();
  if (!found) return '<p class="tc-muted">Loading people…</p>';
  if (!found.length) return `<p class="tc-muted">${q ? "No one matches your search." : "Everyone who can be added is already here."}</p>`;
  return `<ul class="mc-member-list">${found.map((person) => `<li><label class="cg-pick">
      <input type="checkbox" value="${person.id}" data-cm-pick ${selected.has(person.id) ? "checked" : ""}>
      <span class="mc-avatar is-small">${epAvatar(person.name)}</span>
      <span class="mc-member-copy"><strong>${escapeHtml(person.name)}</strong><small>${escapeHtml(roleText(person))} · ${escapeHtml(person.email)}</small></span>
    </label></li>`).join("")}</ul>${more ? '<p class="tc-muted">Search to find more people.</p>' : ""}`;
}

function chosenText() {
  const { selected } = page.getModal();
  return selected.size ? `${plural(selected.size, "person", "people")} chosen: ${[...selected.values()].map((person) => person.name).join(", ")}` : "No one chosen.";
}

function picker() {
  return `<div class="cg-picker">
      <label class="mc-search"><span class="sr-only">Search people</span>${icon("search")}<input type="search" data-cm-people-search placeholder="Search by name or email" maxlength="80" value="${escapeHtml(page.getModal().q)}"></label>
      <div class="cg-list" id="cm-people">${peopleRows()}</div>
      <p class="tc-muted cm-chosen" id="cm-chosen" role="status">${escapeHtml(chosenText())}</p>
    </div>`;
}

let peopleRequest = 0;
async function loadPeople() {
  const modal = page.getModal();
  const request = ++peopleRequest;
  const community = modal.type === "community" ? `&community=${encodeURIComponent(page.getChat().id)}` : "";
  const data = await page.api(`/api/communities/people?q=${encodeURIComponent(modal.q)}${community}`);
  if (page.getModal() !== modal || request !== peopleRequest) return;
  modal.found = data.people;
  modal.more = data.hasMore;
  const list = document.querySelector("#cm-people");
  if (list) list.innerHTML = peopleRows();
}

/* ---------- Members ---------- */

function memberRows() {
  const { members, hasMore } = page.getModal();
  if (!members) return '<p class="tc-muted">Loading members…</p>';
  if (!members.length) return '<p class="tc-muted">No members found.</p>';
  return `<ul class="mc-member-list">${members.map((member) => {
    const name = escapeHtml(member.name);
    const canBeAdmin = !member.removed && member.role !== "student";
    return `<li class="cm-member ${member.removed ? "is-removed" : ""}">
      <span class="mc-avatar is-small">${epAvatar(member.name)}</span>
      <span class="mc-member-copy"><strong>${name}${member.communityAdmin ? ' <span class="mc-pill">Community admin</span>' : ""}</strong><small>${member.isAdmin ? "Admin" : escapeHtml(roleText(member))} · ${escapeHtml(member.email)}</small></span>
      ${member.isAdmin ? "" : `<span class="cm-member-actions">
        ${canBeAdmin ? `<button type="button" class="ep-button ep-button-secondary" data-cm-member="${member.id}" data-cm-change="${member.communityAdmin ? "dismiss" : "admin"}" aria-label="${member.communityAdmin ? `Remove ${name} as admin` : `Make ${name} an admin`}">${member.communityAdmin ? "Remove as admin" : "Make admin"}</button>` : ""}
        ${page.getChat().isGeneral ? "" : `<button type="button" class="ep-button ep-button-secondary" data-cm-member="${member.id}" data-cm-change="${member.removed ? "restore" : "remove"}" aria-label="${member.removed ? `Add ${name} back` : `Remove ${name}`}">${member.removed ? "Add back" : "Remove"}</button>`}</span>`}
    </li>`;
  }).join("")}</ul>${hasMore ? '<button type="button" class="ep-button ep-button-secondary" data-cm-action="more-members">Show more</button>' : ""}`;
}

let membersRequest = 0;
async function loadMembers({ more = false } = {}) {
  const modal = page.getModal();
  const request = ++membersRequest;
  const data = await page.api(communityPath(`/members?q=${encodeURIComponent(modal.q)}&offset=${more ? modal.members.length : 0}`));
  if (page.getModal() !== modal || request !== membersRequest) return;
  modal.members = more ? [...modal.members, ...data.members] : data.members;
  modal.hasMore = data.hasMore;
  const list = document.querySelector("#mc-members");
  if (list) list.innerHTML = memberRows();
}

/* ---------- Windows ---------- */

function newCommunity() {
  return `<form data-cm-form="create" class="mc-modal-form"><h2>${icon("megaphone")}New community</h2>
      ${photoField("")}
      ${settingsFields()}
      <h3 class="mc-members-title">Add people <em>(optional)</em></h3>
      ${picker()}
      <p class="mock-feedback" role="status"></p>
      <div class="mc-modal-actions"><button type="button" class="ep-button ep-button-secondary" data-mc-action="close-modal">Cancel</button><button type="submit" class="ep-button ep-button-primary">Create community</button></div></form>`;
}

function communityInfo() {
  const chat = page.getChat();
  if (page.getModal().adding) {
    return `<form data-cm-form="add" class="mc-modal-form"><h2>${icon("users")}Add people</h2>${picker()}
      <p class="mock-feedback" role="status"></p>
      <div class="mc-modal-actions"><button type="button" class="ep-button ep-button-secondary" data-cm-action="info">Back</button><button type="submit" class="ep-button ep-button-primary">Add</button></div></form>`;
  }
  const count = plural(chat.memberCount, "member", "members");
  const place = chat.parentId ? "group" : "community";
  const heading = icon(chat.parentId ? "users" : "megaphone");
  if (!chat.canManage) {
    return `<div class="mc-modal-form"><h2>${heading}${escapeHtml(chat.other.name)}</h2>
      ${chat.parentId ? `<p class="tc-muted">Group in ${escapeHtml(chat.parentName)}</p>` : ""}
      ${chat.other.photoUrl ? `<img class="cm-large-photo" src="${escapeHtml(chat.other.photoUrl)}" alt="">` : ""}
      ${chat.description ? `<p class="mc-community-about">${escapeHtml(chat.description)}</p>` : ""}
      <p class="tc-muted">${escapeHtml(count)}. ${chat.isAdmin ? `You are an admin of this ${place}. You can post, pin messages and delete any message.` : chat.canSend ? "Everyone here can send messages." : "Only admins can send messages."} The member list is not shown.</p>
      ${infoActions(chat)}
      <div class="mc-modal-actions">${chat.canLeave ? `<button type="button" class="ep-button ep-button-danger" data-ck-action="leave">Leave ${place}</button>` : ""}<button type="button" class="ep-button ep-button-primary" data-mc-action="close-modal">Close</button></div></div>`;
  }
  return `<form data-cm-form="save" class="mc-modal-form"><h2>${heading}${chat.parentId ? "Group" : "Community"} info</h2>
      ${photoField(chat.other.photoUrl, chat)}
      <p class="tc-muted">${escapeHtml(chat.audienceLabel)} · ${escapeHtml(count)} · Created ${escapeHtml(new Date(chat.createdAt).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" }))}</p>
      ${infoActions(chat)}
      ${settingsFields({ ...chat, name: chat.other.name })}
      <p class="mock-feedback" role="status"></p>
      <div class="mc-modal-actions"><button type="button" class="ep-button ep-button-secondary" data-mc-action="close-modal">Close</button><button type="submit" class="ep-button ep-button-primary">Save</button></div>
      <div class="cm-members-head"><h3 class="mc-members-title">Members</h3>${chat.isGeneral ? "" : '<button type="button" class="ep-button ep-button-secondary" data-cm-action="add">Add people</button>'}</div>
      <label class="mc-search"><span class="sr-only">Search members</span>${icon("search")}<input type="search" data-cm-member-search placeholder="Search by name or email" maxlength="80" value="${escapeHtml(page.getModal().q)}"></label>
      <div id="mc-members">${memberRows()}</div>
      <div class="mc-modal-actions">${chat.parentId && !chat.isGeneral ? '<button type="button" class="ep-button ep-button-secondary" data-ck-action="unlink">Take out of community</button>' : ""}<button type="button" class="ep-button ep-button-danger" data-cm-action="delete">Delete ${place}</button></div></form>`;
}

export function communityModal(modal) {
  return modal.type === "new-community" ? newCommunity() : communityInfo();
}

export function newCommunityButton() {
  return `<button type="button" class="mc-icon-button" data-cm-action="new" aria-label="New community" title="New community">${icon("plus")}</button>`;
}

export function emptyCommunities() {
  return '<p class="mc-empty-list">No communities yet.<br><button type="button" class="ep-button ep-button-secondary cg-first" data-cm-action="new">New community</button></p>';
}

export async function openCommunityInfo() {
  page.setModal({ type: "community", q: "", members: null, hasMore: false });
  if (page.getChat().canManage) await loadMembers();
}

/* ---------- Actions ---------- */

function showPhoto(url) {
  const field = document.querySelector("#cm-photo");
  if (field) field.outerHTML = photoField(url, page.getModal().type === "new-community" ? null : page.getChat());
}

function uploadPhoto(id, file) {
  return page.api(`/api/chats/${encodeURIComponent(id)}/photo`, {
    method: "POST", body: file, headers: { "Content-Type": "application/octet-stream", "x-original-name": encodeURIComponent(file.name) },
  });
}

function dropPreview(modal) {
  if (modal.previewUrl) URL.revokeObjectURL(modal.previewUrl);
  modal.photo = null;
  modal.previewUrl = "";
}

async function choosePhoto(file) {
  const modal = page.getModal();
  if (file.size > PHOTO_MAX_BYTES) throw new Error("This photo is too large. The limit is 5 MB.");
  if (modal.type === "new-community") {
    dropPreview(modal);
    modal.photo = file;
    modal.previewUrl = URL.createObjectURL(file);
    showPhoto(modal.previewUrl);
    return;
  }
  const result = await uploadPhoto(page.getChat().id, file);
  showPhoto(result.photoUrl);
  page.toast(result.message);
  await page.refreshChat();
  page.refreshList();
}

const actions = {
  async new() {
    page.setModal({ type: "new-community", q: "", found: null, more: false, selected: new Map(), photo: null, previewUrl: "" });
    await loadPeople();
  },
  info: openCommunityInfo,
  async add() {
    page.setModal({ type: "community", adding: true, q: "", found: null, more: false, selected: new Map() });
    await loadPeople();
  },
  "more-members": () => loadMembers({ more: true }),
  "pick-photo": () => document.querySelector("[data-cm-photo]").click(),
  async "remove-photo"() {
    const modal = page.getModal();
    if (modal.type === "new-community") {
      dropPreview(modal);
      showPhoto("");
      return;
    }
    page.toast((await send(`/api/chats/${encodeURIComponent(page.getChat().id)}/photo`, "DELETE")).message);
    showPhoto("");
    await page.refreshChat();
    page.refreshList();
  },
  async delete() {
    const chat = page.getChat();
    if (!window.confirm(`Delete "${chat.other.name}" for all ${plural(chat.memberCount, "member", "members")}? Its messages${chat.parentId ? "" : " and groups"} disappear for everyone. This can't be undone.`)) return;
    page.toast((await send(communityPath(), "DELETE")).message);
    page.closeChat();
  },
};

async function changeMember(button) {
  const modal = page.getModal();
  const member = modal.members.find((item) => item.id === Number(button.dataset.cmMember));
  const change = button.dataset.cmChange;
  const questions = {
    remove: `Remove ${member.name} from this ${page.getChat().parentId ? "group" : "community and its groups"}? They won't see its messages.`,
    admin: `Make ${member.name} an admin here? They can post, pin messages and delete any message here.`,
  };
  if (questions[change] && !window.confirm(questions[change])) return;
  button.disabled = true;
  const body = { remove: { removed: true }, restore: { removed: false }, admin: { admin: true }, dismiss: { admin: false } }[change];
  const result = await send(communityPath(`/members/${member.id}`), "PATCH", body);
  if ("removed" in body) {
    member.removed = body.removed;
    if (body.removed) member.communityAdmin = false;
  } else member.communityAdmin = body.admin;
  page.toast(result.message);
  const list = document.querySelector("#mc-members");
  if (list) list.innerHTML = memberRows();
  await page.refreshChat();
}

document.addEventListener("click", async (event) => {
  const button = event.target.closest("[data-cm-action], [data-cm-member]");
  if (!button || !page) return;
  try {
    if (button.dataset.cmAction) await actions[button.dataset.cmAction]();
    else await changeMember(button);
  } catch (error) {
    page.toast(error.message);
    button.disabled = false;
  }
});

document.addEventListener("change", async (event) => {
  const { target } = event;
  if (target.matches("[data-cm-pick]")) {
    const modal = page.getModal();
    const id = Number(target.value);
    if (target.checked) modal.selected.set(id, modal.found.find((person) => person.id === id));
    else modal.selected.delete(id);
    document.querySelector("#cm-chosen").textContent = chosenText();
  } else if (target.matches('[data-cm-form] [name="posting"]')) {
    target.form.querySelector("[data-cm-open-note]").hidden = target.value !== "everyone";
  } else if (target.matches("[data-cm-photo]") && target.files?.[0]) {
    try {
      await choosePhoto(target.files[0]);
    } catch (error) {
      page.toast(error.message);
      target.value = "";
    }
  }
});

let searchTimer = null;
document.addEventListener("input", (event) => {
  const people = event.target.matches("[data-cm-people-search]");
  if (!people && !event.target.matches("[data-cm-member-search]")) return;
  page.getModal().q = event.target.value.trim();
  clearTimeout(searchTimer);
  searchTimer = setTimeout(() => void (people ? loadPeople() : loadMembers()).catch((error) => page.toast(error.message)), 250);
});

// Enter in a search box searches; it must not save or create.
document.addEventListener("keydown", (event) => {
  if (event.key === "Enter" && event.target.matches?.("[data-cm-people-search], [data-cm-member-search]")) event.preventDefault();
});

document.addEventListener("submit", async (event) => {
  const form = event.target.closest("[data-cm-form]");
  if (!form) return;
  event.preventDefault();
  const submit = form.querySelector('button[type="submit"]');
  const modal = page.getModal();
  const people = [...(modal.selected?.keys() || [])];
  submit.disabled = true;
  form.querySelector(".mock-feedback").textContent = "";
  try {
    if (form.dataset.cmForm === "create") {
      const settings = readSettings(form);
      if (!settings.roles.length && !people.length) throw new Error("Choose who joins automatically, or add at least one person.");
      const result = await send("/api/communities", "POST", { ...settings, people });
      let { message } = result;
      if (modal.photo) {
        // The community exists by now, so a photo problem must not look like a failed creation.
        try {
          await uploadPhoto(result.id, modal.photo);
        } catch (error) {
          message = `Community created, but the photo was not saved. ${error.message}`;
        }
        dropPreview(modal);
      }
      page.toast(message);
      page.setModal(null);
      await page.openChat(result.id);
    } else if (form.dataset.cmForm === "add") {
      if (!people.length) throw new Error("Choose at least one person.");
      page.toast((await send(communityPath("/members"), "POST", { people })).message);
      await page.refreshChat();
      await openCommunityInfo();
    } else {
      page.toast((await send(communityPath(), "PATCH", readSettings(form))).message);
      page.setModal(null);
      await page.refreshChat({ keepComposer: false });
      page.refreshList();
    }
  } catch (error) {
    form.querySelector(".mock-feedback").textContent = error.message;
    submit.disabled = false;
  }
});

export function connectCommunities(context) {
  page = context;
}
