"use strict";

// Exam pathways (Parent portal → Family → Exam pathways): checks and calculations.
// A pathway is a parent's record of an outside exam a child is preparing for (board, eligibility,
// registration). EduPilot does not verify any of it; it is the parent's own record.

const eligibilityLabels = {
  not_checked: "Not checked yet",
  contacted: "Contacted the provider",
  confirmed: "Provider confirmed",
};

const registrationLabels = {
  not_started: "Not started",
  in_progress: "In progress",
  registered: "Registered",
};

const MAX_SUBJECTS = 15;

function cleanLine(value, max) {
  return String(value ?? "").replace(/\s+/g, " ").trim().slice(0, max + 1);
}

// "YYYY-MM-DD" → the same string when it is a real date, "" when empty, null when invalid.
function dayValue(value) {
  const text = String(value ?? "").trim();
  if (!text) return "";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return null;
  const [year, month, date] = text.split("-").map(Number);
  const parsed = new Date(Date.UTC(year, month - 1, date));
  return parsed.getUTCFullYear() === year && parsed.getUTCMonth() === month - 1 && parsed.getUTCDate() === date ? text : null;
}

function daysBetween(from, to) {
  const toUtc = (day) => {
    const [year, month, date] = day.split("-").map(Number);
    return Date.UTC(year, month - 1, date);
  };
  return Math.round((toUtc(to) - toUtc(from)) / 86400000);
}

function subjectList(raw) {
  const items = Array.isArray(raw) ? raw : String(raw ?? "").split(",");
  const seen = new Set();
  const subjects = [];
  for (const item of items) {
    const name = cleanLine(item, 80);
    if (!name) continue;
    if (name.length > 80) return { error: "Each subject can be up to 80 characters." };
    const key = name.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    subjects.push(name);
  }
  if (subjects.length > MAX_SUBJECTS) return { error: `Choose up to ${MAX_SUBJECTS} subjects.` };
  return { subjects };
}

// Checks a pathway from the form. `today` is "YYYY-MM-DD" (Pakistan time).
function normalizeExamPathway(body = {}, { today } = {}) {
  const examName = cleanLine(body.examName, 160);
  if (examName.length < 2 || examName.length > 160) return { error: "Write the exam or qualification (2 to 160 characters)." };
  const board = cleanLine(body.board, 160);
  if (board.length < 2 || board.length > 160) return { error: "Write the exam board or provider (2 to 160 characters)." };
  const jurisdiction = cleanLine(body.jurisdiction, 120);
  if (jurisdiction.length < 2 || jurisdiction.length > 120) return { error: "Write the country or region (2 to 120 characters)." };
  const list = subjectList(body.subjects);
  if (list.error) return { error: list.error };
  const eligibility = body.eligibility || "not_checked";
  if (!eligibilityLabels[eligibility]) return { error: "Choose the eligibility status." };
  const registrationStatus = body.registrationStatus || "not_started";
  if (!registrationLabels[registrationStatus]) return { error: "Choose the registration status." };
  const source = cleanLine(body.source, 300);
  if (source.length > 300) return { error: "The official source or contact can be up to 300 characters." };
  const lastChecked = dayValue(body.lastChecked);
  if (lastChecked === null) return { error: "Choose a valid \"last checked\" date." };
  if (lastChecked && today && lastChecked > today) return { error: "The \"last checked\" date can't be in the future." };
  const registrationDeadline = dayValue(body.registrationDeadline);
  if (registrationDeadline === null) return { error: "Choose a valid registration deadline." };
  const examDate = dayValue(body.examDate);
  if (examDate === null) return { error: "Choose a valid exam date." };
  if (registrationDeadline && examDate && registrationDeadline > examDate) {
    return { error: "The registration deadline must be on or before the exam date." };
  }
  const notes = String(body.notes ?? "").trim();
  if (notes.length > 2000) return { error: "Notes can be up to 2000 characters." };
  return {
    value: {
      examName, board, jurisdiction, subjects: list.subjects, eligibility, registrationStatus, source,
      lastChecked: lastChecked || null, registrationDeadline: registrationDeadline || null, examDate: examDate || null, notes,
    },
  };
}

// What the parent has recorded so far; nothing here is verified by EduPilot.
function pathwayChecklist(pathway) {
  return [
    { key: "board", label: "Exam board and country recorded", done: Boolean(pathway.board && pathway.jurisdiction) },
    { key: "eligibility", label: "Private-candidate eligibility confirmed with the provider", done: pathway.eligibility === "confirmed" },
    { key: "source", label: "Official source and the date you checked it", done: Boolean(pathway.source && pathway.lastChecked) },
    { key: "dates", label: "Registration deadline and exam date recorded", done: Boolean(pathway.registrationDeadline && pathway.examDate) },
    { key: "registered", label: "Registration done", done: pathway.registrationStatus === "registered" },
  ];
}

// Which deadline reminder is due today, if any: 14 days before, then 3 days before.
function reminderStage(pathway, today) {
  if (!pathway.registrationDeadline || pathway.registrationStatus === "registered") return null;
  const days = daysBetween(today, pathway.registrationDeadline);
  if (days < 0) return null;
  if (days <= 3) return pathway.reminded3 ? null : { stage: 3, days };
  if (days <= 14) return pathway.reminded14 ? null : { stage: 14, days };
  return null;
}

function deadlineText(days) {
  if (days === 0) return "today";
  if (days === 1) return "tomorrow";
  return `in ${days} days`;
}

module.exports = {
  eligibilityLabels, registrationLabels, normalizeExamPathway, pathwayChecklist, reminderStage, deadlineText, daysBetween, dayValue,
};
