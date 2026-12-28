"use strict";

// Teacher groups live in the chat tables (conversations.kind='class') and open in the Messages screen.
//
// Safety rules, all enforced in class_group_people():
// - a teacher can only add students connected to them or active in a course they teach;
// - a student is in a group only while at least one linked parent is in it too;
// - removing a parent link, ending the connection, or blocking the teacher ends access.
// Membership is worked out again each time a group is opened, listed or posted to, so nothing
// else in the app has to remember to update it.
const { randomUUID } = require("node:crypto");
const { activeAccount, communityHeader, listCommunityChats } = require("./community-routes");
const { addNotice } = require("./chat-notices");
const { noticeOfDetails } = require("./chat-options-routes");
const {
  MAX_GROUP_STUDENTS, MAX_TEACHER_GROUPS, groupTypes, normalizeStudentIds, normalizeGroupDetails, normalizeNewGroup, classGroupSendState,
} = require("./class-groups");

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const classGroupSchemaSql = `
  CREATE TABLE IF NOT EXISTS class_groups (
    conversation_id UUID PRIMARY KEY REFERENCES conversations(id) ON DELETE CASCADE,
    owner_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    group_type TEXT NOT NULL CHECK (group_type IN ('class','parents','student')),
    posting TEXT NOT NULL CHECK (posting IN ('teacher','everyone')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    closed_at TIMESTAMPTZ
  );
  CREATE INDEX IF NOT EXISTS idx_class_groups_owner ON class_groups(owner_id) WHERE closed_at IS NULL;
  -- taken_out_by is the parent who took their child out; only a parent can undo that.
  CREATE TABLE IF NOT EXISTS class_group_students (
    conversation_id UUID NOT NULL REFERENCES class_groups(conversation_id) ON DELETE CASCADE,
    learner_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    added_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    removed_at TIMESTAMPTZ,
    taken_out_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
    PRIMARY KEY (conversation_id, learner_id)
  );
  CREATE INDEX IF NOT EXISTS idx_class_group_students_learner ON class_group_students(learner_id);
  CREATE TABLE IF NOT EXISTS class_group_left (
    conversation_id UUID NOT NULL REFERENCES class_groups(conversation_id) ON DELETE CASCADE,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    left_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (conversation_id, user_id)
  );
  -- Parents who opened the invite link and asked to add their child.
  CREATE TABLE IF NOT EXISTS class_group_requests (
    conversation_id UUID NOT NULL REFERENCES class_groups(conversation_id) ON DELETE CASCADE,
    learner_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    requested_by INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (conversation_id, learner_id)
  );

  CREATE OR REPLACE FUNCTION class_group_student_ok(teacher INTEGER, student INTEGER) RETURNS boolean LANGUAGE sql STABLE AS $$
    SELECT EXISTS (SELECT 1 FROM users u WHERE u.id=student AND u.role='student' AND u.is_active AND u.account_approval_status='approved')
      AND (EXISTS (SELECT 1 FROM educator_connection_requests r WHERE r.teacher_id=teacher AND r.learner_id=student AND r.status='accepted')
        OR EXISTS (SELECT 1 FROM learning_course_staff s JOIN learning_courses c ON c.id=s.course_id AND c.status='published'
             JOIN learning_enrollments e ON e.course_id=c.id AND e.learner_id=student AND e.status='active'
           WHERE s.staff_user_id=teacher))
      AND NOT EXISTS (SELECT 1 FROM user_blocks b
        WHERE (b.blocker_id=teacher AND (b.blocked_id=student OR b.blocked_id IN (SELECT guardian_id FROM family_links WHERE learner_id=student AND revoked_at IS NULL)))
           OR (b.blocked_id=teacher AND (b.blocker_id=student OR b.blocker_id IN (SELECT guardian_id FROM family_links WHERE learner_id=student AND revoked_at IS NULL))))
  $$;

  CREATE OR REPLACE FUNCTION class_group_people(ids UUID[])
  RETURNS TABLE(conversation_id UUID, user_id INTEGER, learner_id INTEGER, is_parent BOOLEAN) LANGUAGE sql STABLE AS $$
    WITH parents AS (
      SELECT g.conversation_id cid,g.group_type,s.learner_id sid,f.guardian_id pid
      FROM class_groups g
      JOIN class_group_students s ON s.conversation_id=g.conversation_id AND s.removed_at IS NULL
      JOIN family_links f ON f.learner_id=s.learner_id AND f.revoked_at IS NULL AND f.guardian_id<>g.owner_id
      JOIN users p ON p.id=f.guardian_id AND p.is_active AND p.account_approval_status='approved'
      WHERE g.conversation_id=ANY(ids) AND g.closed_at IS NULL
        AND class_group_student_ok(g.owner_id,s.learner_id)
        AND NOT EXISTS (SELECT 1 FROM class_group_left l WHERE l.conversation_id=g.conversation_id AND l.user_id=f.guardian_id)
    )
    SELECT cid,pid,sid,true FROM parents
    UNION
    SELECT cid,sid,sid,false FROM parents WHERE group_type<>'parents'
  $$;

  -- Makes conversation_members match. The history setting (chat-options-routes.js) decides which earlier messages new people see.
  CREATE OR REPLACE FUNCTION sync_class_groups(ids UUID[]) RETURNS void LANGUAGE plpgsql AS $$
    BEGIN
      WITH want AS (
        SELECT p.conversation_id cid,p.user_id uid FROM class_group_people(ids) p
        UNION SELECT g.conversation_id,g.owner_id FROM class_groups g WHERE g.conversation_id=ANY(ids) AND g.closed_at IS NULL
      )
      UPDATE conversation_members m SET removed_at=NOW(),is_admin=false
      WHERE m.conversation_id=ANY(ids) AND m.removed_at IS NULL
        AND NOT EXISTS (SELECT 1 FROM want WHERE cid=m.conversation_id AND uid=m.user_id);
      WITH want AS (
        SELECT p.conversation_id cid,p.user_id uid FROM class_group_people(ids) p
        UNION SELECT g.conversation_id,g.owner_id FROM class_groups g WHERE g.conversation_id=ANY(ids) AND g.closed_at IS NULL
      )
      INSERT INTO conversation_members(conversation_id,user_id,last_read_at)
      SELECT cid,uid,NOW() FROM want
      WHERE NOT EXISTS (SELECT 1 FROM conversation_members m WHERE m.conversation_id=cid AND m.user_id=uid AND m.removed_at IS NULL)
      ORDER BY cid,uid
      ON CONFLICT (conversation_id,user_id) DO UPDATE SET removed_at=NULL,last_read_at=NOW()
        WHERE conversation_members.removed_at IS NOT NULL;
    END
  $$;
`;

