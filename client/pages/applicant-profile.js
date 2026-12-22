import { icon, escapeHtml } from "../utils.js";
import { epAvatar, epBadge } from "../components/ui-kit.js";

/* Admin / Super Admin → Applicants, Teachers, Tutors, Parents or Students →
   one person's profile, with the actions an administrator can take on it.
   Accounts need no approval, so there is no approve / reject step. */

const roleNames = { parent: "Parent", student: "Student", teacher: "Teacher", tutor: "Tutor" };
const joinSourceNames = {
  qr_code: "QR code", social_media: "Social media", referral: "Referral", direct: "Direct / other",
};
const genderNames = { female: "Female", male: "Male", other: "Other", prefer_not_to_say: "Prefer not to say" };

function when(value) {
  return value ? new Date(value).toLocaleString() : "";
}

function statusBadge(user) {
  if (!user.isActive) return epBadge("Suspended", "slate", "lock");
  if (["approved", "not_required"].includes(user.status)) return epBadge("Approved", "green", "circle-check");
  if (user.status === "rejected") return epBadge("Rejected", "red", "circle-x");
  return epBadge(String(user.status || "pending").replaceAll("_", " "), "orange", "clock");
}

function detailList(rows) {
  const items = rows.map(([label, value]) => `<div><dt>${escapeHtml(label)}</dt><dd>${value ? escapeHtml(value) : '<span class="ep-applicant-empty">Not provided</span>'}</dd></div>`).join("");
  return `<dl class="ep-applicant-details">${items}</dl>`;
}

function section(title, iconName, body, extra = "") {
  return `<section class="ep-card ep-panel-body ep-applicant-section${extra}"><h3>${icon(iconName)}<span>${escapeHtml(title)}</span></h3>${body}</section>`;
}

function joinedBy(user) {
  if (user.joinSource) return `${joinSourceNames[user.joinSource] || user.joinSource}${user.joinDetail ? ` · ${user.joinDetail}` : ""}`;
  return user.role === "student" ? "Added by a parent or admin" : "Not recorded";
}

function renderActions(data, selfId) {
  const { user } = data;
  const suspend = user.id === selfId ? "" : `<div class="ep-applicant-action">
      <div><strong>${user.isActive ? "Suspend account" : "Reactivate account"}</strong><small>${user.isActive ? "Signs the person out everywhere and blocks sign-in until reactivated." : "Lets the person sign in again."}</small></div>
      <button class="ep-button ${user.isActive ? "ep-button-danger" : "ep-button-primary"}" type="button" data-action="toggle-user-active" data-user-id="${escapeHtml(user.id)}" data-next-active="${String(!user.isActive)}">${icon(user.isActive ? "lock" : "refresh")}${user.isActive ? "Suspend" : "Reactivate"}</button>
    </div>`;
  const message = `<form class="ep-form ep-applicant-action ep-applicant-action-form" data-form="applicant-message" data-user-id="${escapeHtml(user.id)}">
      <div><strong>Send a message</strong><small>Appears in the person's notifications.</small></div>
      <label class="ep-field"><span>Title</span><input name="title" maxlength="120" required></label>
      <label class="ep-field"><span>Message</span><textarea name="body" rows="3" maxlength="2000" required></textarea></label>
      <p class="mock-feedback" role="status" aria-live="polite"></p>
      <button class="ep-button ep-button-secondary" type="submit">${icon("mail")}Send message</button>
    </form>`;
  return section("Actions", "settings", `${suspend}${message}`, " ep-applicant-actions");
}

function renderEducator(data) {
  const { educator, user } = data;
  if (!educator) return "";
  const profile = educator.professionalProfile || {};
  const documents = [
    ["hasQualificationDocument", "document", "Qualification document"],
    ["hasEducatorIdDocument", "educator-id-document", "Educator ID"],
    ["hasIdentityDocument", "identity-document", "Identity document"],
    ["hasBackgroundCheckDocument", "background-check-document", "Background check"],
  ].filter(([flag]) => educator[flag])
    .map(([, path, label]) => `<a class="ep-button ep-button-secondary" href="/api/educator-applications/${encodeURIComponent(educator.id)}/${path}" target="_blank" rel="noopener">${icon("download")}${escapeHtml(label)}</a>`).join("");
  return section(`${roleNames[user.role] || "Educator"} application`, "file-check", `${detailList([
    ["Application status", String(educator.status || "").replaceAll("_", " ")],
    ["Professional title", profile.professionalTitle],
    ["Subject specialization", educator.subjectSpecialization],
    ["Qualification", educator.qualification],
    ["Institution", educator.institution],
    ["Experience", educator.experienceYears != null ? `${educator.experienceYears} years` : ""],
    ["Registration ID", educator.registrationId],
    ["Profile submitted", when(educator.profileSubmittedAt)],
    ["Reviewed", when(educator.reviewedAt)],
    ["Review note", educator.reviewNote],
  ])}<div class="ep-actions">${documents || '<p class="ep-caption">No documents uploaded.</p>'}</div>`);
}

