// Polls, events, @mentions, editing and "seen by" in the Messages screen.
// Server: chat-extras-routes.js. The Messages page (client/pages/messages.js) owns the window and the chat.
import { icon, escapeHtml } from "../utils.js";
import { epAvatar } from "./ui-kit.js";

let page = null; // { api, toast, closeMenus, getChat, getMessages, getModal, setModal, refreshChat, refreshList }

const MAX_OPTIONS = 12;
const reminders = [[0, "No reminder"], [15, "15 minutes before"], [60, "1 hour before"], [1440, "1 day before"]];
const answers = [["going", "Going"], ["maybe", "Maybe"], ["no", "Can't go"]];
const plural = (count, one, many) => `${count} ${count === 1 ? one : many}`;
const messagePath = (id, rest = "") => `/api/chat-messages/${encodeURIComponent(id)}${rest}`;
const chatPath = (rest) => `/api/chats/${encodeURIComponent(page.getChat().id)}${rest}`;
const send = (url, method, body = {}) => page.api(url, { method, body: JSON.stringify(body) });
const findMessage = (id) => page.getMessages().find((message) => message.id === id);
const dayTime = (value) => new Date(value).toLocaleString(undefined, { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
const timeOnly = (value) => new Date(value).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });

// The value a date-and-time field needs, in this person's own time zone.
function localInput(value) {
  if (!value) return "";
  const date = new Date(value);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}
const fromInput = (value) => (value ? new Date(value).toISOString() : null);

/* ---------- Message text ---------- */

const escapePattern = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// Links, mentions, *bold*, _italic_, ~strike~, `code`, lists and > quotes. Links, mentions and code are
// taken out first and put back at the end, so formatting never changes a link's address.
export function formatText(message) {
  const names = [...(message.mentions || []), ...(message.meta?.mentionAll ? ["all"] : [])].sort((a, b) => b.length - a.length);
  const pattern = new RegExp(`(\`\`\`[^]+?\`\`\`|\`[^\`\\n]+\`)|(https://[^\\s<]+)${names.length ? `|(@(?:${names.map(escapePattern).join("|")}))` : ""}`, "g");
  const kept = [];
  const keep = (html) => `\uE000${kept.push(html) - 1}\uE001`;
  const marked = message.body.replace(/[\uE000\uE001]/g, "").replace(pattern, (whole, code, link) => {
    if (code) return keep(`<code>${escapeHtml(code.replace(/^`+|`+$/g, ""))}</code>`);
    const text = escapeHtml(whole);
    return keep(link ? `<a href="${text}" target="_blank" rel="noopener noreferrer nofollow">${text}</a>` : `<span class="mc-mention">${text}</span>`);
  });
  const style = (text) => [["*", "strong"], ["_", "em"], ["~", "s"]].reduce((html, [mark, tag]) => (
    html.replace(new RegExp(`(^|[^\\p{L}\\p{N}${escapePattern(mark)}])${escapePattern(mark)}(\\S(?:[^${escapePattern(mark)}\\n]*\\S)?)${escapePattern(mark)}(?![\\p{L}\\p{N}${escapePattern(mark)}])`, "gu"), `$1<${tag}>$2</${tag}>`)), text);
  let html = "";
  let block = true;
  for (const line of marked.split("\n")) {
    const special = line.match(/^(> |[-*] |\d{1,3}\. )(.*\S.*)$/);
    if (special) {
      const [, mark, text] = special;
      html += mark === "> " ? `<span class="mc-line-quote">${style(escapeHtml(text))}</span>` : `<span class="mc-line-item"><b>${/\d/.test(mark) ? mark.trim() : "•"}</b><span>${style(escapeHtml(text))}</span></span>`;
    } else html += `${block ? "" : "\n"}${style(escapeHtml(line))}`;
    block = Boolean(special);
  }
  return html.replace(/\uE000(\d+)\uE001/g, (_, index) => kept[index]);
}

/* ---------- Poll and event cards ---------- */

