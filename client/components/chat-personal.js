// What a person sets for themselves in Messages: marked as unread, favourites, their own lists, wallpaper and
// message sound, and locked chats. Server: chat-personal-routes.js. The Messages page (client/pages/messages.js) owns the window and the chat.
import { icon, escapeHtml, hasWords } from "../utils.js";
import { epAvatar } from "./ui-kit.js";

let page = null; // same context as community-admin.js
const wallpapers = [["pattern", "Pattern"], ["plain", "Plain"], ["sky", "Sky"], ["mint", "Mint"], ["sand", "Sand"], ["rose", "Rose"], ["lavender", "Lavender"], ["dusk", "Dusk"]];
const tones = [["ding", "Ding"], ["chime", "Chime"], ["pop", "Pop"], ["drop", "Drop"], ["bell", "Bell"], ["none", "No sound"]];
const send = (url, method, body = {}) => page.api(url, { method, body: JSON.stringify(body) });
const chatPath = () => `/api/chats/${encodeURIComponent(page.getChat().id)}`;
const everyChat = () => ["communities", "groups", "chats"].flatMap((name) => page.getList()?.[name] || []);
const cancel = '<button type="button" class="ep-button ep-button-secondary" data-mc-action="close-modal">Cancel</button>';
const foot = (label, extra = "") => `<p class="mock-feedback" role="status"></p><div class="mc-modal-actions">${extra}${cancel}<button type="submit" class="ep-button ep-button-primary">${label}</button></div></form>`;

/* ---------- The chat list ---------- */

export function inFilter(chat, filter) {
  if (filter === "locked") return Boolean(chat.locked);
  if (chat.locked || Boolean(chat.archived) !== (filter === "archived")) return false;
  if (filter === "unread") return chat.unread > 0 || chat.markedUnread;
  if (filter === "favourites") return chat.favourite;
  if (filter.startsWith("list:")) return Boolean(page.getList().lists.find((list) => `list:${list.id}` === filter)?.chatIds.includes(chat.id));
  return true;
}

export const emptyFilter = (filter) => ({ favourites: "No favourites yet. Open a chat and choose Add to favourites in its menu.", locked: "No locked chats." })[filter]
  || (filter.startsWith("list:") ? "This list is empty." : "");

export const listFilters = () => [["favourites", "Favourites"], ...(page.getList()?.lists || []).map((list) => [`list:${list.id}`, list.name])];
export const newListButton = () => '<button type="button" data-pl-action="new-list" aria-label="New list" title="New list">+</button>';

// The row that leads to locked chats, or the buttons above them while they are open.
export function listTop(filter, q) {
  const { lock } = page.getList();
  if (filter === "locked") return `<div class="pl-top"><strong>${icon("lock")}Locked chats</strong><button type="button" data-pl-action="close-lock">Lock now</button><button type="button" data-pl-action="change-code">Change code</button></div>`;
  if (filter.startsWith("list:")) return '<div class="pl-top"><button type="button" data-pl-action="edit-list">Edit list</button></div>';
  return filter === "all" && lock.count && !q ? `<button type="button" class="mc-row pl-locked" data-pl-action="locked"><span class="mc-avatar">${icon("lock")}</span><span class="mc-row-body"><strong>Locked chats</strong></span><span class="mc-row-icon">${lock.count}</span></button>` : "";
}

export function personalMenuItems(chat) {
  return [
    `<button type="button" data-pl-action="favourite">${icon("star")}${chat.favourite ? "Remove from favourites" : "Add to favourites"}</button>`,
    `<button type="button" data-pl-action="chat-lists">${icon("bookmark")}Lists</button>`,
    `<button type="button" data-pl-action="unread">${icon("circle-dot")}Mark as unread</button>`,
    `<button type="button" data-pl-action="look">${icon("image")}Wallpaper and sound</button>`,
    `<button type="button" data-pl-action="lock">${icon("lock")}${chat.locked ? "Unlock chat" : "Lock chat"}</button>`,
  ];
}

export const wallpaperOf = (chat) => (chat ? chat.wallpaper || page.getList()?.look?.wallpaper || "pattern" : "");

/* ---------- Windows ---------- */

function pickRows({ q, chosen }) {
  const found = everyChat().filter((chat) => hasWords(chat.other.name, q));
  return found.length ? `<ul class="mc-member-list">${found.map((chat) => `<li><label class="cg-pick"><input type="checkbox" value="${escapeHtml(chat.id)}" data-pl-chat ${chosen.has(chat.id) ? "checked" : ""}>
      <span class="mc-avatar is-small">${epAvatar(chat.other.name)}</span><span class="mc-member-copy"><strong>${escapeHtml(chat.other.name)}</strong></span></label></li>`).join("")}</ul>` : '<p class="tc-muted">No chats found.</p>';
}

