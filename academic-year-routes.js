"use strict";

// Academic year (Parent portal → Teach → Academic year, route #academic-year).
//  - A parent sets each linked child's school year: dates, school days, terms, holidays and breaks.
//  - School days are the same ones as in Home-school setup (home_school_profiles.school_days).
//  - The timetables mark the days off, attendance doesn't count them as absences, and the learning
//    plan offers the terms. Those screens read the calendar through loadCalendar() below.
const {
  MAX_DATES, normalizeYear, normalizeYearDate, termClash, outsideYear, overlaps, showDay, dayOff, yearProgress, nowOrNext,
} = require("./academic-year");
const { isUuid, dayValue } = require("./home-teaching");

const KARACHI = "Asia/Karachi";

const academicYearSchemaSql = `
  CREATE TABLE IF NOT EXISTS home_academic_years (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id INTEGER NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    learner_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    start_date DATE NOT NULL,
    end_date DATE NOT NULL CHECK (end_date > start_date),
    updated_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );
  CREATE INDEX IF NOT EXISTS idx_home_academic_years_learner ON home_academic_years(learner_id, start_date);
  CREATE TABLE IF NOT EXISTS home_academic_dates (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    year_id UUID NOT NULL REFERENCES home_academic_years(id) ON DELETE CASCADE,
    kind TEXT NOT NULL CHECK (kind IN ('term','holiday')),
    title TEXT NOT NULL,
    start_date DATE NOT NULL,
    end_date DATE NOT NULL CHECK (end_date >= start_date),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );
  CREATE INDEX IF NOT EXISTS idx_home_academic_dates_year ON home_academic_dates(year_id, start_date);
`;

async function setupAcademicYear(pool) {
  await pool.query(academicYearSchemaSql);
}

// A child's school years (oldest first) with their terms and holidays, and the school days.
async function loadCalendar(db, learnerId) {
  const [years, dates, profile] = await Promise.all([
    db.query(
      "SELECT id,title,start_date::text \"startDate\",end_date::text \"endDate\" FROM home_academic_years WHERE learner_id=$1 ORDER BY start_date",
      [learnerId],
    ),
    db.query(
      `SELECT d.id,d.year_id,d.kind,d.title,d.start_date::text "startDate",d.end_date::text "endDate" FROM home_academic_dates d
       JOIN home_academic_years y ON y.id=d.year_id WHERE y.learner_id=$1 ORDER BY d.start_date,d.end_date,d.title`,
      [learnerId],
    ),
    db.query("SELECT school_days FROM home_school_profiles WHERE learner_id=$1", [learnerId]),
  ]);
  const own = (yearId, kind) => dates.rows.filter((row) => row.year_id === yearId && row.kind === kind)
    .map(({ id, title, startDate, endDate }) => ({ id, title, startDate, endDate }));
  return {
    schoolDays: profile.rows[0]?.school_days || [],
    years: years.rows.map((year) => ({ ...year, terms: own(year.id, "term"), holidays: own(year.id, "holiday") })),
  };
}

async function todayInPakistan(db) {
  return (await db.query(`SELECT (NOW() AT TIME ZONE '${KARACHI}')::date::text AS day`)).rows[0].day;
}