function pollCard(message) {
  const { poll } = message;
  const id = escapeHtml(message.id);
  const most = Math.max(1, ...poll.options.map((option) => option.count));
  const notes = [poll.multiple ? "Choose one or more" : "Choose one", poll.anonymous ? "Anonymous" : "", poll.closed ? "Ended" : poll.closesAt ? `Ends ${dayTime(poll.closesAt)}` : ""].filter(Boolean);
  return `<div class="mc-poll"><strong class="mc-card-title">${escapeHtml(message.body)}</strong><small>${escapeHtml(notes.join(" · "))}</small>
      <div class="mc-poll-options" role="group" aria-label="Answers">${poll.options.map((option, index) => `<button type="button" class="mc-poll-option ${option.mine ? "is-mine" : ""}" data-cx-vote="${id}" data-option="${index}" aria-pressed="${option.mine}" ${poll.closed ? "disabled" : ""}>
        <span class="mc-poll-mark ${poll.multiple ? "is-square" : ""}">${option.mine ? icon("check") : ""}</span><span class="mc-poll-text">${escapeHtml(option.text)}</span><b>${option.count}</b>
        <i style="width:${Math.round((option.count / most) * 100)}%"></i></button>`).join("")}</div>
      <div class="mc-card-foot"><span>${plural(poll.voters, "vote", "votes")}</span>
        ${poll.canSeeVoters ? `<button type="button" data-cx-votes="${id}">View votes</button>` : ""}
        ${poll.canClose ? `<button type="button" data-cx-close-poll="${id}">End poll</button>` : ""}</div></div>`;
}

function eventCard(message) {
  const { event } = message;
  const id = escapeHtml(message.id);
  const sameDay = event.endsAt && new Date(event.endsAt).toDateString() === new Date(event.startsAt).toDateString();
  const open = !event.cancelled && !event.over;
  return `<div class="mc-event ${event.cancelled ? "is-cancelled" : ""}"><strong class="mc-card-title">${icon("calendar")}<span>${escapeHtml(message.body)}</span></strong>
      <small>${escapeHtml(dayTime(event.startsAt))}${event.endsAt ? ` – ${escapeHtml(sameDay ? timeOnly(event.endsAt) : dayTime(event.endsAt))}` : ""}</small>
      ${event.place ? `<small>${escapeHtml(event.place)}</small>` : ""}
      ${event.details ? `<p class="mc-text">${escapeHtml(event.details)}</p>` : ""}
      ${event.cancelled ? '<small class="mc-event-state">This event was cancelled</small>' : event.over ? '<small class="mc-event-state">This event is over</small>' : ""}
      ${open ? `<div class="mc-event-answers" role="group" aria-label="Are you going?">${answers.map(([value, label]) => `<button type="button" class="${event.mine === value ? "is-mine" : ""}" aria-pressed="${event.mine === value}" data-cx-answer="${id}" data-answer="${value}">${label}</button>`).join("")}</div>` : ""}
      <div class="mc-card-foot"><span>${event.going} going${event.maybe ? ` · ${event.maybe} maybe` : ""}</span>
        ${event.canSeeAnswers ? `<button type="button" data-cx-answers="${id}">View answers</button>` : ""}
        ${event.canChange ? `<button type="button" data-cx-edit-event="${id}">Change</button><button type="button" data-cx-cancel-event="${id}">Cancel event</button>` : ""}</div></div>`;
}

// The card for a poll or event, or "" for any other message.
export function extraCard(message) {
  return message.poll ? pollCard(message) : message.event ? eventCard(message) : "";
}

export function extraMenuItems(message) {
  const chat = page.getChat();
  return [
    message.canEdit ? `<button type="button" data-cx-edit="${escapeHtml(message.id)}">${icon("pencil")}Edit</button>` : "",
    chat.group && (chat.isAdmin || message.canSeeReaders) ? `<button type="button" data-cx-seen="${escapeHtml(message.id)}">${icon("eye")}Seen by</button>` : "",
  ];
}

export function attachItems() {
  return page.getChat().group ? `<button type="button" data-cx-new="poll">${icon("chart")}Poll</button><button type="button" data-cx-new="event">${icon("calendar")}Event</button>` : "";
}

/* ---------- Windows ---------- */

