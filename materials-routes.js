"use strict";

// My materials, in every portal.
//  - Students, parents, teachers and tutors add files from their device, share them
//    with linked people, and review them together: the owner sends a file to one
//    linked person, who edits it (a new version, a lesson plan) and sends it back;
//    the owner approves it or asks for changes; the reviewer then finalizes it,
//    which shares it with the child. Every version is kept.
//  - Admins and the Super Admin publish files to a board / class / subject /
//    chapter. The Super Admin's appear in every academy, an admin's in their own;
//    learners on that curriculum, their parents and their teachers see them.
// Files are not virus-scanned; the type is checked from the file's bytes.
const crypto = require("crypto");
const fs = require("fs");
const path = require("path");
const { Transform } = require("stream");
const { pipeline } = require("stream/promises");
const { normalizeAttachmentName, formatAttachmentLimit } = require("./upload-validation");
const { gradeLabel } = require("./curriculum-library");
const {
  materialTypes, materialHeaderBytes, materialQuotaBytes, materialAccept,
  detectMaterialFile, normalizeMaterialDetails, normalizeComment,
  materialRoles, publishesToCurriculum, inReview, reviewMove, canEditMaterial,
} = require("./materials");

const materialsSchemaSql = `
  CREATE TABLE IF NOT EXISTS learning_materials (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id INTEGER NOT NULL REFERENCES tenants(id),
    owner_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    upload_id INTEGER NOT NULL REFERENCES uploads(id),
    title TEXT NOT NULL CHECK (length(title) BETWEEN 1 AND 160),
    note TEXT NOT NULL DEFAULT '' CHECK (length(note) <= 2000),
    learner_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    subject TEXT NOT NULL DEFAULT '' CHECK (length(subject) <= 120),
    chapter_id UUID REFERENCES curriculum_chapters(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );
  ALTER TABLE learning_materials ADD COLUMN IF NOT EXISTS scope TEXT NOT NULL DEFAULT 'personal' CHECK (scope IN ('personal','curriculum'));
  ALTER TABLE learning_materials ADD COLUMN IF NOT EXISTS is_global BOOLEAN NOT NULL DEFAULT false;
  ALTER TABLE learning_materials ADD COLUMN IF NOT EXISTS board_id INTEGER REFERENCES curriculum_boards(id) ON DELETE CASCADE;
  ALTER TABLE learning_materials ADD COLUMN IF NOT EXISTS grade_code TEXT;
  ALTER TABLE learning_materials ADD COLUMN IF NOT EXISTS subject_id UUID REFERENCES curriculum_subjects(id) ON DELETE SET NULL;
  ALTER TABLE learning_materials ADD COLUMN IF NOT EXISTS review_status TEXT NOT NULL DEFAULT 'none'
    CHECK (review_status IN ('none','with_reviewer','with_owner','approved','final'));
  ALTER TABLE learning_materials ADD COLUMN IF NOT EXISTS reviewer_id INTEGER REFERENCES users(id) ON DELETE SET NULL;
  ALTER TABLE learning_materials ADD COLUMN IF NOT EXISTS plan_id UUID REFERENCES lesson_plans(id) ON DELETE SET NULL;
  ALTER TABLE learning_materials ADD COLUMN IF NOT EXISTS finalized_at TIMESTAMPTZ;
  CREATE INDEX IF NOT EXISTS idx_learning_materials_owner ON learning_materials(owner_id, updated_at DESC);
  CREATE INDEX IF NOT EXISTS idx_learning_materials_chapter ON learning_materials(chapter_id) WHERE chapter_id IS NOT NULL;
  CREATE INDEX IF NOT EXISTS idx_learning_materials_curriculum ON learning_materials(board_id) WHERE scope='curriculum';
  CREATE TABLE IF NOT EXISTS learning_material_shares (
    material_id UUID NOT NULL REFERENCES learning_materials(id) ON DELETE CASCADE,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    shared_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (material_id, user_id)
  );
  CREATE INDEX IF NOT EXISTS idx_learning_material_shares_user ON learning_material_shares(user_id, created_at DESC);
  CREATE TABLE IF NOT EXISTS learning_material_comments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    material_id UUID NOT NULL REFERENCES learning_materials(id) ON DELETE CASCADE,
    user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    body TEXT NOT NULL CHECK (length(body) BETWEEN 1 AND 1000),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );
  CREATE INDEX IF NOT EXISTS idx_learning_material_comments ON learning_material_comments(material_id, created_at);
  -- Every file a material has had; learning_materials.upload_id is the current one.
  CREATE TABLE IF NOT EXISTS learning_material_versions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    material_id UUID NOT NULL REFERENCES learning_materials(id) ON DELETE CASCADE,
    upload_id INTEGER NOT NULL REFERENCES uploads(id),
    number INTEGER NOT NULL CHECK (number >= 1),
    added_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (material_id, number)
  );
  INSERT INTO learning_material_versions(material_id,upload_id,number,added_by,created_at)
    SELECT m.id,m.upload_id,1,m.owner_id,m.created_at FROM learning_materials m
    WHERE NOT EXISTS (SELECT 1 FROM learning_material_versions v WHERE v.material_id=m.id);
  -- What happened to a material, for its timeline.
  CREATE TABLE IF NOT EXISTS learning_material_events (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    material_id UUID NOT NULL REFERENCES learning_materials(id) ON DELETE CASCADE,
    user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    action TEXT NOT NULL,
    message TEXT NOT NULL DEFAULT '',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );
  CREATE INDEX IF NOT EXISTS idx_learning_material_events ON learning_material_events(material_id, created_at);
  -- A file sent from the device, waiting for its details (title, sharing) to be saved.
  CREATE TABLE IF NOT EXISTS learning_material_staged (
    upload_id INTEGER PRIMARY KEY REFERENCES uploads(id) ON DELETE CASCADE,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );
`;

async function setupMaterials(pool) {
  await pool.query(materialsSchemaSql);
}

const roleLabels = {
  student: "Student", parent: "Parent", teacher: "Teacher", tutor: "Tutor",
  admin: "Admin", finance: "Finance", content: "Content", system: "Super Admin",
};
const reviewerRoles = ["parent", "teacher", "tutor"];
const planRoles = ["parent", "teacher", "tutor"];
const isUuid = (value) => typeof value === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);

