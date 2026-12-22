// Teacher Connect, phase 1: the teacher's Complete profile and Public profile
// screens. renderTeacherPublicView is shared with the family-facing teacher
// profile (phase 2), so families see exactly what the teacher previews.
import { icon, escapeHtml } from "../utils.js";
import { currentApiUser } from "../session.js";
import { epAvatar, epBadge, epLoadingState, epPage } from "../components/ui-kit.js";

export const teacherProfileRoutes = new Set(["teacher-profile-setup", "teacher-public-profile"]);

export const teacherOptions = {
  subjects: ["Mathematics", "Physics", "Chemistry", "Biology", "General Science", "English", "Urdu", "Islamiat",
    "Pakistan Studies", "Social Studies", "Computer Science", "Economics", "Accounting", "Business Studies",
    "Statistics", "Arabic", "Quran / Nazra", "Art"],
  grades: ["Kindergarten", ...Array.from({ length: 12 }, (_, index) => `Class ${index + 1}`), "O Level", "A Level", "IGCSE", "University"],
  boards: ["BSEK (Karachi Board)", "FBISE (Federal Board)", "BISE Punjab", "BISE KPK", "Cambridge (CAIE)", "Edexcel",
    "IB", "Sindh Curriculum", "Single National Curriculum"],
  languages: ["English", "Urdu", "Sindhi", "Punjabi", "Pashto", "Arabic"],
  modes: [["online", "Online", "video"], ["home", "Home tuition", "house"], ["centre", "At my centre", "presentation"]],
  currencies: ["PKR", "USD", "GBP", "AED", "SAR", "EUR"],
  days: [["mon", "Monday"], ["tue", "Tuesday"], ["wed", "Wednesday"], ["thu", "Thursday"], ["fri", "Friday"], ["sat", "Saturday"], ["sun", "Sunday"]],
  timezones: ["Asia/Karachi", "Asia/Dubai", "Asia/Riyadh", "Europe/London", "America/New_York", "America/Toronto", "Australia/Sydney"],
};

// Subjects, grades and boards come from the curriculum library, so teachers
// and families pick from the same names. These few aren't in the library yet.
const subjectsOutsideLibrary = ["Accounting", "Business Studies", "Quran / Nazra", "Art"];

export async function useLibraryLists() {
  try {
    const { teacher } = await api("/api/curriculum/options");
    if (teacher.subjects.length) teacherOptions.subjects = [...new Set([...teacher.subjects, ...subjectsOutsideLibrary])];
    teacherOptions.grades = teacher.grades;
    teacherOptions.boards = teacher.boards;
  } catch {
    // The built-in lists stay when the library can't be reached.
  }
}

const modeLabel = Object.fromEntries(teacherOptions.modes.map(([value, label]) => [value, label]));
const dayLabel = Object.fromEntries(teacherOptions.days);
let state = { data: null };

function api(path, options) {
  return window.edupilotApi.request(path, options);
}

function shell(content, title, subtitle) {
  document.querySelector("#app").innerHTML = window.appShared.renderShell(epPage(content), title, subtitle);
}

function monthLabel(value) {
  if (!value) return "";
  const [year, month] = value.split("-").map(Number);
  return new Date(year, month - 1, 1).toLocaleDateString(undefined, { month: "short", year: "numeric" });
}

function money(amount, currency) {
  if (amount === null || amount === undefined || amount === "") return "";
  try {
    return new Intl.NumberFormat(undefined, { style: "currency", currency, maximumFractionDigits: 0 }).format(amount);
  } catch {
    return `${currency} ${amount}`;
  }
}

/* ---------- Shared public view ---------- */

function chips(items, tone = "blue") {
  return items?.length ? `<div class="tc-chips">${items.map((item) => `<span class="tc-chip tc-chip-${tone}">${escapeHtml(item)}</span>`).join("")}</div>` : "";
}

function block(title, iconName, body) {
  return body ? `<section class="ep-card tc-block"><h3>${icon(iconName)}<span>${escapeHtml(title)}</span></h3>${body}</section>` : "";
}

function timeline(entries) {
  return `<ol class="tc-timeline">${entries.join("")}</ol>`;
}

