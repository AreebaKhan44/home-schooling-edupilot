// Group calls and voice chats: starting, joining from the chat or a link, the call window with screen sharing.
// Server: group-call-routes.js. The call keeps going while the person looks at other pages.
import { icon, escapeHtml } from "../utils.js";
import { currentApiUser } from "../session.js";
import { epAvatar } from "./ui-kit.js";

let page = null; // same context as community-admin.js
let now = null; // the call this person is in: { call, room, ready, admin, chatName, small, startedAt, timer, speaking }
let ringing = null; // { call, timer }
const PENDING_KEY = "edupilotCallLink";
const RING_MS = 30000;
const send = (url, body = {}) => page.api(url, { method: "POST", body: JSON.stringify(body) });
const callPath = (id, rest) => `/api/group-calls/${encodeURIComponent(id)}/${rest}`;
const nameOf = (call) => (call.kind === "voice" ? "Voice chat" : call.video ? "Group video call" : "Group voice call");
const clock = (ms) => `${Math.floor(ms / 60000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, "0")}`;
const peopleText = (count) => `${count} ${count === 1 ? "person" : "people"}`;

export const inGroupCall = () => Boolean(now);

/* ---------- In the chat ---------- */

export const callButton = (chat) => (chat.canStartCall && !chat.groupCall
  ? `<button type="button" class="mc-icon-button" data-gc-action="choose" aria-label="Start a call" title="Start a call">${icon("headset")}</button>` : "");

export function callBanner(chat) {
  const call = chat.groupCall;
  if (!call) return "";
  const mine = now?.call.id === call.id;
  return `<div class="mc-banner gc-banner">${icon("headset")}<span><strong>${nameOf(call)}</strong> · ${peopleText(call.people)}</span><button type="button" class="gc-join" data-gc-action="${mine ? "grow" : "join"}">${mine ? "Open" : "Join"}</button></div>`;
}

export const linkMenuItem = (chat) => ("groupCall" in chat ? `<button type="button" data-gc-action="link">${icon("external")}Copy call link</button>` : "");

const cancel = '<button type="button" class="ep-button ep-button-secondary" data-mc-action="close-modal">Cancel</button>';

function chooseWindow() {
  const choices = [["voice-chat", "mic", "Voice chat", "Quiet: nobody's phone rings. People join when they like."], ["voice-call", "headset", "Voice call", "Rings everyone who is here."], ["video-call", "video", "Video call", "Rings everyone who is here. Cameras can be turned off."]];
  return `<div class="mc-modal-form"><h2>${icon("headset")}Start a call</h2>
      <div class="gc-choices">${choices.map(([key, mark, title, note]) => `<button type="button" data-gc-start="${key}">${icon(mark)}<span><strong>${title}</strong><small>${note}</small></span></button>`).join("")}</div>
      <p class="tc-muted">Up to 32 parents and teachers can join, and they see each other's names. For lessons with students, use Live classes.</p>
      <div class="mc-modal-actions">${cancel}</div></div>`;
}

// After opening a call link.
function linkWindow() {
  const chat = page.getChat();
  const call = chat.groupCall;
  return `<div class="mc-modal-form"><h2>${icon("headset")}${escapeHtml(chat.other.name)}</h2>
      <p>${call ? `${nameOf(call)} · ${peopleText(call.people)} in the call.` : "groupCall" in chat ? "There is no call right now. It shows here when an admin starts one." : "Calls in this group are for parents and teachers."}</p>
      <div class="mc-modal-actions">${cancel}${call ? '<button type="button" class="ep-button ep-button-primary" data-gc-action="join">Join</button>' : chat.canStartCall ? '<button type="button" class="ep-button ep-button-primary" data-gc-action="choose">Start a call</button>' : ""}</div></div>`;
}

export const callModals = { "gc-choose": chooseWindow, "gc-link": linkWindow };

/* ---------- Links ---------- */

function savePending() {
  const id = new URLSearchParams(window.location.search).get("call");
  if (!id) return;
  try {
    localStorage.setItem(PENDING_KEY, JSON.stringify({ id, until: Date.now() + 86400000 }));
  } catch { /* storage blocked: the link has to be opened again after signing in */ }
  window.history.replaceState(null, "", `${window.location.pathname}${window.location.hash}`);
  if (!currentApiUser()) {
    window.location.hash = "login";
    window.setTimeout(() => window.appShared?.showDemoToast?.("Sign in to join the call."), 800);
  }
}

