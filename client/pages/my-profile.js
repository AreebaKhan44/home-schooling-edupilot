import { icon, escapeHtml, classText } from "../utils.js";
import { loadCurriculumOptions, curriculumPicker, pickerStateFrom, readCurriculumChoice } from "../components/curriculum-picker.js";
import { currentApiUser } from "../session.js";
import { epBadge, epNotice, epPage, epProgress } from "../components/ui-kit.js";

/*
 * My profile (route #my-profile) for Parent, Student, Teacher and Tutor accounts.
 * Everything except name, email and password is optional and can be added,
 * edited or cleared here. Styles: client/styles/my-profile.css.
 * Server: /api/auth/my-profile, /api/auth/profile/photo, /api/auth/email-change.
 */

export const myProfileRoles = new Set(["parent", "student", "teacher", "tutor"]);

const roleLabels = { parent: "Parent / guardian", student: "Student", teacher: "Teacher", tutor: "Tutor" };
const genderLabels = { female: "Female", male: "Male", other: "Other", prefer_not_to_say: "Prefer not to say" };
const timezoneSuggestions = ["Asia/Karachi", "Asia/Dubai", "Asia/Riyadh", "Europe/London", "America/New_York", "America/Toronto", "Australia/Sydney"];
const photoTypes = ["image/jpeg", "image/png", "image/webp"];
const photoMaxBytes = 2 * 1024 * 1024;

let profileData = null;

/* Avatar with the photo when one exists, otherwise initials. */
export function profileAvatar({ name, photoUrl = "", className = "" }) {
  const initials = String(name || "").trim().split(/\s+/).filter(Boolean).slice(0, 2)
    .map((part) => part[0].toUpperCase()).join("") || "U";
  return photoUrl
    ? `<span class="ep-profile-avatar ${className}"><img src="${escapeHtml(photoUrl)}" alt=""></span>`
    : `<span class="ep-profile-avatar ep-profile-avatar-initials ${className}" aria-hidden="true">${escapeHtml(initials)}</span>`;
}

/* Photo URL for the signed-in account, versioned so a new photo shows at once. */
export function ownPhotoUrl(user = currentApiUser()) {
  const version = user?.profile_photo_upload_id;
  return version ? `/api/auth/profile/photo?v=${encodeURIComponent(version)}` : "";
}

function shell(content, subtitle = "YOUR DETAILS · PHOTO · EMAIL · SECURITY") {
  return window.appShared.renderShell(content, "My profile", subtitle);
}

function field(label, name, value, { type = "text", maxLength = 120, placeholder = "", attrs = "" } = {}) {
  return `<label class="ep-field"><span>${escapeHtml(label)} <em class="ep-optional">Optional</em></span><input type="${type}" name="${name}" value="${escapeHtml(value ?? "")}" maxlength="${maxLength}" placeholder="${escapeHtml(placeholder)}" ${attrs}></label>`;
}

function select(label, name, value, options, { optional = true } = {}) {
  return `<label class="ep-field"><span>${escapeHtml(label)}${optional ? ' <em class="ep-optional">Optional</em>' : ""}</span><select name="${name}">${options.map(([optionValue, optionLabel]) =>
    `<option value="${escapeHtml(optionValue)}" ${String(value ?? "") === optionValue ? "selected" : ""}>${escapeHtml(optionLabel)}</option>`).join("")}</select></label>`;
}

function panel(title, iconName, body, action = "") {
  return `<section class="ep-panel ep-profile-section"><div class="ep-panel-head"><h2 class="ep-section-label">${icon(iconName)}<span>${escapeHtml(title)}</span></h2>${action}</div><div class="ep-card ep-panel-body">${body}</div></section>`;
}

function formFooter(buttons) {
  return `<div class="ep-form-footer"><p class="mock-feedback" role="status" aria-live="polite"></p>${buttons}</div>`;
}

function formatDate(value) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "" : date.toLocaleDateString(undefined, { year: "numeric", month: "long", day: "numeric" });
}

