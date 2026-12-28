// Teacher Connect, phase 4: Messages for parents, students and teachers.
// Chat list, conversation, photos / videos / documents, voice messages,
// replies, reactions, stars, delete for me / everyone, typing, presence,
// read ticks, privacy settings, block / report, and LiveKit voice & video calls.
import { icon, escapeHtml, hasWords } from "../utils.js";
import { currentApiUser } from "../session.js";
import { epAvatar, epLoadingState } from "../components/ui-kit.js";
import { refreshCommunityCard } from "../components/community-card.js";
import { communityModal, connectCommunities, emptyCommunities, newCommunityButton, openCommunityInfo } from "../components/community-admin.js";
import { communityGroupActions, communityGroupModals, connectCommunityGroups, leftCommunityRows, nestCommunities } from "../components/community-groups.js";
import { connectChatInvites, followInvite, inviteModals, openInvite, requestsBanner, showInvite } from "../components/chat-invites.js";
import { connectChatOptions, emojiButton, forwardedLabel, moreReactions, optionMenuItems, optionModals, pinnedBanners } from "../components/chat-options.js";
import { connectChatLibrary, libraryModals, openGallery, openSearch } from "../components/chat-library.js";
import { connectChatPersonal, emptyFilter, forgetSounds, inFilter, listFilters, listTop, newListButton, personalMenuItems, personalModals, playMessageSound, wallpaperOf } from "../components/chat-personal.js";
import { cameraItem, cameraModals, connectChatCamera, roundVideo } from "../components/chat-camera.js";
import { sticker } from "../components/stickers.js";
import { callBanner, callButton, callModals, connectGroupCalls, followCallLink, inGroupCall, linkMenuItem, ringGroupCall, showCallLink } from "../components/group-calls.js";
import { attachItems, chatExtraModals, clearMentions, connectChatExtras, extraCard, extraMenuItems, formatText, mentionsIn } from "../components/chat-extras.js";
import { classGroupModal, connectClassGroups, emptyGroups, leftGroupRows, newGroupButton, openGroupInfo } from "../components/class-groups.js";

export const messagesRoutes = new Set(["messages"]);
const partModals = { ...chatExtraModals, ...inviteModals, ...libraryModals, ...optionModals, ...personalModals, ...cameraModals, ...callModals };

const ACTIVE_KEY = "edupilotActiveChat";
const state = {
  list: null, filter: "all", q: "", starred: null,
  chat: null, messages: [], hasMore: false, reactions: [],
  replyTo: null, menuId: null, chatMenu: false, modal: null, typingUntil: 0, typingName: "",
  pendingFile: null, recording: null, lastTypingSent: 0, sending: false,
};
const call = { active: null, room: null, muted: false, cameraOff: false, sharing: false, timer: null, startedAt: 0, ring: null };

function api(path, options) {
  return window.edupilotApi.request(path, options);
}
function me() {
  return Number(currentApiUser()?.id);
}
function toast(message) {
  window.appShared.showDemoToast(message);
}
function activeId() {
  return sessionStorage.getItem(ACTIVE_KEY) || "";
}
function onMessages() {
  return window.location.hash.slice(1) === "messages";
}

/* ---------- Formatting ---------- */

