// Groups inside a community, in the Messages screen: the Groups window (join, ask to join, suggest,
// create, link), requests to join, and leaving or coming back.
// Server: community-group-routes.js. The Messages page (client/pages/messages.js) owns the window and the chat.
import { icon, escapeHtml } from "../utils.js";
import { openRequests } from "./chat-invites.js";

let page = null; // same context as community-admin.js
const plural = (count, one, many) => `${count} ${count === 1 ? one : many}`;
const path = (id, rest = "") => `/api/communities/${encodeURIComponent(id)}${rest}`;
const send = (url, method, body = {}) => page.api(url, { method, body: JSON.stringify(body) });

/* ---------- Windows ---------- */

function groupAvatar(group) {
  return group.hasPhoto && group.joined
    ? `<img class="mc-avatar is-small" src="/api/chats/${encodeURIComponent(group.id)}/photo" alt="">`
    : `<span class="mc-avatar mc-avatar-group is-class is-small">${icon(group.isGeneral ? "message" : "users")}</span>`;
}

function groupRow(group, isAdmin) {
  const name = escapeHtml(group.name);
  const id = escapeHtml(group.id);
  const canAnswer = group.requests > 0;
  let action = `<button type="button" class="ep-button ep-button-secondary" data-ck-join="${id}" aria-label="Join ${name}">Join</button>`;
  if (group.joined) action = `<button type="button" class="ep-button ep-button-secondary" data-ck-open="${id}" aria-label="Open ${name}">Open</button>`;
  else if (group.requested) action = `<button type="button" class="ep-button ep-button-secondary" data-ck-cancel="${id}" aria-label="Cancel request to join ${name}">Cancel request</button>`;
  else if (group.joining === "approval" && !isAdmin) action = `<button type="button" class="ep-button ep-button-secondary" data-ck-join="${id}" aria-label="Ask to join ${name}">Ask to join</button>`;
  return `<li class="cm-member">${groupAvatar(group)}
      <span class="mc-member-copy cg-wrap"><strong>${name}</strong><small>${escapeHtml([group.isGeneral ? "Everyone in the community" : "", plural(group.members, "member", "members"), group.description].filter(Boolean).join(" · "))}</small></span>
      <span class="cm-member-actions">${canAnswer ? `<button type="button" class="ep-button ep-button-primary" data-ck-requests="${id}">${plural(group.requests, "request", "requests")}</button>` : ""}${action}</span></li>`;
}

function groupsWindow({ data }) {
  const chat = page.getChat();
  const body = !data ? '<p class="tc-muted">Loading groups…</p>' : `
      ${data.groups.length ? `<ul class="mc-member-list">${data.groups.map((group) => groupRow(group, data.isAdmin)).join("")}</ul>` : `<p class="tc-muted">No groups yet.${data.isAdmin ? " Add one for a topic, a class or an event." : ""}</p>`}
      ${data.suggestions.length ? `<h3 class="mc-members-title">${data.isAdmin ? "Suggested by members" : "Your suggestions"}</h3>
        <ul class="mc-member-list">${data.suggestions.map((item) => `<li class="cm-member"><span class="mc-member-copy cg-wrap"><strong>${escapeHtml(item.name)}</strong><small>${escapeHtml([data.isAdmin ? item.userName : "Waiting for an admin", item.description].filter(Boolean).join(" · "))}</small></span>
          <span class="cm-member-actions">${data.isAdmin ? `<button type="button" class="ep-button ep-button-secondary" data-ck-answer="${escapeHtml(item.id)}" data-approve="false">Decline</button><button type="button" class="ep-button ep-button-primary" data-ck-answer="${escapeHtml(item.id)}" data-approve="true">Approve</button>` : `<button type="button" class="ep-button ep-button-secondary" data-ck-answer="${escapeHtml(item.id)}" data-approve="false">Withdraw</button>`}</span></li>`).join("")}</ul>` : ""}
      ${data.linkable.length ? `<div class="ck-link"><label class="ep-field"><span>Add an existing community as a group</span><select data-ck-link-choice><option value="">Choose a community</option>${data.linkable.map((item) => `<option value="${escapeHtml(item.id)}">${escapeHtml(item.name)}</option>`).join("")}</select></label><button type="button" class="ep-button ep-button-secondary" data-ck-action="link">Add</button></div>` : ""}`;
  return `<div class="mc-modal-form"><h2>${icon("users")}Groups in ${escapeHtml(chat.other.name)}</h2>${body}
      <div class="mc-modal-actions"><button type="button" class="ep-button ep-button-secondary" data-mc-action="close-modal">Close</button>
        ${data?.isAdmin ? '<button type="button" class="ep-button ep-button-primary" data-ck-action="new">New group</button>' : data?.canSuggest ? '<button type="button" class="ep-button ep-button-primary" data-ck-action="new">Suggest a group</button>' : ""}</div></div>`;
}