// `actions` is trusted markup shown in the side panel (family actions in phase 2).
export function renderTeacherPublicView(view, { actions = "", note = "" } = {}) {
  const profile = view.profile || {};
  const photo = view.photoUrl
    ? `<img class="tc-photo" src="${escapeHtml(view.photoUrl)}" alt="">`
    : `<span class="tc-photo">${epAvatar(view.name)}</span>`;
  const roles = (view.roles || []).map((role) => role === "tutor" ? "Tutor" : "Teacher").join(" · ");
  const location = [profile.area, profile.city].filter(Boolean).join(", ");
  const rate = money(profile.hourlyRate, profile.rateCurrency);
  const badgeItems = [
    view.badges?.emailVerified ? epBadge("Email verified", "green", "circle-check") : "",
    view.badges?.phoneVerified ? epBadge("Phone verified", "green", "circle-check") : "",
    view.badges?.documentsProvided ? epBadge("Documents provided", "blue", "file-check") : "",
    profile.offersTrial ? epBadge("Free trial class", "orange", "sparkles") : "",
  ].join("");
  const facts = [
    ["clock", view.experienceYears ? `${view.experienceYears}+ years experience` : ""],
    ["globe", (profile.languages || []).join(", ")],
    ["video", (profile.modes || []).map((mode) => modeLabel[mode] || mode).join(" · ")],
    ["house", location],
    ["message", view.responseStats?.repliesIn ? `Usually replies ${view.responseStats.repliesIn}` : ""],
    ["circle-check", view.responseStats ? `${view.responseStats.rate}% response rate` : ""],
  ].filter(([, value]) => value).map(([iconName, value]) => `<li>${icon(iconName)}<span>${escapeHtml(value)}</span></li>`).join("");

  const education = (profile.education || []).map((entry) => `<li><strong>${escapeHtml([entry.degree, entry.field].filter(Boolean).join(", ") || "Education")}</strong><span>${escapeHtml([entry.institution, entry.year].filter(Boolean).join(" · "))}</span></li>`);
  const experience = (profile.experience || []).map((entry) => `<li><strong>${escapeHtml(entry.role || "Role")}</strong><span>${escapeHtml([entry.organization, [monthLabel(entry.from), entry.current ? "Present" : monthLabel(entry.to)].filter(Boolean).join(" – ")].filter(Boolean).join(" · "))}</span>${entry.description ? `<p>${escapeHtml(entry.description)}</p>` : ""}</li>`);
  const certifications = (profile.certifications || []).map((entry) => `<li><strong>${escapeHtml(entry.name || "Certification")}</strong><span>${escapeHtml([entry.issuer, entry.year].filter(Boolean).join(" · "))}</span></li>`);
  const slots = {};
  for (const slot of profile.availability || []) (slots[slot.day] ||= []).push(`${slot.from}–${slot.to}`);
  const availability = Object.keys(slots).length || profile.availabilityNote
    ? `${Object.keys(slots).length ? `<dl class="tc-availability">${teacherOptions.days.filter(([day]) => slots[day]).map(([day, label]) => `<div><dt>${escapeHtml(label)}</dt><dd>${escapeHtml(slots[day].join(", "))}</dd></div>`).join("")}</dl>` : ""}${profile.availabilityNote ? `<p class="tc-muted">${escapeHtml(profile.availabilityNote)}</p>` : ""}`
    : "";
  const links = [
    profile.portfolioUrl ? `<a class="ep-button ep-button-secondary" href="${escapeHtml(profile.portfolioUrl)}" target="_blank" rel="noopener noreferrer">${icon("globe")}Portfolio</a>` : "",
    profile.introVideoUrl ? `<a class="ep-button ep-button-secondary" href="${escapeHtml(profile.introVideoUrl)}" target="_blank" rel="noopener noreferrer">${icon("play-circle")}Intro video</a>` : "",
  ].join("");

  return `<div class="tc-public">
    ${note}
    <section class="ep-card tc-hero">
      ${photo}
      <div class="tc-hero-copy">
        <span class="tc-eyebrow">${escapeHtml(roles || "Teacher")}</span>
        <h2>${escapeHtml(view.name)}</h2>
        ${profile.headline ? `<p class="tc-headline">${escapeHtml(profile.headline)}</p>` : ""}
        ${facts ? `<ul class="tc-facts">${facts}</ul>` : ""}
        ${badgeItems ? `<div class="tc-badges">${badgeItems}</div>` : ""}
      </div>
    </section>
    <div class="tc-layout">
      <div class="tc-main">
        ${block("About", "user-round", profile.bio ? `<p class="tc-bio">${escapeHtml(profile.bio)}</p>` : "")}
        ${block("What I teach", "book-open", (profile.subjects?.length || profile.grades?.length || profile.boards?.length)
          ? `${profile.subjects?.length ? `<h4>Subjects</h4>${chips(profile.subjects, "blue")}` : ""}${profile.grades?.length ? `<h4>Grades and levels</h4>${chips(profile.grades, "teal")}` : ""}${profile.boards?.length ? `<h4>Boards and curricula</h4>${chips(profile.boards, "purple")}` : ""}`
          : "")}
        ${block("Education", "graduation-cap", education.length ? timeline(education) : "")}
        ${block("Experience", "presentation", experience.length ? timeline(experience) : "")}
        ${block("Certifications", "award", certifications.length ? timeline(certifications) : "")}
        ${block("Skills", "sparkles", chips(profile.skills, "orange"))}
        ${block("Achievements", "trophy", profile.achievements?.length ? `<ul class="tc-list">${profile.achievements.map((item) => `<li>${escapeHtml(item)}</li>`).join("")}</ul>` : "")}
      </div>
      <aside class="tc-side">
        <section class="ep-card tc-block tc-fee">
          <span class="tc-muted">Hourly fee</span>
          <strong>${rate ? escapeHtml(rate) : "Ask the teacher"}</strong>
          ${profile.offersTrial ? `<p>${icon("sparkles")}Offers a free trial class</p>` : ""}
          ${actions}
        </section>
        ${block("Availability", "calendar", availability)}
        ${links ? block("Links", "globe", `<div class="tc-links">${links}</div>`) : ""}
        <p class="tc-muted tc-safety">${icon("shield")}<span>Phone number, email and documents are never shown on public profiles. Keep payments and contact details inside EduPilot until you know the teacher.</span></p>
      </aside>
    </div>
  </div>`;
}