function clock(value) {
  return new Date(value).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
}
function dayLabel(value) {
  const date = new Date(value);
  const today = new Date();
  const yesterday = new Date(Date.now() - 86400000);
  if (date.toDateString() === today.toDateString()) return "Today";
  if (date.toDateString() === yesterday.toDateString()) return "Yesterday";
  return date.toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long", year: date.getFullYear() === today.getFullYear() ? undefined : "numeric" });
}
function listTime(value) {
  if (!value) return "";
  const date = new Date(value);
  if (date.toDateString() === new Date().toDateString()) return clock(value);
  if (Date.now() - date.getTime() < 6 * 86400000) return date.toLocaleDateString(undefined, { weekday: "short" });
  return date.toLocaleDateString(undefined, { day: "numeric", month: "short" });
}
function lastSeen(other) {
  if (other.online) return "online";
  if (!other.lastSeenAt) return "";
  const date = new Date(other.lastSeenAt);
  const today = date.toDateString() === new Date().toDateString();
  return `last seen ${today ? "today" : date.toLocaleDateString(undefined, { day: "numeric", month: "short" })} at ${clock(other.lastSeenAt)}`;
}
function duration(ms) {
  const seconds = Math.max(0, Math.round(ms / 1000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}
function fileSize(bytes) {
  if (!bytes) return "";
  return bytes > 1048576 ? `${(bytes / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;
}
function isAdmin() {
  return ["admin", "system"].includes(currentApiUser()?.role);
}
function isTeacher() {
  return ["teacher", "tutor"].includes(currentApiUser()?.role);
}
function avatar(person, size = "") {
  if (person.group && !person.photoUrl) return `<span class="mc-avatar mc-avatar-group ${person.role === "community" ? "" : "is-class"} ${size}">${icon(person.role === "community" ? "megaphone" : "users")}</span>`;
  return person.photoUrl
    ? `<img class="mc-avatar ${size}" src="${escapeHtml(person.photoUrl)}" alt="">`
    : `<span class="mc-avatar ${size}">${epAvatar(person.name)}</span>`;
}
function tickMark(tick) {
  if (!tick) return "";
  const label = { sent: "Sent", delivered: "Delivered", read: "Read" }[tick];
  const double = tick !== "sent";
  return `<span class="mc-tick mc-tick-${tick}" aria-label="${label}" title="${label}"><svg viewBox="0 0 18 12" aria-hidden="true"><path d="M1 6.5 4.5 10 11 2"/>${double ? '<path d="M7 6.5 10.5 10 17 2"/>' : ""}</svg></span>`;
}

/* ---------- Chat list ---------- */

function visibleChats(chats = state.list?.chats) {
  return (chats || [])
    .filter((chat) => inFilter(chat, state.filter))
    .filter((chat) => hasWords(`${chat.other.name} ${chat.lastMessage?.text || ""}`, state.q));
}

function chatRow(chat) {
  const last = chat.lastMessage;
  const status = chat.status === "request" ? '<span class="mc-pill">Request sent</span>' : chat.status === "declined" ? '<span class="mc-pill mc-pill-muted">Not accepted</span>' : "";
  return `<li class="${chat.nested ? "is-nested" : ""}"><button type="button" class="mc-row ${chat.id === activeId() ? "is-active" : ""}" data-mc-open="${escapeHtml(chat.id)}">
    <span class="mc-row-avatar">${avatar(chat.other)}${chat.other.online ? '<i class="mc-online" aria-label="online"></i>' : ""}</span>
    <span class="mc-row-body">
      <span class="mc-row-top"><strong>${escapeHtml(chat.other.name)}</strong><time>${escapeHtml(listTime(chat.lastMessageAt))}</time></span>
      <span class="mc-row-bottom"><span class="mc-row-text">${last?.mine ? "You: " : chat.group && last ? `${escapeHtml(last.senderName || "Admin")}: ` : ""}${escapeHtml(last?.text || (chat.memberCount ? `${chat.audienceLabel} · ${chat.memberCount} ${chat.memberCount === 1 ? "member" : "members"}` : "No messages yet"))}</span>
        ${status}${chat.muted ? `<span class="mc-row-icon" title="Muted">${icon("bell")}</span>` : ""}${chat.liveCall ? `<span class="mc-row-icon is-live" title="Call going on">${icon("headset")}</span>` : ""}${chat.favourite ? `<span class="mc-row-icon" title="Favourite">${icon("star")}</span>` : ""}${chat.pinned ? '<span class="mc-row-icon" title="Pinned">📌</span>' : ""}${chat.mentioned ? '<span class="mc-unread" aria-label="You were mentioned">@</span>' : ""}${chat.unread ? `<span class="mc-unread" aria-label="${chat.unread} unread">${chat.unread}</span>` : chat.markedUnread ? '<span class="mc-unread is-mark" role="img" aria-label="Marked as unread"></span>' : ""}</span>
    </span>
  </button></li>`;
}

function renderList() {
  if (!state.list) return epLoadingState("Loading chats…");
  if (state.filter === "starred") {
    if (!state.starred) return epLoadingState("Loading starred messages…");
    return state.starred.length
      ? `<ul class="mc-rows">${state.starred.map((item) => `<li><button type="button" class="mc-row mc-row-star" data-mc-open="${escapeHtml(item.conversationId)}">
          <span class="mc-row-body"><span class="mc-row-top"><strong>${escapeHtml(item.senderName)} · ${escapeHtml(item.chatName)}</strong><time>${escapeHtml(listTime(item.createdAt))}</time></span>
          <span class="mc-row-text">★ ${escapeHtml(item.preview || "")}</span></span></button></li>`).join("")}</ul>`
      : '<p class="mc-empty-list">No starred messages. Use ★ Star on any message to keep it here.</p>';
  }
  const chats = visibleChats();
  const communities = nestCommunities(visibleChats(state.list.communities));
  const children = state.filter === "all"
    ? (state.list.childChats || []).filter((chat) => hasWords(`${chat.child} ${chat.other.name} ${chat.lastMessage?.text || ""}`, state.q)) : [];
  const top = listTop(state.filter, state.q);
  const empty = emptyFilter(state.filter) || (state.filter === "archived" ? "No archived chats." : state.filter === "unread" ? "No unread chats." : state.q ? "No chats match your search."
    : ["parent", "student"].includes(currentApiUser()?.role) ? "No chats yet. Message a teacher from their profile in Find teachers." : "No chats yet.");
  const classGroups = visibleChats(state.list.groups);
  const left = state.filter === "archived" ? (state.list.leftGroups || []).filter((group) => hasWords(`${group.name} ${group.teacherName}`, state.q)) : [];
  const leftCommunities = state.filter === "archived" ? (state.list.leftCommunities || []).filter((item) => hasWords(`${item.name} ${item.parentName || ""}`, state.q)) : [];
  const groups = [
    communities.length ? `<h3 class="mc-list-heading">${icon("megaphone")}Communities</h3><ul class="mc-rows">${communities.map(chatRow).join("")}</ul>`
      : isAdmin() && state.filter === "all" && !state.q ? emptyCommunities() : "",
    classGroups.length ? `<h3 class="mc-list-heading">${icon("users")}Groups</h3><ul class="mc-rows">${classGroups.map(chatRow).join("")}</ul>`
      : isTeacher() && state.filter === "all" && !state.q ? `<h3 class="mc-list-heading">${icon("users")}Groups</h3>${emptyGroups()}` : "",
    left.length ? `<h3 class="mc-list-heading">${icon("users")}Groups you left</h3>${leftGroupRows(left)}` : "",
    leftCommunities.length ? `<h3 class="mc-list-heading">${icon("megaphone")}Communities you left</h3>${leftCommunityRows(leftCommunities)}` : "",
  ].join("");
  if (groups && (isAdmin() || (!chats.length && (state.filter !== "all" || state.q)))) return top + groups;
  return `${top}${groups}${groups ? `<h3 class="mc-list-heading">${icon("message")}Chats</h3>` : ""}
    ${chats.length ? `<ul class="mc-rows">${chats.map(chatRow).join("")}</ul>` : children.length && state.q ? "" : `<p class="mc-empty-list">${escapeHtml(empty)}</p>`}
    ${children.length ? `<h3 class="mc-list-heading">${icon("shield")}Your children's chats <span>read only</span></h3>
      <ul class="mc-rows">${children.map((chat) => `<li><button type="button" class="mc-row ${chat.id === activeId() ? "is-active" : ""}" data-mc-open="${escapeHtml(chat.id)}">
        <span class="mc-row-avatar">${avatar(chat.other)}</span>
        <span class="mc-row-body"><span class="mc-row-top"><strong>${escapeHtml(chat.child)} ↔ ${escapeHtml(chat.other.name)}</strong><time>${escapeHtml(listTime(chat.lastMessageAt))}</time></span>
        <span class="mc-row-text">${escapeHtml(chat.lastMessage?.text || "No messages yet")}</span></span></button></li>`).join("")}</ul>` : ""}`;
}

function renderSidebar() {
  const filters = [["all", "All"], ["unread", "Unread"], ...listFilters(), ["archived", "Archived"], ["starred", "Starred"]];
  const unread = [...(state.list?.chats || []), ...(state.list?.communities || []), ...(state.list?.groups || [])].filter((chat) => inFilter(chat, "unread")).length;
  return `<div class="mc-side-head"><h2>Chats</h2>
      <span class="mc-side-actions">${isTeacher() ? newGroupButton() : isAdmin() ? newCommunityButton() : ""}<button type="button" class="mc-icon-button" data-mc-action="settings" aria-label="Privacy settings" title="Privacy settings">${icon("settings")}</button></span></div>
    <label class="mc-search"><span class="sr-only">Search chats</span>${icon("search")}<input type="search" data-mc-search value="${escapeHtml(state.q)}" placeholder="Search chats" maxlength="80"></label>
    <div class="mc-filters" role="tablist" aria-label="Chat filters">${filters.map(([key, label]) => `<button type="button" role="tab" aria-selected="${state.filter === key}" class="${state.filter === key ? "is-active" : ""}" data-mc-filter="${escapeHtml(key)}">${escapeHtml(label)}${key === "unread" && unread ? ` <span>${unread}</span>` : ""}</button>`).join("")}${newListButton()}</div>
    <div class="mc-list" id="mc-list">${renderList()}</div>`;
}

/* ---------- Conversation ---------- */

function presenceLine() {
  const chat = state.chat;
  if (state.typingUntil > Date.now()) return `<span class="mc-typing">${chat.group ? `${escapeHtml(state.typingName || "Someone")} is typing…` : "typing…"}</span>`;
  if (chat.group) return `${escapeHtml(chat.audienceLabel)} · ${chat.memberCount} ${chat.memberCount === 1 ? "member" : "members"}`;
  if (chat.readOnly) return "Read only · you can see this because you are the parent";
  const learners = chat.other.learners?.length ? `Parent of ${chat.other.learners.join(", ")}` : "";
  return escapeHtml(lastSeen(chat.other) || learners || (chat.other.role === "student" ? "Student" : chat.other.role === "parent" ? "Parent" : "Teacher"));
}

function renderReply(reply) {
  if (!reply) return "";
  const labels = { image: "📷 Photo", video: "🎬 Video", document: "📄 Document", voice: "🎤 Voice message", call: "📞 Call" };
  const text = reply.deleted ? "This message was deleted" : reply.body || labels[reply.kind] || "";
  // A private reply shows the group message it answers.
  if (reply.chatName) return `<div class="mc-quote"><strong>${reply.senderId === me() ? "You" : escapeHtml(reply.senderName)} · ${escapeHtml(reply.chatName)}</strong><span>${escapeHtml(text)}</span></div>`;
  return `<button type="button" class="mc-quote" data-mc-jump="${escapeHtml(reply.id)}"><strong>${reply.senderId === me() ? "You" : escapeHtml(reply.senderName)}</strong><span>${escapeHtml(text)}</span></button>`;
}

function renderMedia(message) {
  if (!message.hasMedia) return "";
  const src = `/api/chat-media/${encodeURIComponent(message.id)}`;
  if (message.kind === "image") return `<button type="button" class="mc-media-image" data-mc-view="${escapeHtml(message.id)}"><img src="${src}" alt="Photo" loading="lazy"></button>`;
  if (message.kind === "video" && message.meta?.round) return roundVideo(message, src, duration(message.durationMs || 0));
  if (message.kind === "video") return `<video class="mc-media-video" src="${src}" controls ${state.chat.canShare ? "" : 'controlslist="nodownload"'} preload="metadata"></video>`;
  if (message.kind === "voice") return `<div class="mc-voice">${icon("mic")}<audio src="${src}" controls preload="metadata"></audio><span>${escapeHtml(duration(message.durationMs || 0))}</span></div>`;
  return `<a class="mc-doc" href="${src}?download=1">${icon("file")}<span><strong>${escapeHtml(message.fileName || "Document")}</strong><small>${escapeHtml(fileSize(message.sizeBytes))} · Download</small></span></a>`;
}

function renderCall(message) {
  const meta = message.meta || {};
  const mine = message.senderId === me();
  const kind = meta.video ? "video" : "voice";
  const text = meta.status === "ended" ? `${meta.video ? "Video" : "Voice"} call · ${duration((meta.durationSec || 0) * 1000)}`
    : meta.status === "declined" ? (mine ? `${meta.video ? "Video" : "Voice"} call declined` : `You declined a ${kind} call`)
      : mine ? `No answer · ${kind} call` : `Missed ${kind} call`;
  return `<li class="mc-system" id="m-${escapeHtml(message.id)}"><span class="${meta.status === "missed" && !mine ? "is-missed" : ""}">${meta.video ? "📹" : "📞"} ${escapeHtml(text)} · ${escapeHtml(clock(message.createdAt))}</span></li>`;
}

function renderMessage(message) {
  if (message.kind === "call") return renderCall(message);
  const mine = message.senderId === me();
  if (message.kind === "notice") return `<li class="mc-system" id="m-${escapeHtml(message.id)}"><span>${mine ? "You" : escapeHtml(message.senderName)} ${escapeHtml(message.body)}</span></li>`;
  const showName = state.chat.readOnly || (!mine && message.senderId !== state.chat.other.id);
  const reactions = {};
  for (const reaction of message.reactions || []) (reactions[reaction.emoji] ||= []).push(reaction);
  const chips = state.chat.group ? (message.reactions || []).map((item) => `<button type="button" class="mc-reaction ${item.mine ? "is-mine" : ""}" data-mc-react="${escapeHtml(message.id)}" data-emoji="${item.mine ? "" : escapeHtml(item.emoji)}" aria-label="${escapeHtml(item.emoji)} ${item.count}">${escapeHtml(item.emoji)}${item.count > 1 ? `<span>${item.count}</span>` : ""}</button>`).join("") : Object.entries(reactions).map(([emoji, list]) => `<button type="button" class="mc-reaction ${list.some((r) => r.userId === me()) ? "is-mine" : ""}" data-mc-react="${escapeHtml(message.id)}" data-emoji="${list.some((r) => r.userId === me()) ? "" : escapeHtml(emoji)}" title="${escapeHtml(list.map((r) => r.name).join(", "))}">${emoji}${list.length > 1 ? `<span>${list.length}</span>` : ""}</button>`).join("");
  const body = message.deletedAt
    ? `<p class="mc-deleted">🚫 ${mine ? "You deleted this message" : "This message was deleted"}</p>`
    : `${forwardedLabel(message)}${renderReply(message.privateReply || message.replyTo)}${renderMedia(message)}${extraCard(message) || (message.meta?.sticker ? sticker(message.meta.sticker) : "") || (message.body ? `<p class="mc-text">${formatText(message)}</p>` : "")}`;
  const canAct = !state.chat.readOnly && !message.deletedAt;
  return `<li class="mc-msg ${mine ? "is-mine" : ""} ${state.menuId === message.id ? "has-menu" : ""} ${message.mentionsMe ? "is-mention" : ""} ${message.editedAt ? "is-edited" : ""} ${message.meta?.sticker || message.meta?.round ? "is-bare" : ""}" id="m-${escapeHtml(message.id)}">
    <div class="mc-bubble">
      ${showName ? `<span class="mc-sender">${escapeHtml(message.senderName)}${message.senderTag ? `<small>${escapeHtml(message.senderTag)}</small>` : ""}</span>` : ""}
      ${body}
      <span class="mc-meta">${message.starred ? '<span class="mc-star" aria-label="Starred">★</span>' : ""}${message.editedAt && !message.deletedAt ? "<span>Edited</span>" : ""}<time datetime="${escapeHtml(message.createdAt)}">${escapeHtml(clock(message.createdAt))}</time>${mine ? tickMark(message.tick) : ""}</span>
      ${canAct || (!message.deletedAt && state.chat.readOnly) ? `<button type="button" class="mc-msg-more" data-mc-menu="${escapeHtml(message.id)}" aria-label="Message options" aria-expanded="${state.menuId === message.id}">${icon("chevron")}</button>` : ""}
      ${state.menuId === message.id ? renderMessageMenu(message) : ""}
    </div>
    ${chips ? `<div class="mc-reactions">${chips}</div>` : ""}
  </li>`;
}

function renderMessageMenu(message) {
  const chat = state.chat;
  const accepted = chat.status === "accepted" && (chat.canReact ?? chat.canSend);
  const items = [];
  if (!chat.readOnly) {
    if (accepted) items.push(`<div class="mc-react-row" role="group" aria-label="React">${state.reactions.map((emoji) => `<button type="button" data-mc-react="${escapeHtml(message.id)}" data-emoji="${escapeHtml(emoji)}" aria-label="React ${emoji}">${emoji}</button>`).join("")}${moreReactions(message)}</div>`);
    if (chat.canSend || chat.canReply) items.push(`<button type="button" data-mc-msg-action="reply">${icon("arrow")}Reply</button>`);
    if (message.body && !message.meta?.sticker) items.push(`<button type="button" data-mc-msg-action="copy">${icon("file")}Copy</button>`);
    items.push(...optionMenuItems({ ...message, mine: message.senderId === me() }));
    items.push(`<button type="button" data-mc-msg-action="star">${message.starred ? "☆ Unstar" : "★ Star"}</button>`);
    items.push(...extraMenuItems(message));
    if (message.hasMedia && (chat.canShare || message.kind === "document")) items.push(`<a href="/api/chat-media/${encodeURIComponent(message.id)}?download=1">${icon("download")}Download</a>`);
    items.push(`<button type="button" data-mc-msg-action="delete-me">${icon("close")}Delete for me</button>`);
    if (message.canDeleteForEveryone) items.push(`<button type="button" data-mc-msg-action="delete-everyone" class="is-danger">${icon("close")}Delete for everyone</button>`);
  }
  if (message.senderId !== me() && (!chat.group || chat.classGroup || (chat.posting === "everyone" && !chat.canManage))) items.push(`<button type="button" data-mc-msg-action="report" class="is-danger">${icon("flag")}Report</button>`);
  return `<div class="mc-menu mc-msg-menu" role="menu" data-message-id="${escapeHtml(message.id)}">${items.join("")}</div>`;
}

function renderThread() {
  if (!state.messages.length) return `<li class="mc-system"><span>${state.chat.status === "request" ? "Say hello and tell the teacher what you need." : "No messages yet."}</span></li>`;
  let lastDay = "";
  const rows = [];
  for (const message of state.messages) {
    const day = new Date(message.createdAt).toDateString();
    if (day !== lastDay) {
      rows.push(`<li class="mc-day"><span>${escapeHtml(dayLabel(message.createdAt))}</span></li>`);
      lastDay = day;
    }
    rows.push(renderMessage(message));
  }
  return `${state.hasMore ? '<li class="mc-older"><button type="button" data-mc-action="older">Load earlier messages</button></li>' : ""}${rows.join("")}`;
}

function renderBanner() {
  const chat = state.chat;
  const banners = callBanner(chat) + requestsBanner(chat) + pinnedBanners(chat);
  if (banners) return banners;
  if (chat.readOnly) return `<div class="mc-banner">${icon("shield")}<span>You are viewing your child's chat with the teacher. You can report or block the teacher from the menu.</span></div>`;
  if (chat.status === "request") return `<div class="mc-banner mc-banner-warn">${icon("info")}<span>Message request · the teacher hasn't accepted yet. Text only${chat.messagesLeft !== undefined && chat.messagesLeft !== null ? ` · ${chat.messagesLeft} ${chat.messagesLeft === 1 ? "message" : "messages"} left until they reply` : ""}.</span></div>`;
  return "";
}

function renderComposer() {
  const chat = state.chat;
  if (!chat.canSend && !(chat.canReply && state.replyTo)) {
    return `<div class="mc-cannot">${icon("lock")}<span>${escapeHtml(chat.reason || "You can't send messages here.")}</span>${chat.blockedByMe ? '<button type="button" class="ep-button ep-button-secondary" data-mc-action="unblock">Unblock</button>' : ""}</div>`;
  }
  if (state.recording) {
    return `<div class="mc-recording"><button type="button" class="mc-icon-button" data-mc-action="record-cancel" aria-label="Cancel recording">${icon("close")}</button>
      <span class="mc-rec-dot" aria-hidden="true"></span><span class="mc-rec-time" id="mc-rec-time">0:00</span><span class="mc-rec-label">Recording voice message…</span>
      <button type="button" class="mc-send" data-mc-action="record-send" aria-label="Send voice message">${icon("send")}</button></div>`;
  }
  const reply = state.replyTo ? `<div class="mc-reply-bar"><div><strong>${state.replyTo.senderId === me() ? "You" : escapeHtml(state.replyTo.senderName)}${state.replyTo.privateFrom ? ` · ${escapeHtml(state.replyTo.privateFrom)}` : ""}</strong><span>${escapeHtml(state.replyTo.body || { image: "📷 Photo", video: "🎬 Video", document: "📄 Document", voice: "🎤 Voice message" }[state.replyTo.kind] || "")}</span></div><button type="button" class="mc-icon-button" data-mc-action="cancel-reply" aria-label="Cancel reply">${icon("close")}</button></div>` : "";
  const pending = state.pendingFile ? `<div class="mc-file-tray">
      ${state.pendingFile.previewUrl ? (state.pendingFile.kind === "video" ? `<video src="${state.pendingFile.previewUrl}" muted></video>` : `<img src="${state.pendingFile.previewUrl}" alt="">`) : `<span class="mc-file-icon">${icon("file")}</span>`}
      <div><strong>${escapeHtml(state.pendingFile.file.name)}</strong><small>${escapeHtml(fileSize(state.pendingFile.file.size))}</small><input type="text" id="mc-caption" maxlength="1000" placeholder="Add a caption (optional)"></div>
      <button type="button" class="mc-icon-button" data-mc-action="cancel-file" aria-label="Remove file">${icon("close")}</button>
      <button type="button" class="mc-send" data-mc-action="send-file" aria-label="Send file">${icon("send")}</button></div>` : "";
  const extras = chat.canMedia ? `<div class="mc-attach">
      <button type="button" class="mc-icon-button" data-mc-action="attach" aria-label="Attach" aria-expanded="false">${icon("file-up")}</button>
      <div class="mc-menu mc-attach-menu" hidden>
        <button type="button" data-mc-pick="media">${icon("eye")}Photo, video or GIF</button>
        <button type="button" data-mc-pick="document">${icon("file")}Document</button>
        ${cameraItem()}
        ${attachItems()}
      </div>
      <input type="file" id="mc-pick-media" accept="image/png,image/jpeg,image/webp,image/gif,video/mp4,video/webm" hidden>
      <input type="file" id="mc-pick-document" accept=".pdf,.docx,.xlsx,.pptx" hidden>
    </div>` : "";
  return `${reply}${pending}<form class="mc-compose" data-mc-form="send">
      ${extras}${emojiButton()}
      <label class="sr-only" for="mc-input">Message</label>
      <textarea id="mc-input" name="body" rows="1" maxlength="2000" placeholder="${chat.status === "request" ? "Write your message request…" : "Type a message"}"></textarea>
      ${chat.canMedia ? `<button type="button" class="mc-send mc-mic" data-mc-action="record" aria-label="Record voice message">${icon("mic")}</button>` : ""}
      <button type="submit" class="mc-send mc-submit" aria-label="Send" ${chat.canMedia ? "hidden" : ""}>${icon("send")}</button>
    </form>`;
}

// A community itself, not a group inside one and not a teacher's group.
function isCommunity(chat) {
  return chat.group && !chat.classGroup && !chat.parentId;
}

function renderChatMenu() {
  const chat = state.chat;
  const items = [];
  if (chat.group) items.push(`<button type="button" data-mc-action="community-info">${icon("info")}${chat.classGroup || chat.parentId ? "Group info" : "Community info"}</button>`);
  if (isCommunity(chat)) items.push(`<button type="button" data-mc-action="community-groups">${icon("users")}Groups</button>`);
  if (chat.canInvite && chat.canShareInvite) items.push(`<button type="button" data-mc-action="invite">${icon("user-plus")}Invite link and QR code</button>`);
  items.push(`<button type="button" data-mc-action="search">${icon("search")}Search</button>`);
  items.push(`<button type="button" data-mc-action="gallery">${icon("image")}Media, documents and links</button>`);
  if (chat.other.teacherId) items.push(`<button type="button" data-mc-action="view-profile">${icon("user-round")}View teacher profile</button>`);
  if (!chat.readOnly) {
    items.push(`<button type="button" data-mc-action="pin">📌 ${chat.pinned ? "Unpin chat" : "Pin chat"}</button>`);
    items.push(chat.mutedUntil && new Date(chat.mutedUntil) > new Date()
      ? `<button type="button" data-mc-mute="0">${icon("bell")}Unmute</button>`
      : `<div class="mc-menu-group"><span>${icon("bell")}Mute</span><button type="button" data-mc-mute="8">8 hours</button><button type="button" data-mc-mute="168">1 week</button><button type="button" data-mc-mute="-1">Always</button></div>`);
    items.push(...personalMenuItems(chat));
    items.push(`<button type="button" data-mc-action="archive">${icon("folder-open")}${chat.archived ? "Unarchive" : "Archive chat"}</button>`);
    items.push(`<button type="button" data-mc-action="clear">${icon("refresh")}Clear chat</button>`);
  }
  items.push(linkMenuItem(chat));
  if (chat.canShare) items.push(`<button type="button" data-mc-action="export">${icon("download")}Export chat</button>`);
  if (chat.classGroup && !chat.canManage) items.push(`<button type="button" data-mc-action="report" class="is-danger">${icon("flag")}Report group</button>`);
  if (chat.group) return `<div class="mc-menu mc-chat-menu" role="menu">${items.join("")}</div>`;
  items.push(`<button type="button" data-mc-action="report" class="is-danger">${icon("flag")}Report</button>`);
  items.push(chat.blockedByMe
    ? `<button type="button" data-mc-action="unblock">${icon("ban")}Unblock</button>`
    : `<button type="button" data-mc-action="block" class="is-danger">${icon("ban")}Block ${escapeHtml(chat.readOnly ? "teacher" : chat.other.name)}</button>`);
  return `<div class="mc-menu mc-chat-menu" role="menu">${items.join("")}</div>`;
}

function renderMain() {
  if (!state.chat && isAdmin()) {
    return `<div class="mc-placeholder">${icon("megaphone")}<h2>Communities</h2><p>Choose a community to post a message, or press + to create one. Everyone in it sees the message on their dashboard and in Messages.</p><p class="mc-placeholder-note">${icon("info")}Open a community and press its name to change its photo, members and settings.</p></div>`;
  }
  if (!state.chat) {
    return `<div class="mc-placeholder">${icon("message")}<h2>Your messages</h2><p>Choose a chat to start. Messages between families and teachers stay inside EduPilot.</p><p class="mc-placeholder-note">${icon("shield")}Phone numbers and emails are never shared.</p></div>`;
  }
  const chat = state.chat;
  return `<header class="mc-head">
      <button type="button" class="mc-icon-button mc-back" data-mc-action="back" aria-label="Back to chats">${icon("arrow")}</button>
      ${avatar(chat.other, "is-small")}
      ${chat.group ? `<button type="button" class="mc-head-copy mc-head-info" data-mc-action="community-info" title="${chat.classGroup || chat.parentId ? "Group info" : "Community info"}">` : '<div class="mc-head-copy">'}<strong>${escapeHtml(chat.other.name)}</strong><span id="mc-presence">${presenceLine()}</span>${chat.group ? "</button>" : "</div>"}
      <div class="mc-head-actions">
        ${isCommunity(chat) ? `<button type="button" class="mc-icon-button" data-mc-action="community-groups" aria-label="Groups in this community" title="Groups in this community">${icon("users")}</button>` : ""}
        ${callButton(chat)}
        ${chat.canCall ? `<button type="button" class="mc-icon-button" data-mc-call="audio" aria-label="Voice call" title="Voice call">${icon("headset")}</button>
          <button type="button" class="mc-icon-button" data-mc-call="video" aria-label="Video call" title="Video call">${icon("video")}</button>` : ""}
        <button type="button" class="mc-icon-button" data-mc-action="chat-menu" aria-label="Chat options" aria-expanded="${state.chatMenu}">${icon("more")}</button>
        ${state.chatMenu ? renderChatMenu() : ""}
      </div>
    </header>
    <div class="mc-banners">${renderBanner()}</div>
    <ol class="mc-thread" id="mc-thread" aria-live="polite">${renderThread()}</ol>
    <footer class="mc-composer" id="mc-composer">${renderComposer()}</footer>`;
}

function renderModal() {
  const modal = state.modal;
  if (!modal) return "";
  let content = "";
  if (modal.type === "settings") {
    const settings = state.list?.settings || { showLastSeen: true, readReceipts: true };
    content = `<form data-mc-form="settings" class="mc-modal-form"><h2>${icon("lock")}Privacy</h2>
      <label class="mc-switch"><input type="checkbox" name="showLastSeen" ${settings.showLastSeen ? "checked" : ""}><span><strong>Last seen and online</strong><small>If you turn this off, you won't see other people's either.</small></span></label>
      <label class="mc-switch"><input type="checkbox" name="readReceipts" ${settings.readReceipts ? "checked" : ""}><span><strong>Read receipts</strong><small>Blue ticks. If you turn this off, you won't see them from others.</small></span></label>
      <div class="mc-modal-actions"><button type="button" class="ep-button ep-button-secondary" data-mc-action="close-modal">Cancel</button><button type="submit" class="ep-button ep-button-primary">Save</button></div></form>`;
  } else if (modal.type === "report") {
    const count = modal.messageIds.length;
    content = `<form data-mc-form="report" class="mc-modal-form"><h2>${icon("flag")}Report</h2>
      <p class="tc-muted">${count ? `The ${count === 1 ? "message you chose" : `${count} messages you chose`} will be sent to the EduPilot safety team.` : "The last 10 messages of this chat will be sent to the EduPilot safety team. To report one message, use Report on that message."} Nothing else from your chats is shared.</p>
      <label class="ep-field"><span>Reason</span><select name="reason" required><option value="">Choose a reason</option>${state.chat.reportReasons.map((reason) => `<option>${escapeHtml(reason)}</option>`).join("")}</select></label>
      <label class="ep-field"><span>What happened? <em>(optional)</em></span><textarea name="details" rows="3" maxlength="1000"></textarea></label>
      ${state.chat.group ? "" : `<label class="ft-toggle"><input type="checkbox" name="block" value="1" ${state.chat.blockedByMe ? "disabled" : ""}><span>Also block</span></label>`}
      <p class="mock-feedback" role="status"></p>
      <div class="mc-modal-actions"><button type="button" class="ep-button ep-button-secondary" data-mc-action="close-modal">Cancel</button><button type="submit" class="ep-button ep-button-danger">Send report</button></div></form>`;
  } else if (modal.type === "community" || modal.type === "new-community") {
    content = communityModal(modal);
  } else if (partModals[modal.type]) {
    content = partModals[modal.type](modal);
  } else if (communityGroupModals[modal.type]) {
    content = communityGroupModals[modal.type](modal);
  } else if (modal.type === "new-group" || modal.type === "group-info") {
    content = classGroupModal(modal);
  } else if (modal.type === "image") {
    const src = `/api/chat-media/${encodeURIComponent(modal.id)}`;
    content = `<div class="mc-lightbox">${modal.video ? `<video src="${src}" controls autoplay ${state.chat?.canShare ? "" : 'controlslist="nodownload"'}></video>` : `<img src="${src}" alt="Photo">`}<div class="mc-modal-actions"><button type="button" class="ep-button ep-button-secondary" data-mc-jump="${escapeHtml(modal.id)}">Show in chat</button>${state.chat?.canShare ? `<a class="ep-button ep-button-secondary" href="/api/chat-media/${encodeURIComponent(modal.id)}?download=1">${icon("download")}Download</a>` : ""}<button type="button" class="ep-button ep-button-primary" data-mc-action="close-modal">Close</button></div></div>`;
  }
  return `<div class="mc-modal" role="dialog" aria-modal="true" data-mc-backdrop>${content}</div>`;
}

/* ---------- Rendering into the page ---------- */

function shell() {
  const page = `<div class="mc-app ${state.chat ? "has-active" : ""}" id="mc-app">
    <aside class="mc-sidebar" id="mc-sidebar">${renderSidebar()}</aside>
    <section class="mc-main" id="mc-main" data-wall="${wallpaperOf(state.chat)}">${renderMain()}</section>
    <div id="mc-modal-root">${renderModal()}</div>
  </div>`;
  document.querySelector("#app").innerHTML = isAdmin()
    ? window.appShared.renderShell(page, "Community", "POST TO EVERYONE OR TO ONE GROUP")
    : window.appShared.renderShell(page, "Messages", "CHATS WITH TEACHERS AND FAMILIES");
  scrollThreadToEnd();
}

function updateList() {
  const sidebar = document.querySelector("#mc-sidebar");
  if (!sidebar) return;
  const search = document.activeElement?.matches?.("[data-mc-search]");
  const caret = search ? document.activeElement.selectionStart : 0;
  sidebar.innerHTML = renderSidebar();
  if (search) {
    const input = sidebar.querySelector("[data-mc-search]");
    input.focus();
    input.setSelectionRange(caret, caret);
  }
}

function updateMain({ keepComposer = false, keepScroll = false } = {}) {
  const main = document.querySelector("#mc-main");
  if (!main) return;
  document.querySelector("#mc-app")?.classList.toggle("has-active", Boolean(state.chat));
  main.dataset.wall = wallpaperOf(state.chat);
  const thread = document.querySelector("#mc-thread");
  const nearBottom = thread ? thread.scrollHeight - thread.scrollTop - thread.clientHeight < 120 : true;
  const previousScroll = thread?.scrollTop || 0;
  const previousHeight = thread?.scrollHeight || 0;
  if (keepComposer && document.querySelector("#mc-composer") && state.chat) {
    const head = main.querySelector(".mc-head");
    const fresh = document.createElement("div");
    fresh.innerHTML = renderMain();
    head?.replaceWith(fresh.querySelector(".mc-head"));
    main.querySelector(".mc-banners").replaceWith(fresh.querySelector(".mc-banners"));
    main.querySelector("#mc-thread").innerHTML = renderThread();
    // Keep what is being typed, unless this person has just gained or lost the right to send.
    if (Boolean(main.querySelector(".mc-cannot")) !== Boolean(fresh.querySelector(".mc-cannot"))) {
      main.querySelector("#mc-composer").innerHTML = renderComposer();
    }
  } else {
    main.innerHTML = renderMain();
  }
  const next = document.querySelector("#mc-thread");
  if (!next) return;
  if (keepScroll === "older") next.scrollTop = next.scrollHeight - previousHeight + previousScroll;
  else if (keepScroll && !nearBottom) next.scrollTop = previousScroll;
  else scrollThreadToEnd();
}

function updateModal() {
  const root = document.querySelector("#mc-modal-root");
  if (root) root.innerHTML = renderModal();
  root?.querySelector("select, input, button")?.focus();
}

function scrollThreadToEnd() {
  const thread = document.querySelector("#mc-thread");
  if (thread) thread.scrollTop = thread.scrollHeight;
}

async function loadList() {
  state.list = await api("/api/chats");
  // A list that was deleted, or locked chats that closed again.
  if (state.filter === "locked" ? !state.list.lock.open : state.filter.startsWith("list:") && !state.list.lists.some((list) => `list:${list.id}` === state.filter)) state.filter = "all";
  if (state.filter === "starred") state.starred = (await api("/api/chats/starred")).messages;
}

async function loadChat(id, { before = null } = {}) {
  const data = await api(`/api/chats/${encodeURIComponent(id)}${before ? `?before=${encodeURIComponent(before)}` : ""}`);
  if (before) {
    state.messages = [...data.messages, ...state.messages];
  } else {
    state.messages = data.messages;
  }
  state.chat = data.chat;
  state.hasMore = data.hasMore;
  state.reactions = data.reactions;
}

export async function renderMessagesPage() {
  const user = currentApiUser();
  if (!user || !["parent", "student", "teacher", "tutor", "admin", "system"].includes(user.role)) {
    document.querySelector("#app").innerHTML = window.appShared.renderShell('<section class="ep-card ep-message"><h2>Messages</h2><p>Messages are for parents, students, teachers and tutors.</p></section>', "Messages", "CHATS");
    return;
  }
  state.chat = null;
  state.menuId = null;
  state.chatMenu = false;
  // The page is drawn twice while the app starts; an invitation that is already open stays open.
  if (state.modal?.type !== "chat-join") state.modal = null;
  shell();
  try {
    await loadList();
    if (activeId()) {
      try {
        await loadChat(activeId());
      } catch {
        sessionStorage.removeItem(ACTIVE_KEY);
        state.chat = null;
      }
    }
    if (!onMessages()) return;
    shell();
    if (state.chat) document.querySelector("#mc-input")?.focus();
    await showInvite();
    await showCallLink();
  } catch (error) {
    if (!onMessages()) return;
    document.querySelector("#mc-main").innerHTML = `<div class="mc-placeholder"><h2>Messages unavailable</h2><p role="alert">${escapeHtml(error.message)}</p></div>`;
  }
}

async function openChat(id) {
  clearMentions();
  sessionStorage.setItem(ACTIVE_KEY, id);
  state.replyTo = null;
  state.menuId = null;
  state.chatMenu = false;
  state.pendingFile = null;
  state.typingUntil = 0;
  try {
    await loadChat(id);
    updateMain();
    void refreshList();
    if (window.matchMedia("(min-width: 861px)").matches) document.querySelector("#mc-input")?.focus();
  } catch (error) {
    toast(error.message);
    sessionStorage.removeItem(ACTIVE_KEY);
  }
}

async function refreshList() {
  try {
    await loadList();
    updateList();
  } catch {
    /* the next update retries */
  }
}

async function refreshChat(options = { keepComposer: true, keepScroll: true }) {
  if (!state.chat) return;
  try {
    await loadChat(state.chat.id);
    updateMain(options);
  } catch (error) {
    if (error.status === 404) {
      sessionStorage.removeItem(ACTIVE_KEY);
      state.chat = null;
      updateMain();
    }
  }
}

let listTimer = null;
function refreshListSoon() {
  clearTimeout(listTimer);
  listTimer = setTimeout(() => void refreshList(), 250);
}

/* ---------- Sending ---------- */

// A private reply answers a message in another chat.
function replyFields() {
  return { replyToId: (!state.replyTo?.privateFrom && state.replyTo?.id) || null, privateReplyTo: (state.replyTo?.privateFrom && state.replyTo.id) || undefined };
}

async function sendSticker(name) {
  await api(`/api/chats/${encodeURIComponent(state.chat.id)}/stickers`, { method: "POST", body: JSON.stringify({ sticker: name, ...replyFields() }) });
  await loadChat(state.chat.id);
  if (state.replyTo) {
    state.replyTo = null;
    const typed = document.querySelector("#mc-input").value;
    document.querySelector("#mc-composer").innerHTML = renderComposer();
    document.querySelector("#mc-input").value = typed;
  }
  updateMain({ keepComposer: true });
  refreshListSoon();
}

async function sendText(form) {
  const input = form.querySelector("#mc-input");
  const body = input.value.trim();
  if (!body || state.sending) return;
  state.sending = true;
  try {
    await api(`/api/chats/${encodeURIComponent(state.chat.id)}/messages`, { method: "POST", body: JSON.stringify({ body, ...replyFields(), mentions: state.chat.group ? mentionsIn(body) : undefined }) });
    clearMentions();
    input.value = "";
    autoGrow(input);
    state.replyTo = null;
    await loadChat(state.chat.id);
    document.querySelector("#mc-composer").innerHTML = renderComposer();
    updateMain({ keepComposer: true });
    document.querySelector("#mc-input")?.focus();
    refreshListSoon();
  } catch (error) {
    toast(error.message);
  } finally {
    state.sending = false;
  }
}

async function uploadMedia(blob, { kind, name, caption = "", durationMs = null, round = false }) {
  const headers = { "Content-Type": "application/octet-stream", "x-chat-kind": kind, "x-original-name": encodeURIComponent(name || "file") };
  if (caption) headers["x-caption"] = encodeURIComponent(caption);
  if (durationMs) headers["x-duration-ms"] = String(Math.round(durationMs));
  if (round) headers["x-round"] = "1";
  if (state.replyTo) headers[state.replyTo.privateFrom ? "x-private-reply-to" : "x-reply-to"] = state.replyTo.id;
  await api(`/api/chats/${encodeURIComponent(state.chat.id)}/media`, { method: "POST", body: blob, headers });
  state.replyTo = null;
  await loadChat(state.chat.id);
  updateMain();
  refreshListSoon();
}

function pickFile(file) {
  if (!file) return;
  const kind = file.type.startsWith("image/") ? "image" : file.type.startsWith("video/") ? "video" : "document";
  const limits = { image: 10, video: 50, document: 20 };
  if (file.size > limits[kind] * 1048576) {
    toast(`This ${kind === "image" ? "photo" : kind} is too large. The limit is ${limits[kind]} MB.`);
    return;
  }
  if (state.pendingFile?.previewUrl) URL.revokeObjectURL(state.pendingFile.previewUrl);
  state.pendingFile = { file, kind, previewUrl: kind === "document" ? "" : URL.createObjectURL(file) };
  document.querySelector("#mc-composer").innerHTML = renderComposer();
  document.querySelector("#mc-caption")?.focus();
}

async function sendPendingFile(button) {
  const pending = state.pendingFile;
  if (!pending) return;
  button.disabled = true;
  try {
    await uploadMedia(pending.file, { kind: pending.kind, name: pending.file.name, caption: document.querySelector("#mc-caption")?.value.trim() || "" });
    if (pending.previewUrl) URL.revokeObjectURL(pending.previewUrl);
    state.pendingFile = null;
    document.querySelector("#mc-composer").innerHTML = renderComposer();
  } catch (error) {
    toast(error.message);
    button.disabled = false;
  }
}

async function startRecording() {
  if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) {
    toast("This browser can't record voice messages.");
    return;
  }
  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  } catch {
    toast("Allow microphone access to record a voice message.");
    return;
  }
  const type = ["audio/webm;codecs=opus", "audio/webm", "audio/ogg;codecs=opus", "audio/mp4"].find((candidate) => MediaRecorder.isTypeSupported(candidate)) || "";
  const recorder = new MediaRecorder(stream, type ? { mimeType: type } : undefined);
  const chunks = [];
  recorder.addEventListener("dataavailable", (event) => { if (event.data.size) chunks.push(event.data); });
  recorder.start(250);
  state.recording = { recorder, stream, chunks, startedAt: Date.now(), type: recorder.mimeType || type, timer: null };
  document.querySelector("#mc-composer").innerHTML = renderComposer();
  state.recording.timer = setInterval(() => {
    const elapsed = Date.now() - state.recording.startedAt;
    const label = document.querySelector("#mc-rec-time");
    if (label) label.textContent = duration(elapsed);
    if (elapsed >= 5 * 60 * 1000) void stopRecording(true);
  }, 250);
}

