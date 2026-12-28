// Group permissions, labels, group admins, copying and handing over a group; pinning, forwarding,
// any-emoji reactions and who reacted; the emoji picker in the message box.
// Server: chat-options-routes.js and class-group-routes.js. The Messages page (client/pages/messages.js) owns the window and the chat.
import { icon, escapeHtml, hasWords } from "../utils.js";
import { epAvatar } from "./ui-kit.js";
import { emojiPicker } from "./emoji.js";
import { stickerPicker } from "./stickers.js";
import { currentApiUser } from "../session.js";
import { photoField } from "./community-admin.js";

let page = null; // same context as community-admin.js
const forwardKinds = new Set(["text", "image", "video", "document", "voice", "sticker"]);
const MANY_FORWARDS = 5;
const send = (url, method, body = {}) => page.api(url, { method, body: JSON.stringify(body) });
const chatPath = (rest) => `/api/chats/${encodeURIComponent(page.getChat().id)}${rest}`;
const ownPath = (rest) => `/api/${page.getChat().classGroup ? "class-groups" : "communities"}/${encodeURIComponent(page.getChat().id)}${rest}`;
const messagePath = (id, rest) => `/api/chat-messages/${encodeURIComponent(id)}${rest}`;
const back = '<button type="button" class="ep-button ep-button-secondary" data-co-action="info">Back</button>';
const cancel = '<button type="button" class="ep-button ep-button-secondary" data-mc-action="close-modal">Cancel</button>';
const saveButton = (label) => `<button type="submit" class="ep-button ep-button-primary">${label}</button>`;

/* ---------- Buttons in the info windows ---------- */

export function infoActions(chat) {
  const own = chat.classGroup;
  const items = [
    chat.canSetOptions && ["options", "settings", "Permissions"],
    chat.canEditInfo && !chat.canManage && ["details", "pencil", "Edit details"],
    chat.canShareInvite && chat.canInvite && ["invite", "user-plus", "Invite link"],
    own && chat.canManage && chat.groupType !== "none" && ["admins", "shield", "Group admins"],
    ["tag", "tag", "My label"],
    chat.canManage && !chat.isGeneral && ["copy", "layers", `Copy ${own || chat.parentId ? "group" : "community"}`],
    own && chat.canManage && ["owner", "logout", "Hand over"],
  ].filter(Boolean);
  return `<div class="co-actions">${items.map(([action, mark, label]) => `<button type="button" data-co-action="${action}">${icon(mark)}${label}</button>`).join("")}</div>`;
}

/* ---------- Windows for a group ---------- */

const select = (name, label, choices, value, note = "") => `<label class="ep-field"><span>${label}</span><select name="${name}">${choices.map(([key, text]) => `<option value="${key}" ${String(key) === String(value) ? "selected" : ""}>${text}</option>`).join("")}</select>${note ? `<small class="tc-muted">${note}</small>` : ""}</label>`;
const toggle = (name, label, note, on) => `<label class="mc-switch"><input type="checkbox" name="${name}" ${on ? "checked" : ""}><span><strong>${label}</strong><small>${note}</small></span></label>`;

function optionsWindow() {
  const chat = page.getChat();
  const { options } = chat;
  const own = chat.classGroup;
  return `<form data-co-form="options" class="mc-modal-form"><h2>${icon("settings")}Permissions</h2>
      ${toggle("replies", "Members can reply", `Even when only ${own ? "you" : "admins"} can send messages, members can answer one with Reply.`, options.replies)}
      ${toggle("sharing", "Forward and download", "Members can forward messages and download photos and videos. Screenshots can't be stopped.", options.sharing)}
      ${select("editInfo", "Who can change the name, photo and description", [["managers", own ? "Only me" : "Only platform admins"], ["admins", own ? "Group admins too" : "Community admins too"], ["adults", "Everyone except students"]], options.editInfo)}
      ${select("inviting", "Who can share the invite link", [["admins", "Only admins"], ["adults", "Everyone except students"]], options.inviting)}
      ${select("history", "Earlier messages new members can see", [[0, "None"], [25, "Last 25"], [50, "Last 50"], [100, "Last 100"], [-1, "All"]], options.history)}
      ${select("disappear", "Disappearing messages", [[0, "Off"], [24, "After 24 hours"], [168, "After 7 days"], [2160, "After 90 days"]], options.disappear, "For new messages. The EduPilot safety team can still review them if something is reported.")}
      <p class="mock-feedback" role="status"></p><div class="mc-modal-actions">${back}${saveButton("Save")}</div></form>`;
}