export function joiningField(value) {
  return `<label class="ep-field"><span>How people join</span><select name="joining"><option value="open">Anyone in the community can join</option><option value="approval" ${value === "approval" ? "selected" : ""}>An admin approves each person</option></select></label>`;
}

function newGroupWindow({ isAdmin, hasGeneral }) {
  return `<form data-ck-form="new" class="mc-modal-form"><h2>${icon("users")}${isAdmin ? "New group" : "Suggest a group"}</h2>
      ${isAdmin ? "" : '<p class="tc-muted">An admin decides whether to open it. You\'ll get a notification.</p>'}
      <label class="ep-field"><span>Name</span><input name="name" required minlength="2" maxlength="60" placeholder="For example, School trips"></label>
      <label class="ep-field"><span>Description <em>(optional)</em></span><textarea name="description" rows="2" maxlength="500"></textarea></label>
      ${isAdmin ? `${hasGeneral ? "" : '<label class="mc-switch"><input type="checkbox" name="general"><span><strong>General chat</strong><small>Everyone in the community is added, now and later.</small></span></label>'}
      <div data-ck-joining>${joiningField("open")}</div>
      <label class="ep-field"><span>Who can send messages</span><select name="posting"><option value="everyone">Everyone in the group</option><option value="admins">Only admins</option></select></label>
      <p class="cm-note">${icon("shield")}<span>Members see the name and messages of everyone who writes, including students.</span></p>` : ""}
      <p class="mock-feedback" role="status"></p>
      <div class="mc-modal-actions"><button type="button" class="ep-button ep-button-secondary" data-ck-action="groups">Back</button><button type="submit" class="ep-button ep-button-primary">${isAdmin ? "Create group" : "Send suggestion"}</button></div></form>`;
}

export const communityGroupModals = {
  "community-groups": groupsWindow,
  "community-new-group": newGroupWindow,
};

/* ---------- Chat list ---------- */

export function leftCommunityRows(items) {
  return `<ul class="mc-member-list cg-left">${items.map((item) => `<li><span class="mc-avatar mc-avatar-group is-small">${icon(item.parentName ? "users" : "megaphone")}</span>
    <span class="mc-member-copy"><strong>${escapeHtml(item.name)}</strong><small>${escapeHtml(item.parentName ? `Group in ${item.parentName}` : "Community")}</small></span>
    <button type="button" class="ep-button ep-button-secondary" data-ck-rejoin="${escapeHtml(item.id)}" aria-label="Rejoin ${escapeHtml(item.name)}">Rejoin</button></li>`).join("")}</ul>`;
}

// Puts each group straight under its community.
export function nestCommunities(chats) {
  const ids = new Set(chats.map((chat) => chat.id));
  const top = chats.filter((chat) => !ids.has(chat.parentId));
  return top.flatMap((chat) => [chat, ...chats.filter((item) => item.parentId === chat.id)
    .sort((a, b) => Number(b.isGeneral) - Number(a.isGeneral)).map((item) => ({ ...item, nested: true }))]);
}

/* ---------- Actions ---------- */

async function openGroups() {
  const modal = { type: "community-groups", data: null };
  page.setModal(modal);
  const data = await page.api(path(page.getChat().id, "/groups"));
  if (page.getModal() !== modal) return;
  modal.data = data;
  page.setModal(modal);
}

