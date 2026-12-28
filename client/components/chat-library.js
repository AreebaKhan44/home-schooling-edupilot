// Finding and saving things from one chat: search, the gallery of photos, files and links, and export.
// Server: chat-library-routes.js. The Messages page (client/pages/messages.js) owns the window and the chat.
import { icon, escapeHtml, searchWords } from "../utils.js";
import { block, downloadButton, registerDownload } from "./document-download.js";

let page = null; // same context as community-admin.js
const chatPath = (rest) => `/api/chats/${encodeURIComponent(page.getChat().id)}${rest}`;
const when = (value) => new Date(value).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });

/* ---------- Search ---------- */

// The found words in bold.
function marked(text, q) {
  const words = searchWords(q).map((word) => word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  if (!words.length) return escapeHtml(text);
  return text.split(new RegExp(`(${words.join("|")})`, "gi")).map((part, index) => (index % 2 ? `<mark>${escapeHtml(part)}</mark>` : escapeHtml(part))).join("");
}

function searchResults({ q, results, hasMore }) {
  if (!q.trim()) return '<p class="tc-muted">Type a word, a file name or a person\'s name.</p>';
  if (!results) return '<p class="tc-muted">Searching…</p>';
  if (!results.length) return '<p class="tc-muted">No messages found.</p>';
  return `<ul class="cl-results">${results.map((item) => `<li><button type="button" data-mc-jump="${escapeHtml(item.id)}"><span><strong>${escapeHtml(item.senderName)}</strong><time>${escapeHtml(when(item.createdAt))}</time></span><span class="cl-found">${marked(item.text, q)}</span></button></li>`).join("")}</ul>
      ${hasMore ? '<p class="tc-muted">Only the newest 50 are shown. Add a word to find older ones.</p>' : ""}`;
}

function searchWindow(modal) {
  return `<div class="mc-modal-form"><h2>${icon("search")}Search this chat</h2>
      <label class="mc-search"><span class="sr-only">Search this chat</span>${icon("search")}<input type="search" data-cl-search maxlength="80" placeholder="Search messages" value="${escapeHtml(modal.q)}"></label>
      <div id="cl-results" class="cl-scroll" aria-live="polite">${searchResults(modal)}</div>
      <div class="mc-modal-actions"><button type="button" class="ep-button ep-button-secondary" data-mc-action="close-modal">Close</button></div></div>`;
}

export function openSearch() {
  page.setModal({ type: "chat-search", q: "", results: [], hasMore: false });
}

let timer = null;
let latest = 0;
document.addEventListener("input", (event) => {
  if (!event.target.matches("[data-cl-search]")) return;
  const modal = page.getModal();
  const request = ++latest;
  modal.q = event.target.value;
  modal.results = null;
  const draw = () => {
    const list = document.querySelector("#cl-results");
    if (list && request === latest) list.innerHTML = searchResults(modal);
  };
  draw();
  clearTimeout(timer);
  if (!modal.q.trim()) return;
  timer = setTimeout(async () => {
    try {
      const found = await page.api(chatPath(`/search?q=${encodeURIComponent(modal.q)}`));
      if (request !== latest) return;
      Object.assign(modal, found);
      draw();
    } catch (error) {
      page.toast(error.message);
    }
  }, 250);
});

/* ---------- Photos, files and links ---------- */

const galleryTabs = [["media", "Media"], ["docs", "Documents"], ["links", "Links"]];
const nothing = { media: "No photos or videos yet.", docs: "No documents yet.", links: "No links yet." };
const about = (item) => `<small>${escapeHtml(item.senderName)} · ${escapeHtml(when(item.createdAt))}</small>`;
const showButton = (item) => `<button type="button" class="cl-show" data-mc-jump="${escapeHtml(item.id)}">Show in chat</button>`;
const fileUrl = (item) => `/api/chat-media/${encodeURIComponent(item.id)}`;

const galleryItem = {
  media: (item) => `<li><button type="button" data-mc-view="${escapeHtml(item.id)}" ${item.kind === "video" ? "data-video" : ""} aria-label="${item.kind === "video" ? "Video" : "Photo"} from ${escapeHtml(item.senderName)}, ${escapeHtml(when(item.createdAt))}">${item.kind === "video" ? `<video src="${fileUrl(item)}" preload="metadata" muted></video>${icon("play")}` : `<img src="${fileUrl(item)}" alt="" loading="lazy">`}</button></li>`,
  docs: (item) => `<li><a class="mc-doc" href="${fileUrl(item)}?download=1">${icon("file")}<span><strong>${escapeHtml(item.fileName)}</strong>${about(item)}</span></a>${showButton(item)}</li>`,
  links: (item) => `<li><span class="cl-links">${item.links.map((link) => link.replace(/[).,!?*_~]+$/, "")).map((link) => `<a href="${escapeHtml(link)}" target="_blank" rel="noopener noreferrer nofollow">${escapeHtml(link)}</a>`).join("")}${about(item)}</span>${showButton(item)}</li>`,
};

function galleryWindow({ kind, items, hasMore }) {
  return `<div class="mc-modal-form cl-gallery"><h2>${icon("image")}Media, documents and links</h2>
      <div class="mc-filters" role="tablist">${galleryTabs.map(([key, label]) => `<button type="button" role="tab" aria-selected="${key === kind}" class="${key === kind ? "is-active" : ""}" data-cl-tab="${key}">${label}</button>`).join("")}</div>
      <div class="cl-scroll">${!items ? '<p class="tc-muted">Loading…</p>' : items.length ? `<ul class="cl-${kind === "media" ? "grid" : "files"}">${items.map(galleryItem[kind]).join("")}</ul>` : `<p class="tc-muted">${nothing[kind]}</p>`}
      ${hasMore ? '<div class="mc-older"><button type="button" data-cl-older>Show older</button></div>' : ""}</div>
      <div class="mc-modal-actions"><button type="button" class="ep-button ep-button-secondary" data-mc-action="close-modal">Close</button></div></div>`;
}

export async function openGallery(kind = "media", before = null) {
  const old = before ? page.getModal().items : [];
  const modal = { type: "chat-gallery", kind, items: before ? old : null, hasMore: false };
  page.setModal(modal);
  try {
    const found = await page.api(chatPath(`/gallery?kind=${kind}${before ? `&before=${encodeURIComponent(before)}` : ""}`));
    if (page.getModal() !== modal) return;
    Object.assign(modal, { items: [...old, ...found.items], hasMore: found.hasMore });
    page.setModal(modal);
  } catch (error) {
    page.toast(error.message);
  }
}

document.addEventListener("click", (event) => {
  const button = event.target.closest?.("[data-cl-tab], [data-cl-older]");
  if (!button) return;
  if (button.dataset.clTab) void openGallery(button.dataset.clTab);
  else void openGallery(page.getModal().kind, page.getModal().items.at(-1).createdAt);
});

/* ---------- Export ---------- */

function exportWindow() {
  return `<div class="mc-modal-form"><h2>${icon("download")}Export chat</h2>
      <label class="ep-field"><span>Messages</span><select data-cl-count><option value="100">Last 100</option><option value="500" selected>Last 500</option><option value="1000">Last 1,000</option><option value="5000">Last 5,000</option></select></label>
      <p class="tc-muted">The file has the words, names and times. Photos, videos and files are only named in it; download them from the chat.</p>
      <div class="mc-modal-actions"><button type="button" class="ep-button ep-button-secondary" data-mc-action="close-modal">Close</button>${downloadButton("chat-export", { label: "Choose a format", tone: "primary" })}</div></div>`;
}

registerDownload("chat-export", async () => {
  const chat = page.getChat();
  const { messages, hasMore } = await page.api(chatPath(`/export?count=${document.querySelector("[data-cl-count]").value}`));
  if (!messages.length) throw new Error("There are no messages to export.");
  const time = (value) => new Date(value).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
  return {
    title: `Chat: ${chat.other.name}`, fileName: `chat-${chat.other.name}`,
    meta: [["Messages", `${messages.length}${hasMore ? " (newest)" : ""}`], ["From", when(messages[0].createdAt)], ["To", when(messages.at(-1).createdAt)]],
    blocks: [block.table(["Date", "Time", "From", "Message"], messages.map((item) => [when(item.createdAt), time(item.createdAt), item.senderName, item.text]), { primary: true })],
  };
});

export const libraryModals = { "chat-search": searchWindow, "chat-gallery": galleryWindow, "chat-export": exportWindow };

export function connectChatLibrary(context) {
  page = context;
}