function listWindow(modal) {
  return `<form data-pl-form="list" class="mc-modal-form"><h2>${icon("bookmark")}${modal.id ? "Edit list" : "New list"}</h2>
      <label class="ep-field"><span>Name</span><input name="name" required maxlength="30" value="${escapeHtml(modal.name)}" placeholder="For example, Maths"></label>
      <label class="mc-search"><span class="sr-only">Search chats</span>${icon("search")}<input type="search" data-pl-search placeholder="Search chats" maxlength="80"></label>
      <div class="cg-list" id="pl-chats">${pickRows(modal)}</div><p class="tc-muted">Only you see your lists.</p>
      ${foot("Save", modal.id ? '<button type="button" class="ep-button ep-button-danger" data-pl-action="delete-list">Delete list</button>' : "")}`;
}

function chatListsWindow() {
  const { lists } = page.getList();
  const { id } = page.getChat();
  return `<form data-pl-form="chat-lists" class="mc-modal-form"><h2>${icon("bookmark")}Lists</h2>
      ${lists.length ? lists.map((list) => `<label class="cg-pick"><input type="checkbox" name="list" value="${escapeHtml(list.id)}" ${list.chatIds.includes(id) ? "checked" : ""}><strong>${escapeHtml(list.name)}</strong></label>`).join("") : '<p class="tc-muted">Lists keep chats together, for example all chats about one subject. You have none yet.</p>'}
      ${foot("Save", '<button type="button" class="ep-button ep-button-secondary" data-pl-action="new-list-here">New list</button>')}`;
}

function lookWindow() {
  const chat = page.getChat();
  const usual = page.getList().look;
  const nameOf = (options, key) => options.find(([name]) => name === key)[1];
  return `<form data-pl-form="look" class="mc-modal-form"><h2>${icon("image")}Wallpaper and sound</h2>
      <fieldset class="pl-walls"><legend>Wallpaper</legend>${[["", "Usual"], ...wallpapers].map(([key, label]) => `<label><input type="radio" name="wallpaper" value="${key}" ${key === chat.wallpaper ? "checked" : ""}><span data-wall="${key || usual.wallpaper}"></span><small>${label}</small></label>`).join("")}</fieldset>
      <label class="ep-field"><span>Sound for new messages</span><span class="pl-sound"><select name="sound">${[["", `Usual (${nameOf(tones, usual.sound)})`], ...tones].map(([key, label]) => `<option value="${key}" ${key === chat.sound ? "selected" : ""}>${label}</option>`).join("")}</select><button type="button" class="ep-button ep-button-secondary" data-pl-action="play">Play</button></span></label>
      <label class="mc-switch"><input type="checkbox" name="all"><span><strong>Use for all my chats</strong><small>Chats with their own choice keep it.</small></span></label>
      ${foot("Save")}`;
}

const codeField = (name, label, type = "new-password") => `<label class="ep-field"><span>${label}</span><input type="password" name="${name}" required minlength="4" maxlength="12" autocomplete="${type}"></label>`;

function newCodeWindow({ change }) {
  return `<form data-pl-form="${change ? "change-code" : "new-code"}" class="mc-modal-form"><h2>${icon("lock")}${change ? "Change code" : "Lock chat"}</h2>
      ${change ? codeField("current", "Current code", "off") : '<p class="tc-muted">Choose a code for your locked chats. They leave the usual list, and notices about them don\'t say who wrote or what.</p>'}
      ${codeField("code", "New code, 4 to 12 letters or numbers")}${codeField("again", "The code again")}${foot(change ? "Save" : "Lock chat")}`;
}

function openLockWindow() {
  return `<form data-pl-form="open-lock" class="mc-modal-form"><h2>${icon("lock")}Locked chats</h2>${codeField("code", "Code", "off")}
      <p class="tc-muted">They close again 15 minutes after you last look at one.</p>${foot("Open", '<button type="button" class="ep-button ep-button-secondary" data-pl-action="forgot">Forgot code</button>')}`;
}

