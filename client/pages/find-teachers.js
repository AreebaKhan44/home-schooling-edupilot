// Teacher Connect, phase 2: the family side. Parents and students find
// teachers recommended for a child, open a teacher's public profile, and
// send requests, save, review, block or report. My teachers lists every
// connection, request, saved teacher, child suggestion and block.
import { icon, escapeHtml } from "../utils.js";
import { currentApiUser } from "../session.js";
import { epAvatar, epBadge, epEmptyState, epLoadingState, epPage, epStat } from "../components/ui-kit.js";
import { renderTeacherPublicView, teacherOptions, useLibraryLists } from "./teacher-profile.js";

export const findTeacherRoutes = new Set(["find-teachers", "teacher-view", "my-teachers"]);

const defaultFilters = { q: "", subject: "", grade: "", board: "", mode: "", city: "", language: "", maxRate: "", trial: "", saved: "", sort: "recommended" };
const state = { filters: { ...defaultFilters }, page: 1, learnerId: "", list: null, detail: null, mine: null, panel: "", chat: null };
const reportReasons = ["Fake or misleading profile", "Inappropriate content", "Asked for payment outside EduPilot",
  "Harassment or unsafe behaviour", "Spam", "Other"];
const modeLabel = Object.fromEntries(teacherOptions.modes.map(([value, label]) => [value, label]));
const statusBadge = {
  pending: ["Request sent", "orange", "clock"],
  accepted: ["Connected", "green", "circle-check"],
  declined: ["Declined", "slate", "circle-x"],
};

function api(path, options) {
  return window.edupilotApi.request(path, options);
}

function shell(content, title, subtitle) {
  document.querySelector("#app").innerHTML = window.appShared.renderShell(epPage(content), title, subtitle);
}

function toast(message) {
  window.appShared.showDemoToast(message);
}

function option(value, label, selected) {
  return `<option value="${escapeHtml(value)}" ${String(value) === String(selected) ? "selected" : ""}>${escapeHtml(label)}</option>`;
}

function money(amount, currency) {
  if (amount === null || amount === undefined || amount === "") return "";
  try {
    return new Intl.NumberFormat(undefined, { style: "currency", currency, maximumFractionDigits: 0 }).format(amount);
  } catch {
    return `${currency} ${amount}`;
  }
}

function photo(url, name, className = "ft-photo") {
  return url ? `<img class="${className}" src="${escapeHtml(url)}" alt="">` : `<span class="${className}">${epAvatar(name)}</span>`;
}

function stars(average, count) {
  if (!count) return `<span class="ft-rating ft-rating-none">${icon("star")}New</span>`;
  return `<span class="ft-rating" aria-label="Rated ${average} out of 5 from ${count} ${count === 1 ? "review" : "reviews"}">${icon("star")}<strong>${average.toFixed(1)}</strong><span>(${count})</span></span>`;
}

function dateLabel(value) {
  return value ? new Date(value).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" }) : "";
}

function isStudent() {
  return currentApiUser()?.role === "student";
}

/* ---------- Find teachers ---------- */

function listQuery() {
  const params = new URLSearchParams();
  if (state.learnerId) params.set("learnerId", state.learnerId);
  for (const [key, value] of Object.entries(state.filters)) if (value) params.set(key, value);
  if (state.page > 1) params.set("page", String(state.page));
  return params.toString();
}

function renderLearnerPicker(data) {
  if (isStudent()) return "";
  if (!data.learners.length) {
    return `<section class="ep-card ft-intro"><div><h2>Find the right teacher</h2><p>Add your child in <a href="#family-setup">Child access</a> with their class and board, and we will recommend teachers who match them.</p></div></section>`;
  }
  const selected = data.learners.find((learner) => learner.id === data.selectedLearnerId);
  const detail = selected ? [selected.grade, selected.board, selected.subjects.slice(0, 3).join(", ")].filter(Boolean).join(" · ") : "";
  return `<section class="ep-card ft-intro">
    <div><h2>Recommended for ${escapeHtml(selected?.name || "your child")}</h2>
      <p>${detail ? escapeHtml(detail) : "Add a class and board to your child's profile for better matches."}</p></div>
    <div class="ft-learners" role="group" aria-label="Choose a child">
      ${data.learners.map((learner) => `<button type="button" class="ft-learner ${learner.id === data.selectedLearnerId ? "is-active" : ""}" data-ft-action="learner" data-learner-id="${learner.id}" aria-pressed="${learner.id === data.selectedLearnerId}">${epAvatar(learner.name)}<span>${escapeHtml(learner.name.split(" ")[0])}</span></button>`).join("")}
    </div>
  </section>`;
}