export const communityGroupActions = {
  groups: openGroups,
  new() {
    const { data } = page.getModal();
    page.setModal({ type: "community-new-group", isAdmin: data.isAdmin, hasGeneral: data.groups.some((group) => group.isGeneral) });
  },
  async link() {
    const groupId = document.querySelector("[data-ck-link-choice]").value;
    if (!groupId) throw new Error("Choose a community first.");
    if (!window.confirm("Add this community as a group? All its members will join this community too.")) return;
    page.toast((await send(path(page.getChat().id, "/link"), "POST", { groupId })).message);
    page.refreshList();
    await openGroups();
  },
  async unlink() {
    const chat = page.getChat();
    if (!window.confirm(`Take "${chat.other.name}" out of ${chat.parentName}? It carries on as a separate community with the same members.`)) return;
    page.toast((await send(path(chat.id, "/unlink"), "POST")).message);
    page.setModal(null);
    await page.refreshChat();
    page.refreshList();
  },
  async leave() {
    const chat = page.getChat();
    if (!window.confirm(`Leave "${chat.other.name}"?${chat.parentId ? "" : " You also leave its groups."}`)) return;
    page.toast((await send(path(chat.id, "/leave"), "POST")).message);
    page.closeChat();
  },
};

async function run(button) {
  const { ckAction, ckJoin, ckCancel, ckOpen, ckRequests, ckAnswer, ckRejoin, approve } = button.dataset;
  if (ckAction) return communityGroupActions[ckAction]();
  if (ckRequests) return openRequests({ id: ckRequests, name: page.getModal().data.groups.find((item) => item.id === ckRequests).name, back: true });
  button.disabled = true;
  if (ckOpen) {
    page.setModal(null);
    return page.openChat(ckOpen);
  }
  if (ckRejoin) {
    page.toast((await send(path(ckRejoin, "/rejoin"), "POST")).message);
    return page.openChat(ckRejoin);
  }
  const result = ckJoin ? await send(path(ckJoin, "/join"), "POST")
    : ckCancel ? await send(path(ckCancel, "/join"), "DELETE")
      : await send(path(page.getChat().id, `/suggestions/${encodeURIComponent(ckAnswer)}`), "POST", { approve: approve === "true" });
  page.toast(result.message);
  page.refreshList();
  if (ckJoin && result.joined) {
    page.setModal(null);
    return page.openChat(ckJoin);
  }
  return openGroups();
}

document.addEventListener("click", async (event) => {
  const button = event.target.closest("[data-ck-action], [data-ck-join], [data-ck-cancel], [data-ck-open], [data-ck-requests], [data-ck-answer], [data-ck-rejoin]");
  if (!button || !page) return;
  try {
    await run(button);
  } catch (error) {
    page.toast(error.message);
    button.disabled = false;
  }
});

document.addEventListener("change", (event) => {
  // Everyone is in the general chat, so there is nothing to choose about joining.
  if (event.target.matches('[data-ck-form] [name="general"]')) event.target.form.querySelector("[data-ck-joining]").hidden = event.target.checked;
});

document.addEventListener("submit", async (event) => {
  const form = event.target.closest("[data-ck-form]");
  if (!form) return;
  event.preventDefault();
  const submit = form.querySelector('button[type="submit"]');
  const { elements } = form;
  submit.disabled = true;
  form.querySelector(".mock-feedback").textContent = "";
  try {
    const result = await send(path(page.getChat().id, "/groups"), "POST", {
      name: elements.name.value,
      description: elements.description.value,
      ...(elements.posting ? { posting: elements.posting.value, joining: elements.joining.value, general: Boolean(elements.general?.checked) } : {}),
    });
    page.toast(result.message);
    page.refreshList();
    if (result.id) {
      page.setModal(null);
      await page.openChat(result.id);
    } else await openGroups();
  } catch (error) {
    form.querySelector(".mock-feedback").textContent = error.message;
    submit.disabled = false;
  }
});

export function connectCommunityGroups(context) {
  page = context;
}