/* ---------- Import profile from CV ---------- */
// POST /api/teacher/public-profile/import-cv reads the CV; what it finds is
// added to the form (nothing already typed is replaced) and the teacher saves.
// Strip and result styles: li-* in client/styles/learner-import.css.

const cvAccept = ".pdf,.docx,.jpg,.jpeg,.png,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,image/jpeg,image/png";
const cvExtensions = [".pdf", ".docx", ".jpg", ".jpeg", ".png"];
const cvListLimits = { subjects: 12, grades: 15, boards: 10, languages: 8, modes: 3, skills: 20, achievements: 10 };
const cvRowLimits = { education: 8, experience: 10, certifications: 10 };
const cvRowKey = {
  education: (row) => `${row.degree}|${row.institution}`,
  experience: (row) => `${row.role}|${row.organization}`,
  certifications: (row) => row.name,
};
const cvSection = {
  headline: "basics", bio: "basics", city: "basics",
  subjects: "teaching", grades: "teaching", boards: "teaching", languages: "teaching", modes: "teaching",
  education: "education", experience: "experience", certifications: "certifications",
  skills: "skills", achievements: "skills", portfolioUrl: "skills",
};
const cvWelcomeKey = "edupilotCvWelcome";
const cvDoneKey = (user) => `edupilotCvImportDone:${user?.id ?? ""}`;

// After sign-in: true (and the welcome card is shown) when a teacher hasn't
// saved a profile yet and hasn't skipped or used the CV import before.
export async function shouldOfferCvImport(user) {
  if (!user || !["teacher", "tutor"].includes(user.role) || localStorage.getItem(cvDoneKey(user))) return false;
  try {
    const data = await api("/api/teacher/public-profile");
    if (data.savedBefore) return false;
    sessionStorage.setItem(cvWelcomeKey, "1");
    return true;
  } catch {
    return false;
  }
}

function finishCvWelcome() {
  sessionStorage.removeItem(cvWelcomeKey);
  localStorage.setItem(cvDoneKey(currentApiUser()), "1");
}

function cvImportBlock() {
  const welcome = sessionStorage.getItem(cvWelcomeKey) === "1";
  const button = `<input type="file" accept="${cvAccept}" data-cv-file hidden>
    <button class="ep-button ${welcome ? "ep-button-primary" : "ep-button-secondary"} li-button" type="button" data-tp-action="cv-open">${icon("upload")}<span>Import from CV</span></button>`;
  const strip = welcome
    ? `<div class="li-strip cv-welcome" data-cv-import>
        <span class="li-strip-icon" aria-hidden="true">${icon("sparkles")}</span>
        <div class="li-strip-text">
          <strong>Welcome! Your email is verified. Let's set up your profile.</strong>
          <span>Upload your CV and we'll fill in your headline, subjects, education, experience and skills. You check everything before saving.</span>
          <small>PDF, Word .docx, JPG or PNG, up to 5 MB. The file is sent to our AI provider to read it and is not stored. Phone, address and ID numbers are never copied to your public profile.</small>
        </div>
        <div class="cv-welcome-actions">${button}<button class="ep-button ep-button-secondary" type="button" data-tp-action="cv-skip">Skip for now</button></div>
      </div>`
    : `<div class="li-strip" data-cv-import>
        <span class="li-strip-icon" aria-hidden="true">${icon("sparkles")}</span>
        <div class="li-strip-text">
          <strong>Import profile from CV</strong>
          <span>Upload your CV (PDF, Word .docx, JPG or PNG, up to 5 MB) to fill in this form. What's found is added; nothing you've typed is replaced.</span>
          <small>The file is sent to our AI provider to read it and is not stored. Phone, address and ID numbers are never copied to your public profile.</small>
        </div>
        ${button}
      </div>`;
  return `${strip}<div class="li-result" data-cv-result role="status" aria-live="polite" hidden></div>`;
}

const sameText = (a, b) => String(a || "").trim().toLowerCase() === String(b || "").trim().toLowerCase();