function renderFilters(data) {
  const f = state.filters;
  const subjects = [...new Set([...data.facets.subjects, ...teacherOptions.subjects])].sort();
  return `<form class="ep-card ft-toolbar" data-ft-form="filters" role="search">
    <label class="ep-field ft-search"><span>Search</span><input type="search" name="q" value="${escapeHtml(f.q)}" maxlength="100" placeholder="Name, subject, class, board or city"></label>
    <label class="ep-field"><span>Subject</span><select name="subject" data-ft-auto>${option("", "Any subject", f.subject)}${subjects.map((item) => option(item, item, f.subject)).join("")}</select></label>
    <label class="ep-field"><span>Class</span><select name="grade" data-ft-auto>${option("", "Any class", f.grade)}${teacherOptions.grades.map((item) => option(item, item, f.grade)).join("")}</select></label>
    <label class="ep-field"><span>Board</span><select name="board" data-ft-auto>${option("", "Any board", f.board)}${teacherOptions.boards.map((item) => option(item, item, f.board)).join("")}</select></label>
    <label class="ep-field"><span>How</span><select name="mode" data-ft-auto>${option("", "Any way", f.mode)}${teacherOptions.modes.map(([value, label]) => option(value, label, f.mode)).join("")}</select></label>
    <label class="ep-field"><span>City</span><select name="city" data-ft-auto>${option("", "Any city", f.city)}${data.facets.cities.map((item) => option(item, item, f.city)).join("")}</select></label>
    <label class="ep-field"><span>Language</span><select name="language" data-ft-auto>${option("", "Any language", f.language)}${teacherOptions.languages.map((item) => option(item, item, f.language)).join("")}</select></label>
    <label class="ep-field"><span>Max fee / hour</span><input type="number" name="maxRate" min="1" step="1" value="${escapeHtml(f.maxRate)}" placeholder="Any"></label>
    <label class="ep-field"><span>Sort by</span><select name="sort" data-ft-auto>${option("recommended", "Best match", f.sort)}${option("rating", "Highest rated", f.sort)}${option("experience", "Most experience", f.sort)}${option("fee_low", "Lowest fee", f.sort)}${option("fee_high", "Highest fee", f.sort)}</select></label>
    <div class="ft-toggles">
      <label class="ft-toggle"><input type="checkbox" name="trial" value="1" data-ft-auto ${f.trial ? "checked" : ""}><span>Free trial</span></label>
      <label class="ft-toggle"><input type="checkbox" name="saved" value="1" data-ft-auto ${f.saved ? "checked" : ""}><span>Saved only</span></label>
    </div>
    <div class="ft-toolbar-actions">
      <button class="ep-button ep-button-primary" type="submit">${icon("search")}Search</button>
      <button class="ep-button ep-button-secondary" type="button" data-ft-action="reset">Clear</button>
    </div>
  </form>`;
}

function renderCard(teacher) {
  const status = teacher.connectionStatus && statusBadge[teacher.connectionStatus];
  const rate = money(teacher.hourlyRate, teacher.rateCurrency);
  const facts = [
    teacher.experienceYears ? ["clock", `${teacher.experienceYears}+ yrs`] : null,
    teacher.modes.length ? ["video", teacher.modes.map((mode) => modeLabel[mode] || mode).join(" · ")] : null,
    teacher.city ? ["house", [teacher.area, teacher.city].filter(Boolean).join(", ")] : null,
  ].filter(Boolean);
  return `<article class="ep-card ft-card">
    <div class="ft-card-head">
      ${photo(teacher.photoUrl, teacher.name)}
      <div class="ft-card-title">
        <h3><button type="button" class="ft-link" data-ft-action="open" data-teacher-id="${teacher.id}">${escapeHtml(teacher.name)}</button></h3>
        ${teacher.headline ? `<p>${escapeHtml(teacher.headline)}</p>` : ""}
        <div class="ft-card-meta">${stars(teacher.rating.average, teacher.rating.count)}${teacher.offersTrial ? epBadge("Free trial", "orange", "sparkles") : ""}${status ? epBadge(status[0], status[1], status[2]) : ""}</div>
      </div>
      <button type="button" class="ft-save ${teacher.saved ? "is-saved" : ""}" data-ft-action="save" data-teacher-id="${teacher.id}" data-saved="${teacher.saved ? "false" : "true"}" aria-pressed="${teacher.saved}" aria-label="${teacher.saved ? "Remove from saved" : "Save teacher"}" title="${teacher.saved ? "Saved" : "Save"}">${icon("bookmark")}</button>
    </div>
    ${teacher.subjects.length ? `<div class="tc-chips">${teacher.subjects.slice(0, 4).map((item) => `<span class="tc-chip tc-chip-blue">${escapeHtml(item)}</span>`).join("")}${teacher.subjects.length > 4 ? `<span class="tc-chip tc-chip-teal">+${teacher.subjects.length - 4}</span>` : ""}</div>` : ""}
    ${facts.length ? `<ul class="ft-facts">${facts.map(([iconName, label]) => `<li>${icon(iconName)}<span>${escapeHtml(label)}</span></li>`).join("")}</ul>` : ""}
    ${teacher.reasons.length ? `<ul class="ft-reasons" aria-label="Why we recommend this teacher">${teacher.reasons.slice(0, 3).map((reason) => `<li>${icon("check")}<span>${escapeHtml(reason)}</span></li>`).join("")}</ul>` : ""}
    <div class="ft-card-foot">
      <span class="ft-fee">${rate ? `<strong>${escapeHtml(rate)}</strong><span>/ hour</span>` : '<span class="tc-muted">Fee on request</span>'}</span>
      <button class="ep-button ep-button-primary" type="button" data-ft-action="open" data-teacher-id="${teacher.id}">View profile</button>
    </div>
  </article>`;
}

