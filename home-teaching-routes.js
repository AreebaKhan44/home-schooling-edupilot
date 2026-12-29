"use strict";

// Teach my children (parent as teacher), Parent portal → Teach.
//  - Home-school profile and permissions for each linked child (permissions are enforced
//    by server.js through homePermissionAllows()).
//  - Learning plan per term: goals per subject, linked to library chapters, lesson plans
//    and My materials; a suggested weekly pace. Each subject is planned by whoever teaches it:
//    the parent, or the connected teacher the parent chose for that subject.
//  - Teaching log: lessons done or skipped (with time spent) and other activities.
//  - Assigned work through Schoolwork (the parent's own "Home teaching" course).
//  - Portfolio, starting checks, reports, the Today screen and help requests.
// Everything is for the parent's own linked children only.
const crypto = require("crypto");
const {
  isUuid, dayValue, addDaysTo, daysBetween, mondayOf, normalizeProfile, permissionColumns, permissionLabels,
  normalizePermissionChange, normalizePlan, normalizeGoal, suggestPace, normalizeLog, normalizeWork,
  normalizePortfolio, levelFromPercent, normalizeOfflineCheck, pickQuestions, normalizeHelp, helpTopics,
  reportPeriods, reportRange, setTeacherSubjects, teacherSubjectChanges,
} = require("./home-teaching");
const { markPractice, practiceForLearner } = require("./curriculum-learning");
const { subjectKey: librarySubjectKey } = require("./curriculum-library");
const { dayOff, daysOffBetween } = require("./academic-year");
const { loadCalendar, todayInPakistan } = require("./academic-year-routes");

const homeTeachingSchemaSql = `
  CREATE TABLE IF NOT EXISTS home_school_profiles (
    learner_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    tenant_id INTEGER NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    teaching_on BOOLEAN NOT NULL DEFAULT false,
    start_date DATE,
    school_days TEXT[] NOT NULL DEFAULT '{}',
    hours_per_day NUMERIC(3,1),
    subject_levels JSONB NOT NULL DEFAULT '[]'::jsonb,
    learning_style TEXT NOT NULL DEFAULT '',
    needs TEXT NOT NULL DEFAULT '',
    accommodations TEXT[] NOT NULL DEFAULT '{}',
    other_support TEXT NOT NULL DEFAULT '',
    subject_teachers JSONB NOT NULL DEFAULT '[]'::jsonb,
    updated_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );
  CREATE TABLE IF NOT EXISTS home_school_permissions (
    learner_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    tenant_id INTEGER NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    ai_tutor BOOLEAN NOT NULL DEFAULT true,
    teacher_messaging BOOLEAN NOT NULL DEFAULT true,
    live_recording BOOLEAN NOT NULL DEFAULT true,
    lesson_plans BOOLEAN NOT NULL DEFAULT true,
    updated_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );
  ALTER TABLE home_school_permissions ADD COLUMN IF NOT EXISTS lesson_plans BOOLEAN NOT NULL DEFAULT true;
  CREATE TABLE IF NOT EXISTS home_school_permission_events (
    id BIGSERIAL PRIMARY KEY,
    learner_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    permission TEXT NOT NULL,
    allowed BOOLEAN NOT NULL,
    changed_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );
  CREATE INDEX IF NOT EXISTS idx_home_permission_events ON home_school_permission_events(learner_id, created_at DESC);
  CREATE TABLE IF NOT EXISTS home_learning_plans (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id INTEGER NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    learner_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    title TEXT NOT NULL CHECK (length(title) BETWEEN 1 AND 120),
    start_date DATE NOT NULL,
    end_date DATE NOT NULL CHECK (end_date > start_date),
    status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','archived')),
    shared_with INTEGER[] NOT NULL DEFAULT '{}',
    created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );
  CREATE INDEX IF NOT EXISTS idx_home_plans_learner ON home_learning_plans(learner_id, start_date DESC);
  CREATE TABLE IF NOT EXISTS home_plan_goals (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    plan_id UUID NOT NULL REFERENCES home_learning_plans(id) ON DELETE CASCADE,
    subject_name TEXT NOT NULL CHECK (length(subject_name) BETWEEN 1 AND 120),
    subject_id UUID REFERENCES curriculum_subjects(id) ON DELETE SET NULL,
    chapter_id UUID REFERENCES curriculum_chapters(id) ON DELETE SET NULL,
    objective_ids UUID[] NOT NULL DEFAULT '{}',
    title TEXT NOT NULL CHECK (length(title) BETWEEN 1 AND 200),
    target_date DATE,
    status TEXT NOT NULL DEFAULT 'not_started' CHECK (status IN ('not_started','in_progress','achieved')),
    notes TEXT NOT NULL DEFAULT '',
    achieved_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );
  CREATE INDEX IF NOT EXISTS idx_home_goals_plan ON home_plan_goals(plan_id, target_date);
  ALTER TABLE home_plan_goals ADD COLUMN IF NOT EXISTS created_by INTEGER REFERENCES users(id) ON DELETE SET NULL;
  ALTER TABLE home_plan_goals ADD COLUMN IF NOT EXISTS updated_by INTEGER REFERENCES users(id) ON DELETE SET NULL;
  CREATE TABLE IF NOT EXISTS home_goal_links (
    goal_id UUID NOT NULL REFERENCES home_plan_goals(id) ON DELETE CASCADE,
    kind TEXT NOT NULL CHECK (kind IN ('lesson','material','work')),
    ref_id UUID NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (goal_id, kind, ref_id)
  );
  CREATE INDEX IF NOT EXISTS idx_home_goal_links_ref ON home_goal_links(kind, ref_id);
  CREATE TABLE IF NOT EXISTS home_plan_comments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    plan_id UUID NOT NULL REFERENCES home_learning_plans(id) ON DELETE CASCADE,
    author_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    body TEXT NOT NULL CHECK (length(body) BETWEEN 1 AND 1500),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );
  CREATE INDEX IF NOT EXISTS idx_home_plan_comments ON home_plan_comments(plan_id, created_at);
  CREATE TABLE IF NOT EXISTS home_teaching_log (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id INTEGER NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    learner_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    day DATE NOT NULL,
    subject_name TEXT NOT NULL,
    title TEXT NOT NULL,
    minutes INTEGER NOT NULL DEFAULT 0 CHECK (minutes BETWEEN 0 AND 600),
    status TEXT NOT NULL CHECK (status IN ('done','skipped')),
    plan_id UUID REFERENCES lesson_plans(id) ON DELETE SET NULL,
    goal_id UUID REFERENCES home_plan_goals(id) ON DELETE SET NULL,
    note TEXT NOT NULL DEFAULT '',
    logged_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );
  CREATE INDEX IF NOT EXISTS idx_home_log_learner ON home_teaching_log(learner_id, day);
  CREATE UNIQUE INDEX IF NOT EXISTS idx_home_log_plan ON home_teaching_log(plan_id, learner_id) WHERE plan_id IS NOT NULL;
  CREATE TABLE IF NOT EXISTS home_portfolio_entries (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id INTEGER NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    learner_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    title TEXT NOT NULL CHECK (length(title) BETWEEN 1 AND 160),
    subject_name TEXT NOT NULL DEFAULT '',
    goal_id UUID REFERENCES home_plan_goals(id) ON DELETE SET NULL,
    note TEXT NOT NULL DEFAULT '',
    entry_date DATE NOT NULL,
    material_ids UUID[] NOT NULL DEFAULT '{}',
    rating TEXT CHECK (rating IS NULL OR rating IN ('needs_work','good','excellent')),
    parent_comment TEXT NOT NULL DEFAULT '',
    created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );
  CREATE INDEX IF NOT EXISTS idx_home_portfolio_learner ON home_portfolio_entries(learner_id, entry_date DESC);
  CREATE TABLE IF NOT EXISTS home_starting_checks (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id INTEGER NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    learner_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    subject_name TEXT NOT NULL,
    subject_id UUID REFERENCES curriculum_subjects(id) ON DELETE SET NULL,
    mode TEXT NOT NULL CHECK (mode IN ('quiz','offline')),
    status TEXT NOT NULL CHECK (status IN ('waiting','done')),
    questions JSONB NOT NULL DEFAULT '[]'::jsonb,
    answers JSONB NOT NULL DEFAULT '{}'::jsonb,
    score INTEGER,
    total INTEGER,
    percent INTEGER,
    level TEXT CHECK (level IS NULL OR level IN ('below','at','above')),
    note TEXT NOT NULL DEFAULT '',
    checked_on DATE,
    created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    completed_at TIMESTAMPTZ
  );
  CREATE INDEX IF NOT EXISTS idx_home_checks_learner ON home_starting_checks(learner_id, created_at DESC);
  CREATE TABLE IF NOT EXISTS home_shared_reports (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    learner_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    teacher_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    period TEXT NOT NULL,
    snapshot JSONB NOT NULL,
    shared_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );
  CREATE INDEX IF NOT EXISTS idx_home_shared_reports_teacher ON home_shared_reports(teacher_id, created_at DESC);
  CREATE TABLE IF NOT EXISTS home_help_requests (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id INTEGER NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    guardian_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    learner_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    topic TEXT NOT NULL,
    details TEXT NOT NULL,
    target TEXT NOT NULL CHECK (target IN ('teacher','admin')),
    teacher_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    plan_id UUID REFERENCES home_learning_plans(id) ON DELETE SET NULL,
    report_id UUID REFERENCES home_shared_reports(id) ON DELETE SET NULL,
    status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','closed')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    closed_at TIMESTAMPTZ
  );
  CREATE INDEX IF NOT EXISTS idx_home_help_guardian ON home_help_requests(guardian_id, created_at DESC);
  CREATE TABLE IF NOT EXISTS home_help_replies (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    request_id UUID NOT NULL REFERENCES home_help_requests(id) ON DELETE CASCADE,
    author_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    body TEXT NOT NULL CHECK (length(body) BETWEEN 1 AND 2000),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );
  CREATE INDEX IF NOT EXISTS idx_home_help_replies ON home_help_replies(request_id, created_at);
  -- A parent's reason for a child's absence from a lesson or live class; the session then counts as excused.
  CREATE TABLE IF NOT EXISTS home_attendance_notes (
    learner_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    kind TEXT NOT NULL CHECK (kind IN ('lesson','live')),
    ref_id UUID NOT NULL,
    note TEXT NOT NULL CHECK (length(note) BETWEEN 3 AND 500),
    set_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (learner_id, kind, ref_id)
  );
`;

async function setupHomeTeaching(pool) {
  await pool.query(homeTeachingSchemaSql);
}

// The child's own value for a permission; no row means everything is allowed (as before the feature).
async function homePermissionAllows(pool, learnerId, key) {
  const column = permissionColumns[key];
  if (!column || !learnerId) return true;
  const row = (await pool.query(`SELECT ${column} allowed FROM home_school_permissions WHERE learner_id=$1`, [learnerId])).rows[0];
  return row ? row.allowed !== false : true;
}

const KARACHI = "Asia/Karachi";

