"use strict";

// Exam pathways (Parent portal → Family → Exam pathways, route #home-exams).
//  - A parent records the outside exams each linked child is preparing for: board, country,
//    subjects, eligibility, official source, registration deadline and exam date.
//  - The child sees their pathways read-only in Student → My subjects.
//  - Parents get a reminder 14 days and 3 days before a registration deadline (until registered).
const { normalizeExamPathway, pathwayChecklist, reminderStage, deadlineText, eligibilityLabels, registrationLabels } = require("./exam-pathways");

const KARACHI = "Asia/Karachi";

const examPathwaySchemaSql = `
  CREATE TABLE IF NOT EXISTS home_exam_pathways (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id INTEGER NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    learner_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    exam_name TEXT NOT NULL CHECK (length(exam_name) BETWEEN 2 AND 160),
    board TEXT NOT NULL CHECK (length(board) BETWEEN 2 AND 160),
    jurisdiction TEXT NOT NULL CHECK (length(jurisdiction) BETWEEN 2 AND 120),
    subjects TEXT[] NOT NULL DEFAULT '{}',
    eligibility TEXT NOT NULL DEFAULT 'not_checked' CHECK (eligibility IN ('not_checked','contacted','confirmed')),
    registration_status TEXT NOT NULL DEFAULT 'not_started' CHECK (registration_status IN ('not_started','in_progress','registered')),
    source TEXT NOT NULL DEFAULT '' CHECK (length(source) <= 300),
    last_checked DATE,
    registration_deadline DATE,
    exam_date DATE,
    notes TEXT NOT NULL DEFAULT '' CHECK (length(notes) <= 2000),
    reminded_14_at TIMESTAMPTZ,
    reminded_3_at TIMESTAMPTZ,
    created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
    updated_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );
  CREATE INDEX IF NOT EXISTS idx_home_exam_pathways_learner ON home_exam_pathways(learner_id, created_at DESC);
  CREATE INDEX IF NOT EXISTS idx_home_exam_pathways_deadline ON home_exam_pathways(registration_deadline)
    WHERE registration_deadline IS NOT NULL AND registration_status <> 'registered';
`;

async function setupExamPathways(pool) {
  await pool.query(examPathwaySchemaSql);
}

const day = (value) => (value ? (value instanceof Date
  ? `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, "0")}-${String(value.getDate()).padStart(2, "0")}`
  : String(value).slice(0, 10)) : null);

async function todayInPakistan(db) {
  return (await db.query(`SELECT (NOW() AT TIME ZONE '${KARACHI}')::date::text AS day`)).rows[0].day;
}

function pathwayView(row, { forChild = false } = {}) {
  const pathway = {
    id: row.id,
    learnerId: row.learner_id,
    examName: row.exam_name,
    board: row.board,
    jurisdiction: row.jurisdiction,
    subjects: row.subjects || [],
    eligibility: row.eligibility,
    eligibilityLabel: eligibilityLabels[row.eligibility],
    registrationStatus: row.registration_status,
    registrationLabel: registrationLabels[row.registration_status],
    source: row.source,
    lastChecked: day(row.last_checked),
    registrationDeadline: day(row.registration_deadline),
    examDate: day(row.exam_date),
    updatedAt: row.updated_at,
    updatedBy: row.updated_by_name || "",
  };
  pathway.checklist = pathwayChecklist(pathway);
  if (!forChild) pathway.notes = row.notes;
  return pathway;
}

const pathwaySelect = `SELECT p.*,ub.name updated_by_name FROM home_exam_pathways p LEFT JOIN users ub ON ub.id=p.updated_by`;

async function guardiansOf(db, learnerId) {
  return (await db.query(
    "SELECT guardian_id FROM family_links WHERE learner_id=$1 AND revoked_at IS NULL",
    [learnerId],
  )).rows.map((row) => row.guardian_id);
}

async function notifyUser(db, broadcast, userId, title, body) {
  const row = (await db.query(
    "INSERT INTO notifications(user_id,title,body) VALUES ($1,$2,$3) RETURNING id,user_id,title,body,read_at,created_at",
    [userId, title.slice(0, 160), body.slice(0, 600)],
  )).rows[0];
  broadcast({ type: "notification", userId, notification: row });
}