async function stopRecording(send) {
  const recording = state.recording;
  if (!recording) return;
  state.recording = null;
  clearInterval(recording.timer);
  const stopped = new Promise((resolve) => recording.recorder.addEventListener("stop", resolve, { once: true }));
  recording.recorder.stop();
  await stopped;
  recording.stream.getTracks().forEach((track) => track.stop());
  document.querySelector("#mc-composer").innerHTML = renderComposer();
  const elapsed = Date.now() - recording.startedAt;
  if (!send) return;
  if (elapsed < 800) {
    toast("Hold on a little longer to record a voice message.");
    return;
  }
  try {
    await uploadMedia(new Blob(recording.chunks, { type: recording.type || "audio/webm" }), { kind: "voice", name: "voice", durationMs: Math.min(elapsed, 300000) });
  } catch (error) {
    toast(error.message);
  }
}

function autoGrow(textarea) {
  textarea.style.height = "auto";
  textarea.style.height = `${Math.min(textarea.scrollHeight, 160)}px`;
  const hasText = Boolean(textarea.value.trim());
  const mic = document.querySelector(".mc-mic");
  const submit = document.querySelector(".mc-submit");
  if (mic && submit) {
    mic.hidden = hasText;
    submit.hidden = !hasText;
  }
}

/* ---------- Calls ---------- */

