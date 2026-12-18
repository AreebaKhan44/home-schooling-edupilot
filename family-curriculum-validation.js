function normalizeFamilyCurriculumSelection(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) return null;
  const board = typeof input.board === "string" ? input.board.trim() : "";
  const curriculum = typeof input.curriculum === "string" ? input.curriculum.trim() : "";
  const grade = typeof input.grade === "string" ? input.grade.trim() : "";
  const academicYear = typeof input.academicYear === "string" ? input.academicYear.trim() : "";
  const subjectsInput = Array.isArray(input.subjects)
    ? input.subjects
    : typeof input.subjects === "string" ? input.subjects.split(/[,\n]/) : [];
  const subjects = [...new Set(subjectsInput.map((subject) =>
    typeof subject === "string" ? subject.trim() : "",
  ).filter(Boolean))];
  if (!board || board.length > 120 || !curriculum || curriculum.length > 120
      || !grade || grade.length > 60 || academicYear.length > 20
      || !subjects.length || subjects.length > 50
      || subjects.some((subject) => subject.length > 80)) return null;
  return { board, curriculum, grade, academicYear, subjects };
}

function normalizeStudyPlanItem(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) return null;
  const title = typeof input.title === "string" ? input.title.trim() : "";
  const subject = typeof input.subject === "string" ? input.subject.trim() : "";
  const topic = typeof input.topic === "string" ? input.topic.trim() : "";
  const studyDate = typeof input.studyDate === "string" ? input.studyDate.trim() : "";
  const notes = typeof input.notes === "string" ? input.notes.trim() : "";
  const durationMinutes = Number(input.durationMinutes);
  const status = input.status === undefined ? "planned" : input.status;
  if (!title || title.length > 160 || !subject || subject.length > 80
      || !topic || topic.length > 240 || !studyDate
      || !/^\d{4}-\d{2}-\d{2}$/.test(studyDate)
      || !Number.isInteger(durationMinutes) || durationMinutes < 5 || durationMinutes > 600
      || notes.length > 2000 || !["planned", "in_progress", "completed"].includes(status)) return null;
  const [year, month, day] = studyDate.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return null;
  return { title, subject, topic, studyDate, durationMinutes, notes, status };
}

module.exports = { normalizeFamilyCurriculumSelection, normalizeStudyPlanItem };