function pendingCall() {
  try {
    const saved = JSON.parse(localStorage.getItem(PENDING_KEY) || "null");
    if (saved?.until > Date.now()) return saved.id;
    localStorage.removeItem(PENDING_KEY);
  } catch { /* nothing usable is stored */ }
  return "";
}

export function followCallLink() {
  if (!pendingCall()) return;
  if (window.location.hash === "#messages") void showCallLink();
  else window.location.hash = "messages";
}

export async function showCallLink() {
  const id = pendingCall();
  if (!id) return;
  localStorage.removeItem(PENDING_KEY);
  await page.openChat(id);
  if (page.getChat()?.id === id) page.setModal({ type: "gc-link" });
}

/* ---------- Ringing ---------- */

function stopRinging() {
  if (!ringing) return;
  clearTimeout(ringing.timer);
  page.stopRing();
  document.querySelector("#gc-ring")?.remove();
  ringing = null;
}

export function ringGroupCall(call, busy) {
  if (busy || now || ringing) return page.toast(`${call.startedByName} started a ${nameOf(call).toLowerCase()} in ${call.chatName}.`);
  document.body.insertAdjacentHTML("beforeend", `<div class="mc-call" id="gc-ring" role="dialog" aria-modal="true" aria-label="Incoming group call" data-state="incoming"><div class="mc-call-card">
      <div class="mc-call-who"><span class="mc-avatar mc-avatar-group is-class">${icon("users")}</span><strong>${escapeHtml(call.chatName)}</strong><span>${escapeHtml(call.startedByName)} started a ${nameOf(call).toLowerCase()}</span></div>
      <div class="mc-call-actions"><button type="button" class="mc-call-btn is-decline" data-gc-action="decline">${icon("close")}<span>Decline</span></button>
        <button type="button" class="mc-call-btn is-accept" data-gc-action="accept">${icon(call.video ? "video" : "headset")}<span>Join</span></button></div></div></div>`);
  ringing = { call, timer: setTimeout(stopRinging, RING_MS) };
  page.startRing();
  document.querySelector("#gc-ring .is-accept").focus();
  return undefined;
}

/* ---------- The call window ---------- */

const media = () => window.LivekitClient.Track.Source;
const publicationOf = (person, source) => person.getTrackPublication(source);
const isOn = (publication) => Boolean(publication && !publication.isMuted && publication.track);

function tile(person, source) {
  const { room, admin } = now;
  const mine = person === room.localParticipant;
  const shared = source === media().ScreenShare;
  const name = mine ? "You" : person.name || "Guest";
  const muted = !isOn(publicationOf(person, media().Microphone));
  const id = escapeHtml(person.identity);
  return `<div class="gc-tile ${shared ? "is-screen" : ""} ${!shared && now.speaking.has(person.identity) ? "is-speaking" : ""}" data-gc-tile="${shared ? "" : id}">
      ${isOn(publicationOf(person, source)) ? `<video autoplay playsinline muted class="${mine && !shared ? "is-mirror" : ""}" data-gc-video="${id}" data-source="${source}"></video>` : epAvatar(name === "You" ? currentApiUser().name : name)}
      <span class="gc-name">${!shared && muted ? `<span title="Microphone off">🔇</span>` : ""}${escapeHtml(shared ? `${mine ? "Your" : `${name}'s`} screen` : name)}</span>
      ${admin && !mine && !shared ? `<span class="gc-tools">${muted ? "" : `<button type="button" data-gc-person="${id}" data-do="mute">Mute</button>`}<button type="button" data-gc-person="${id}" data-do="remove">Remove</button></span>` : ""}</div>`;
}