function registerMaterialRoutes(app, deps) {
  const { pool, authenticate, requireRole, audit, broadcast, rateLimit, uploadDirectory } = deps;
  const anyone = [authenticate, requireRole(...materialRoles)];
  const bad = (res, message, status = 400) => res.status(status).json({ error: message });
  const noStore = (res) => res.set("Cache-Control", "no-store");
  const uploadLimit = rateLimit({
    windowMs: 60 * 60 * 1000, limit: 60, standardHeaders: "draft-7", legacyHeaders: false,
    keyGenerator: (req) => `materials:${req.user.id}`,
    message: { error: "You've added many files in the last hour. Try again later." },
  });

  const changed = (userIds) => {
    for (const userId of new Set(userIds.filter(Boolean).map(Number))) broadcast({ type: "materials-updated", userId });
  };

  async function notify(userId, title, body) {
    const result = await pool.query(
      "INSERT INTO notifications(user_id,title,body) VALUES ($1,$2,$3) RETURNING id,user_id,title,body,read_at,created_at",
      [userId, title.slice(0, 160), body.slice(0, 1000)],
    );
    broadcast({ type: "notification", userId, notification: result.rows[0] });
  }

  const logEvent = (materialId, userId, action, message = "") => pool.query(
    "INSERT INTO learning_material_events(material_id,user_id,action,message) VALUES ($1,$2,$3,$4)",
    [materialId, userId, action, message],
  );

  /* ---------- people ---------- */

  // The people linked to this user, each with how they're linked. Used to offer and to check shares.
  async function linkedPeople(user) {
    const rows = [];
    const add = (result, relation) => {
      for (const row of result.rows) rows.push({ id: row.id, name: row.name, role: row.role, relation: relation(row) });
    };
    if (user.role === "student") {
      add(await pool.query(
        `SELECT u.id,u.name,u.role FROM family_links f JOIN users u ON u.id=f.guardian_id
         WHERE f.learner_id=$1 AND f.revoked_at IS NULL AND u.is_active`, [user.id],
      ), () => "Your parent");
      add(await pool.query(
        `SELECT u.id,u.name,u.role FROM educator_connection_requests e JOIN users u ON u.id=e.teacher_id
         WHERE e.learner_id=$1 AND e.status='accepted' AND u.is_active`, [user.id],
      ), (row) => `Your ${row.role === "tutor" ? "tutor" : "teacher"}`);
    } else if (user.role === "parent") {
      add(await pool.query(
        `SELECT u.id,u.name,u.role FROM family_links f JOIN users u ON u.id=f.learner_id
         WHERE f.guardian_id=$1 AND f.revoked_at IS NULL AND u.is_active`, [user.id],
      ), () => "Your child");
      add(await pool.query(
        `SELECT u.id,u.name,u.role,child.name child FROM family_links mine
         JOIN users child ON child.id=mine.learner_id
         JOIN family_links other ON other.learner_id=mine.learner_id AND other.guardian_id<>$1 AND other.revoked_at IS NULL
         JOIN users u ON u.id=other.guardian_id
         WHERE mine.guardian_id=$1 AND mine.revoked_at IS NULL AND u.is_active`, [user.id],
      ), (row) => `Parent of ${row.child}`);
      add(await pool.query(
        `SELECT u.id,u.name,u.role,child.name child FROM family_links mine
         JOIN users child ON child.id=mine.learner_id
         JOIN educator_connection_requests e ON e.learner_id=mine.learner_id AND e.status='accepted'
         JOIN users u ON u.id=e.teacher_id
         WHERE mine.guardian_id=$1 AND mine.revoked_at IS NULL AND u.is_active`, [user.id],
      ), (row) => `${row.role === "tutor" ? "Tutor" : "Teacher"} of ${row.child}`);
    } else if (["teacher", "tutor"].includes(user.role)) {
      add(await pool.query(
        `SELECT u.id,u.name,u.role FROM educator_connection_requests e JOIN users u ON u.id=e.learner_id
         WHERE e.teacher_id=$1 AND e.status='accepted' AND u.is_active`, [user.id],
      ), () => "Your learner");
      add(await pool.query(
        `SELECT u.id,u.name,u.role,child.name child FROM educator_connection_requests e
         JOIN users child ON child.id=e.learner_id
         JOIN family_links f ON f.learner_id=e.learner_id AND f.revoked_at IS NULL
         JOIN users u ON u.id=f.guardian_id
         WHERE e.teacher_id=$1 AND e.status='accepted' AND u.is_active`, [user.id],
      ), (row) => `Parent of ${row.child}`);
    }
    const merged = new Map();
    for (const row of rows) {
      if (row.id === user.id) continue;
      const found = merged.get(row.id);
      if (found) {
        if (!found.relations.includes(row.relation)) found.relations.push(row.relation);
      } else merged.set(row.id, { id: row.id, name: row.name, role: row.role, roleLabel: roleLabels[row.role] || row.role, relations: [row.relation] });
    }
    return [...merged.values()]
      .map((person) => ({ ...person, relation: person.relations.join(" · ") }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }

  // Of the ids asked for, the ones this user may share with. Admins and the Super Admin publish instead.
  async function allowedTargets(user, ids) {
    if (!ids.length || publishesToCurriculum(user.role)) return [];
    const linked = new Set((await linkedPeople(user)).map((person) => person.id));
    return ids.filter((id) => linked.has(id));
  }

  // Children (with their curriculum) this user may file a material under, or whose curriculum files they see.
  async function learnerRows(user) {
    const select = `SELECT u.id,u.name,u.tenant_id,fa.profile->'academicProfile' academic FROM users u
      LEFT JOIN family_account_applications fa ON fa.user_id=u.id AND fa.role='student'`;
    if (user.role === "student") return (await pool.query(`${select} WHERE u.id=$1`, [user.id])).rows;
    if (user.role === "parent") {
      return (await pool.query(`${select} JOIN family_links f ON f.learner_id=u.id WHERE f.guardian_id=$1 AND f.revoked_at IS NULL ORDER BY u.name`, [user.id])).rows;
    }
    if (["teacher", "tutor"].includes(user.role)) {
      return (await pool.query(`${select} JOIN educator_connection_requests e ON e.learner_id=u.id WHERE e.teacher_id=$1 AND e.status='accepted' ORDER BY u.name`, [user.id])).rows;
    }
    return [];
  }

  const subjectIdsOf = (academic) => (Array.isArray(academic?.subjectIds) ? academic.subjectIds : []).filter(isUuid);

  /* ---------- curriculum files: who sees them ---------- */

  // The curricula this user follows: their own (student), their children's (parent), their learners' (teacher).
  async function curriculumContexts(user) {
    const rows = await learnerRows(user);
    const slugs = [...new Set(rows.map((row) => row.academic?.boardSlug).filter(Boolean))];
    const boards = slugs.length ? (await pool.query("SELECT id,slug FROM curriculum_boards WHERE slug=ANY($1::text[])", [slugs])).rows : [];
    return rows.map((row) => ({
      tenantId: row.tenant_id,
      boardId: boards.find((board) => board.slug === row.academic?.boardSlug)?.id || null,
      gradeCode: row.academic?.gradeCode || null,
      subjectIds: subjectIdsOf(row.academic),
    })).filter((context) => context.boardId);
  }

  function matchesContext(row, context) {
    return (row.is_global || row.tenant_id === context.tenantId) && row.board_id === context.boardId
      && (!row.grade_code || row.grade_code === context.gradeCode)
      && (!row.subject_id || context.subjectIds.includes(row.subject_id));
  }

  // Keeps the curriculum files this user may see.
  async function visibleCurriculum(user, rows, contexts = null) {
    if (!rows.length) return [];
    if (user.role === "system") return rows;
    if (publishesToCurriculum(user.role)) return rows.filter((row) => row.is_global || row.tenant_id === user.tenant_id);
    const mine = contexts || await curriculumContexts(user);
    return rows.filter((row) => mine.some((context) => matchesContext(row, context)));
  }

  // Checks a curriculum target against the library. Returns an error or null.
  async function checkTarget(target) {
    if (!target.boardId) return "Choose the board this file is for.";
    const board = await pool.query("SELECT 1 FROM curriculum_boards WHERE id=$1", [target.boardId]);
    if (!board.rowCount) return "That board isn't in the library.";
    if (target.gradeCode) {
      const grade = await pool.query("SELECT 1 FROM curriculum_board_grades WHERE board_id=$1 AND grade_code=$2", [target.boardId, target.gradeCode]);
      if (!grade.rowCount) return "That class isn't offered by this board.";
    }
    if (target.subjectId) {
      if (!target.gradeCode) return "Choose the class before the subject.";
      const subject = await pool.query("SELECT 1 FROM curriculum_subjects WHERE id=$1 AND board_id=$2 AND grade_code=$3 AND status='approved'", [target.subjectId, target.boardId, target.gradeCode]);
      if (!subject.rowCount) return "That subject isn't in this board and class.";
    }
    if (target.chapterId) {
      if (!target.subjectId) return "Choose the subject before the chapter.";
      const chapter = await pool.query(
        "SELECT 1 FROM curriculum_chapters c JOIN curriculum_books b ON b.id=c.book_id WHERE c.id=$1 AND b.subject_id=$2 AND c.status='approved'",
        [target.chapterId, target.subjectId],
      );
      if (!chapter.rowCount) return "That chapter isn't in this subject.";
    }
    return null;
  }

  async function checkLinks(user, value) {
    if (value.learnerId) {
      if (!(await learnerRows(user)).some((row) => row.id === value.learnerId)) return "That child isn't linked to your account.";
    }
    if (value.chapterId) {
      const chapter = await pool.query("SELECT 1 FROM curriculum_chapters WHERE id=$1 AND status='approved'", [value.chapterId]);
      if (!chapter.rowCount) return "That chapter isn't in the library.";
    }
    return null;
  }

  // Space used by a user's files: every version they added, and files sent but not saved yet.
  async function usedBytes(userId) {
    const result = await pool.query(
      `SELECT COALESCE((SELECT SUM(up.size_bytes) FROM learning_material_versions v JOIN uploads up ON up.id=v.upload_id WHERE v.added_by=$1),0)
            + COALESCE((SELECT SUM(up.size_bytes) FROM learning_material_staged st JOIN uploads up ON up.id=st.upload_id WHERE st.user_id=$1),0) used`,
      [userId],
    );
    return Number(result.rows[0].used);
  }

  /* ---------- reading ---------- */

  const MATERIAL_SQL = `
    SELECT m.*,up.original_name,up.mime_type,up.size_bytes,
           owner.name owner_name,owner.role owner_role,learner.name learner_name,reviewer.name reviewer_name,reviewer.role reviewer_role,
           c.number chapter_number,c.title chapter_title,
           bd.name board_name,bd.short_name board_short,cs.name subject_name,
           p.title plan_title,p.status plan_status,p.author_id plan_author_id,
           (SELECT count(*)::int FROM learning_material_comments mc WHERE mc.material_id=m.id) comment_count,
           (SELECT count(*)::int FROM learning_material_versions mv WHERE mv.material_id=m.id) version_count
    FROM learning_materials m
    JOIN uploads up ON up.id=m.upload_id
    JOIN users owner ON owner.id=m.owner_id
    LEFT JOIN users learner ON learner.id=m.learner_id
    LEFT JOIN users reviewer ON reviewer.id=m.reviewer_id
    LEFT JOIN curriculum_chapters c ON c.id=m.chapter_id
    LEFT JOIN curriculum_boards bd ON bd.id=m.board_id
    LEFT JOIN curriculum_subjects cs ON cs.id=m.subject_id
    LEFT JOIN lesson_plans p ON p.id=m.plan_id`;

  const kindOf = (mimeType) => Object.values(materialTypes).find((type) => type.mimeType === mimeType)?.kind || "document";

  // owner | reviewer | other
  function roleIn(row, user) {
    if (row.owner_id === user.id) return "owner";
    if (row.reviewer_id === user.id && row.review_status !== "none") return "reviewer";
    return "other";
  }

  // Children don't see a file while it's being reviewed; they see it once it's final.
  const hiddenFromStudent = (row, user) => user.role === "student" && inReview(row.review_status) && roleIn(row, user) === "other";

  function canChange(row, user) {
    if (row.scope === "curriculum") return row.owner_id === user.id || user.role === "system";
    return canEditMaterial(row.review_status, roleIn(row, user));
  }

  async function sharesFor(ids) {
    if (!ids.length) return [];
    return (await pool.query(
      `SELECT s.material_id,u.id,u.name,u.role,s.created_at FROM learning_material_shares s JOIN users u ON u.id=s.user_id
       WHERE s.material_id=ANY($1::uuid[]) ORDER BY u.name`, [ids],
    )).rows;
  }

  function view(row, user, shares = []) {
    const myRole = roleIn(row, user);
    const curriculum = row.scope === "curriculum";
    return {
      id: row.id,
      scope: row.scope,
      title: row.title,
      note: row.note,
      fileName: row.original_name,
      mimeType: row.mime_type,
      kind: kindOf(row.mime_type),
      sizeBytes: Number(row.size_bytes),
      versionCount: row.version_count,
      subject: curriculum ? row.subject_name || "" : row.subject,
      learner: row.learner_id ? { id: row.learner_id, name: row.learner_name } : null,
      chapter: row.chapter_id ? { id: row.chapter_id, number: row.chapter_number, title: row.chapter_title } : null,
      target: curriculum ? {
        everyAcademy: row.is_global,
        board: row.board_id ? { id: row.board_id, name: row.board_name, shortName: row.board_short } : null,
        grade: row.grade_code ? { code: row.grade_code, label: gradeLabel(row.grade_code) } : null,
        subject: row.subject_id ? { id: row.subject_id, name: row.subject_name } : null,
      } : null,
      owner: { id: row.owner_id, name: row.owner_name, role: row.owner_role, roleLabel: roleLabels[row.owner_role] || row.owner_role },
      isOwner: myRole === "owner",
      myRole,
      review: {
        status: row.review_status,
        reviewer: row.reviewer_id && row.review_status !== "none" ? { id: row.reviewer_id, name: row.reviewer_name, roleLabel: roleLabels[row.reviewer_role] || row.reviewer_role } : null,
      },
      plan: row.plan_id ? { id: row.plan_id, title: row.plan_title, status: row.plan_status, isMine: row.plan_author_id === user.id } : null,
      canChange: canChange(row, user),
      canDelete: row.owner_id === user.id || (curriculum && user.role === "system"),
      canShare: !curriculum && myRole === "owner",
      canComment: !curriculum,
      sharedWith: myRole === "owner" && !curriculum ? shares.filter((share) => share.material_id === row.id)
        .map((share) => ({ id: share.id, name: share.name, role: share.role, roleLabel: roleLabels[share.role] || share.role })) : [],
      commentCount: row.comment_count,
      fileUrl: `/api/materials/${row.id}/file`,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      finalizedAt: row.finalized_at,
    };
  }

  // The material when this user may see it.
  async function loadMaterial(user, id) {
    if (!isUuid(id)) return null;
    const result = await pool.query(
      `${MATERIAL_SQL} WHERE m.id=$1 AND (m.owner_id=$2 OR m.scope='curriculum'
         OR EXISTS (SELECT 1 FROM learning_material_shares s WHERE s.material_id=m.id AND s.user_id=$2))`,
      [id, user.id],
    );
    const row = result.rows[0];
    if (!row || hiddenFromStudent(row, user)) return null;
    if (row.scope === "curriculum" && row.owner_id !== user.id && !(await visibleCurriculum(user, [row])).length) return null;
    return row;
  }

  async function audience(materialId) {
    const result = await pool.query(
      `SELECT owner_id id FROM learning_materials WHERE id=$1
       UNION SELECT reviewer_id FROM learning_materials WHERE id=$1 AND reviewer_id IS NOT NULL
       UNION SELECT user_id FROM learning_material_shares WHERE material_id=$1`,
      [materialId],
    );
    return result.rows.map((row) => row.id);
  }

  async function curriculumLibrary() {
    const [boards, grades, subjects] = await Promise.all([
      pool.query("SELECT id,name,short_name FROM curriculum_boards ORDER BY sort_order,name"),
      pool.query("SELECT board_id,grade_code FROM curriculum_board_grades"),
      pool.query("SELECT id,board_id,grade_code,name FROM curriculum_subjects WHERE status='approved' ORDER BY sort_order,name"),
    ]);
    const order = (code) => {
      const match = /(\d+)/.exec(code);
      return match ? Number(match[1]) : -1;
    };
    return boards.rows.map((board) => ({
      id: board.id, name: board.name, shortName: board.short_name,
      grades: grades.rows.filter((grade) => grade.board_id === board.id)
        .sort((a, b) => order(a.grade_code) - order(b.grade_code) || a.grade_code.localeCompare(b.grade_code))
        .map((grade) => ({
          code: grade.grade_code, label: gradeLabel(grade.grade_code),
          subjects: subjects.rows.filter((subject) => subject.board_id === board.id && subject.grade_code === grade.grade_code)
            .map((subject) => ({ id: subject.id, name: subject.name })),
        })),
    }));
  }

  app.get("/api/materials/options", ...anyone, async (req, res) => {
    const used = await usedBytes(req.user.id);
    const common = {
      accept: materialAccept,
      limits: Object.fromEntries(Object.entries(materialTypes).map(([extension, type]) => [extension, type.maxBytes])),
      quota: { usedBytes: used, totalBytes: materialQuotaBytes },
    };
    noStore(res);
    if (publishesToCurriculum(req.user.role)) {
      return res.json({ ...common, publishes: true, everyAcademy: req.user.role === "system", library: await curriculumLibrary(), learners: [], subjects: [], people: [], reviewers: [] });
    }
    const learners = await learnerRows(req.user);
    const allSubjectIds = [...new Set(learners.flatMap((row) => subjectIdsOf(row.academic)))];
    const subjects = allSubjectIds.length ? (await pool.query(
      "SELECT id,name FROM curriculum_subjects WHERE id=ANY($1::uuid[]) AND status='approved' ORDER BY name", [allSubjectIds],
    )).rows : [];
    const people = await linkedPeople(req.user);
    res.json({
      ...common,
      publishes: false,
      learners: learners.map((row) => ({ id: row.id, name: row.name, subjectIds: subjectIdsOf(row.academic), subjects: Array.isArray(row.academic?.subjects) ? row.academic.subjects : [] })),
      subjects,
      people,
      reviewers: people.filter((person) => reviewerRoles.includes(person.role)),
      canPlan: planRoles.includes(req.user.role),
    });
  });

  // Approved chapters of a library subject, for linking a file to a chapter.
  app.get("/api/materials/chapters", ...anyone, async (req, res) => {
    if (!isUuid(req.query.subjectId)) return bad(res, "Choose a subject.");
    const result = await pool.query(
      `SELECT c.id,c.number,c.title,b.title book,b.medium FROM curriculum_chapters c JOIN curriculum_books b ON b.id=c.book_id
       WHERE b.subject_id=$1 AND b.status='approved' AND c.status='approved' ORDER BY b.title,b.medium,c.number`,
      [req.query.subjectId],
    );
    res.json({ chapters: result.rows.map((row) => ({ id: row.id, number: row.number, title: row.title, book: [row.book, row.medium].filter(Boolean).join(" · ") })) });
  });

  // view=mine (added by me) | shared (shared with me) | curriculum (published files for my curriculum) | all;
  // optional chapterId, subjectId, q.
  app.get("/api/materials", ...anyone, async (req, res) => {
    const viewName = ["mine", "shared", "curriculum", "all"].includes(req.query.view) ? req.query.view : "all";
    const filters = [];
    const params = [req.user.id];
    if (req.query.chapterId) {
      if (!isUuid(req.query.chapterId)) return bad(res, "Choose a valid chapter.");
      params.push(req.query.chapterId);
      filters.push(`m.chapter_id=$${params.length}`);
    }
    if (req.query.subjectId) {
      if (!isUuid(req.query.subjectId)) return bad(res, "Choose a valid subject.");
      params.push(req.query.subjectId);
      filters.push(`m.subject_id=$${params.length}`);
    }
    if (req.query.q) {
      params.push(`%${String(req.query.q).replace(/[\\%_]/g, "\\$&").slice(0, 80)}%`);
      filters.push(`(m.title ILIKE $${params.length} OR m.subject ILIKE $${params.length} OR up.original_name ILIKE $${params.length} OR COALESCE(cs.name,'') ILIKE $${params.length})`);
    }
    const extra = filters.length ? ` AND ${filters.join(" AND ")}` : "";
    let rows = [];
    if (["mine", "all"].includes(viewName)) {
      rows.push(...(await pool.query(`${MATERIAL_SQL} WHERE m.owner_id=$1${extra}`, params)).rows);
    }
    if (["shared", "all"].includes(viewName)) {
      rows.push(...(await pool.query(
        `${MATERIAL_SQL} WHERE m.owner_id<>$1 AND m.scope='personal'
           AND EXISTS (SELECT 1 FROM learning_material_shares s WHERE s.material_id=m.id AND s.user_id=$1)${extra}`, params,
      )).rows.filter((row) => !hiddenFromStudent(row, req.user)));
    }
    if (["curriculum", "all"].includes(viewName)) {
      const candidates = (await pool.query(`${MATERIAL_SQL} WHERE m.scope='curriculum' AND (m.owner_id<>$1 OR $${params.length + 1})${extra} LIMIT 2000`, [...params, viewName === "curriculum"])).rows;
      rows.push(...await visibleCurriculum(req.user, candidates));
    }
    const seen = new Set();
    rows = rows.filter((row) => (seen.has(row.id) ? false : seen.add(row.id)))
      .sort((a, b) => new Date(b.updated_at) - new Date(a.updated_at)).slice(0, 300);
    const shares = await sharesFor(rows.filter((row) => row.owner_id === req.user.id && row.scope === "personal").map((row) => row.id));
    noStore(res);
    res.json({ materials: rows.map((row) => view(row, req.user, shares)) });
  });

  // A lesson plan linked to a file, as the people reviewing it read it (no private notes).
  async function planDetail(planId, user) {
    if (!planId) return null;
    const found = await pool.query(
      `SELECT p.*,u.name author_name,c.number chapter_number,c.title chapter_title FROM lesson_plans p
       LEFT JOIN users u ON u.id=p.author_id LEFT JOIN curriculum_chapters c ON c.id=p.chapter_id WHERE p.id=$1`,
      [planId],
    );
    const plan = found.rows[0];
    if (!plan) return null;
    const details = plan.details || {};
    const objectives = (plan.objective_ids || []).length
      ? (await pool.query("SELECT text FROM curriculum_objectives WHERE id=ANY($1::uuid[])", [plan.objective_ids])).rows.map((row) => row.text) : [];
    return {
      id: plan.id, title: plan.title, status: plan.status, lessonType: plan.lesson_type, durationMinutes: plan.duration_minutes,
      scheduledAt: plan.scheduled_at, chapter: plan.chapter_id ? { number: plan.chapter_number, title: plan.chapter_title } : null,
      objectives: [...objectives, ...(details.customObjectives || [])], steps: details.steps || [], materials: details.materials || [],
      homework: details.homework || null, support: details.support || null,
      parentTip: user.role === "student" ? "" : details.parentTip || "",
      author: { id: plan.author_id, name: plan.author_name }, isMine: plan.author_id === user.id,
    };
  }

  app.get("/api/materials/:id", ...anyone, async (req, res) => {
    const row = await loadMaterial(req.user, req.params.id);
    if (!row) return bad(res, "This file isn't available.", 404);
    const myRole = roleIn(row, req.user);
    // A child sees the final file; the drafts and the back-and-forth are for the adults.
    const insider = req.user.role !== "student" || myRole !== "other";
    const [shares, comments, versions, events, plan] = await Promise.all([
      myRole === "owner" ? sharesFor([row.id]) : [],
      row.scope === "personal" ? pool.query(
        `SELECT mc.id,mc.body,mc.created_at,mc.user_id,u.name,u.role FROM learning_material_comments mc
         LEFT JOIN users u ON u.id=mc.user_id WHERE mc.material_id=$1 ORDER BY mc.created_at`, [row.id],
      ) : { rows: [] },
      insider ? pool.query(
        `SELECT v.id,v.number,v.created_at,v.upload_id,up.original_name,up.size_bytes,u.name FROM learning_material_versions v
         JOIN uploads up ON up.id=v.upload_id LEFT JOIN users u ON u.id=v.added_by WHERE v.material_id=$1 ORDER BY v.number DESC`, [row.id],
      ) : { rows: [] },
      insider ? pool.query(
        `SELECT e.action,e.message,e.created_at,u.name FROM learning_material_events e LEFT JOIN users u ON u.id=e.user_id
         WHERE e.material_id=$1 ORDER BY e.created_at`, [row.id],
      ) : { rows: [] },
      planDetail(row.plan_id, req.user),
    ]);
    noStore(res);
    res.json({
      material: view(row, req.user, shares),
      comments: comments.rows.map((comment) => ({
        id: comment.id, body: comment.body, createdAt: comment.created_at,
        author: comment.user_id ? { id: comment.user_id, name: comment.name, roleLabel: roleLabels[comment.role] || comment.role } : { id: null, name: "Former user", roleLabel: "" },
        canDelete: comment.user_id === req.user.id || row.owner_id === req.user.id,
      })),
      versions: versions.rows.map((version) => ({
        id: version.id, number: version.number, fileName: version.original_name, sizeBytes: Number(version.size_bytes),
        addedBy: version.name || "Former user", createdAt: version.created_at, isCurrent: version.upload_id === row.upload_id,
        fileUrl: `/api/materials/${row.id}/versions/${version.id}/file`,
      })),
      timeline: events.rows.map((event) => ({ action: event.action, message: event.message, by: event.name || "Former user", at: event.created_at })),
      plan,
    });
  });

  function sendStored(res, next, file, inline) {
    res.set({ "X-Content-Type-Options": "nosniff", "Cache-Control": "private, no-store", "Content-Security-Policy": "sandbox; default-src 'none'" });
    const stored = path.join(uploadDirectory, path.basename(file.stored_name));
    if (inline) {
      res.type(file.mime_type);
      res.set("Content-Disposition", "inline");
      return res.sendFile(stored, (error) => { if (error && !res.headersSent) next(error); });
    }
    return res.download(stored, file.original_name, (error) => { if (error && !res.headersSent) next(error); });
  }

  app.get("/api/materials/:id/file", ...anyone, async (req, res, next) => {
    const row = await loadMaterial(req.user, req.params.id);
    if (!row) return bad(res, "This file isn't available.", 404);
    const upload = await pool.query("SELECT stored_name,mime_type,original_name FROM uploads WHERE id=$1 AND scan_status IN ('clean','unscanned')", [row.upload_id]);
    if (!upload.rowCount) return bad(res, "This file isn't available.", 404);
    return sendStored(res, next, upload.rows[0], /^(image|video|audio)\//.test(upload.rows[0].mime_type) && req.query.download !== "1");
  });

  // Earlier versions: for the adults working on the file, not for a child who only sees the final one.
  app.get("/api/materials/:id/versions/:versionId/file", ...anyone, async (req, res, next) => {
    const row = await loadMaterial(req.user, req.params.id);
    if (!row || !isUuid(req.params.versionId)) return bad(res, "This file isn't available.", 404);
    if (req.user.role === "student" && roleIn(row, req.user) === "other") return bad(res, "This file isn't available.", 404);
    const upload = await pool.query(
      `SELECT up.stored_name,up.mime_type,up.original_name FROM learning_material_versions v JOIN uploads up ON up.id=v.upload_id
       WHERE v.id=$1 AND v.material_id=$2 AND up.scan_status IN ('clean','unscanned')`, [req.params.versionId, row.id],
    );
    if (!upload.rowCount) return bad(res, "This file isn't available.", 404);
    return sendStored(res, next, upload.rows[0], false);
  });

  /* ---------- adding files ---------- */

  // Streams the request body to the upload folder, checks its type by its bytes, and records it.
  async function receiveFile(req) {
    const name = normalizeAttachmentName(req.headers["x-original-name"]);
    if (!name) throw Object.assign(new Error("Choose a file with a valid name."), { status: 400 });
    const extension = name.toLowerCase().split(".").pop();
    const type = materialTypes[extension];
    if (!type) throw Object.assign(new Error(detectMaterialFile(Buffer.alloc(0), name).error), { status: 415 });
    const room = materialQuotaBytes - await usedBytes(req.user.id);
    if (room <= 0) throw Object.assign(new Error(`You've used your ${formatAttachmentLimit(materialQuotaBytes)} of space. Delete files you no longer need first.`), { status: 413 });
    const maxBytes = Math.min(type.maxBytes, room);
    const storedName = crypto.randomBytes(16).toString("hex");
    const storedPath = path.join(uploadDirectory, storedName);
    let header = Buffer.alloc(0);
    let sizeBytes = 0;
    const limiter = new Transform({
      transform(chunk, encoding, callback) {
        sizeBytes += chunk.length;
        if (sizeBytes > maxBytes) {
          const message = maxBytes < type.maxBytes
            ? "This file is bigger than the space you have left. Delete files you no longer need first."
            : `This file is too large. The limit for this type is ${formatAttachmentLimit(maxBytes)}.`;
          callback(Object.assign(new Error(message), { status: 413 }));
          return;
        }
        if (header.length < materialHeaderBytes) header = Buffer.concat([header, chunk.subarray(0, materialHeaderBytes - header.length)]);
        callback(null, chunk);
      },
    });
    await fs.promises.mkdir(uploadDirectory, { recursive: true });
    try {
      await pipeline(req, limiter, fs.createWriteStream(storedPath, { flags: "wx", mode: 0o600 }));
    } catch (error) {
      await fs.promises.unlink(storedPath).catch(() => {});
      if (error.status) throw error;
      throw Object.assign(new Error("The upload was interrupted. Try again."), { status: 400 });
    }
    const detected = sizeBytes ? detectMaterialFile(header, name) : { error: "The file is empty." };
    if (detected.error) {
      await fs.promises.unlink(storedPath).catch(() => {});
      throw Object.assign(new Error(detected.error), { status: 415 });
    }
    try {
      const upload = await pool.query(
        `INSERT INTO uploads(user_id,tenant_id,original_name,stored_name,mime_type,size_bytes,scan_status)
         VALUES ($1,$2,$3,$4,$5,$6,'unscanned') RETURNING id`,
        [req.user.id, req.user.tenant_id, name, storedName, detected.mimeType, sizeBytes],
      );
      return { uploadId: upload.rows[0].id, name };
    } catch (error) {
      await fs.promises.unlink(storedPath).catch(() => {});
      throw error;
    }
  }

  async function removeUpload(uploadId) {
    const removed = await pool.query("DELETE FROM uploads WHERE id=$1 RETURNING stored_name", [uploadId]);
    if (removed.rowCount) await fs.promises.unlink(path.join(uploadDirectory, path.basename(removed.rows[0].stored_name))).catch(() => {});
  }

  // Answers an upload that wasn't (fully) read. The connection is closed, so the
  // browser doesn't send its next request down a connection with unread bytes.
  function refuseUpload(req, res, message, status) {
    if (!req.complete) {
      res.set("Connection", "close");
      req.resume();
    }
    return bad(res, message, status);
  }

  // Files sent but never saved are removed after a day.
  async function clearOldStaged() {
    const old = await pool.query("DELETE FROM learning_material_staged WHERE created_at < NOW() - INTERVAL '1 day' RETURNING upload_id");
    for (const row of old.rows) await removeUpload(row.upload_id);
  }

  async function shareWith(req, material, ids) {
    const allowed = await allowedTargets(req.user, ids);
    if (allowed.length !== ids.length) return { error: "You can only share with people linked to you." };
    const added = allowed.length ? (await pool.query(
      `INSERT INTO learning_material_shares(material_id,user_id,shared_by)
       SELECT $1,unnest($2::int[]),$3 ON CONFLICT DO NOTHING RETURNING user_id`,
      [material.id, allowed, req.user.id],
    )).rows.map((row) => row.user_id) : [];
    for (const userId of added) {
      await notify(userId, "New shared file", `${req.user.name} shared "${material.title}" with you.`);
    }
    return { added };
  }

  // Step 1: the file itself, sent as the request body. Returns an id to save it with.
  app.post("/api/materials/files", ...anyone, uploadLimit, async (req, res) => {
    await clearOldStaged();
    let file;
    try {
      file = await receiveFile(req);
    } catch (error) {
      return refuseUpload(req, res, error.message, error.status || 400);
    }
    await pool.query("INSERT INTO learning_material_staged(upload_id,user_id) VALUES ($1,$2)", [file.uploadId, req.user.id]);
    res.status(201).json({ fileId: file.uploadId, fileName: file.name });
  });

  // Takes a sent file for a new material or version. Returns false when it isn't this user's waiting file.
  async function claimStaged(db, fileId, userId) {
    const staged = await db.query("DELETE FROM learning_material_staged WHERE upload_id=$1 AND user_id=$2 RETURNING upload_id", [fileId, userId]);
    return staged.rowCount > 0;
  }

  // Step 2: the details. Families and teachers: child, subject, chapter and who to share with.
  // Admins and the Super Admin: the board / class / subject / chapter it appears under.
  app.post("/api/materials", ...anyone, async (req, res) => {
    const fileId = Number(req.body?.fileId);
    if (!Number.isSafeInteger(fileId)) return bad(res, "Choose a file first.");
    const details = normalizeMaterialDetails(req.body);
    if (details.error) return bad(res, details.error);
    const { value } = details;
    const publishing = publishesToCurriculum(req.user.role);
    let others = [];
    if (publishing) {
      const targetError = await checkTarget(value);
      if (targetError) return bad(res, targetError);
    } else {
      const linkError = await checkLinks(req.user, value);
      if (linkError) return bad(res, linkError);
      others = value.shareWith.filter((id) => id !== req.user.id);
      if ((await allowedTargets(req.user, others)).length !== others.length) return bad(res, "You can only share with people linked to you.", 403);
    }
    const client = await pool.connect();
    let material;
    try {
      await client.query("BEGIN");
      if (!await claimStaged(client, fileId, req.user.id)) {
        await client.query("ROLLBACK");
        return bad(res, "That file wasn't found. Choose it again.", 404);
      }
      material = (await client.query(
        `INSERT INTO learning_materials(tenant_id,owner_id,upload_id,title,note,learner_id,subject,chapter_id,scope,is_global,board_id,grade_code,subject_id)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) RETURNING id,title`,
        [req.user.tenant_id, req.user.id, fileId, value.title, value.note, publishing ? null : value.learnerId, publishing ? "" : value.subject, value.chapterId,
          publishing ? "curriculum" : "personal", publishing && req.user.role === "system",
          publishing ? value.boardId : null, publishing ? value.gradeCode : null, publishing ? value.subjectId : null],
      )).rows[0];
      await client.query("INSERT INTO learning_material_versions(material_id,upload_id,number,added_by) VALUES ($1,$2,1,$3)", [material.id, fileId, req.user.id]);
      await client.query("INSERT INTO learning_material_events(material_id,user_id,action) VALUES ($1,$2,$3)", [material.id, req.user.id, publishing ? "published" : "added"]);
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK").catch(() => {});
      throw error;
    } finally {
      client.release();
    }
    const { added } = publishing ? { added: [] } : await shareWith(req, material, others);
    await audit(req, publishing ? "materials.publish" : "materials.add", "learning_material", material.id, { shared: added.length });
    changed([req.user.id, ...added]);
    if (publishing && req.user.role !== "system") broadcast({ type: "materials-updated", tenantId: req.user.tenant_id });
    res.status(201).json({ id: material.id, shared: added.length });
  });

  /* ---------- changing a file ---------- */

  async function changeableMaterial(req, res) {
    const row = await loadMaterial(req.user, req.params.id);
    if (!row) {
      bad(res, "This file isn't available.", 404);
      return null;
    }
    if (!canChange(row, req.user)) {
      bad(res, row.scope === "personal" && inReview(row.review_status) ? "It isn't your turn to change this file." : "Only the person who added this file can change it.", 403);
      return null;
    }
    return row;
  }

  app.patch("/api/materials/:id", ...anyone, async (req, res) => {
    const row = await changeableMaterial(req, res);
    if (!row) return;
    const details = normalizeMaterialDetails(req.body, { partial: true });
    if (details.error) return bad(res, details.error);
    const { value } = details;
    delete value.shareWith;
    const columns = row.scope === "curriculum"
      ? { title: "title", note: "note", boardId: "board_id", gradeCode: "grade_code", subjectId: "subject_id", chapterId: "chapter_id" }
      : { title: "title", note: "note", subject: "subject", chapterId: "chapter_id", ...(roleIn(row, req.user) === "owner" ? { learnerId: "learner_id" } : {}) };
    for (const key of Object.keys(value)) if (!columns[key]) delete value[key];
    if (row.scope === "curriculum") {
      const target = {
        boardId: "boardId" in value ? value.boardId : row.board_id,
        gradeCode: "gradeCode" in value ? value.gradeCode : row.grade_code,
        subjectId: "subjectId" in value ? value.subjectId : row.subject_id,
        chapterId: "chapterId" in value ? value.chapterId : row.chapter_id,
      };
      const targetError = await checkTarget(target);
      if (targetError) return bad(res, targetError);
    } else {
      const linkError = await checkLinks(req.user, roleIn(row, req.user) === "owner" ? value : { chapterId: value.chapterId });
      if (linkError) return bad(res, linkError);
    }
    const sets = [];
    const params = [];
    for (const [key, column] of Object.entries(columns)) {
      if (!(key in value)) continue;
      params.push(value[key]);
      sets.push(`${column}=$${params.length}`);
    }
    if (!sets.length) return bad(res, "Nothing to change.");
    params.push(row.id);
    await pool.query(`UPDATE learning_materials SET ${sets.join(",")},updated_at=NOW() WHERE id=$${params.length}`, params);
    await logEvent(row.id, req.user.id, "edited");
    await audit(req, "materials.edit", "learning_material", row.id, { fields: Object.keys(value) });
    changed(await audience(row.id));
    res.json({ ok: true });
  });

  // A new version of the file. Earlier versions are kept.
  app.put("/api/materials/:id/file", ...anyone, uploadLimit, async (req, res) => {
    const row = await loadMaterial(req.user, req.params.id);
    if (!row) return refuseUpload(req, res, "This file isn't available.", 404);
    if (!canChange(row, req.user)) return refuseUpload(req, res, inReview(row.review_status) ? "It isn't your turn to change this file." : "Only the person who added this file can change it.", 403);
    let file;
    try {
      file = await receiveFile(req);
    } catch (error) {
      return refuseUpload(req, res, error.message, error.status || 400);
    }
    const next = (await pool.query("SELECT COALESCE(MAX(number),0)+1 n FROM learning_material_versions WHERE material_id=$1", [row.id])).rows[0].n;
    await pool.query("INSERT INTO learning_material_versions(material_id,upload_id,number,added_by) VALUES ($1,$2,$3,$4)", [row.id, file.uploadId, next, req.user.id]);
    await pool.query("UPDATE learning_materials SET upload_id=$1,updated_at=NOW() WHERE id=$2", [file.uploadId, row.id]);
    await logEvent(row.id, req.user.id, "version", `Version ${next}`);
    const people = await audience(row.id);
    if (row.scope === "personal") {
      for (const userId of people.filter((id) => id !== req.user.id)) {
        // A child hears about it only once the review is over.
        const childInReview = inReview(row.review_status) && (await pool.query("SELECT 1 FROM users WHERE id=$1 AND role='student'", [userId])).rowCount;
        if (!childInReview) await notify(userId, "New version of a shared file", `${req.user.name} added version ${next} of "${row.title}".`);
      }
    }
    await audit(req, "materials.new_version", "learning_material", row.id, { version: next });
    changed(people);
    res.json({ ok: true, version: next, fileName: file.name });
  });

  app.delete("/api/materials/:id", ...anyone, async (req, res) => {
    const row = await loadMaterial(req.user, req.params.id);
    if (!row) return bad(res, "This file isn't available.", 404);
    if (!(row.owner_id === req.user.id || (row.scope === "curriculum" && req.user.role === "system"))) {
      return bad(res, "Only the person who added this file can delete it.", 403);
    }
    const people = await audience(row.id);
    const uploads = (await pool.query("SELECT upload_id FROM learning_material_versions WHERE material_id=$1", [row.id])).rows.map((item) => item.upload_id);
    await pool.query("DELETE FROM learning_materials WHERE id=$1", [row.id]);
    for (const uploadId of new Set([...uploads, row.upload_id])) await removeUpload(uploadId);
    await audit(req, "materials.delete", "learning_material", row.id, {});
    changed(people);
    res.json({ ok: true });
  });

  /* ---------- sharing (families and teachers) ---------- */

  async function ownPersonal(req, res) {
    const row = await loadMaterial(req.user, req.params.id);
    if (!row) {
      bad(res, "This file isn't available.", 404);
      return null;
    }
    if (row.scope !== "personal" || row.owner_id !== req.user.id) {
      bad(res, "Only the person who added this file can change who sees it.", 403);
      return null;
    }
    return row;
  }

  app.post("/api/materials/:id/shares", ...anyone, async (req, res) => {
    const row = await ownPersonal(req, res);
    if (!row) return;
    const details = normalizeMaterialDetails({ shareWith: req.body?.userIds }, { partial: true });
    if (details.error) return bad(res, details.error);
    const ids = details.value.shareWith.filter((id) => id !== req.user.id);
    if (!ids.length) return bad(res, "Choose who to share with.");
    if (inReview(row.review_status)) {
      const children = await pool.query("SELECT 1 FROM users WHERE id=ANY($1::int[]) AND role='student'", [ids]);
      if (children.rowCount) return bad(res, "This file is being reviewed. The child sees it once it's final.");
    }
    const result = await shareWith(req, row, ids);
    if (result.error) return bad(res, result.error, 403);
    await audit(req, "materials.share", "learning_material", row.id, { added: result.added.length });
    changed([req.user.id, ...result.added]);
    res.json({ added: result.added.length });
  });

  // The owner stops sharing with someone, or ("me") a person removes a shared file from their own list.
  app.delete("/api/materials/:id/shares/:userId", ...anyone, async (req, res) => {
    const row = await loadMaterial(req.user, req.params.id);
    if (!row || row.scope !== "personal") return bad(res, "This file isn't available.", 404);
    const self = req.params.userId === "me";
    const userId = self ? req.user.id : Number(req.params.userId);
    if (!Number.isSafeInteger(userId)) return bad(res, "Choose a valid person.");
    if (!self && row.owner_id !== req.user.id) return bad(res, "Only the person who added this file can change who sees it.", 403);
    if (self && row.owner_id === req.user.id) return bad(res, "This is your own file. Delete it instead.");
    if (inReview(row.review_status) && row.reviewer_id === userId) {
      return bad(res, self ? "You're reviewing this file. Send it back first." : "This person is reviewing the file. Stop the review first.");
    }
    const removed = await pool.query("DELETE FROM learning_material_shares WHERE material_id=$1 AND user_id=$2", [row.id, userId]);
    if (!removed.rowCount) return bad(res, "This file isn't shared with that person.", 404);
    await audit(req, self ? "materials.leave" : "materials.unshare", "learning_material", row.id, { userId });
    changed([row.owner_id, userId]);
    res.json({ ok: true });
  });

  /* ---------- the review loop ---------- */

  const reviewNotices = {
    send: (actor, row, message) => [row.reviewer_id, "File to review", `${actor} sent "${row.title}" for you to review.${message ? ` "${message}"` : ""}`],
    return: (actor, row, message) => [row.owner_id, "File sent back to you", `${actor} reviewed "${row.title}" and sent it back to you.${message ? ` "${message}"` : ""}`],
    request_changes: (actor, row, message) => [row.reviewer_id, "Changes asked for", `${actor} asked for changes to "${row.title}": "${message}"`],
    approve: (actor, row, message) => [row.reviewer_id, "File approved", `${actor} approved "${row.title}". Finalize it to share it${row.learner_name ? ` with ${row.learner_name}` : ""}.${message ? ` "${message}"` : ""}`],
    finalize: (actor, row) => [row.owner_id, "File finalized", `${actor} finalized "${row.title}"${row.learner_name ? ` and shared it with ${row.learner_name}` : ""}.`],
    stop: (actor, row) => [row.reviewer_id, "Review stopped", `${actor} stopped the review of "${row.title}".`],
  };
  const eventNames = { send: "sent", return: "returned", request_changes: "changes_requested", approve: "approved", finalize: "finalized", stop: "stopped" };

  app.post("/api/materials/:id/review", ...anyone, async (req, res) => {
    const row = await loadMaterial(req.user, req.params.id);
    if (!row) return bad(res, "This file isn't available.", 404);
    if (row.scope !== "personal") return bad(res, "Files published to the curriculum aren't reviewed.");
    const action = String(req.body?.action || "");
    const move = reviewMove(row.review_status, roleIn(row, req.user), action, req.body?.message);
    if (move.error) return bad(res, move.error, /Only the person/.test(move.error) ? 403 : /moved on/.test(move.error) ? 409 : 400);
    if (action === "send") {
      const reviewerId = Number(req.body?.reviewerId);
      const reviewer = (await linkedPeople(req.user)).find((person) => person.id === reviewerId);
      if (!reviewer || !reviewerRoles.includes(reviewer.role)) return bad(res, "Choose a parent or teacher linked to you to review it.");
      await pool.query("UPDATE learning_materials SET reviewer_id=$1 WHERE id=$2", [reviewerId, row.id]);
      await pool.query("INSERT INTO learning_material_shares(material_id,user_id,shared_by) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING", [row.id, reviewerId, req.user.id]);
      Object.assign(row, { reviewer_id: reviewerId, reviewer_name: reviewer.name });
    }
    await pool.query(
      `UPDATE learning_materials SET review_status=$1,updated_at=NOW()${action === "finalize" ? ",finalized_at=NOW()" : ""} WHERE id=$2`,
      [move.to, row.id],
    );
    await logEvent(row.id, req.user.id, eventNames[action], move.message);
    const [recipient, title, body] = reviewNotices[action](req.user.name, row, move.message);
    if (recipient) await notify(recipient, title, body);
    let sharedWithChild = false;
    if (action === "finalize" && row.learner_id && row.learner_id !== row.owner_id) {
      const inserted = await pool.query(
        "INSERT INTO learning_material_shares(material_id,user_id,shared_by) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING RETURNING user_id",
        [row.id, row.learner_id, req.user.id],
      );
      sharedWithChild = true;
      await notify(row.learner_id, "New file for you", `"${row.title}" is ready for you.`);
      if (inserted.rowCount) await logEvent(row.id, req.user.id, "shared", row.learner_name || "");
    }
    await audit(req, `materials.review.${action}`, "learning_material", row.id, {});
    changed(await audience(row.id));
    res.json({ status: move.to, sharedWithChild });
  });

  // Links (or unlinks) a lesson plan the user made from this file, for the people reviewing it to read.
  app.post("/api/materials/:id/plan", ...anyone, async (req, res) => {
    const row = await changeableMaterial(req, res);
    if (!row) return;
    if (row.scope !== "personal") return bad(res, "Lesson plans are linked to shared files only.");
    const planId = req.body?.planId || null;
    if (planId) {
      if (!isUuid(planId)) return bad(res, "Choose a valid lesson plan.");
      const plan = await pool.query("SELECT 1 FROM lesson_plans WHERE id=$1 AND author_id=$2 AND status<>'cancelled'", [planId, req.user.id]);
      if (!plan.rowCount) return bad(res, "You can link one of your own lesson plans.", 403);
    }
    await pool.query("UPDATE learning_materials SET plan_id=$1,updated_at=NOW() WHERE id=$2", [planId, row.id]);
    await logEvent(row.id, req.user.id, planId ? "plan" : "plan_removed");
    changed(await audience(row.id));
    res.json({ ok: true });
  });

  /* ---------- comments ---------- */

  app.post("/api/materials/:id/comments", ...anyone, async (req, res) => {
    const row = await loadMaterial(req.user, req.params.id);
    if (!row) return bad(res, "This file isn't available.", 404);
    if (row.scope !== "personal") return bad(res, "Comments are for shared files.");
    const comment = normalizeComment(req.body?.body);
    if (comment.error) return bad(res, comment.error);
    const recent = await pool.query(
      "SELECT count(*)::int n FROM learning_material_comments WHERE user_id=$1 AND created_at > NOW() - INTERVAL '1 minute'", [req.user.id],
    );
    if (recent.rows[0].n >= 10) return bad(res, "You're commenting too fast. Wait a moment.", 429);
    const saved = await pool.query(
      "INSERT INTO learning_material_comments(material_id,user_id,body) VALUES ($1,$2,$3) RETURNING id", [row.id, req.user.id, comment.body],
    );
    const people = await audience(row.id);
    for (const userId of people.filter((id) => id !== req.user.id)) {
      await notify(userId, "New comment on a shared file", `${req.user.name} on "${row.title}": ${comment.body.slice(0, 200)}`);
    }
    changed(people);
    res.status(201).json({ id: saved.rows[0].id });
  });

  app.delete("/api/materials/:id/comments/:commentId", ...anyone, async (req, res) => {
    const row = await loadMaterial(req.user, req.params.id);
    if (!row || !isUuid(req.params.commentId)) return bad(res, "This comment isn't available.", 404);
    const removed = await pool.query(
      "DELETE FROM learning_material_comments WHERE id=$1 AND material_id=$2 AND (user_id=$3 OR $4) RETURNING id",
      [req.params.commentId, row.id, req.user.id, row.owner_id === req.user.id],
    );
    if (!removed.rowCount) return bad(res, "You can only delete your own comments.", 403);
    changed(await audience(row.id));
    res.json({ ok: true });
  });
}

module.exports = { registerMaterialRoutes, setupMaterials, materialsSchemaSql };