// Sends the 14-day and 3-day registration reminders that are due. Safe to run often:
// each reminder is claimed with a conditional update, so it is sent once.
async function sendExamPathwayReminders(pool, broadcast) {
  const today = await todayInPakistan(pool);
  const rows = (await pool.query(
    `SELECT p.*,u.name learner_name FROM home_exam_pathways p JOIN users u ON u.id=p.learner_id
     WHERE p.registration_deadline IS NOT NULL AND p.registration_status<>'registered'
       AND p.registration_deadline BETWEEN $1::date AND $1::date + 14
       AND (p.reminded_14_at IS NULL OR p.reminded_3_at IS NULL)`,
    [today],
  )).rows;
  let sent = 0;
  for (const row of rows) {
    const pathway = { ...pathwayView(row), reminded14: Boolean(row.reminded_14_at), reminded3: Boolean(row.reminded_3_at) };
    const due = reminderStage(pathway, today);
    if (!due) continue;
    const claimed = due.stage === 3
      ? await pool.query("UPDATE home_exam_pathways SET reminded_3_at=NOW(),reminded_14_at=COALESCE(reminded_14_at,NOW()) WHERE id=$1 AND reminded_3_at IS NULL RETURNING id", [row.id])
      : await pool.query("UPDATE home_exam_pathways SET reminded_14_at=NOW() WHERE id=$1 AND reminded_14_at IS NULL RETURNING id", [row.id]);
    if (!claimed.rowCount) continue;
    const closes = new Date(`${pathway.registrationDeadline}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
    const body = `Registration for ${row.learner_name}'s ${pathway.examName} (${pathway.board}) closes ${deadlineText(due.days)}, on ${closes}. Open Exam pathways to update it.`;
    for (const guardianId of await guardiansOf(pool, row.learner_id)) {
      await notifyUser(pool, broadcast, guardianId, "Exam registration deadline", body);
      broadcast({ type: "teach-updated", userId: guardianId });
    }
    sent += 1;
  }
  return sent;
}

// Runs the reminders shortly after start-up, then every hour.
function startExamPathwayReminders(pool, broadcast) {
  const run = () => sendExamPathwayReminders(pool, broadcast)
    .catch((error) => console.error("[exam pathways] reminders failed:", error.message));
  setTimeout(run, 15000).unref?.();
  setInterval(run, 60 * 60 * 1000).unref?.();
}

function registerExamPathwayRoutes(app, { pool, authenticate, requireRole, audit, broadcast }) {
  const parentOnly = [authenticate, requireRole("parent")];
  const bad = (res, error, status = 400) => res.status(status).json({ error });
  const noStore = (res) => res.set("Cache-Control", "no-store");

  // A child this parent is linked to, or null.
  async function linkedLearner(req, raw) {
    const id = Number(raw);
    if (!Number.isSafeInteger(id) || id < 1) return null;
    const row = (await pool.query(
      `SELECT u.id,u.name,fa.profile->'academicProfile' academic
       FROM family_links f JOIN users u ON u.id=f.learner_id
       LEFT JOIN family_account_applications fa ON fa.user_id=u.id AND fa.role='student'
       WHERE f.guardian_id=$1 AND f.learner_id=$2 AND f.revoked_at IS NULL AND u.role='student' AND u.is_demo=false`,
      [req.user.id, id],
    )).rows[0];
    if (!row) return null;
    const subjects = (Array.isArray(row.academic?.subjects) ? row.academic.subjects : [])
      .map((item) => (typeof item === "string" ? item : item?.name || "")).filter(Boolean);
    return { id: row.id, name: row.name, grade: row.academic?.grade || "", board: row.academic?.board || "", subjects };
  }

  async function ownPathway(req, id) {
    if (!/^[0-9a-f-]{36}$/i.test(String(id))) return null;
    const row = (await pool.query(`${pathwaySelect} WHERE p.id=$1 AND p.tenant_id=$2`, [id, req.user.tenant_id])).rows[0];
    if (!row) return null;
    const learner = await linkedLearner(req, row.learner_id);
    return learner ? { row, learner } : null;
  }

  async function changed(learnerId) {
    for (const userId of new Set([learnerId, ...await guardiansOf(pool, learnerId)])) broadcast({ type: "teach-updated", userId });
  }

  app.get("/api/teach/exam-pathways", ...parentOnly, async (req, res) => {
    const learner = await linkedLearner(req, req.query.learnerId);
    if (!learner) return bad(res, "Choose one of your linked children.", 404);
    const rows = (await pool.query(
      `${pathwaySelect} WHERE p.learner_id=$1 AND p.tenant_id=$2 ORDER BY p.exam_date NULLS LAST,p.created_at`,
      [learner.id, req.user.tenant_id],
    )).rows;
    noStore(res);
    res.json({ learner, today: await todayInPakistan(pool), pathways: rows.map((row) => pathwayView(row)), eligibilityLabels, registrationLabels });
  });

  app.post("/api/teach/exam-pathways", ...parentOnly, async (req, res) => {
    const learner = await linkedLearner(req, req.body?.learnerId);
    if (!learner) return bad(res, "Choose one of your linked children.", 404);
    const { value, error } = normalizeExamPathway(req.body, { today: await todayInPakistan(pool) });
    if (error) return bad(res, error);
    const count = (await pool.query("SELECT COUNT(*)::int n FROM home_exam_pathways WHERE learner_id=$1", [learner.id])).rows[0].n;
    if (count >= 30) return bad(res, "A child can have up to 30 exam pathways. Delete one you no longer need.");
    const id = (await pool.query(
      `INSERT INTO home_exam_pathways(tenant_id,learner_id,exam_name,board,jurisdiction,subjects,eligibility,registration_status,source,
         last_checked,registration_deadline,exam_date,notes,created_by,updated_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$14) RETURNING id`,
      [req.user.tenant_id, learner.id, value.examName, value.board, value.jurisdiction, value.subjects, value.eligibility, value.registrationStatus,
        value.source, value.lastChecked, value.registrationDeadline, value.examDate, value.notes, req.user.id],
    )).rows[0].id;
    await audit(req, "home_teaching.exam_pathway.create", "home_exam_pathway", id, { learnerId: learner.id });
    await changed(learner.id);
    const row = (await pool.query(`${pathwaySelect} WHERE p.id=$1`, [id])).rows[0];
    res.status(201).json({ message: "Exam pathway saved.", pathway: pathwayView(row) });
  });

  app.patch("/api/teach/exam-pathways/:id", ...parentOnly, async (req, res) => {
    const found = await ownPathway(req, req.params.id);
    if (!found) return bad(res, "Exam pathway not found.", 404);
    const { value, error } = normalizeExamPathway(req.body, { today: await todayInPakistan(pool) });
    if (error) return bad(res, error);
    // A new deadline gets its own reminders.
    const deadlineChanged = (day(found.row.registration_deadline) || null) !== value.registrationDeadline;
    await pool.query(
      `UPDATE home_exam_pathways SET exam_name=$2,board=$3,jurisdiction=$4,subjects=$5,eligibility=$6,registration_status=$7,source=$8,
         last_checked=$9,registration_deadline=$10,exam_date=$11,notes=$12,updated_by=$13,updated_at=NOW()
         ${deadlineChanged ? ",reminded_14_at=NULL,reminded_3_at=NULL" : ""}
       WHERE id=$1`,
      [found.row.id, value.examName, value.board, value.jurisdiction, value.subjects, value.eligibility, value.registrationStatus,
        value.source, value.lastChecked, value.registrationDeadline, value.examDate, value.notes, req.user.id],
    );
    await audit(req, "home_teaching.exam_pathway.update", "home_exam_pathway", found.row.id, { learnerId: found.learner.id });
    await changed(found.learner.id);
    const row = (await pool.query(`${pathwaySelect} WHERE p.id=$1`, [found.row.id])).rows[0];
    res.json({ message: "Exam pathway saved.", pathway: pathwayView(row) });
  });

  app.delete("/api/teach/exam-pathways/:id", ...parentOnly, async (req, res) => {
    const found = await ownPathway(req, req.params.id);
    if (!found) return bad(res, "Exam pathway not found.", 404);
    await pool.query("DELETE FROM home_exam_pathways WHERE id=$1", [found.row.id]);
    await audit(req, "home_teaching.exam_pathway.delete", "home_exam_pathway", found.row.id, { learnerId: found.learner.id });
    await changed(found.learner.id);
    res.json({ message: "Exam pathway deleted." });
  });

  // The child's own pathways, read-only and without the parent's notes.
  app.get("/api/teach/my-exam-pathways", authenticate, requireRole("student"), async (req, res) => {
    const rows = (await pool.query(
      `${pathwaySelect} WHERE p.learner_id=$1 AND p.tenant_id=$2 ORDER BY p.exam_date NULLS LAST,p.created_at`,
      [req.user.id, req.user.tenant_id],
    )).rows;
    noStore(res);
    res.json({ pathways: rows.map((row) => pathwayView(row, { forChild: true })) });
  });
}

module.exports = { registerExamPathwayRoutes, setupExamPathways, sendExamPathwayReminders, startExamPathwayReminders };
