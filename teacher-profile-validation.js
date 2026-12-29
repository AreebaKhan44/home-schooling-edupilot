// Teacher / tutor public profile: what a teacher can save, and its completeness
// score. Every field is optional and has no length or count limit; a missing
// field only lowers the score. Saving is never refused: a value that can't be
// used (such as a link that isn't a web address) is left out.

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

// Only web links are kept, because families click them. "example.com/me" gets https://.
function webUrl(value) {
  const raw = String(value ?? "").trim();
  const full = /^https?:\/\//i.test(raw) ? raw : /^[^\s:/@]+\.[^\s:/@]+(:\d+)?([/?#]|$)/.test(raw) ? `https://${raw}` : "";
  try {
    return full ? new URL(full).toString() : "";
  } catch {
    return "";
  }
}

function month(value) {
  const raw = String(value ?? "").trim();
  return /^\d{4}-(0[1-9]|1[0-2])$/.test(raw) ? raw : "";
}

// Cleans each row and leaves out the empty ones.
function rows(value, normalizeRow) {
  return (Array.isArray(value) ? value : [])
    .filter((row) => row && typeof row === "object" && !Array.isArray(row))
    .map(normalizeRow)
    .filter((row) => Object.values(row).some((field) => field !== "" && field !== false));
}

function normalizeEducation(row) {
  return { degree: text(row.degree), field: text(row.field), institution: text(row.institution), year: text(row.year) };
}

function normalizeExperience(row) {
  const current = row.current === true || row.current === "true" || row.current === "on";
  return {
    role: text(row.role), organization: text(row.organization), from: month(row.from), to: current ? "" : month(row.to),
    current, description: longText(row.description),
  };
}

function normalizeCertification(row) {
  return { name: text(row.name), issuer: text(row.issuer), year: text(row.year) };
}

// A slot without a day or a time says nothing, so it is left out.
function normalizeSlot(row) {
  const day = String(row.day ?? "").trim();
  const from = String(row.from ?? "").trim();
  const to = String(row.to ?? "").trim();
  const time = /^([01]\d|2[0-3]):[0-5]\d$/;
  return teacherDays.includes(day) && time.test(from) && time.test(to) ? { day, from, to } : { day: "", from: "", to: "" };
}

// Returns { profile }, or { error } only when no profile was sent at all.
function normalizeTeacherPublicProfile(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) return { error: "Send the profile as an object." };
  const rateRaw = String(input.hourlyRate ?? "").trim();
  const rate = Number(rateRaw);
  const hourlyRate = rateRaw !== "" && Number.isFinite(rate) && rate >= 0 ? rate : null;
  const currency = String(input.rateCurrency || "").trim().toUpperCase();
  const flag = (value) => value === true || value === "true" || value === "on";
  return {
    profile: {
      headline: text(input.headline), bio: longText(input.bio),
      city: text(input.city), area: text(input.area), timezone: text(input.timezone),
      subjects: list(input.subjects), grades: list(input.grades), boards: list(input.boards),
      languages: list(input.languages), modes: list(input.modes).filter((mode) => teacherModes.includes(mode)),
      offersTrial: flag(input.offersTrial),
      education: rows(input.education, normalizeEducation),
      experience: rows(input.experience, normalizeExperience),
      certifications: rows(input.certifications, normalizeCertification),
      skills: list(input.skills),
      achievements: list(Array.isArray(input.achievements) ? input.achievements : String(input.achievements ?? "").split("\n")),
      portfolioUrl: webUrl(input.portfolioUrl), introVideoUrl: webUrl(input.introVideoUrl),
      availability: rows(input.availability, normalizeSlot), availabilityNote: text(input.availabilityNote),
      hourlyRate: hourlyRate === null ? null : Math.round(hourlyRate * 100) / 100,
      rateCurrency: teacherCurrencies.includes(currency) ? currency : "PKR",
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
