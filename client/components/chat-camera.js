// Video notes: a short round video recorded in the chat, up to one minute.
import { icon, escapeHtml } from "../utils.js";

const MAX_MS = 60000;
let page = null; // same context as community-admin.js
let camera = null; // { modal, stream, recorder, chunks, startedAt, elapsed, timer }

const clock = (ms) => `${Math.floor(ms / 60000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, "0")}`;

export const cameraItem = () => `<button type="button" data-vn-open>${icon("video")}Video note</button>`;

function cameraWindow(modal) {
  return `<div class="mc-modal-form vn-window"><h2>${icon("video")}Video note</h2>
      <div class="vn-frame"><video data-vn-live autoplay muted playsinline></video></div>
      <p class="vn-time" data-vn-time role="status">${modal.recording ? "0:00" : modal.ready ? "Up to 1 minute" : "Starting the camera…"}</p>
      <div class="mc-modal-actions"><button type="button" class="ep-button ep-button-secondary" data-mc-action="close-modal">Cancel</button>
        ${modal.recording ? '<button type="button" class="ep-button ep-button-primary" data-vn-send>Send</button>' : `<button type="button" class="ep-button ep-button-primary" data-vn-record ${modal.ready ? "" : "disabled"}>Record</button>`}</div></div>`;
}

export const cameraModals = { "chat-camera": cameraWindow };

export function roundVideo(message, src, length) {
  return `<button type="button" class="vn-note" data-vn-play aria-label="Play video note"><video src="${src}" preload="auto" playsinline></video><span>${escapeHtml(length)}</span></button>`;
}

function turnOff() {
  if (!camera) return;
  clearInterval(camera.timer);
  if (camera.recorder?.state === "recording") camera.recorder.stop();
  camera.stream.getTracks().forEach((track) => track.stop());
  camera = null;
}

function draw() {
  page.setModal(camera.modal);
  document.querySelector("[data-vn-live]").srcObject = camera.stream;
}

// Also turns the camera off when the window is closed in any other way.
function tick() {
  if (page.getModal() !== camera.modal || !document.querySelector("[data-vn-live]")) return turnOff();
  if (camera.recorder?.state !== "recording") return undefined;
  camera.elapsed = Math.min(Date.now() - camera.startedAt, MAX_MS);
  document.querySelector("[data-vn-time]").textContent = clock(camera.elapsed);
  if (camera.elapsed >= MAX_MS) {
    camera.recorder.stop();
    document.querySelector("[data-vn-time]").textContent = "1:00 · that is the longest";
  }
  return undefined;
}

async function openCamera() {
  if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) return page.toast("This browser can't record video notes.");
  turnOff();
  const modal = { type: "chat-camera" };
  page.setModal(modal);
  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: { facingMode: "user", width: { ideal: 480 }, height: { ideal: 480 }, aspectRatio: { ideal: 1 } } });
  } catch {
    if (page.getModal() === modal) page.setModal(null);
    return page.toast("Allow the camera and microphone to record a video note.");
  }
  if (page.getModal() !== modal) return stream.getTracks().forEach((track) => track.stop());
  modal.ready = true;
  camera = { modal, stream, timer: setInterval(tick, 200) };
  return draw();
}

function record() {
  const type = ["video/webm;codecs=vp9,opus", "video/webm;codecs=vp8,opus", "video/webm", "video/mp4"].find((name) => MediaRecorder.isTypeSupported(name));
  const recorder = new MediaRecorder(camera.stream, { ...(type ? { mimeType: type } : {}), videoBitsPerSecond: 1000000 });
  const chunks = [];
  recorder.addEventListener("dataavailable", (event) => { if (event.data.size) chunks.push(event.data); });
  Object.assign(camera, { recorder, chunks, startedAt: Date.now(), elapsed: 0 });
  camera.modal.recording = true;
  recorder.start(250);
  draw();
}

async function sendNote(button) {
  const { recorder, chunks, modal } = camera;
  if (recorder.state === "recording") {
    camera.elapsed = Math.min(Date.now() - camera.startedAt, MAX_MS);
    if (camera.elapsed < 800) return page.toast("Record a little longer.");
    const stopped = new Promise((resolve) => recorder.addEventListener("stop", resolve, { once: true }));
    recorder.stop();
    await stopped;
  }
  button.disabled = true;
  const type = (recorder.mimeType || "video/webm").split(";")[0];
  try {
    await page.uploadMedia(new Blob(chunks, { type }), { kind: "video", name: `video-note.${type === "video/mp4" ? "mp4" : "webm"}`, durationMs: camera.elapsed, round: true });
    if (page.getModal() === modal) page.setModal(null);
    turnOff();
  } catch (error) {
    page.toast(error.message);
    button.disabled = false;
  }
  return undefined;
}

document.addEventListener("click", (event) => {
  const button = event.target.closest?.("[data-vn-open], [data-vn-record], [data-vn-send], [data-vn-play]");
  if (!button || !page) return;
  if ("vnPlay" in button.dataset) {
    const video = button.querySelector("video");
    if (video.paused) void video.play().catch(() => {});
    else video.pause();
  } else if ("vnOpen" in button.dataset) {
    document.querySelectorAll(".mc-attach-menu").forEach((menu) => { menu.hidden = true; });
    void openCamera();
  } else if (camera && "vnRecord" in button.dataset) record();
  else if (camera) void sendNote(button);
});

export function connectChatCamera(context) {
  page = context;
}