function registerHomeTeachingRoutes(app, { pool, authenticate, requireRole, audit, broadcast }) {
  const parentOnly = [authenticate, requireRole("parent")];
  const bad = (res, error, status = 400) => res.status(status).json({ error });
  const noStore = (res) => res.set("Cache-Control", "no-store");

  async function notify(userId, title, body) {
    const row = (await pool.query(
      "INSERT INTO notifications(user_id,title,body) VALUES ($1,$2,$3) RETURNING id,user_id,title,body,read_at,created_at",
      [userId, title.slice(0, 160), body.slice(0, 600)],
    )).rows[0];
    broadcast({ type: "notification", userId, notification: row });
  }

  const changed = (userIds) => {
    for (const userId of new Set(userIds.filter(Boolean))) broadcast({ type: "teach-updated", userId });
  };

  async function today() {
    return (await pool.query(`SELECT (NOW() AT TIME ZONE '${KARACHI}')::date::text AS day`)).rows[0].day;
  }

  /* ---------- children ---------- */

  const subjectNames = (academic) => (Array.isArray(academic?.subjects) ? academic.subjects : [])
    .map((item) => (typeof item === "string" ? item : item?.name || "")).filter(Boolean);

  function learnerView(row) {
    const academic = row.academic || {};
    return {
      id: row.id, name: row.name, board: academic.board || "", grade: academic.grade || "", medium: academic.medium || "",
      subjectIds: (Array.isArray(academic.subjectIds) ? academic.subjectIds : []).filter(isUuid),
      subjects: subjectNames(academic),
      teachingOn: Boolean(row.teaching_on),
    };
  }

  async function myLearners(req) {
    return (await pool.query(
      `SELECT u.id,u.name,fa.profile->'academicProfile' academic,COALESCE(p.teaching_on,false) teaching_on
       FROM family_links f JOIN users u ON u.id=f.learner_id
       LEFT JOIN family_account_applications fa ON fa.user_id=u.id AND fa.role='student'
       LEFT JOIN home_school_profiles p ON p.learner_id=u.id
       WHERE f.guardian_id=$1 AND f.revoked_at IS NULL AND u.role='student' AND u.is_demo=false
       ORDER BY u.name`,
      [req.user.id],
    )).rows.map(learnerView);
  }

  // A linked child of this parent, or null.
  async function myLearner(req, raw) {
    const id = Number(raw);
    if (!Number.isSafeInteger(id) || id < 1) return null;
    return (await myLearners(req)).find((learner) => learner.id === id) || null;
  }

  async function connectedTeachers(learnerIds) {
    if (!learnerIds.length) return [];
    return (await pool.query(
      `SELECT DISTINCT c.learner_id,u.id,u.name FROM educator_connection_requests c JOIN users u ON u.id=c.teacher_id
       WHERE c.learner_id=ANY($1::int[]) AND c.status='accepted' AND u.is_active ORDER BY u.name`,
      [learnerIds],
    )).rows.map((row) => ({ learnerId: row.learner_id, id: row.id, name: row.name }));
  }

  async function teacherConnected(teacherId, learnerId) {
    return (await pool.query(
      "SELECT 1 FROM educator_connection_requests WHERE teacher_id=$1 AND learner_id=$2 AND status='accepted'",
      [teacherId, learnerId],
    )).rowCount > 0;
  }

  // The chapters of a subject in the child's medium (approved library content only).
  async function subjectChapters(subjectIds, medium) {
    const ids = subjectIds.filter(isUuid);
    if (!ids.length) return [];
    const subjects = (await pool.query("SELECT id,name FROM curriculum_subjects WHERE id=ANY($1::uuid[]) AND status='approved' ORDER BY sort_order,name", [ids])).rows;
    const books = (await pool.query(
      "SELECT id,subject_id,medium FROM curriculum_books WHERE subject_id=ANY($1::uuid[]) AND status='approved' ORDER BY array_position(ARRAY['English','Urdu','Sindhi',''],medium),title",
      [ids],
    )).rows;
    const chosen = subjects.map((subject) => {
      const own = books.filter((book) => book.subject_id === subject.id);
      return { subject, book: own.find((book) => book.medium === medium) || own.find((book) => book.medium === "") || own[0] || null };
    });
    const bookIds = chosen.map((item) => item.book?.id).filter(Boolean);
    const chapters = bookIds.length ? (await pool.query(
      "SELECT id,book_id,number,title FROM curriculum_chapters WHERE book_id=ANY($1::uuid[]) AND status='approved' ORDER BY number",
      [bookIds],
    )).rows : [];
    return chosen.map(({ subject, book }) => ({
      subjectId: subject.id, subjectName: subject.name,
      chapters: chapters.filter((chapter) => chapter.book_id === book?.id).map((chapter) => ({ id: chapter.id, number: chapter.number, title: chapter.title })),
    }));
  }

  /* ================= Phase 1: profile and permissions ================= */

  function profileView(row) {
    if (!row) {
      return {
        teachingOn: false, startDate: null, schoolDays: [], hoursPerDay: null, subjectLevels: [], learningStyle: "",
        needs: "", accommodations: [], otherSupport: "", subjectTeachers: [], saved: false, updatedAt: null,
      };
    }
    return {
      teachingOn: row.teaching_on, startDate: row.start_date ? String(row.start_date).slice(0, 10) : null,
      schoolDays: row.school_days, hoursPerDay: row.hours_per_day === null ? null : Number(row.hours_per_day),
      subjectLevels: row.subject_levels, learningStyle: row.learning_style, needs: row.needs, accommodations: row.accommodations,
      otherSupport: row.other_support, subjectTeachers: row.subject_teachers, saved: true, updatedAt: row.updated_at,
    };
  }

  async function permissionsFor(learnerId) {
    const [row, board, events] = await Promise.all([
      pool.query("SELECT ai_tutor,teacher_messaging,live_recording,lesson_plans,updated_at FROM home_school_permissions WHERE learner_id=$1", [learnerId]),
      pool.query("SELECT COALESCE(leaderboard_opt_in AND leaderboard_photo_opt_in,false) opted,COALESCE(leaderboard_display_name,'') display_name FROM student_reward_accounts WHERE user_id=$1", [learnerId]),
      pool.query(
        `SELECT e.permission,e.allowed,e.created_at,u.name changed_by FROM home_school_permission_events e
         LEFT JOIN users u ON u.id=e.changed_by WHERE e.learner_id=$1 ORDER BY e.created_at DESC LIMIT 50`,
        [learnerId],
      ),
    ]);
    const own = row.rows[0];
    return {
      values: {
        aiTutor: own ? own.ai_tutor : true,
        teacherMessaging: own ? own.teacher_messaging : true,
        liveRecording: own ? own.live_recording : true,
        lessonPlans: own ? own.lesson_plans : true,
        leaderboard: Boolean(board.rows[0]?.opted),
      },
      leaderboardName: board.rows[0]?.display_name || "",
      history: events.rows.map((event) => ({
        permission: event.permission, label: permissionLabels[event.permission] || event.permission,
        allowed: event.allowed, at: event.created_at, by: event.changed_by || "",
      })),
    };
  }

  app.get("/api/teach/learners", ...parentOnly, async (req, res) => {
    const learners = await myLearners(req);
    const ids = learners.map((learner) => learner.id);
    const [teachers, setup] = await Promise.all([
      connectedTeachers(ids),
      ids.length ? pool.query(
        `SELECT u.id,
           EXISTS (SELECT 1 FROM home_school_profiles p WHERE p.learner_id=u.id) profile,
           EXISTS (SELECT 1 FROM home_school_permissions p WHERE p.learner_id=u.id) permissions,
           EXISTS (SELECT 1 FROM home_starting_checks c WHERE c.learner_id=u.id AND c.status='done') checked,
           EXISTS (SELECT 1 FROM home_learning_plans l WHERE l.learner_id=u.id AND l.status='active') planned
         FROM users u WHERE u.id=ANY($1::int[])`,
        [ids],
      ) : { rows: [] },
    ]);
    noStore(res);
    res.json({
      learners: learners.map((learner) => {
        const own = setup.rows.find((row) => row.id === learner.id) || {};
        return {
          ...learner,
          teachers: teachers.filter((teacher) => teacher.learnerId === learner.id).map(({ id, name }) => ({ id, name })),
          setup: { profile: Boolean(own.profile), permissions: Boolean(own.permissions), check: Boolean(own.checked), plan: Boolean(own.planned) },
        };
      }),
    });
  });

  app.get("/api/teach/learners/:learnerId/setup", ...parentOnly, async (req, res) => {
    const learner = await myLearner(req, req.params.learnerId);
    if (!learner) return bad(res, "That child isn't linked to your account.", 404);
    const [profile, permissions, teachers] = await Promise.all([
      pool.query("SELECT * FROM home_school_profiles WHERE learner_id=$1", [learner.id]),
      permissionsFor(learner.id),
      connectedTeachers([learner.id]),
    ]);
    noStore(res);
    res.json({ learner, profile: profileView(profile.rows[0]), permissions, teachers: teachers.map(({ id, name }) => ({ id, name })) });
  });

  app.put("/api/teach/learners/:learnerId/profile", ...parentOnly, async (req, res) => {
    const learner = await myLearner(req, req.params.learnerId);
    if (!learner) return bad(res, "That child isn't linked to your account.", 404);
    const checked = normalizeProfile(req.body);
    if (checked.error) return bad(res, checked.error);
    const value = checked.value;
    for (const row of value.subjectTeachers.filter((item) => item.who === "teacher")) {
      if (!await teacherConnected(row.teacherId, learner.id)) return bad(res, `The teacher chosen for ${row.subject} isn't connected to ${learner.name}.`);
    }
    const before = await subjectTeachersOf(learner.id);
    await pool.query(
      `INSERT INTO home_school_profiles(learner_id,tenant_id,teaching_on,start_date,school_days,hours_per_day,subject_levels,learning_style,
         needs,accommodations,other_support,subject_teachers,updated_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb,$8,$9,$10,$11,$12::jsonb,$13)
       ON CONFLICT (learner_id) DO UPDATE SET teaching_on=EXCLUDED.teaching_on,start_date=EXCLUDED.start_date,school_days=EXCLUDED.school_days,
         hours_per_day=EXCLUDED.hours_per_day,subject_levels=EXCLUDED.subject_levels,learning_style=EXCLUDED.learning_style,needs=EXCLUDED.needs,
         accommodations=EXCLUDED.accommodations,other_support=EXCLUDED.other_support,subject_teachers=EXCLUDED.subject_teachers,
         updated_by=EXCLUDED.updated_by,updated_at=NOW()`,
      [learner.id, req.user.tenant_id, value.teachingOn, value.startDate, value.schoolDays, value.hoursPerDay, JSON.stringify(value.subjectLevels),
        value.learningStyle, value.needs, value.accommodations, value.otherSupport, JSON.stringify(value.subjectTeachers), req.user.id],
    );
    await audit(req, "home_teaching.profile.save", "user", String(learner.id), { teachingOn: value.teachingOn });
    changed([req.user.id]);
    await tellTeachers(req, learner, before, value.subjectTeachers);
    res.json({ message: `${learner.name}'s home-school profile is saved.` });
  });

  /* ---------- who teaches each subject (My teachers) ---------- */
  // The parent gives a subject to a connected teacher directly. The teacher already accepted the family
  // when they connected, so there is no second request to answer.

  async function subjectTeachersOf(learnerId, db = pool, lock = "") {
    const row = (await db.query(`SELECT subject_teachers FROM home_school_profiles WHERE learner_id=$1 ${lock}`, [learnerId])).rows[0];
    return Array.isArray(row?.subject_teachers) ? row.subject_teachers : [];
  }

  async function tellTeachers(req, learner, before, after) {
    const changes = teacherSubjectChanges(before, after, subjectKey);
    for (const { teacherId, added, ended } of changes) {
      if (added.length) await notify(teacherId, `You teach ${learner.name} now`, `${req.user.name} chose you for ${added.join(", ")}. Plan it in Learner plans.`);
      if (ended.length) await notify(teacherId, "A subject was changed", `You no longer teach ${learner.name} ${ended.join(", ")}. ${req.user.name} changed who teaches it.`);
    }
    changed(changes.map((item) => item.teacherId));
  }

  app.get("/api/teach/subject-teachers", ...parentOnly, async (req, res) => {
    const learners = await myLearners(req);
    const lists = await Promise.all(learners.map((learner) => subjectTeachersOf(learner.id)));
    const teacherIds = [...new Set(lists.flat().filter((row) => row.who === "teacher").map((row) => Number(row.teacherId)))];
    const names = teacherIds.length ? (await pool.query("SELECT id,name FROM users WHERE id=ANY($1::int[])", [teacherIds])).rows : [];
    noStore(res);
    res.json({
      learners: learners.map((learner, index) => {
        const subjects = new Map(learner.subjects.map((name) => [subjectKey(name), { name, teacherId: null, by: "you" }]));
        for (const row of lists[index]) {
          const teacherId = row.who === "teacher" ? Number(row.teacherId) : null;
          const by = teacherId ? names.find((item) => item.id === teacherId)?.name || "a teacher" : row.who === "family" ? row.name || "a family member" : "you";
          subjects.set(subjectKey(row.subject), { name: subjects.get(subjectKey(row.subject))?.name || row.subject, teacherId, by });
        }
        return { id: learner.id, name: learner.name, subjects: [...subjects.values()] };
      }),
    });
  });

  app.put("/api/teach/learners/:learnerId/teachers/:teacherId/subjects", ...parentOnly, async (req, res) => {
    const learner = await myLearner(req, req.params.learnerId);
    if (!learner) return bad(res, "That child isn't linked to your account.", 404);
    const teacherId = Number(req.params.teacherId);
    if (!Number.isSafeInteger(teacherId) || !await teacherConnected(teacherId, learner.id)) return bad(res, `This teacher isn't connected to ${learner.name}.`, 404);
    const client = await pool.connect();
    let before;
    let checked;
    try {
      await client.query("BEGIN");
      await client.query("INSERT INTO home_school_profiles(learner_id,tenant_id,updated_by) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING", [learner.id, req.user.tenant_id, req.user.id]);
      before = await subjectTeachersOf(learner.id, client, "FOR UPDATE");
      checked = setTeacherSubjects(before, teacherId, req.body?.subjects, subjectKey);
      if (checked.value) await client.query("UPDATE home_school_profiles SET subject_teachers=$2::jsonb,updated_by=$3,updated_at=NOW() WHERE learner_id=$1", [learner.id, JSON.stringify(checked.value), req.user.id]);
      await client.query(checked.value ? "COMMIT" : "ROLLBACK");
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
    if (checked.error) return bad(res, checked.error);
    await audit(req, "home_teaching.subject_teacher.save", "user", String(learner.id), { teacherId });
    changed(await guardiansOf(learner.id));
    await tellTeachers(req, learner, before, checked.value);
    const taught = checked.value.filter((row) => row.who === "teacher" && Number(row.teacherId) === teacherId).map((row) => row.subject);
    const teacher = (await pool.query("SELECT name FROM users WHERE id=$1", [teacherId])).rows[0].name;
    res.json({ message: taught.length ? `${teacher} teaches ${learner.name} ${taught.join(", ")}.` : `${teacher} has no subjects for ${learner.name} now. You teach them.` });
  });

  // One permission at a time, so every change goes into the history.
  app.put("/api/teach/learners/:learnerId/permissions", ...parentOnly, async (req, res) => {
    const learner = await myLearner(req, req.params.learnerId);
    if (!learner) return bad(res, "That child isn't linked to your account.", 404);
    const checked = normalizePermissionChange(req.body);
    if (checked.error) return bad(res, checked.error);
    const { key, allowed, displayName } = checked.value;
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      if (key === "leaderboard") {
        await client.query(
          `INSERT INTO student_reward_accounts(user_id,tenant_id,leaderboard_opt_in,leaderboard_photo_opt_in,leaderboard_display_name,leaderboard_consent_at)
           SELECT $1,u.tenant_id,$2,$2,$3,CASE WHEN $2 THEN NOW() ELSE NULL END FROM users u WHERE u.id=$1
           ON CONFLICT (user_id) DO UPDATE SET leaderboard_opt_in=EXCLUDED.leaderboard_opt_in,leaderboard_photo_opt_in=EXCLUDED.leaderboard_photo_opt_in,
             leaderboard_display_name=CASE WHEN EXCLUDED.leaderboard_opt_in THEN EXCLUDED.leaderboard_display_name ELSE '' END,
             leaderboard_consent_at=EXCLUDED.leaderboard_consent_at,updated_at=NOW()`,
          [learner.id, allowed, allowed ? displayName : ""],
        );
      } else {
        const column = permissionColumns[key];
        await client.query(
          `INSERT INTO home_school_permissions(learner_id,tenant_id,${column},updated_by) VALUES ($1,$2,$3,$4)
           ON CONFLICT (learner_id) DO UPDATE SET ${column}=EXCLUDED.${column},updated_by=EXCLUDED.updated_by,updated_at=NOW()`,
          [learner.id, req.user.tenant_id, allowed, req.user.id],
        );
      }
      await client.query(
        "INSERT INTO home_school_permission_events(learner_id,permission,allowed,changed_by) VALUES ($1,$2,$3,$4)",
        [learner.id, key, allowed, req.user.id],
      );
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
    await audit(req, "home_teaching.permission.change", "user", String(learner.id), { permission: key, allowed });
    if (key === "leaderboard") {
      broadcast({ type: "student-leaderboard-updated", tenantId: req.user.tenant_id });
      broadcast({ type: "student-rewards-updated", userId: learner.id });
    }
    await notify(learner.id, "Your parent changed a setting", `${permissionLabels[key]}: ${allowed ? "allowed" : "turned off"}.`);
    changed([req.user.id, learner.id]);
    res.json({ message: `${permissionLabels[key]} is ${allowed ? "allowed" : "turned off"} for ${learner.name}.`, permissions: await permissionsFor(learner.id) });
  });

  // The child's own permissions, so the student portal can hide what is turned off.
  app.get("/api/teach/my-permissions", authenticate, requireRole("student"), async (req, res) => {
    const permissions = await permissionsFor(req.user.id);
    noStore(res);
    res.json({ permissions: permissions.values });
  });

  /* ================= Phase 2: learning plan ================= */
  // One plan per child per term. Each subject belongs to whoever teaches it (Home-school setup →
  // "Who teaches it"): the parent edits the subjects taught at home (parent or a family member),
  // a connected teacher edits the subjects the parent gave them. Both can read the whole plan
  // and comment on it.

  const day = (value) => (value ? (value instanceof Date ? value.toISOString().slice(0, 10) : String(value).slice(0, 10)) : null);
  // "Maths" and "Mathematics", "Islamiat" and "Islamiyat" are the same subject.
  const subjectKey = (value) => librarySubjectKey(value);
  const isEducator = (req) => ["teacher", "tutor"].includes(req.user.role);

  async function planRow(id) {
    if (!isUuid(id)) return null;
    return (await pool.query("SELECT * FROM home_learning_plans WHERE id=$1", [id])).rows[0] || null;
  }

  // Who teaches each subject, keyed by lower-case subject name.
  async function subjectOwners(learnerId) {
    const row = (await pool.query("SELECT subject_teachers FROM home_school_profiles WHERE learner_id=$1", [learnerId])).rows[0];
    const list = Array.isArray(row?.subject_teachers) ? row.subject_teachers : [];
    const teacherIds = [...new Set(list.filter((item) => item.who === "teacher").map((item) => Number(item.teacherId)))];
    const names = teacherIds.length ? (await pool.query("SELECT id,name FROM users WHERE id=ANY($1::int[])", [teacherIds])).rows : [];
    const owners = new Map();
    for (const item of list) {
      const teacherId = item.who === "teacher" ? Number(item.teacherId) : null;
      owners.set(subjectKey(item.subject), {
        subject: String(item.subject || ""), who: item.who, teacherId,
        name: item.who === "teacher" ? names.find((row) => row.id === teacherId)?.name || "Teacher"
          : item.who === "family" ? item.name || "Family member" : "Parent",
      });
    }
    // A subject linked to the library keeps the family's name, but suggested goals
    // use the library name ("Computing" → "Computer Education"): both find the owner.
    const learner = owners.size ? await learnerInfo(learnerId) : null;
    if (learner?.subjectIds.length) {
      const library = (await pool.query("SELECT id,name FROM curriculum_subjects WHERE id=ANY($1::uuid[])", [learner.subjectIds])).rows;
      learner.subjectIds.forEach((id, index) => {
        const own = owners.get(subjectKey(learner.subjects[index]));
        const libraryName = library.find((row) => row.id === id)?.name;
        if (own && libraryName && !owners.has(subjectKey(libraryName))) owners.set(subjectKey(libraryName), own);
      });
    }
    return owners;
  }

  const ownerOf = (owners, subject) => owners.get(subjectKey(subject)) || { subject: String(subject || ""), who: "parent", teacherId: null, name: "Parent" };

  function canEditSubject(access, userId, owners, subject) {
    const owner = ownerOf(owners, subject);
    if (access === "parent") return owner.who !== "teacher";
    if (access === "teacher") return owner.who === "teacher" && owner.teacherId === userId;
    return false;
  }

  const assignedSubjects = (owners, teacherId) => [...owners.values()].filter((owner) => owner.who === "teacher" && owner.teacherId === teacherId).map((owner) => owner.subject);

  async function learnerInfo(learnerId) {
    const row = (await pool.query(
      `SELECT u.id,u.name,fa.profile->'academicProfile' academic,COALESCE(p.teaching_on,false) teaching_on FROM users u
       LEFT JOIN family_account_applications fa ON fa.user_id=u.id AND fa.role='student'
       LEFT JOIN home_school_profiles p ON p.learner_id=u.id WHERE u.id=$1 AND u.role='student'`,
      [learnerId],
    )).rows[0];
    return row ? learnerView(row) : null;
  }

  async function guardiansOf(learnerId) {
    return (await pool.query("SELECT guardian_id FROM family_links WHERE learner_id=$1 AND revoked_at IS NULL", [learnerId])).rows.map((row) => row.guardian_id);
  }

  // Everyone who should see a plan change straight away.
  async function planAudience(learnerId, plan = null) {
    const owners = await subjectOwners(learnerId);
    return [...await guardiansOf(learnerId), ...[...owners.values()].map((owner) => owner.teacherId), ...(plan?.shared_with || []), plan?.created_by];
  }

  // A teacher's changes are told to the child's parents.
  async function tellParents(req, learnerId, text) {
    if (!isEducator(req)) return;
    for (const guardianId of await guardiansOf(learnerId)) await notify(guardianId, "A teacher changed a learning plan", text);
  }

  // A parent's linked child, or a connected learner where this teacher teaches a subject or was shared or made a plan.
  async function learnerAccess(req, raw) {
    const id = Number(raw);
    if (!Number.isSafeInteger(id) || id < 1) return null;
    if (req.user.role === "parent") {
      const learner = await myLearner(req, id);
      return learner ? { access: "parent", learner, owners: await subjectOwners(id), assigned: [] } : null;
    }
    if (!isEducator(req) || !await teacherConnected(req.user.id, id)) return null;
    const owners = await subjectOwners(id);
    const assigned = assignedSubjects(owners, req.user.id);
    const sharedOrOwn = (await pool.query(
      "SELECT 1 FROM home_learning_plans WHERE learner_id=$1 AND ($2=ANY(shared_with) OR created_by=$2) LIMIT 1",
      [id, req.user.id],
    )).rowCount > 0;
    if (!assigned.length && !sharedOrOwn) return null;
    const learner = await learnerInfo(id);
    return learner ? { access: "teacher", learner, owners, assigned } : null;
  }

  // "parent" for the child's parent; "teacher" for a connected teacher who teaches one of the child's
  // subjects, made the plan, or had it shared with them.
  async function planAccess(req, plan) {
    if (!plan) return null;
    if (req.user.role === "parent") return (await myLearner(req, plan.learner_id)) ? "parent" : null;
    if (!isEducator(req) || !await teacherConnected(req.user.id, plan.learner_id)) return null;
    if (plan.shared_with.includes(req.user.id) || plan.created_by === req.user.id) return "teacher";
    return assignedSubjects(await subjectOwners(plan.learner_id), req.user.id).length ? "teacher" : null;
  }

  // The subjects someone can see in the plan screens, with who teaches each and whether they can edit it.
  function subjectList(context) {
    const names = new Map();
    for (const name of [...context.learner.subjects, ...[...context.owners.values()].map((owner) => owner.subject)]) {
      if (name && !names.has(subjectKey(name))) names.set(subjectKey(name), name);
    }
    return [...names.values()].map((name) => {
      const owner = ownerOf(context.owners, name);
      return { name, owner: { who: owner.who, name: owner.name, teacherId: owner.teacherId }, canEdit: canEditSubject(context.access, context.userId, context.owners, name) };
    });
  }

  async function plansView(plans, viewer = null) {
    if (!plans.length) return [];
    const ids = plans.map((plan) => plan.id);
    const ownersByLearner = new Map();
    for (const learnerId of new Set(plans.map((plan) => plan.learner_id))) ownersByLearner.set(learnerId, await subjectOwners(learnerId));
    const [goals, comments, people] = await Promise.all([
      pool.query(
        `SELECT g.*,ch.number chapter_number,ch.title chapter_title,cb.name created_by_name,ub.name updated_by_name,
           COALESCE((SELECT jsonb_agg(jsonb_build_object('kind',l.kind,'refId',l.ref_id)) FROM home_goal_links l WHERE l.goal_id=g.id),'[]'::jsonb) links
         FROM home_plan_goals g LEFT JOIN curriculum_chapters ch ON ch.id=g.chapter_id
         LEFT JOIN users cb ON cb.id=g.created_by LEFT JOIN users ub ON ub.id=g.updated_by
         WHERE g.plan_id=ANY($1::uuid[]) ORDER BY g.target_date NULLS LAST,g.subject_name,g.created_at`,
        [ids],
      ),
      pool.query(
        `SELECT c.id,c.plan_id,c.body,c.created_at,u.id author_id,u.name author_name,u.role author_role FROM home_plan_comments c
         LEFT JOIN users u ON u.id=c.author_id WHERE c.plan_id=ANY($1::uuid[]) ORDER BY c.created_at`,
        [ids],
      ),
      pool.query("SELECT id,name FROM users WHERE id=ANY($1::int[])", [[...new Set(plans.flatMap((plan) => [...plan.shared_with, plan.created_by]).filter(Boolean))]]),
    ]);
    const lessonIds = goals.rows.flatMap((goal) => goal.links.filter((link) => link.kind === "lesson").map((link) => link.refId));
    const materialIds = goals.rows.flatMap((goal) => goal.links.filter((link) => link.kind === "material").map((link) => link.refId));
    const workIds = goals.rows.flatMap((goal) => goal.links.filter((link) => link.kind === "work").map((link) => link.refId));
    const [lessons, materials, work] = await Promise.all([
      lessonIds.length ? pool.query("SELECT id,COALESCE(NULLIF(title,''),'Untitled lesson') title,status,scheduled_at FROM lesson_plans WHERE id=ANY($1::uuid[])", [lessonIds]) : { rows: [] },
      materialIds.length ? pool.query("SELECT id,title FROM learning_materials WHERE id=ANY($1::uuid[])", [materialIds]) : { rows: [] },
      workIds.length ? pool.query("SELECT id,title,due_at FROM schoolwork_items WHERE id=ANY($1::uuid[])", [workIds]) : { rows: [] },
    ]);
    return plans.map((plan) => {
      const owners = ownersByLearner.get(plan.learner_id);
      const access = viewer?.access || null;
      const userId = viewer?.userId || null;
      const planGoals = goals.rows.filter((goal) => goal.plan_id === plan.id).map((goal) => {
        const owner = ownerOf(owners, goal.subject_name);
        return {
          id: goal.id, subjectName: goal.subject_name, subjectId: goal.subject_id, chapterId: goal.chapter_id,
          chapter: goal.chapter_id ? { number: goal.chapter_number, title: goal.chapter_title } : null,
          objectiveIds: goal.objective_ids, title: goal.title, targetDate: day(goal.target_date), status: goal.status, notes: goal.notes,
          owner: { who: owner.who, name: owner.name },
          canEdit: canEditSubject(access, userId, owners, goal.subject_name),
          createdBy: goal.created_by_name || "", updatedBy: goal.updated_by_name || "", updatedAt: goal.updated_at,
          lessons: goal.links.filter((link) => link.kind === "lesson").map((link) => lessons.rows.find((row) => row.id === link.refId)).filter(Boolean)
            .map((row) => ({ id: row.id, title: row.title, status: row.status, scheduledAt: row.scheduled_at })),
          materials: goal.links.filter((link) => link.kind === "material").map((link) => materials.rows.find((row) => row.id === link.refId)).filter(Boolean)
            .map((row) => ({ id: row.id, title: row.title })),
          work: goal.links.filter((link) => link.kind === "work").map((link) => work.rows.find((row) => row.id === link.refId)).filter(Boolean)
            .map((row) => ({ id: row.id, title: row.title, dueAt: row.due_at })),
        };
      });
      const assigned = access === "teacher" ? assignedSubjects(owners, userId) : [];
      const mine = plan.created_by === userId;
      const can = access === "parent"
        ? { edit: true, remove: true, archive: true, share: true, addGoal: true, suggest: true }
        : access === "teacher"
          ? { edit: mine, remove: mine && planGoals.every((goal) => goal.canEdit), archive: false, share: false, addGoal: assigned.length > 0, suggest: assigned.length > 0 }
          : { edit: false, remove: false, archive: false, share: false, addGoal: false, suggest: false };
      return {
        id: plan.id, learnerId: plan.learner_id, title: plan.title, startDate: day(plan.start_date), endDate: day(plan.end_date), status: plan.status,
        createdBy: people.rows.find((row) => row.id === plan.created_by)?.name || "",
        sharedWith: people.rows.filter((row) => plan.shared_with.includes(row.id)),
        teachers: [...new Map([...owners.values()].filter((owner) => owner.who === "teacher").map((owner) => [owner.teacherId, { id: owner.teacherId, name: owner.name }])).values()],
        can, goals: planGoals,
        comments: comments.rows.filter((comment) => comment.plan_id === plan.id).map((comment) => ({
          id: comment.id, body: comment.body, at: comment.created_at,
          author: { id: comment.author_id, name: comment.author_name || "Former user", role: comment.author_role || "" },
        })),
      };
    });
  }

  const planReaders = [authenticate, requireRole("parent", "teacher", "tutor")];

  // Teachers: the connected learners whose plans they help with.
  app.get("/api/teach/plan-learners", authenticate, requireRole("teacher", "tutor"), async (req, res) => {
    const rows = (await pool.query(
      `SELECT DISTINCT u.id,u.name,fa.profile->'academicProfile' academic,COALESCE(p.teaching_on,false) teaching_on
       FROM educator_connection_requests c JOIN users u ON u.id=c.learner_id
       LEFT JOIN family_account_applications fa ON fa.user_id=u.id AND fa.role='student'
       LEFT JOIN home_school_profiles p ON p.learner_id=u.id
       WHERE c.teacher_id=$1 AND c.status='accepted' AND u.is_active AND NOT u.is_demo ORDER BY u.name`,
      [req.user.id],
    )).rows;
    const learners = [];
    for (const row of rows) {
      const owners = await subjectOwners(row.id);
      const mySubjects = assignedSubjects(owners, req.user.id);
      const plans = (await pool.query(
        `SELECT COUNT(*)::int n FROM home_learning_plans WHERE learner_id=$1 AND ($2::boolean OR $3=ANY(shared_with) OR created_by=$3)`,
        [row.id, mySubjects.length > 0, req.user.id],
      )).rows[0].n;
      if (mySubjects.length || plans) learners.push({ ...learnerView(row), mySubjects, planCount: plans });
    }
    noStore(res);
    res.json({ learners });
  });

  app.get("/api/teach/plans", ...planReaders, async (req, res) => {
    const context = await learnerAccess(req, req.query.learnerId);
    if (!context) return bad(res, req.user.role === "parent" ? "Choose your child." : "Choose one of your learners.", 404);
    context.userId = req.user.id;
    const everyPlan = context.access === "parent" || context.assigned.length > 0;
    const plans = (await pool.query(
      `SELECT * FROM home_learning_plans WHERE learner_id=$1 AND ($2::boolean OR $3=ANY(shared_with) OR created_by=$3) ORDER BY status,start_date DESC`,
      [context.learner.id, everyPlan, req.user.id],
    )).rows;
    // Terms from the child's Academic year that haven't ended: a new plan can take its dates from one.
    const [calendar, today] = await Promise.all([loadCalendar(pool, context.learner.id), todayInPakistan(pool)]);
    noStore(res);
    res.json({
      learner: context.learner, access: context.access,
      terms: calendar.years.flatMap((year) => year.terms.map((term) => ({ ...term, yearTitle: year.title }))).filter((term) => term.endDate >= today),
      plans: await plansView(plans, { access: context.access, userId: req.user.id }),
      subjects: subjectList(context),
      teachers: context.access === "parent" ? (await connectedTeachers([context.learner.id])).map(({ id, name }) => ({ id, name })) : [],
    });
  });

  app.post("/api/teach/plans", ...planReaders, async (req, res) => {
    const context = await learnerAccess(req, req.body?.learnerId);
    if (!context) return bad(res, req.user.role === "parent" ? "Choose your child." : "Choose one of your learners.", 404);
    if (context.access === "teacher" && !context.assigned.length) return bad(res, "You can make a plan once the parent gives you a subject to teach.", 403);
    const checked = normalizePlan(req.body);
    if (checked.error) return bad(res, checked.error);
    const { title, startDate, endDate } = checked.value;
    const saved = await pool.query(
      `INSERT INTO home_learning_plans(tenant_id,learner_id,title,start_date,end_date,created_by) VALUES ($1,$2,$3,$4,$5,$6) RETURNING *`,
      [req.user.tenant_id, context.learner.id, title, startDate, endDate, req.user.id],
    );
    await audit(req, "home_teaching.plan.create", "home_learning_plan", saved.rows[0].id);
    await tellParents(req, context.learner.id, `${req.user.name} made the learning plan "${title}" for ${context.learner.name}.`);
    changed([req.user.id, ...await planAudience(context.learner.id, saved.rows[0])]);
    res.status(201).json({ id: saved.rows[0].id, message: "Learning plan made. Add goals next." });
  });

  // The parent changes anything; a teacher changes the name and dates of a plan they made.
  app.patch("/api/teach/plans/:id", ...planReaders, async (req, res) => {
    const plan = await planRow(req.params.id);
    const access = await planAccess(req, plan);
    if (!access) return bad(res, "Plan not found.", 404);
    const checked = normalizePlan(req.body, { partial: true });
    if (checked.error) return bad(res, checked.error);
    const value = checked.value;
    if (access === "teacher") {
      if (plan.created_by !== req.user.id) return bad(res, "Only the parent, or the teacher who made this plan, can change its name and dates.", 403);
      if (value.status !== undefined || value.sharedWith !== undefined) return bad(res, "Only the parent can archive or share a plan.", 403);
    }
    if (value.sharedWith) {
      for (const teacherId of value.sharedWith) {
        if (!await teacherConnected(teacherId, plan.learner_id)) return bad(res, "You can only share the plan with teachers connected to this child.");
      }
    }
    const sets = [];
    const params = [];
    const add = (column, param) => { params.push(param); sets.push(`${column}=$${params.length}`); };
    if (value.title !== undefined) add("title", value.title);
    if (value.startDate !== undefined) { add("start_date", value.startDate); add("end_date", value.endDate); }
    if (value.status !== undefined) add("status", value.status);
    if (value.sharedWith !== undefined) add("shared_with", value.sharedWith);
    if (!sets.length) return bad(res, "Nothing to change.");
    params.push(plan.id);
    await pool.query(`UPDATE home_learning_plans SET ${sets.join(",")},updated_at=NOW() WHERE id=$${params.length}`, params);
    const newlyShared = (value.sharedWith || []).filter((id) => !plan.shared_with.includes(id));
    const learner = await learnerInfo(plan.learner_id);
    for (const teacherId of newlyShared) {
      await notify(teacherId, "A family shared a learning plan", `${req.user.name} asked you to look at ${learner.name}'s plan "${value.title || plan.title}". Open "Learner plans" in your menu.`);
    }
    await tellParents(req, plan.learner_id, `${req.user.name} changed the learning plan "${value.title || plan.title}" for ${learner.name}.`);
    await audit(req, "home_teaching.plan.update", "home_learning_plan", plan.id, { shared: newlyShared.length });
    changed([req.user.id, ...newlyShared, ...await planAudience(plan.learner_id, plan)]);
    res.json({ message: newlyShared.length ? "Plan shared. The teacher was told." : value.status === "archived" ? "Plan archived." : value.status === "active" ? "Plan is active again." : "Plan saved." });
  });

  // The parent deletes any plan; a teacher deletes a plan they made that holds only their own subjects.
  app.delete("/api/teach/plans/:id", ...planReaders, async (req, res) => {
    const plan = await planRow(req.params.id);
    const access = await planAccess(req, plan);
    if (!access) return bad(res, "Plan not found.", 404);
    if (access === "teacher") {
      const owners = await subjectOwners(plan.learner_id);
      const subjects = (await pool.query("SELECT DISTINCT subject_name FROM home_plan_goals WHERE plan_id=$1", [plan.id])).rows;
      if (plan.created_by !== req.user.id || subjects.some((row) => !canEditSubject("teacher", req.user.id, owners, row.subject_name))) {
        return bad(res, "Only the parent can delete this plan. You can remove the goals for your own subjects.", 403);
      }
    }
    const audience = await planAudience(plan.learner_id, plan);
    await pool.query("DELETE FROM home_learning_plans WHERE id=$1", [plan.id]);
    const learner = await learnerInfo(plan.learner_id);
    await tellParents(req, plan.learner_id, `${req.user.name} deleted the learning plan "${plan.title}" for ${learner?.name || "your child"}.`);
    await audit(req, "home_teaching.plan.delete", "home_learning_plan", plan.id);
    changed([req.user.id, ...audience]);
    res.json({ message: "Plan deleted." });
  });

  // Chapters spread across the term's weeks, using the child's latest starting check per subject.
  // Only the subjects the caller teaches are suggested.
  app.get("/api/teach/plans/:id/suggest", ...planReaders, async (req, res) => {
    const plan = await planRow(req.params.id);
    const access = await planAccess(req, plan);
    if (!access) return bad(res, "Plan not found.", 404);
    const learner = await learnerInfo(plan.learner_id);
    const owners = await subjectOwners(plan.learner_id);
    const [allSubjects, checks, existing] = await Promise.all([
      subjectChapters(learner.subjectIds, learner.medium),
      pool.query(
        `SELECT DISTINCT ON (lower(subject_name)) subject_name,subject_id,level FROM home_starting_checks
         WHERE learner_id=$1 AND status='done' ORDER BY lower(subject_name),completed_at DESC`,
        [learner.id],
      ),
      pool.query("SELECT chapter_id FROM home_plan_goals WHERE plan_id=$1 AND chapter_id IS NOT NULL", [plan.id]),
    ]);
    const subjects = allSubjects.filter((subject) => canEditSubject(access, req.user.id, owners, subject.subjectName));
    const inPlan = new Set(existing.rows.map((row) => row.chapter_id));
    const withLevels = subjects.map((subject) => ({
      ...subject,
      level: checks.rows.find((row) => row.subject_id === subject.subjectId || row.subject_name.toLowerCase() === subject.subjectName.toLowerCase())?.level || null,
      chapters: subject.chapters.filter((chapter) => !inPlan.has(chapter.id)),
    }));
    const suggestion = suggestPace({ startDate: day(plan.start_date), endDate: day(plan.end_date), subjects: withLevels });
    noStore(res);
    res.json({
      ...suggestion,
      emptyReason: !learner.subjectIds.length
        ? `${learner.name} has no subjects yet. ${access === "parent" ? "Choose the class and subjects in Child access first." : "The parent needs to choose them first."}`
        : !subjects.length
          ? access === "parent" ? "Every subject is taught by a teacher. They plan those subjects themselves." : "None of the library subjects is yours to plan."
          : !subjects.some((subject) => subject.chapters.length)
            ? "The curriculum library has no chapters for these subjects yet. Add goals yourself for now."
            : !suggestion.goals.length ? "Every chapter is already in this plan." : "",
    });
  });

  // A goal of the parent's own child, for linking it from the log, work and portfolio (any subject).
  async function goalPlan(req, goalId) {
    if (!isUuid(goalId)) return null;
    const goal = (await pool.query("SELECT * FROM home_plan_goals WHERE id=$1", [goalId])).rows[0];
    if (!goal) return null;
    const plan = await planRow(goal.plan_id);
    return await planAccess(req, plan) === "parent" ? { goal, plan } : null;
  }

  // A goal the caller may change: the parent for subjects taught at home, a teacher for their own subjects.
  async function editableGoal(req, goalId) {
    if (!isUuid(goalId)) return { error: "Goal not found.", status: 404 };
    const goal = (await pool.query("SELECT * FROM home_plan_goals WHERE id=$1", [goalId])).rows[0];
    const plan = goal ? await planRow(goal.plan_id) : null;
    const access = await planAccess(req, plan);
    if (!access) return { error: "Goal not found.", status: 404 };
    const owners = await subjectOwners(plan.learner_id);
    if (!canEditSubject(access, req.user.id, owners, goal.subject_name)) {
      const owner = ownerOf(owners, goal.subject_name);
      return { error: `${goal.subject_name} is taught by ${owner.name}. Only they can change its goals; you can comment on the plan.`, status: 403 };
    }
    return { goal, plan, access, owners };
  }

  async function chapterObjectives(chapterId) {
    if (!chapterId) return [];
    return (await pool.query("SELECT id FROM curriculum_objectives WHERE chapter_id=$1 AND status='approved' ORDER BY code,created_at", [chapterId])).rows.map((row) => row.id);
  }

  // One goal, or several at once ({ goals: [...] }) from the suggested pace.
  app.post("/api/teach/plans/:id/goals", ...planReaders, async (req, res) => {
    const plan = await planRow(req.params.id);
    const access = await planAccess(req, plan);
    if (!access) return bad(res, "Plan not found.", 404);
    const owners = await subjectOwners(plan.learner_id);
    const inputs = Array.isArray(req.body?.goals) ? req.body.goals : [req.body];
    if (!inputs.length || inputs.length > 200) return bad(res, "Add between 1 and 200 goals.");
    const goals = [];
    for (const input of inputs) {
      const checked = normalizeGoal(input);
      if (checked.error) return bad(res, checked.error);
      const goal = checked.value;
      if (!canEditSubject(access, req.user.id, owners, goal.subjectName)) {
        const owner = ownerOf(owners, goal.subjectName);
        return bad(res, access === "parent"
          ? `${goal.subjectName} is taught by ${owner.name}. They add its goals.`
          : `You can only add goals for the subjects you teach${assignedSubjects(owners, req.user.id).length ? ` (${assignedSubjects(owners, req.user.id).join(", ")})` : ""}.`, 403);
      }
      if (goal.targetDate && (goal.targetDate < day(plan.start_date) || goal.targetDate > day(plan.end_date))) return bad(res, "Target dates must be inside the plan's term.");
      if (goal.chapterId && !goal.objectiveIds) goal.objectiveIds = await chapterObjectives(goal.chapterId);
      goals.push(goal);
    }
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      for (const goal of goals) {
        await client.query(
          `INSERT INTO home_plan_goals(plan_id,subject_name,subject_id,chapter_id,objective_ids,title,target_date,status,notes,created_by,updated_by)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$10)`,
          [plan.id, goal.subjectName, goal.subjectId || null, goal.chapterId || null, goal.objectiveIds || [], goal.title,
            goal.targetDate || null, goal.status || "not_started", goal.notes || "", req.user.id],
        );
      }
      await client.query("UPDATE home_learning_plans SET updated_at=NOW() WHERE id=$1", [plan.id]);
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK");
      if (error.code === "23503") return bad(res, "A subject or chapter no longer exists. Refresh and try again.");
      throw error;
    } finally {
      client.release();
    }
    const learner = await learnerInfo(plan.learner_id);
    const subjects = [...new Set(goals.map((goal) => goal.subjectName))].join(", ");
    await tellParents(req, plan.learner_id, `${req.user.name} added ${goals.length === 1 ? `the goal "${goals[0].title}"` : `${goals.length} goals`} for ${subjects} to ${learner.name}'s plan "${plan.title}".`);
    changed([req.user.id, ...await planAudience(plan.learner_id, plan)]);
    res.status(201).json({ message: goals.length === 1 ? "Goal added." : `${goals.length} goals added.` });
  });

  app.patch("/api/teach/goals/:id", ...planReaders, async (req, res) => {
    const found = await editableGoal(req, req.params.id);
    if (found.error) return bad(res, found.error, found.status);
    const checked = normalizeGoal(req.body, { partial: true });
    if (checked.error) return bad(res, checked.error);
    const value = checked.value;
    if (value.subjectName !== undefined && !canEditSubject(found.access, req.user.id, found.owners, value.subjectName)) {
      return bad(res, `${value.subjectName} isn't one of the subjects you can plan.`, 403);
    }
    if (value.targetDate && (value.targetDate < day(found.plan.start_date) || value.targetDate > day(found.plan.end_date))) return bad(res, "The target date must be inside the plan's term.");
    const columns = { subjectName: "subject_name", subjectId: "subject_id", chapterId: "chapter_id", objectiveIds: "objective_ids", title: "title", targetDate: "target_date", status: "status", notes: "notes" };
    const sets = [];
    const params = [];
    for (const [key, column] of Object.entries(columns)) {
      if (value[key] === undefined) continue;
      params.push(value[key]);
      sets.push(`${column}=$${params.length}`);
    }
    if (value.status !== undefined) sets.push(value.status === "achieved" ? "achieved_at=COALESCE(achieved_at,NOW())" : "achieved_at=NULL");
    if (!sets.length) return bad(res, "Nothing to change.");
    params.push(req.user.id);
    sets.push(`updated_by=$${params.length}`);
    params.push(found.goal.id);
    await pool.query(`UPDATE home_plan_goals SET ${sets.join(",")},updated_at=NOW() WHERE id=$${params.length}`, params);
    const learner = await learnerInfo(found.plan.learner_id);
    await tellParents(req, found.plan.learner_id, `${req.user.name} ${value.status === "achieved" ? "marked as achieved" : "updated"} the ${found.goal.subject_name} goal "${value.title || found.goal.title}" in ${learner.name}'s plan.`);
    changed([req.user.id, ...await planAudience(found.plan.learner_id, found.plan)]);
    res.json({ message: value.status === "achieved" ? "Goal achieved. Well done!" : "Goal saved." });
  });

  app.delete("/api/teach/goals/:id", ...planReaders, async (req, res) => {
    const found = await editableGoal(req, req.params.id);
    if (found.error) return bad(res, found.error, found.status);
    await pool.query("DELETE FROM home_plan_goals WHERE id=$1", [found.goal.id]);
    const learner = await learnerInfo(found.plan.learner_id);
    await tellParents(req, found.plan.learner_id, `${req.user.name} removed the ${found.goal.subject_name} goal "${found.goal.title}" from ${learner.name}'s plan.`);
    changed([req.user.id, ...await planAudience(found.plan.learner_id, found.plan)]);
    res.json({ message: "Goal removed." });
  });

  // Link a lesson plan (written by the caller, for this child) or a My materials file the caller can see.
  app.post("/api/teach/goals/:id/links", ...planReaders, async (req, res) => {
    const found = await editableGoal(req, req.params.id);
    if (found.error) return bad(res, found.error, found.status);
    const kind = req.body?.kind;
    const refId = req.body?.refId;
    if (!["lesson", "material"].includes(kind) || !isUuid(refId)) return bad(res, "Choose a lesson plan or file.");
    if (kind === "lesson") {
      const ok = await pool.query(
        "SELECT 1 FROM lesson_plans p JOIN lesson_plan_learners l ON l.plan_id=p.id WHERE p.id=$1 AND p.author_id=$2 AND l.learner_id=$3",
        [refId, req.user.id, found.plan.learner_id],
      );
      if (!ok.rowCount) return bad(res, "Choose one of your lesson plans for this child.");
    } else {
      const ok = await pool.query(
        `SELECT 1 FROM learning_materials m WHERE m.id=$1 AND (m.owner_id=$2 OR EXISTS (
           SELECT 1 FROM learning_material_shares s WHERE s.material_id=m.id AND s.user_id=$2))`,
        [refId, req.user.id],
      );
      if (!ok.rowCount) return bad(res, "Choose one of your files from My materials.");
    }
    await pool.query("INSERT INTO home_goal_links(goal_id,kind,ref_id) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING", [found.goal.id, kind, refId]);
    changed([req.user.id, ...await planAudience(found.plan.learner_id, found.plan)]);
    res.status(201).json({ message: kind === "lesson" ? "Lesson linked to the goal." : "File linked to the goal." });
  });

  app.delete("/api/teach/goals/:id/links/:kind/:refId", ...planReaders, async (req, res) => {
    const found = await editableGoal(req, req.params.id);
    if (found.error) return bad(res, found.error, found.status);
    await pool.query("DELETE FROM home_goal_links WHERE goal_id=$1 AND kind=$2 AND ref_id::text=$3", [found.goal.id, req.params.kind, req.params.refId]);
    changed([req.user.id, ...await planAudience(found.plan.learner_id, found.plan)]);
    res.json({ message: "Link removed." });
  });

  // Comments: the parent, or a teacher with access to the plan.
  app.post("/api/teach/plans/:id/comments", ...planReaders, async (req, res) => {
    const plan = await planRow(req.params.id);
    const access = await planAccess(req, plan);
    if (!access) return bad(res, "Plan not found.", 404);
    const body = typeof req.body?.body === "string" ? req.body.body.trim() : "";
    if (!body || body.length > 1500) return bad(res, "Write a comment of up to 1,500 characters.");
    await pool.query("INSERT INTO home_plan_comments(plan_id,author_id,body) VALUES ($1,$2,$3)", [plan.id, req.user.id, body]);
    const learnerName = (await pool.query("SELECT name FROM users WHERE id=$1", [plan.learner_id])).rows[0]?.name || "your child";
    const audience = await planAudience(plan.learner_id, plan);
    if (access === "teacher") {
      for (const guardianId of await guardiansOf(plan.learner_id)) await notify(guardianId, "Teacher comment on your plan", `${req.user.name} commented on ${learnerName}'s plan "${plan.title}".`);
    } else {
      const teachers = new Set([...plan.shared_with, ...[...(await subjectOwners(plan.learner_id)).values()].map((owner) => owner.teacherId)].filter(Boolean));
      for (const teacherId of teachers) await notify(teacherId, "Family replied on a plan", `${req.user.name} commented on ${learnerName}'s plan "${plan.title}".`);
    }
    changed([req.user.id, ...audience]);
    res.status(201).json({ message: "Comment added." });
  });

  /* ================= Phase 2: teaching log (timetable) ================= */

  app.get("/api/teach/log", ...parentOnly, async (req, res) => {
    const learner = await myLearner(req, req.query.learnerId);
    if (!learner) return bad(res, "Choose your child.", 404);
    const start = dayValue(String(req.query.start || ""));
    const end = dayValue(String(req.query.end || ""));
    if (!start || !end || end < start) return bad(res, "Choose the dates.");
    const rows = (await pool.query(
      `SELECT id,day::text,subject_name,title,minutes,status,plan_id,goal_id,note,created_at FROM home_teaching_log
       WHERE learner_id=$1 AND day BETWEEN $2 AND $3 ORDER BY day,created_at`,
      [learner.id, start, end],
    )).rows;
    noStore(res);
    res.json({
      entries: rows.map((row) => ({ id: row.id, day: row.day, subjectName: row.subject_name, title: row.title, minutes: row.minutes, status: row.status, planId: row.plan_id, goalId: row.goal_id, note: row.note })),
    });
  });

  app.post("/api/teach/log", ...parentOnly, async (req, res) => {
    const checked = normalizeLog(req.body);
    if (checked.error) return bad(res, checked.error);
    const entry = checked.value;
    const learner = await myLearner(req, entry.learnerId);
    if (!learner) return bad(res, "That child isn't linked to your account.", 404);
    if (entry.planId) {
      const own = await pool.query(
        "SELECT 1 FROM lesson_plans p JOIN lesson_plan_learners l ON l.plan_id=p.id WHERE p.id=$1 AND l.learner_id=$2 AND (p.author_id=$3 OR p.author_role='parent')",
        [entry.planId, learner.id, req.user.id],
      );
      if (!own.rowCount) return bad(res, "That lesson isn't one of this child's lessons.");
    }
    if (entry.planId && !entry.goalId) {
      entry.goalId = (await pool.query(
        `SELECT g.id FROM home_goal_links l JOIN home_plan_goals g ON g.id=l.goal_id JOIN home_learning_plans p ON p.id=g.plan_id
         WHERE l.kind='lesson' AND l.ref_id=$1 AND p.learner_id=$2 LIMIT 1`,
        [entry.planId, learner.id],
      )).rows[0]?.id || null;
    }
    if (entry.goalId) {
      const goal = await goalPlan(req, entry.goalId);
      if (!goal || goal.plan.learner_id !== learner.id) return bad(res, "Choose one of this child's goals.");
    }
    const saved = await pool.query(
      `INSERT INTO home_teaching_log(tenant_id,learner_id,day,subject_name,title,minutes,status,plan_id,goal_id,note,logged_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
       ON CONFLICT (plan_id,learner_id) WHERE plan_id IS NOT NULL DO UPDATE SET day=EXCLUDED.day,subject_name=EXCLUDED.subject_name,title=EXCLUDED.title,
         minutes=EXCLUDED.minutes,status=EXCLUDED.status,goal_id=EXCLUDED.goal_id,note=EXCLUDED.note,logged_by=EXCLUDED.logged_by
       RETURNING id`,
      [req.user.tenant_id, learner.id, entry.day, entry.subjectName, entry.title, entry.minutes, entry.status, entry.planId, entry.goalId, entry.note, req.user.id],
    );
    if (entry.goalId && entry.status === "done") {
      await pool.query("UPDATE home_plan_goals SET status='in_progress',updated_at=NOW() WHERE id=$1 AND status='not_started'", [entry.goalId]);
    }
    await audit(req, "home_teaching.log.add", "home_teaching_log", saved.rows[0].id, { status: entry.status, minutes: entry.minutes });
    changed([req.user.id]);
    res.status(201).json({ id: saved.rows[0].id, message: entry.status === "skipped" ? "Marked as skipped." : `Logged ${entry.minutes} minutes.` });
  });

  app.delete("/api/teach/log/:id", ...parentOnly, async (req, res) => {
    if (!isUuid(req.params.id)) return bad(res, "Entry not found.", 404);
    const row = (await pool.query("SELECT id,learner_id FROM home_teaching_log WHERE id=$1", [req.params.id])).rows[0];
    if (!row || !await myLearner(req, row.learner_id)) return bad(res, "Entry not found.", 404);
    await pool.query("DELETE FROM home_teaching_log WHERE id=$1", [row.id]);
    changed([req.user.id]);
    res.json({ message: "Entry removed." });
  });

  /* ================= Phase 3: assign and check work ================= */

  // The parent's own Schoolwork course for work set from Teach (made on first use).
  async function homeCourse(db, req) {
    const code = `HOME-${req.user.id}`;
    let course = (await db.query("SELECT id FROM learning_courses WHERE tenant_id=$1 AND course_code=$2", [req.user.tenant_id, code])).rows[0];
    if (!course) {
      course = (await db.query(
        `INSERT INTO learning_courses(id,tenant_id,course_code,title,subject,grade,curriculum,description,created_by,status)
         VALUES ($1,$2,$3,'Home teaching','Home teaching','Mixed','Home school','Work set by a parent from Teach.',$4,'draft') RETURNING id`,
        [crypto.randomUUID(), req.user.tenant_id, code, req.user.id],
      )).rows[0];
    }
    await db.query("INSERT INTO learning_course_staff(course_id,staff_user_id,assigned_by) VALUES ($1,$2,$2) ON CONFLICT DO NOTHING", [course.id, req.user.id]);
    return course;
  }

  // Work from courses this parent staffs (Teach and their lesson-plan homework), for their linked children.
  async function parentWork(req, learnerIds) {
    if (!learnerIds.length) return [];
    return (await pool.query(
      `SELECT i.id,i.title,i.description,i.due_at,i.max_score,i.created_at,r.learner_id,u.name learner_name,
              latest.id submission_id,latest.submission_number,latest.response_text,latest.status submission_status,latest.score,
              latest.feedback,latest.submitted_at,latest.reviewed_at,
              COALESCE((SELECT jsonb_agg(jsonb_build_object('id',file.id,'name',file.original_name) ORDER BY file.original_name)
                FROM schoolwork_submission_files sf JOIN uploads file ON file.id=sf.upload_id WHERE sf.submission_id=latest.id),'[]'::jsonb) files
       FROM schoolwork_items i
       JOIN learning_course_staff staff ON staff.course_id=i.course_id AND staff.staff_user_id=$1
       JOIN schoolwork_recipients r ON r.item_id=i.id
       JOIN users u ON u.id=r.learner_id
       LEFT JOIN LATERAL (
         SELECT s.* FROM schoolwork_submissions s WHERE s.item_id=i.id AND s.learner_id=r.learner_id ORDER BY s.submission_number DESC LIMIT 1
       ) latest ON TRUE
       WHERE i.status='published' AND r.learner_id=ANY($2::int[])
       ORDER BY (latest.status='submitted') DESC NULLS LAST,i.due_at DESC`,
      [req.user.id, learnerIds],
    )).rows.map((row) => ({
      id: row.id, title: row.title, description: row.description, dueAt: row.due_at, maxScore: row.max_score, createdAt: row.created_at,
      learner: { id: row.learner_id, name: row.learner_name },
      submission: row.submission_id ? {
        id: row.submission_id, number: row.submission_number, text: row.response_text, status: row.submission_status, score: row.score,
        feedback: row.feedback, submittedAt: row.submitted_at, reviewedAt: row.reviewed_at, files: row.files,
      } : null,
    }));
  }

  app.get("/api/teach/work", ...parentOnly, async (req, res) => {
    const learners = await myLearners(req);
    const chosen = req.query.learnerId ? learners.filter((learner) => learner.id === Number(req.query.learnerId)) : learners;
    noStore(res);
    res.json({ work: await parentWork(req, chosen.map((learner) => learner.id)) });
  });

  app.post("/api/teach/work", ...parentOnly, async (req, res) => {
    const checked = normalizeWork(req.body);
    if (checked.error) return bad(res, checked.error);
    const work = checked.value;
    const learners = await myLearners(req);
    const chosen = learners.filter((learner) => work.learnerIds.includes(learner.id));
    if (chosen.length !== work.learnerIds.length) return bad(res, "You can only set work for your own children.", 403);
    let goal = null;
    if (work.goalId) {
      goal = await goalPlan(req, work.goalId);
      if (!goal || !work.learnerIds.includes(goal.plan.learner_id)) return bad(res, "Choose a goal for one of these children.");
    }
    const itemId = crypto.randomUUID();
    const description = [work.subjectName ? `Subject: ${work.subjectName}` : "", work.description].filter(Boolean).join("\n\n");
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const course = await homeCourse(client, req);
      await client.query(
        `INSERT INTO schoolwork_items(id,tenant_id,course_id,created_by,kind,title,description,due_at,max_score)
         VALUES ($1,$2,$3,$4,'assignment',$5,$6,$7,$8)`,
        [itemId, req.user.tenant_id, course.id, req.user.id, work.title, description, work.dueAt, work.maxScore],
      );
      for (const learner of chosen) {
        await client.query("INSERT INTO schoolwork_recipients(item_id,tenant_id,learner_id) VALUES ($1,$2,$3)", [itemId, req.user.tenant_id, learner.id]);
      }
      if (goal) await client.query("INSERT INTO home_goal_links(goal_id,kind,ref_id) VALUES ($1,'work',$2) ON CONFLICT DO NOTHING", [goal.goal.id, itemId]);
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
    for (const learner of chosen) await notify(learner.id, "New work from your parent", `${work.title} · due ${new Date(work.dueAt).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: KARACHI })}`);
    await audit(req, "home_teaching.work.assign", "schoolwork_item", itemId, { learners: chosen.length });
    broadcast({ type: "schoolwork-updated", tenantId: req.user.tenant_id });
    changed([req.user.id]);
    res.status(201).json({ id: itemId, message: `Work set for ${chosen.map((learner) => learner.name).join(", ")}.` });
  });

  /* ================= Phase 3: portfolio ================= */

  async function portfolioFor(req, learner) {
    const [entries, work] = await Promise.all([
      pool.query(
        `SELECT e.*,g.title goal_title FROM home_portfolio_entries e LEFT JOIN home_plan_goals g ON g.id=e.goal_id
         WHERE e.learner_id=$1 ORDER BY e.entry_date DESC,e.created_at DESC`,
        [learner.id],
      ),
      // Checked (graded) work, from any teacher or the parent, goes in automatically.
      pool.query(
        `SELECT s.id submission_id,i.id item_id,i.title,i.max_score,s.score,s.feedback,s.reviewed_at,c.title course_title,c.subject,rv.name reviewer,
                COALESCE((SELECT jsonb_agg(jsonb_build_object('id',file.id,'name',file.original_name) ORDER BY file.original_name)
                  FROM schoolwork_submission_files sf JOIN uploads file ON file.id=sf.upload_id WHERE sf.submission_id=s.id),'[]'::jsonb) files
         FROM schoolwork_submissions s JOIN schoolwork_items i ON i.id=s.item_id JOIN learning_courses c ON c.id=i.course_id
         LEFT JOIN users rv ON rv.id=s.reviewed_by
         WHERE s.learner_id=$1 AND s.status='graded'
           AND s.submission_number=(SELECT MAX(x.submission_number) FROM schoolwork_submissions x WHERE x.item_id=s.item_id AND x.learner_id=s.learner_id)
         ORDER BY s.reviewed_at DESC`,
        [learner.id],
      ),
    ]);
    const materialIds = [...new Set(entries.rows.flatMap((row) => row.material_ids))];
    const materials = materialIds.length ? (await pool.query(
      `SELECT m.id,m.title,up.original_name,up.mime_type FROM learning_materials m JOIN uploads up ON up.id=m.upload_id
       WHERE m.id=ANY($1::uuid[]) AND (m.owner_id=$2 OR EXISTS (SELECT 1 FROM learning_material_shares s WHERE s.material_id=m.id AND s.user_id=$2))`,
      [materialIds, req.user.id],
    )).rows : [];
    return [
      ...entries.rows.map((row) => ({
        kind: "entry", id: row.id, title: row.title, subjectName: row.subject_name, goal: row.goal_id ? { id: row.goal_id, title: row.goal_title } : null,
        note: row.note, date: day(row.entry_date), rating: row.rating, parentComment: row.parent_comment,
        files: row.material_ids.map((id) => materials.find((item) => item.id === id)).filter(Boolean)
          .map((item) => ({ materialId: item.id, name: item.original_name, title: item.title, isImage: /^image\//.test(item.mime_type) })),
      })),
      ...work.rows.map((row) => ({
        kind: "work", id: row.submission_id, itemId: row.item_id, title: row.title,
        subjectName: row.course_title === "Home teaching" || row.course_title === "Lesson plan homework" ? "" : row.subject || "",
        note: row.feedback || "", date: row.reviewed_at ? new Date(row.reviewed_at).toISOString().slice(0, 10) : null,
        score: row.score, maxScore: row.max_score, reviewer: row.reviewer || "",
        files: row.files.map((file) => ({ submissionId: row.submission_id, uploadId: file.id, name: file.name })),
      })),
    ].sort((a, b) => String(b.date || "").localeCompare(String(a.date || "")));
  }

  app.get("/api/teach/portfolio", ...parentOnly, async (req, res) => {
    const learner = await myLearner(req, req.query.learnerId);
    if (!learner) return bad(res, "Choose your child.", 404);
    const goals = (await pool.query(
      `SELECT g.id,g.title,g.subject_name FROM home_plan_goals g JOIN home_learning_plans p ON p.id=g.plan_id
       WHERE p.learner_id=$1 AND p.status='active' ORDER BY g.subject_name,g.target_date NULLS LAST`,
      [learner.id],
    )).rows;
    noStore(res);
    res.json({ learner, entries: await portfolioFor(req, learner), goals: goals.map((row) => ({ id: row.id, title: row.title, subjectName: row.subject_name })) });
  });

  async function checkMaterials(req, ids) {
    if (!ids?.length) return true;
    const ok = await pool.query("SELECT COUNT(*)::int count FROM learning_materials WHERE id=ANY($1::uuid[]) AND owner_id=$2", [ids, req.user.id]);
    return ok.rows[0].count === ids.length;
  }

  app.post("/api/teach/portfolio", ...parentOnly, async (req, res) => {
    const learner = await myLearner(req, req.body?.learnerId);
    if (!learner) return bad(res, "Choose your child.", 404);
    const checked = normalizePortfolio(req.body);
    if (checked.error) return bad(res, checked.error);
    const entry = checked.value;
    if (!await checkMaterials(req, entry.materialIds)) return bad(res, "Attach your own files only.");
    if (entry.goalId) {
      const goal = await goalPlan(req, entry.goalId);
      if (!goal || goal.plan.learner_id !== learner.id) return bad(res, "Choose one of this child's goals.");
    }
    const saved = await pool.query(
      `INSERT INTO home_portfolio_entries(tenant_id,learner_id,title,subject_name,goal_id,note,entry_date,material_ids,rating,parent_comment,created_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING id`,
      [req.user.tenant_id, learner.id, entry.title, entry.subjectName, entry.goalId || null, entry.note || "", entry.entryDate,
        entry.materialIds || [], entry.rating || null, entry.parentComment || "", req.user.id],
    );
    await audit(req, "home_teaching.portfolio.add", "home_portfolio_entry", saved.rows[0].id);
    changed([req.user.id]);
    res.status(201).json({ id: saved.rows[0].id, message: "Added to the portfolio." });
  });

  async function myEntry(req, id) {
    if (!isUuid(id)) return null;
    const row = (await pool.query("SELECT * FROM home_portfolio_entries WHERE id=$1", [id])).rows[0];
    return row && await myLearner(req, row.learner_id) ? row : null;
  }

  app.patch("/api/teach/portfolio/:id", ...parentOnly, async (req, res) => {
    const row = await myEntry(req, req.params.id);
    if (!row) return bad(res, "Entry not found.", 404);
    const checked = normalizePortfolio(req.body, { partial: true });
    if (checked.error) return bad(res, checked.error);
    const value = checked.value;
    if (value.materialIds && !await checkMaterials(req, value.materialIds.filter((id) => !row.material_ids.includes(id)))) return bad(res, "Attach your own files only.");
    if (value.goalId) {
      const goal = await goalPlan(req, value.goalId);
      if (!goal || goal.plan.learner_id !== row.learner_id) return bad(res, "Choose one of this child's goals.");
    }
    const columns = { title: "title", subjectName: "subject_name", entryDate: "entry_date", goalId: "goal_id", note: "note", materialIds: "material_ids", rating: "rating", parentComment: "parent_comment" };
    const sets = [];
    const params = [];
    for (const [key, column] of Object.entries(columns)) {
      if (value[key] === undefined) continue;
      params.push(value[key]);
      sets.push(`${column}=$${params.length}`);
    }
    if (!sets.length) return bad(res, "Nothing to change.");
    params.push(row.id);
    await pool.query(`UPDATE home_portfolio_entries SET ${sets.join(",")},updated_at=NOW() WHERE id=$${params.length}`, params);
    changed([req.user.id]);
    res.json({ message: "Portfolio entry saved." });
  });

  app.delete("/api/teach/portfolio/:id", ...parentOnly, async (req, res) => {
    const row = await myEntry(req, req.params.id);
    if (!row) return bad(res, "Entry not found.", 404);
    await pool.query("DELETE FROM home_portfolio_entries WHERE id=$1", [row.id]);
    changed([req.user.id]);
    res.json({ message: "Entry removed from the portfolio. Its files stay in My materials." });
  });

  /* ================= Phase 4: starting checks ================= */

  function checkView(row, { forStudent = false } = {}) {
    return {
      id: row.id, subjectName: row.subject_name, subjectId: row.subject_id, mode: row.mode, status: row.status,
      score: row.score, total: row.total, percent: row.percent, level: row.level, note: forStudent ? "" : row.note,
      checkedOn: day(row.checked_on), createdAt: row.created_at, completedAt: row.completed_at,
      questionCount: Array.isArray(row.questions) ? row.questions.length : 0,
      ...(forStudent && row.status === "waiting" ? { questions: practiceForLearner(row.questions) } : {}),
    };
  }

  app.get("/api/teach/checks", ...parentOnly, async (req, res) => {
    const learner = await myLearner(req, req.query.learnerId);
    if (!learner) return bad(res, "Choose your child.", 404);
    const rows = (await pool.query("SELECT * FROM home_starting_checks WHERE learner_id=$1 ORDER BY created_at DESC", [learner.id])).rows;
    const subjects = await subjectChapters(learner.subjectIds, learner.medium);
    const chapterIds = subjects.flatMap((subject) => subject.chapters.map((chapter) => chapter.id));
    const quizCounts = chapterIds.length ? (await pool.query(
      `SELECT ch.id chapter_id,SUM(jsonb_array_length(cc.content->'questions'))::int questions FROM chapter_content cc JOIN curriculum_chapters ch ON ch.id=cc.chapter_id
       WHERE cc.chapter_id=ANY($1::uuid[]) AND cc.kind='practice' AND cc.status='approved' GROUP BY ch.id`,
      [chapterIds],
    )).rows : [];
    noStore(res);
    res.json({
      learner,
      checks: rows.map((row) => checkView(row)),
      quizSubjects: subjects.map((subject) => ({
        subjectId: subject.subjectId, subjectName: subject.subjectName,
        questions: quizCounts.filter((row) => subject.chapters.some((chapter) => chapter.id === row.chapter_id)).reduce((sum, row) => sum + row.questions, 0),
      })),
    });
  });

  app.post("/api/teach/checks/offline", ...parentOnly, async (req, res) => {
    const checked = normalizeOfflineCheck(req.body);
    if (checked.error) return bad(res, checked.error);
    const value = checked.value;
    const learner = await myLearner(req, value.learnerId);
    if (!learner) return bad(res, "That child isn't linked to your account.", 404);
    const percent = value.total ? Math.round((value.score / value.total) * 100) : null;
    await pool.query(
      `INSERT INTO home_starting_checks(tenant_id,learner_id,subject_name,mode,status,score,total,percent,level,note,checked_on,created_by,completed_at)
       VALUES ($1,$2,$3,'offline','done',$4,$5,$6,$7,$8,$9,$10,NOW())`,
      [req.user.tenant_id, learner.id, value.subjectName, value.score, value.total, percent, value.level, value.note, value.checkedOn, req.user.id],
    );
    await audit(req, "home_teaching.check.offline", "user", String(learner.id), { level: value.level });
    changed([req.user.id]);
    res.status(201).json({ message: "Starting check saved." });
  });

  // A short quiz from the approved Practice questions of the subject's chapters; the child takes it.
  app.post("/api/teach/checks/quiz", ...parentOnly, async (req, res) => {
    const learner = await myLearner(req, req.body?.learnerId);
    if (!learner) return bad(res, "Choose your child.", 404);
    const subjectId = req.body?.subjectId;
    const count = Number(req.body?.questionCount || 10);
    if (!isUuid(subjectId) || !learner.subjectIds.includes(subjectId)) return bad(res, "Choose one of your child's subjects.");
    if (!Number.isInteger(count) || count < 5 || count > 20) return bad(res, "Choose 5 to 20 questions.");
    const [subject] = await subjectChapters([subjectId], learner.medium);
    const chapterIds = (subject?.chapters || []).map((chapter) => chapter.id);
    const content = chapterIds.length ? (await pool.query(
      `SELECT cc.content->'questions' questions FROM chapter_content cc JOIN curriculum_chapters ch ON ch.id=cc.chapter_id
       WHERE cc.chapter_id=ANY($1::uuid[]) AND cc.kind='practice' AND cc.status='approved' ORDER BY ch.number,cc.updated_at DESC`,
      [chapterIds],
    )).rows : [];
    const questions = pickQuestions(content.map((row) => (Array.isArray(row.questions) ? row.questions : [])), count);
    if (questions.length < 3) {
      return bad(res, `There aren't enough approved Practice questions for ${subject?.subjectName || "this subject"} yet. Record an offline check instead.`, 409);
    }
    const saved = await pool.query(
      `INSERT INTO home_starting_checks(tenant_id,learner_id,subject_name,subject_id,mode,status,questions,total,created_by)
       VALUES ($1,$2,$3,$4,'quiz','waiting',$5::jsonb,$6,$7) RETURNING id`,
      [req.user.tenant_id, learner.id, subject.subjectName, subjectId, JSON.stringify(questions), questions.length, req.user.id],
    );
    await notify(learner.id, "A starting check is waiting for you", `${subject.subjectName}: ${questions.length} questions. Open "Starting checks" in your menu.`);
    await audit(req, "home_teaching.check.quiz", "home_starting_check", saved.rows[0].id, { questions: questions.length });
    changed([req.user.id, learner.id]);
    res.status(201).json({ message: `Quiz of ${questions.length} questions sent to ${learner.name}.` });
  });

  app.delete("/api/teach/checks/:id", ...parentOnly, async (req, res) => {
    if (!isUuid(req.params.id)) return bad(res, "Check not found.", 404);
    const row = (await pool.query("SELECT id,learner_id FROM home_starting_checks WHERE id=$1", [req.params.id])).rows[0];
    if (!row || !await myLearner(req, row.learner_id)) return bad(res, "Check not found.", 404);
    await pool.query("DELETE FROM home_starting_checks WHERE id=$1", [row.id]);
    changed([req.user.id, row.learner_id]);
    res.json({ message: "Starting check removed." });
  });

  app.get("/api/teach/my-checks", authenticate, requireRole("student"), async (req, res) => {
    const rows = (await pool.query("SELECT * FROM home_starting_checks WHERE learner_id=$1 AND mode='quiz' ORDER BY status DESC,created_at DESC", [req.user.id])).rows;
    noStore(res);
    res.json({ checks: rows.map((row) => checkView(row, { forStudent: true })) });
  });

  app.post("/api/teach/my-checks/:id", authenticate, requireRole("student"), async (req, res) => {
    if (!isUuid(req.params.id)) return bad(res, "Check not found.", 404);
    const row = (await pool.query("SELECT * FROM home_starting_checks WHERE id=$1 AND learner_id=$2 AND mode='quiz'", [req.params.id, req.user.id])).rows[0];
    if (!row) return bad(res, "Check not found.", 404);
    if (row.status !== "waiting") return bad(res, "You've already done this check.", 409);
    const answers = req.body?.answers && typeof req.body.answers === "object" ? req.body.answers : {};
    const marked = markPractice(row.questions, answers);
    const level = levelFromPercent(marked.percent);
    await pool.query(
      `UPDATE home_starting_checks SET status='done',answers=$1::jsonb,score=$2,total=$3,percent=$4,level=$5,checked_on=(NOW() AT TIME ZONE '${KARACHI}')::date,completed_at=NOW()
       WHERE id=$6`,
      [JSON.stringify(answers), marked.score, marked.total, marked.percent, level, row.id],
    );
    for (const guardian of (await pool.query("SELECT guardian_id FROM family_links WHERE learner_id=$1 AND revoked_at IS NULL", [req.user.id])).rows) {
      await notify(guardian.guardian_id, "Starting check finished", `${req.user.name} finished the ${row.subject_name} check: ${marked.score} of ${marked.total}.`);
      changed([guardian.guardian_id]);
    }
    changed([req.user.id]);
    res.json({ message: "Thanks! Your parent can see how you did.", score: marked.score, total: marked.total });
  });

  /* ================= Phase 4: reports ================= */

  async function planContaining(learnerId, onDay) {
    const row = (await pool.query(
      `SELECT id,title,start_date,end_date FROM home_learning_plans WHERE learner_id=$1 AND start_date<=$2 AND end_date>=$2
       ORDER BY status,start_date DESC LIMIT 1`,
      [learnerId, onDay],
    )).rows[0];
    return row ? { id: row.id, title: row.title, startDate: day(row.start_date), endDate: day(row.end_date) } : null;
  }

  async function buildReport(learner, period, onDay) {
    const plan = await planContaining(learner.id, onDay);
    const range = reportRange(period, onDay, plan);
    if (range.error) return range;
    const { start, end } = range;
    const [logs, lessons, goals, checks, portfolio, work] = await Promise.all([
      pool.query(
        `SELECT day::text,subject_name,minutes,status,plan_id FROM home_teaching_log WHERE learner_id=$1 AND day BETWEEN $2 AND $3`,
        [learner.id, start, end],
      ),
      // Taught lessons count too (time = the lesson's length) unless the log already has them.
      pool.query(
        `SELECT p.id,(p.scheduled_at AT TIME ZONE '${KARACHI}')::date::text AS day,COALESCE(p.duration_minutes,0) duration_minutes,
                COALESCE(NULLIF(p.subject_name,''),s.name,'Other') subject_name
         FROM lesson_plans p JOIN lesson_plan_learners l ON l.plan_id=p.id AND l.learner_id=$1
         LEFT JOIN curriculum_chapters ch ON ch.id=p.chapter_id LEFT JOIN curriculum_books b ON b.id=ch.book_id LEFT JOIN curriculum_subjects s ON s.id=b.subject_id
         WHERE p.status='taught' AND p.author_role<>'student' AND COALESCE(l.attendance,'present')='present'
           AND (p.scheduled_at AT TIME ZONE '${KARACHI}')::date BETWEEN $2 AND $3`,
        [learner.id, start, end],
      ),
      pool.query(
        `SELECT g.subject_name,g.title,g.status,g.target_date,g.achieved_at FROM home_plan_goals g JOIN home_learning_plans p ON p.id=g.plan_id
         WHERE p.learner_id=$1 AND p.start_date<=$3 AND p.end_date>=$2 ORDER BY g.subject_name,g.target_date NULLS LAST`,
        [learner.id, start, end],
      ),
      pool.query(
        `SELECT subject_name,level,percent,score,total,mode,COALESCE(checked_on,completed_at::date)::text AS on_day FROM home_starting_checks
         WHERE learner_id=$1 AND status='done' AND COALESCE(checked_on,completed_at::date)<=$2 ORDER BY COALESCE(checked_on,completed_at::date),completed_at`,
        [learner.id, end],
      ),
      pool.query(
        `SELECT title,subject_name,rating,entry_date::text AS on_day FROM home_portfolio_entries WHERE learner_id=$1 AND entry_date BETWEEN $2 AND $3
         ORDER BY CASE rating WHEN 'excellent' THEN 0 WHEN 'good' THEN 1 ELSE 2 END,entry_date DESC`,
        [learner.id, start, end],
      ),
      pool.query(
        `SELECT i.title,i.max_score,latest.status,latest.score FROM schoolwork_recipients r JOIN schoolwork_items i ON i.id=r.item_id
         LEFT JOIN LATERAL (SELECT s.status,s.score FROM schoolwork_submissions s WHERE s.item_id=i.id AND s.learner_id=r.learner_id ORDER BY s.submission_number DESC LIMIT 1) latest ON TRUE
         WHERE r.learner_id=$1 AND i.status='published' AND (i.due_at AT TIME ZONE '${KARACHI}')::date BETWEEN $2 AND $3`,
        [learner.id, start, end],
      ),
    ]);
    const loggedPlans = new Set(logs.rows.map((row) => row.plan_id).filter(Boolean));
    const done = [
      ...logs.rows.filter((row) => row.status === "done").map((row) => ({ day: row.day, subject: row.subject_name, minutes: row.minutes })),
      ...lessons.rows.filter((row) => !loggedPlans.has(row.id)).map((row) => ({ day: row.day, subject: row.subject_name, minutes: row.duration_minutes })),
    ];
    const bySubject = new Map();
    for (const row of done) bySubject.set(row.subject, (bySubject.get(row.subject) || 0) + row.minutes);
    const firstLatest = new Map();
    for (const row of checks.rows) {
      const key = row.subject_name;
      const entry = firstLatest.get(key) || { subjectName: key, first: null, latest: null };
      const view = { level: row.level, percent: row.percent, score: row.score, total: row.total, mode: row.mode, day: row.on_day };
      if (!entry.first) entry.first = view;
      entry.latest = view;
      firstLatest.set(key, entry);
    }
    const graded = work.rows.filter((row) => row.status === "graded");
    return {
      learner: { id: learner.id, name: learner.name, grade: learner.grade, board: learner.board },
      period, label: range.label, start, end, plan,
      hours: {
        totalMinutes: done.reduce((sum, row) => sum + row.minutes, 0),
        bySubject: [...bySubject].map(([subject, minutes]) => ({ subject, minutes })).sort((a, b) => b.minutes - a.minutes),
      },
      schoolDays: new Set(done.map((row) => row.day)).size,
      skipped: logs.rows.filter((row) => row.status === "skipped").length,
      goals: {
        total: goals.rows.length,
        achieved: goals.rows.filter((row) => row.status === "achieved").length,
        inProgress: goals.rows.filter((row) => row.status === "in_progress").length,
        list: goals.rows.map((row) => ({ subjectName: row.subject_name, title: row.title, status: row.status, targetDate: day(row.target_date) })),
      },
      checks: [...firstLatest.values()],
      portfolio: { count: portfolio.rows.length, highlights: portfolio.rows.slice(0, 6).map((row) => ({ title: row.title, subjectName: row.subject_name, rating: row.rating, day: row.on_day })) },
      work: {
        assigned: work.rows.length, checked: graded.length,
        averagePercent: graded.length ? Math.round(graded.reduce((sum, row) => sum + (row.score / row.max_score) * 100, 0) / graded.length) : null,
      },
      generatedAt: new Date().toISOString(),
    };
  }

  app.get("/api/teach/report", ...parentOnly, async (req, res) => {
    const learner = await myLearner(req, req.query.learnerId);
    if (!learner) return bad(res, "Choose your child.", 404);
    const period = reportPeriods.includes(req.query.period) ? req.query.period : "week";
    const onDay = dayValue(String(req.query.date || "")) || await today();
    const report = await buildReport(learner, period, onDay);
    if (report.error) return bad(res, report.error, 409);
    noStore(res);
    res.json({ report, teachers: (await connectedTeachers([learner.id])).map(({ id, name }) => ({ id, name })) });
  });

  async function shareReport(req, learner, teacherId, period, onDay) {
    if (!await teacherConnected(teacherId, learner.id)) return { error: "You can only share with a teacher connected to this child." };
    const report = await buildReport(learner, period, onDay);
    if (report.error) return report;
    const saved = await pool.query(
      "INSERT INTO home_shared_reports(learner_id,teacher_id,period,snapshot,shared_by) VALUES ($1,$2,$3,$4::jsonb,$5) RETURNING id",
      [learner.id, teacherId, period, JSON.stringify(report), req.user.id],
    );
    await notify(teacherId, "A family shared a report", `${req.user.name} shared ${learner.name}'s ${period === "week" ? "weekly" : period === "term" ? "term" : "yearly"} report. Open "Shared by families" in your menu.`);
    changed([teacherId]);
    return { id: saved.rows[0].id };
  }

  app.post("/api/teach/report/share", ...parentOnly, async (req, res) => {
    const learner = await myLearner(req, req.body?.learnerId);
    if (!learner) return bad(res, "Choose your child.", 404);
    const teacherId = Number(req.body?.teacherId);
    const period = reportPeriods.includes(req.body?.period) ? req.body.period : "week";
    const onDay = dayValue(String(req.body?.date || "")) || await today();
    const shared = await shareReport(req, learner, teacherId, period, onDay);
    if (shared.error) return bad(res, shared.error);
    await audit(req, "home_teaching.report.share", "home_shared_report", shared.id);
    res.status(201).json({ message: "Report shared with the teacher." });
  });

  // Teachers: plans and reports families shared with them.
  app.get("/api/teach/shared", authenticate, requireRole("teacher", "tutor"), async (req, res) => {
    const plans = (await pool.query(
      `SELECT p.* FROM home_learning_plans p WHERE $1=ANY(p.shared_with) AND EXISTS (
         SELECT 1 FROM educator_connection_requests c WHERE c.teacher_id=$1 AND c.learner_id=p.learner_id AND c.status='accepted')
       ORDER BY p.updated_at DESC`,
      [req.user.id],
    )).rows;
    const reports = (await pool.query(
      `SELECT r.id,r.period,r.snapshot,r.created_at,u.name shared_by FROM home_shared_reports r LEFT JOIN users u ON u.id=r.shared_by
       WHERE r.teacher_id=$1 AND EXISTS (SELECT 1 FROM educator_connection_requests c WHERE c.teacher_id=$1 AND c.learner_id=r.learner_id AND c.status='accepted')
       ORDER BY r.created_at DESC LIMIT 50`,
      [req.user.id],
    )).rows;
    const learners = (await pool.query("SELECT id,name FROM users WHERE id=ANY($1::int[])", [[...new Set(plans.map((plan) => plan.learner_id))]])).rows;
    noStore(res);
    res.json({
      plans: (await plansView(plans, { access: "teacher", userId: req.user.id })).map((plan) => ({ ...plan, learner: learners.find((row) => row.id === plan.learnerId) || null })),
      reports: reports.map((row) => ({ id: row.id, period: row.period, report: row.snapshot, at: row.created_at, sharedBy: row.shared_by || "" })),
    });
  });

  /* ================= Phase 5: Today ================= */

  app.get("/api/teach/today", ...parentOnly, async (req, res) => {
    const learners = (await myLearners(req)).filter((learner) => learner.teachingOn);
    const ids = learners.map((learner) => learner.id);
    const onDay = await today();
    const weekStart = mondayOf(onDay);
    const [lessons, logs, weekLogs, weekLessons, setup] = ids.length ? await Promise.all([
      pool.query(
        `SELECT p.id,p.title,p.status,p.scheduled_at,p.duration_minutes,p.author_id,l.learner_id,
                COALESCE(NULLIF(p.subject_name,''),s.name,'') subject_name,u.name author_name
         FROM lesson_plans p JOIN lesson_plan_learners l ON l.plan_id=p.id LEFT JOIN users u ON u.id=p.author_id
         LEFT JOIN curriculum_chapters ch ON ch.id=p.chapter_id LEFT JOIN curriculum_books b ON b.id=ch.book_id LEFT JOIN curriculum_subjects s ON s.id=b.subject_id
         WHERE l.learner_id=ANY($1::int[]) AND p.status IN ('scheduled','taught','missed')
           AND (p.scheduled_at AT TIME ZONE '${KARACHI}')::date=$2 ORDER BY p.scheduled_at`,
        [ids, onDay],
      ),
      pool.query("SELECT learner_id,plan_id,title,subject_name,minutes,status FROM home_teaching_log WHERE learner_id=ANY($1::int[]) AND day=$2", [ids, onDay]),
      pool.query(
        `SELECT learner_id,subject_name,SUM(minutes)::int minutes FROM home_teaching_log WHERE learner_id=ANY($1::int[]) AND status='done' AND day BETWEEN $2 AND $3
         GROUP BY learner_id,subject_name`,
        [ids, weekStart, addDaysTo(weekStart, 6)],
      ),
      pool.query(
        `SELECT l.learner_id,COALESCE(NULLIF(p.subject_name,''),s.name,'Other') subject_name,COALESCE(SUM(p.duration_minutes),0)::int minutes
         FROM lesson_plans p JOIN lesson_plan_learners l ON l.plan_id=p.id
         LEFT JOIN curriculum_chapters ch ON ch.id=p.chapter_id LEFT JOIN curriculum_books b ON b.id=ch.book_id LEFT JOIN curriculum_subjects s ON s.id=b.subject_id
         WHERE l.learner_id=ANY($1::int[]) AND p.status='taught' AND p.author_role<>'student' AND COALESCE(l.attendance,'present')='present'
           AND (p.scheduled_at AT TIME ZONE '${KARACHI}')::date BETWEEN $2 AND $3
           AND NOT EXISTS (SELECT 1 FROM home_teaching_log g WHERE g.plan_id=p.id AND g.learner_id=l.learner_id)
         GROUP BY l.learner_id,2`,
        [ids, weekStart, addDaysTo(weekStart, 6)],
      ),
      pool.query(
        `SELECT u.id,
           EXISTS (SELECT 1 FROM home_school_profiles p WHERE p.learner_id=u.id) profile,
           EXISTS (SELECT 1 FROM home_school_permissions p WHERE p.learner_id=u.id) permissions,
           EXISTS (SELECT 1 FROM home_starting_checks c WHERE c.learner_id=u.id AND c.status='done') checked,
           EXISTS (SELECT 1 FROM home_learning_plans l WHERE l.learner_id=u.id AND l.status='active') planned
         FROM users u WHERE u.id=ANY($1::int[])`,
        [ids],
      ),
    ]) : [{ rows: [] }, { rows: [] }, { rows: [] }, { rows: [] }, { rows: [] }];
    const work = await parentWork(req, ids);
    noStore(res);
    res.json({
      day: onDay,
      learners: learners.map((learner) => {
        const own = setup.rows.find((row) => row.id === learner.id) || {};
        const hours = new Map();
        for (const row of [...weekLogs.rows, ...weekLessons.rows].filter((item) => item.learner_id === learner.id)) {
          hours.set(row.subject_name, (hours.get(row.subject_name) || 0) + row.minutes);
        }
        return {
          id: learner.id, name: learner.name, grade: learner.grade, subjects: learner.subjects,
          lessons: lessons.rows.filter((row) => row.learner_id === learner.id).map((row) => {
            const log = logs.rows.find((item) => item.plan_id === row.id && item.learner_id === learner.id);
            return {
              id: row.id, title: row.title, status: row.status, scheduledAt: row.scheduled_at, minutes: row.duration_minutes, subjectName: row.subject_name,
              mine: row.author_id === req.user.id, author: row.author_name || "", logged: log ? { status: log.status, minutes: log.minutes } : null,
            };
          }),
          activities: logs.rows.filter((row) => row.learner_id === learner.id && !row.plan_id).map((row) => ({ title: row.title, subjectName: row.subject_name, minutes: row.minutes, status: row.status })),
          toCheck: work.filter((item) => item.learner.id === learner.id && item.submission?.status === "submitted").map((item) => ({ id: item.id, title: item.title, submittedAt: item.submission.submittedAt })),
          weekMinutes: [...hours].map(([subject, minutes]) => ({ subject, minutes })).sort((a, b) => b.minutes - a.minutes),
          setup: { profile: Boolean(own.profile), permissions: Boolean(own.permissions), check: Boolean(own.checked), plan: Boolean(own.planned) },
        };
      }),
      otherChildren: (await myLearners(req)).filter((learner) => !learner.teachingOn).map((learner) => ({ id: learner.id, name: learner.name })),
    });
  });

  /* ================= Timetable and attendance (A68) ================= */

  // One register for a linked child: lessons (attendance marked by the teacher or parent), live classes
  // (present when the child joined), and activities from the Teach log. Works for every linked child.
  // An absence on a holiday or a day that isn't a school day (Academic year) becomes "day_off".
  async function attendanceSessions(learnerId, start, end, calendar) {
    const [lessons, live, logs, notes] = await Promise.all([
      pool.query(
        `SELECT p.id,p.title,p.status,p.scheduled_at,COALESCE(p.duration_minutes,0) duration_minutes,p.author_id,p.author_role,p.live_class_id,l.attendance,u.name author_name,
                COALESCE(NULLIF(p.subject_name,''),s.name,'Other') subject_name
         FROM lesson_plans p JOIN lesson_plan_learners l ON l.plan_id=p.id AND l.learner_id=$1
         LEFT JOIN users u ON u.id=p.author_id
         LEFT JOIN curriculum_chapters ch ON ch.id=p.chapter_id LEFT JOIN curriculum_books b ON b.id=ch.book_id LEFT JOIN curriculum_subjects s ON s.id=b.subject_id
         WHERE p.status IN ('scheduled','taught','missed') AND p.author_role<>'student' AND (p.scheduled_at AT TIME ZONE '${KARACHI}')::date BETWEEN $2 AND $3`,
        [learnerId, start, end],
      ),
      pool.query(
        `SELECT c.id,c.title,c.subject,c.scheduled_at,c.duration_minutes,c.status,c.teacher_id,u.name teacher_name,a.seconds_attended,a.joined_at
         FROM live_classes c JOIN live_class_participants p ON p.class_id=c.id AND p.user_id=$1
         LEFT JOIN users u ON u.id=c.teacher_id
         LEFT JOIN live_class_attendance a ON a.class_id=c.id AND a.user_id=$1
         WHERE c.status<>'cancelled' AND (c.scheduled_at AT TIME ZONE '${KARACHI}')::date BETWEEN $2 AND $3`,
        [learnerId, start, end],
      ),
      pool.query(
        `SELECT g.id,g.day::text AS day,g.title,g.subject_name,g.minutes,g.status,g.plan_id,u.name logged_by
         FROM home_teaching_log g LEFT JOIN users u ON u.id=g.logged_by WHERE g.learner_id=$1 AND g.day BETWEEN $2 AND $3`,
        [learnerId, start, end],
      ),
      pool.query("SELECT kind,ref_id,note,created_at FROM home_attendance_notes WHERE learner_id=$1", [learnerId]),
    ]);
    const now = Date.now();
    const dayOf = (at) => new Date(at).toLocaleDateString("en-CA", { timeZone: KARACHI });
    const noteFor = (kind, id) => notes.rows.find((row) => row.kind === kind && row.ref_id === id) || null;
    const excusedOr = (kind, id, status) => {
      const note = noteFor(kind, id);
      return status === "absent" && note ? { status: "excused", reason: note.note } : { status, reason: note && status === "absent" ? note.note : "" };
    };
    const linkedLive = new Set(lessons.rows.map((row) => row.live_class_id).filter(Boolean));
    const sessions = [];
    for (const row of lessons.rows) {
      const log = logs.rows.find((entry) => entry.plan_id === row.id);
      const past = new Date(row.scheduled_at).getTime() + row.duration_minutes * 60000 <= now;
      let status;
      if (log?.status === "skipped") status = "skipped";
      else if (row.status === "taught") status = row.attendance === "absent" ? "absent" : row.attendance === "present" || log ? "present" : "not_marked";
      else if (row.status === "missed") status = "not_held";
      else status = past ? "not_marked" : "upcoming";
      const marked = excusedOr("lesson", row.id, status);
      sessions.push({
        kind: "lesson", id: row.id, title: row.title, subjectName: row.subject_name, at: row.scheduled_at, day: dayOf(row.scheduled_at),
        minutes: status === "present" ? (log?.minutes || row.duration_minutes) : 0, plannedMinutes: row.duration_minutes,
        with: row.author_role === "parent" ? "Home lesson" : row.author_name || "", home: row.author_role === "parent", authorId: row.author_id,
        lessonStatus: row.status, ...marked,
      });
    }
    for (const row of live.rows.filter((item) => !linkedLive.has(item.id))) {
      let status;
      if (row.status === "ended") status = row.joined_at ? "present" : "absent";
      else if (row.status === "live") status = row.joined_at ? "present" : "in_progress";
      else status = new Date(row.scheduled_at).getTime() + row.duration_minutes * 60000 <= now ? "not_held" : "upcoming";
      const marked = excusedOr("live", row.id, status);
      sessions.push({
        kind: "live", id: row.id, title: row.title, subjectName: row.subject || "Other", at: row.scheduled_at, day: dayOf(row.scheduled_at),
        minutes: status === "present" ? Math.round((row.seconds_attended || 0) / 60) : 0, plannedMinutes: row.duration_minutes,
        with: row.teacher_name || "", home: false, ...marked,
      });
    }
    for (const row of logs.rows.filter((item) => !item.plan_id)) {
      sessions.push({
        kind: "activity", id: row.id, title: row.title, subjectName: row.subject_name, at: null, day: row.day,
        minutes: row.status === "done" ? row.minutes : 0, plannedMinutes: row.minutes, with: "Home activity", home: true,
        status: row.status === "done" ? "present" : "skipped", reason: "",
      });
    }
    for (const item of sessions.filter((entry) => entry.status === "absent")) {
      const off = dayOff(calendar, item.day);
      if (off) Object.assign(item, { status: "day_off", reason: off.title });
    }
    return sessions.sort((a, b) => a.day.localeCompare(b.day) || String(a.at || "").localeCompare(String(b.at || "")));
  }

  function attendanceSummary(sessions) {
    const count = (status) => sessions.filter((item) => item.status === status).length;
    const present = count("present");
    const absent = count("absent");
    const bySubject = new Map();
    for (const item of sessions.filter((entry) => ["present", "absent", "excused"].includes(entry.status))) {
      const row = bySubject.get(item.subjectName) || { subject: item.subjectName, present: 0, total: 0, minutes: 0 };
      row.total += 1;
      if (item.status === "present") { row.present += 1; row.minutes += item.minutes; }
      bySubject.set(item.subjectName, row);
    }
    return {
      present, absent, excused: count("excused"), notMarked: count("not_marked"), notHeld: count("not_held"), skipped: count("skipped"), upcoming: count("upcoming"), dayOff: count("day_off"),
      // Excused absences and days off don't lower the rate.
      rate: present + absent ? Math.round((present / (present + absent)) * 100) : null,
      learningDays: new Set(sessions.filter((item) => item.status === "present").map((item) => item.day)).size,
      minutes: sessions.reduce((sum, item) => sum + item.minutes, 0),
      bySubject: [...bySubject.values()].sort((a, b) => b.total - a.total),
    };
  }

  app.get("/api/teach/attendance", ...parentOnly, async (req, res) => {
    const learner = await myLearner(req, req.query.learnerId);
    if (!learner) return bad(res, "Choose your child.", 404);
    const start = dayValue(String(req.query.start || ""));
    const end = dayValue(String(req.query.end || ""));
    if (!start || !end || end < start) return bad(res, "Choose the dates.");
    if (daysBetween(start, end) > 400) return bad(res, "Choose up to about 13 months.");
    const calendar = await loadCalendar(pool, learner.id);
    const sessions = await attendanceSessions(learner.id, start, end, calendar);
    noStore(res);
    res.json({ learner, start, end, sessions, summary: attendanceSummary(sessions), daysOff: daysOffBetween(calendar, start, end) });
  });

  async function absentSession(learnerId, kind, refId) {
    if (!["lesson", "live"].includes(kind) || !isUuid(refId)) return null;
    const row = kind === "lesson"
      ? (await pool.query(
        `SELECT p.title,p.author_id,p.author_role,l.attendance,p.status,p.scheduled_at FROM lesson_plans p JOIN lesson_plan_learners l ON l.plan_id=p.id AND l.learner_id=$2 WHERE p.id=$1`,
        [refId, learnerId],
      )).rows[0]
      : (await pool.query(
        `SELECT c.title,c.teacher_id author_id,'teacher' author_role,c.status,c.scheduled_at,EXISTS (SELECT 1 FROM live_class_attendance a WHERE a.class_id=c.id AND a.user_id=$2) joined
         FROM live_classes c JOIN live_class_participants p ON p.class_id=c.id AND p.user_id=$2 WHERE c.id=$1`,
        [refId, learnerId],
      )).rows[0];
    if (!row) return null;
    const absent = kind === "lesson" ? row.status === "taught" && row.attendance === "absent" : row.status === "ended" && !row.joined;
    return absent ? row : null;
  }

  app.put("/api/teach/attendance/excuse", ...parentOnly, async (req, res) => {
    const learner = await myLearner(req, req.body?.learnerId);
    if (!learner) return bad(res, "Choose your child.", 404);
    const { kind, refId } = req.body || {};
    const note = String(req.body?.note || "").replace(/\s+/g, " ").trim();
    if (note.length < 3 || note.length > 500) return bad(res, "Write the reason (3 to 500 characters).");
    const session = await absentSession(learner.id, kind, refId);
    if (!session) return bad(res, "Only an absence can be excused.", 409);
    await pool.query(
      `INSERT INTO home_attendance_notes(learner_id,kind,ref_id,note,set_by) VALUES ($1,$2,$3,$4,$5)
       ON CONFLICT (learner_id,kind,ref_id) DO UPDATE SET note=EXCLUDED.note,set_by=EXCLUDED.set_by,created_at=NOW()`,
      [learner.id, kind, refId, note, req.user.id],
    );
    if (session.author_id && session.author_id !== req.user.id && session.author_role !== "parent") {
      await notify(session.author_id, "Absence reason from a family", `${req.user.name}: ${learner.name} missed "${session.title}". Reason: ${note}`);
    }
    await audit(req, "home_teaching.attendance.excuse", kind === "lesson" ? "lesson_plan" : "live_class", refId, { learnerId: learner.id });
    changed([req.user.id]);
    res.json({ message: "Absence marked as excused." });
  });

  app.delete("/api/teach/attendance/excuse", ...parentOnly, async (req, res) => {
    const learner = await myLearner(req, req.query.learnerId);
    if (!learner) return bad(res, "Choose your child.", 404);
    if (!["lesson", "live"].includes(req.query.kind) || !isUuid(String(req.query.refId || ""))) return bad(res, "Choose the session again.");
    await pool.query("DELETE FROM home_attendance_notes WHERE learner_id=$1 AND kind=$2 AND ref_id=$3", [learner.id, req.query.kind, req.query.refId]);
    changed([req.user.id]);
    res.json({ message: "Reason removed. It counts as an absence again." });
  });

  /* ================= Phase 5: help requests ================= */

  // A teacher request counts as replied once the teacher writes in the family's chat after it was sent.
  async function helpView(rows) {
    if (!rows.length) return [];
    const ids = rows.map((row) => row.id);
    const [replies, people] = await Promise.all([
      pool.query(
        `SELECT r.id,r.request_id,r.body,r.created_at,u.name author_name,u.role author_role,u.id author_id FROM home_help_replies r
         LEFT JOIN users u ON u.id=r.author_id WHERE r.request_id=ANY($1::uuid[]) ORDER BY r.created_at`,
        [ids],
      ),
      pool.query("SELECT id,name FROM users WHERE id=ANY($1::int[])", [[...new Set(rows.flatMap((row) => [row.teacher_id, row.learner_id, row.guardian_id]).filter(Boolean))]]),
    ]);
    const name = (id) => people.rows.find((row) => row.id === id)?.name || "";
    const views = [];
    for (const row of rows) {
      let teacherReplied = false;
      let conversationId = null;
      if (row.target === "teacher" && row.teacher_id) {
        const chat = (await pool.query(
          `SELECT c.id,EXISTS (SELECT 1 FROM conversation_messages m WHERE m.conversation_id=c.id AND m.sender_id=c.teacher_id AND m.created_at>$3) replied
           FROM conversations c WHERE c.teacher_id=$1 AND c.family_id=$2`,
          [row.teacher_id, row.guardian_id, row.created_at],
        )).rows[0];
        teacherReplied = Boolean(chat?.replied);
        conversationId = chat?.id || null;
      }
      const own = replies.rows.filter((reply) => reply.request_id === row.id);
      const replied = row.target === "teacher" ? teacherReplied : own.some((reply) => reply.author_id !== row.guardian_id);
      views.push({
        id: row.id, topic: row.topic, topicLabel: helpTopics[row.topic] || row.topic, details: row.details, target: row.target,
        teacher: row.teacher_id ? { id: row.teacher_id, name: name(row.teacher_id) } : null,
        learner: row.learner_id ? { id: row.learner_id, name: name(row.learner_id) } : null,
        guardian: { id: row.guardian_id, name: name(row.guardian_id) },
        planId: row.plan_id, reportId: row.report_id, conversationId,
        status: row.status === "closed" ? "closed" : replied ? "replied" : "sent",
        createdAt: row.created_at, closedAt: row.closed_at,
        replies: own.map((reply) => ({ id: reply.id, body: reply.body, at: reply.created_at, author: { name: reply.author_name || "Former user", role: reply.author_role || "" } })),
      });
    }
    return views;
  }

  app.get("/api/teach/help", ...parentOnly, async (req, res) => {
    const rows = (await pool.query("SELECT * FROM home_help_requests WHERE guardian_id=$1 ORDER BY created_at DESC LIMIT 100", [req.user.id])).rows;
    const learners = await myLearners(req);
    const [teachers, plans] = await Promise.all([
      connectedTeachers(learners.map((learner) => learner.id)),
      learners.length ? pool.query("SELECT id,learner_id,title FROM home_learning_plans WHERE learner_id=ANY($1::int[]) AND status='active' ORDER BY start_date DESC", [learners.map((learner) => learner.id)]) : { rows: [] },
    ]);
    noStore(res);
    res.json({
      requests: await helpView(rows),
      learners: learners.map((learner) => ({ id: learner.id, name: learner.name })),
      teachers,
      plans: plans.rows.map((row) => ({ id: row.id, learnerId: row.learner_id, title: row.title })),
    });
  });

  // Teacher requests: the browser first sends the message through Messages, then records it here.
  app.post("/api/teach/help", ...parentOnly, async (req, res) => {
    const checked = normalizeHelp(req.body);
    if (checked.error) return bad(res, checked.error);
    const value = checked.value;
    const learner = value.learnerId ? await myLearner(req, value.learnerId) : null;
    if (value.learnerId && !learner) return bad(res, "That child isn't linked to your account.", 404);
    if (value.target === "teacher") {
      if (!learner) return bad(res, "Choose the child the teacher is connected to.");
      if (!await teacherConnected(value.teacherId, learner.id)) return bad(res, "That teacher isn't connected to this child.");
    }
    if (value.planId) {
      const plan = await planRow(value.planId);
      if (await planAccess(req, plan) !== "parent" || (learner && plan.learner_id !== learner.id)) return bad(res, "Choose one of this child's plans.");
      if (value.target === "teacher" && !plan.shared_with.includes(value.teacherId)) {
        await pool.query("UPDATE home_learning_plans SET shared_with=array_append(shared_with,$1),updated_at=NOW() WHERE id=$2", [value.teacherId, plan.id]);
      }
    }
    let reportId = null;
    if (value.reportPeriod && value.target === "teacher") {
      const shared = await shareReport(req, learner, value.teacherId, value.reportPeriod, await today());
      if (shared.error) return bad(res, shared.error);
      reportId = shared.id;
    }
    const saved = await pool.query(
      `INSERT INTO home_help_requests(tenant_id,guardian_id,learner_id,topic,details,target,teacher_id,plan_id,report_id)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id`,
      [req.user.tenant_id, req.user.id, learner?.id || null, value.topic, value.details, value.target, value.teacherId, value.planId, reportId],
    );
    if (value.target === "admin") {
      const admins = (await pool.query(
        "SELECT id FROM users WHERE is_active AND ((role='admin' AND tenant_id=$1) OR role='system')",
        [req.user.tenant_id],
      )).rows;
      for (const admin of admins) await notify(admin.id, "A family asked for help", `${req.user.name}: ${helpTopics[value.topic]}. Open Family help requests.`);
      changed(admins.map((admin) => admin.id));
    } else {
      changed([value.teacherId]);
    }
    await audit(req, "home_teaching.help.create", "home_help_request", saved.rows[0].id, { target: value.target });
    changed([req.user.id]);
    res.status(201).json({ message: value.target === "teacher" ? "Sent to the teacher in Messages." : "Sent to the academy team. You'll see their reply here." });
  });

  async function helpRow(req, id) {
    if (!isUuid(id)) return null;
    const row = (await pool.query("SELECT * FROM home_help_requests WHERE id=$1", [id])).rows[0];
    if (!row) return null;
    if (req.user.role === "parent") return row.guardian_id === req.user.id ? row : null;
    if (req.user.role === "system") return row.target === "admin" ? row : null;
    if (req.user.role === "admin") return row.target === "admin" && row.tenant_id === req.user.tenant_id ? row : null;
    return null;
  }

  app.post("/api/teach/help/:id/close", authenticate, requireRole("parent", "admin", "system"), async (req, res) => {
    const row = await helpRow(req, req.params.id);
    if (!row) return bad(res, "Request not found.", 404);
    await pool.query("UPDATE home_help_requests SET status='closed',closed_at=NOW() WHERE id=$1", [row.id]);
    if (req.user.role !== "parent") await notify(row.guardian_id, "Help request closed", "The academy team closed your help request.");
    changed([row.guardian_id, req.user.id]);
    res.json({ message: "Request closed." });
  });

  app.post("/api/teach/help/:id/replies", authenticate, requireRole("parent", "admin", "system"), async (req, res) => {
    const row = await helpRow(req, req.params.id);
    if (!row || row.target !== "admin") return bad(res, "Request not found.", 404);
    if (row.status === "closed") return bad(res, "This request is closed.", 409);
    const body = typeof req.body?.body === "string" ? req.body.body.trim() : "";
    if (!body || body.length > 2000) return bad(res, "Write a reply of up to 2,000 characters.");
    await pool.query("INSERT INTO home_help_replies(request_id,author_id,body) VALUES ($1,$2,$3)", [row.id, req.user.id, body]);
    if (req.user.role === "parent") {
      const admins = (await pool.query("SELECT id FROM users WHERE is_active AND ((role='admin' AND tenant_id=$1) OR role='system')", [row.tenant_id])).rows;
      changed(admins.map((admin) => admin.id));
    } else {
      await notify(row.guardian_id, "Reply to your help request", `${req.user.name} replied: ${body.slice(0, 140)}`);
    }
    changed([row.guardian_id, req.user.id]);
    res.status(201).json({ message: "Reply sent." });
  });

  // Academy admins (their organization) and the Super Admin (all): requests sent to the academy team.
  app.get("/api/teach/help-admin", authenticate, requireRole("admin", "system"), async (req, res) => {
    const rows = (await pool.query(
      `SELECT * FROM home_help_requests WHERE target='admin' AND ($1::boolean OR tenant_id=$2)
       ORDER BY (status='open') DESC,created_at DESC LIMIT 200`,
      [req.user.role === "system", req.user.tenant_id],
    )).rows;
    noStore(res);
    res.json({ requests: await helpView(rows) });
  });
}

module.exports = { registerHomeTeachingRoutes, setupHomeTeaching, homePermissionAllows };