function callOverlay() {
  let overlay = document.querySelector("#mc-call");
  if (!overlay) {
    overlay = document.createElement("div");
    overlay.id = "mc-call";
    overlay.className = "mc-call";
    overlay.setAttribute("role", "dialog");
    overlay.setAttribute("aria-modal", "true");
    document.body.append(overlay);
  }
  return overlay;
}

function renderCallOverlay(stateName) {
  const active = call.active;
  if (!active) return;
  const overlay = callOverlay();
  const kind = active.video ? "Video call" : "Voice call";
  const status = { incoming: `Incoming ${kind.toLowerCase()}…`, calling: "Calling…", connecting: "Connecting…", live: "", ended: active.endLabel || "Call ended" }[stateName];
  overlay.dataset.state = stateName;
  overlay.innerHTML = `<div class="mc-call-card ${active.video && stateName === "live" ? "is-video" : ""}">
    <video class="mc-call-screen" id="mc-screen-video" autoplay playsinline muted hidden></video>
    ${active.video ? '<div class="mc-call-videos"><video id="mc-remote-video" autoplay playsinline></video><video id="mc-local-video" autoplay playsinline muted></video></div>' : ""}
    <div class="mc-call-who">${epAvatar(active.otherName)}<strong>${escapeHtml(active.otherName)}</strong><span id="mc-call-status">${escapeHtml(status || duration(Date.now() - call.startedAt))}</span><small>${icon("shield")}EduPilot ${kind.toLowerCase()}</small></div>
    <div class="mc-call-actions">
      ${stateName === "incoming"
        ? `<button type="button" class="mc-call-btn is-decline" data-mc-callctl="decline" aria-label="Decline">${icon("close")}<span>Decline</span></button>
           <button type="button" class="mc-call-btn is-accept" data-mc-callctl="accept" aria-label="Accept">${icon(active.video ? "video" : "headset")}<span>Accept</span></button>`
        : stateName === "ended" ? "" : `${stateName === "live" ? `<button type="button" class="mc-call-btn ${call.muted ? "is-on" : ""}" data-mc-callctl="mute" aria-pressed="${call.muted}">${icon("mic")}<span>${call.muted ? "Unmute" : "Mute"}</span></button>` : ""}
          ${stateName === "live" && active.video ? `<button type="button" class="mc-call-btn ${call.cameraOff ? "is-on" : ""}" data-mc-callctl="camera" aria-pressed="${call.cameraOff}">${icon("video")}<span>${call.cameraOff ? "Camera on" : "Camera off"}</span></button>` : ""}
          ${stateName === "live" && navigator.mediaDevices?.getDisplayMedia ? `<button type="button" class="mc-call-btn ${call.sharing ? "is-on" : ""}" data-mc-callctl="screen" aria-pressed="${call.sharing}">${icon("presentation")}<span>${call.sharing ? "Stop sharing" : "Share screen"}</span></button>` : ""}
          <button type="button" class="mc-call-btn is-decline" data-mc-callctl="end" aria-label="End call">${icon("close")}<span>End</span></button>`}
    </div></div>`;
  overlay.hidden = false;
  showCallVideos();
  overlay.querySelector("[data-mc-callctl]")?.focus();
}

