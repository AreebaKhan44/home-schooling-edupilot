// Invite links and QR codes, the window a person sees after opening one, and requests to join.
// Server: chat-invite-routes.js. The Messages page (client/pages/messages.js) owns the window and the chat.
import { icon, escapeHtml } from "../utils.js";
import { currentApiUser } from "../session.js";
import { epAvatar } from "./ui-kit.js";

let page = null; // same context as community-admin.js
const PENDING_KEY = "edupilotChatInvite";
const PENDING_DAYS = 7;
const roleNames = { student: "Student", parent: "Parent", teacher: "Teacher", tutor: "Tutor" };
const send = (url, method, body = {}) => page.api(url, { method, body: JSON.stringify(body) });
const plural = (count, one, many) => `${count} ${count === 1 ? one : many}`;
const invitePath = () => `/api/chats/${encodeURIComponent(page.getChat().id)}/invite`;

/* ---------- A link someone opened ---------- */

// The link works through sign-in and sign-up, so it is kept until the person can answer it.
function savePending() {
  const token = new URLSearchParams(window.location.search).get("chat");
  if (!token) return;
  try {
    localStorage.setItem(PENDING_KEY, JSON.stringify({ token, until: Date.now() + PENDING_DAYS * 86400000 }));
  } catch { /* storage blocked: the link has to be opened again after signing in */ }
  window.history.replaceState(null, "", `${window.location.pathname}${window.location.hash}`);
  if (!currentApiUser()) {
    window.location.hash = "login";
    window.setTimeout(() => window.appShared?.showDemoToast?.("Sign in or create an account to open the invitation."), 800);
  }
}

function pendingToken() {
  try {
    const saved = JSON.parse(localStorage.getItem(PENDING_KEY) || "null");
    if (saved?.until > Date.now()) return saved.token;
    localStorage.removeItem(PENDING_KEY);
  } catch { /* nothing usable is stored */ }
  return "";
}

// Called when someone is signed in and connected: goes to Messages, or shows the invitation there.
export function followInvite() {
  if (!pendingToken() || !["parent", "student", "teacher", "tutor", "admin", "system"].includes(currentApiUser()?.role)) return;
  if (window.location.hash === "#messages") void showInvite();
  else window.location.hash = "messages";
}

export async function showInvite() {
  const token = pendingToken();
  if (!token) return;
  localStorage.removeItem(PENDING_KEY);
  const modal = { type: "chat-join", token, invite: null, error: "" };
  page.setModal(modal);
  try {
    modal.invite = await page.api(`/api/chat-invites/${encodeURIComponent(token)}`);
  } catch (error) {
    modal.error = error.message;
  }
  if (page.getModal() === modal) page.setModal(modal);
}

const childNotes = { in: "Already in this group", asked: "Waiting for the teacher", not_connected: "Not connected to this teacher yet", back: "Was in this group before" };