const foot = (label, back = "Cancel") => `<p class="mock-feedback" role="status"></p>
      <div class="mc-modal-actions"><button type="button" class="ep-button ep-button-secondary" data-mc-action="close-modal">${back}</button><button type="submit" class="ep-button ep-button-primary">${label}</button></div></form>`;

const optionField = (index) => `<input name="option" maxlength="100" aria-label="Answer ${index + 1}" placeholder="Answer ${index + 1}" ${index < 2 ? "required" : ""}>`;

function pollWindow() {
  return `<form data-cx-form="poll" class="mc-modal-form"><h2>${icon("chart")}New poll</h2>
      <label class="ep-field"><span>Question</span><input name="question" required maxlength="255"></label>
      <div class="ep-field"><span>Answers</span><div class="cx-options" data-cx-options>${[0, 1, 2].map(optionField).join("")}</div></div>
      <label class="mc-switch"><input type="checkbox" name="multiple"><span><strong>Allow more than one answer</strong></span></label>
      <label class="mc-switch"><input type="checkbox" name="anonymous"><span><strong>Anonymous</strong><small>No one can see who voted for what, not even admins.</small></span></label>
      <label class="ep-field"><span>End time <em>(optional)</em></span><input type="datetime-local" name="closesAt" min="${localInput(Date.now())}"></label>${foot("Send poll")}`;
}

function eventWindow({ message }) {
  const event = message?.event;
  return `<form data-cx-form="event" class="mc-modal-form"><h2>${icon("calendar")}${event ? "Change event" : "New event"}</h2>
      <label class="ep-field"><span>Name</span><input name="title" required maxlength="100" value="${escapeHtml(message?.body || "")}" placeholder="For example, Parents evening"></label>
      <label class="ep-field"><span>Starts</span><input type="datetime-local" name="startsAt" required value="${localInput(event?.startsAt)}"></label>
      <label class="ep-field"><span>Ends <em>(optional)</em></span><input type="datetime-local" name="endsAt" value="${localInput(event?.endsAt)}"></label>
      <label class="ep-field"><span>Place <em>(optional)</em></span><input name="place" maxlength="120" value="${escapeHtml(event?.place || "")}" placeholder="For example, School hall"></label>
      <label class="ep-field"><span>Details <em>(optional)</em></span><textarea name="details" rows="3" maxlength="1000">${escapeHtml(event?.details || "")}</textarea></label>
      <label class="ep-field"><span>Remind people who are going</span><select name="reminder">${reminders.map(([value, label]) => `<option value="${value}" ${value === (event?.reminder ?? 60) ? "selected" : ""}>${label}</option>`).join("")}</select></label>${foot(event ? "Save" : "Send event")}`;
}

function editWindow({ message }) {
  return `<form data-cx-form="edit" class="mc-modal-form"><h2>${icon("pencil")}Edit message</h2>
      <label class="ep-field"><span class="sr-only">Message</span><textarea name="body" rows="4" maxlength="2000" required>${escapeHtml(message.body)}</textarea></label>
      <p class="tc-muted">Everyone will see that it was edited.</p>${foot("Save")}`;
}

function namesWindow({ title, sections }) {
  return `<div class="mc-modal-form"><h2>${icon("users")}${escapeHtml(title)}</h2>
      ${!sections ? '<p class="tc-muted">Loading…</p>' : `<div class="cx-names">${sections.map(({ label, count, names }) => `<h3 class="mc-members-title">${escapeHtml(label)} <span>${count}</span></h3>
        ${names.length ? `<ul class="mc-member-list">${names.map((name) => `<li><span class="mc-avatar is-small">${epAvatar(name)}</span><span class="mc-member-copy"><strong>${escapeHtml(name)}</strong></span></li>`).join("")}</ul>` : ""}${count > names.length && names.length ? `<p class="tc-muted">and ${count - names.length} more</p>` : ""}`).join("")}</div>`}
      <div class="mc-modal-actions"><button type="button" class="ep-button ep-button-primary" data-mc-action="close-modal">Close</button></div></div>`;
}

