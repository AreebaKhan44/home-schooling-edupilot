"use strict";

// Invite links and QR codes for communities, their groups, and teacher groups.
//
// A link never goes around the rules of the chat it leads to:
// - someone an admin removed can't come back with a link;
// - joining a group inside a community also joins the community;
// - a teacher's group is joined by a parent, for a child who is already connected to that teacher.
const { normalizeInvite, newToken, isToken, inviteUrl, qrSvg } = require("./chat-invites");
const { isCommunityAdmin } = require("./community");
const { rightsOf } = require("./chat-options-routes");
const { memberCountSql } = require("./community-routes");
const { communityAdmins, addCommunityMember } = require("./community-group-routes");

const inviteSchemaSql = `
  CREATE TABLE IF NOT EXISTS chat_invites (
    conversation_id UUID PRIMARY KEY REFERENCES conversations(id) ON DELETE CASCADE,
    token TEXT NOT NULL UNIQUE,
    approval BOOLEAN NOT NULL DEFAULT true,
    expires_at TIMESTAMPTZ,
    created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );
`;

async function setupChatInvites(pool) {
  await pool.query(inviteSchemaSql);
}

function registerChatInviteRoutes(app, { pool, authenticate, requireRole, audit, broadcast, loadChat, addClassStudents }) {
  const signedIn = [authenticate, requireRole("parent", "student", "teacher", "tutor", "admin")];
  const bad = (res, error, status = 400) => res.status(status).json({ error });
  const gone = (res) => bad(res, "This invite link no longer works. Ask an admin for a new one.", 404);

  // The chat, for someone who may manage its link (or see it, with view); otherwise answers the request and returns null.
  async function invitable(req, res, { view = false } = {}) {
    const chat = await loadChat(req.user, req.params.conversationId);
    const allowed = chat?.group && (chat.role === "admin" || (view && rightsOf(chat, req.user).canShareInvite));
    if (!allowed) return void bad(res, "Only admins can manage the invite link.", chat?.group ? 403 : 404);
    if (chat.conversation.is_general) return void bad(res, "Everyone in the community is in its general chat. Share the community's link instead.");
    if (chat.conversation.group_type === "student") return void bad(res, "This group is for one student, so it has no invite link.");
    return chat;
  }

  function shape(req, row) {
    if (!row) return null;
    const url = inviteUrl(`${req.protocol}://${req.get("host")}`, row.token);
    return { url, qr: qrSvg(url), approval: row.approval, expiresAt: row.expires_at, expired: Boolean(row.expires_at && new Date(row.expires_at) <= new Date()) };
  }

  app.get("/api/chats/:conversationId/invite", ...signedIn, async (req, res) => {
    const chat = await invitable(req, res, { view: true });
    if (!chat) return undefined;
    const row = (await pool.query("SELECT * FROM chat_invites WHERE conversation_id=$1", [chat.conversation.id])).rows[0];
    res.set("Cache-Control", "no-store");
    return res.json({ invite: shape(req, row) });
  });

  // Makes the link, changes its settings, or replaces it (reset), which stops the old one.
  app.put("/api/chats/:conversationId/invite", ...signedIn, async (req, res) => {
    const chat = await invitable(req, res);
    if (!chat) return undefined;
    const { id } = chat.conversation;
    const current = (await pool.query("SELECT approval FROM chat_invites WHERE conversation_id=$1", [id])).rows[0];
    const { value, error } = normalizeInvite(req.body, current);
    if (error) return bad(res, error);
    const reset = req.body?.reset === true;
    const row = (await pool.query(
      `INSERT INTO chat_invites(conversation_id,token,approval,expires_at,created_by)
       VALUES ($1,$2,$3,CASE WHEN COALESCE($4::int,0)>0 THEN NOW()+make_interval(days => $4) END,$5)
       ON CONFLICT (conversation_id) DO UPDATE SET approval=EXCLUDED.approval,
         token=CASE WHEN $6 THEN EXCLUDED.token ELSE chat_invites.token END,
         created_by=CASE WHEN $6 THEN EXCLUDED.created_by ELSE chat_invites.created_by END,
         expires_at=CASE WHEN $4::int IS NULL THEN chat_invites.expires_at ELSE EXCLUDED.expires_at END
       RETURNING *`,
      [id, newToken(), value.approval, value.days ?? null, req.user.id, reset],
    )).rows[0];
    await audit(req, current ? (reset ? "chat.invite_reset" : "chat.invite_update") : "chat.invite_create", "conversation", id, { approval: row.approval, expiresAt: row.expires_at });
    return res.json({ invite: shape(req, row), message: !current ? "Invite link ready." : reset ? "New link ready. The old one no longer works." : "Invite link saved." });
  });

  app.delete("/api/chats/:conversationId/invite", ...signedIn, async (req, res) => {
    const chat = await invitable(req, res);
    if (!chat) return undefined;
    await pool.query("DELETE FROM chat_invites WHERE conversation_id=$1", [chat.conversation.id]);
    await audit(req, "chat.invite_off", "conversation", chat.conversation.id);
    return res.json({ invite: null, message: "The invite link is off." });
  });

  // What a link leads to and what this person can do with it. Null when the link doesn't work for them.
  async function openInvite(req) {
    if (!isToken(req.params.token)) return null;
    const row = (await pool.query(
      `SELECT c.id,c.kind,c.name,c.description,c.parent_id,p.name parent_name,i.approval,g.owner_id,g.group_type,o.name owner_name,${memberCountSql} members,
         (m.user_id IS NOT NULL AND m.removed_at IS NULL) joined,(m.removed_at IS NOT NULL AND m.left_at IS NULL) removed,
         (pm.user_id IS NOT NULL AND pm.removed_at IS NULL) in_parent,(pm.removed_at IS NOT NULL AND pm.left_at IS NULL) removed_parent,
         EXISTS (SELECT 1 FROM community_join_requests r WHERE r.conversation_id=c.id AND r.user_id=$2) asked
       FROM chat_invites i JOIN conversations c ON c.id=i.conversation_id AND c.closed_at IS NULL
       LEFT JOIN conversations p ON p.id=c.parent_id
       LEFT JOIN class_groups g ON g.conversation_id=c.id LEFT JOIN users o ON o.id=g.owner_id
       LEFT JOIN conversation_members m ON m.conversation_id=c.id AND m.user_id=$2
       LEFT JOIN conversation_members pm ON pm.conversation_id=c.parent_id AND pm.user_id=$2
       WHERE i.token=$1 AND (i.expires_at IS NULL OR i.expires_at>NOW()) AND (c.kind='group' OR (g.closed_at IS NULL AND o.is_active))`,
      [req.params.token, req.user.id],
    )).rows[0];
    if (!row) return null;
    const invite = { ...row, children: [] };
    if (row.kind === "group") {
      if (row.removed || row.removed_parent) return null;
      invite.state = row.joined ? "in" : row.asked ? "asked" : row.approval && !isCommunityAdmin(req.user.role) ? "ask" : "join";
      return invite;
    }
    if (row.joined) invite.state = "in";
    else if (req.user.role !== "parent") invite.state = req.user.role === "student" ? "parent_needed" : "parents_only";
    else invite.state = "children";
    if (req.user.role === "parent") {
      invite.children = (await pool.query(
        `SELECT u.id,u.name,CASE WHEN s.taken_out_by IS NOT NULL OR l.user_id IS NOT NULL THEN 'back'
             WHEN s.learner_id IS NOT NULL AND s.removed_at IS NULL THEN 'in' WHEN r.learner_id IS NOT NULL THEN 'asked'
             WHEN class_group_student_ok($3,u.id) THEN 'ready' ELSE 'not_connected' END state
         FROM family_links f JOIN users u ON u.id=f.learner_id
         LEFT JOIN class_group_students s ON s.conversation_id=$1 AND s.learner_id=u.id
         LEFT JOIN class_group_left l ON l.conversation_id=$1 AND l.user_id=$2 AND s.learner_id IS NOT NULL
         LEFT JOIN class_group_requests r ON r.conversation_id=$1 AND r.learner_id=u.id
         WHERE f.guardian_id=$2 AND f.revoked_at IS NULL ORDER BY LOWER(u.name)`,
        [row.id, req.user.id, row.owner_id],
      )).rows;
    }
    return invite;
  }

  app.get("/api/chat-invites/:token", ...signedIn, async (req, res) => {
    const invite = await openInvite(req);
    if (!invite) return gone(res);
    res.set("Cache-Control", "no-store");
    return res.json({
      id: invite.state === "in" || invite.children.some((child) => child.state === "back") ? invite.id : null,
      name: invite.name, description: invite.description, community: invite.parent_name, teacher: invite.owner_name, teacherId: invite.owner_id,
      members: invite.members, approval: invite.approval, state: invite.state, children: invite.children, classGroup: invite.kind === "class",
    });
  });

  async function notify(userIds, title, body) {
    if (!userIds.length) return;
    const sent = await pool.query("INSERT INTO notifications(user_id,title,body) SELECT x,$2,$3 FROM unnest($1::int[]) x RETURNING *", [userIds, title, body]);
    for (const notification of sent.rows) broadcast({ type: "notification", userId: notification.user_id, notification });
  }
  const tell = (userIds, conversationId) => userIds.forEach((userId) => broadcast({ type: "chat-updated", userId, conversationId, community: true }));

  app.post("/api/chat-invites/:token/join", ...signedIn, async (req, res) => {
    const invite = await openInvite(req);
    if (!invite) return gone(res);
    if (invite.kind === "group") {
      if (invite.state === "in" || invite.state === "asked") return res.json({ joined: invite.state === "in", id: invite.state === "in" ? invite.id : null, message: invite.state === "in" ? "You're already in this chat." : "You already asked. An admin will answer." });
      if (invite.state === "ask") {
        const asked = await pool.query("INSERT INTO community_join_requests(conversation_id,user_id) VALUES ($1,$2) ON CONFLICT DO NOTHING RETURNING 1", [invite.id, req.user.id]);
        if (asked.rowCount) {
          const admins = await communityAdmins(pool, [invite.id, invite.parent_id]);
          await notify(admins, "Request to join", `${req.user.name} used the invite link and asked to join "${invite.name}".`);
          tell(admins, invite.id);
        }
        return res.json({ joined: false, message: "Request sent. You'll get a notification when an admin answers." });
      }
      await addCommunityMember(pool, invite.id, req.user.id);
      await audit(req, "chat.invite_join", "conversation", invite.id);
      tell([req.user.id], invite.id);
      return res.json({ joined: true, id: invite.id, message: `You joined ${invite.name}.` });
    }
    if (invite.state !== "children" && invite.state !== "in") return bad(res, "A parent opens this link to add their child.", 403);
    const chosen = Array.isArray(req.body?.childIds) ? invite.children.filter((child) => child.state === "ready" && req.body.childIds.includes(child.id)) : [];
    if (!chosen.length) return bad(res, "Choose at least one child who is connected to this teacher.");
    const ids = chosen.map((child) => child.id);
    const names = chosen.map((child) => child.name).join(", ");
    if (invite.approval) {
      const asked = await pool.query("INSERT INTO class_group_requests(conversation_id,learner_id,requested_by) SELECT $1,x,$3 FROM unnest($2::int[]) x ON CONFLICT DO NOTHING RETURNING 1", [invite.id, ids, req.user.id]);
      if (asked.rowCount) {
        await notify([invite.owner_id], "Request to join a group", `${req.user.name} asked to add ${names} to "${invite.name}".`);
        tell([invite.owner_id], invite.id);
      }
      return res.json({ joined: false, message: "Request sent. You'll get a notification when the teacher answers." });
    }
    const problem = await addClassStudents(invite.id, ids, req.user.id);
    if (problem) return bad(res, problem);
    await audit(req, "chat.invite_join", "conversation", invite.id, { students: ids });
    return res.json({ joined: true, id: invite.id, message: `${names} joined ${invite.name}.` });
  });
}

module.exports = { setupChatInvites, registerChatInviteRoutes };