async function setupClassGroups(pool) {
  await pool.query(classGroupSchemaSql);
}

// A group is hidden from everyone while its teacher's account is switched off.
const openGroup = `EXISTS (SELECT 1 FROM class_groups g JOIN users u ON u.id=g.owner_id
  WHERE g.conversation_id=c.id AND g.closed_at IS NULL AND ${activeAccount})`;

function syncGroups(db, ids) {
  return db.query("SELECT sync_class_groups($1::uuid[])", [ids]);
}

async function syncGroupsOf(pool, userId) {
  const ids = (await pool.query(
    `SELECT conversation_id id FROM class_groups WHERE owner_id=$1 AND closed_at IS NULL
     UNION SELECT s.conversation_id FROM class_group_students s
       WHERE s.learner_id=$1 OR s.learner_id IN (SELECT learner_id FROM family_links WHERE guardian_id=$1)
     UNION SELECT m.conversation_id FROM conversation_members m JOIN class_groups g ON g.conversation_id=m.conversation_id
       WHERE m.user_id=$1 AND m.removed_at IS NULL`,
    [userId],
  )).rows.map((row) => row.id);
  if (ids.length) await syncGroups(pool, ids);
}

// Same shape as loadCommunityChat. Null when it is not a teacher group, or the person is not in it.
async function loadClassGroupChat(pool, user, conversationId) {
  const found = await pool.query(`SELECT 1 FROM conversations c WHERE c.id=$1 AND c.kind='class' AND ${openGroup}`, [conversationId]);
  if (!found.rowCount) return null;
  await syncGroups(pool, [conversationId]);
  const conversation = (await pool.query(
    `SELECT c.*,g.owner_id,g.group_type,g.posting,o.name owner_name,me.is_admin FROM conversations c
     JOIN class_groups g ON g.conversation_id=c.id JOIN users o ON o.id=g.owner_id
     JOIN conversation_members me ON me.conversation_id=c.id AND me.user_id=$2 AND me.removed_at IS NULL
     WHERE c.id=$1`,
    [conversationId, user.id],
  )).rows[0];
  if (!conversation) return null;
  // Group admins (parents the teacher chose) can post, pin and delete messages; the rest stays with the teacher.
  const isOwner = conversation.owner_id === user.id;
  const isAdmin = isOwner || (conversation.is_admin && user.role !== "student");
  return {
    group: true,
    classGroup: true,
    isOwner,
    conversation,
    role: isAdmin ? "admin" : "member",
    otherId: null,
    otherName: conversation.name,
    otherRole: "class",
    readOnly: false,
    send: classGroupSendState(isAdmin, conversation.posting, conversation.replies),
  };
}

async function classGroupHeader(pool, chat, user, reportReasons) {
  const header = await communityHeader(pool, chat, user);
  const { conversation } = chat;
  return {
    ...header,
    ...chat.send,
    classGroup: true,
    canManage: chat.isOwner,
    requests: chat.isOwner ? header.requests : 0,
    groupType: conversation.group_type,
    posting: conversation.posting,
    teacherName: conversation.owner_name,
    teacherId: conversation.owner_id,
    audienceLabel: groupTypes[conversation.group_type].label,
    canMedia: chat.send.canSend,
    canLeave: !chat.isOwner && user.role === "parent",
    other: { ...header.other, role: "class" },
    reportReasons,
  };
}

