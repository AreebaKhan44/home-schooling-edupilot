// GET /api/search?q= : the "Search anything" bar. Returns only records the
// signed-in person can already open, a few of each kind.

const { searchPatterns, searchSql, matchesSearch } = require("./search-text");

const perGroup = 5;
const families = ["student", "parent"];
const educators = ["teacher", "tutor"];
const managers = ["admin", "system"];
const isUuid = (value) => /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(String(value ?? ""));
const join = (...parts) => parts.filter(Boolean).join(" · ");

function registerPortalSearchRoutes(app, { pool, authenticate, searchTeachers }) {
  const run = async (sql, params) => (await pool.query(sql, params)).rows;

  // Yourself (student), your children (parent) or your connected learners (teacher, tutor).
  async function learnersOf(user) {
    const select = `SELECT u.id,u.name,fa.profile->'academicProfile' academic FROM users u
      LEFT JOIN family_account_applications fa ON fa.user_id=u.id AND fa.role='student'`;
    if (user.role === "student") return run(`${select} WHERE u.id=$1`, [user.id]);
    if (user.role === "parent") {
      return run(`${select} JOIN family_links f ON f.learner_id=u.id
        WHERE f.guardian_id=$1 AND f.revoked_at IS NULL AND u.is_active ORDER BY u.name`, [user.id]);
    }
    if (educators.includes(user.role)) {
      return run(`${select} JOIN educator_connection_requests e ON e.learner_id=u.id
        WHERE e.teacher_id=$1 AND e.status='accepted' AND u.is_active ORDER BY u.name`, [user.id]);
    }
    return [];
  }

  function learnerItems(learners, patterns) {
    return learners.map(({ id, name, academic }) => {
      const detail = join(academic?.grade && `Class ${academic.grade}`.replace(/^Class (\D)/, "$1"), academic?.board);
      return { id, title: name, detail };
    }).filter((item) => matchesSearch(`${item.title} ${item.detail}`, patterns)).slice(0, perGroup);
  }

  async function lessons(user, learnerIds, patterns) {
    const params = [user.id, families.includes(user.role) ? learnerIds : []];
    const match = searchSql("concat_ws(' ',p.title,p.subject_name,c.title)", patterns, params);
    return (await run(
      `SELECT p.id,COALESCE(NULLIF(p.title,''),'Untitled lesson') title,p.subject_name subject,p.status,p.scheduled_at at FROM lesson_plans p
       LEFT JOIN curriculum_chapters c ON c.id=p.chapter_id
       WHERE NOT p.is_sample AND ${match} AND (p.author_id=$1 OR (p.status IN ('scheduled','taught','missed')
         AND EXISTS (SELECT 1 FROM lesson_plan_learners l WHERE l.plan_id=p.id AND l.learner_id=ANY($2::int[]))))
       ORDER BY p.scheduled_at DESC NULLS LAST,p.updated_at DESC LIMIT ${perGroup}`, params,
    )).map(({ id, title, subject, status, at }) => ({ id, title, detail: subject, status, at }));
  }

  async function schoolwork(user, learnerIds, patterns) {
    const params = [user.tenant_id, user.id, families.includes(user.role) ? learnerIds : []];
    const match = searchSql("concat_ws(' ',i.title,i.subject,c.title,c.subject)", patterns, params);
    return (await run(
      `SELECT i.id,i.kind,i.title,COALESCE(c.subject,i.subject) subject,i.due_at at FROM schoolwork_items i
       JOIN users creator ON creator.id=i.created_by AND creator.is_demo=false
       LEFT JOIN learning_courses c ON c.id=i.course_id AND c.tenant_id=i.tenant_id
       WHERE i.tenant_id=$1 AND i.status='published' AND ${match}
         AND (i.created_by=$2 OR EXISTS (SELECT 1 FROM schoolwork_recipients r WHERE r.item_id=i.id AND r.learner_id=ANY($3::int[])))
       ORDER BY i.due_at DESC NULLS LAST LIMIT ${perGroup}`, params,
    )).map(({ id, kind, title, subject, at }) => ({ id, kind, title, detail: subject, at }));
  }

  async function liveClasses(user, learnerIds, patterns) {
    const params = [user.tenant_id, user.id, families.includes(user.role) ? learnerIds : []];
    const match = searchSql("concat_ws(' ',c.title,c.subject,u.name)", patterns, params);
    return (await run(
      `SELECT c.id,c.title,c.subject,u.name teacher,c.scheduled_at at FROM live_classes c JOIN users u ON u.id=c.teacher_id
       WHERE c.tenant_id=$1 AND u.is_demo=false AND ${match} AND (c.teacher_id=$2 OR EXISTS (
         SELECT 1 FROM live_class_participants p WHERE p.class_id=c.id AND (p.user_id=$2 OR p.user_id=ANY($3::int[]))))
       ORDER BY c.scheduled_at DESC LIMIT ${perGroup}`, params,
    )).map(({ id, title, subject, teacher, at }) => ({ id, title, detail: join(subject, teacher), at }));
  }

  async function courses(user, learnerIds, patterns) {
    const params = [user.tenant_id, user.id, learnerIds];
    const match = searchSql("concat_ws(' ',c.title,c.subject,c.grade,c.curriculum)", patterns, params);
    const visible = managers.includes(user.role) ? "TRUE" : "(c.status='published' OR c.created_by=$2)";
    return (await run(
      `SELECT c.id,c.title,c.subject,c.grade,EXISTS (SELECT 1 FROM learning_enrollments e
         WHERE e.course_id=c.id AND e.status='active' AND e.learner_id=ANY($3::int[])) joined
       FROM learning_courses c WHERE c.tenant_id=$1 AND ($2::int IS NOT NULL) AND ${visible} AND ${match}
       ORDER BY joined DESC,c.title LIMIT ${perGroup}`, params,
    )).map(({ id, title, subject, grade, joined }) => ({ id, title, detail: join(subject, grade, joined && "Joined") }));
  }

  // Subjects and chapters of the learners' own class only.
  async function syllabus(learners, patterns) {
    const bySubject = new Map();
    for (const learner of learners) {
      for (const id of Array.isArray(learner.academic?.subjectIds) ? learner.academic.subjectIds : []) {
        if (isUuid(id) && !bySubject.has(id)) bySubject.set(id, learner.id);
      }
    }
    const ids = [...bySubject.keys()];
    if (!ids.length) return { subjects: [], chapters: [] };
    const subjectParams = [ids];
    const chapterParams = [ids];
    const [subjects, chapters] = await Promise.all([
      run(`SELECT s.id,s.name,b.short_name board FROM curriculum_subjects s JOIN curriculum_boards b ON b.id=s.board_id
           WHERE s.id=ANY($1::uuid[]) AND s.status='approved' AND ${searchSql("concat_ws(' ',s.name,s.grade_code)", patterns, subjectParams)}
           ORDER BY s.name LIMIT ${perGroup}`, subjectParams),
      run(`SELECT c.id,c.number,c.title,s.id "subjectId",s.name subject,b.medium FROM curriculum_chapters c
           JOIN curriculum_books b ON b.id=c.book_id JOIN curriculum_subjects s ON s.id=b.subject_id
           WHERE s.id=ANY($1::uuid[]) AND s.status='approved' AND b.status='approved' AND c.status='approved'
             AND ${searchSql("concat_ws(' ',c.title,s.name,s.grade_code,'chapter',c.number)", patterns, chapterParams)}
           ORDER BY s.name,b.title,c.number LIMIT ${perGroup}`, chapterParams),
    ]);
    return {
      subjects: subjects.map((row) => ({ id: row.id, title: row.name, detail: row.board, learnerId: bySubject.get(row.id) })),
      chapters: chapters.map((row) => ({
        id: row.id, title: `Ch ${row.number}: ${row.title}`, detail: join(row.subject, row.medium),
        subjectId: row.subjectId, learnerId: bySubject.get(row.subjectId),
      })),
    };
  }

  async function people(user, patterns) {
    if (user.is_demo) return [];
    const params = [user.role === "system", user.tenant_id];
    const match = searchSql("concat_ws(' ',u.name,u.email)", patterns, params);
    return (await run(
      `SELECT u.id,u.name,u.email,u.role FROM users u WHERE u.is_demo=false AND u.role IN ('teacher','tutor','parent','student')
         AND ($1::boolean OR u.tenant_id=$2) AND ${match} ORDER BY u.name LIMIT ${perGroup}`, params,
    )).map(({ id, name, email, role }) => ({ id, title: name, detail: join(role[0].toUpperCase() + role.slice(1), email), role, email }));
  }

  app.get("/api/search", authenticate, async (req, res) => {
    res.set("Cache-Control", "no-store");
    const query = String(req.query.q || "").trim();
    const patterns = searchPatterns(query);
    if ([...query].length < 2 || !patterns.length) return res.json({ groups: [] });
    const { user } = req;
    const learning = [...families, ...educators].includes(user.role);
    const learners = await learnersOf(user);
    const learnerIds = learners.map((learner) => learner.id);
    const none = Promise.resolve([]);
    const [lessonItems, workItems, classItems, courseItems, syllabusItems, teacherItems, peopleItems] = await Promise.all([
      learning ? lessons(user, learnerIds, patterns) : none,
      learning ? schoolwork(user, learnerIds, patterns) : none,
      learning ? liveClasses(user, learnerIds, patterns) : none,
      families.includes(user.role) ? courses(user, learnerIds, patterns) : none,
      families.includes(user.role) ? syllabus(learners, patterns) : { subjects: [], chapters: [] },
      families.includes(user.role) ? searchTeachers(user, patterns, perGroup) : none,
      managers.includes(user.role) ? people(user, patterns) : none,
    ]);
    const groups = [
      ["learners", user.role === "student" ? [] : learnerItems(learners, patterns)],
      ["people", peopleItems], ["subjects", syllabusItems.subjects], ["chapters", syllabusItems.chapters],
      ["lessons", lessonItems], ["classes", classItems], ["schoolwork", workItems],
      ["courses", courseItems], ["teachers", teacherItems],
    ];
    res.json({ groups: groups.filter(([, items]) => items.length).map(([kind, items]) => ({ kind, items })) });
  });
}

module.exports = { registerPortalSearchRoutes };