// Puts the camera pictures and a shared screen into the call window, each time it is drawn.
function showCallVideos() {
  if (!call.room) return;
  const Source = window.LivekitClient.Track.Source;
  const mine = call.room.localParticipant;
  const other = [...call.room.remoteParticipants.values()][0];
  const track = (person, source) => person?.getTrackPublication(source)?.track;
  const place = (selector, item) => {
    const video = document.querySelector(selector);
    if (item && video) item.attach(video);
    return video;
  };
  place("#mc-remote-video", track(other, Source.Camera));
  place("#mc-local-video", track(mine, Source.Camera));
  const shared = track(other, Source.ScreenShare);
  const screen = place("#mc-screen-video", shared);
  if (screen) screen.hidden = !shared;
  document.querySelector(".mc-call-card")?.classList.toggle("has-screen", Boolean(shared));
}

function startRing() {
  stopRing();
  try {
    const context = new (window.AudioContext || window.webkitAudioContext)();
    const beep = () => {
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      oscillator.frequency.value = 440;
      gain.gain.value = 0.05;
      oscillator.connect(gain).connect(context.destination);
      oscillator.start();
      oscillator.stop(context.currentTime + 0.4);
    };
    beep();
    call.ring = { context, timer: setInterval(beep, 1500) };
  } catch {
    call.ring = null;
  }
}
function stopRing() {
  if (!call.ring) return;
  clearInterval(call.ring.timer);
  call.ring.context.close().catch(() => {});
  call.ring = null;
}