function joinWindow({ invite, error }) {
  const close = '<button type="button" class="ep-button ep-button-secondary" data-mc-action="close-modal">Close</button>';
  if (error || !invite) return `<div class="mc-modal-form"><h2>${icon("users")}Invitation</h2><p ${error ? 'role="alert"' : 'class="tc-muted"'}>${escapeHtml(error || "Opening the invitation…")}</p><div class="mc-modal-actions">${close}</div></div>`;
  const ready = invite.children.filter((child) => child.state === "ready");
  const open = invite.state === "in" ? `<button type="button" class="ep-button ep-button-primary" data-ci-action="open">Open chat</button>` : "";
  let text = "";
  let button = open;
  if (invite.state === "in") text = "You're already in this chat.";
  else if (invite.state === "asked") text = "You asked to join. An admin will answer.";
  else if (invite.state === "parent_needed") text = "Ask your parent to open this link. A parent adds their child to a teacher's group.";
  else if (invite.state === "parents_only") text = "This group is for the teacher's students and their parents.";
  else if (invite.state === "ask" || invite.state === "join") {
    text = `${invite.state === "ask" ? "An admin approves each person. " : ""}People in this chat may see your name and messages. Your email and phone number stay hidden.`;
    button = `<button type="button" class="ep-button ep-button-primary" data-ci-action="join">${invite.state === "ask" ? "Ask to join" : "Join"}</button>`;
  } else if (!invite.children.length) text = "Add your child to your account first, then open this link again.";
  if (invite.classGroup && invite.children.length && ready.length) {
    text = `Choose your child. You join the group with them.${invite.approval ? " The teacher approves the request." : ""}`;
    button = `${open}<button type="submit" class="ep-button ep-button-primary">${invite.approval ? "Ask to join" : "Join"}</button>`;
  } else if (invite.classGroup && invite.children.some((child) => child.state === "not_connected") && invite.state === "children") {
    text = `Your child must be connected to ${invite.teacher} first. Send a request from the teacher's profile in Find teachers.`;
  }
  const children = invite.classGroup && invite.children.length ? `<ul class="mc-member-list">${invite.children.map((child) => `<li><label class="cg-pick ${child.state === "ready" ? "" : "is-off"}">
      <input type="checkbox" name="child" value="${child.id}" ${child.state === "ready" ? (ready.length === 1 ? "checked" : "") : "disabled"}>
      <span class="mc-avatar is-small">${epAvatar(child.name)}</span><span class="mc-member-copy"><strong>${escapeHtml(child.name)}</strong>${childNotes[child.state] ? `<small>${childNotes[child.state]}</small>` : ""}</span></label>
      ${child.state === "back" ? `<button type="button" class="ep-button ep-button-secondary" data-cg-rejoin="${escapeHtml(invite.id)}">Rejoin</button>` : ""}</li>`).join("")}</ul>` : "";
  const about = [invite.community ? `Group in ${invite.community}` : invite.classGroup ? `Group by ${invite.teacher}` : "Community", plural(invite.members, "member", "members")].join(" · ");
  return `<form data-ci-form="join" class="mc-modal-form"><h2>${icon(invite.classGroup || invite.community ? "users" : "megaphone")}${escapeHtml(invite.name)}</h2>
      <p class="tc-muted">${escapeHtml(about)}</p>
      ${invite.description ? `<p class="mc-community-about">${escapeHtml(invite.description)}</p>` : ""}
      <p>${escapeHtml(text)}</p>${children}
      <p class="mock-feedback" role="status"></p>
      <div class="mc-modal-actions">${close}${button}</div></form>`;
}

/* ---------- The link, for admins ---------- */

const dayChoices = [[0, "Never"], [1, "After 1 day"], [7, "After 7 days"], [30, "After 30 days"]];