export const chatExtraModals = { "cx-poll": pollWindow, "cx-event": eventWindow, "cx-edit": editWindow, "cx-names": namesWindow };

async function showNames(title, load) {
  const modal = { type: "cx-names", title, sections: null };
  page.setModal(modal);
  try {
    modal.sections = await load();
  } catch (error) {
    if (page.getModal() === modal) page.setModal(null);
    throw error;
  }
  if (page.getModal() === modal) page.setModal(modal);
}

/* ---------- Mentions ---------- */

// Names picked in the message box: name -> key. The server turns keys into people.
const picked = new Map();
let suggest = null; // { start, items, active }
let lookup = 0;

// What the server needs for the mentions still present in the text.
export function mentionsIn(body) {
  return { all: /(^|\s)@all\b/.test(body), keys: [...picked].filter(([name]) => body.includes(`@${name}`)).map(([, key]) => key) };
}

export function clearMentions() {
  picked.clear();
  closeSuggest();
}

function closeSuggest() {
  lookup += 1;
  suggest = null;
  document.querySelector("#cx-suggest")?.remove();
}

function drawSuggest() {
  document.querySelector("#cx-suggest")?.remove();
  const composer = document.querySelector("#mc-composer");
  if (!suggest?.items.length || !composer) return;
  composer.insertAdjacentHTML("afterbegin", `<ul class="cx-suggest" id="cx-suggest" role="listbox" aria-label="People to mention">${suggest.items.map((item, index) => `<li role="option" aria-selected="${index === suggest.active}"><button type="button" tabindex="-1" class="${index === suggest.active ? "is-active" : ""}" data-cx-mention="${index}">${item.key ? epAvatar(item.name) : `<span class="mc-avatar mc-avatar-group is-class">${icon("users")}</span>`}<span>${escapeHtml(item.name)}</span>${item.key ? "" : "<small>Everyone here</small>"}</button></li>`).join("")}</ul>`);
}

async function updateSuggest(input) {
  const before = input.value.slice(0, input.selectionStart);
  const match = before.match(/(?:^|\s)@([^\s@]*(?: [^\s@]*)?)$/);
  if (!match) return closeSuggest();
  const request = ++lookup;
  const typed = match[1];
  const data = await page.api(chatPath(`/mentionable?q=${encodeURIComponent(typed)}`)).catch(() => null);
  if (request !== lookup || !data) return undefined;
  const items = [...(data.canMentionAll && "all".startsWith(typed.toLowerCase()) ? [{ name: "all", key: "" }] : []), ...data.people];
  suggest = { start: before.length - typed.length - 1, items, active: 0 };
  return drawSuggest();
}

function chooseMention(index) {
  const input = document.querySelector("#mc-input");
  const item = suggest.items[index];
  const end = input.selectionStart;
  input.setRangeText(`@${item.name} `, suggest.start, end, "end");
  if (item.key) picked.set(item.name, item.key);
  closeSuggest();
  input.focus();
}

// Runs before the page's own keys, so Enter picks a name instead of sending.
document.addEventListener("keydown", (event) => {
  if (!suggest?.items.length || !event.target.matches?.("#mc-input")) return;
  const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
  if (step) {
    suggest.active = (suggest.active + step + suggest.items.length) % suggest.items.length;
    drawSuggest();
  } else if (event.key === "Enter" || event.key === "Tab") chooseMention(suggest.active);
  else if (event.key === "Escape") closeSuggest();
  else return;
  event.preventDefault();
  event.stopImmediatePropagation();
}, true);

document.addEventListener("input", (event) => {
  if (event.target.matches("#mc-input") && page?.getChat()?.group) void updateSuggest(event.target);
  // There is always one empty answer to fill in, up to the limit.
  if (event.target.matches("[data-cx-options] input")) {
    const list = event.target.parentElement;
    if (list.lastElementChild.value && list.children.length < MAX_OPTIONS) list.insertAdjacentHTML("beforeend", optionField(list.children.length));
  }
});

/* ---------- Actions ---------- */