function ageFrom(dateOfBirth) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateOfBirth || "")) return null;
  const [year, month, day] = dateOfBirth.split("-").map(Number);
  const today = new Date();
  let age = today.getFullYear() - year;
  if (today.getMonth() + 1 < month || (today.getMonth() + 1 === month && today.getDate() < day)) age -= 1;
  return age >= 0 ? age : null;
}

const optionalDetailKeys = ["phone", "dateOfBirth", "gender", "city", "country", "timezone", "address", "preferredLanguage", "bio"];

function renderSummaryCard(data) {
  const { user, personal } = data;
  const photoUrl = user.hasProfilePhoto ? `/api/auth/profile/photo?v=${encodeURIComponent(user.profilePhotoVersion)}` : "";
  const filled = optionalDetailKeys.filter((key) => String(personal[key] ?? "").trim()).length + (user.hasProfilePhoto ? 1 : 0);
  const age = ageFrom(personal.dateOfBirth);
  const facts = [
    ["mail", user.email],
    personal.phone && ["message", personal.phone],
    (personal.city || personal.country) && ["house", [personal.city, personal.country].filter(Boolean).join(", ")],
    personal.dateOfBirth && ["calendar", `${formatDate(personal.dateOfBirth)}${age === null ? "" : ` · ${age} years`}`],
    personal.gender && ["user-round", genderLabels[personal.gender] || personal.gender],
    personal.timezone && ["clock", personal.timezone],
    personal.preferredLanguage && ["globe", personal.preferredLanguage],
  ].filter(Boolean);
  const roles = [user.primaryRole, user.secondaryRole].filter(Boolean).map((role) => epBadge(roleLabels[role] || role, role === "student" ? "blue" : role === "parent" ? "teal" : "purple"));
  return `<aside class="ep-card ep-profile-summary">
    <div class="ep-profile-photo-block">
      ${profileAvatar({ name: user.name, photoUrl, className: "ep-profile-avatar-xl" })}
      <label class="ep-profile-photo-button" title="${user.hasProfilePhoto ? "Change photo" : "Upload photo"}">
        ${icon("upload")}<span class="sr-only">${user.hasProfilePhoto ? "Change profile photo" : "Upload profile photo"}</span>
        <input type="file" accept="${photoTypes.join(",")}" data-my-profile-photo hidden>
      </label>
    </div>
    <h2>${escapeHtml(user.name)}</h2>
    <div class="ep-profile-roles">${roles.join("")}</div>
    <div class="ep-actions ep-profile-photo-actions">
      <label class="ep-button ep-button-secondary">${icon("upload")}${user.hasProfilePhoto ? "Change photo" : "Upload photo"}<input type="file" accept="${photoTypes.join(",")}" data-my-profile-photo hidden></label>
      ${user.hasProfilePhoto ? `<button class="ep-button ep-button-ghost" type="button" data-my-profile-action="remove-photo">${icon("circle-x")}Remove</button>` : ""}
    </div>
    <p class="ep-caption ep-profile-photo-hint" data-my-profile-photo-feedback role="status" aria-live="polite">JPG, PNG or WebP · up to 2 MB</p>
    ${epProgress(filled, optionalDetailKeys.length + 1, "Profile details added")}
    <ul class="ep-profile-facts">${facts.map(([iconName, text]) => `<li>${icon(iconName)}<span>${escapeHtml(text)}</span></li>`).join("")}</ul>
    ${personal.bio ? `<p class="ep-profile-bio">${escapeHtml(personal.bio)}</p>` : ""}
    <p class="ep-caption">Member since ${escapeHtml(formatDate(user.createdAt))}</p>
  </aside>`;
}