async function listClassGroupChats(pool, user, preview) {
  await syncGroupsOf(pool, user.id);
  const chats = await listCommunityChats(pool, user, preview, { kind: "class", where: `AND ${openGroup}` });
  const open = new Set((await pool.query("SELECT conversation_id id FROM class_groups WHERE conversation_id=ANY($1::uuid[]) AND (posting='everyone' OR owner_id=$2)", [chats.map((chat) => chat.id), user.id])).rows.map((row) => row.id));
  return chats.map((chat) => ({ ...chat, classGroup: true, canSend: chat.isAdmin || open.has(chat.id), other: { ...chat.other, role: "class" } }));
}

// Groups a parent left, or took their only child out of, that they can still go back to.
async function listLeftGroups(pool, user) {
  if (user.role !== "parent") return [];
  return (await pool.query(
    `SELECT DISTINCT c.id,c.name,o.name "teacherName" FROM conversations c
     JOIN class_groups g ON g.conversation_id=c.id JOIN users o ON o.id=g.owner_id
     JOIN class_group_students s ON s.conversation_id=c.id
     JOIN family_links f ON f.learner_id=s.learner_id AND f.guardian_id=$1 AND f.revoked_at IS NULL
     WHERE ${openGroup} AND class_group_student_ok(g.owner_id,s.learner_id)
       AND (s.taken_out_by IS NOT NULL OR (s.removed_at IS NULL
         AND EXISTS (SELECT 1 FROM class_group_left l WHERE l.conversation_id=c.id AND l.user_id=$1)))
       AND NOT EXISTS (SELECT 1 FROM conversation_members m WHERE m.conversation_id=c.id AND m.user_id=$1 AND m.removed_at IS NULL)
     ORDER BY c.name`,
    [user.id],
  )).rows;
}