const actions = {
  cxNew(kind) {
    document.querySelectorAll(".mc-attach-menu").forEach((menu) => { menu.hidden = true; });
    page.setModal({ type: `cx-${kind}` });
  },
  cxMention: (index) => chooseMention(Number(index)),
  cxEdit: (id) => page.setModal({ type: "cx-edit", message: findMessage(id) }),
  cxEditEvent: (id) => page.setModal({ type: "cx-event", message: findMessage(id) }),
  async cxVote(id, { option }) {
    const { poll } = findMessage(id);
    const index = Number(option);
    const mine = poll.options.flatMap((item, position) => (item.mine ? [position] : []));
    const had = mine.includes(index);
    const options = poll.multiple ? (had ? mine.filter((item) => item !== index) : [...mine, index]) : had ? [] : [index];
    await send(messagePath(id, "/vote"), "POST", { options });
    await page.refreshChat();
  },
  async cxAnswer(id, { answer }) {
    await send(messagePath(id, "/answer"), "POST", { answer });
    await page.refreshChat();
  },
  async cxClosePoll(id) {
    if (!window.confirm("End this poll? No one can vote after that.")) return;
    page.toast((await send(messagePath(id, "/close-poll"), "POST")).message);
    await page.refreshChat();
  },
  async cxCancelEvent(id) {
    if (!window.confirm("Cancel this event? People who said they are going will be told.")) return;
    page.toast((await send(messagePath(id, "/event"), "PATCH", { cancel: true })).message);
    await page.refreshChat();
  },
  cxVotes: (id) => showNames("Votes", async () => (await page.api(messagePath(id, "/votes"))).options.map(({ text, names }) => ({ label: text, count: names.length, names }))),
  cxAnswers: (id) => showNames("Who is going", async () => {
    const data = await page.api(messagePath(id, "/answers"));
    return answers.map(([value, label]) => ({ label, count: data.answers[value].length, names: data.answers[value] }));
  }),
  cxSeen: (id) => showNames("Seen by", async () => {
    const data = await page.api(messagePath(id, "/seen"));
    return [{ label: "Seen", count: data.seenCount, names: data.seen }, { label: "Not seen yet", count: data.waitingCount, names: data.waiting }];
  }),
};

document.addEventListener("click", async (event) => {
  const button = event.target.closest("button");
  const action = button && page && Object.keys(actions).find((name) => name in button.dataset);
  if (!action) {
    if (suggest && !event.target.closest("#mc-composer")) closeSuggest();
    return;
  }
  button.disabled = true;
  if (button.closest(".mc-msg-menu")) page.closeMenus();
  try {
    await actions[action](button.dataset[action], button.dataset);
  } catch (error) {
    page.toast(error.message);
  }
  button.disabled = false;
});

const forms = {
  poll: (fields, form) => send(chatPath("/polls"), "POST", {
    question: fields.question.value, options: [...form.querySelectorAll('[name="option"]')].map((input) => input.value),
    multiple: fields.multiple.checked, anonymous: fields.anonymous.checked, closesAt: fromInput(fields.closesAt.value),
  }),
  event(fields) {
    const { message } = page.getModal();
    const body = { title: fields.title.value, details: fields.details.value, place: fields.place.value, startsAt: fromInput(fields.startsAt.value), endsAt: fromInput(fields.endsAt.value), reminder: Number(fields.reminder.value) };
    return message ? send(messagePath(message.id, "/event"), "PATCH", body) : send(chatPath("/events"), "POST", body);
  },
  edit: (fields) => send(messagePath(page.getModal().message.id), "PATCH", { body: fields.body.value }),
};

document.addEventListener("submit", async (event) => {
  const form = event.target.closest("[data-cx-form]");
  if (!form) return;
  event.preventDefault();
  const submit = form.querySelector('button[type="submit"]');
  submit.disabled = true;
  form.querySelector(".mock-feedback").textContent = "";
  try {
    page.toast((await forms[form.dataset.cxForm](form.elements, form)).message);
    page.setModal(null);
    await page.refreshChat();
    page.refreshList();
  } catch (error) {
    form.querySelector(".mock-feedback").textContent = error.message;
    submit.disabled = false;
  }
});

export function connectChatExtras(context) {
  page = context;
}