function renderPersonalForm(data) {
  const { user, personal } = data;
  return panel("Personal Details", "user-round", `<form class="ep-form" data-form="my-profile-details">
    <div class="ep-fields">
      <label class="ep-field"><span>Full name</span><input name="name" maxlength="100" value="${escapeHtml(user.name)}" autocomplete="name" required></label>
      ${field("Phone number", "phone", personal.phone, { type: "tel", maxLength: 30, placeholder: "+92 300 1234567", attrs: 'autocomplete="tel"' })}
      ${field("Date of birth", "dateOfBirth", personal.dateOfBirth, { type: "date", attrs: `max="${new Date().toISOString().slice(0, 10)}"` })}
      ${select("Gender", "gender", personal.gender, [["", "Not set"], ["female", "Female"], ["male", "Male"], ["other", "Other"], ["prefer_not_to_say", "Prefer not to say"]])}
      ${field("City", "city", personal.city, { placeholder: "e.g. Karachi", attrs: 'autocomplete="address-level2"' })}
      ${field("Country", "country", personal.country, { maxLength: 80, placeholder: "e.g. Pakistan", attrs: 'autocomplete="country-name"' })}
      ${field("Timezone", "timezone", personal.timezone, { maxLength: 80, placeholder: "e.g. Asia/Karachi", attrs: 'list="my-profile-timezones"' })}
      ${select("Preferred language", "preferredLanguage", personal.preferredLanguage, [["", "Not set"], ["English", "English"], ["Urdu", "Urdu"]])}
    </div>
    <datalist id="my-profile-timezones">${timezoneSuggestions.map((zone) => `<option value="${zone}">`).join("")}</datalist>
    <label class="ep-field"><span>Address <em class="ep-optional">Optional</em></span><input name="address" maxlength="240" value="${escapeHtml(personal.address ?? "")}" autocomplete="street-address"></label>
    <label class="ep-field"><span>About me <em class="ep-optional">Optional</em></span><textarea name="bio" rows="3" maxlength="1500" placeholder="A few words about yourself">${escapeHtml(personal.bio ?? "")}</textarea></label>
    ${formFooter(`<button class="ep-button ep-button-ghost" type="button" data-my-profile-action="clear-details">${icon("circle-x")}Clear optional details</button><button class="ep-button ep-button-primary" type="submit">Save changes</button>`)}
  </form>`);
}

function renderEmailPanel(data) {
  const { user, pendingEmailChange } = data;
  // A learner linked to a parent is verified through that parent: no badge, no codes.
  if (user.primaryRole === "student" && data.guardians?.length) {
    return panel("Email Address", "mail", `<div class="ep-profile-email-current">${icon("mail")}<div><strong>${escapeHtml(user.email)}</strong><small>Used to sign in</small></div>${epBadge("Managed by your parent", "blue", "users")}</div>
      <p class="ep-caption">Your parent or guardian set up this account and manages your sign-in email. Ask them to change it in Child access.</p>`);
  }
  const current = `<div class="ep-profile-email-current">${icon("mail")}<div><strong>${escapeHtml(user.email)}</strong><small>Used to sign in and to receive codes</small></div>${user.emailVerifiedAt ? epBadge("Verified", "green", "circle-check") : epBadge("Not verified", "orange")}</div>`;
  const body = pendingEmailChange
    ? `${current}<form class="ep-form" data-form="my-profile-email-verify">
        ${epNotice("Check your new inbox", `We sent a 6-digit code to <strong>${escapeHtml(pendingEmailChange.newEmail)}</strong>. It expires in 10 minutes. During local development the code appears in the server terminal.`, { iconName: "mail", tone: "blue" })}
        <label class="ep-field"><span>Verification code</span><input name="code" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6}" maxlength="6" placeholder="6-digit code" required></label>
        ${formFooter(`<button class="ep-button ep-button-ghost" type="button" data-my-profile-action="cancel-email">Cancel</button><button class="ep-button ep-button-secondary" type="button" data-my-profile-action="resend-email">Resend code</button><button class="ep-button ep-button-primary" type="submit">Verify and change email</button>`)}
      </form>`
    : `${current}<details class="ep-profile-disclosure"><summary>${icon("mail")}Change email address</summary>
        <form class="ep-form" data-form="my-profile-email">
          <div class="ep-fields">
            <label class="ep-field"><span>New email address</span><input type="email" name="newEmail" maxlength="254" autocomplete="email" required></label>
          </div>
          <p class="ep-caption">We'll email a 6-digit code to the new address. Your email only changes after you enter it.</p>
          ${formFooter('<button class="ep-button ep-button-primary" type="submit">Send verification code</button>')}
        </form></details>`;
  return panel("Email Address", "mail", body);
}