function detailsWindow() {
  const chat = page.getChat();
  return `<form data-co-form="details" class="mc-modal-form"><h2>${icon("pencil")}Edit details</h2>${photoField(chat.other.photoUrl, chat)}
      <label class="ep-field"><span>Name</span><input name="name" required minlength="2" maxlength="60" value="${escapeHtml(chat.other.name)}"></label>
      <label class="ep-field"><span>Description <em>(optional)</em></span><textarea name="description" rows="3" maxlength="500">${escapeHtml(chat.description)}</textarea></label>
      <p class="mock-feedback" role="status"></p><div class="mc-modal-actions">${back}${saveButton("Save")}</div></form>`;
}

function tagWindow() {
  const chat = page.getChat();
  return `<form data-co-form="tag" class="mc-modal-form"><h2>${icon("tag")}My label in this chat</h2>
      <label class="ep-field"><span>Label</span><input name="tag" maxlength="30" value="${escapeHtml(chat.tag)}" placeholder="For example, Class parent"></label>
      <p class="tc-muted">It shows beside your name on your messages here. Leave it empty to remove it.</p>
      <p class="mock-feedback" role="status"></p><div class="mc-modal-actions">${back}${saveButton("Save")}</div></form>`;
}

function copyWindow() {
  const chat = page.getChat();
  const own = chat.classGroup || chat.parentId;
  return `<form data-co-form="copy" class="mc-modal-form"><h2>${icon("layers")}Copy ${own ? "group" : "community"}</h2>
      <label class="ep-field"><span>Name of the new ${own ? "group" : "community"}</span><input name="name" required minlength="2" maxlength="60" value="${escapeHtml(`${chat.other.name.slice(0, 55)} 2`)}"></label>
      <p class="tc-muted">It gets the same people and settings. Messages${own ? "" : " and groups"} are not copied.</p>
      <p class="mock-feedback" role="status"></p><div class="mc-modal-actions">${back}${saveButton("Copy")}</div></form>`;
}

function peopleWindow({ kind, people }) {
  const admins = kind === "admins";
  const rows = !people ? '<p class="tc-muted">Loading…</p>' : people.length ? `<ul class="mc-member-list">${people.map((person) => `<li><span class="mc-avatar is-small">${epAvatar(person.name)}</span>
      <span class="mc-member-copy"><strong>${escapeHtml(person.name)}${person.admin ? ' <span class="mc-pill">Group admin</span>' : ""}</strong>${person.children ? `<small>Parent of ${escapeHtml(person.children)}</small>` : ""}</span>
      <button type="button" class="ep-button ep-button-secondary" data-co-${admins ? "admin" : "owner"}="${person.id}" aria-label="${admins ? (person.admin ? "Remove as admin" : "Make admin") : "Hand over to"} ${escapeHtml(person.name)}">${admins ? (person.admin ? "Remove as admin" : "Make admin") : "Hand over"}</button></li>`).join("")}</ul>`
    : `<p class="tc-muted">${admins ? "There are no parents in this group." : "No other teacher teaches every student in this group. Handing over is only possible to a teacher the students are already connected to."}</p>`;
  return `<div class="mc-modal-form"><h2>${icon(admins ? "shield" : "logout")}${admins ? "Group admins" : "Hand over group"}</h2>
      <p class="tc-muted">${admins ? "Group admins can post, pin messages and delete any message. They can't add or remove students. Students can't be admins." : "The new teacher runs the group and you leave it."}</p>${rows}<div class="mc-modal-actions">${back}</div></div>`;
}

/* ---------- Windows for a message ---------- */

function pinWindow({ message }) {
  return `<form data-co-form="pin" class="mc-modal-form"><h2>📌 Pin message</h2><input type="hidden" name="id" value="${escapeHtml(message.id)}">
      ${select("hours", "Keep it pinned for", [[24, "24 hours"], [168, "7 days"], [720, "30 days"], [0, "Until I unpin it"]], 168)}
      <p class="tc-muted">It shows at the top for everyone. Up to 3 messages can be pinned.</p>
      <p class="mock-feedback" role="status"></p><div class="mc-modal-actions">${cancel}${saveButton("Pin")}</div></form>`;
}