// Adds the CV's values to the form's: empty fields are filled, lists and
// rows are added to. Returns the merged profile, the sections that changed,
// and labels of fields kept as they were.
function mergeCvProfile(current, cv) {
  const merged = { ...current };
  const changed = new Set();
  const kept = [];
  for (const [key, label] of [["headline", "Headline"], ["bio", "About me"], ["city", "City"], ["portfolioUrl", "Portfolio link"]]) {
    if (!cv[key]) continue;
    if (!String(current[key] || "").trim()) {
      merged[key] = cv[key];
      changed.add(cvSection[key]);
    } else if (!sameText(current[key], cv[key])) {
      kept.push(label);
    }
  }
  for (const [key, limit] of Object.entries(cvListLimits)) {
    const list = [...(current[key] || [])];
    for (const item of cv[key] || []) {
      if (list.length >= limit) break;
      if (!list.some((existing) => sameText(existing, item))) {
        list.push(item);
        changed.add(cvSection[key]);
      }
    }
    merged[key] = list;
  }
  for (const [key, limit] of Object.entries(cvRowLimits)) {
    const rows = (current[key] || []).filter((row) => Object.entries(row).some(([field, value]) => field !== "current" && String(value || "").trim()));
    for (const row of cv[key] || []) {
      if (rows.length >= limit) break;
      if (!rows.some((existing) => sameText(cvRowKey[key](existing), cvRowKey[key](row)))) {
        rows.push(row);
        changed.add(cvSection[key]);
      }
    }
    merged[key] = rows;
  }
  return { merged, changed, kept };
}

function showCvResult(html, tone) {
  const box = document.querySelector("[data-cv-result]");
  if (!box) return;
  box.hidden = false;
  box.className = `li-result li-result-${tone}`;
  box.innerHTML = html;
}

