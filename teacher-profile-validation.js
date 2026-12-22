// Teacher / tutor public profile: what a teacher can save, and when it is
// complete enough to publish. Every field is optional to save; publishing
// needs the fields families use to decide.

const teacherModes = ["online", "home", "centre"];
const teacherDays = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];
const teacherCurrencies = ["PKR", "USD", "GBP", "AED", "SAR", "EUR"];

const limits = {
  headline: 120, bio: 1500, city: 80, area: 80, timezone: 80, availabilityNote: 200,
  listItem: 60, skill: 40, achievement: 200, url: 300,
  subjects: 12, grades: 15, boards: 10, languages: 8, skills: 20, achievements: 10,
  education: 8, experience: 10, certifications: 10, slots: 21,
};

function text(value, max) {
  const cleaned = String(value ?? "").replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim();
  return cleaned.length > max ? null : cleaned;
}

function longText(value, max) {
  const cleaned = String(value ?? "").replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, " ").replace(/\r\n?/g, "\n").trim();
  return cleaned.length > max ? null : cleaned;
}

// Accepts an array or a comma-separated string; removes blanks and duplicates.
function list(value, maxItems, maxLength) {
  const items = Array.isArray(value) ? value : String(value ?? "").split(",");
  const seen = new Set();
  const out = [];
  for (const item of items) {
    const cleaned = text(item, maxLength);
    if (cleaned === null) return null;
    if (!cleaned || seen.has(cleaned.toLowerCase())) continue;
    seen.add(cleaned.toLowerCase());
    out.push(cleaned);
  }
  return out.length > maxItems ? null : out;
}

function httpsUrl(value) {
  const raw = String(value ?? "").trim();
  if (!raw) return "";
  if (raw.length > limits.url) return null;
  try {
    const url = new URL(raw);
    return url.protocol === "https:" ? url.toString() : null;
  } catch {
    return null;
  }
}

function year(value) {
  const raw = String(value ?? "").trim();
  if (!raw) return "";
  const number = Number(raw);
  return /^\d{4}$/.test(raw) && number >= 1950 && number <= 2100 ? raw : null;
}

function month(value) {
  const raw = String(value ?? "").trim();
  if (!raw) return "";
  return /^\d{4}-(0[1-9]|1[0-2])$/.test(raw) ? raw : null;
}

function rows(value, maxItems, normalizeRow) {
  if (value === undefined || value === null || value === "") return [];
  if (!Array.isArray(value) || value.length > maxItems) return null;
  const out = [];
  for (const row of value) {
    if (!row || typeof row !== "object" || Array.isArray(row)) return null;
    const normalized = normalizeRow(row);
    if (normalized === null) return null;
    if (Object.values(normalized).some((field) => field !== "" && field !== false)) out.push(normalized);
  }
  return out;
}

function normalizeEducation(row) {
  const degree = text(row.degree, 120);
  const institution = text(row.institution, 120);
  const field = text(row.field, 120);
  const graduated = year(row.year);
  if ([degree, institution, field, graduated].includes(null)) return null;
  return { degree, field, institution, year: graduated };
}

function normalizeExperience(row) {
  const role = text(row.role, 120);
  const organization = text(row.organization, 120);
  const from = month(row.from);
  const current = row.current === true || row.current === "true" || row.current === "on";
  const to = current ? "" : month(row.to);
  const description = longText(row.description, 500);
  if ([role, organization, from, to, description].includes(null)) return null;
  if (from && to && to < from) return null;
  return { role, organization, from, to, current, description };
}

function normalizeCertification(row) {
  const name = text(row.name, 120);
  const issuer = text(row.issuer, 120);
  const issued = year(row.year);
  if ([name, issuer, issued].includes(null)) return null;
  return { name, issuer, year: issued };
}

function normalizeSlot(row) {
  const day = String(row.day ?? "").trim();
  const from = String(row.from ?? "").trim();
  const to = String(row.to ?? "").trim();
  if (!teacherDays.includes(day) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(from) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(to) || to <= from) return null;
  return { day, from, to };
}