function forwardChats() {
  const list = page.getList() || {};
  return [...(list.chats || []).filter((chat) => chat.status === "accepted"), ...(list.groups || []).filter((chat) => chat.canSend), ...(list.communities || []).filter((chat) => chat.canSend)];
}

function forwardRows({ q, chosen }) {
  const found = forwardChats().filter((chat) => hasWords(chat.other.name, q));
  return found.length ? `<ul class="mc-member-list">${found.map((chat) => `<li><label class="cg-pick"><input type="checkbox" value="${escapeHtml(chat.id)}" data-co-chat ${chosen.has(chat.id) ? "checked" : ""}>
      <span class="mc-avatar is-small">${epAvatar(chat.other.name)}</span><span class="mc-member-copy"><strong>${escapeHtml(chat.other.name)}</strong><small>${escapeHtml(chat.group ? (chat.classGroup ? "Group" : chat.parentId ? "Community group" : `Community${chat.audienceLabel ? ` · ${chat.audienceLabel}` : ""}`) : "")}</small></span></label></li>`).join("")}</ul>` : '<p class="tc-muted">No chats found.</p>';
}

function forwardWindow(modal) {
  const one = (modal.message.meta?.forwarded || 0) >= MANY_FORWARDS;
  return `<form data-co-form="forward" class="mc-modal-form"><h2>${icon("send")}Forward to</h2>
      ${one ? '<p class="tc-muted">This message was forwarded many times. You can send it to one chat at a time.</p>' : ""}
      <label class="mc-search"><span class="sr-only">Search chats</span>${icon("search")}<input type="search" data-co-search placeholder="Search chats" maxlength="80"></label>
      <div class="cg-list" id="co-chats">${forwardRows(modal)}</div>
      <p class="mock-feedback" role="status"></p><div class="mc-modal-actions">${cancel}${saveButton("Forward")}</div></form>`;
}

function reactWindow({ message }) {
  return `<div class="mc-modal-form" data-co-message="${escapeHtml(message.id)}"><h2>React</h2>${emojiPicker("data-co-react")}<div class="mc-modal-actions">${cancel}</div></div>`;
}

function reactionsWindow({ reactions }) {
  return `<div class="mc-modal-form"><h2>Reactions</h2>${!reactions ? '<p class="tc-muted">Loading…</p>' : `<ul class="mc-member-list cl-scroll">${reactions.map((item) => `<li><span class="mc-avatar is-small">${epAvatar(item.name)}</span><span class="mc-member-copy"><strong>${escapeHtml(item.name)}</strong></span><span class="co-emoji">${escapeHtml(item.emoji)}</span></li>`).join("")}</ul>`}
      <div class="mc-modal-actions"><button type="button" class="ep-button ep-button-primary" data-mc-action="close-modal">Close</button></div></div>`;
}

export const optionModals = {
  "co-options": optionsWindow, "co-details": detailsWindow, "co-tag": tagWindow, "co-copy": copyWindow, "co-people": peopleWindow,
  "co-pin": pinWindow, "co-forward": forwardWindow, "co-react": reactWindow, "co-reactions": reactionsWindow,
};

/* ---------- Parts of a message ---------- */

// To someone this person already has a chat with, or to the teacher of their own group.
function canReplyPrivately(chat, message) {
  if (!chat.group || message.mine) return false;
  const toTeacher = chat.classGroup && chat.teacherId === message.senderId && ["parent", "student"].includes(currentApiUser()?.role);
  return toTeacher || (page.getList()?.chats || []).some((item) => item.other.id === message.senderId && item.status === "accepted");
}

export function optionMenuItems(message) {
  const chat = page.getChat();
  const id = escapeHtml(message.id);
  const pinned = chat.pins.some((item) => item.id === message.id);
  return [
    canReplyPrivately(chat, message) ? `<button type="button" data-co-private="${id}">${icon("message")}Reply privately</button>` : "",
    chat.canShare && forwardKinds.has(message.kind) ? `<button type="button" data-co-forward="${id}">${icon("send")}Forward</button>` : "",
    chat.canPin ? `<button type="button" data-co-${pinned ? "unpin" : "pin"}="${id}">📌 ${pinned ? "Unpin" : "Pin for everyone"}</button>` : "",
    message.reactions?.length && (!chat.group || chat.classGroup || chat.isAdmin) ? `<button type="button" data-co-reactions="${id}">🙂 Reactions</button>` : "",
    chat.isAdmin && message.senderTag && !message.mine ? `<button type="button" data-co-untag="${id}">${icon("tag")}Remove label</button>` : "",
  ];
}