function renderFamily(data) {
  const { user, children, guardians } = data;
  if (user.role === "parent") {
    const rows = children.map((child) => `<article class="ep-applicant-person">${epAvatar(child.name)}<span><strong>${escapeHtml(child.name)}</strong><small>${escapeHtml(child.email)} · ${child.isActive ? "Active" : "Suspended"}</small></span><button class="ep-button ep-button-secondary" type="button" data-action="open-applicant-profile" data-user-id="${escapeHtml(child.id)}">View profile</button></article>`).join("");
    return section(`Children · ${children.length}`, "users-round", rows || '<p class="ep-caption">No linked children.</p>');
  }
  if (user.role === "student") {
    const rows = guardians.map((guardian) => `<article class="ep-applicant-person">${epAvatar(guardian.name)}<span><strong>${escapeHtml(guardian.name)}</strong><small>${escapeHtml(guardian.relationship || "Guardian")} · ${escapeHtml(guardian.email)}</small></span><button class="ep-button ep-button-secondary" type="button" data-action="open-applicant-profile" data-user-id="${escapeHtml(guardian.id)}">View profile</button></article>`).join("");
    return section("Parent / guardian", "people", rows || '<p class="ep-caption">No linked parent or guardian.</p>');
  }
  return "";
}

function renderActivity(activity) {
  const rows = activity.map((item) => `<li><span><strong>${escapeHtml(item.action.replaceAll(".", " ").replaceAll("_", " "))}</strong><small>${item.bySelf ? "By this applicant" : `By ${escapeHtml(item.actorName || "system")}`}</small></span><time datetime="${escapeHtml(item.createdAt)}">${escapeHtml(when(item.createdAt))}</time></li>`).join("");
  return section("Activity log", "clipboard-list", rows ? `<ul class="ep-applicant-activity">${rows}</ul>` : '<p class="ep-caption">No recorded activity yet.</p>');
}

export function renderApplicantProfile(data, selfId, backLabel = "All applicants") {
  const { user } = data;
  const personal = user.personal || {};
  const photo = user.hasProfilePhoto
    ? `<img class="ep-applicant-photo" src="/api/admin/applicants/${encodeURIComponent(user.id)}/photo" alt="">`
    : `<span class="ep-applicant-photo">${epAvatar(user.name)}</span>`;
  const roles = `${roleNames[user.role] || user.role}${user.secondaryRole ? ` + ${roleNames[user.secondaryRole] || user.secondaryRole}` : ""}`;
  return `<div class="ep-portal ep-applicant-profile">
    <button class="ep-back-link ep-applicant-back" type="button" data-action="close-applicant-profile">${icon("arrow")}${escapeHtml(backLabel)}</button>
    <section class="ep-card ep-applicant-hero">
      ${photo}
      <div class="ep-applicant-hero-copy">
        <h2>${escapeHtml(user.name)}</h2>
        <p>${escapeHtml(user.email)}</p>
        <div class="ep-applicant-badges">${epBadge(roles, "blue", "user-round")}${statusBadge(user)}${epBadge(`Joined ${new Date(user.createdAt).toLocaleDateString()}`, "teal", "calendar")}${epBadge(joinedBy(user), "purple", "user-plus")}</div>
      </div>
    </section>
    <div class="ep-applicant-layout">
      <div class="ep-applicant-main">
        ${section("Account", "shield-check", detailList([
          ["Organization", user.organization],
          ["Email verified", user.emailVerifiedAt ? when(user.emailVerifiedAt) : "Not verified"],
          ["Phone", user.phone],
          ["Terms accepted", when(user.termsAcceptedAt)],
          ["Last sign-in", when(user.lastSignInAt) || "Never signed in"],
          ["Active sessions", String(user.activeSessions ?? 0)],
          ["How they joined", joinedBy(user)],
          ["Suspended since", user.isActive ? "—" : when(user.deactivatedAt)],
        ]))}
        ${section("Personal details", "user-round", detailList([
          ["Phone (profile)", personal.phone],
          ["City", personal.city],
          ["Country", personal.country],
          ["Time zone", personal.timezone],
          ["Address", personal.address],
          ["Date of birth", personal.dateOfBirth],
          ["Gender", genderNames[personal.gender] || personal.gender],
          ["Preferred language", personal.preferredLanguage],
          ["About", personal.bio],
        ]))}
        ${renderEducator(data)}
        ${renderFamily(data)}
        ${renderActivity(data.activity)}
      </div>
      <aside class="ep-applicant-side">${renderActions(data, selfId)}</aside>
    </div>
  </div>`;
}