// Returns { profile } or { error }.
function normalizeTeacherPublicProfile(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) return { error: "Send the profile as an object." };
  const fail = (field) => ({ error: `Check the ${field}.` });
  const headline = text(input.headline, limits.headline);
  if (headline === null) return fail("headline");
  const bio = longText(input.bio, limits.bio);
  if (bio === null) return fail("About me section");
  const city = text(input.city, limits.city);
  const area = text(input.area, limits.area);
  const timezone = text(input.timezone, limits.timezone);
  if (city === null || area === null || timezone === null) return fail("location");
  const subjects = list(input.subjects, limits.subjects, limits.listItem);
  if (subjects === null) return fail("subjects");
  const grades = list(input.grades, limits.grades, limits.listItem);
  if (grades === null) return fail("grades");
  const boards = list(input.boards, limits.boards, limits.listItem);
  if (boards === null) return fail("boards");
  const languages = list(input.languages, limits.languages, limits.listItem);
  if (languages === null) return fail("languages");
  const modes = list(input.modes, teacherModes.length, 20);
  if (modes === null || modes.some((mode) => !teacherModes.includes(mode))) return fail("teaching mode");
  const skills = list(input.skills, limits.skills, limits.skill);
  if (skills === null) return fail("skills");
  const achievements = Array.isArray(input.achievements)
    ? list(input.achievements, limits.achievements, limits.achievement)
    : list(String(input.achievements ?? "").split("\n"), limits.achievements, limits.achievement);
  if (achievements === null) return fail("achievements");
  const education = rows(input.education, limits.education, normalizeEducation);
  if (education === null) return fail("education");
  const experience = rows(input.experience, limits.experience, normalizeExperience);
  if (experience === null) return fail("experience");
  const certifications = rows(input.certifications, limits.certifications, normalizeCertification);
  if (certifications === null) return fail("certifications");
  const availability = rows(input.availability, limits.slots, normalizeSlot);
  if (availability === null) return fail("availability");
  const availabilityNote = text(input.availabilityNote, limits.availabilityNote);
  if (availabilityNote === null) return fail("availability note");
  const portfolioUrl = httpsUrl(input.portfolioUrl);
  if (portfolioUrl === null) return { error: "The portfolio link must be a full address starting with https://" };
  const introVideoUrl = httpsUrl(input.introVideoUrl);
  if (introVideoUrl === null) return { error: "The intro video link must be a full address starting with https://" };
  const rateRaw = String(input.hourlyRate ?? "").trim();
  const hourlyRate = rateRaw === "" ? null : Number(rateRaw);
  if (hourlyRate !== null && (!Number.isFinite(hourlyRate) || hourlyRate < 0 || hourlyRate > 1000000)) return fail("hourly rate");
  const rateCurrency = String(input.rateCurrency || "PKR").trim().toUpperCase();
  if (!teacherCurrencies.includes(rateCurrency)) return fail("currency");
  const flag = (value) => value === true || value === "true" || value === "on";
  return {
    profile: {
      headline, bio, city, area, timezone, subjects, grades, boards, languages, modes,
      offersTrial: flag(input.offersTrial),
      education, experience, certifications, skills, achievements,
      portfolioUrl, introVideoUrl, availability, availabilityNote,
      hourlyRate: hourlyRate === null ? null : Math.round(hourlyRate * 100) / 100,
      rateCurrency,
      showRate: input.showRate === undefined ? true : flag(input.showRate),
    },
  };
}

// The checklist the teacher sees. `required` items must be done to publish.
function teacherProfileCompleteness(profile = {}, { hasPhoto = false } = {}) {
  const items = [
    { key: "headline", label: "Add a headline", required: true, done: Boolean(profile.headline) },
    { key: "bio", label: "Write about yourself (at least 50 characters)", required: true, done: String(profile.bio || "").length >= 50 },
    { key: "subjects", label: "Choose the subjects you teach", required: true, done: (profile.subjects || []).length > 0 },
    { key: "grades", label: "Choose the grades or levels you teach", required: true, done: (profile.grades || []).length > 0 },
    { key: "languages", label: "Add your teaching languages", required: true, done: (profile.languages || []).length > 0 },
    { key: "modes", label: "Choose how you teach (online, home, centre)", required: true, done: (profile.modes || []).length > 0 },
    { key: "location", label: "Add your city (needed for home or centre classes)", required: true,
      done: Boolean(profile.city) || ((profile.modes || []).length > 0 && (profile.modes || []).every((mode) => mode === "online")) },
    { key: "background", label: "Add at least one education or experience entry", required: true,
      done: (profile.education || []).length > 0 || (profile.experience || []).length > 0 },
    { key: "photo", label: "Upload a profile photo (My profile)", required: false, done: hasPhoto },
    { key: "boards", label: "Add the boards or curricula you know", required: false, done: (profile.boards || []).length > 0 },
    { key: "skills", label: "List your teaching skills", required: false, done: (profile.skills || []).length > 0 },
    { key: "availability", label: "Add your weekly availability", required: false, done: (profile.availability || []).length > 0 },
    { key: "rate", label: "Set your hourly fee", required: false, done: profile.hourlyRate !== null && profile.hourlyRate !== undefined },
    { key: "certifications", label: "Add certifications or achievements", required: false,
      done: (profile.certifications || []).length > 0 || (profile.achievements || []).length > 0 },
  ];
  const done = items.filter((item) => item.done).length;
  return {
    percent: Math.round((done / items.length) * 100),
    canPublish: items.every((item) => !item.required || item.done),
    items,
  };
}

// Total teaching experience in whole years, from the experience list.
function experienceYears(experience = [], today = new Date()) {
  let months = 0;
  for (const entry of experience) {
    if (!entry.from) continue;
    const [fromYear, fromMonth] = entry.from.split("-").map(Number);
    const end = entry.current || !entry.to ? [today.getUTCFullYear(), today.getUTCMonth() + 1] : entry.to.split("-").map(Number);
    months += Math.max(0, (end[0] - fromYear) * 12 + (end[1] - fromMonth) + 1);
  }
  return Math.floor(months / 12);
}

module.exports = {
  teacherModes,
  teacherDays,
  teacherCurrencies,
  normalizeTeacherPublicProfile,
  teacherProfileCompleteness,
  experienceYears,
};
