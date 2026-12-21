import { icon, escapeHtml } from "../utils.js";

/*
 * EduPilot UI kit: reusable markup helpers for the "ep-" components defined in
 * design-system.css. Text arguments are escaped here; pass plain strings.
 * Tones: blue, teal, green, orange, purple, red.
 */
export function epIconBadge(iconName, tone = "blue") {
  return `<span class="ep-icon-badge ep-tone-${tone}" aria-hidden="true"><span>${icon(iconName)}</span></span>`;
}

export function epBadge(label, tone = "blue", iconName = "") {
  return `<span class="ep-badge ep-tone-${tone}">${iconName ? icon(iconName) : ""}${escapeHtml(label)}</span>`;
}

export function epSection(title, iconName, content, className = "") {
  return `<section class="ep-section ${className}" aria-label="${escapeHtml(title)}">
    <h2 class="ep-section-label">${icon(iconName)}<span>${escapeHtml(title)}</span></h2>
    ${content}
  </section>`;
}

export function epWave() {
  return '<svg class="ep-wave" viewBox="0 0 300 70" preserveAspectRatio="none" aria-hidden="true"><path d="M0 46c28 4 42-16 72-14s38 20 70 14 40-34 76-34 48 20 82 12v46H0z" opacity=".16"/><path d="M0 58c34-2 46-18 80-14s44 16 78 8 44-24 76-20 40 14 66 8v30H0z" opacity=".22"/></svg>';
}

export function epInfoCard({ title, text, iconName, tone = "blue", note = "" }) {
  return `<article class="ep-card ep-card-wave ep-tone-${tone}">
    <div class="ep-card-top">${epIconBadge(iconName, tone)}${note ? epBadge(note, tone) : ""}</div>
    <h3>${escapeHtml(title)}</h3>
    <p>${escapeHtml(text)}</p>
    ${epWave()}
  </article>`;
}

export function epActionCard({ title, text, iconName, tone = "blue", href, linkLabel }) {
  return `<a class="ep-card ep-action-card ep-tone-${tone}" href="${escapeHtml(href)}">
    ${epIconBadge(iconName, tone)}
    <span class="ep-action-copy"><strong>${escapeHtml(title)}</strong><span>${escapeHtml(text)}</span></span>
    <span class="ep-pill-link">${escapeHtml(linkLabel)} ${icon("arrow")}</span>
  </a>`;
}

export function epNotice(title, content, { iconName = "info", tone = "blue" } = {}) {
  return `<div class="ep-notice ep-tone-${tone}">${epIconBadge(iconName, tone)}<div><strong>${escapeHtml(title)}</strong><p>${content}</p></div></div>`;
}

export function epEmptyState({ title, text, action = "" }) {
  return `<div class="ep-card ep-empty">
    <svg class="ep-empty-art ep-box-art" viewBox="0 0 120 100" aria-hidden="true"><defs><linearGradient id="ep-box-left" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3d82f7"/><stop offset="1" stop-color="#2157d9"/></linearGradient><linearGradient id="ep-box-right" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2463e0"/><stop offset="1" stop-color="#173f9f"/></linearGradient><linearGradient id="ep-box-inside" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0b2341"/><stop offset="1" stop-color="#1b4a80"/></linearGradient><linearGradient id="ep-box-flapl" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#c4dbff"/><stop offset="1" stop-color="#7fb0ff"/></linearGradient><linearGradient id="ep-box-flapr" x1="1" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#e2edff"/><stop offset="1" stop-color="#a9caff"/></linearGradient></defs><ellipse class="ep-box-shadow" cx="60" cy="93" rx="34" ry="5" fill="#cfddfb"/><g class="ep-box-float"><path d="M26 42 60 30l34 12-34 12z" fill="url(#ep-box-inside)"/><path class="ep-box-flap-left" d="M26 42 13 29l34-12 13 13z" fill="url(#ep-box-flapl)"/><path class="ep-box-flap-right" d="m94 42 13-13-34-12-13 13z" fill="url(#ep-box-flapr)"/><path d="M26 42 60 54v34L26 75z" fill="url(#ep-box-left)"/><path d="m94 42-34 12v34l34-13z" fill="url(#ep-box-right)"/><path d="M60 54v34" stroke="#ffffff" stroke-opacity=".28" stroke-width="1.2"/><path d="m33 58 18 6.5" stroke="#ffffff" stroke-opacity=".45" stroke-width="2.4" stroke-linecap="round"/><path d="m33 64 11 4" stroke="#ffffff" stroke-opacity=".3" stroke-width="2.4" stroke-linecap="round"/></g><circle class="ep-box-spark ep-box-spark-1" cx="28" cy="14" r="3" fill="#27b9c7"/><circle class="ep-box-spark ep-box-spark-2" cx="93" cy="9" r="3.6" fill="#f59e0b"/><path class="ep-box-spark ep-box-spark-3" d="M60 3v11m-5.5-5.5h11" stroke="#8b5cf6" stroke-width="2.6" stroke-linecap="round"/><circle class="ep-box-spark ep-box-spark-4" cx="106" cy="27" r="2.2" fill="#ec4899"/></svg>
    <h3>${escapeHtml(title)}</h3><p>${escapeHtml(text)}</p>${action}
  </div>`;
}

