// Ranks published teachers for one learner and explains why. Pure functions,
// so the ranking can be tested and tuned without a database.

const { normalizeGradeCode, gradeLabel, boardSlugFor } = require("./curriculum-library");
const { sameSubject } = require("./search-text");

const norm = (value) => String(value ?? "").trim().toLowerCase();

// "5", "Class 5", "Grade 5", "5th" → "class 5"; "Kindergarten" → "kg";
// "O Level" stays "o level".
function gradeKey(value) {
  const code = normalizeGradeCode(value);
  return code ? norm(gradeLabel(code)) : norm(value);
}

function learnerContext(learner = {}, family = {}) {
  const academic = learner.academicProfile || {};
  const subjects = Array.isArray(academic.subjects)
    ? academic.subjects
    : String(academic.subjects || "").split(",");
  return {
    grade: gradeKey(academic.grade || learner.gradeLevel || ""),
    board: norm(academic.board),
    subjects: subjects.map(norm).filter(Boolean),
    city: norm(learner.city || family.city),
    language: norm(learner.preferredLanguage || family.preferredLanguage),
  };
}

// Board names are written in different ways ("BSEK (Karachi Board)",
// "Sindh (STBB / BSEK)"), so library boards match on their slug and others
// on the first word.
function boardMatches(teacherBoard, learnerBoard) {
  const a = norm(teacherBoard);
  const b = norm(learnerBoard);
  if (!a || !b) return false;
  const slugA = boardSlugFor(a);
  const slugB = boardSlugFor(b);
  if (slugA || slugB) return slugA === slugB;
  return a === b || a.split(/[\s(]/)[0] === b.split(/[\s(]/)[0];
}

// Returns { score, reasons } for one teacher profile.
function scoreTeacher(profile = {}, context = {}, extras = {}) {
  let score = 0;
  const reasons = [];
  const teacherSubjects = (profile.subjects || []).map(norm);
  const matchedSubjects = (profile.subjects || []).filter((subject) => context.subjects?.some((item) => sameSubject(item, subject)));
  if (matchedSubjects.length) {
    score += 30 + Math.min(matchedSubjects.length - 1, 3) * 5;
    reasons.push(`Teaches ${matchedSubjects.slice(0, 3).join(", ")}`);
  }
  if (context.grade && (profile.grades || []).some((grade) => gradeKey(grade) === context.grade)) {
    score += 25;
    const label = (profile.grades || []).find((grade) => gradeKey(grade) === context.grade);
    reasons.push(`Teaches ${label}`);
  }
  if (context.board) {
    const board = (profile.boards || []).find((item) => boardMatches(item, context.board));
    if (board) {
      score += 15;
      reasons.push(`Knows ${board}`);
    }
  }
  if (context.language) {
    const language = (profile.languages || []).find((item) => norm(item) === context.language);
    if (language) {
      score += 10;
      reasons.push(`Teaches in ${language}`);
    }
  }
  const modes = profile.modes || [];
  if (context.city && norm(profile.city) === context.city && modes.some((mode) => mode !== "online")) {
    score += 12;
    reasons.push(`Home or centre classes in ${profile.city}`);
  } else if (modes.includes("online")) {
    score += 5;
    reasons.push("Teaches online");
  }
  const rating = Number(extras.ratingAverage || 0);
  const ratingCount = Number(extras.ratingCount || 0);
  if (ratingCount) {
    score += Math.round(rating * 2);
    if (rating >= 4) reasons.push(`Rated ${rating.toFixed(1)} by ${ratingCount} ${ratingCount === 1 ? "family" : "families"}`);
  }
  const years = Number(extras.experienceYears || 0);
  score += Math.min(years, 10);
  if (years >= 5) reasons.push(`${years}+ years' experience`);
  if (profile.offersTrial) {
    score += 3;
    reasons.push("Free trial class");
  }
  // A teacher who matches nothing about the learner still appears, lower down.
  if (!matchedSubjects.length && teacherSubjects.length && !context.subjects?.length) score += 5;
  return { score, reasons };
}

module.exports = { gradeKey, learnerContext, boardMatches, scoreTeacher };