function forgotWindow() {
  return `<form data-pl-form="forgot" class="mc-modal-form"><h2>${icon("lock")}Turn off the lock</h2>
      <label class="ep-field"><span>Your account password</span><input type="password" name="password" required autocomplete="current-password"></label>
      <p class="tc-muted">All locked chats go back to the usual list. You can lock them again with a new code.</p>${foot("Turn off")}`;
}

export const personalModals = {
  "pl-list": listWindow, "pl-chat-lists": chatListsWindow, "pl-look": lookWindow, "pl-new-code": newCodeWindow, "pl-open-lock": openLockWindow, "pl-forgot": forgotWindow,
};

/* ---------- Sounds ---------- */

let audio = null;
let sounds = null; // { at, sound, chats }
let lastPlayed = 0;

// [start, frequency, end frequency, length, loudness]
const notes = {
  ding: [[0, 880, 880, 0.35, 0.12]], chime: [[0, 660, 660, 0.2, 0.1], [0.12, 830, 830, 0.2, 0.1], [0.24, 990, 990, 0.35, 0.1]],
  pop: [[0, 520, 180, 0.12, 0.2]], drop: [[0, 1200, 500, 0.22, 0.12]], bell: [[0, 740, 740, 0.9, 0.1], [0, 1480, 1480, 0.5, 0.04], [0, 2220, 2220, 0.3, 0.02]],
};

async function play(name) {
  if (!notes[name]) return;
  try {
    audio ||= new (window.AudioContext || window.webkitAudioContext)();
    // A browser allows sound only after the person has pressed something on the page.
    if (audio.state !== "running") await Promise.race([audio.resume(), new Promise((resolve) => setTimeout(resolve, 300))]);
    if (audio.state !== "running") return;
    for (const [start, from, to, length, loudness] of notes[name]) {
      const tone = audio.createOscillator();
      const volume = audio.createGain();
      const at = audio.currentTime + start;
      tone.frequency.setValueAtTime(from, at);
      tone.frequency.exponentialRampToValueAtTime(to, at + length);
      volume.gain.setValueAtTime(loudness, at);
      volume.gain.exponentialRampToValueAtTime(0.001, at + length);
      tone.connect(volume).connect(audio.destination);
      tone.start(at);
      tone.stop(at + length);
    }
  } catch {
    /* no sound on this device */
  }
}

export function forgetSounds() {
  sounds = null;
}

// Called for each message that arrives from someone else.
export async function playMessageSound(chatId) {
  if (Date.now() - lastPlayed < 1500) return;
  lastPlayed = Date.now();
  try {
    if (!sounds || Date.now() - sounds.at > 300000) sounds = { at: Date.now(), ...await page.api("/api/chat-sounds") };
  } catch {
    return;
  }
  const own = sounds.chats.find((chat) => chat.id === chatId);
  if (own?.mutedUntil && new Date(own.mutedUntil) > new Date()) return;
  await play(own?.sound || sounds.sound);
}

/* ---------- Actions ---------- */

async function change(body) {
  const result = await send(chatPath(), "PATCH", body);
  page.toast(result.message);
  page.refreshList();
}

const openList = (list, chosen) => page.setModal({ type: "pl-list", id: list?.id, name: list?.name || "", q: "", chosen: new Set(chosen) });
const currentList = () => page.getList().lists.find((list) => `list:${list.id}` === page.getFilter());

const actions = {
  async favourite() {
    await change({ favourite: !page.getChat().favourite });
    await page.refreshChat();
  },
  async unread() {
    await change({ unread: true });
    page.closeChat();
  },
  look: () => page.setModal({ type: "pl-look" }),
  async lock() {
    if (page.getChat().locked) {
      await change({ locked: false });
      page.setFilter("all");
      await page.refreshChat();
    } else if (page.getList().lock.hasCode) {
      await change({ locked: true });
      page.closeChat();
      await page.loadList();
    } else page.setModal({ type: "pl-new-code" });
  },
  locked: () => (page.getList().lock.open ? page.setFilter("locked") : page.setModal({ type: "pl-open-lock" })),
  async "close-lock"() {
    page.toast((await send("/api/chat-lock/close", "POST")).message);
    if (page.getChat()?.locked) page.closeChat();
    await page.loadList();
  },
  "change-code": () => page.setModal({ type: "pl-new-code", change: true }),
  forgot: () => page.setModal({ type: "pl-forgot" }),
  "chat-lists": () => page.setModal({ type: "pl-chat-lists" }),
  "new-list": () => openList(null, []),
  "new-list-here": () => openList(null, [page.getChat().id]),
  "edit-list": () => openList(currentList(), currentList().chatIds),
  async "delete-list"() {
    const { id, name } = page.getModal();
    if (!window.confirm(`Delete the list "${name}"? The chats stay.`)) return;
    page.toast((await send(`/api/chat-lists/${id}`, "DELETE")).message);
    page.setModal(null);
    page.setFilter("all");
    page.refreshList();
  },
  play(button) {
    const { sound } = button.closest("form").elements;
    return play(sound.value || page.getList().look.sound);
  },
};

