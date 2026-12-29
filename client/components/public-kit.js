// Building blocks of the public pages: real EduPilot screens in browser and phone frames,
// section headings, picture-and-text rows, questions and the closing band.
// Text arguments are escaped here; `visual`, `actions` and `content` are trusted markup.
import { icon, escapeHtml } from "../utils.js";

// assets/screens/<name>.webp: width, height, and the width of its small copy <name>-s.webp.
const screens = {
  parent: [1613, 1008, 792],
  student: [1613, 1008, 792],
  teacher: [1613, 1008, 792],
  admin: [1613, 1008, 792],
  plans: [1286, 851, 631],
  course: [1286, 896, 631],
  review: [1286, 717, 631],
  phone: [624, 1280, 390],
};

/* `sizes` tells the browser how wide the picture is shown, so phones load the small copy. */
export function psScreen(name, alt, { sizes = "(max-width: 900px) 92vw, 640px", first = false } = {}) {
  const [width, height, small] = screens[name];
  return `<img src="assets/screens/${name}-s.webp" srcset="assets/screens/${name}-s.webp ${small}w, assets/screens/${name}.webp ${width}w" sizes="${sizes}" width="${width}" height="${height}" alt="${escapeHtml(alt)}" ${first ? 'fetchpriority="high"' : 'loading="lazy"'} decoding="async">`;
}

export function psFrame(name, label, alt, options) {
  return `<div class="ps-frame"><div class="ps-frame-bar"><i aria-hidden="true"></i><span>${icon("lock")}<b>${escapeHtml(label)}</b></span><em>Sample data</em></div>${psScreen(name, alt, options)}</div>`;
}

export function psPhone(name, alt, options = {}) {
  return `<div class="ps-phone">${psScreen(name, alt, { sizes: "300px", ...options })}</div>`;
}

export function psKicker(label, iconName, tone = "blue") {
  return `<span class="ps-kicker ep-tone-${tone}">${icon(iconName)}<span>${escapeHtml(label)}</span></span>`;
}

// Closed shapes that look good with a soft fill behind their lines.
const filledIcons = new Set(["people", "layers", "shield", "message", "folder-open", "video", "award", "star", "user-round", "presentation", "graduation-cap", "house",
  "book-open", "clipboard-check", "credit", "play-circle", "crown-line", "sparkles", "search", "zap", "circle-check", "globe", "target", "pencil"]);

export function psTile(iconName, tone = "blue") {
  return `<span class="ps-tile ep-tone-${tone}" aria-hidden="true">${icon(iconName, filledIcons.has(iconName) ? "is-filled" : "")}</span>`;
}

/* The card's own icon again, large and faint in its corner. */
const psMark = (iconName) => `<span class="ps-mark" aria-hidden="true">${icon(iconName)}</span>`;

export function psTicks(items) {
  return `<ul class="ps-ticks">${items.map((item) => `<li>${icon("check")}<span>${escapeHtml(item)}</span></li>`).join("")}</ul>`;
}

export function psLink(label, href) {
  return `<a class="ps-link" href="${escapeHtml(href)}">${escapeHtml(label)} ${icon("arrow")}</a>`;
}

export function psButton(label, href, kind = "primary") {
  return `<a class="ep-button ep-button-${kind}" href="${escapeHtml(href)}">${escapeHtml(label)}${kind === "ghost" ? "" : ` ${icon("arrow")}`}</a>`;
}

export function psSection(content, { kicker = "", iconName = "info", title = "", text = "", className = "" } = {}) {
  const head = title ? `<header class="ps-head ps-rise">${kicker ? psKicker(kicker, iconName) : ""}<h2>${escapeHtml(title)}</h2>${text ? `<p>${escapeHtml(text)}</p>` : ""}</header>` : "";
  return `<section class="ps-section ${className}"><div class="ps-wrap">${head}${content}</div></section>`;
}