function renderRolePanel(data) {
  const { user } = data;
  if (user.primaryRole === "parent") {
    const rows = data.linkedLearners.map((learner) => {
      const photoUrl = learner.has_profile_photo ? `/api/family/learners/${encodeURIComponent(learner.id)}/profile-photo?t=${Date.now()}` : "";
      return `<article class="ep-profile-child">
        ${profileAvatar({ name: learner.name, photoUrl })}
        <span class="ep-profile-child-copy"><strong>${escapeHtml(learner.name)}</strong><small>${escapeHtml(learner.relationship)} · ${escapeHtml(learner.email)}</small></span>
        <span class="ep-actions">
          <label class="ep-button ep-button-secondary">${icon("upload")}${learner.has_profile_photo ? "Change photo" : "Add photo"}<input type="file" accept="${photoTypes.join(",")}" data-my-profile-child-photo="${escapeHtml(learner.id)}" hidden></label>
          ${learner.has_profile_photo ? `<button class="ep-button ep-button-ghost" type="button" data-my-profile-action="remove-child-photo" data-learner-id="${escapeHtml(learner.id)}">Remove</button>` : ""}
        </span>
      </article>`;
    }).join("");
    return panel("My Children", "users", `${rows || '<p class="ep-empty-line">No learner accounts are linked yet.</p>'}
      <p class="ep-caption" data-my-profile-child-feedback role="status" aria-live="polite"></p>`,
    `<a class="ep-pill-link" href="#family-setup">Manage in Child access ${icon("arrow")}</a>`);
  }
  if (user.primaryRole === "student") {
    const academic = data.academicProfile || {};
    const guardians = data.guardians.length
      ? `<p class="ep-caption">${icon("users")} Linked parent or guardian: ${data.guardians.map((guardian) => `${escapeHtml(guardian.name)} (${escapeHtml(guardian.relationship)})`).join(", ")}</p>`
      : "";
    const managed = academic.setBy === "parent" || academic.source === "approved-catalog" || academic.source === "parent-custom-syllabus";
    const summary = academic.board
      ? `<p class="ep-profile-class">${icon("graduation-cap")}<span><strong>${escapeHtml(academic.board)} · ${escapeHtml(classText(academic.grade))}</strong><small>${escapeHtml([academic.medium && `${academic.medium} medium`, academic.group, academic.academicYear].filter(Boolean).join(" · "))}</small><small>${escapeHtml((academic.subjects || []).join(", "))}</small></span></p>`
      : "";
    if (managed) {
      return panel("School Details", "graduation-cap", `${guardians}${summary}
        <p class="ep-caption">Your parent chose your board, class and subjects, so they change them in Child access.</p>`,
      `<a class="ep-pill-link" href="#my-subjects">My subjects ${icon("arrow")}</a>`);
    }
    return panel("School Details", "graduation-cap", `${guardians}${summary}<form class="ep-form" data-form="my-profile-academic">
      ${curriculumPicker(pickerStateFrom(academic))}
      ${formFooter('<button class="ep-button ep-button-primary" type="submit">Save school details</button>')}
    </form>`, `<a class="ep-pill-link" href="#my-subjects">My subjects ${icon("arrow")}</a>`);
  }
  const educator = data.educator;
  if (!educator) return "";
  const dual = Boolean(user.secondaryRole);
  const other = user.primaryRole === "teacher" ? "Tutor" : "Teacher";
  return panel("Teaching Details", "presentation", `<form class="ep-form" data-form="my-profile-educator" data-application-id="${escapeHtml(educator.applicationId)}">
    <div class="ep-fields">
      ${field("Professional title", "professionalTitle", educator.professionalTitle, { placeholder: "e.g. Mathematics teacher" })}
      ${field("Subject specialization", "subject", educator.subject)}
      ${field("Highest qualification", "qualification", educator.qualification)}
      ${field("Institution", "institution", educator.institution, { maxLength: 160 })}
      ${field("Years of experience", "experienceYears", educator.experienceYears ?? "", { type: "number", attrs: 'min="0" max="60"' })}
    </div>
    ${formFooter('<button class="ep-button ep-button-primary" type="submit">Save teaching details</button>')}
  </form>
  <div class="ep-profile-toggle-row">
    <span><strong>Also use the ${other} workspace</strong><small>Adds a workspace switch beside Log out.</small></span>
    <button class="ep-switch ${dual ? "is-on" : ""}" type="button" role="switch" aria-checked="${dual}" data-my-profile-action="toggle-dual" data-enabled="${!dual}"><i></i><span class="sr-only">Enable ${other} workspace</span></button>
  </div>`);
}