async function joinRoom(url, token) {
  const LiveKit = window.LivekitClient;
  if (!LiveKit?.Room) throw new Error("This browser can't start calls.");
  const room = new LiveKit.Room({ adaptiveStream: true, dynacast: true });
  call.room = room;
  room.on(LiveKit.RoomEvent.TrackSubscribed, (track) => {
    if (track.kind === "audio") {
      const element = track.attach();
      element.hidden = true;
      callOverlay().append(element);
    } else showCallVideos();
  });
  room.on(LiveKit.RoomEvent.TrackUnsubscribed, (track) => {
    track.detach().forEach((element) => { if (element.tagName === "AUDIO") element.remove(); });
    showCallVideos();
  });
  room.on(LiveKit.RoomEvent.TrackUnpublished, showCallVideos);
  // Also when sharing is stopped with the browser's own button.
  room.on(LiveKit.RoomEvent.LocalTrackUnpublished, (publication) => {
    if (publication.source !== LiveKit.Track.Source.ScreenShare || !call.sharing) return;
    call.sharing = false;
    renderCallOverlay("live");
  });
  room.on(LiveKit.RoomEvent.ParticipantDisconnected, () => { void endCall(true); });
  await room.connect(url, token);
  await room.localParticipant.setMicrophoneEnabled(true);
  if (call.active?.video) {
    await room.localParticipant.setCameraEnabled(true);
    showCallVideos();
  }
}

function goLive() {
  stopRing();
  call.startedAt = Date.now();
  renderCallOverlay("live");
  clearInterval(call.timer);
  call.timer = setInterval(() => {
    const label = document.querySelector("#mc-call-status");
    if (label && call.active) label.textContent = duration(Date.now() - call.startedAt);
  }, 1000);
}

async function startCall(video) {
  if (call.active) return;
  if (inGroupCall()) return toast("Finish your other call first.");
  try {
    const result = await api(`/api/chats/${encodeURIComponent(state.chat.id)}/calls`, { method: "POST", body: JSON.stringify({ video }) });
    call.active = { ...result.call, role: "caller" };
    renderCallOverlay("calling");
    startRing();
    try {
      await joinRoom(result.url, result.token);
    } catch (error) {
      toast(`Couldn't start the call: ${error.message}`);
      await endCall(false);
    }
  } catch (error) {
    toast(error.message);
  }
}

async function acceptCall() {
  if (!call.active) return;
  stopRing();
  renderCallOverlay("connecting");
  try {
    const result = await api(`/api/calls/${encodeURIComponent(call.active.id)}/accept`, { method: "POST", body: "{}" });
    await joinRoom(result.url, result.token);
    goLive();
  } catch (error) {
    toast(error.message);
    await endCall(false);
  }
}

async function endCall(remote, label = "Call ended") {
  const active = call.active;
  if (!active) return;
  call.active = null;
  stopRing();
  clearInterval(call.timer);
  if (!remote) {
    const path = active.role === "callee" && !call.room ? "decline" : "end";
    await api(`/api/calls/${encodeURIComponent(active.id)}/${path}`, { method: "POST", body: "{}" }).catch(() => {});
  }
  try {
    await call.room?.disconnect();
  } catch {
    /* already closed */
  }
  call.room = null;
  call.muted = false;
  call.cameraOff = false;
  call.sharing = false;
  const overlay = callOverlay();
  call.active = { ...active, endLabel: label };
  renderCallOverlay("ended");
  call.active = null;
  setTimeout(() => { if (!call.active) overlay.hidden = true; }, 1600);
  if (onMessages() && state.chat?.id === active.conversationId) setTimeout(() => void refreshChat(), 600);
}