function renderList(data) {
  const pages = Math.max(1, Math.ceil(data.total / data.pageSize));
  const filtered = Object.entries(state.filters).some(([key, value]) => value && value !== defaultFilters[key]);
  const results = data.teachers.length
    ? `<div class="ft-grid">${data.teachers.map(renderCard).join("")}</div>`
    : epEmptyState({
      title: filtered ? "No teachers match these filters" : data.connectedHidden ? "No other teachers right now" : "No teachers yet",
      text: filtered ? "Try fewer filters or a different subject."
        : data.connectedHidden ? "Teachers you are already connected with are in My teachers." : "Teachers appear here once their account is approved.",
      action: filtered ? '<button class="ep-button ep-button-secondary" type="button" data-ft-action="reset">Clear filters</button>' : "",
    });
  const pager = pages > 1 ? `<nav class="ft-pager" aria-label="Pages">
    <button class="ep-button ep-button-secondary" type="button" data-ft-action="page" data-page="${data.page - 1}" ${data.page <= 1 ? "disabled" : ""}>Previous</button>
    <span>Page ${data.page} of ${pages}</span>
    <button class="ep-button ep-button-secondary" type="button" data-ft-action="page" data-page="${data.page + 1}" ${data.page >= pages ? "disabled" : ""}>Next</button>
  </nav>` : "";
  return `<div class="ft-page">
    ${renderLearnerPicker(data)}
    ${renderFilters(data)}
    <div class="ft-results-head"><strong>${data.total} ${data.total === 1 ? "teacher" : "teachers"}</strong><a href="#my-teachers">${icon("users")}My teachers</a></div>
    ${results}
    ${pager}
    <p class="tc-muted ft-safety">${icon("shield")}<span>Teachers never see your phone number or email. Keep conversations and payments inside EduPilot until you know the teacher.</span></p>
  </div>`;
}

/* ---------- Teacher profile (family view) ---------- */

function connectionLine(learner) {
  const connection = learner.connection;
  if (!connection) return "";
  const badge = statusBadge[connection.status] || [connection.status, "slate", "info"];
  return `<li>${epAvatar(learner.name)}<span><strong>${escapeHtml(learner.name)}</strong>${connection.subject ? ` · ${escapeHtml(connection.subject)}` : ""}</span>${epBadge(badge[0], badge[1], badge[2])}</li>`;
}

function requestForm(detail) {
  const { teacher, relation } = detail;
  const open = relation.learners.filter((learner) => !learner.connection || learner.connection.status === "declined");
  if (!relation.learners.length) return `<p class="tc-muted">Add your child in <a href="#family-setup">Child access</a> to send a request.</p>`;
  if (!open.length) return "";
  const subjects = teacher.profile.subjects || [];
  const preselect = open.find((learner) => String(learner.id) === String(state.learnerId)) || open[0];
  return `<form class="ft-form" data-ft-form="request">
    <h4>Send a request</h4>
    <label class="ep-field"><span>For</span><select name="learnerId" required>${open.map((learner) => option(learner.id, [learner.name, learner.grade].filter(Boolean).join(" · "), preselect.id)).join("")}</select></label>
    ${subjects.length ? `<label class="ep-field"><span>Subject</span><select name="subject">${subjects.map((item) => option(item, item, preselect.subjects.find((own) => subjects.includes(own)) || subjects[0])).join("")}</select></label>` : ""}
    <label class="ep-field"><span>Message to the teacher <em>(optional)</em></span><textarea name="message" rows="3" maxlength="1000" placeholder="Tell the teacher what your child needs help with."></textarea></label>
    ${teacher.profile.offersTrial ? '<label class="ft-toggle"><input type="checkbox" name="wantsTrial" value="1" checked><span>We would like a free trial class</span></label>' : ""}
    <button class="ep-button ep-button-primary ep-button-full" type="submit">${icon("send")}Send request</button>
    <p class="mock-feedback" role="status"></p>
  </form>`;
}