function renderPreferencesPanel(data) {
  const preferences = data.preferences || {};
  return panel("Display & Notifications", "settings", `<form class="ep-form" data-form="my-profile-preferences">
    <div class="ep-fields">
      ${select("Text size", "textSize", preferences.textSize || "Default", [["Default", "Default"], ["Large", "Large"], ["Extra large", "Extra large"]], { optional: false })}
      ${select("Weekly summary", "weeklySummary", preferences.weeklySummary || "In-app", [["In-app", "In-app"], ["Email", "Email"], ["Off", "Off"]], { optional: false })}
    </div>
    <label class="ep-check"><input type="checkbox" name="reduceMotion" ${preferences.reduceMotion ? "checked" : ""}><span>Reduce motion</span></label>
    <label class="ep-check"><input type="checkbox" name="captions" ${preferences.captions ? "checked" : ""}><span>Prefer captions when available</span></label>
    ${formFooter('<button class="ep-button ep-button-primary" type="submit">Save preferences</button>')}
  </form>`);
}

function renderSecurityPanel() {
  const passwordField = (id, label, name, autocomplete) => `<div class="ep-field"><div class="ep-field-head"><label for="${id}">${label}</label></div><span class="password-input-wrap"><input id="${id}" type="password" name="${name}" data-password-input minlength="8" maxlength="72" autocomplete="${autocomplete}" required><button class="password-toggle" type="button" data-action="toggle-password" aria-label="Show password" aria-pressed="false">${icon("eye")}</button></span></div>`;
  return panel("Password & Account", "lock", `<details class="ep-profile-disclosure"><summary>${icon("key-round")}Change password</summary>
      <form class="ep-form" data-form="change-password"><div class="ep-fields">
        ${passwordField("my-profile-current-password", "Current password", "currentPassword", "current-password")}
        ${passwordField("my-profile-new-password", "New password", "newPassword", "new-password")}
        ${passwordField("my-profile-confirm-password", "Confirm new password", "confirmPassword", "new-password")}
      </div>
      <p class="ep-caption">Changing your password signs you out on every device.</p>
      ${formFooter('<button class="ep-button ep-button-primary" type="submit">Change password</button>')}</form></details>
    <div class="ep-profile-danger">
      <span><strong>Deactivate account</strong><small>Signs you out and blocks sign-in. Your records are kept; an administrator can reactivate the account.</small></span>
      <button class="ep-button ep-button-danger" type="button" data-action="deactivate-account">Deactivate</button>
    </div>`);
}

function renderProfile(data) {
  return epPage(`<div class="ep-profile-layout">
    ${renderSummaryCard(data)}
    <div class="ep-profile-main">
      ${renderPersonalForm(data)}
      ${renderEmailPanel(data)}
      ${renderRolePanel(data)}
      ${renderPreferencesPanel(data)}
      ${renderSecurityPanel()}
    </div>
  </div>`);
}