export async function checkIncomingCall() {
  if (!currentApiUser() || call.active) return;
  followInvite();
  followCallLink();
  try {
    const result = await api("/api/calls/incoming");
    if (result.call && !call.active) {
      call.active = { id: result.call.id, video: result.call.video, otherName: result.call.callerName, conversationId: result.call.conversationId, role: "callee" };
      renderCallOverlay("incoming");
      startRing();
    }
  } catch {
    /* not signed in */
  }
}

/* ---------- Realtime ---------- */

let deliveredTimer = null;
export function handleMessagesRealtime(message) {
  const userId = Number(currentApiUser()?.id);
  if (!userId || Number(message.userId) !== userId) return;
  if (message.type === "chat-message" && message.from && Number(message.from) !== userId) void playMessageSound(message.conversationId);
  // Leaving or losing a community also ends access to the group that is open.
  const isActive = state.chat && [state.chat.id, state.chat.parentId].includes(message.conversationId) && onMessages();
  if (message.community && !onMessages()) {
    if (document.querySelector("[data-community-card]")) void refreshCommunityCard();
    return;
  }
  switch (message.type) {
    case "chat-message":
      if (onMessages()) {
        refreshListSoon();
        if (isActive) void refreshChat();
      } else {
        clearTimeout(deliveredTimer);
        deliveredTimer = setTimeout(() => void api("/api/chats/delivered", { method: "POST", body: "{}" }).catch(() => {}), 500);
      }
      break;
    case "chat-receipt":
    case "chat-updated":
      if (isActive) void refreshChat();
      if (onMessages() && message.type === "chat-updated") refreshListSoon();
      break;
    case "chat-typing":
      if (isActive && Number(message.from) !== userId) {
        state.typingUntil = Date.now() + 4000;
        state.typingName = message.name;
        const line = document.querySelector("#mc-presence");
        if (line) line.innerHTML = presenceLine();
        setTimeout(() => {
          const again = document.querySelector("#mc-presence");
          if (again && state.typingUntil <= Date.now() && state.chat) again.innerHTML = presenceLine();
        }, 4100);
      }
      break;
    case "chat-presence":
      if (state.chat && Number(state.chat.other.id) === Number(message.who) && state.list?.settings?.showLastSeen !== false) {
        state.chat.other.online = message.online;
        state.chat.other.lastSeenAt = message.lastSeenAt;
        const line = document.querySelector("#mc-presence");
        if (line) line.innerHTML = presenceLine();
      }
      if (onMessages()) refreshListSoon();
      break;
    case "call-group":
      ringGroupCall(message.call, Boolean(call.active));
      break;
    case "call-incoming":
      if (!call.active && !inGroupCall()) {
        call.active = { id: message.call.id, video: message.call.video, otherName: message.call.callerName, conversationId: message.call.conversationId, role: "callee" };
        renderCallOverlay("incoming");
        startRing();
      } else {
        void api(`/api/calls/${encodeURIComponent(message.call.id)}/decline`, { method: "POST", body: "{}" }).catch(() => {});
      }
      break;
    case "call-updated":
      if (call.active && call.active.id === message.callId) {
        if (message.status === "accepted" && call.active.role === "caller") goLive();
        else if (message.status !== "accepted") {
          const labels = { declined: "Call declined", missed: call.active.role === "caller" ? "No answer" : "Missed call", ended: "Call ended" };
          void endCall(true, labels[message.status] || "Call ended");
        }
      }
      if (onMessages() && state.chat?.id === message.conversationId) void refreshChat();
      break;
    default:
      break;
  }
}

const windowContext = {
  api,
  toast,
  openChat,
  refreshChat: (options) => refreshChat(options),
  refreshList: () => refreshListSoon(),
  getChat: () => state.chat,
  getMessages: () => state.messages,
  getList: () => state.list,
  loadList: () => refreshList(),
  getFilter: () => state.filter,
  setFilter(filter) {
    state.filter = filter;
    updateList();
  },
  uploadMedia,
  sendSticker,
  startRing,
  stopRing,
  isBusy: () => Boolean(call.active),
  redraw: () => updateMain({ keepComposer: true, keepScroll: true }),
  replyTo(message) {
    state.replyTo = message;
    document.querySelector("#mc-composer").innerHTML = renderComposer();
    document.querySelector("#mc-input")?.focus();
  },
  openInvite,
  openInfo: () => (state.chat.classGroup ? openGroupInfo() : openCommunityInfo()),
  getModal: () => state.modal,
  closeMenus() {
    if (!state.menuId && !state.chatMenu) return;
    state.menuId = null;
    state.chatMenu = false;
    updateMain({ keepComposer: true, keepScroll: true });
  },
  setModal(modal) {
    state.modal = modal;
    updateModal();
  },
  closeChat() {
    sessionStorage.removeItem(ACTIVE_KEY);
    state.chat = null;
    state.modal = null;
    updateMain();
    updateModal();
    refreshListSoon();
  },
};
connectClassGroups(windowContext);
connectCommunities(windowContext);
connectCommunityGroups(windowContext);
connectChatExtras(windowContext);
connectChatInvites(windowContext);
connectChatLibrary(windowContext);
connectChatOptions(windowContext);
connectChatPersonal(windowContext);
connectChatCamera(windowContext);
connectGroupCalls(windowContext);

/* ---------- Events ---------- */

function findMessage(id) {
  return state.messages.find((message) => message.id === id);
}

window.addEventListener("hashchange", () => {
  if (!onMessages() && state.recording) void stopRecording(false);
});