async function importCv(file) {
  const form = document.querySelector('[data-tp-form="profile"]');
  if (!form) return;
  const name = file.name.toLowerCase();
  if (!cvExtensions.some((extension) => name.endsWith(extension))) {
    showCvResult(`<p>${icon("info")}<span>Upload a PDF, a Word .docx file, or a JPG or PNG photo.</span></p>`, "error");
    return;
  }
  if (!file.size || file.size > 5 * 1024 * 1024) {
    showCvResult(`<p>${icon("info")}<span>${file.size ? "The file is larger than 5 MB. Upload a smaller copy." : "The file is empty."}</span></p>`, "error");
    return;
  }
  const button = form.querySelector('[data-tp-action="cv-open"]');
  const strip = form.querySelector("[data-cv-import]");
  if (button) {
    button.disabled = true;
    button.querySelector("span").textContent = "Reading your CV…";
  }
  strip?.classList.add("is-busy");
  showCvResult(`<p>${icon("sparkles")}<span>Reading ${escapeHtml(file.name)}… this can take a few seconds.</span></p>`, "busy");
  try {
    const result = await api("/api/teacher/public-profile/import-cv", {
      method: "POST",
      headers: { "Content-Type": "application/octet-stream", "X-Original-Name": encodeURIComponent(file.name) },
      body: file,
    });
    const { merged, changed, kept } = mergeCvProfile(collectProfile(form), result.profile || {});
    finishCvWelcome();
    state.data = { ...state.data, profile: merged };
    shell(renderSetup(state.data), "Complete your profile", "TEACHER PROFILE · SHOWN TO FAMILIES");
    for (const id of changed) {
      const section = document.getElementById(`tp-${id}`);
      section?.classList.add("li-imported");
      section?.querySelector("header h3")?.insertAdjacentHTML("beforeend", '<em class="li-tag">From CV</em>');
    }
    const list = (items) => items.map((item) => `<li>${escapeHtml(item)}</li>`).join("");
    showCvResult(`<p class="li-result-title">${icon("circle-check")}<span>${changed.size ? `Filled from ${escapeHtml(file.name)}. Nothing is saved yet.` : `Nothing new was found in ${escapeHtml(file.name)}.`}</span></p>
      ${result.found?.length ? `<p><strong>Found in your CV:</strong> ${escapeHtml(result.found.join(", "))}</p>` : ""}
      ${kept.length ? `<p><strong>Kept what you'd already typed for:</strong> ${escapeHtml(kept.join(", "))}</p>` : ""}
      ${result.notes?.length ? `<ul class="li-notes">${list(result.notes)}</ul>` : ""}
      <p class="li-next">Check the sections marked "From CV" (the headline and About me are written by AI from your CV), add your availability and fee, then press Save profile.</p>`, changed.size ? "done" : "busy");
    document.querySelector("[data-cv-result]")?.scrollIntoView({ behavior: "smooth", block: "center" });
  } catch (error) {
    showCvResult(`<p>${icon("info")}<span>${escapeHtml(error.message || "Your CV couldn't be read. Fill in the form yourself.")}</span></p>`, "error");
  } finally {
    const current = document.querySelector('[data-tp-action="cv-open"]');
    if (current) {
      current.disabled = false;
      current.querySelector("span").textContent = "Import from CV";
    }
    document.querySelector("[data-cv-import]")?.classList.remove("is-busy");
  }
}

/* ---------- Complete profile (form) ---------- */

function chipGroup(name, options, selected, extraLabel) {
  const chosen = new Set(selected || []);
  const extra = (selected || []).filter((value) => !options.includes(value));
  return `<div class="tc-chip-group" role="group">${options.map((value) => `<label class="tc-chip-check"><input type="checkbox" name="${name}" value="${escapeHtml(value)}" ${chosen.has(value) ? "checked" : ""}><span>${escapeHtml(value)}</span></label>`).join("")}</div>
    ${extraLabel ? `<label class="ep-field"><span>${escapeHtml(extraLabel)}</span><input name="${name}Other" value="${escapeHtml(extra.join(", "))}" placeholder="Separate with commas"></label>` : ""}`;
}

const rowTemplates = {
  education: (row = {}) => `<div class="tc-row" data-tp-row="education">
      <label class="ep-field"><span>Degree or certificate</span><input data-key="degree" maxlength="120" value="${escapeHtml(row.degree || "")}" placeholder="e.g. B.Ed., MSc"></label>
      <label class="ep-field"><span>Field of study</span><input data-key="field" maxlength="120" value="${escapeHtml(row.field || "")}" placeholder="e.g. Mathematics"></label>
      <label class="ep-field"><span>Institution</span><input data-key="institution" maxlength="120" value="${escapeHtml(row.institution || "")}"></label>
      <label class="ep-field tc-short"><span>Year</span><input data-key="year" inputmode="numeric" maxlength="4" pattern="[0-9]{4}" value="${escapeHtml(row.year || "")}" placeholder="2018"></label>
      <button class="ep-icon-button is-danger tc-row-remove" type="button" data-tp-action="remove-row" aria-label="Remove education">${icon("close")}</button>
    </div>`,
  experience: (row = {}) => `<div class="tc-row tc-row-wide" data-tp-row="experience">
      <label class="ep-field"><span>Role</span><input data-key="role" maxlength="120" value="${escapeHtml(row.role || "")}" placeholder="e.g. Mathematics teacher"></label>
      <label class="ep-field"><span>School or organization</span><input data-key="organization" maxlength="120" value="${escapeHtml(row.organization || "")}"></label>
      <label class="ep-field tc-short"><span>From</span><input type="month" data-key="from" value="${escapeHtml(row.from || "")}"></label>
      <label class="ep-field tc-short"><span>To</span><input type="month" data-key="to" value="${escapeHtml(row.to || "")}" ${row.current ? "disabled" : ""}></label>
      <label class="ep-check tc-current"><input type="checkbox" data-key="current" ${row.current ? "checked" : ""}><span>I work here now</span></label>
      <label class="ep-field tc-full"><span>What you did (optional)</span><textarea data-key="description" rows="2" maxlength="500">${escapeHtml(row.description || "")}</textarea></label>
      <button class="ep-icon-button is-danger tc-row-remove" type="button" data-tp-action="remove-row" aria-label="Remove experience">${icon("close")}</button>
    </div>`,
  certifications: (row = {}) => `<div class="tc-row" data-tp-row="certifications">
      <label class="ep-field"><span>Certification</span><input data-key="name" maxlength="120" value="${escapeHtml(row.name || "")}"></label>
      <label class="ep-field"><span>Issued by</span><input data-key="issuer" maxlength="120" value="${escapeHtml(row.issuer || "")}"></label>
      <label class="ep-field tc-short"><span>Year</span><input data-key="year" inputmode="numeric" maxlength="4" pattern="[0-9]{4}" value="${escapeHtml(row.year || "")}"></label>
      <button class="ep-icon-button is-danger tc-row-remove" type="button" data-tp-action="remove-row" aria-label="Remove certification">${icon("close")}</button>
    </div>`,
  availability: (row = {}) => `<div class="tc-row tc-row-slot" data-tp-row="availability">
      <label class="ep-field"><span>Day</span><select data-key="day">${teacherOptions.days.map(([value, label]) => `<option value="${value}" ${row.day === value ? "selected" : ""}>${label}</option>`).join("")}</select></label>
      <label class="ep-field tc-short"><span>From</span><input type="time" data-key="from" value="${escapeHtml(row.from || "16:00")}"></label>
      <label class="ep-field tc-short"><span>To</span><input type="time" data-key="to" value="${escapeHtml(row.to || "18:00")}"></label>
      <button class="ep-icon-button is-danger tc-row-remove" type="button" data-tp-action="remove-row" aria-label="Remove time slot">${icon("close")}</button>
    </div>`,
};

function rowSection(kind, rows, addLabel) {
  return `<div class="tc-rows" data-tp-rows="${kind}">${(rows || []).map((row) => rowTemplates[kind](row)).join("")}</div>
    <button class="ep-button ep-button-secondary tc-add" type="button" data-tp-action="add-row" data-kind="${kind}">${icon("user-plus")}${escapeHtml(addLabel)}</button>`;
}

function formSection(id, number, title, hint, body) {
  return `<section class="ep-card tc-form-section" id="tp-${id}">
    <header><span class="tc-step">${number}</span><div><h3>${escapeHtml(title)}</h3><p>${escapeHtml(hint)}</p></div></header>
    ${body}
  </section>`;
}

function renderChecklist(data) {
  const { completeness, isPublished } = data;
  const items = completeness.items.map((item) => `<li class="${item.done ? "is-done" : ""}">${icon(item.done ? "circle-check" : "circle-dot")}<span>${escapeHtml(item.label)}${item.required && !item.done ? ' <em>Required</em>' : ""}</span></li>`).join("");
  return `<section class="ep-card tc-progress-card">
    <div class="tc-progress-head"><strong>${completeness.percent}% complete</strong>${isPublished ? epBadge("Published", "green", "globe") : epBadge("Not published", "slate", "lock")}</div>
    <div class="tc-progress" role="progressbar" aria-valuenow="${completeness.percent}" aria-valuemin="0" aria-valuemax="100"><span style="width:${completeness.percent}%"></span></div>
    <ul class="tc-checklist">${items}</ul>
    <a class="ep-button ep-button-secondary ep-button-full" href="#teacher-public-profile">${icon("eye")}View public profile</a>
  </section>`;
}

function renderSetup(data) {
  const p = data.profile;
  const sections = [
    formSection("basics", 1, "Basics", "How families first see you.", `<div class="ep-fields">
        <label class="ep-field tc-full"><span>Headline</span><input name="headline" maxlength="120" value="${escapeHtml(p.headline || "")}" placeholder="e.g. O/A Level Mathematics teacher with 8 years' experience"></label>
        <label class="ep-field tc-full"><span>About me</span><textarea name="bio" rows="5" maxlength="1500" data-tp-count placeholder="Your teaching style, who you teach best, and results you are proud of.">${escapeHtml(p.bio || "")}</textarea><small><span data-tp-counter>${String(p.bio || "").length}</span> / 1500 · at least 50 characters</small></label>
        <label class="ep-field"><span>City</span><input name="city" maxlength="80" value="${escapeHtml(p.city || "")}" placeholder="e.g. Karachi"></label>
        <label class="ep-field"><span>Area (optional)</span><input name="area" maxlength="80" value="${escapeHtml(p.area || "")}" placeholder="e.g. Gulshan-e-Iqbal"></label>
        <label class="ep-field"><span>Time zone</span><input name="timezone" maxlength="80" list="tp-timezones" value="${escapeHtml(p.timezone || "")}" placeholder="Asia/Karachi"><datalist id="tp-timezones">${teacherOptions.timezones.map((zone) => `<option value="${zone}"></option>`).join("")}</datalist></label>
      </div>`),
    formSection("teaching", 2, "What and how you teach", "Used to recommend you to the right families.", `
        <h4>Subjects</h4>${chipGroup("subjects", teacherOptions.subjects, p.subjects, "Other subjects")}
        <h4>Grades and levels</h4>${chipGroup("grades", teacherOptions.grades, p.grades, "Other grades or levels")}
        <h4>Boards and curricula</h4>${chipGroup("boards", teacherOptions.boards, p.boards, "Other boards")}
        <h4>Teaching languages</h4>${chipGroup("languages", teacherOptions.languages, p.languages, "Other languages")}
        <h4>How you teach</h4><div class="tc-chip-group">${teacherOptions.modes.map(([value, label, iconName]) => `<label class="tc-chip-check"><input type="checkbox" name="modes" value="${value}" ${(p.modes || []).includes(value) ? "checked" : ""}><span>${icon(iconName)}${label}</span></label>`).join("")}</div>
        <label class="ep-check tc-trial"><input type="checkbox" name="offersTrial" ${p.offersTrial ? "checked" : ""}><span>I offer a free trial class<small>Families can book a short no-charge introductory class from your profile.</small></span></label>`),
    formSection("education", 3, "Education", "Degrees, diplomas and teacher training.", rowSection("education", p.education, "Add education")),
    formSection("experience", 4, "Experience", "Schools, academies or tutoring you have done. Your total years are calculated from this.", rowSection("experience", p.experience, "Add experience")),
    formSection("certifications", 5, "Certifications", "Courses and certificates.", rowSection("certifications", p.certifications, "Add certification")),
    formSection("skills", 6, "Skills, achievements and links", "What makes you stand out.", `<div class="ep-fields">
        <label class="ep-field tc-full"><span>Skills</span><input name="skills" maxlength="900" value="${escapeHtml((p.skills || []).join(", "))}" placeholder="e.g. Exam preparation, Concept building, Online whiteboard"><small>Separate with commas · up to 20</small></label>
        <label class="ep-field tc-full"><span>Achievements</span><textarea name="achievements" rows="3" placeholder="One per line, e.g. 12 students scored A* in 2025">${escapeHtml((p.achievements || []).join("\n"))}</textarea></label>
        <label class="ep-field"><span>Portfolio or website (optional)</span><input name="portfolioUrl" type="url" maxlength="300" value="${escapeHtml(p.portfolioUrl || "")}" placeholder="https://"></label>
        <label class="ep-field"><span>Intro video link (optional)</span><input name="introVideoUrl" type="url" maxlength="300" value="${escapeHtml(p.introVideoUrl || "")}" placeholder="https://youtube.com/…"></label>
      </div>`),
    formSection("availability", 7, "Availability and fees", "When you can teach and what you charge.", `
        ${rowSection("availability", p.availability, "Add time slot")}
        <div class="ep-fields">
          <label class="ep-field tc-full"><span>Availability note (optional)</span><input name="availabilityNote" maxlength="200" value="${escapeHtml(p.availabilityNote || "")}" placeholder="e.g. Weekday evenings; flexible in exam season"></label>
          <label class="ep-field"><span>Hourly fee</span><input name="hourlyRate" type="number" min="0" step="1" value="${escapeHtml(p.hourlyRate ?? "")}" placeholder="e.g. 2000"></label>
          <label class="ep-field"><span>Currency</span><select name="rateCurrency">${teacherOptions.currencies.map((currency) => `<option ${p.rateCurrency === currency ? "selected" : ""}>${currency}</option>`).join("")}</select></label>
          <label class="ep-check tc-full"><input type="checkbox" name="showRate" ${p.showRate !== false ? "checked" : ""}><span>Show my fee on my public profile</span></label>
        </div>`),
  ].join("");
  const nav = [["basics", "Basics"], ["teaching", "Teaching"], ["education", "Education"], ["experience", "Experience"], ["certifications", "Certifications"], ["skills", "Skills & links"], ["availability", "Availability & fees"]]
    .map(([id, label]) => `<a href="#teacher-profile-setup" data-tp-jump="tp-${id}">${escapeHtml(label)}</a>`).join("");
  return `<div class="tc-setup">
    <nav class="tc-section-nav" aria-label="Profile sections">${nav}</nav>
    <div class="tc-layout">
      <form class="tc-form" data-tp-form="profile" novalidate>
        ${cvImportBlock()}
        ${data.savedBefore ? "" : `<div class="ep-notice ep-notice-line ep-tone-blue">${icon("info")}<span>We filled in what you gave at sign-up. Check it, add the rest, then save.</span></div>`}
        ${sections}
        <div class="ep-card tc-save-bar"><p class="mock-feedback" role="status" aria-live="polite"></p>
          <button class="ep-button ep-button-secondary" type="submit" data-then="preview">${icon("eye")}Save and preview</button>
          <button class="ep-button ep-button-primary" type="submit">${icon("check")}Save profile</button></div>
      </form>
      <aside class="tc-side">${renderChecklist(data)}</aside>
    </div>
  </div>`;
}

function collectProfile(form) {
  const values = new FormData(form);
  const listWithOther = (name) => [...values.getAll(name), ...String(values.get(`${name}Other`) || "").split(",")].map((item) => String(item).trim()).filter(Boolean);
  const rows = (kind) => [...form.querySelectorAll(`[data-tp-row="${kind}"]`)].map((row) => Object.fromEntries([...row.querySelectorAll("[data-key]")].map((input) => [input.dataset.key, input.type === "checkbox" ? input.checked : input.value])));
  return {
    headline: values.get("headline"), bio: values.get("bio"), city: values.get("city"), area: values.get("area"), timezone: values.get("timezone"),
    subjects: listWithOther("subjects"), grades: listWithOther("grades"), boards: listWithOther("boards"), languages: listWithOther("languages"),
    modes: values.getAll("modes"), offersTrial: values.has("offersTrial"),
    education: rows("education"), experience: rows("experience"), certifications: rows("certifications"), availability: rows("availability"),
    skills: String(values.get("skills") || "").split(",").map((item) => item.trim()).filter(Boolean),
    achievements: String(values.get("achievements") || "").split("\n").map((item) => item.trim()).filter(Boolean),
    portfolioUrl: values.get("portfolioUrl"), introVideoUrl: values.get("introVideoUrl"), availabilityNote: values.get("availabilityNote"),
    hourlyRate: values.get("hourlyRate"), rateCurrency: values.get("rateCurrency"), showRate: values.has("showRate"),
  };
}

/* ---------- Public profile screen (teacher's own) ---------- */

function renderOwnPublic(data) {
  const { completeness, isPublished } = data;
  const missing = completeness.items.filter((item) => item.required && !item.done);
  const bar = `<section class="ep-card tc-publish-bar">
    <div>${isPublished ? epBadge("Published · visible to families", "green", "globe") : epBadge("Not published · only you can see this", "slate", "lock")}
      <p>${isPublished ? "Parents and students can find you in Find teachers and send you requests." : completeness.canPublish ? "Your profile is ready. Publish it so families can find you." : `Finish ${missing.length} required ${missing.length === 1 ? "item" : "items"} to publish: ${escapeHtml(missing.map((item) => item.label).join("; "))}.`}</p></div>
    <div class="tc-publish-actions">
      <a class="ep-button ep-button-secondary" href="#teacher-profile-setup">${icon("file-pen-line")}Edit profile</a>
      ${isPublished
        ? `<button class="ep-button ep-button-secondary" type="button" data-tp-action="publish" data-published="false">${icon("lock")}Unpublish</button>`
        : `<button class="ep-button ep-button-primary" type="button" data-tp-action="publish" data-published="true" ${completeness.canPublish ? "" : "disabled"}>${icon("globe")}Publish profile</button>`}
    </div>
  </section>`;
  const preview = renderTeacherPublicView(data.preview, {
    actions: '<div class="tc-preview-actions" aria-hidden="true"><span class="ep-button ep-button-primary ep-button-full is-preview">Send request</span><span class="ep-button ep-button-secondary ep-button-full is-preview">Message</span></div><p class="tc-muted">Families see these buttons.</p>',
  });
  return `${bar}<p class="tc-preview-label">${icon("eye")}Preview — exactly what parents and students see</p>${preview}`;
}

/* ---------- Page entry ---------- */

export async function renderTeacherProfilePage(route) {
  const titles = {
    "teacher-profile-setup": ["Complete your profile", "TEACHER PROFILE · SHOWN TO FAMILIES"],
    "teacher-public-profile": ["Public profile", "WHAT PARENTS AND STUDENTS SEE"],
  };
  const [title, subtitle] = titles[route];
  const user = currentApiUser();
  if (!user || !["teacher", "tutor"].includes(user.role)) {
    shell('<section class="ep-card ep-message"><h2>Teachers and tutors only</h2><p>Sign in with a teacher or tutor account to manage a public profile.</p></section>', title, subtitle);
    return;
  }
  shell(epLoadingState("Loading your profile…"), title, subtitle);
  try {
    [state.data] = await Promise.all([api("/api/teacher/public-profile"), useLibraryLists()]);
    if (window.location.hash.slice(1) !== route) return;
    shell(route === "teacher-profile-setup" ? renderSetup(state.data) : renderOwnPublic(state.data), title, subtitle);
  } catch (error) {
    if (window.location.hash.slice(1) !== route) return;
    shell(`<section class="ep-card ep-message"><h2>Profile unavailable</h2><p role="alert">${escapeHtml(error.message)}</p></section>`, title, subtitle);
  }
}

/* ---------- Events ---------- */

document.addEventListener("click", async (event) => {
  const jump = event.target.closest("[data-tp-jump]");
  if (jump) {
    event.preventDefault();
    document.getElementById(jump.dataset.tpJump)?.scrollIntoView({ behavior: "smooth", block: "start" });
    return;
  }
  const button = event.target.closest("[data-tp-action]");
  if (!button) return;
  const action = button.dataset.tpAction;
  if (action === "add-row") {
    const holder = document.querySelector(`[data-tp-rows="${button.dataset.kind}"]`);
    holder?.insertAdjacentHTML("beforeend", rowTemplates[button.dataset.kind]());
    holder?.lastElementChild?.querySelector("input, select")?.focus();
  } else if (action === "remove-row") {
    button.closest(".tc-row")?.remove();
  } else if (action === "cv-open") {
    const input = button.closest("[data-cv-import]")?.querySelector("[data-cv-file]");
    if (input) {
      input.value = "";
      input.click();
    }
  } else if (action === "cv-skip") {
    finishCvWelcome();
    // Swap the welcome card for the plain Import from CV strip.
    const block = button.closest("[data-cv-import]");
    const result = block?.nextElementSibling;
    if (result?.matches("[data-cv-result]")) result.remove();
    block?.insertAdjacentHTML("afterend", cvImportBlock());
    block?.remove();
  } else if (action === "publish") {
    button.disabled = true;
    try {
      state.data = await api("/api/teacher/public-profile/publish", { method: "POST", body: JSON.stringify({ published: button.dataset.published === "true" }) });
      window.appShared.showDemoToast(state.data.message);
      await renderTeacherProfilePage("teacher-public-profile");
    } catch (error) {
      window.appShared.showDemoToast(error.message);
      button.disabled = false;
    }
  }
});

document.addEventListener("change", (event) => {
  if (event.target.matches?.("[data-cv-file]")) {
    const file = event.target.files?.[0];
    if (file) void importCv(file);
    return;
  }
  const current = event.target.closest('[data-tp-row="experience"] [data-key="current"]');
  if (current) {
    const to = current.closest(".tc-row").querySelector('[data-key="to"]');
    to.disabled = current.checked;
    if (current.checked) to.value = "";
  }
});

document.addEventListener("input", (event) => {
  if (event.target.matches("[data-tp-count]")) {
    const counter = event.target.closest("label")?.querySelector("[data-tp-counter]");
    if (counter) counter.textContent = String(event.target.value.length);
  }
});

document.addEventListener("submit", async (event) => {
  const form = event.target.closest('[data-tp-form="profile"]');
  if (!form) return;
  event.preventDefault();
  const feedback = form.querySelector(".mock-feedback");
  const buttons = [...form.querySelectorAll('button[type="submit"]')];
  const thenPreview = event.submitter?.dataset.then === "preview";
  buttons.forEach((item) => { item.disabled = true; });
  if (feedback) feedback.textContent = "Saving…";
  try {
    state.data = await api("/api/teacher/public-profile", { method: "PUT", body: JSON.stringify({ profile: collectProfile(form) }) });
    finishCvWelcome();
    window.appShared.showDemoToast(state.data.message);
    if (thenPreview) {
      window.location.hash = "teacher-public-profile";
      return;
    }
    const scroll = window.scrollY;
    await renderTeacherProfilePage("teacher-profile-setup");
    window.scrollTo({ top: scroll });
  } catch (error) {
    if (feedback) feedback.textContent = error.message;
    buttons.forEach((item) => { item.disabled = false; });
  }
});