/* One row: words on one side, a screen on a coloured stage on the other. */
export function psFeature({ kicker, title, text, points, linkLabel, href, tone = "blue", visual, stage = "", flip = false }) {
  return `<div class="ps-feature ${flip ? "is-flipped" : ""} ep-tone-${tone}">
    <div class="ps-feature-copy ps-rise"><span class="ps-eyebrow">${escapeHtml(kicker)}</span><h2>${escapeHtml(title)}</h2><p>${escapeHtml(text)}</p>${psTicks(points)}${linkLabel ? psLink(linkLabel, href) : ""}</div>
    <div class="ps-stage ${stage} ps-rise">${visual}</div>
  </div>`;
}

export function psCard({ title, text, iconName, tone = "blue", note = "", visual = "", className = "" }) {
  return `<article class="ps-card ps-rise ep-tone-${tone} ${className}"><div class="ps-card-copy"><div class="ps-card-top">${psTile(iconName, tone)}${note ? `<span class="ps-chip">${escapeHtml(note)}</span>` : ""}</div><h3>${escapeHtml(title)}</h3><p>${escapeHtml(text)}</p></div>${visual || psMark(iconName)}</article>`;
}

/* A card that is one large link. */
export function psLinkCard({ title, text, iconName, tone = "blue", href, linkLabel }) {
  return `<a class="ps-card ps-link-card ps-rise ep-tone-${tone}" href="${escapeHtml(href)}">${psTile(iconName, tone)}<span class="ps-link-copy"><strong>${escapeHtml(title)}</strong><span>${escapeHtml(text)}</span></span><span class="ps-link">${escapeHtml(linkLabel)} ${icon("arrow")}</span>${psMark(iconName)}</a>`;
}

export function psSteps(steps) {
  const tones = ["blue", "teal", "purple"];
  return `<ol class="ps-steps">${steps.map(([iconName, title, text], index) => {
    const tone = tones[index % tones.length];
    return `<li class="ps-card ps-step ps-rise ep-tone-${tone}"><div class="ps-card-top">${psTile(iconName, tone)}<b class="ps-step-number">${index + 1}</b></div><h3>${escapeHtml(title)}</h3><p>${escapeHtml(text)}</p>${index < steps.length - 1 ? `<span class="ps-step-next" aria-hidden="true">${icon("arrow")}</span>` : ""}</li>`;
  }).join("")}</ol>`;
}

/* Stands beside the questions, for the ones that are not answered there. */
export function psHelpCard(title, text, label, href) {
  return `<div class="ps-help ep-tone-blue">${psTile("message", "blue")}<div><strong>${escapeHtml(title)}</strong><p>${escapeHtml(text)}</p>${psLink(label, href)}</div></div>`;
}

export function psQuestions(kicker, title, questions, aside = "") {
  return `<section class="ps-section"><div class="ps-wrap ps-questions">
    <header class="ps-head ps-rise">${psKicker(kicker, "help")}<h2>${escapeHtml(title)}</h2>${aside}</header>
    <div class="ps-faq ps-rise">${questions.map(([question, answer], index) => `<details name="public-questions" ${index ? "" : "open"}><summary>${escapeHtml(question)}<span class="ps-toggle">${icon("chevron")}</span></summary><p>${escapeHtml(answer)}</p></details>`).join("")}</div>
  </div></section>`;
}

export function psBand({ kicker, title, text, actions }) {
  return `<section class="ps-section ps-band-section"><div class="ps-wrap"><div class="ps-band"><div class="ps-band-art" aria-hidden="true">${["book-open", "video", "star", "graduation-cap", "people", "message"].map((name) => `<i>${icon(name)}</i>`).join("")}</div><span class="ps-eyebrow">${escapeHtml(kicker)}</span><h2>${escapeHtml(title)}</h2><p>${escapeHtml(text)}</p><div class="ep-actions">${actions}</div></div></div></section>`;
}