export function moreReactions(message) {
  return `<button type="button" data-co-more="${escapeHtml(message.id)}" aria-label="More reactions">+</button>`;
}

export function forwardedLabel(message) {
  const times = message.meta?.forwarded;
  return times ? `<span class="mc-forwarded">${icon("arrow")}${times >= MANY_FORWARDS ? "Forwarded many times" : "Forwarded"}</span>` : "";
}

export function pinnedBanners(chat) {
  return chat.pins.map((item) => `<button type="button" class="mc-banner mc-pinned" data-mc-jump="${escapeHtml(item.id)}"><span aria-hidden="true">📌</span><span>${escapeHtml(item.text)}</span></button>`).join("");
}

/* ---------- Emoji in the message box ---------- */

export const emojiButton = () => `<button type="button" class="mc-icon-button co-smile" data-co-action="emoji" aria-label="Emoji" title="Emoji">🙂</button>`;

function closeEmoji() {
  document.querySelector("#co-emoji")?.remove();
}

/* ---------- Actions ---------- */

const find = (id) => page.getMessages().find((message) => message.id === id);

async function openPeople(kind) {
  const modal = { type: "co-people", kind, people: null };
  page.setModal(modal);
  const data = await page.api(ownPath(kind === "admins" ? "/admins" : "/owners"));
  if (page.getModal() !== modal) return;
  modal.people = data.people || data.teachers;
  page.setModal(modal);
}

const actions = {
  info: () => page.openInfo(),
  options: () => page.setModal({ type: "co-options" }),
  details: () => page.setModal({ type: "co-details" }),
  tag: () => page.setModal({ type: "co-tag" }),
  copy: () => page.setModal({ type: "co-copy" }),
  invite: () => page.openInvite(),
  admins: () => openPeople("admins"),
  owner: () => openPeople("owner"),
  emoji() {
    if (document.querySelector("#co-emoji")) return closeEmoji();
    document.querySelector("#mc-composer").insertAdjacentHTML("afterbegin", `<div class="co-emoji-panel" id="co-emoji">${page.getChat().canMedia ? '<div class="co-kinds"><button type="button" class="is-active" data-co-kind="emoji">Emoji</button><button type="button" data-co-kind="stickers">Stickers</button></div>' : ""}<div data-co-emoji>${emojiPicker("data-co-insert")}</div><div data-co-stickers hidden>${stickerPicker("data-co-sticker")}</div><small>*<b>bold</b>* &nbsp; _<i>italic</i>_ &nbsp; ~<s>strike</s>~ &nbsp; \`code\`</small></div>`);
    return undefined;
  },
};

const messageActions = {
  coForward: (id) => page.setModal({ type: "co-forward", message: find(id), q: "", chosen: new Set() }),
  coPin: (id) => page.setModal({ type: "co-pin", message: find(id) }),
  coMore: (id) => page.setModal({ type: "co-react", message: find(id) }),
  async coUnpin(id) {
    page.toast((await send(messagePath(id, "/pin"), "DELETE")).message);
    await page.refreshChat();
  },
  async coUntag(id) {
    page.toast((await send(chatPath("/tag"), "PUT", { messageId: id })).message);
    await page.refreshChat();
  },
  async coReactions(id) {
    const modal = { type: "co-reactions", reactions: null };
    page.setModal(modal);
    modal.reactions = (await page.api(messagePath(id, "/reactions"))).reactions;
    if (page.getModal() === modal) page.setModal(modal);
  },
  async coReact(emoji, button) {
    const id = button.closest("[data-co-message]").dataset.coMessage;
    await send(messagePath(id, "/react"), "POST", { emoji });
    page.setModal(null);
    await page.refreshChat();
  },
  coKind(kind, button) {
    button.parentElement.querySelectorAll("button").forEach((item) => item.classList.toggle("is-active", item === button));
    document.querySelector("[data-co-emoji]").hidden = kind !== "emoji";
    document.querySelector("[data-co-stickers]").hidden = kind === "emoji";
  },
  async coSticker(sticker) {
    await page.sendSticker(sticker);
    closeEmoji();
  },
  async coPrivate(id) {
    const message = find(id);
    const chatName = page.getChat().other.name;
    const { id: chatId } = await send(messagePath(id, "/private-chat"), "POST");
    await page.openChat(chatId);
    if (page.getChat()?.id === chatId) page.replyTo({ ...message, privateFrom: chatName });
  },
  coInsert(emoji) {
    const input = document.querySelector("#mc-input");
    input.setRangeText(emoji, input.selectionStart, input.selectionEnd, "end");
    input.dispatchEvent(new Event("input", { bubbles: true }));
  },
  async coAdmin(id) {
    const person = page.getModal().people.find((item) => item.id === Number(id));
    if (!person.admin && !window.confirm(`Make ${person.name} a group admin? They can post, pin messages and delete any message here.`)) return;
    page.toast((await send(ownPath(`/admins/${person.id}`), "PATCH", { admin: !person.admin })).message);
    await openPeople("admins");
  },
  async coOwner(id) {
    const person = page.getModal().people.find((item) => item.id === Number(id));
    if (!window.confirm(`Hand "${page.getChat().other.name}" to ${person.name}? You leave the group and can't undo this yourself.`)) return;
    page.toast((await send(ownPath("/owner"), "POST", { teacherId: person.id })).message);
    page.closeChat();
  },
};

