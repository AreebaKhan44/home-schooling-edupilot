function normalizeConnectionMessage(value) {
  if (value === undefined || value === null || value === "") return "";
  if (typeof value !== "string") return null;
  const message = value.trim();
  return message.length <= 1000 ? message : null;
}

function normalizeDemoClassRequest(input, now = Date.now()) {
  if (!input || typeof input !== "object" || Array.isArray(input)) return null;
  const subject = typeof input.subject === "string" ? input.subject.trim() : "";
  const preferredAt = typeof input.preferredAt === "string" ? input.preferredAt.trim() : "";
  const note = typeof input.note === "string" ? input.note.trim() : "";
  const preferredDate = new Date(preferredAt);
  if (!subject || subject.length > 80 || !preferredAt || Number.isNaN(preferredDate.getTime())
      || preferredDate.getTime() <= now || preferredDate.getTime() > now + 90 * 24 * 60 * 60 * 1000
      || note.length > 1000) return null;
  return { subject, preferredAt: preferredDate.toISOString(), note };
}

function normalizeDemoClassDecision(input, now = Date.now()) {
  if (!input || typeof input !== "object" || Array.isArray(input)
      || !["accepted", "declined"].includes(input.status)) return null;
  const teacherNote = typeof input.teacherNote === "string" ? input.teacherNote.trim() : "";
  if (teacherNote.length > 1000) return null;
  if (input.status === "declined") return { status: input.status, teacherNote };
  const scheduledAt = typeof input.scheduledAt === "string" ? input.scheduledAt.trim() : "";
  const scheduledDate = new Date(scheduledAt);
  const durationMinutes = Number(input.durationMinutes ?? 30);
  if (!scheduledAt || Number.isNaN(scheduledDate.getTime())
      || scheduledDate.getTime() <= now || scheduledDate.getTime() > now + 366 * 24 * 60 * 60 * 1000
      || !Number.isInteger(durationMinutes) || durationMinutes < 15 || durationMinutes > 60) return null;
  return {
    status: input.status,
    teacherNote,
    scheduledAt: scheduledDate.toISOString(),
    durationMinutes,
  };
}

module.exports = {
  normalizeConnectionMessage,
  normalizeDemoClassDecision,
  normalizeDemoClassRequest,
};