export async function renderMyProfilePage() {
  const app = document.querySelector("#app");
  const account = currentApiUser();
  if (!account) {
    window.location.hash = "login";
    return;
  }
  if (!myProfileRoles.has(account.primary_role || account.role)) {
    window.location.hash = "account-profile";
    return;
  }
  if (!profileData || profileData.user.id !== account.id) {
    app.innerHTML = shell(window.appShared.renderLoadingPanel("Loading your profile…"));
  }
  try {
    [profileData] = await Promise.all([
      window.edupilotApi.request("/api/auth/my-profile"),
      (account.primary_role || account.role) === "student" ? loadCurriculumOptions().catch(() => null) : null,
    ]);
    if (window.location.hash.slice(1) !== "my-profile") return;
    app.innerHTML = shell(renderProfile(profileData));
  } catch (error) {
    if (window.location.hash.slice(1) !== "my-profile") return;
    app.innerHTML = shell(epPage(epNotice("Profile unavailable", `${escapeHtml(error.message)} <button class="ep-button ep-button-secondary" type="button" data-my-profile-action="reload">Try again</button>`, { iconName: "warning", tone: "orange" })));
  }
}

function syncSession(changes) {
  const user = currentApiUser();
  if (user) window.edupilotApi.setSession({ ...user, ...changes });
}

async function withForm(form, work) {
  const feedback = form.querySelector(".mock-feedback");
  const button = form.querySelector('button[type="submit"]');
  if (button) button.disabled = true;
  if (feedback) feedback.textContent = "Saving…";
  try {
    const message = await work(new FormData(form));
    if (message) window.appShared.showDemoToast(message);
    window.render();
  } catch (error) {
    if (feedback) feedback.textContent = error.message;
    if (button) button.disabled = false;
  }
}

const text = (values, name) => String(values.get(name) ?? "").trim();

async function handleProfileForm(form) {
  const type = form.dataset.form;
  const personal = profileData?.personal || {};
  if (type === "my-profile-details") {
    await withForm(form, async (values) => {
      const body = {
        name: text(values, "name"),
        personal: Object.fromEntries(optionalDetailKeys.map((key) => [key, text(values, key)])),
      };
      const result = await window.edupilotApi.request("/api/auth/my-profile", { method: "PUT", body: JSON.stringify(body) });
      syncSession({ name: result.user.name });
      return result.message;
    });
  } else if (type === "my-profile-email") {
    await withForm(form, async (values) => {
      const result = await window.edupilotApi.request("/api/auth/email-change", {
        method: "POST",
        body: JSON.stringify({ newEmail: text(values, "newEmail") }),
      });
      return result.message;
    });
  } else if (type === "my-profile-email-verify") {
    await withForm(form, async (values) => {
      const result = await window.edupilotApi.request("/api/auth/email-change/verify", {
        method: "POST", body: JSON.stringify({ code: text(values, "code") }),
      });
      syncSession({ email: result.user.email });
      return result.message;
    });
  } else if (type === "my-profile-academic") {
    await withForm(form, async (values) => {
      const result = await window.edupilotApi.request("/api/student/profile", {
        method: "PUT",
        body: JSON.stringify({
          dateOfBirth: personal.dateOfBirth || "",
          gender: personal.gender || "",
          curriculumChoice: readCurriculumChoice(form),
        }),
      });
      return result.message;
    });
  } else if (type === "my-profile-educator") {
    await withForm(form, async (values) => {
      const result = await window.edupilotApi.request("/api/auth/educator-profile", {
        method: "PUT",
        body: JSON.stringify({
          applicationId: form.dataset.applicationId,
          displayName: profileData.user.name,
          professionalTitle: text(values, "professionalTitle"),
          subject: text(values, "subject"),
          qualification: text(values, "qualification"),
          institution: text(values, "institution"),
          experienceYears: text(values, "experienceYears"),
          city: personal.city || "",
          timezone: personal.timezone || "",
          bio: personal.bio || "",
        }),
      });
      return result.message;
    });
  } else if (type === "my-profile-preferences") {
    await withForm(form, async (values) => {
      const profile = {
        preferredLanguage: personal.preferredLanguage || "English",
        textSize: text(values, "textSize"),
        weeklySummary: text(values, "weeklySummary"),
        reduceMotion: values.has("reduceMotion"),
        captions: values.has("captions"),
      };
      const result = await window.edupilotApi.request("/api/auth/profile", {
        method: "PUT", body: JSON.stringify({ name: profileData.user.name, profile }),
      });
      syncSession({ profile: result.profile });
      return "Preferences saved.";
    });
  }
}