document.addEventListener("click", async (event) => {
  const button = event.target.closest("button");
  if (page && document.querySelector("#co-emoji") && !event.target.closest("#co-emoji, .co-smile, #mc-input")) closeEmoji();
  const name = button && page && Object.keys(messageActions).find((key) => key in button.dataset);
  if (!name && !button?.dataset.coAction) return;
  if (button.closest(".mc-msg-menu")) page.closeMenus();
  button.disabled = true;
  try {
    if (name) await messageActions[name](button.dataset[name], button);
    else await actions[button.dataset.coAction]();
  } catch (error) {
    page.toast(error.message);
  }
  button.disabled = false;
});

document.addEventListener("input", (event) => {
  if (!event.target.matches("[data-co-search]")) return;
  const modal = page.getModal();
  modal.q = event.target.value;
  document.querySelector("#co-chats").innerHTML = forwardRows(modal);
});
document.addEventListener("change", (event) => {
  if (!event.target.matches("[data-co-chat]")) return;
  const { chosen } = page.getModal();
  if (event.target.checked) chosen.add(event.target.value);
  else chosen.delete(event.target.value);
});

// Ctrl+B and Ctrl+I put the marks around the chosen words.
document.addEventListener("keydown", (event) => {
  const mark = { b: "*", i: "_" }[event.key.toLowerCase()];
  if (!mark || !(event.ctrlKey || event.metaKey) || !event.target.matches?.("#mc-input")) return;
  event.preventDefault();
  const input = event.target;
  const { selectionStart: start, selectionEnd: end } = input;
  input.setRangeText(`${mark}${input.value.slice(start, end)}${mark}`, start, end, "end");
  if (start === end) input.selectionStart = input.selectionEnd = start + 1;
});

const forms = {
  options: (fields) => send(chatPath("/options"), "PATCH", {
    replies: fields.replies.checked, sharing: fields.sharing.checked, editInfo: fields.editInfo.value, inviting: fields.inviting.value,
    history: Number(fields.history.value), disappear: Number(fields.disappear.value),
  }),
  details: (fields) => send(chatPath("/info"), "PATCH", { name: fields.name.value, description: fields.description.value }),
  tag: (fields) => send(chatPath("/tag"), "PUT", { tag: fields.tag.value }),
  copy: (fields) => send(ownPath("/copy"), "POST", { name: fields.name.value }),
  pin: (fields) => send(messagePath(fields.id.value, "/pin"), "POST", { hours: Number(fields.hours.value) }),
  forward: () => send(messagePath(page.getModal().message.id, "/forward"), "POST", { chatIds: [...page.getModal().chosen] }),
};

document.addEventListener("submit", async (event) => {
  const form = event.target.closest("[data-co-form]");
  if (!form) return;
  event.preventDefault();
  const kind = form.dataset.coForm;
  const submit = form.querySelector('button[type="submit"]');
  submit.disabled = true;
  form.querySelector(".mock-feedback").textContent = "";
  try {
    const result = await forms[kind](form.elements);
    page.toast(result.message);
    page.setModal(null);
    if (kind === "copy") await page.openChat(result.id);
    else await page.refreshChat();
    page.refreshList();
  } catch (error) {
    form.querySelector(".mock-feedback").textContent = error.message;
    submit.disabled = false;
  }
});

export function connectChatOptions(context) {
  page = context;
}
