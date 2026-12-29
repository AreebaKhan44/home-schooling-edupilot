// Teacher / tutor public profile: what a teacher can save, and its completeness
// score. Every field is optional and has no length or count limit; a missing
// field only lowers the score and never blocks saving or publishing.

const teacherModes = ["online", "home", "centre"];
const teacherDays = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];
const teacherCurrencies = ["PKR", "USD", "GBP", "AED", "SAR", "EUR"];

function text(value) {
  return String(value ?? "").replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim();
}

function longText(value) {
  return String(value ?? "").replace(/\r\n?/g, "\n").replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, " ").trim();
}

// Accepts an array or a comma-separated string; removes blanks and duplicates.
function list(value) {
  const items = Array.isArray(value) ? value : String(value ?? "").split(",");
  const seen = new Set();
  const out = [];
  for (const item of items) {
    const cleaned = text(item);
    if (!cleaned || seen.has(cleaned.toLowerCase())) continue;
    seen.add(cleaned.toLowerCase());
    out.push(cleaned);
  }
  return out;
}

function httpsUrl(value) {
  const raw = String(value ?? "").trim();
  if (!raw) return "";
  try {
    const url = new URL(raw);
    return url.protocol === "https:" ? url.toString() : null;
  } catch {
    return null;
  }
}

function month(value) {
  const raw = String(value ?? "").trim();
  if (!raw) return "";
  return /^\d{4}-(0[1-9]|1[0-2])$/.test(raw) ? raw : null;
}

// normalizeRow returns null for a row with a wrong value.
function rows(value, normalizeRow) {
  if (value === undefined || value === null || value === "") return [];
  if (!Array.isArray(value)) return null;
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
  return { degree: text(row.degree), field: text(row.field), institution: text(row.institution), year: text(row.year) };
}

function normalizeExperience(row) {
  const from = month(row.from);
  const current = row.current === true || row.current === "true" || row.current === "on";
  const to = current ? "" : month(row.to);
  if (from === null || to === null || (from && to && to < from)) return null;
  return { role: text(row.role), organization: text(row.organization), from, to, current, description: longText(row.description) };
}

function normalizeCertification(row) {
  return { name: text(row.name), issuer: text(row.issuer), year: text(row.year) };
}

// A slot without a day or a time says nothing, so it is left out.
function normalizeSlot(row) {
  const day = String(row.day ?? "").trim();
  const from = String(row.from ?? "").trim();
  const to = String(row.to ?? "").trim();
  if (!day || !from || !to) return { day: "", from: "", to: "" };
  if (!teacherDays.includes(day) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(from) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(to) || to <= from) return null;
  return { day, from, to };
}

// Returns { profile } or { error }.
function normalizeTeacherPublicProfile(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) return { error: "Send the profile as an object." };
  const modes = list(input.modes);
  if (modes.some((mode) => !teacherModes.includes(mode))) return { error: "Choose how you teach from the options shown." };
  const education = rows(input.education, normalizeEducation);
  if (education === null) return { error: "The education entries couldn't be read." };
  const experience = rows(input.experience, normalizeExperience);
  if (experience === null) return { error: "In Experience, the To date must be after the From date." };
  const certifications = rows(input.certifications, normalizeCertification);
  if (certifications === null) return { error: "The certification entries couldn't be read." };
  const availability = rows(input.availability, normalizeSlot);
  if (availability === null) return { error: "In Availability, each end time must be after its start time." };
  const portfolioUrl = httpsUrl(input.portfolioUrl);
  if (portfolioUrl === null) return { error: "The portfolio link must be a full address starting with https://" };
  const introVideoUrl = httpsUrl(input.introVideoUrl);
  if (introVideoUrl === null) return { error: "The intro video link must be a full address starting with https://" };
  const rateRaw = String(input.hourlyRate ?? "").trim();
  const hourlyRate = rateRaw === "" ? null : Number(rateRaw);
  if (hourlyRate !== null && (!Number.isFinite(hourlyRate) || hourlyRate < 0)) return { error: "The hourly fee must be a number, 0 or more." };
  const rateCurrency = String(input.rateCurrency || "PKR").trim().toUpperCase();
  if (!teacherCurrencies.includes(rateCurrency)) return { error: "Choose a currency from the list." };
  const flag = (value) => value === true || value === "true" || value === "on";
  return {
    profile: {
      headline: text(input.headline), bio: longText(input.bio),
      city: text(input.city), area: text(input.area), timezone: text(input.timezone),
      subjects: list(input.subjects), grades: list(input.grades), boards: list(input.boards),
      languages: list(input.languages), modes,
      offersTrial: flag(input.offersTrial),
      education, experience, certifications, skills: list(input.skills),
      achievements: list(Array.isArray(input.achievements) ? input.achievements : String(input.achievements ?? "").split("\n")),
      portfolioUrl, introVideoUrl, availability, availabilityNote: text(input.availabilityNote),
      hourlyRate: hourlyRate === null ? null : Math.round(hourlyRate * 100) / 100,
      rateCurrency,
      showRate: input.showRate === undefined ? true : flag(input.showRate),
    },
  };
}

// The checklist and score the teacher sees.
function teacherProfileCompleteness(profile = {}, { hasPhoto = false } = {}) {
  const items = [
    { key: "headline", label: "Add a headline", done: Boolean(profile.headline) },
    { key: "bio", label: "Write about yourself", done: Boolean(profile.bio) },
    { key: "subjects", label: "Choose the subjects you teach", done: (profile.subjects || []).length > 0 },
    { key: "grades", label: "Choose the grades or levels you teach", done: (profile.grades || []).length > 0 },
    { key: "languages", label: "Add your teaching languages", done: (profile.languages || []).length > 0 },
    { key: "modes", label: "Choose how you teach (online, home, centre)", done: (profile.modes || []).length > 0 },
    { key: "location", label: "Add your city (for home or centre classes)",
      done: Boolean(profile.city) || ((profile.modes || []).length > 0 && (profile.modes || []).every((mode) => mode === "online")) },
    { key: "background", label: "Add at least one education or experience entry",
      done: (profile.education || []).length > 0 || (profile.experience || []).length > 0 },
    { key: "photo", label: "Upload a profile photo (My profile)", done: hasPhoto },
    { key: "boards", label: "Add the boards or curricula you know", done: (profile.boards || []).length > 0 },
    { key: "skills", label: "List your teaching skills", done: (profile.skills || []).length > 0 },
    { key: "availability", label: "Add your weekly availability", done: (profile.availability || []).length > 0 },
    { key: "rate", label: "Set your hourly fee", done: profile.hourlyRate !== null && profile.hourlyRate !== undefined },
    { key: "certifications", label: "Add certifications or achievements",
      done: (profile.certifications || []).length > 0 || (profile.achievements || []).length > 0 },
  ];
  const done = items.filter((item) => item.done).length;
  return {
    percent: Math.round((done / items.length) * 100),
    canPublish: true, // Any profile can be published, whatever its score.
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