function inviteWindow({ invite }) {
  const chat = page.getChat();
  const heading = `<h2>${icon("user-plus")}Invite to ${escapeHtml(chat.other.name)}</h2>`;
  const close = '<button type="button" class="ep-button ep-button-secondary" data-mc-action="close-modal">Close</button>';
  if (invite === undefined) return `<div class="mc-modal-form">${heading}<p class="tc-muted">Loading…</p></div>`;
  const about = chat.classGroup ? "A parent opens the link and adds their child. It only works for students connected to you." : "People need an EduPilot account to join.";
  if (!invite && !chat.isAdmin) return `<div class="mc-modal-form">${heading}<p class="tc-muted">There is no invite link yet. Ask an admin to make one.</p><div class="mc-modal-actions">${close}</div></div>`;
  if (!invite) {
    return `<div class="mc-modal-form">${heading}<p>${about}</p><p class="tc-muted">You approve each person unless you change that.</p>
      <div class="mc-modal-actions">${close}<button type="button" class="ep-button ep-button-primary" data-ci-action="create">Create invite link</button></div></div>`;
  }
  if (!chat.isAdmin) {
    return `<div class="mc-modal-form">${heading}<div class="ci-qr ${invite.expired ? "is-ended" : ""}" role="img" aria-label="QR code for the invite link">${invite.qr}</div><p class="ci-link">${escapeHtml(invite.url)}</p>
      <div class="ci-actions"><button type="button" class="ep-button ep-button-primary" data-ci-action="copy">Copy link</button><button type="button" class="ep-button ep-button-secondary" data-ci-action="save-qr">Download QR code</button></div>
      <p class="tc-muted">${invite.approval ? "An admin approves each person who uses it." : ""}</p><div class="mc-modal-actions">${close}</div></div>`;
  }
  const ends = invite.expired ? "This link has ended. Reset it to make a new one." : invite.expiresAt ? `Works until ${new Date(invite.expiresAt).toLocaleString(undefined, { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}.` : "";
  return `<div class="mc-modal-form">${heading}
      <div class="ci-qr ${invite.expired ? "is-ended" : ""}" role="img" aria-label="QR code for the invite link">${invite.qr}</div>
      <p class="ci-link">${escapeHtml(invite.url)}</p>
      ${ends ? `<p class="tc-muted">${ends}</p>` : ""}
      <div class="ci-actions"><button type="button" class="ep-button ep-button-primary" data-ci-action="copy">Copy link</button>
        ${navigator.share ? '<button type="button" class="ep-button ep-button-secondary" data-ci-action="share">Share</button>' : ""}
        <button type="button" class="ep-button ep-button-secondary" data-ci-action="save-qr">Download QR code</button></div>
      <p class="tc-muted">${about}</p>
      <label class="mc-switch"><input type="checkbox" data-ci-approval ${invite.approval ? "checked" : ""}><span><strong>Approve each person</strong><small>${chat.classGroup ? "You get a request before a child is added." : "An admin gets a request before someone joins."}</small></span></label>
      <label class="ep-field"><span>Link ends</span><select data-ci-days><option value="">${invite.expiresAt ? "Keep the current end date" : "Never"}</option>${dayChoices.slice(invite.expiresAt ? 0 : 1).map(([value, label]) => `<option value="${value}">${label}</option>`).join("")}</select></label>
      <div class="mc-modal-actions"><button type="button" class="ep-button ep-button-danger" data-ci-action="off">Turn off</button><button type="button" class="ep-button ep-button-secondary" data-ci-action="reset">Reset link</button>${close}</div></div>`;
}

export async function openInvite() {
  const modal = { type: "chat-invite", invite: undefined };
  page.setModal(modal);
  const { invite } = await page.api(invitePath());
  if (page.getModal() !== modal) return;
  modal.invite = invite;
  page.setModal(modal);
}

async function saveInvite(body) {
  const result = await send(invitePath(), "PUT", body);
  page.toast(result.message);
  page.setModal({ type: "chat-invite", invite: result.invite });
}

// The QR code as a PNG, so it can be printed or put in a message.
async function downloadQr() {
  const { invite } = page.getModal();
  const source = URL.createObjectURL(new Blob([invite.qr], { type: "image/svg+xml" }));
  try {
    const picture = new Image();
    picture.src = source;
    await picture.decode();
    const canvas = document.createElement("canvas");
    canvas.width = 800;
    canvas.height = 800;
    const context = canvas.getContext("2d");
    context.imageSmoothingEnabled = false;
    context.drawImage(picture, 0, 0, 800, 800);
    const link = document.createElement("a");
    link.href = canvas.toDataURL("image/png");
    link.download = `${page.getChat().other.name.replace(/[^\p{L}\p{N} -]/gu, "").trim() || "chat"} invite.png`;
    link.click();
  } finally {
    URL.revokeObjectURL(source);
  }
}

/* ---------- Requests to join ---------- */

const requestPath = ({ id, classGroup }, rest = "") => `/api/${classGroup ? "class-groups" : "communities"}/${encodeURIComponent(id)}/requests${rest}`;

function requestsWindow({ group, requests }) {
  return `<div class="mc-modal-form"><h2>${icon("users")}Requests to join ${escapeHtml(group.name)}</h2>
      ${!requests ? '<p class="tc-muted">Loading requests…</p>' : requests.length ? `<ul class="mc-member-list">${requests.map((person) => `<li class="cm-member"><span class="mc-avatar is-small">${epAvatar(person.name)}</span>
        <span class="mc-member-copy"><strong>${escapeHtml(person.name)}</strong><small>${escapeHtml(person.detail || roleNames[person.role] || "")}</small></span>
        <span class="cm-member-actions"><button type="button" class="ep-button ep-button-secondary" data-ci-person="${person.id}" data-approve="false" aria-label="Decline ${escapeHtml(person.name)}">Decline</button><button type="button" class="ep-button ep-button-primary" data-ci-person="${person.id}" data-approve="true" aria-label="Approve ${escapeHtml(person.name)}">Approve</button></span></li>`).join("")}</ul>` : '<p class="tc-muted">No requests waiting.</p>'}
      <div class="mc-modal-actions">${group.back ? '<button type="button" class="ep-button ep-button-secondary" data-ck-action="groups">Back</button>' : '<button type="button" class="ep-button ep-button-primary" data-mc-action="close-modal">Close</button>'}</div></div>`;
}