export function epLoadingState(label) {
  return `<div class="ep-card ep-loading" role="status"><span class="ep-skeleton ep-skeleton-tile" aria-hidden="true"></span><div><p>${escapeHtml(label)}</p><span class="ep-skeleton" aria-hidden="true"></span><span class="ep-skeleton" aria-hidden="true"></span></div></div>`;
}

export function epArt(iconName = "") {
  const centre = iconName
    ? `<span class="ep-art-glyph">${icon(iconName)}</span>`
    : '<svg class="ep-art-books" viewBox="0 0 200 170" aria-hidden="true"><path d="M98 14 168 128H28z" fill="none" stroke="#9fd0ff" stroke-width="9" stroke-linejoin="round"/><path d="M98 58 130 110H66z" fill="none" stroke="#9fd0ff" stroke-width="5" stroke-linejoin="round" opacity=".65"/><path d="m54 132 62-16 62 14-62 18z" fill="#fff"/><path d="M54 132v14l62 18v-16z" fill="#f59e0b"/><path d="M178 130v14l-62 20v-16z" fill="#fde2ae"/><path d="m50 108 62-16 62 14-62 18z" fill="#3f86ff"/><path d="M50 108v14l62 18v-16z" fill="#123f9e"/><path d="M174 106v14l-62 20v-16z" fill="#e8f1ff"/></svg>';
  return `<div class="ep-art" aria-hidden="true"><svg class="ep-art-marks" viewBox="0 0 400 300" preserveAspectRatio="xMidYMid slice" fill="none" stroke="#fff" stroke-width="5" stroke-linecap="round"><path d="m52 62 20 20m0-20L52 82M330 52v26m-13-13h26M348 206l16 16m0-16-16 16M58 214h24M70 202v24" opacity=".5"/><circle cx="120" cy="34" r="5" opacity=".4"/><circle cx="300" cy="256" r="7" opacity=".35"/><path d="M-10 280c90-50 140 10 220-20s120-70 210-40" opacity=".16" stroke-width="26"/></svg>${centre}</div>`;
}

/* Signed-in portal helpers. Wrap page content in epPage(...) to adopt them. */
export function epPage(content) {
  return `<div class="ep-portal">${content}</div>`;
}

export function epStat({ value, label, iconName = "chart", tone = "blue" }) {
  return `<article class="ep-card ep-card-wave ep-stat ep-tone-${tone}">
    ${epIconBadge(iconName, tone)}
    <strong>${escapeHtml(value)}</strong><span>${escapeHtml(label)}</span>
    ${epWave()}
  </article>`;
}

/* `actions` is trusted markup (buttons or links). */
export function epRecord({ title, detail, iconName = "file", tone = "blue", badge = "", badgeTone = tone, actions = "" }) {
  return `<article class="ep-record"><span class="ep-record-mark ep-tone-${tone}">${icon(iconName)}</span><span class="ep-record-copy"><strong>${escapeHtml(title)}</strong><small>${escapeHtml(detail)}</small></span>${badge ? epBadge(badge, badgeTone) : ""}${actions ? `<span class="ep-record-actions">${actions}</span>` : ""}</article>`;
}

/* Initials avatar for a person (learner, parent, educator); tone is stable per name. */
export function epAvatar(name) {
  const text = String(name || "").trim();
  const initials = text.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]).join("").toUpperCase() || "?";
  let hash = 0;
  for (const char of text) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  const tone = ["blue", "teal", "purple", "orange"][hash % 4];
  return `<span class="ep-avatar ep-tone-${tone}" aria-hidden="true">${escapeHtml(initials)}</span>`;
}

/* Small icon + text chips, e.g. [["book-open", "2 courses"]]. */
export function epMetaChips(items) {
  return `<ul class="ep-meta-chips">${items.map(([iconName, label]) => `<li>${icon(iconName)}<span>${escapeHtml(label)}</span></li>`).join("")}</ul>`;
}

export function epProgress(value, max, label) {
  const percent = max > 0 ? Math.min(100, Math.round((value / max) * 100)) : 0;
  return `<div class="ep-progress"><span>${escapeHtml(label)}</span><strong>${percent}%</strong><div role="progressbar" aria-label="${escapeHtml(label)}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${percent}"><i style="width:${percent}%"></i></div></div>`;
}