document.addEventListener("click", async (event) => {
  const button = event.target.closest?.("[data-pl-action]");
  if (!button || !page) return;
  if (button.closest(".mc-chat-menu")) page.closeMenus();
  button.disabled = true;
  try {
    await actions[button.dataset.plAction](button);
  } catch (error) {
    page.toast(error.message);
  }
  button.disabled = false;
});

document.addEventListener("input", (event) => {
  if (!event.target.matches("[data-pl-search]")) return;
  const modal = page.getModal();
  modal.q = event.target.value;
  document.querySelector("#pl-chats").innerHTML = pickRows(modal);
});
document.addEventListener("change", (event) => {
  if (!event.target.matches("[data-pl-chat]")) return;
  const { chosen } = page.getModal();
  if (event.target.checked) chosen.add(event.target.value);
  else chosen.delete(event.target.value);
});

const sameCode = (fields) => {
  if (fields.code.value !== fields.again.value) throw new Error("The two codes are not the same.");
  return fields.code.value;
};

const forms = {
  list(fields) {
    const { id, chosen } = page.getModal();
    return send(`/api/chat-lists${id ? `/${id}` : ""}`, id ? "PATCH" : "POST", { name: fields.name.value, chatIds: [...chosen] });
  },
  async "chat-lists"() {
    const { id } = page.getChat();
    const boxes = [...document.querySelectorAll('[data-pl-form="chat-lists"] [name=list]')];
    for (const box of boxes) {
      const list = page.getList().lists.find((item) => item.id === box.value);
      if (list.chatIds.includes(id) === box.checked) continue;
      await send(`/api/chat-lists/${list.id}`, "PATCH", { name: list.name, chatIds: box.checked ? [...list.chatIds, id] : list.chatIds.filter((item) => item !== id) });
    }
    return { message: "Lists saved." };
  },
  async look(fields) {
    const chat = page.getChat();
    const usual = page.getList().look;
    const chosen = { wallpaper: fields.wallpaper.value, sound: fields.sound.value };
    let result = { message: "Saved." };
    if (fields.all.checked) {
      result = await send("/api/chat-look", "PUT", { wallpaper: chosen.wallpaper || usual.wallpaper, sound: chosen.sound || usual.sound });
      Object.assign(usual, { wallpaper: result.wallpaper, sound: result.sound });
      Object.assign(chosen, { wallpaper: "", sound: "" });
    }
    for (const name of ["wallpaper", "sound"]) if (chosen[name] !== chat[name]) await send(chatPath(), "PATCH", { [name]: chosen[name] });
    forgetSounds();
    return result;
  },
  async "new-code"(fields) {
    await send("/api/chat-lock", "PUT", { code: sameCode(fields) });
    return send(chatPath(), "PATCH", { locked: true });
  },
  "change-code": (fields) => send("/api/chat-lock", "PUT", { currentCode: fields.current.value, code: sameCode(fields) }),
  "open-lock": (fields) => send("/api/chat-lock/open", "POST", { code: fields.code.value }),
  forgot: (fields) => send("/api/chat-lock", "DELETE", { password: fields.password.value }),
};

document.addEventListener("submit", async (event) => {
  const form = event.target.closest("[data-pl-form]");
  if (!form) return;
  event.preventDefault();
  const kind = form.dataset.plForm;
  const submit = form.querySelector('button[type="submit"]');
  submit.disabled = true;
  form.querySelector(".mock-feedback").textContent = "";
  try {
    const result = await forms[kind](form.elements);
    page.toast(result.message);
    page.setModal(null);
    if (kind === "new-code") page.closeChat();
    else if (page.getChat()) await page.refreshChat();
    await page.loadList();
    if (kind === "open-lock") page.setFilter("locked");
    else if (kind === "forgot") page.setFilter("all");
    else if (kind === "list") page.setFilter(`list:${result.id}`);
  } catch (error) {
    form.querySelector(".mock-feedback").textContent = error.message;
    submit.disabled = false;
  }
});

export function connectChatPersonal(context) {
  page = context;
}