function registerAcademicYearRoutes(app, { pool, authenticate, requireRole, audit, broadcast }) {
  const parentOnly = [authenticate, requireRole("parent")];
  const bad = (res, error, status = 400) => res.status(status).json({ error });

  async function myChildren(req) {
    return (await pool.query(
      `SELECT u.id,u.name,u.tenant_id FROM family_links f JOIN users u ON u.id=f.learner_id
       WHERE f.guardian_id=$1 AND f.revoked_at IS NULL AND u.role='student' AND u.is_demo=false ORDER BY u.name`,
      [req.user.id],
    )).rows;
  }

  const myChild = async (req, raw) => (await myChildren(req)).find((child) => child.id === Number(raw)) || null;

  // A year of one of this parent's children, with the child and the child's calendar, or null.
  async function myYear(req, id) {
    if (!isUuid(id)) return null;
    const row = (await pool.query("SELECT learner_id FROM home_academic_years WHERE id=$1", [id])).rows[0];
    const child = row && await myChild(req, row.learner_id);
    if (!child) return null;
    const calendar = await loadCalendar(pool, child.id);
    return { child, calendar, year: calendar.years.find((year) => year.id === id) };
  }

  async function myDate(req, id) {
    if (!isUuid(id)) return null;
    const row = (await pool.query("SELECT year_id,kind FROM home_academic_dates WHERE id=$1", [id])).rows[0];
    const found = row && await myYear(req, row.year_id);
    return found ? { ...found, kind: row.kind } : null;
  }

  async function changed(learnerId) {
    const guardians = (await pool.query("SELECT guardian_id FROM family_links WHERE learner_id=$1 AND revoked_at IS NULL", [learnerId])).rows;
    for (const userId of new Set([learnerId, ...guardians.map((row) => row.guardian_id)])) broadcast({ type: "teach-updated", userId });
  }

  const saveSchoolDays = (db, child, days, userId) => db.query(
    `INSERT INTO home_school_profiles(learner_id,tenant_id,school_days,updated_by) VALUES ($1,$2,$3,$4)
     ON CONFLICT (learner_id) DO UPDATE SET school_days=EXCLUDED.school_days,updated_by=EXCLUDED.updated_by,updated_at=NOW()`,
    [child.id, child.tenant_id, days, userId],
  );

  async function inTransaction(work) {
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const result = await work(client);
      await client.query("COMMIT");
      return result;
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }

  const yearInWay = (calendar, value, ignoreId = null) => calendar.years.find((year) => year.id !== ignoreId && overlaps(year, value));
  const inWayMessage = (child, year) => `${child.name} already has the school year ${year.title} (${showDay(year.startDate)} to ${showDay(year.endDate)}) on some of these dates.`;

  app.get("/api/teach/academic-year", ...parentOnly, async (req, res) => {
    const children = await myChildren(req);
    const child = children.find((item) => item.id === Number(req.query.learnerId));
    if (!child) return bad(res, "Choose one of your linked children.", 404);
    const [calendar, today] = await Promise.all([loadCalendar(pool, child.id), todayInPakistan(pool)]);
    const others = await Promise.all(children.filter((item) => item.id !== child.id).map(async (item) => ({
      id: item.id, name: item.name,
      years: (await loadCalendar(pool, item.id)).years.map(({ id, title, startDate, endDate }) => ({ id, title, startDate, endDate })),
    })));
    res.set("Cache-Control", "no-store");
    res.json({
      today,
      schoolDays: calendar.schoolDays,
      years: calendar.years.map((year) => ({
        ...year, progress: yearProgress(calendar, year, today), term: nowOrNext(year.terms, today), holiday: nowOrNext(year.holidays, today),
      })),
      otherChildren: others,
    });
  });

  // Is this day off for the child? The timetable asks before a lesson is added or moved.
  app.get("/api/teach/day-off", ...parentOnly, async (req, res) => {
    const child = await myChild(req, req.query.learnerId);
    if (!child) return bad(res, "Choose one of your linked children.", 404);
    const day = dayValue(String(req.query.day || ""));
    if (!day) return bad(res, "Choose the day.");
    res.set("Cache-Control", "no-store");
    res.json({ day, off: dayOff(await loadCalendar(pool, child.id), day) });
  });

  app.post("/api/teach/academic-year", ...parentOnly, async (req, res) => {
    const child = await myChild(req, req.body?.learnerId);
    if (!child) return bad(res, "Choose one of your linked children.", 404);
    const { value, error } = normalizeYear(req.body);
    if (error) return bad(res, error);
    const inWay = yearInWay(await loadCalendar(pool, child.id), value);
    if (inWay) return bad(res, inWayMessage(child, inWay), 409);
    const id = await inTransaction(async (client) => {
      const saved = (await client.query(
        "INSERT INTO home_academic_years(tenant_id,learner_id,title,start_date,end_date,updated_by) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id",
        [child.tenant_id, child.id, value.title, value.startDate, value.endDate, req.user.id],
      )).rows[0].id;
      if (value.schoolDays) await saveSchoolDays(client, child, value.schoolDays, req.user.id);
      return saved;
    });
    await audit(req, "home_teaching.academic_year.create", "home_academic_year", id, { learnerId: child.id });
    await changed(child.id);
    res.status(201).json({ id, message: "School year saved. Now add the terms and holidays." });
  });

  app.patch("/api/teach/academic-year/:id", ...parentOnly, async (req, res) => {
    const found = await myYear(req, req.params.id);
    if (!found) return bad(res, "School year not found.", 404);
    const { value, error } = normalizeYear(req.body);
    if (error) return bad(res, error);
    const inWay = yearInWay(found.calendar, value, found.year.id);
    if (inWay) return bad(res, inWayMessage(found.child, inWay), 409);
    const outside = outsideYear(found.year, value);
    if (outside.length) {
      return bad(res, `${outside.map((item) => `"${item.title}"`).join(", ")} ${outside.length === 1 ? "is" : "are"} outside the new dates. Change or delete ${outside.length === 1 ? "it" : "them"} first.`, 409);
    }
    await inTransaction(async (client) => {
      await client.query(
        "UPDATE home_academic_years SET title=$2,start_date=$3,end_date=$4,updated_by=$5,updated_at=NOW() WHERE id=$1",
        [found.year.id, value.title, value.startDate, value.endDate, req.user.id],
      );
      if (value.schoolDays) await saveSchoolDays(client, found.child, value.schoolDays, req.user.id);
    });
    await audit(req, "home_teaching.academic_year.update", "home_academic_year", found.year.id, { learnerId: found.child.id });
    await changed(found.child.id);
    res.json({ message: "School year saved." });
  });

  app.delete("/api/teach/academic-year/:id", ...parentOnly, async (req, res) => {
    const found = await myYear(req, req.params.id);
    if (!found) return bad(res, "School year not found.", 404);
    await pool.query("DELETE FROM home_academic_years WHERE id=$1", [found.year.id]);
    await audit(req, "home_teaching.academic_year.delete", "home_academic_year", found.year.id, { learnerId: found.child.id });
    await changed(found.child.id);
    res.json({ message: "School year deleted." });
  });

  // Copies a year, its terms, holidays and school days to the parent's other children.
  app.post("/api/teach/academic-year/:id/copy", ...parentOnly, async (req, res) => {
    const found = await myYear(req, req.params.id);
    if (!found) return bad(res, "School year not found.", 404);
    const { child, calendar, year } = found;
    const ids = [...new Set((Array.isArray(req.body?.learnerIds) ? req.body.learnerIds : []).map(Number))].filter((id) => id !== child.id);
    const targets = (await myChildren(req)).filter((item) => ids.includes(item.id));
    if (!targets.length || targets.length !== ids.length) return bad(res, "Choose at least one of your other children.");
    if (req.body.replace !== true) {
      for (const target of targets) {
        const inWay = yearInWay(await loadCalendar(pool, target.id), year);
        if (inWay) return bad(res, inWayMessage(target, inWay), 409);
      }
    }
    await inTransaction(async (client) => {
      for (const target of targets) {
        await client.query("DELETE FROM home_academic_years WHERE learner_id=$1 AND start_date<=$3 AND end_date>=$2", [target.id, year.startDate, year.endDate]);
        const copy = (await client.query(
          "INSERT INTO home_academic_years(tenant_id,learner_id,title,start_date,end_date,updated_by) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id",
          [target.tenant_id, target.id, year.title, year.startDate, year.endDate, req.user.id],
        )).rows[0].id;
        await client.query(
          "INSERT INTO home_academic_dates(year_id,kind,title,start_date,end_date) SELECT $1,kind,title,start_date,end_date FROM home_academic_dates WHERE year_id=$2",
          [copy, year.id],
        );
        await saveSchoolDays(client, target, calendar.schoolDays, req.user.id);
      }
    });
    for (const target of targets) {
      await audit(req, "home_teaching.academic_year.copy", "home_academic_year", year.id, { learnerId: target.id });
      await changed(target.id);
    }
    res.json({ message: `Copied to ${targets.map((target) => target.name).join(", ")}.` });
  });

  /* ---------- terms and holidays ---------- */

  function checkDate(body, found, ignoreId = null) {
    const { value, error } = normalizeYearDate(body, found.year);
    if (error) return { error };
    const clash = value.kind === "term" ? termClash(found.year.terms, value, ignoreId) : null;
    if (clash) return { error: `These dates overlap with "${clash.title}" (${showDay(clash.startDate)} to ${showDay(clash.endDate)}).` };
    return { value };
  }

  app.post("/api/teach/academic-year/:id/dates", ...parentOnly, async (req, res) => {
    const found = await myYear(req, req.params.id);
    if (!found) return bad(res, "School year not found.", 404);
    if (found.year.terms.length + found.year.holidays.length >= MAX_DATES) return bad(res, `A school year can have up to ${MAX_DATES} terms and holidays.`);
    const { value, error } = checkDate(req.body, found);
    if (error) return bad(res, error);
    const id = (await pool.query(
      "INSERT INTO home_academic_dates(year_id,kind,title,start_date,end_date) VALUES ($1,$2,$3,$4,$5) RETURNING id",
      [found.year.id, value.kind, value.title, value.startDate, value.endDate],
    )).rows[0].id;
    await audit(req, `home_teaching.academic_year.${value.kind}_add`, "home_academic_year", found.year.id, { learnerId: found.child.id });
    await changed(found.child.id);
    res.status(201).json({ id, message: value.kind === "term" ? "Term added." : "Holiday added. It now shows in the timetable." });
  });

  app.patch("/api/teach/academic-dates/:id", ...parentOnly, async (req, res) => {
    const found = await myDate(req, req.params.id);
    if (!found) return bad(res, "That date was not found.", 404);
    const { value, error } = checkDate({ ...req.body, kind: found.kind }, found, req.params.id);
    if (error) return bad(res, error);
    await pool.query("UPDATE home_academic_dates SET title=$2,start_date=$3,end_date=$4 WHERE id=$1", [req.params.id, value.title, value.startDate, value.endDate]);
    await audit(req, `home_teaching.academic_year.${value.kind}_update`, "home_academic_year", found.year.id, { learnerId: found.child.id });
    await changed(found.child.id);
    res.json({ message: value.kind === "term" ? "Term saved." : "Holiday saved." });
  });

  app.delete("/api/teach/academic-dates/:id", ...parentOnly, async (req, res) => {
    const found = await myDate(req, req.params.id);
    if (!found) return bad(res, "That date was not found.", 404);
    await pool.query("DELETE FROM home_academic_dates WHERE id=$1", [req.params.id]);
    await audit(req, `home_teaching.academic_year.${found.kind}_delete`, "home_academic_year", found.year.id, { learnerId: found.child.id });
    await changed(found.child.id);
    res.json({ message: found.kind === "term" ? "Term deleted." : "Holiday deleted." });
  });
}

module.exports = { registerAcademicYearRoutes, setupAcademicYear, loadCalendar, todayInPakistan };