document.addEventListener("click", async (event) => {
  const callControl = event.target.closest("[data-mc-callctl]");
  if (callControl) {
    const action = callControl.dataset.mcCallctl;
    if (action === "accept") await acceptCall();
    else if (action === "decline" || action === "end") await endCall(false, action === "decline" ? "Call declined" : "Call ended");
    else if (action === "mute" && call.room) {
      call.muted = !call.muted;
      await call.room.localParticipant.setMicrophoneEnabled(!call.muted);
      renderCallOverlay("live");
    } else if (action === "camera" && call.room) {
      call.cameraOff = !call.cameraOff;
      await call.room.localParticipant.setCameraEnabled(!call.cameraOff);
      renderCallOverlay("live");
    } else if (action === "screen" && call.room) {
      try {
        await call.room.localParticipant.setScreenShareEnabled(!call.room.localParticipant.isScreenShareEnabled);
      } catch {
        toast("The screen was not shared.");
      }
      // Stopping may already have been noted by the room, so ask it rather than flip.
      call.sharing = Boolean(call.room?.localParticipant.isScreenShareEnabled);
      renderCallOverlay("live");
    }
    return;
  }
  if (!event.target.closest("#mc-app")) return;

  // Close open menus when clicking elsewhere.
  if (!event.target.closest(".mc-menu, [data-mc-menu], [data-mc-action='chat-menu'], [data-mc-action='attach']")) {
    document.querySelectorAll(".mc-attach-menu").forEach((menu) => { menu.hidden = true; });
    if (state.menuId || state.chatMenu) {
      state.menuId = null;
      state.chatMenu = false;
      updateMain({ keepComposer: true, keepScroll: true });
    }
  }

  const open = event.target.closest("[data-mc-open]");
  if (open) {
    await openChat(open.dataset.mcOpen);
    return;
  }
  const filter = event.target.closest("[data-mc-filter]");
  if (filter) {
    state.filter = filter.dataset.mcFilter;
    if (state.filter === "starred") {
      state.starred = null;
      updateList();
      state.starred = (await api("/api/chats/starred").catch(() => ({ messages: [] }))).messages;
    }
    updateList();
    return;
  }
  const jump = event.target.closest("[data-mc-jump]");
  if (jump) {
    const chatId = state.chat.id;
    if (state.modal) {
      state.modal = null;
      updateModal();
    }
    // A pinned message can be older than the part of the chat that is loaded.
    while (!findMessage(jump.dataset.mcJump) && state.hasMore && state.chat?.id === chatId) {
      await loadChat(chatId, { before: state.messages[0].createdAt });
      updateMain({ keepComposer: true, keepScroll: "older" });
    }
    const target = document.getElementById(`m-${jump.dataset.mcJump}`);
    if (target) {
      target.scrollIntoView({ behavior: "smooth", block: "center" });
      target.classList.add("is-flash");
      setTimeout(() => target.classList.remove("is-flash"), 1200);
    }
    return;
  }
  const view = event.target.closest("[data-mc-view]");
  if (view) {
    state.modal = { type: "image", id: view.dataset.mcView, video: "video" in view.dataset };
    updateModal();
    return;
  }
  const react = event.target.closest("[data-mc-react]");
  if (react) {
    state.menuId = null;
    try {
      await api(`/api/chat-messages/${encodeURIComponent(react.dataset.mcReact)}/react`, { method: "POST", body: JSON.stringify({ emoji: react.dataset.emoji || "" }) });
      await refreshChat();
    } catch (error) {
      toast(error.message);
    }
    return;
  }
  const menu = event.target.closest("[data-mc-menu]");
  if (menu) {
    state.menuId = state.menuId === menu.dataset.mcMenu ? null : menu.dataset.mcMenu;
    state.chatMenu = false;
    updateMain({ keepComposer: true, keepScroll: true });
    return;
  }
  const msgAction = event.target.closest("[data-mc-msg-action]");
  if (msgAction) {
    const id = msgAction.closest("[data-message-id]")?.dataset.messageId;
    const message = findMessage(id);
    state.menuId = null;
    if (!message) return;
    const action = msgAction.dataset.mcMsgAction;
    try {
      if (action === "reply") {
        state.replyTo = message;
        document.querySelector("#mc-composer").innerHTML = renderComposer();
        updateMain({ keepComposer: true, keepScroll: true });
        document.querySelector("#mc-input")?.focus();
      } else if (action === "copy") {
        await navigator.clipboard.writeText(message.body);
        toast("Copied.");
        updateMain({ keepComposer: true, keepScroll: true });
      } else if (action === "star") {
        const result = await api(`/api/chat-messages/${encodeURIComponent(id)}/star`, { method: "POST", body: JSON.stringify({ starred: !message.starred }) });
        toast(result.message);
        await refreshChat();
      } else if (action === "delete-me" || action === "delete-everyone") {
        const everyone = action === "delete-everyone";
        if (!window.confirm(everyone ? "Delete this message for everyone?" : "Delete this message for you? Others can still see it.")) {
          updateMain({ keepComposer: true, keepScroll: true });
          return;
        }
        const result = await api(`/api/chat-messages/${encodeURIComponent(id)}/delete`, { method: "POST", body: JSON.stringify({ scope: everyone ? "everyone" : "me" }) });
        toast(result.message);
        await refreshChat();
        refreshListSoon();
      } else if (action === "report") {
        state.modal = { type: "report", messageIds: [id] };
        updateMain({ keepComposer: true, keepScroll: true });
        updateModal();
      }
    } catch (error) {
      toast(error.message);
    }
    return;
  }
  const mute = event.target.closest("[data-mc-mute]");
  if (mute) {
    state.chatMenu = false;
    try {
      const result = await api(`/api/chats/${encodeURIComponent(state.chat.id)}`, { method: "PATCH", body: JSON.stringify({ mutedHours: Number(mute.dataset.mcMute) }) });
      forgetSounds();
      toast(result.message);
      await refreshChat();
      refreshListSoon();
    } catch (error) {
      toast(error.message);
    }
    return;
  }
  const callButton = event.target.closest("[data-mc-call]");
  if (callButton) {
    await startCall(callButton.dataset.mcCall === "video");
    return;
  }
  const pick = event.target.closest("[data-mc-pick]");
  if (pick) {
    document.querySelectorAll(".mc-attach-menu").forEach((item) => { item.hidden = true; });
    document.querySelector(`#mc-pick-${pick.dataset.mcPick}`)?.click();
    return;
  }
  const button = event.target.closest("[data-mc-action]");
  if (!button) {
    if (event.target.matches("[data-mc-backdrop]")) {
      state.modal = null;
      updateModal();
    }
    return;
  }
  const action = button.dataset.mcAction;
  const chatId = state.chat?.id;
  const patch = async (body) => {
    const result = await api(`/api/chats/${encodeURIComponent(chatId)}`, { method: "PATCH", body: JSON.stringify(body) });
    toast(result.message);
    state.chatMenu = false;
    await refreshChat();
    refreshListSoon();
  };
  try {
    if (action === "settings") {
      state.modal = { type: "settings" };
      updateModal();
    } else if (action === "close-modal") {
      state.modal = null;
      updateModal();
    } else if (action === "back") {
      sessionStorage.removeItem(ACTIVE_KEY);
      state.chat = null;
      updateMain();
      updateList();
    } else if (action === "chat-menu") {
      state.chatMenu = !state.chatMenu;
      state.menuId = null;
      updateMain({ keepComposer: true, keepScroll: true });
    } else if (action === "older") {
      const first = state.messages[0];
      if (first) {
        await loadChat(chatId, { before: first.createdAt });
        updateMain({ keepComposer: true, keepScroll: "older" });
      }
    } else if (action === "community-info") {
      state.chatMenu = false;
      if (state.chat.classGroup) {
        updateMain({ keepComposer: true, keepScroll: true });
        await openGroupInfo();
        return;
      }
      updateMain({ keepComposer: true, keepScroll: true });
      await openCommunityInfo();
    } else if (action === "community-groups") {
      state.chatMenu = false;
      updateMain({ keepComposer: true, keepScroll: true });
      await communityGroupActions.groups();
    } else if (["invite", "search", "gallery", "export"].includes(action)) {
      state.chatMenu = false;
      updateMain({ keepComposer: true, keepScroll: true });
      if (action === "invite") await openInvite();
      else if (action === "gallery") await openGallery();
      else if (action === "export") windowContext.setModal({ type: "chat-export" });
      else openSearch();
    } else if (action === "view-profile") {
      sessionStorage.setItem("edupilotViewTeacher", String(state.chat.other.teacherId));
      window.location.hash = "teacher-view";
    } else if (action === "pin") {
      await patch({ pinned: !state.chat.pinned });
    } else if (action === "archive") {
      await patch({ archived: !state.chat.archived });
    } else if (action === "clear") {
      if (window.confirm("Clear all messages in this chat for you? Others still see them.")) await patch({ clear: true });
    } else if (action === "report") {
      state.chatMenu = false;
      state.modal = { type: "report", messageIds: [] };
      updateMain({ keepComposer: true, keepScroll: true });
      updateModal();
    } else if (action === "block" || action === "unblock") {
      const blocking = action === "block";
      if (blocking && !window.confirm(`Block ${state.chat.readOnly ? "this teacher" : state.chat.other.name}? They won't be able to message or call you.`)) return;
      const result = await api(`/api/chats/${encodeURIComponent(chatId)}/block`, { method: "POST", body: JSON.stringify({ blocked: blocking }) });
      toast(result.message);
      state.chatMenu = false;
      await refreshChat({ keepComposer: false });
    } else if (action === "cancel-reply") {
      state.replyTo = null;
      document.querySelector("#mc-composer").innerHTML = renderComposer();
      document.querySelector("#mc-input")?.focus();
    } else if (action === "attach") {
      const attachMenu = button.parentElement.querySelector(".mc-attach-menu");
      attachMenu.hidden = !attachMenu.hidden;
      button.setAttribute("aria-expanded", String(!attachMenu.hidden));
    } else if (action === "cancel-file") {
      if (state.pendingFile?.previewUrl) URL.revokeObjectURL(state.pendingFile.previewUrl);
      state.pendingFile = null;
      document.querySelector("#mc-composer").innerHTML = renderComposer();
    } else if (action === "send-file") {
      await sendPendingFile(button);
    } else if (action === "record") {
      await startRecording();
    } else if (action === "record-cancel") {
      await stopRecording(false);
    } else if (action === "record-send") {
      await stopRecording(true);
    }
  } catch (error) {
    toast(error.message);
  }
});

document.addEventListener("change", (event) => {
  if (event.target.matches("#mc-pick-media, #mc-pick-document")) {
    pickFile(event.target.files?.[0]);
    event.target.value = "";
  }
});

document.addEventListener("input", (event) => {
  if (event.target.matches("[data-mc-search]")) {
    state.q = event.target.value;
    const list = document.querySelector("#mc-list");
    if (list) list.innerHTML = renderList();
    return;
  }
  if (event.target.matches("#mc-input")) {
    autoGrow(event.target);
    if (state.chat && !state.chat.readOnly && Date.now() - state.lastTypingSent > 3000 && event.target.value.trim()) {
      state.lastTypingSent = Date.now();
      void api(`/api/chats/${encodeURIComponent(state.chat.id)}/typing`, { method: "POST", body: "{}" }).catch(() => {});
    }
  }
});

document.addEventListener("keydown", (event) => {
  if (event.target.matches?.("#mc-input") && event.key === "Enter" && !event.shiftKey && !event.isComposing) {
    event.preventDefault();
    void sendText(event.target.form);
  } else if (event.key === "Escape" && document.querySelector("#mc-app")) {
    if (state.modal) {
      state.modal = null;
      updateModal();
    } else if (state.menuId || state.chatMenu) {
      state.menuId = null;
      state.chatMenu = false;
      updateMain({ keepComposer: true, keepScroll: true });
    }
  }
});

document.addEventListener("submit", async (event) => {
  const form = event.target.closest("[data-mc-form]");
  if (!form) return;
  event.preventDefault();
  const kind = form.dataset.mcForm;
  if (kind === "send") {
    await sendText(form);
    return;
  }
  const submit = form.querySelector('button[type="submit"]');
  submit.disabled = true;
  try {
    if (kind === "settings") {
      const result = await api("/api/chat-settings", { method: "PUT", body: JSON.stringify({ showLastSeen: form.showLastSeen.checked, readReceipts: form.readReceipts.checked }) });
      state.list.settings = { showLastSeen: result.showLastSeen, readReceipts: result.readReceipts };
      toast(result.message);
      state.modal = null;
      updateModal();
      if (state.chat) await refreshChat();
    } else if (kind === "report") {
      const result = await api(`/api/chats/${encodeURIComponent(state.chat.id)}/report`, {
        method: "POST",
        body: JSON.stringify({ reason: form.reason.value, details: form.details.value.trim(), messageIds: state.modal.messageIds, block: Boolean(form.block?.checked) }),
      });
      toast(result.message);
      state.modal = null;
      updateModal();
      await refreshChat({ keepComposer: false });
    }
  } catch (error) {
    const feedback = form.querySelector(".mock-feedback");
    if (feedback) feedback.textContent = error.message;
    else toast(error.message);
    submit.disabled = false;
  }
});