function registerClassGroupRoutes(app, { pool, authenticate, requireRole, audit, broadcast, communityBroadcast, isLimitedUser, limitedMessage }) {
  const teacherOnly = [authenticate, requireRole("teacher", "tutor")];
  const parentOnly = [authenticate, requireRole("parent")];
  const bad = (res, error, status = 400) => res.status(status).json({ error });
  const missing = (res) => bad(res, "This group is not available.", 404);

  // Loads the group for its teacher only.
  async function ownGroup(req) {
    if (!uuidPattern.test(String(req.params.id))) return null;
    const chat = await loadClassGroupChat(pool, req.user, req.params.id);
    return chat?.isOwner ? chat.conversation : null;
  }

  async function memberIds(db, id) {
    return (await db.query("SELECT user_id FROM conversation_members WHERE conversation_id=$1 AND removed_at IS NULL", [id])).rows.map((row) => row.user_id);
  }

  // Updates who is in the group, tells people who were just added, and refreshes everyone's screen.
  async function applyChange(group, { announce = false, before = [], notice = null } = {}) {
    await syncGroups(pool, [group.id]);
    if (notice) await addNotice(pool, group.id, notice[0], notice[1]);
    const after = await memberIds(pool, group.id);
    const joined = after.filter((id) => !before.includes(id) && id !== group.owner_id);
    if (announce && joined.length) {
      const notices = await pool.query(
        `INSERT INTO notifications(user_id,title,body)
         SELECT p.user_id,'Added to a group',
           CASE WHEN bool_or(p.is_parent) AND $4<>'parents' THEN $2 || ' added you and ' || string_agg(DISTINCT s.name,', ') || ' to "' || $3 || '". You can leave from Group info.'
                WHEN bool_or(p.is_parent) THEN $2 || ' added you to "' || $3 || '", a group for parents. You can leave from Group info.'
                ELSE $2 || ' added you to "' || $3 || '".' END
         FROM class_group_people(ARRAY[$1]::uuid[]) p JOIN users s ON s.id=p.learner_id
         WHERE p.user_id=ANY($5::int[]) GROUP BY p.user_id RETURNING *`,
        [group.id, group.owner_name, group.name, group.group_type, joined],
      );
      for (const notification of notices.rows) broadcast({ type: "notification", userId: notification.user_id, notification });
    }
    for (const userId of new Set([...before, ...after])) broadcast({ type: "chat-updated", userId, conversationId: group.id, community: true });
  }

  // Why some of these students can't be added, or null when all can.
  async function studentProblem(teacherId, ids, groupId = null) {
    const rows = (await pool.query(
      `SELECT u.name,class_group_student_ok($1,u.id) ok,
         EXISTS (SELECT 1 FROM family_links f JOIN users p ON p.id=f.guardian_id AND p.is_active AND p.account_approval_status='approved'
           WHERE f.learner_id=u.id AND f.revoked_at IS NULL AND f.guardian_id<>$1) has_parent,
         EXISTS (SELECT 1 FROM family_links f JOIN users p ON p.id=f.guardian_id AND p.is_active AND p.account_approval_status='approved'
           WHERE f.learner_id=u.id AND f.revoked_at IS NULL AND f.guardian_id<>$1
             AND NOT EXISTS (SELECT 1 FROM class_group_left l WHERE l.conversation_id=$3 AND l.user_id=p.id)) has_present_parent,
         EXISTS (SELECT 1 FROM class_group_students s WHERE s.conversation_id=$3 AND s.learner_id=u.id AND s.taken_out_by IS NOT NULL) taken_out
       FROM users u WHERE u.id=ANY($2::int[])`,
      [teacherId, ids, groupId],
    )).rows;
    if (rows.length !== ids.length || rows.some((row) => !row.ok)) return "You can only add students who are connected to you or in your courses.";
    const names = (list) => list.map((row) => row.name).join(", ");
    const alone = rows.filter((row) => !row.has_parent);
    if (alone.length) return `${names(alone)}: no parent account is linked yet. A parent must be linked before a student can join a group.`;
    const out = rows.filter((row) => row.taken_out || !row.has_present_parent);
    if (out.length) return `${names(out)}: a parent left this group or took their child out. Only the parent can undo that.`;
    return null;
  }

  // Everyone the teacher could add, with their batches for quick selection.
  app.get("/api/class-groups/options", ...teacherOnly, async (req, res) => {
    const [students, batches] = await Promise.all([
      pool.query(
        `SELECT u.id,u.name,COALESCE(fa.profile->'academicProfile'->>'grade','') grade,
           (SELECT COUNT(*)::int FROM family_links f JOIN users p ON p.id=f.guardian_id AND p.is_active AND p.account_approval_status='approved'
             WHERE f.learner_id=u.id AND f.revoked_at IS NULL AND f.guardian_id<>$1) parents
         FROM (SELECT learner_id FROM educator_connection_requests WHERE teacher_id=$1 AND status='accepted'
           UNION SELECT e.learner_id FROM learning_course_staff s JOIN learning_enrollments e ON e.course_id=s.course_id WHERE s.staff_user_id=$1) mine
         JOIN users u ON u.id=mine.learner_id
         LEFT JOIN family_account_applications fa ON fa.user_id=u.id AND fa.role='student'
         WHERE class_group_student_ok($1,u.id) ORDER BY LOWER(u.name),u.id`,
        [req.user.id],
      ),
      pool.query(
        `SELECT b.id,b.name,array_agg(m.learner_id) "studentIds" FROM educator_batches b JOIN educator_batch_members m ON m.batch_id=b.id
         WHERE b.teacher_id=$1 GROUP BY b.id ORDER BY b.name`,
        [req.user.id],
      ),
    ]);
    res.set("Cache-Control", "no-store");
    res.json({ students: students.rows, batches: batches.rows });
  });

  app.post("/api/class-groups", ...teacherOnly, async (req, res) => {
    const { value, error } = normalizeNewGroup(req.body);
    if (error) return bad(res, error);
    if (await isLimitedUser(req.user.id)) return bad(res, limitedMessage, 403);
    const open = await pool.query("SELECT COUNT(*)::int count FROM class_groups WHERE owner_id=$1 AND closed_at IS NULL", [req.user.id]);
    if (open.rows[0].count >= MAX_TEACHER_GROUPS) return bad(res, `You can have up to ${MAX_TEACHER_GROUPS} groups. Delete one you no longer use.`);
    const problem = await studentProblem(req.user.id, value.studentIds);
    if (problem) return bad(res, problem);
    const id = randomUUID();
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      await client.query(
        "INSERT INTO conversations(id,kind,name,description,status,accepted_at) VALUES ($1,'class',$2,$3,'accepted',NOW())",
        [id, value.name, value.description],
      );
      await client.query("INSERT INTO class_groups(conversation_id,owner_id,group_type,posting) VALUES ($1,$2,$3,$4)", [id, req.user.id, value.type, value.posting]);
      await client.query("INSERT INTO class_group_students(conversation_id,learner_id) SELECT $1,x FROM unnest($2::int[]) x", [id, value.studentIds]);
      await client.query("COMMIT");
    } catch (failure) {
      await client.query("ROLLBACK");
      throw failure;
    } finally {
      client.release();
    }
    await applyChange({ id, owner_id: req.user.id, owner_name: req.user.name, name: value.name, group_type: value.type }, { announce: true, notice: [req.user.id, "created the group"] });
    await audit(req, "class_group.create", "conversation", id, { type: value.type, students: value.studentIds.length });
    res.status(201).json({ id, message: "Group created." });
  });

  app.patch("/api/class-groups/:id", ...teacherOnly, async (req, res) => {
    const group = await ownGroup(req);
    if (!group) return missing(res);
    const { value, error } = normalizeGroupDetails(req.body, group.group_type);
    if (error) return bad(res, error);
    await pool.query("UPDATE conversations SET name=$2,description=$3,updated_at=NOW() WHERE id=$1", [group.id, value.name, value.description]);
    await pool.query("UPDATE class_groups SET posting=$2 WHERE conversation_id=$1", [group.id, value.posting]);
    await noticeOfDetails(pool, group, value, req.user.id);
    if (value.posting !== group.posting) await addNotice(pool, group.id, req.user.id, value.posting === "everyone" ? "let everyone send messages" : "set that only the teacher can send messages");
    await audit(req, "class_group.update", "conversation", group.id, { name: value.name, posting: value.posting });
    await communityBroadcast(group, { type: "chat-updated" });
    res.json({ message: "Group saved." });
  });

  app.delete("/api/class-groups/:id", ...teacherOnly, async (req, res) => {
    const group = await ownGroup(req);
    if (!group) return missing(res);
    const before = await memberIds(pool, group.id);
    // The messages stay in the database so a safety report can still be reviewed.
    await pool.query("UPDATE class_groups SET closed_at=NOW() WHERE conversation_id=$1", [group.id]);
    await applyChange(group, { before });
    await audit(req, "class_group.delete", "conversation", group.id, { name: group.name });
    res.json({ message: "Group deleted." });
  });

  // Names only: phone numbers and emails are never sent, and ids only for people the viewer may change.
  app.get("/api/class-groups/:id/members", authenticate, async (req, res) => {
    const chat = uuidPattern.test(String(req.params.id)) ? await loadClassGroupChat(pool, req.user, req.params.id) : null;
    if (!chat) return missing(res);
    const { conversation: group, isOwner } = chat;
    const rows = (await pool.query(
      `SELECT s.learner_id id,u.name,s.taken_out_by IS NOT NULL "takenOut",class_group_student_ok($2,s.learner_id) ok,
         COALESCE((SELECT array_agg(p.name ORDER BY p.name) FROM class_group_people(ARRAY[$1]::uuid[]) x JOIN users p ON p.id=x.user_id
           WHERE x.learner_id=s.learner_id AND x.is_parent),'{}') parents,
         (s.learner_id=$3 OR EXISTS (SELECT 1 FROM family_links f WHERE f.learner_id=s.learner_id AND f.guardian_id=$3 AND f.revoked_at IS NULL)) mine
       FROM class_group_students s JOIN users u ON u.id=s.learner_id
       WHERE s.conversation_id=$1 AND (s.removed_at IS NULL OR s.taken_out_by IS NOT NULL)
       ORDER BY LOWER(u.name),u.id`,
      [group.id, group.owner_id, req.user.id],
    )).rows;
    res.set("Cache-Control", "no-store");
    res.json({
      teacher: group.owner_name,
      students: rows.filter((row) => isOwner || row.mine || row.parents.length).map((row) => ({
        id: isOwner || row.mine ? row.id : null,
        name: row.name,
        parents: row.parents,
        mine: row.mine,
        takenOut: row.takenOut,
        note: row.parents.length ? "" : row.takenOut ? "A parent took them out" : !row.ok ? "No longer connected to the teacher" : "No parent in the group",
      })),
    });
  });

  // Adds students to a group and returns the reason when that is not possible.
  async function addStudents(group, ids, byId) {
    const problem = await studentProblem(group.owner_id, ids, group.id);
    if (problem) return problem;
    const total = await pool.query(
      "SELECT COUNT(*)::int count FROM class_group_students WHERE conversation_id=$1 AND removed_at IS NULL AND learner_id<>ALL($2::int[])", [group.id, ids],
    );
    if (total.rows[0].count + ids.length > MAX_GROUP_STUDENTS) return `A group can have up to ${MAX_GROUP_STUDENTS} students.`;
    const before = await memberIds(pool, group.id);
    await pool.query(
      `INSERT INTO class_group_students(conversation_id,learner_id) SELECT $1,x FROM unnest($2::int[]) x
       ON CONFLICT (conversation_id,learner_id) DO UPDATE SET removed_at=NULL,added_at=NOW()
         WHERE class_group_students.removed_at IS NOT NULL AND class_group_students.taken_out_by IS NULL`,
      [group.id, ids],
    );
    await pool.query("DELETE FROM class_group_requests WHERE conversation_id=$1 AND learner_id=ANY($2::int[])", [group.id, ids]);
    const names = (await pool.query("SELECT string_agg(name,', ' ORDER BY name) names FROM users WHERE id=ANY($1::int[])", [ids])).rows[0].names;
    await applyChange(group, { announce: true, before, notice: [byId, `added ${names}`] });
    return "";
  }

  app.get("/api/class-groups/:id/requests", ...teacherOnly, async (req, res) => {
    const group = await ownGroup(req);
    if (!group) return missing(res);
    const rows = (await pool.query(
      `SELECT u.id,u.name,'Asked by ' || p.name detail FROM class_group_requests r JOIN users u ON u.id=r.learner_id JOIN users p ON p.id=r.requested_by
       WHERE r.conversation_id=$1 ORDER BY r.created_at LIMIT 200`, [group.id],
    )).rows;
    res.set("Cache-Control", "no-store");
    res.json({ requests: rows });
  });

  app.post("/api/class-groups/:id/requests/:studentId", ...teacherOnly, async (req, res) => {
    const group = await ownGroup(req);
    const studentId = Number(req.params.studentId);
    if (!group || !Number.isSafeInteger(studentId)) return missing(res);
    if (typeof req.body?.approve !== "boolean") return bad(res, "Choose whether to add this student.");
    const asked = (await pool.query(
      "SELECT r.requested_by,u.name FROM class_group_requests r JOIN users u ON u.id=r.learner_id WHERE r.conversation_id=$1 AND r.learner_id=$2", [group.id, studentId],
    )).rows[0];
    if (!asked) return bad(res, "This request was already answered.", 404);
    if (req.body.approve) {
      if (await isLimitedUser(req.user.id)) return bad(res, limitedMessage, 403);
      const problem = await addStudents(group, [studentId], req.user.id);
      if (problem) return bad(res, problem);
    } else {
      await pool.query("DELETE FROM class_group_requests WHERE conversation_id=$1 AND learner_id=$2", [group.id, studentId]);
      const notice = (await pool.query("INSERT INTO notifications(user_id,title,body) VALUES ($1,'Request not accepted',$2) RETURNING *", [asked.requested_by, `${group.owner_name} did not add ${asked.name} to "${group.name}".`])).rows[0];
      broadcast({ type: "notification", userId: asked.requested_by, notification: notice });
    }
    await audit(req, req.body.approve ? "class_group.request_approve" : "class_group.request_reject", "user", String(studentId), { conversationId: group.id });
    res.json({ message: req.body.approve ? `${asked.name} was added.` : "Request declined." });
  });

  app.post("/api/class-groups/:id/students", ...teacherOnly, async (req, res) => {
    const group = await ownGroup(req);
    if (!group) return missing(res);
    if (group.group_type === "student") return bad(res, "This group is for one student. Create a new group to add more.");
    const ids = normalizeStudentIds(req.body?.studentIds);
    if (!ids) return bad(res, "Choose the students to add.");
    if (await isLimitedUser(req.user.id)) return bad(res, limitedMessage, 403);
    const problem = await addStudents(group, ids, req.user.id);
    if (problem) return bad(res, problem);
    await audit(req, "class_group.students_add", "conversation", group.id, { students: ids });
    res.json({ message: ids.length === 1 ? "Student added." : `${ids.length} students added.` });
  });

  // Parents in the group, and which of them the teacher made group admins.
  app.get("/api/class-groups/:id/admins", ...teacherOnly, async (req, res) => {
    const group = await ownGroup(req);
    if (!group) return missing(res);
    const rows = (await pool.query(
      `SELECT u.id,u.name,m.is_admin admin,(SELECT string_agg(DISTINCT s.name,', ') FROM class_group_people(ARRAY[$1]::uuid[]) p JOIN users s ON s.id=p.learner_id WHERE p.user_id=u.id AND p.is_parent) children
       FROM conversation_members m JOIN users u ON u.id=m.user_id AND u.role<>'student'
       WHERE m.conversation_id=$1 AND m.removed_at IS NULL AND u.id<>$2 ORDER BY LOWER(u.name),u.id`, [group.id, group.owner_id],
    )).rows;
    res.set("Cache-Control", "no-store");
    res.json({ people: rows });
  });

  app.patch("/api/class-groups/:id/admins/:userId", ...teacherOnly, async (req, res) => {
    const group = await ownGroup(req);
    const userId = Number(req.params.userId);
    if (!group || !Number.isSafeInteger(userId)) return missing(res);
    if (typeof req.body?.admin !== "boolean") return bad(res, "Choose whether this person is a group admin.");
    const changed = (await pool.query(
      `UPDATE conversation_members m SET is_admin=$3 FROM users u WHERE u.id=m.user_id AND u.role<>'student' AND m.conversation_id=$1 AND m.user_id=$2
         AND m.removed_at IS NULL AND m.user_id<>$4 RETURNING u.name`, [group.id, userId, req.body.admin, group.owner_id],
    )).rows[0];
    if (!changed) return bad(res, "Only parents in this group can be group admins.");
    await addNotice(pool, group.id, req.user.id, req.body.admin ? `made ${changed.name} a group admin` : `removed ${changed.name} as group admin`);
    await audit(req, req.body.admin ? "class_group.admin_add" : "class_group.admin_remove", "user", String(userId), { conversationId: group.id });
    await communityBroadcast(group, { type: "chat-updated" });
    res.json({ message: req.body.admin ? `${changed.name} is now a group admin.` : `${changed.name} is no longer a group admin.` });
  });

  // A new group with the same students and settings.
  app.post("/api/class-groups/:id/copy", ...teacherOnly, async (req, res) => {
    const group = await ownGroup(req);
    if (!group) return missing(res);
    if (await isLimitedUser(req.user.id)) return bad(res, limitedMessage, 403);
    const { value, error } = normalizeGroupDetails({ name: req.body?.name, description: group.description, posting: group.posting }, group.group_type);
    if (error) return bad(res, error);
    const open = await pool.query("SELECT COUNT(*)::int count FROM class_groups WHERE owner_id=$1 AND closed_at IS NULL", [req.user.id]);
    if (open.rows[0].count >= MAX_TEACHER_GROUPS) return bad(res, `You can have up to ${MAX_TEACHER_GROUPS} groups. Delete one you no longer use.`);
    // Only students who still have a parent in the group come along; a parent who left is not added again.
    const students = (await pool.query("SELECT DISTINCT learner_id FROM class_group_people(ARRAY[$1]::uuid[])", [group.id])).rows.map((row) => row.learner_id);
    if (!students.length) return bad(res, "There are no students to copy.");
    const id = randomUUID();
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      await client.query(
        `INSERT INTO conversations(id,kind,name,description,status,accepted_at,replies,sharing,edit_info,inviting,history,disappear_hours)
         SELECT $1,'class',$3,description,'accepted',NOW(),replies,sharing,edit_info,inviting,history,disappear_hours FROM conversations WHERE id=$2`, [id, group.id, value.name],
      );
      await client.query("INSERT INTO class_groups(conversation_id,owner_id,group_type,posting) VALUES ($1,$2,$3,$4)", [id, req.user.id, group.group_type, group.posting]);
      await client.query("INSERT INTO class_group_students(conversation_id,learner_id) SELECT $1,x FROM unnest($2::int[]) x", [id, students]);
      await client.query("INSERT INTO class_group_left(conversation_id,user_id) SELECT $1,user_id FROM class_group_left WHERE conversation_id=$2", [id, group.id]);
      await client.query("COMMIT");
    } catch (failure) {
      await client.query("ROLLBACK");
      throw failure;
    } finally {
      client.release();
    }
    await applyChange({ id, owner_id: req.user.id, owner_name: req.user.name, name: value.name, group_type: group.group_type }, { announce: true, notice: [req.user.id, "created the group"] });
    await audit(req, "class_group.copy", "conversation", id, { from: group.id });
    res.status(201).json({ id, message: "Group copied." });
  });

  // Teachers who already teach every student in the group, so handing it over adds no one new to a child.
  async function possibleOwners(group) {
    return (await pool.query(
      `SELECT DISTINCT u.id,u.name FROM users u
       WHERE u.role IN ('teacher','tutor') AND u.id<>$2 AND ${activeAccount}
         AND (u.id IN (SELECT teacher_id FROM educator_connection_requests WHERE status='accepted' AND learner_id IN (SELECT learner_id FROM class_group_students WHERE conversation_id=$1 AND removed_at IS NULL))
           OR u.id IN (SELECT s.staff_user_id FROM learning_course_staff s JOIN learning_enrollments e ON e.course_id=s.course_id WHERE e.learner_id IN (SELECT learner_id FROM class_group_students WHERE conversation_id=$1 AND removed_at IS NULL)))
         AND NOT EXISTS (SELECT 1 FROM class_group_students s WHERE s.conversation_id=$1 AND s.removed_at IS NULL AND NOT class_group_student_ok(u.id,s.learner_id))
       ORDER BY u.name`, [group.id, group.owner_id],
    )).rows;
  }

  app.get("/api/class-groups/:id/owners", ...teacherOnly, async (req, res) => {
    const group = await ownGroup(req);
    if (!group) return missing(res);
    res.set("Cache-Control", "no-store");
    res.json({ teachers: await possibleOwners(group) });
  });

  app.post("/api/class-groups/:id/owner", ...teacherOnly, async (req, res) => {
    const group = await ownGroup(req);
    if (!group) return missing(res);
    const next = (await possibleOwners(group)).find((teacher) => teacher.id === Number(req.body?.teacherId));
    if (!next) return bad(res, "Choose a teacher who teaches every student in this group.");
    if (await isLimitedUser(next.id)) return bad(res, "This teacher can't take over groups right now.");
    const before = await memberIds(pool, group.id);
    await pool.query("UPDATE class_groups SET owner_id=$2 WHERE conversation_id=$1 AND owner_id=$3", [group.id, next.id, req.user.id]);
    await pool.query("DELETE FROM chat_invites WHERE conversation_id=$1", [group.id]);
    await applyChange({ ...group, owner_id: next.id }, { before, notice: [req.user.id, `handed the group to ${next.name}`] });
    const notice = (await pool.query("INSERT INTO notifications(user_id,title,body) VALUES ($1,'You have a new group',$2) RETURNING *", [next.id, `${req.user.name} handed "${group.name}" to you. Open Messages to see it.`])).rows[0];
    broadcast({ type: "notification", userId: next.id, notification: notice });
    await audit(req, "class_group.owner", "conversation", group.id, { to: next.id });
    res.json({ message: `${next.name} runs this group now.` });
  });

  // The teacher removes a student (and their parents), or a parent takes their own child out.
  app.delete("/api/class-groups/:id/students/:studentId", authenticate, requireRole("teacher", "tutor", "parent"), async (req, res) => {
    const chat = uuidPattern.test(String(req.params.id)) ? await loadClassGroupChat(pool, req.user, req.params.id) : null;
    const studentId = Number(req.params.studentId);
    if (!chat || !Number.isSafeInteger(studentId)) return missing(res);
    const { conversation: group, isOwner } = chat;
    if (isOwner && group.group_type === "student") return bad(res, "This group is for one student. Delete the group instead.");
    if (!isOwner) {
      const link = await pool.query("SELECT 1 FROM family_links WHERE guardian_id=$1 AND learner_id=$2 AND revoked_at IS NULL", [req.user.id, studentId]);
      if (!link.rowCount) return bad(res, "You can only take your own child out.", 403);
    }
    const before = await memberIds(pool, group.id);
    const changed = await pool.query(
      "UPDATE class_group_students SET removed_at=NOW(),taken_out_by=$3 WHERE conversation_id=$1 AND learner_id=$2 AND removed_at IS NULL",
      [group.id, studentId, isOwner ? null : req.user.id],
    );
    if (!changed.rowCount) return bad(res, "This student is not in the group.", 404);
    const { name } = (await pool.query("SELECT name FROM users WHERE id=$1", [studentId])).rows[0];
    await applyChange(group, { before, notice: [req.user.id, isOwner ? `removed ${name}` : `took ${name} out`] });
    await audit(req, isOwner ? "class_group.student_remove" : "class_group.child_taken_out", "user", String(studentId), { conversationId: group.id });
    res.json({ message: isOwner ? "Student removed." : "Your child was taken out of the group." });
  });

  app.post("/api/class-groups/:id/leave", ...parentOnly, async (req, res) => {
    const chat = uuidPattern.test(String(req.params.id)) ? await loadClassGroupChat(pool, req.user, req.params.id) : null;
    if (!chat) return missing(res);
    const before = await memberIds(pool, chat.conversation.id);
    await pool.query("INSERT INTO class_group_left(conversation_id,user_id) VALUES ($1,$2) ON CONFLICT DO NOTHING", [chat.conversation.id, req.user.id]);
    await applyChange(chat.conversation, { before, notice: [req.user.id, "left"] });
    await audit(req, "class_group.leave", "conversation", chat.conversation.id);
    res.json({ message: "You left the group. To come back, open Archived in Messages." });
  });

  // A parent comes back, or puts back a child who was taken out.
  app.post("/api/class-groups/:id/rejoin", ...parentOnly, async (req, res) => {
    if (!uuidPattern.test(String(req.params.id))) return missing(res);
    const { id } = req.params;
    const group = (await pool.query(
      `SELECT c.id,c.name,g.owner_id,g.group_type FROM conversations c JOIN class_groups g ON g.conversation_id=c.id
       WHERE c.id=$1 AND ${openGroup} AND EXISTS (SELECT 1 FROM class_group_students s JOIN family_links f ON f.learner_id=s.learner_id AND f.revoked_at IS NULL
         WHERE s.conversation_id=c.id AND f.guardian_id=$2 AND (s.removed_at IS NULL OR s.taken_out_by IS NOT NULL))`,
      [id, req.user.id],
    )).rows[0];
    if (!group) return missing(res);
    const before = await memberIds(pool, id);
    await pool.query("DELETE FROM class_group_left WHERE conversation_id=$1 AND user_id=$2", [id, req.user.id]);
    await pool.query(
      `UPDATE class_group_students SET removed_at=NULL,taken_out_by=NULL WHERE conversation_id=$1 AND taken_out_by IS NOT NULL
       AND learner_id IN (SELECT learner_id FROM family_links WHERE guardian_id=$2 AND revoked_at IS NULL)`,
      [id, req.user.id],
    );
    await applyChange(group, { before, notice: [req.user.id, "came back"] });
    if (!(await memberIds(pool, id)).includes(req.user.id)) return bad(res, "You can't rejoin because your child is no longer connected to this teacher.", 403);
    await audit(req, "class_group.rejoin", "conversation", id);
    res.json({ message: "You're back in the group." });
  });

  return {
    // For invite links that need no approval.
    async addClassStudents(id, ids, byId) {
      const group = (await pool.query(
        "SELECT c.id,c.name,g.owner_id,g.group_type,o.name owner_name FROM conversations c JOIN class_groups g ON g.conversation_id=c.id JOIN users o ON o.id=g.owner_id WHERE c.id=$1", [id],
      )).rows[0];
      return addStudents(group, ids, byId);
    },
  };
}

module.exports = {
  setupClassGroups, registerClassGroupRoutes, loadClassGroupChat, classGroupHeader, listClassGroupChats, listLeftGroups, syncGroupsOf,
};
