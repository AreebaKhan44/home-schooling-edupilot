// Chat-style AI workspace: a list of saved chats beside one open conversation.
// Used by the student AI tutor, AI assistant and tutor agents pages, and the
// parent's AI parent assistant. Chats can be created, opened, searched,
// renamed, pinned, exported and deleted; messages can be edited, answered
// again, copied and rated.
import { icon, escapeHtml } from "../utils.js";
import { currentApiUser } from "../session.js";
import { epLoadingState, epPage } from "../components/ui-kit.js";
import { aiAssistantOptions, learningContextKeys } from "./student.js";

export const aiChatRoutes = new Set(["tutor", "ai-assistant-lab", "ai-learning-center", "tutor-agent-hub"]);

const extraIcons = {
  plus: '<path d="M12 5v14M5 12h14"/>',
  pin: '<path d="M12 17v5"/><path d="M9 10.8V4h6v6.8l3 3.2v2H6v-2z"/>',
  pencil: '<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="m14 6 4 4"/>',
  trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>',
  copy: '<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V6a2 2 0 0 1 2-2h8"/>',
  "thumb-up": '<path d="M7 10v10H4V10z"/><path d="M7 10l4-7a2 2 0 0 1 3 2l-1 4h5a2 2 0 0 1 2 2.3l-1.2 7A2 2 0 0 1 16.8 20H7"/>',
  "thumb-down": '<path d="M17 14V4h3v10z"/><path d="M17 14l-4 7a2 2 0 0 1-3-2l1-4H6a2 2 0 0 1-2-2.3l1.2-7A2 2 0 0 1 7.2 4H17"/>',
  send: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  sidebar: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 4v16"/>',
};
const chatIcon = (name) => extraIcons[name]
  ? `<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${extraIcons[name]}</svg>`
  : icon(name);

const state = {
  route: "",
  conversations: [],
  agents: [],
  subjects: [],
  ai: { configured: false },
  activeId: null,
  active: null,
  messages: [],
  search: "",
  sending: false,
  pendingText: "",
  error: "",
  menuId: null,
  renamingId: null,
  editingId: null,
  confirmDeleteId: null,
  sidebarOpen: false,
  useLesson: true,
  newAgent: "",
  newSubject: "",
};

const isParent = () => currentApiUser()?.role === "parent";
const activeKey = (route) => `edupilotAiChat:${route}`;
const consentKey = () => `edupilotAiConsent:${currentApiUser()?.id ?? "anon"}`;
const hasConsent = () => localStorage.getItem(consentKey()) === "yes";
const agentLabel = (agent) => (aiAssistantOptions.find(([value]) => value === agent) || [agent, agent])[1];

function pageInfo(route) {
  if (isParent()) return { title: "AI parent assistant", subtitle: "SAVED CHATS · AI-GENERATED GUIDANCE", agent: "parent_assistant", subject: "Parent support" };
  return {
    tutor: { title: "AI tutor", subtitle: "SAVED CHATS · AI-GENERATED TUTORING", agent: "personal_tutor", subject: "General learning" },
    "ai-assistant-lab": { title: "AI learning assistant", subtitle: "SAVED CHATS · LIVE AI ASSISTANT", agent: "homework_assistant", subject: "General learning" },
    "ai-learning-center": { title: "AI learning assistant", subtitle: "SAVED CHATS · LIVE AI ASSISTANT", agent: "homework_assistant", subject: "General learning" },
    "tutor-agent-hub": { title: "Specialized tutor agents", subtitle: "SAVED CHATS · LIVE SPECIALIST ASSISTANTS", agent: "personal_tutor", subject: "General learning" },
  }[route];
}

function suggestions() {
  return isParent()
    ? [
      ["How can I help my child read for 15 minutes every day?", "book-open"],
      ["Give me quick maths practice ideas to do at home", "target"],
      ["How do I talk to my child about a low test score?", "message"],
      ["Help me plan a balanced weekly study routine", "calendar"],
    ]
    : [
      ["Explain fractions using a pizza example", "book-open"],
      ["Give me a hint for my maths homework, not the answer", "sparkles"],
      ["Quiz me with 3 short science questions", "clipboard-check"],
      ["Help me plan my revision for this week", "calendar"],
    ];
}

/* ---------- Markdown (model replies) ---------- */

