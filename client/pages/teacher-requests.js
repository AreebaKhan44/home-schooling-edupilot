// Teacher Connect, phase 3: the teacher's Requests screen. Connection
// requests (accept / decline) and message requests from families who are not
// connected yet (read, reply, accept, delete), with block and report on both.
import { icon, escapeHtml } from "../utils.js";
import { currentApiUser } from "../session.js";
import { epAvatar, epBadge, epEmptyState, epLoadingState, epPage } from "../components/ui-kit.js";

export const teacherRequestRoutes = new Set(["teacher-requests"]);

const state = { tab: "connections", data: null, blocked: [], panel: "" };

function api(path, options) {
  return window.edupilotApi.request(path, options);
}

function shell(content) {
  document.querySelector("#app").innerHTML = window.appShared.renderShell(epPage(content), "Requests", "FAMILIES WHO WANT TO CONNECT");
}

function toast(message) {
  window.appShared.showDemoToast(message);
}

function ago(value) {
  const seconds = Math.max(0, (Date.now() - new Date(value).getTime()) / 1000);
  if (seconds < 60) return "just now";
  if (seconds < 3600) return `${Math.floor(seconds / 60)} min ago`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)} h ago`;
  if (seconds < 7 * 86400) return `${Math.floor(seconds / 86400)} d ago`;
  return new Date(value).toLocaleDateString(undefined, { day: "numeric", month: "short" });
}

function time(value) {
  return new Date(value).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
}

function personLabel(role) {
  return role === "student" ? "Student" : "Parent";
}

function moreActions(key, userId, name) {
  const open = state.panel === key;
  return `<div class="tr-more">
    <button class="ep-button ep-button-secondary" type="button" data-tr-action="panel" data-panel="${open ? "" : key}" aria-expanded="${open}">${icon("flag")}Report</button>
    <button class="ep-button ep-button-secondary" type="button" data-tr-action="block" data-user-id="${userId}" data-name="${escapeHtml(name)}">${icon("ban")}Block</button>
  </div>
  ${open ? `<form class="ft-form ft-report" data-tr-form="report" data-user-id="${userId}">
    <h4>${icon("flag")}Report ${escapeHtml(name)}</h4>
    <label class="ep-field"><span>Reason</span><select name="reason" required><option value="">Choose a reason</option>${state.data.reportReasons.map((reason) => `<option>${escapeHtml(reason)}</option>`).join("")}</select></label>
    <label class="ep-field"><span>What happened? <em>(optional)</em></span><textarea name="details" rows="2" maxlength="1000"></textarea></label>
    <label class="ft-toggle"><input type="checkbox" name="block" value="1" checked><span>Also block ${escapeHtml(name)}</span></label>
    <p class="tc-muted">Only this request and its messages are shared with the safety team.</p>
    <div class="ft-form-actions"><button class="ep-button ep-button-danger" type="submit">Send report</button><button class="ep-button ep-button-secondary" type="button" data-tr-action="panel" data-panel="">Cancel</button></div>
    <p class="mock-feedback" role="status"></p>
  </form>` : ""}`;
}

function connectionCard(row) {
  const facts = [row.grade, row.board].filter(Boolean).join(" · ");
  return `<article class="ep-card tr-card">
    <div class="tr-card-head">
      ${epAvatar(row.learnerName)}
      <div class="tr-card-title">
        <h3>${escapeHtml(row.learnerName)}</h3>
        <p>${facts ? `${escapeHtml(facts)} · ` : ""}requested by ${escapeHtml(row.requestedByName)} (${personLabel(row.requestedByRole).toLowerCase()})</p>
      </div>
      <span class="tc-muted">${escapeHtml(ago(row.createdAt))}</span>
    </div>
    <div class="tr-tags">${row.subject ? epBadge(row.subject, "blue", "book-open") : ""}${row.wantsTrial ? epBadge("Wants a free trial", "orange", "sparkles") : ""}</div>
    ${row.note ? `<blockquote class="tr-note">${escapeHtml(row.note)}</blockquote>` : ""}
    <div class="tr-actions">
      <button class="ep-button ep-button-primary" type="button" data-tr-action="connection" data-id="${escapeHtml(row.id)}" data-status="accepted">${icon("circle-check")}Accept</button>
      <button class="ep-button ep-button-secondary" type="button" data-tr-action="connection" data-id="${escapeHtml(row.id)}" data-status="declined">Decline</button>
      ${moreActions(`c-${row.id}`, row.requestedById, row.requestedByName)}
    </div>
  </article>`;
}

function messageCard(row) {
  const familyMessages = row.messages.length;
  return `<article class="ep-card tr-card ${row.unread ? "is-unread" : ""}">
    <div class="tr-card-head">
      ${epAvatar(row.familyName)}
      <div class="tr-card-title">
        <h3>${escapeHtml(row.familyName)}${row.unread ? '<span class="tr-dot" aria-label="New"></span>' : ""}</h3>
        <p>${personLabel(row.familyRole)}${row.familyRole === "parent" && row.childCount ? ` · ${row.childCount} ${row.childCount === 1 ? "child" : "children"}` : ""} · not connected yet</p>
      </div>
      <span class="tc-muted">${escapeHtml(ago(row.lastMessageAt))}</span>
    </div>
    <ol class="tr-thread">${row.messages.map((message) => `<li><p>${escapeHtml(message.body)}</p><time datetime="${escapeHtml(message.createdAt)}">${escapeHtml(time(message.createdAt))}</time></li>`).join("")}</ol>
    <p class="tc-muted tr-hint">${icon("info")}${familyMessages >= 3 ? "They've sent all 3 messages allowed before you reply." : `They can send ${3 - familyMessages} more ${3 - familyMessages === 1 ? "message" : "messages"} until you reply.`} They won't know you've read this unless you reply or accept.</p>
    <form class="tr-reply" data-tr-form="reply" data-id="${escapeHtml(row.id)}">
      <label class="sr-only" for="tr-reply-${escapeHtml(row.id)}">Reply to ${escapeHtml(row.familyName)}</label>
      <textarea id="tr-reply-${escapeHtml(row.id)}" name="body" rows="2" maxlength="2000" placeholder="Write a reply… (sending it accepts the request)" required></textarea>
      <button class="ep-button ep-button-primary" type="submit">${icon("send")}Reply</button>
    </form>
    <div class="tr-actions">
      <button class="ep-button ep-button-secondary" type="button" data-tr-action="accept-message" data-id="${escapeHtml(row.id)}">${icon("circle-check")}Accept</button>
      <button class="ep-button ep-button-secondary" type="button" data-tr-action="delete-message" data-id="${escapeHtml(row.id)}">Delete</button>
      ${moreActions(`m-${row.id}`, row.familyId, row.familyName)}
    </div>
  </article>`;
}

function renderBlocked() {
  if (!state.blocked.length) return "";
  return `<details class="ep-card tr-blocked"><summary>${icon("ban")}Blocked (${state.blocked.length})</summary>
    <ul>${state.blocked.map((person) => `<li>${epAvatar(person.name)}<span><strong>${escapeHtml(person.name)}</strong><span class="tc-muted">${personLabel(person.role)}</span></span><button class="ep-button ep-button-secondary" type="button" data-tr-action="unblock" data-user-id="${person.id}">Unblock</button></li>`).join("")}</ul>
  </details>`;
}

function renderPage() {
  const { counts, connectionRequests, messageRequests } = state.data;
  const tab = (key, label, count, extra = "") => `<button type="button" role="tab" class="tr-tab ${state.tab === key ? "is-active" : ""}" aria-selected="${state.tab === key}" data-tr-action="tab" data-tab="${key}">${label}<span class="tr-count">${count}</span>${extra}</button>`;
  const list = state.tab === "connections"
    ? (connectionRequests.length ? connectionRequests.map(connectionCard).join("") : epEmptyState({ title: "No connection requests", text: "When a parent asks you to teach their child, the request appears here." }))
    : (messageRequests.length ? messageRequests.map(messageCard).join("") : epEmptyState({ title: "No message requests", text: "Messages from families you are not connected with appear here first." }));
  return `<div class="tr-page">
    <div class="tr-tabs" role="tablist" aria-label="Request types">
      ${tab("connections", "Connection requests", counts.connections)}
      ${tab("messages", "Message requests", counts.messages, counts.unreadMessages ? `<span class="tr-new">${counts.unreadMessages} new</span>` : "")}
    </div>
    <div class="tr-list" role="tabpanel">${list}</div>
    ${renderBlocked()}
    <p class="tc-muted ft-safety">${icon("shield")}<span>Families can't see your phone number or email. Report anyone who asks to pay or talk outside EduPilot.</span></p>
  </div>`;
}

export async function renderTeacherRequestsPage(route = "teacher-requests", { quiet = false } = {}) {
  const user = currentApiUser();
  if (!user || !["teacher", "tutor"].includes(user.role)) {
    shell('<section class="ep-card ep-message"><h2>Teachers and tutors only</h2><p>Sign in with a teacher or tutor account to see requests.</p></section>');
    return;
  }
  const scroll = window.scrollY;
  if (!quiet) shell(epLoadingState("Loading requests…"));
  try {
    const [data, blocked] = await Promise.all([api("/api/teacher/requests"), api("/api/teacher/blocked")]);
    if (window.location.hash.slice(1) !== route) return;
    state.data = data;
    state.blocked = blocked.blocked;
    shell(renderPage());
    if (quiet) window.scrollTo({ top: scroll });
    if (state.tab === "messages" && data.counts.unreadMessages) void api("/api/teacher/message-requests/read", { method: "POST", body: "{}" });
  } catch (error) {
    if (window.location.hash.slice(1) !== route) return;
    shell(`<section class="ep-card ep-message"><h2>Requests unavailable</h2><p role="alert">${escapeHtml(error.message)}</p></section>`);
  }
}

export function handleTeacherRequestsRealtime(message) {
  if (message.type !== "teacher-requests-updated" && message.type !== "educator-connections-updated") return;
  if (Number(message.userId) !== Number(currentApiUser()?.id)) return;
  if (window.location.hash.slice(1) !== "teacher-requests") return;
  // Don't wipe a reply or report the teacher is typing.
  const typing = [...document.querySelectorAll("[data-tr-form] textarea")].some((field) => field.value.trim());
  if (typing || state.panel) return;
  void renderTeacherRequestsPage("teacher-requests", { quiet: true });
}

async function act(button, path, body, method = "POST") {
  button.disabled = true;
  try {
    const result = await api(path, { method, body: JSON.stringify(body || {}) });
    toast(result.message || "Done.");
    state.panel = "";
    await renderTeacherRequestsPage("teacher-requests", { quiet: true });
  } catch (error) {
    toast(error.message);
    button.disabled = false;
  }
}

document.addEventListener("click", async (event) => {
  const button = event.target.closest("[data-tr-action]");
  if (!button) return;
  const action = button.dataset.trAction;
  if (action === "tab") {
    state.tab = button.dataset.tab;
    state.panel = "";
    shell(renderPage());
    if (state.tab === "messages" && state.data.counts.unreadMessages) void api("/api/teacher/message-requests/read", { method: "POST", body: "{}" });
  } else if (action === "panel") {
    state.panel = button.dataset.panel || "";
    const scroll = window.scrollY;
    shell(renderPage());
    window.scrollTo({ top: scroll });
    document.querySelector('[data-tr-form="report"] select')?.focus();
  } else if (action === "connection") {
    await act(button, `/api/educator-connections/${encodeURIComponent(button.dataset.id)}`, { status: button.dataset.status }, "PUT");
  } else if (action === "accept-message") {
    await act(button, `/api/teacher/message-requests/${encodeURIComponent(button.dataset.id)}/accept`, {});
  } else if (action === "delete-message") {
    if (!window.confirm("Delete this message request? The family can't send you more messages.")) return;
    await act(button, `/api/teacher/message-requests/${encodeURIComponent(button.dataset.id)}/delete`, {});
  } else if (action === "block") {
    if (!window.confirm(`Block ${button.dataset.name}? Their requests are declined and they can't contact you.`)) return;
    await act(button, "/api/teacher/requests/block", { userId: Number(button.dataset.userId) });
  } else if (action === "unblock") {
    await act(button, "/api/teacher/requests/block", { userId: Number(button.dataset.userId), blocked: false });
  }
});

document.addEventListener("submit", async (event) => {
  const form = event.target.closest("[data-tr-form]");
  if (!form) return;
  event.preventDefault();
  const submit = form.querySelector('button[type="submit"]');
  const feedback = form.querySelector(".mock-feedback");
  const data = new FormData(form);
  let path;
  let body;
  if (form.dataset.trForm === "reply") {
    path = `/api/teacher/message-requests/${encodeURIComponent(form.dataset.id)}/accept`;
    body = { body: String(data.get("body") || "") };
  } else {
    path = "/api/teacher/requests/report";
    body = { userId: Number(form.dataset.userId), reason: String(data.get("reason") || ""), details: String(data.get("details") || "").trim(), block: data.get("block") === "1" };
  }
  if (submit) submit.disabled = true;
  try {
    const result = await api(path, { method: "POST", body: JSON.stringify(body) });
    toast(result.message || "Done.");
    state.panel = "";
    form.reset();
    await renderTeacherRequestsPage("teacher-requests", { quiet: true });
  } catch (error) {
    if (feedback) feedback.textContent = error.message;
    else toast(error.message);
    if (submit) submit.disabled = false;
  }
});