function trialForm(detail) {
  const { teacher, relation } = detail;
  const accepted = relation.learners.filter((learner) => learner.connection?.status === "accepted");
  if (!accepted.length) return "";
  if (state.panel !== "trial") {
    return `<button class="ep-button ep-button-secondary ep-button-full" type="button" data-ft-action="panel" data-panel="trial">${icon("calendar")}${teacher.profile.offersTrial ? "Book a free trial class" : "Ask for an introductory class"}</button>`;
  }
  const subjects = teacher.profile.subjects || [];
  const soon = new Date(Date.now() + 26 * 60 * 60 * 1000);
  soon.setMinutes(0, 0, 0);
  const local = new Date(soon.getTime() - soon.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  return `<form class="ft-form" data-ft-form="trial">
    <h4>Introductory class</h4>
    <label class="ep-field"><span>For</span><select name="connectionId" required>${accepted.map((learner) => option(learner.connection.id, learner.name, accepted[0].connection.id)).join("")}</select></label>
    <label class="ep-field"><span>Subject</span>${subjects.length ? `<select name="subject" required>${subjects.map((item) => option(item, item, accepted[0].connection.subject || subjects[0])).join("")}</select>` : `<input name="subject" maxlength="80" value="${escapeHtml(accepted[0].connection.subject || "")}" required>`}</label>
    <label class="ep-field"><span>Preferred time</span><input type="datetime-local" name="preferredAt" value="${local}" required></label>
    <label class="ep-field"><span>Note <em>(optional)</em></span><textarea name="note" rows="2" maxlength="1000"></textarea></label>
    <div class="ft-form-actions"><button class="ep-button ep-button-primary" type="submit">Send</button><button class="ep-button ep-button-secondary" type="button" data-ft-action="panel" data-panel="">Cancel</button></div>
    <p class="mock-feedback" role="status"></p>
  </form>`;
}

function studentActions(detail) {
  const { relation } = detail;
  const own = relation.learners[0]?.connection;
  if (own?.status === "accepted") return `<p class="ft-state">${icon("circle-check")}You are connected with this teacher.</p>`;
  if (own?.status === "pending") return `<p class="ft-state">${icon("clock")}Your parent's request is waiting for the teacher.</p>`;
  if (relation.suggestion?.status === "pending") return `<p class="ft-state">${icon("clock")}Sent to your parent. They can send the request for you.</p>`;
  return `<form class="ft-form" data-ft-form="suggest">
    <h4>Ask my parent</h4>
    <p class="tc-muted">Teacher requests are sent by your parent. We will show them this teacher.</p>
    <label class="ep-field"><span>Note for your parent <em>(optional)</em></span><textarea name="note" rows="2" maxlength="500" placeholder="Why would you like this teacher?"></textarea></label>
    <button class="ep-button ep-button-primary ep-button-full" type="submit">${icon("send")}Ask my parent</button>
    <p class="mock-feedback" role="status"></p>
  </form>`;
}

function reportForm() {
  return `<form class="ft-form ft-report" data-ft-form="report">
    <h4>${icon("flag")}Report this teacher</h4>
    <label class="ep-field"><span>Reason</span><select name="reason" required>${option("", "Choose a reason", "")}${reportReasons.map((reason) => option(reason, reason, "")).join("")}</select></label>
    <label class="ep-field"><span>What happened? <em>(optional)</em></span><textarea name="details" rows="3" maxlength="1500"></textarea></label>
    <label class="ft-toggle"><input type="checkbox" name="block" value="1"><span>Also block this teacher</span></label>
    <div class="ft-form-actions"><button class="ep-button ep-button-danger" type="submit">Send report</button><button class="ep-button ep-button-secondary" type="button" data-ft-action="panel" data-panel="">Cancel</button></div>
    <p class="mock-feedback" role="status"></p>
  </form>`;
}

function chatPanel(detail) {
  const chat = state.chat;
  if (!chat) return "";
  const me = Number(currentApiUser()?.id);
  const firstName = escapeHtml(detail.teacher.name.split(" ")[0]);
  let status = "";
  if (!chat.conversation && chat.canSend && !chat.connected) {
    status = `Your first message is sent as a <strong>message request</strong>. You can send ${chat.messagesLeft} messages until ${firstName} replies.`;
  } else if (chat.conversation?.status === "request") {
    status = chat.messagesLeft > 0
      ? `Message request · ${chat.messagesLeft} ${chat.messagesLeft === 1 ? "message" : "messages"} left until ${firstName} replies.`
      : `Waiting for ${firstName} to reply. You can send more once they accept.`;
  } else if (chat.conversation?.status === "accepted") {
    return `<section class="ft-form ft-chat" aria-label="Messages with ${firstName}">
      <h4>${icon("message")}Messages</h4>
      <p class="tc-muted">You and ${firstName} are chatting. Photos, voice messages and calls are in Messages.</p>
      <button class="ep-button ep-button-primary ep-button-full" type="button" data-ft-action="open-chat" data-conversation-id="${escapeHtml(chat.conversation.id)}">${icon("message")}Open chat</button>
    </section>`;
  }
  const thread = chat.messages.length
    ? `<ol class="ft-chat-thread">${chat.messages.map((message) => `<li class="${Number(message.senderId) === me ? "is-mine" : ""}"><p>${escapeHtml(message.body)}</p><time datetime="${escapeHtml(message.createdAt)}">${escapeHtml(new Date(message.createdAt).toLocaleString(undefined, { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }))}</time></li>`).join("")}</ol>`
    : "";
  const form = chat.canSend && chat.messagesLeft !== 0
    ? `<form class="ft-chat-form" data-ft-form="message">
        <label class="sr-only" for="ft-chat-text">Message ${firstName}</label>
        <textarea id="ft-chat-text" name="body" rows="2" maxlength="2000" placeholder="Write a message…" required></textarea>
        <button class="ep-button ep-button-primary" type="submit" aria-label="Send">${icon("send")}</button>
        <p class="mock-feedback" role="status"></p>
      </form>`
    : (chat.reason ? `<p class="ft-state ft-state-warn">${icon("info")}${escapeHtml(chat.reason)}</p>` : "");
  return `<section class="ft-form ft-chat" aria-label="Messages with ${firstName}">
    <h4>${icon("message")}Messages</h4>
    ${status ? `<p class="tc-muted">${status}</p>` : ""}
    ${thread}
    ${form}
    <p class="tc-muted ft-chat-tip">${icon("shield")}<span>Don't share phone numbers or pay outside EduPilot.</span></p>
  </section>`;
}

function canMessage(detail) {
  if (!isStudent()) return true;
  return detail.relation.learners[0]?.connection?.status === "accepted";
}

function renderActions(detail) {
  const { teacher, relation } = detail;
  if (relation.blockedByMe) {
    return `<div class="ft-actions"><p class="ft-state ft-state-warn">${icon("ban")}You blocked this teacher. They cannot see your requests or contact you.</p>
      <button class="ep-button ep-button-secondary ep-button-full" type="button" data-ft-action="block" data-teacher-id="${teacher.id}" data-blocked="false">Unblock</button></div>`;
  }
  const connections = relation.learners.map(connectionLine).filter(Boolean).join("");
  return `<div class="ft-actions">
    ${connections && !isStudent() ? `<ul class="ft-connections">${connections}</ul>` : ""}
    ${isStudent() ? studentActions(detail) : `${requestForm(detail)}${trialForm(detail)}`}
    ${canMessage(detail) ? `<button class="ep-button ep-button-secondary ep-button-full" type="button" data-ft-action="panel" data-panel="${state.panel === "message" ? "" : "message"}" aria-expanded="${state.panel === "message"}">${icon("message")}Message</button>` : ""}
    ${state.panel === "message" ? chatPanel(detail) : ""}
    <div class="ft-secondary">
      <button class="ep-button ep-button-secondary" type="button" data-ft-action="save" data-teacher-id="${teacher.id}" data-saved="${relation.saved ? "false" : "true"}" aria-pressed="${relation.saved}">${icon("bookmark")}${relation.saved ? "Saved" : "Save"}</button>
      <button class="ep-button ep-button-secondary" type="button" data-ft-action="panel" data-panel="${state.panel === "report" ? "" : "report"}">${icon("flag")}Report</button>
      <button class="ep-button ep-button-secondary" type="button" data-ft-action="block" data-teacher-id="${teacher.id}" data-blocked="true">${icon("ban")}Block</button>
    </div>
    ${state.panel === "report" ? reportForm() : ""}
  </div>`;
}

function renderReviews(detail) {
  const { rating, reviews, relation } = detail;
  const mine = relation.myReview;
  const form = relation.canReview ? `<form class="ft-form ft-review-form" data-ft-form="review">
    <h4>${mine ? "Your review" : "Rate this teacher"}</h4>
    <fieldset class="ft-stars-input"><legend class="tc-muted">Rating</legend>
      ${[5, 4, 3, 2, 1].map((value) => `<input type="radio" id="ft-star-${value}" name="rating" value="${value}" ${mine?.rating === value ? "checked" : ""} required><label for="ft-star-${value}" title="${value} ${value === 1 ? "star" : "stars"}">${icon("star")}<span class="sr-only">${value} ${value === 1 ? "star" : "stars"}</span></label>`).join("")}
    </fieldset>
    <label class="ep-field"><span>Comment <em>(optional)</em></span><textarea name="comment" rows="3" maxlength="1000">${escapeHtml(mine?.comment || "")}</textarea></label>
    <div class="ft-form-actions"><button class="ep-button ep-button-primary" type="submit">${mine ? "Update review" : "Post review"}</button>${mine ? '<button class="ep-button ep-button-secondary" type="button" data-ft-action="delete-review">Remove</button>' : ""}</div>
    <p class="mock-feedback" role="status"></p>
  </form>` : "";
  const list = reviews.length
    ? `<ul class="ft-reviews">${reviews.map((review) => `<li><div class="ft-review-head"><strong>${escapeHtml(review.reviewerName || "Parent")}</strong><span class="ft-review-stars" aria-label="${review.rating} out of 5">${"★".repeat(review.rating)}<span>${"★".repeat(5 - review.rating)}</span></span><span class="tc-muted">${escapeHtml(dateLabel(review.createdAt))}</span></div>${review.comment ? `<p>${escapeHtml(review.comment)}</p>` : ""}</li>`).join("")}</ul>`
    : '<p class="tc-muted">No reviews yet. Families connected with this teacher can leave one.</p>';
  return `<section class="ep-card tc-block ft-review-block">
    <h3>${icon("star")}<span>Reviews</span>${rating.count ? `<span class="ft-review-summary">${rating.average.toFixed(1)} · ${rating.count} ${rating.count === 1 ? "review" : "reviews"}</span>` : ""}</h3>
    ${form}${list}
  </section>`;
}

function renderDetail(detail) {
  const view = renderTeacherPublicView(detail.teacher, {
    actions: renderActions(detail),
    note: `<button class="ft-back" type="button" data-ft-action="back">${icon("arrow")}Back to teachers</button>`,
  });
  return `<div class="ft-detail">${view}${renderReviews(detail)}</div>`;
}

/* ---------- My teachers ---------- */

function personRow(row, { meta = "", badge = "", actions = "", extra = "" }) {
  return `<li class="ft-person">
    ${photo(row.photoUrl, row.teacherName, "ft-person-photo")}
    <div class="ft-person-copy"><strong>${escapeHtml(row.teacherName)}</strong>${row.headline ? `<span>${escapeHtml(row.headline)}</span>` : ""}${meta ? `<span class="tc-muted">${meta}</span>` : ""}</div>
    ${badge}
    <div class="ft-person-actions">${row.isPublished ? `<button class="ep-button ep-button-secondary" type="button" data-ft-action="open" data-teacher-id="${row.teacherId}">View profile</button>` : ""}${actions}</div>${extra}
  </li>`;
}

function mineSection(title, iconName, rows, empty) {
  return `<section class="ep-card tc-block"><h3>${icon(iconName)}<span>${escapeHtml(title)}</span><span class="ft-count">${rows.length}</span></h3>${rows.length ? `<ul class="ft-people">${rows.join("")}</ul>` : `<p class="tc-muted">${escapeHtml(empty)}</p>`}</section>`;
}

// The subjects this connected teacher teaches the child, and the form where the parent chooses them.
function teacherSubjects(row, childSubjects) {
  const key = `subjects-${row.id}`;
  const taught = childSubjects.filter((subject) => subject.teacherId === row.teacherId);
  if (state.panel !== key) {
    return `<p class="ft-subjects">${taught.length ? taught.map((subject) => epBadge(subject.name, "blue", "book-open")).join("") : '<span class="tc-muted">No subjects chosen yet.</span>'}</p>`;
  }
  return `<form class="ft-form ft-subject-form" data-ft-form="subjects" data-learner-id="${row.learnerId}" data-teacher-id="${row.teacherId}">
    <fieldset><legend>What does ${escapeHtml(row.teacherName)} teach ${escapeHtml(row.learnerName)}?</legend>
      ${childSubjects.map((subject) => `<label class="ft-toggle"><input type="checkbox" name="subject" value="${escapeHtml(subject.name)}" ${subject.teacherId === row.teacherId ? "checked" : ""}><span>${escapeHtml(subject.name)}${subject.teacherId === row.teacherId ? "" : ` <em>taught by ${escapeHtml(subject.by)} now</em>`}</span></label>`).join("")}
    </fieldset>
    <label class="ep-field"><span>${childSubjects.length ? "Another subject <em>(optional)</em>" : "Subjects, separated by commas"}</span><input name="other" maxlength="120" placeholder="For example: Quran, Coding"></label>
    <p class="tc-muted">The teacher plans these subjects in Learner plans. Untick a subject to take it back.</p>
    <div class="ft-form-actions"><button class="ep-button ep-button-primary" type="submit">Save</button><button class="ep-button ep-button-secondary" type="button" data-ft-action="panel" data-panel="">Cancel</button></div>
    <p class="mock-feedback" role="status"></p>
  </form>`;
}

function renderMine(data) {
  const student = isStudent();
  const forWho = (row) => (student ? "" : `For ${escapeHtml(row.learnerName)}`);
  const connected = data.connected.map((row) => personRow(row, {
    meta: [forWho(row), row.subject ? escapeHtml(row.subject) : "", row.acceptedAt ? `since ${escapeHtml(dateLabel(row.acceptedAt))}` : ""].filter(Boolean).join(" · "),
    badge: epBadge("Connected", "green", "circle-check"),
    ...(student ? {} : {
      actions: state.panel === `subjects-${row.id}` ? "" : `<button class="ep-button ep-button-primary" type="button" data-ft-action="panel" data-panel="subjects-${escapeHtml(row.id)}">${icon("book-open")}Choose subjects</button>`,
      extra: teacherSubjects(row, data.subjects.find((child) => child.id === row.learnerId)?.subjects || []),
    }),
  }));
  const requests = data.requests.map((row) => {
    const badge = statusBadge[row.status] || [row.status, "slate", "info"];
    return personRow(row, {
      meta: [forWho(row), row.subject ? escapeHtml(row.subject) : "", `sent ${escapeHtml(dateLabel(row.createdAt))}`].filter(Boolean).join(" · "),
      badge: epBadge(badge[0], badge[1], badge[2]),
    });
  });
  const suggestions = data.suggestions.map((row) => personRow(row, {
    meta: [student ? "Waiting for your parent" : `${escapeHtml(row.learnerName)} asked for this teacher`, row.note ? `“${escapeHtml(row.note)}”` : ""].filter(Boolean).join(" · "),
    badge: epBadge(student ? "Asked parent" : "From your child", "purple", "sparkles"),
    actions: student ? "" : `<button class="ep-button ep-button-secondary" type="button" data-ft-action="dismiss-suggestion" data-suggestion-id="${escapeHtml(row.id)}">Dismiss</button>`,
  }));
  const saved = data.saved.map((row) => personRow(row, {
    meta: `saved ${escapeHtml(dateLabel(row.savedAt))}`,
    actions: `<button class="ep-button ep-button-secondary" type="button" data-ft-action="save" data-teacher-id="${row.teacherId}" data-saved="false">Remove</button>`,
  }));
  const blocked = data.blocked.map((row) => personRow({ ...row, isPublished: false, headline: "" }, {
    meta: `blocked ${escapeHtml(dateLabel(row.blockedAt))}`,
    actions: `<button class="ep-button ep-button-secondary" type="button" data-ft-action="block" data-teacher-id="${row.teacherId}" data-blocked="false">Unblock</button>`,
  }));
  return `<div class="ft-page">
    <div class="ep-grid ep-stats ft-stats">
      ${epStat({ value: data.connected.length, label: "Connected", iconName: "circle-check", tone: "green" })}
      ${epStat({ value: data.requests.filter((row) => row.status === "pending").length, label: "Waiting for reply", iconName: "clock", tone: "orange" })}
      ${epStat({ value: data.saved.length, label: "Saved", iconName: "bookmark", tone: "blue" })}
      ${epStat({ value: data.suggestions.length, label: student ? "Asked my parent" : "Child suggestions", iconName: "sparkles", tone: "purple" })}
    </div>
    <div class="ft-results-head"><span class="tc-muted">Everyone you have connected with, asked, saved or blocked.</span><a class="ep-button ep-button-primary" href="#find-teachers">${icon("search")}Find teachers</a></div>
    ${data.suggestions.length || student ? mineSection(student ? "Asked my parent" : "Suggested by your child", "sparkles", suggestions, "Nothing yet. Use Ask my parent on a teacher's profile.") : ""}
    ${mineSection("Connected teachers", "circle-check", connected, "No connected teachers yet.")}
    ${mineSection("Requests", "send", requests, student ? "Your parent has not sent any requests yet." : "You have not sent any requests yet.")}
    ${mineSection("Saved", "bookmark", saved, "Save teachers to compare them later.")}
    ${data.blocked.length ? mineSection("Blocked", "ban", blocked, "") : ""}
  </div>`;
}

/* ---------- Page entry ---------- */

const titles = {
  "find-teachers": ["Find teachers", "RECOMMENDED FOR YOUR FAMILY"],
  "teacher-view": ["Teacher profile", "PUBLIC PROFILE"],
  "my-teachers": ["My teachers", "CONNECTIONS, REQUESTS AND SAVED"],
};

function viewTeacherId() {
  return sessionStorage.getItem("edupilotViewTeacher") || "";
}

export async function renderFindTeachersPage(route, { keepScroll = false } = {}) {
  const [title, subtitle] = titles[route];
  const user = currentApiUser();
  if (!user || !["parent", "student"].includes(user.role)) {
    shell('<section class="ep-card ep-message"><h2>For parents and students</h2><p>Sign in with a parent or student account to find teachers.</p></section>', title, subtitle);
    return;
  }
  if (route === "teacher-view" && !viewTeacherId()) {
    window.location.hash = "find-teachers";
    return;
  }
  const scroll = window.scrollY;
  if (!keepScroll) shell(epLoadingState(route === "teacher-view" ? "Loading profile…" : "Loading teachers…"), title, subtitle);
  try {
    let content;
    if (route === "find-teachers") {
      [state.list] = await Promise.all([api(`/api/teachers?${listQuery()}`), useLibraryLists()]);
      if (state.list.selectedLearnerId) state.learnerId = String(state.list.selectedLearnerId);
      content = renderList(state.list);
    } else if (route === "teacher-view") {
      [state.detail, state.chat] = await Promise.all([
        api(`/api/teachers/${encodeURIComponent(viewTeacherId())}`),
        state.panel === "message" ? api(`/api/teachers/${encodeURIComponent(viewTeacherId())}/conversation`) : null,
      ]);
      content = renderDetail(state.detail);
    } else {
      const [mine, subjects] = await Promise.all([api("/api/my-teachers"), isStudent() ? { learners: [] } : api("/api/teach/subject-teachers")]);
      state.mine = { ...mine, subjects: subjects.learners };
      content = renderMine(state.mine);
    }
    if (window.location.hash.slice(1) !== route) return;
    shell(content, route === "teacher-view" ? state.detail.teacher.name : title, subtitle);
    const thread = document.querySelector(".ft-chat-thread");
    if (thread) thread.scrollTop = thread.scrollHeight;
    if (keepScroll) window.scrollTo({ top: scroll });
  } catch (error) {
    if (window.location.hash.slice(1) !== route) return;
    shell(`<section class="ep-card ep-message"><h2>${route === "teacher-view" ? "Profile unavailable" : "Teachers unavailable"}</h2><p role="alert">${escapeHtml(error.message)}</p>${route === "teacher-view" ? '<a class="ep-button ep-button-secondary" href="#find-teachers">Back to teachers</a>' : ""}</section>`, title, subtitle);
  }
}

function currentRoute() {
  return window.location.hash.slice(1);
}

function rerender() {
  const route = currentRoute();
  if (findTeacherRoutes.has(route)) return renderFindTeachersPage(route, { keepScroll: true });
  return undefined;
}

function openTeacher(teacherId) {
  sessionStorage.setItem("edupilotViewTeacher", String(teacherId));
  state.panel = "";
  if (currentRoute() === "teacher-view") void renderFindTeachersPage("teacher-view");
  else window.location.hash = "teacher-view";
}

function readFilters(form) {
  const data = new FormData(form);
  const next = { ...defaultFilters };
  for (const key of Object.keys(defaultFilters)) next[key] = String(data.get(key) || "").trim();
  next.sort ||= "recommended";
  return next;
}

/* ---------- Events ---------- */

window.addEventListener("hashchange", () => {
  if (currentRoute() !== "teacher-view") state.panel = "";
});

document.addEventListener("click", async (event) => {
  const button = event.target.closest("[data-ft-action]");
  if (!button) return;
  const action = button.dataset.ftAction;
  if (action === "open-chat") {
    sessionStorage.setItem("edupilotActiveChat", button.dataset.conversationId);
    window.location.hash = "messages";
  } else if (action === "open") {
    openTeacher(button.dataset.teacherId);
  } else if (action === "back") {
    if (window.history.length > 1) window.history.back();
    else window.location.hash = "find-teachers";
  } else if (action === "learner") {
    state.learnerId = button.dataset.learnerId;
    state.page = 1;
    await renderFindTeachersPage("find-teachers", { keepScroll: true });
  } else if (action === "reset") {
    state.filters = { ...defaultFilters };
    state.page = 1;
    await renderFindTeachersPage("find-teachers", { keepScroll: true });
  } else if (action === "page") {
    state.page = Math.max(1, Number(button.dataset.page) || 1);
    await renderFindTeachersPage("find-teachers");
    window.scrollTo({ top: 0 });
  } else if (action === "panel") {
    state.panel = button.dataset.panel || "";
    await rerender();
    if (state.panel === "message") document.querySelector("#ft-chat-text")?.focus();
    else if (state.panel.startsWith("subjects-")) document.querySelector('[data-ft-form="subjects"] input')?.focus();
    else document.querySelector(state.panel === "report" ? '[data-ft-form="report"]' : '[data-ft-form="trial"]')?.querySelector("select, input")?.focus();
  } else if (action === "save" || action === "block" || action === "dismiss-suggestion" || action === "delete-review") {
    if (action === "block" && button.dataset.blocked === "true"
      && !window.confirm("Block this teacher? They will be hidden from you and cannot contact your family.")) return;
    button.disabled = true;
    try {
      let result;
      if (action === "save") {
        result = await api(`/api/teachers/${button.dataset.teacherId}/save`, { method: "POST", body: JSON.stringify({ saved: button.dataset.saved === "true" }) });
      } else if (action === "block") {
        result = await api(`/api/teachers/${button.dataset.teacherId}/block`, { method: "POST", body: JSON.stringify({ blocked: button.dataset.blocked === "true" }) });
      } else if (action === "dismiss-suggestion") {
        result = await api(`/api/teacher-suggestions/${encodeURIComponent(button.dataset.suggestionId)}`, { method: "PATCH", body: JSON.stringify({ status: "dismissed" }) });
      } else {
        result = await api(`/api/teachers/${state.detail.teacher.id}/reviews`, { method: "DELETE" });
      }
      toast(result.message);
      state.panel = "";
      await rerender();
    } catch (error) {
      toast(error.message);
      button.disabled = false;
    }
  }
});

document.addEventListener("change", (event) => {
  if (!event.target.matches("[data-ft-auto]")) return;
  event.target.form?.requestSubmit();
});

document.addEventListener("submit", async (event) => {
  const form = event.target.closest("[data-ft-form]");
  if (!form) return;
  event.preventDefault();
  const kind = form.dataset.ftForm;
  if (kind === "filters") {
    state.filters = readFilters(form);
    state.page = 1;
    await renderFindTeachersPage("find-teachers", { keepScroll: true });
    return;
  }
  const feedback = form.querySelector(".mock-feedback");
  const submit = form.querySelector('button[type="submit"]');
  const data = new FormData(form);
  if (kind === "subjects") {
    const { learnerId, teacherId: chosen } = form.dataset;
    const subjects = [...data.getAll("subject"), ...String(data.get("other") || "").split(",")].map((item) => String(item).trim()).filter(Boolean);
    submit.disabled = true;
    try {
      const result = await api(`/api/teach/learners/${learnerId}/teachers/${chosen}/subjects`, { method: "PUT", body: JSON.stringify({ subjects }) });
      toast(result.message);
      state.panel = "";
      await rerender();
    } catch (error) {
      feedback.textContent = error.message;
      submit.disabled = false;
    }
    return;
  }
  const teacherId = state.detail?.teacher.id;
  const requests = {
    request: () => ["/api/educator-connections", "POST", {
      teacherId, learnerId: Number(data.get("learnerId")), subject: String(data.get("subject") || ""),
      message: String(data.get("message") || "").trim(), wantsTrial: data.get("wantsTrial") === "1",
    }],
    trial: () => [`/api/educator-connections/${encodeURIComponent(data.get("connectionId"))}/demo-classes`, "POST", {
      subject: String(data.get("subject") || ""), preferredAt: new Date(String(data.get("preferredAt"))).toISOString(),
      note: String(data.get("note") || "").trim(),
    }],
    suggest: () => [`/api/teachers/${teacherId}/suggest`, "POST", { note: String(data.get("note") || "").trim() }],
    report: () => [`/api/teachers/${teacherId}/report`, "POST", {
      reason: String(data.get("reason") || ""), details: String(data.get("details") || "").trim(), block: data.get("block") === "1",
    }],
    review: () => [`/api/teachers/${teacherId}/reviews`, "POST", { rating: Number(data.get("rating")), comment: String(data.get("comment") || "").trim() }],
    message: () => [`/api/teachers/${teacherId}/messages`, "POST", { body: String(data.get("body") || "") }],
  };
  if (!requests[kind] || !teacherId) return;
  let path;
  let method;
  let body;
  try {
    [path, method, body] = requests[kind]();
  } catch {
    if (feedback) feedback.textContent = "Check the date and time.";
    return;
  }
  if (submit) submit.disabled = true;
  if (feedback) feedback.textContent = "Sending…";
  try {
    const result = await api(path, { method, body: JSON.stringify(body) });
    const messages = {
      request: "Request sent. You will get a notification when the teacher replies.",
      trial: "Introductory class requested. The teacher will confirm a time.",
    };
    if (kind === "message") {
      if (result.conversation?.status === "request" && result.conversation.messagesLeft === 2) toast(result.notice);
      await rerender();
      document.querySelector("#ft-chat-text")?.focus();
      return;
    }
    toast(result.message || messages[kind] || "Done.");
    state.panel = "";
    await rerender();
  } catch (error) {
    if (feedback) feedback.textContent = error.message;
    if (submit) submit.disabled = false;
  }
});

export function handleFindTeachersRealtime(message) {
  if (message.type !== "conversation-updated" || Number(message.userId) !== Number(currentApiUser()?.id)) return;
  if (currentRoute() !== "teacher-view" || state.panel !== "message") return;
  if (document.querySelector("#ft-chat-text")?.value.trim()) return;
  void renderFindTeachersPage("teacher-view", { keepScroll: true });
}