function draw() {
  if (!now) return;
  let panel = document.querySelector("#gc-panel");
  if (!panel) {
    document.body.insertAdjacentHTML("beforeend", '<section class="gc-panel" id="gc-panel" aria-label="Group call"></section>');
    panel = document.querySelector("#gc-panel");
  }
  const { room, call, admin, small, chatName } = now;
  if (!now.ready) {
    panel.className = "gc-panel is-small";
    panel.innerHTML = `<header><div><strong>${escapeHtml(chatName)}</strong><span role="status">Connecting to the ${nameOf(call).toLowerCase()}…</span></div><button type="button" class="ep-button ep-button-secondary" data-gc-action="leave">Cancel</button></header>`;
    return;
  }
  const Source = media();
  const mic = isOn(publicationOf(room.localParticipant, Source.Microphone));
  const camera = isOn(publicationOf(room.localParticipant, Source.Camera));
  const sharing = Boolean(publicationOf(room.localParticipant, Source.ScreenShare));
  const people = [room.localParticipant, ...room.remoteParticipants.values()];
  const screens = people.filter((person) => isOn(publicationOf(person, Source.ScreenShare)));
  const control = (action, mark, label, on = false) => `<button type="button" class="${on ? "is-on" : ""} ${action === "leave" ? "is-end" : ""}" data-gc-action="${action}" aria-label="${label}" title="${label}">${icon(mark)}<span>${label}</span></button>`;
  const focused = document.activeElement?.dataset?.gcAction;
  panel.classList.toggle("is-small", small);
  panel.classList.toggle("has-screen", screens.length > 0);
  panel.innerHTML = `<header><div><strong>${escapeHtml(chatName)}</strong><span>${nameOf(call)} · ${peopleText(people.length)} · <span data-gc-time>${clock(Date.now() - now.startedAt)}</span></span></div>
        <button type="button" class="mc-icon-button" data-gc-action="${small ? "grow" : "shrink"}" aria-label="${small ? "Open the call" : "Make the call small"}" title="${small ? "Open the call" : "Make the call small"}">${icon(small ? "external" : "chevron")}</button></header>
      ${small ? "" : `${screens.map((person) => tile(person, Source.ScreenShare)).join("")}<div class="gc-grid">${people.map((person) => tile(person, Source.Camera)).join("")}</div>`}
      <footer>${control("mic", "mic", mic ? "Mute" : "Unmute", !mic)}${call.kind === "voice" ? "" : `${control("camera", "video", camera ? "Camera off" : "Camera on", !camera)}${navigator.mediaDevices?.getDisplayMedia ? control("screen", "presentation", sharing ? "Stop sharing" : "Share screen", sharing) : ""}`}${small ? "" : control("link", "external", "Copy link")}${admin && !small ? control("end", "ban", "End for all") : ""}${control("leave", "close", "Leave")}</footer>`;
  for (const video of panel.querySelectorAll("[data-gc-video]")) {
    const person = people.find((item) => item.identity === video.dataset.gcVideo);
    publicationOf(person, video.dataset.source)?.track?.attach(video);
  }
  if (focused) panel.querySelector(`[data-gc-action="${focused}"]`)?.focus();
}

function closeCall(message) {
  if (!now) return;
  clearInterval(now.timer);
  now = null;
  document.querySelector("#gc-panel")?.remove();
  document.querySelectorAll("[data-gc-audio]").forEach((element) => element.remove());
  if (message) page.toast(message);
  page.redraw();
}

async function enter({ call, admin, url, token }, chatName) {
  const LiveKit = window.LivekitClient;
  if (!LiveKit?.Room) throw new Error("This browser can't join calls.");
  const room = new LiveKit.Room({ adaptiveStream: true, dynacast: true });
  const mine = { call, room, ready: false, admin, chatName, small: call.kind === "voice", startedAt: Date.now(), speaking: new Set(), timer: null };
  now = mine;
  draw();
  const { RoomEvent, Track, DisconnectReason } = LiveKit;
  room.on(RoomEvent.TrackSubscribed, (track, publication, person) => {
    if (track.kind === Track.Kind.Audio) {
      const element = track.attach();
      element.hidden = true;
      element.dataset.gcAudio = person.identity;
      document.body.append(element);
    }
    draw();
  });
  room.on(RoomEvent.TrackUnsubscribed, (track) => {
    track.detach().forEach((element) => { if (element.dataset.gcAudio) element.remove(); });
    draw();
  });
  for (const name of ["ParticipantConnected", "ParticipantDisconnected", "TrackMuted", "TrackUnmuted", "TrackUnpublished", "LocalTrackPublished", "LocalTrackUnpublished"]) room.on(RoomEvent[name], draw);
  // Only the frame changes here, so the videos are not drawn again each time someone speaks.
  room.on(RoomEvent.ActiveSpeakersChanged, (speakers) => {
    mine.speaking = new Set(speakers.map((person) => person.identity));
    document.querySelectorAll("[data-gc-tile]").forEach((item) => item.classList.toggle("is-speaking", mine.speaking.has(item.dataset.gcTile)));
  });
  room.on(RoomEvent.Disconnected, (reason) => {
    if (now !== mine) return;
    const said = { [DisconnectReason.PARTICIPANT_REMOVED]: "An admin removed you from the call.", [DisconnectReason.ROOM_DELETED]: "The call has ended.", [DisconnectReason.DUPLICATE_IDENTITY]: "You joined this call on another device." }[reason] || "The call was disconnected.";
    // On another device the person is still in the call.
    if (reason !== DisconnectReason.DUPLICATE_IDENTITY) void send(callPath(call.id, "leave")).catch(() => {});
    closeCall(said);
  });
  try {
    await room.connect(url, token);
  } catch (error) {
    if (now !== mine) return;
    closeCall();
    void send(callPath(call.id, "leave")).catch(() => {});
    throw new Error(`Couldn't join the call: ${error.message}`);
  }
  if (now !== mine) return void room.disconnect(); // cancelled while connecting
  Object.assign(mine, { ready: true, startedAt: Date.now() });
  mine.timer = setInterval(() => {
    const label = document.querySelector("[data-gc-time]");
    if (label) label.textContent = clock(Date.now() - mine.startedAt);
  }, 1000);
  draw();
  page.redraw();
  try {
    await room.localParticipant.setMicrophoneEnabled(true);
    if (call.video) await room.localParticipant.setCameraEnabled(true);
  } catch {
    page.toast("Allow the microphone and camera to be heard and seen. You can still listen.");
  }
  if (now === mine) draw();
}