async function uploadPhoto(input, endpoint, feedback) {
  const file = input.files?.[0];
  input.value = "";
  if (!file) return null;
  if (!photoTypes.includes(file.type)) throw new Error("Choose a JPG, PNG, or WebP image.");
  if (file.size > photoMaxBytes) throw new Error("The photo must be 2 MB or smaller.");
  if (feedback) feedback.textContent = "Uploading photo…";
  return window.edupilotApi.request(endpoint, { method: "POST", headers: { "Content-Type": file.type }, body: file });
}

document.addEventListener("submit", (event) => {
  const form = event.target.closest('form[data-form^="my-profile-"]');
  if (!form) return;
  event.preventDefault();
  void handleProfileForm(form);
});

document.addEventListener("change", async (event) => {
  const input = event.target;
  if (input.matches?.("input[data-my-profile-photo]")) {
    const feedback = document.querySelector("[data-my-profile-photo-feedback]");
    try {
      const result = await uploadPhoto(input, "/api/auth/profile/photo", feedback);
      if (!result) return;
      syncSession({ profile_photo_upload_id: result.profilePhotoVersion });
      window.appShared.showDemoToast(result.message);
      window.render();
    } catch (error) {
      if (feedback) feedback.textContent = error.message;
    }
  } else if (input.matches?.("input[data-my-profile-child-photo]")) {
    const feedback = document.querySelector("[data-my-profile-child-feedback]");
    try {
      const result = await uploadPhoto(input, `/api/family/learners/${encodeURIComponent(input.dataset.myProfileChildPhoto)}/profile-photo`, feedback);
      if (!result) return;
      window.appShared.showDemoToast("Learner photo updated.");
      window.render();
    } catch (error) {
      if (feedback) feedback.textContent = error.message;
    }
  }
});

document.addEventListener("click", async (event) => {
  const button = event.target.closest("[data-my-profile-action]");
  if (!button) return;
  const action = button.dataset.myProfileAction;
  const run = async (work) => {
    button.disabled = true;
    try {
      const message = await work();
      if (message) window.appShared.showDemoToast(message);
      window.render();
    } catch (error) {
      window.appShared.showDemoToast(error.message);
      button.disabled = false;
    }
  };
  if (action === "reload") {
    await renderMyProfilePage();
  } else if (action === "remove-photo") {
    if (!window.confirm("Remove your profile photo?")) return;
    await run(async () => {
      const result = await window.edupilotApi.request("/api/auth/profile/photo", { method: "DELETE" });
      syncSession({ profile_photo_upload_id: null });
      return result.message;
    });
  } else if (action === "remove-child-photo") {
    if (!window.confirm("Remove this learner's photo?")) return;
    await run(async () => {
      await window.edupilotApi.request(`/api/family/learners/${encodeURIComponent(button.dataset.learnerId)}/profile-photo`, { method: "DELETE" });
      return "Learner photo removed.";
    });
  } else if (action === "clear-details") {
    if (!window.confirm("Clear all optional details? Your name, email and password are kept.")) return;
    await run(async () => (await window.edupilotApi.request("/api/auth/my-profile/details", { method: "DELETE" })).message);
  } else if (action === "cancel-email") {
    await run(async () => (await window.edupilotApi.request("/api/auth/email-change", { method: "DELETE" })).message);
  } else if (action === "resend-email") {
    await run(async () => (await window.edupilotApi.request("/api/auth/email-change/resend", { method: "POST" })).message);
  } else if (action === "toggle-dual") {
    await run(async () => {
      const result = await window.edupilotApi.request("/api/auth/educator-access", {
        method: "PUT", body: JSON.stringify({ enabled: button.dataset.enabled === "true" }),
      });
      syncSession({ secondary_role: result.user.secondary_role, role: result.user.role });
      return button.dataset.enabled === "true" ? "Second educator workspace enabled." : "Second educator workspace removed.";
    });
  }
});