function cleanMath(expression) {
  return expression
    .replace(/\\(?:d|t)?frac\{([^{}]*)\}\{([^{}]*)\}/g, "$1/$2")
    .replace(/\\sqrt\{([^{}]*)\}/g, "√($1)")
    .replace(/\\text\{([^{}]*)\}/g, "$1")
    .replace(/\\(left|right)/g, "")
    .replace(/\\times/g, "×").replace(/\\div/g, "÷").replace(/\\cdot/g, "·")
    .replace(/\\leq?/g, "≤").replace(/\\geq?/g, "≥").replace(/\\neq/g, "≠")
    .replace(/\\approx/g, "≈").replace(/\\pm/g, "±").replace(/\\pi/g, "π").replace(/\\degree|\^\\circ/g, "°")
    .replace(/\\[,;!: ]/g, " ")
    .replace(/\^\{([^{}]*)\}/g, "^$1")
    .replace(/[{}]/g, "")
    .replace(/\\([a-zA-Z]+)/g, "$1")
    .trim();
}

function inlineMarkdown(text) {
  let html = escapeHtml(text);
  html = html.replace(/\$\$([^$]+?)\$\$/g, (_, math) => `<span class="aic-math">${cleanMath(math)}</span>`);
  html = html.replace(/\$(?!\s)([^$\n]+?)(?<!\s)\$/g, (whole, math) =>
    /[\\^=/+×]|^[\d.,]+$|^[a-z]$/i.test(math) ? `<span class="aic-math">${cleanMath(math)}</span>` : whole);
  html = html.replace(/`([^`]+)`/g, "<code>$1</code>");
  html = html.replace(/\*\*([^*]+)\*\*|__([^_]+)__/g, (_, a, b) => `<strong>${a ?? b}</strong>`);
  html = html.replace(/(^|[^*\w])\*([^*\s][^*]*?)\*(?!\*)/g, "$1<em>$2</em>");
  html = html.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>');
  return html;
}

export function renderMarkdown(source) {
  const blocks = [];
  const text = String(source || "").replace(/\r\n/g, "\n").replace(/```(\w*)\n?([\s\S]*?)```/g, (_, lang, code) => {
    blocks.push(`<pre class="aic-code"><code>${escapeHtml(code.replace(/\n$/, ""))}</code></pre>`);
    return `\n@@CODE${blocks.length - 1}@@\n`;
  });
  const lines = text.split("\n");
  const out = [];
  let paragraph = [];
  let list = null;
  const flushParagraph = () => { if (paragraph.length) out.push(`<p>${paragraph.map(inlineMarkdown).join("<br>")}</p>`); paragraph = []; };
  const flushList = () => {
    if (!list) return;
    out.push(`<${list.type}>${list.items.map((item) => `<li>${inlineMarkdown(item.text)}${item.children.length ? `<ul>${item.children.map((child) => `<li>${inlineMarkdown(child)}</li>`).join("")}</ul>` : ""}</li>`).join("")}</${list.type}>`);
    list = null;
  };
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    const code = /^@@CODE(\d+)@@$/.exec(line.trim());
    if (code) { flushParagraph(); flushList(); out.push(blocks[Number(code[1])]); continue; }
    if (!line.trim()) { flushParagraph(); flushList(); continue; }
    const heading = /^(#{1,6})\s+(.*)$/.exec(line.trim());
    if (heading) { flushParagraph(); flushList(); const level = Math.min(heading[1].length + 2, 6); out.push(`<h${level}>${inlineMarkdown(heading[2])}</h${level}>`); continue; }
    if (/^\s*([-*_])\s*\1\s*\1[\s\1]*$/.test(line)) { flushParagraph(); flushList(); out.push("<hr>"); continue; }
    if (/^\s*\|.*\|\s*$/.test(line) && /^\s*\|[\s:|-]+\|\s*$/.test(lines[index + 1] || "")) {
      flushParagraph(); flushList();
      const cells = (row) => row.trim().replace(/^\||\|$/g, "").split("|").map((cell) => cell.trim());
      const head = cells(line);
      const rows = [];
      index += 2;
      while (index < lines.length && /^\s*\|.*\|\s*$/.test(lines[index])) { rows.push(cells(lines[index])); index += 1; }
      index -= 1;
      out.push(`<div class="aic-table"><table><thead><tr>${head.map((cell) => `<th>${inlineMarkdown(cell)}</th>`).join("")}</tr></thead><tbody>${rows.map((row) => `<tr>${row.map((cell) => `<td>${inlineMarkdown(cell)}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`);
      continue;
    }
    const quote = /^\s*>\s?(.*)$/.exec(line);
    if (quote) { flushParagraph(); flushList(); out.push(`<blockquote>${inlineMarkdown(quote[1])}</blockquote>`); continue; }
    const item = /^(\s*)([-*+]|\d+[.)])\s+(.*)$/.exec(line);
    if (item) {
      flushParagraph();
      const type = /\d/.test(item[2]) ? "ol" : "ul";
      if (item[1].length >= 2 && list?.items.length) { list.items[list.items.length - 1].children.push(item[3]); continue; }
      if (list && list.type !== type) flushList();
      if (!list) list = { type, items: [] };
      list.items.push({ text: item[3], children: [] });
      continue;
    }
    if (list && /^\s{2,}\S/.test(line)) { list.items[list.items.length - 1].text += ` ${line.trim()}`; continue; }
    flushList();
    paragraph.push(line.trim());
  }
  flushParagraph();
  flushList();
  return out.join("");
}

/* ---------- Rendering ---------- */

function relativeGroup(conversations) {
  const pinned = conversations.filter((item) => item.pinned);
  const recent = conversations.filter((item) => !item.pinned);
  return [["Pinned", pinned], ["Recent", recent]].filter(([, items]) => items.length);
}

function listItem(conversation) {
  const id = escapeHtml(conversation.id);
  const active = conversation.id === state.activeId;
  if (state.renamingId === conversation.id) {
    return `<form class="aic-item aic-rename" data-ai-chat-form="rename" data-id="${id}">
      <input name="title" maxlength="120" value="${escapeHtml(conversation.title)}" aria-label="Chat name" required>
      <button class="aic-icon-btn" type="submit" aria-label="Save name">${icon("check")}</button>
      <button class="aic-icon-btn" type="button" data-ai-chat="cancel-rename" aria-label="Cancel">${icon("close")}</button>
    </form>`;
  }
  const menu = state.menuId === conversation.id
    ? `<div class="aic-menu" role="menu">
        <button type="button" role="menuitem" data-ai-chat="pin" data-id="${id}">${chatIcon("pin")} ${conversation.pinned ? "Unpin" : "Pin"}</button>
        <button type="button" role="menuitem" data-ai-chat="rename" data-id="${id}">${chatIcon("pencil")} Rename</button>
        <button type="button" role="menuitem" class="is-danger" data-ai-chat="ask-delete" data-id="${id}">${chatIcon("trash")} Delete</button>
      </div>`
    : "";
  return `<div class="aic-item ${active ? "is-active" : ""}">
      <button type="button" class="aic-item-open" data-ai-chat="open" data-id="${id}" ${active ? 'aria-current="true"' : ""}>
        ${conversation.pinned ? `<span class="aic-pin">${chatIcon("pin")}</span>` : ""}<span>${escapeHtml(conversation.title)}</span>
      </button>
      <button type="button" class="aic-icon-btn aic-item-more" data-ai-chat="menu" data-id="${id}" aria-label="Options for ${escapeHtml(conversation.title)}" aria-expanded="${state.menuId === conversation.id}">${icon("more")}</button>
      ${menu}
    </div>`;
}

function sidebar() {
  const groups = relativeGroup(state.conversations);
  return `<aside class="aic-side ${state.sidebarOpen ? "is-open" : ""}" aria-label="Your chats">
      <button type="button" class="aic-new" data-ai-chat="new">${chatIcon("plus")}<span>New chat</span></button>
      <label class="aic-search">${icon("search")}<input type="search" data-ai-chat-search placeholder="Search chats" value="${escapeHtml(state.search)}" aria-label="Search chats"></label>
      <nav class="aic-list">
        ${groups.map(([label, items]) => `<p class="aic-list-label">${label}</p>${items.map(listItem).join("")}`).join("")
          || `<p class="aic-list-empty">${state.search ? "No chats match your search." : "Your chats will appear here."}</p>`}
      </nav>
    </aside>`;
}

function userMessage(message, index) {
  if (state.editingId === String(message.id)) {
    return `<div class="aic-msg is-user"><form class="aic-edit" data-ai-chat-form="edit" data-id="${escapeHtml(message.id)}">
        <textarea name="message" rows="3" maxlength="4000" required>${escapeHtml(message.content)}</textarea>
        <div class="aic-edit-actions"><button type="button" class="ep-button ep-button-secondary" data-ai-chat="cancel-edit">Cancel</button><button type="submit" class="ep-button ep-button-primary">Update</button></div>
      </form></div>`;
  }
  return `<div class="aic-msg is-user">
      <button type="button" class="aic-icon-btn aic-edit-btn" data-ai-chat="edit" data-id="${escapeHtml(message.id)}" aria-label="Edit message" ${state.sending ? "disabled" : ""}>${chatIcon("pencil")}</button>
      <div class="aic-bubble">${escapeHtml(message.content).replace(/\n/g, "<br>")}${message.edited_at ? '<small class="aic-edited">Edited</small>' : ""}</div>
    </div>`;
}

function modelMessage(message, isLast) {
  const id = escapeHtml(message.id);
  return `<div class="aic-msg is-model">
      <span class="aic-avatar" aria-hidden="true">${icon("sparkles")}</span>
      <div class="aic-answer">
        <div class="aic-md">${renderMarkdown(message.content)}</div>
        <div class="aic-actions">
          <button type="button" class="aic-icon-btn ${message.rating === 1 ? "is-on" : ""}" data-ai-chat="rate" data-id="${id}" data-rating="${message.rating === 1 ? 0 : 1}" aria-label="Good response" aria-pressed="${message.rating === 1}">${chatIcon("thumb-up")}</button>
          <button type="button" class="aic-icon-btn ${message.rating === -1 ? "is-on" : ""}" data-ai-chat="rate" data-id="${id}" data-rating="${message.rating === -1 ? 0 : -1}" aria-label="Bad response" aria-pressed="${message.rating === -1}">${chatIcon("thumb-down")}</button>
          ${isLast ? `<button type="button" class="aic-icon-btn" data-ai-chat="regenerate" aria-label="Answer again" ${state.sending ? "disabled" : ""}>${icon("refresh")}</button>` : ""}
          <button type="button" class="aic-icon-btn" data-ai-chat="copy" data-id="${id}" aria-label="Copy response">${chatIcon("copy")}</button>
          ${message.model ? `<small class="aic-model">${escapeHtml(message.model)}</small>` : ""}
        </div>
      </div>
    </div>`;
}

function thread() {
  if (!state.activeId && !state.sending) {
    const name = (currentApiUser()?.name || "").split(" ")[0];
    return `<div class="aic-hello">
        <h2><span class="aic-gradient">Hello${name ? `, ${escapeHtml(name)}` : ""}</span></h2>
        <p>How can I help you today?</p>
        <div class="aic-chips">${suggestions().map(([text, iconName]) => `<button type="button" class="aic-chip" data-ai-chat="suggest" data-text="${escapeHtml(text)}"><span>${escapeHtml(text)}</span>${icon(iconName)}</button>`).join("")}</div>
        ${state.error ? `<div class="aic-error" role="alert">${icon("warning")}<span>${escapeHtml(state.error)}</span></div>` : ""}
      </div>`;
  }
  const lastModel = [...state.messages].reverse().find((item) => item.role === "model");
  const rows = state.messages.map((message, index) => message.role === "user"
    ? userMessage(message, index)
    : modelMessage(message, message === lastModel && index === state.messages.length - 1)).join("");
  const pending = state.sending
    ? `${state.pendingText ? `<div class="aic-msg is-user"><div class="aic-bubble">${escapeHtml(state.pendingText).replace(/\n/g, "<br>")}</div></div>` : ""}
       <div class="aic-msg is-model"><span class="aic-avatar is-thinking" aria-hidden="true">${icon("sparkles")}</span><div class="aic-answer"><div class="aic-thinking" role="status" aria-label="Thinking"><span></span><span></span><span></span></div></div></div>`
    : "";
  const error = state.error ? `<div class="aic-error" role="alert">${icon("warning")}<span>${escapeHtml(state.error)}</span></div>` : "";
  return `<div class="aic-thread">${rows}${pending}${error}</div>`;
}

function options(values, selected, labelFor = (value) => value) {
  return values.map((value) => `<option value="${escapeHtml(value)}" ${value === selected ? "selected" : ""}>${escapeHtml(labelFor(value))}</option>`).join("");
}

function composer() {
  const agent = state.active?.agent || state.newAgent;
  const subject = state.active?.subject || state.newSubject;
  const lessonOpen = state.route === "tutor" && !state.activeId
    && sessionStorage.getItem(learningContextKeys.course) && sessionStorage.getItem(learningContextKeys.lesson);
  const disabled = !state.ai.configured || state.sending;
  return `<form class="aic-composer" data-ai-chat-form="send">
      <div class="aic-box">
        <textarea name="message" rows="1" maxlength="4000" placeholder="${state.ai.configured ? (isParent() ? "Ask the parent assistant" : "Ask EduPilot AI") : "AI is not available right now"}" aria-label="Message" ${state.ai.configured ? "" : "disabled"}></textarea>
        <div class="aic-tools">
          <label class="aic-select" title="Assistant">${icon("sparkles")}<select data-ai-chat-setting="agent" aria-label="Assistant" ${state.agents.length < 2 ? "disabled" : ""}>${options(state.agents, agent, agentLabel)}</select></label>
          <label class="aic-select" title="Subject">${icon("book-open")}<select data-ai-chat-setting="subject" aria-label="Subject">${options(state.subjects, subject)}</select></label>
          ${lessonOpen ? `<button type="button" class="aic-lesson ${state.useLesson ? "is-on" : ""}" data-ai-chat="toggle-lesson" aria-pressed="${state.useLesson}">${icon("book")} ${state.useLesson ? "Using your open lesson" : "Lesson not used"}</button>` : ""}
          <button type="submit" class="aic-send" aria-label="Send message" ${disabled ? "disabled" : ""}>${chatIcon("send")}</button>
        </div>
      </div>
      ${hasConsent() ? "" : '<label class="aic-consent"><input type="checkbox" name="consent"><span>I understand my messages are sent to the configured AI provider and saved to my account.</span></label>'}
      <p class="aic-disclaimer">${state.ai.configured ? "AI can make mistakes, so check important answers with your teacher or a trusted adult. It does not award grades." : "The AI service is not configured on this server yet. Ask your administrator to add an AI key."}</p>
    </form>`;
}

function header() {
  const title = state.active?.title || "New chat";
  return `<header class="aic-head">
      <button type="button" class="aic-icon-btn aic-side-toggle" data-ai-chat="toggle-side" aria-label="Show chats">${chatIcon("sidebar")}</button>
      <div class="aic-head-title"><strong>${escapeHtml(title)}</strong>${state.active ? `<small>${escapeHtml(agentLabel(state.active.agent))} · ${escapeHtml(state.active.subject)}</small>` : ""}</div>
      ${state.active ? `<div class="aic-head-actions">
        <button type="button" class="aic-icon-btn" data-ai-chat="pin" data-id="${escapeHtml(state.active.id)}" aria-label="${state.active.pinned ? "Unpin chat" : "Pin chat"}" aria-pressed="${state.active.pinned}">${chatIcon("pin")}</button>
        <button type="button" class="aic-icon-btn" data-ai-chat="rename" data-id="${escapeHtml(state.active.id)}" aria-label="Rename chat">${chatIcon("pencil")}</button>
        <button type="button" class="aic-icon-btn" data-ai-chat="export" aria-label="Download chat">${icon("download")}</button>
        <button type="button" class="aic-icon-btn" data-ai-chat="ask-delete" data-id="${escapeHtml(state.active.id)}" aria-label="Delete chat">${chatIcon("trash")}</button>
      </div>` : ""}
    </header>`;
}

function deleteDialog() {
  if (!state.confirmDeleteId) return "";
  const conversation = state.conversations.find((item) => item.id === state.confirmDeleteId);
  return `<div class="aic-dialog-backdrop" data-ai-chat="cancel-delete"></div>
    <div class="aic-dialog" role="alertdialog" aria-modal="true" aria-labelledby="aic-delete-title">
      <h3 id="aic-delete-title">Delete chat?</h3>
      <p>“${escapeHtml(conversation?.title || "This chat")}” and all of its messages will be deleted. This can’t be undone.</p>
      <div class="aic-dialog-actions"><button type="button" class="ep-button ep-button-secondary" data-ai-chat="cancel-delete">Cancel</button><button type="button" class="ep-button aic-danger" data-ai-chat="delete" data-id="${escapeHtml(state.confirmDeleteId)}">Delete</button></div>
    </div>`;
}

function chatMarkup() {
  return `<div class="aic" data-ai-chat-root>
      ${sidebar()}
      ${state.sidebarOpen ? '<div class="aic-side-backdrop" data-ai-chat="toggle-side"></div>' : ""}
      <section class="aic-main">${header()}<div class="aic-scroll" data-ai-chat-scroll>${thread()}</div>${composer()}</section>
      ${deleteDialog()}
    </div>`;
}

function paint({ scroll = false, keepDraft = true } = {}) {
  const root = document.querySelector("[data-ai-chat-root]");
  if (!root || window.location.hash.slice(1) !== state.route) return;
  const draft = keepDraft ? root.querySelector('[data-ai-chat-form="send"] textarea')?.value ?? "" : "";
  const focused = document.activeElement?.matches?.("[data-ai-chat-search]");
  const caret = focused ? document.activeElement.selectionStart : null;
  const scroller = root.querySelector("[data-ai-chat-scroll]");
  const previousScroll = scroller?.scrollTop ?? 0;
  root.outerHTML = chatMarkup();
  const fresh = document.querySelector("[data-ai-chat-root]");
  const textarea = fresh.querySelector('[data-ai-chat-form="send"] textarea');
  if (textarea && draft) { textarea.value = draft; autosize(textarea); }
  if (focused) { const search = fresh.querySelector("[data-ai-chat-search]"); search.focus(); search.setSelectionRange(caret, caret); }
  const nextScroller = fresh.querySelector("[data-ai-chat-scroll]");
  if (nextScroller) nextScroller.scrollTop = !state.activeId && !state.sending ? 0 : scroll ? nextScroller.scrollHeight : previousScroll;
  fresh.querySelector(".aic-rename input, .aic-edit textarea")?.focus();
}

function autosize(textarea) {
  textarea.style.height = "auto";
  textarea.style.height = `${Math.min(textarea.scrollHeight, 220)}px`;
}

/* ---------- Data ---------- */

async function loadList() {
  const query = state.search ? `?q=${encodeURIComponent(state.search)}` : "";
  const data = await window.edupilotApi.request(`/api/ai/conversations${query}`);
  state.conversations = data.conversations;
  state.agents = data.agents;
  state.subjects = data.subjects;
  state.ai = data.ai;
}

async function loadActive() {
  if (!state.activeId) { state.active = null; state.messages = []; return; }
  try {
    const data = await window.edupilotApi.request(`/api/ai/conversations/${encodeURIComponent(state.activeId)}`);
    state.active = data.conversation;
    state.messages = data.messages;
  } catch {
    setActive(null);
  }
}

function setActive(id) {
  state.activeId = id;
  state.editingId = null;
  state.error = "";
  if (!id) { state.active = null; state.messages = []; sessionStorage.removeItem(activeKey(state.route)); }
  else sessionStorage.setItem(activeKey(state.route), id);
}

function applyResult(data) {
  state.active = data.conversation;
  state.messages = data.messages;
  setActive(data.conversation.id);
}

export async function renderAiChatPage(route) {
  const app = document.querySelector("#app");
  const info = pageInfo(route);
  const sameRoute = state.route === route;
  state.route = route;
  if (!sameRoute) {
    Object.assign(state, { search: "", menuId: null, renamingId: null, editingId: null, confirmDeleteId: null, sidebarOpen: false, error: "", sending: false, pendingText: "" });
    state.newAgent = info.agent;
    state.newSubject = info.subject;
    state.activeId = sessionStorage.getItem(activeKey(route));
  }
  app.innerHTML = window.appShared.renderShell(epPage(epLoadingState("Loading your chats…")), info.title, info.subtitle);
  try {
    await loadList();
    if (!state.agents.includes(state.newAgent)) state.newAgent = state.agents[0];
    await loadActive();
    if (window.location.hash.slice(1) !== route) return;
    app.innerHTML = window.appShared.renderShell(epPage(chatMarkup()), info.title, info.subtitle);
    const scroller = document.querySelector("[data-ai-chat-scroll]");
    if (scroller) scroller.scrollTop = state.activeId ? scroller.scrollHeight : 0;
  } catch (error) {
    if (window.location.hash.slice(1) !== route) return;
    app.innerHTML = window.appShared.renderShell(epPage(`<section class="ep-card ep-message"><h2>Chats unavailable</h2><p role="alert">${escapeHtml(error.message)}</p></section>`), info.title, info.subtitle);
  }
}

async function send(text) {
  const message = text.trim();
  if (!message || state.sending) return;
  const form = document.querySelector('[data-ai-chat-form="send"]');
  if (!hasConsent()) {
    if (!form?.querySelector('[name="consent"]')?.checked) {
      state.error = "Tick the box to confirm your messages may be sent to the AI provider.";
      paint();
      return;
    }
    localStorage.setItem(consentKey(), "yes");
  }
  state.sending = true;
  state.pendingText = message;
  state.error = "";
  if (form) form.querySelector("textarea").value = "";
  paint({ scroll: true, keepDraft: false });
  try {
    let data;
    if (state.activeId) {
      data = await window.edupilotApi.request(`/api/ai/conversations/${encodeURIComponent(state.activeId)}/messages`, { method: "POST", body: JSON.stringify({ message }) });
    } else {
      const lesson = state.route === "tutor" && state.useLesson
        ? { courseId: sessionStorage.getItem(learningContextKeys.course) || undefined, lessonId: sessionStorage.getItem(learningContextKeys.lesson) || undefined }
        : {};
      data = await window.edupilotApi.request("/api/ai/conversations", {
        method: "POST",
        body: JSON.stringify({ message, agent: state.newAgent, subject: state.newSubject, ...(lesson.courseId && lesson.lessonId ? lesson : {}) }),
      });
    }
    applyResult(data);
    state.sending = false;
    state.pendingText = "";
    await loadList();
    paint({ scroll: true, keepDraft: false });
  } catch (error) {
    state.sending = false;
    state.pendingText = "";
    state.error = error.message;
    paint({ scroll: true, keepDraft: false });
    const textarea = document.querySelector('[data-ai-chat-form="send"] textarea');
    if (textarea) { textarea.value = message; autosize(textarea); }
  }
}

async function runAndRefresh(request, { scroll = true } = {}) {
  state.sending = true;
  state.error = "";
  paint({ scroll });
  try {
    const data = await request();
    if (data?.conversation && data?.messages) applyResult(data);
    state.sending = false;
    await loadList();
  } catch (error) {
    state.sending = false;
    state.error = error.message;
  }
  paint({ scroll });
}

function exportChat() {
  if (!state.active) return;
  const lines = [`# ${state.active.title}`, "", `${agentLabel(state.active.agent)} · ${state.active.subject}`, ""];
  for (const message of state.messages) {
    lines.push(message.role === "user" ? "## You" : `## AI${message.model ? ` (${message.model})` : ""}`, "", message.content, "");
  }
  const blob = new Blob([lines.join("\n")], { type: "text/markdown;charset=utf-8" });
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = `${state.active.title.replace(/[^\w -]+/g, "").trim().slice(0, 60) || "chat"}.md`;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

/* ---------- Events ---------- */

let searchTimer = null;

document.addEventListener("click", async (event) => {
  const target = event.target.closest("[data-ai-chat]");
  if (!target || !event.target.closest("[data-ai-chat-root]")) {
    if (state.menuId && !event.target.closest(".aic-menu")) { state.menuId = null; paint(); }
    return;
  }
  const action = target.dataset.aiChat;
  const id = target.dataset.id;
  if (action !== "menu") state.menuId = null;
  if (action === "new") { setActive(null); state.sidebarOpen = false; paint(); document.querySelector('[data-ai-chat-form="send"] textarea')?.focus(); return; }
  if (action === "open") {
    setActive(id);
    state.sidebarOpen = false;
    await loadActive();
    paint({ scroll: true });
    return;
  }
  if (action === "menu") { state.menuId = state.menuId === id ? null : id; paint(); return; }
  if (action === "toggle-side") { state.sidebarOpen = !state.sidebarOpen; paint(); return; }
  if (action === "toggle-lesson") { state.useLesson = !state.useLesson; paint(); return; }
  if (action === "suggest") { await send(target.dataset.text || ""); return; }
  if (action === "rename") { state.renamingId = id; state.sidebarOpen = true; paint(); return; }
  if (action === "cancel-rename") { state.renamingId = null; paint(); return; }
  if (action === "ask-delete") { state.confirmDeleteId = id; paint(); return; }
  if (action === "cancel-delete") { state.confirmDeleteId = null; paint(); return; }
  if (action === "delete") {
    state.confirmDeleteId = null;
    try {
      await window.edupilotApi.request(`/api/ai/conversations/${encodeURIComponent(id)}`, { method: "DELETE" });
      if (state.activeId === id) setActive(null);
      await loadList();
      window.appShared.showDemoToast("Chat deleted.");
    } catch (error) { state.error = error.message; }
    paint();
    return;
  }
  if (action === "pin") {
    const conversation = state.conversations.find((item) => item.id === id) || state.active;
    try {
      await window.edupilotApi.request(`/api/ai/conversations/${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify({ pinned: !conversation?.pinned }) });
      await loadList();
      if (state.activeId === id) await loadActive();
      window.appShared.showDemoToast(conversation?.pinned ? "Chat unpinned." : "Chat pinned.");
    } catch (error) { state.error = error.message; }
    paint();
    return;
  }
  if (action === "edit") { state.editingId = id; paint(); return; }
  if (action === "cancel-edit") { state.editingId = null; paint(); return; }
  if (action === "regenerate") {
    await runAndRefresh(() => window.edupilotApi.request(`/api/ai/conversations/${encodeURIComponent(state.activeId)}/regenerate`, { method: "POST" }));
    return;
  }
  if (action === "rate") {
    try {
      const data = await window.edupilotApi.request(`/api/ai/conversations/${encodeURIComponent(state.activeId)}/messages/${encodeURIComponent(id)}/rating`, { method: "PUT", body: JSON.stringify({ rating: Number(target.dataset.rating) }) });
      const message = state.messages.find((item) => String(item.id) === String(id));
      if (message) message.rating = data.message.rating;
      if (data.message.rating) window.appShared.showDemoToast("Thanks for your feedback.");
    } catch (error) { state.error = error.message; }
    paint();
    return;
  }
  if (action === "copy") {
    const message = state.messages.find((item) => String(item.id) === String(id));
    try {
      await navigator.clipboard.writeText(message?.content || "");
      window.appShared.showDemoToast("Response copied.");
    } catch {
      window.appShared.showDemoToast("Copy is not available in this browser.");
    }
    return;
  }
  if (action === "export") exportChat();
});

document.addEventListener("submit", async (event) => {
  const form = event.target.closest("[data-ai-chat-form]");
  if (!form) return;
  event.preventDefault();
  const kind = form.dataset.aiChatForm;
  if (kind === "send") { await send(form.querySelector("textarea").value); return; }
  if (kind === "rename") {
    const title = form.querySelector('[name="title"]').value.trim();
    if (!title) return;
    try {
      await window.edupilotApi.request(`/api/ai/conversations/${encodeURIComponent(form.dataset.id)}`, { method: "PATCH", body: JSON.stringify({ title }) });
      state.renamingId = null;
      await loadList();
      if (state.activeId === form.dataset.id) await loadActive();
    } catch (error) { state.error = error.message; }
    paint();
    return;
  }
  if (kind === "edit") {
    const message = form.querySelector('[name="message"]').value.trim();
    if (!message) return;
    state.editingId = null;
    await runAndRefresh(() => window.edupilotApi.request(
      `/api/ai/conversations/${encodeURIComponent(state.activeId)}/messages/${encodeURIComponent(form.dataset.id)}`,
      { method: "PATCH", body: JSON.stringify({ message }) },
    ));
  }
});

document.addEventListener("keydown", (event) => {
  const textarea = event.target.closest?.('[data-ai-chat-form="send"] textarea');
  if (textarea && event.key === "Enter" && !event.shiftKey && !event.isComposing) {
    event.preventDefault();
    textarea.form.requestSubmit();
  }
  if (event.key === "Escape" && document.querySelector("[data-ai-chat-root]")) {
    if (state.confirmDeleteId || state.menuId || state.renamingId || state.editingId) {
      Object.assign(state, { confirmDeleteId: null, menuId: null, renamingId: null, editingId: null });
      paint();
    }
  }
});

document.addEventListener("input", (event) => {
  if (event.target.matches?.('[data-ai-chat-form="send"] textarea')) { autosize(event.target); return; }
  if (event.target.matches?.("[data-ai-chat-search]")) {
    state.search = event.target.value;
    clearTimeout(searchTimer);
    searchTimer = setTimeout(async () => {
      try { await loadList(); } catch (error) { state.error = error.message; }
      paint();
    }, 250);
  }
});

document.addEventListener("change", async (event) => {
  const select = event.target.closest?.("[data-ai-chat-setting]");
  if (!select) return;
  const setting = select.dataset.aiChatSetting;
  if (!state.activeId) {
    if (setting === "agent") state.newAgent = select.value; else state.newSubject = select.value;
    return;
  }
  try {
    const data = await window.edupilotApi.request(`/api/ai/conversations/${encodeURIComponent(state.activeId)}`, { method: "PATCH", body: JSON.stringify({ [setting]: select.value }) });
    state.active = data.conversation;
    await loadList();
  } catch (error) { state.error = error.message; }
  paint();
});

// Another tab or device changed this user's chats.
export async function handleAiChatRealtime(message) {
  if (message.type !== "ai-conversations-updated" || !aiChatRoutes.has(window.location.hash.slice(1))) return false;
  if (state.sending || state.renamingId || state.editingId) return true;
  try {
    await loadList();
    if (state.activeId && !state.conversations.some((item) => item.id === state.activeId) && !state.search) setActive(null);
    else if (message.conversationId && message.conversationId === state.activeId) await loadActive();
    paint();
  } catch (error) {
    console.error("Unable to refresh chats.", error);
  }
  return true;
}