let joining = false;
async function joinCall(id, chatName) {
  if (now?.call.id === id || joining) return;
  if (now || page.isBusy()) throw new Error("Finish your other call first.");
  joining = true;
  try {
    await enter(await send(callPath(id, "join")), chatName);
  } finally {
    joining = false;
  }
}

/* ---------- Actions ---------- */

const inRoom = async (change) => {
  try {
    await change(now.room.localParticipant);
  } catch (error) {
    if (error.name !== "NotAllowedError") throw error;
    page.toast("The browser did not allow it.");
  }
  draw();
};

const actions = {
  choose: () => page.setModal({ type: "gc-choose" }),
  async join() {
    const chat = page.getChat();
    if (page.getModal()?.type === "gc-link") page.setModal(null);
    await joinCall(chat.groupCall.id, chat.other.name);
  },
  async accept() {
    const { call } = ringing;
    stopRinging();
    await joinCall(call.id, call.chatName);
  },
  decline: () => stopRinging(),
  grow() {
    now.small = false;
    draw();
  },
  shrink() {
    now.small = true;
    draw();
  },
  mic: () => inRoom((person) => person.setMicrophoneEnabled(!isOn(publicationOf(person, media().Microphone)))),
  camera: () => inRoom((person) => person.setCameraEnabled(!isOn(publicationOf(person, media().Camera)))),
  screen: () => inRoom((person) => person.setScreenShareEnabled(!publicationOf(person, media().ScreenShare))),
  async link(button) {
    const id = button.closest("#gc-panel") ? now.call.conversationId : page.getChat().id;
    await navigator.clipboard.writeText(`${window.location.origin}/?call=${id}#messages`);
    page.toast("Call link copied. It works for people who are in this group.");
  },
  async end() {
    if (!window.confirm("End the call for everyone?")) return;
    const { call, room } = now;
    closeCall();
    await send(callPath(call.id, "end"));
    await room.disconnect();
  },
  async leave() {
    const { call, room } = now;
    closeCall();
    await room.disconnect();
    await send(callPath(call.id, "leave"));
  },
};

document.addEventListener("click", async (event) => {
  const button = event.target.closest?.("[data-gc-action], [data-gc-start], [data-gc-person]");
  if (!button || !page) return;
  if (button.closest(".mc-chat-menu")) page.closeMenus();
  button.disabled = true;
  try {
    if (button.dataset.gcAction) await actions[button.dataset.gcAction](button);
    else if (button.dataset.gcStart) {
      if (now || page.isBusy()) throw new Error("Finish your other call first.");
      const chat = page.getChat();
      const kind = button.dataset.gcStart;
      const started = await send(`/api/chats/${encodeURIComponent(chat.id)}/group-calls`, { kind: kind === "voice-chat" ? "voice" : "call", video: kind === "video-call" });
      page.setModal(null);
      await enter(started, chat.other.name);
    } else {
      const { gcPerson, do: change } = button.dataset;
      if (change === "remove" && !window.confirm("Remove this person from the call? They can't come back to it.")) return;
      page.toast((await send(callPath(now.call.id, `people/${encodeURIComponent(gcPerson)}/${change}`))).message);
    }
  } catch (error) {
    page.toast(error.message);
  } finally {
    button.disabled = false;
  }
});

// Closing the browser tab leaves the call at once.
window.addEventListener("pagehide", () => {
  if (now) void fetch(callPath(now.call.id, "leave"), { method: "POST", keepalive: true, credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: "{}" }).catch(() => {});
});

export function connectGroupCalls(context) {
  page = context;
  savePending();
}