// group: { id, name, classGroup, back } where back returns to the Groups window.
export async function openRequests(group) {
  const modal = { type: "chat-requests", group, requests: null };
  page.setModal(modal);
  const { requests } = await page.api(requestPath(group));
  if (page.getModal() !== modal) return;
  modal.requests = requests;
  page.setModal(modal);
}

export function requestsBanner(chat) {
  return chat.requests ? `<button type="button" class="mc-banner mc-banner-action" data-ci-action="requests">${icon("user-plus")}<span>${plural(chat.requests, "person", "people")} asked to join</span><strong>Review</strong></button>` : "";
}

export const inviteModals = { "chat-join": joinWindow, "chat-invite": inviteWindow, "chat-requests": requestsWindow };

/* ---------- Actions ---------- */

async function join(childIds) {
  const { token } = page.getModal();
  const result = await send(`/api/chat-invites/${encodeURIComponent(token)}/join`, "POST", childIds ? { childIds } : {});
  page.toast(result.message);
  page.setModal(null);
  page.refreshList();
  if (result.joined) await page.openChat(result.id);
}

const actions = {
  open() {
    const { id } = page.getModal().invite;
    page.setModal(null);
    return page.openChat(id);
  },
  join: () => join(),
  create: () => saveInvite({}),
  async copy() {
    await navigator.clipboard.writeText(page.getModal().invite.url);
    page.toast("Link copied.");
  },
  async share() {
    const { url } = page.getModal().invite;
    await navigator.share({ title: page.getChat().other.name, text: `Join "${page.getChat().other.name}" on EduPilot`, url }).catch(() => {});
  },
  "save-qr": downloadQr,
  reset() {
    if (window.confirm("Make a new link? The old link and QR code stop working.")) return saveInvite({ reset: true, days: 0 });
    return undefined;
  },
  async off() {
    if (!window.confirm("Turn off the invite link? No one can use it any more.")) return;
    page.toast((await send(invitePath(), "DELETE")).message);
    page.setModal({ type: "chat-invite", invite: null });
  },
  requests() {
    const chat = page.getChat();
    return openRequests({ id: chat.id, name: chat.other.name, classGroup: chat.classGroup });
  },
};

document.addEventListener("click", async (event) => {
  const button = event.target.closest("[data-ci-action], [data-ci-person]");
  if (!button || !page) return;
  button.disabled = true;
  try {
    if (button.dataset.ciAction) await actions[button.dataset.ciAction]();
    else {
      const { group } = page.getModal();
      page.toast((await send(requestPath(group, `/${button.dataset.ciPerson}`), "POST", { approve: button.dataset.approve === "true" })).message);
      await openRequests(group);
      await page.refreshChat();
    }
  } catch (error) {
    page.toast(error.message);
  }
  button.disabled = false;
});

document.addEventListener("change", (event) => {
  const { target } = event;
  if (target.matches("[data-ci-approval]")) void saveInvite({ approval: target.checked }).catch((error) => page.toast(error.message));
  if (target.matches("[data-ci-days]") && target.value !== "") void saveInvite({ days: Number(target.value) }).catch((error) => page.toast(error.message));
});

document.addEventListener("submit", async (event) => {
  const form = event.target.closest("[data-ci-form]");
  if (!form) return;
  event.preventDefault();
  const feedback = form.querySelector(".mock-feedback");
  feedback.textContent = "";
  const childIds = [...form.querySelectorAll('[name="child"]:checked')].map((input) => Number(input.value));
  try {
    if (!childIds.length) throw new Error("Choose your child.");
    await join(childIds);
  } catch (error) {
    feedback.textContent = error.message;
  }
});

export function connectChatInvites(context) {
  page = context;
  savePending();
}
