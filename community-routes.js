"use strict";

// Community groups live in the chat tables (conversations.kind='group'), so they open in the
// Messages screen and reuse its photos, files, voice messages, reactions, mute, pin and archive.
// This file holds what only groups need: joining, the group list, group info and the pinned message.
const { communityGroups, audienceLabels, isCommunityAdmin, normalizeCommunity, communitySendState } = require("./community");

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MEMBERS_PAGE = 50;

// The trigger joins every new account whichever sign-up path created it. People an admin
// removed keep their row (removed_at), so they are never added back automatically.
const communitySchemaSql = `
  ALTER TABLE conversations
    ALTER COLUMN teacher_id DROP NOT NULL,
    ALTER COLUMN family_id DROP NOT NULL,
    ALTER COLUMN started_by DROP NOT NULL,
    ADD COLUMN IF NOT EXISTS kind TEXT NOT NULL DEFAULT 'direct',
    ADD COLUMN IF NOT EXISTS scope TEXT,
    ADD COLUMN IF NOT EXISTS name TEXT,
    ADD COLUMN IF NOT EXISTS description TEXT NOT NULL DEFAULT '',
    ADD COLUMN IF NOT EXISTS pinned_message_id UUID REFERENCES conversation_messages(id) ON DELETE SET NULL;
  ALTER TABLE conversations DROP CONSTRAINT IF EXISTS conversations_kind_check;
  ALTER TABLE conversations ADD CONSTRAINT conversations_kind_check CHECK (
    (kind='direct' AND teacher_id IS NOT NULL AND family_id IS NOT NULL AND started_by IS NOT NULL)
    OR (kind='group' AND scope IS NOT NULL AND name IS NOT NULL)
    OR (kind='class' AND name IS NOT NULL));
  CREATE UNIQUE INDEX IF NOT EXISTS idx_conversations_scope ON conversations(scope) WHERE scope IS NOT NULL;
  ALTER TABLE conversation_members ADD COLUMN IF NOT EXISTS removed_at TIMESTAMPTZ;

  CREATE OR REPLACE FUNCTION join_communities(account_id INTEGER) RETURNS void LANGUAGE sql AS $$
    INSERT INTO conversation_members(conversation_id,user_id,last_read_at)
    SELECT c.id,u.id,NOW() FROM users u JOIN conversations c ON c.kind='group'
      AND (u.role IN ('admin','system')
        OR (c.scope='global' AND u.role IN ('student','parent','teacher','tutor'))
        OR c.scope='role:' || u.role
        OR c.scope='role:' || u.secondary_role)
    WHERE account_id IS NULL OR u.id=account_id
    ON CONFLICT DO NOTHING
  $$;
  CREATE OR REPLACE FUNCTION join_communities_on_signup() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN PERFORM join_communities(NEW.id); RETURN NULL; END
  $$;
  DROP TRIGGER IF EXISTS users_join_communities ON users;
  CREATE TRIGGER users_join_communities AFTER INSERT OR UPDATE OF role,secondary_role ON users
    FOR EACH ROW EXECUTE FUNCTION join_communities_on_signup();
`;

async function setupCommunities(pool) {
  await pool.query(communitySchemaSql);
  for (const group of communityGroups) {
    await pool.query(
      `INSERT INTO conversations(id,kind,scope,name,description,status,accepted_at)
       VALUES (gen_random_uuid(),'group',$1,$2,$3,'accepted',NOW()) ON CONFLICT (scope) WHERE scope IS NOT NULL DO NOTHING`,
      [group.scope, group.name, group.description],
    );
  }
  await pool.query("SELECT join_communities(NULL)");
}

// Accounts that can sign in; unverified sign-ups are not counted or notified.
const activeAccount = `u.is_active AND CASE WHEN u.role IN ('teacher','tutor') THEN u.educator_approval_status='approved'
  ELSE u.account_approval_status='approved' END`;

const memberCountSql = `(SELECT COUNT(*)::int FROM conversation_members cm JOIN users u ON u.id=cm.user_id
  WHERE cm.conversation_id=c.id AND cm.removed_at IS NULL AND ${activeAccount})`;

// Same shape as a one-to-one chat from loadChat, with group: true. Null when it is not a
// group, or the person is not in it.
async function loadCommunityChat(pool, user, conversationId) {
  const conversation = (await pool.query(
    `SELECT c.* FROM conversations c JOIN conversation_members me ON me.conversation_id=c.id AND me.user_id=$2 AND me.removed_at IS NULL
     WHERE c.id=$1 AND c.kind='group'`,
    [conversationId, user.id],
  )).rows[0];
  if (!conversation) return null;
  return {
    group: true,
    conversation,
    role: isCommunityAdmin(user.role) ? "admin" : "member",
    otherId: null,
    otherName: conversation.name,
    otherRole: "community",
    readOnly: false,
    send: communitySendState(isCommunityAdmin(user.role)),
  };
}

async function communityHeader(pool, chat, user, preview) {
  const { conversation } = chat;
  const row = (await pool.query(
    `SELECT ${memberCountSql} members,me.pinned_at,me.archived_at,me.muted_until,
            p.id p_id,p.kind p_kind,p.body p_body
     FROM conversations c JOIN conversation_members me ON me.conversation_id=c.id AND me.user_id=$2
     LEFT JOIN conversation_messages p ON p.id=c.pinned_message_id AND p.deleted_at IS NULL
       AND p.created_at > COALESCE(me.cleared_at,'-infinity')
       AND NOT EXISTS (SELECT 1 FROM message_hidden h WHERE h.message_id=p.id AND h.user_id=$2)
     WHERE c.id=$1`,
    [conversation.id, user.id],
  )).rows[0];
  return {
    id: conversation.id,
    group: true,
    isAdmin: chat.role === "admin",
    status: "accepted",
    role: chat.role,
    readOnly: false,
    description: conversation.description,
    audienceLabel: audienceLabels[conversation.scope],
    memberCount: row.members,
    pinnedMessage: row.p_id ? { id: row.p_id, text: preview({ id: row.p_id, kind: row.p_kind, body: row.p_body }).text } : null,
    other: { id: null, name: conversation.name, role: "community", group: true, photoUrl: null, online: null, lastSeenAt: null },
    ...communitySendState(chat.role === "admin"),
    canCall: false,
    canMedia: chat.role === "admin",
    pinned: Boolean(row.pinned_at),
    archived: Boolean(row.archived_at),
    mutedUntil: row.muted_until,
    reportReasons: [],
  };
}

// Teacher groups (class-group-routes.js) reuse this list with kind 'class' and their own extra condition.
async function listCommunityChats(pool, user, preview, { kind = "group", where = "" } = {}) {
  const rows = (await pool.query(
    `SELECT c.id,c.name,c.scope,c.last_message_at,me.pinned_at,me.archived_at,me.muted_until,
            (SELECT COUNT(*)::int FROM conversation_messages m
              WHERE m.conversation_id=c.id AND m.sender_id<>$1 AND m.deleted_at IS NULL
                AND m.created_at > GREATEST(COALESCE(me.last_read_at,'-infinity'),COALESCE(me.cleared_at,'-infinity'))
                AND NOT EXISTS (SELECT 1 FROM message_hidden h WHERE h.message_id=m.id AND h.user_id=$1)) unread,
            lm.id lm_id,lm.kind lm_kind,lm.body lm_body,lm.sender_id lm_sender,lm.created_at lm_at,lm.deleted_at lm_deleted,s.name lm_name
     FROM conversation_members me JOIN conversations c ON c.id=me.conversation_id AND c.kind=$2
     LEFT JOIN LATERAL (
       SELECT m.* FROM conversation_messages m
       WHERE m.conversation_id=c.id AND m.created_at > COALESCE(me.cleared_at,'-infinity')
         AND NOT EXISTS (SELECT 1 FROM message_hidden h WHERE h.message_id=m.id AND h.user_id=$1)
       ORDER BY m.created_at DESC,m.id DESC LIMIT 1) lm ON true
     LEFT JOIN users s ON s.id=lm.sender_id
     WHERE me.user_id=$1 AND me.removed_at IS NULL ${where}
     ORDER BY me.pinned_at DESC NULLS LAST,(c.scope='global') DESC,CASE WHEN c.kind='class' THEN c.last_message_at END DESC,c.name`,
    [user.id, kind],
  )).rows;
  return rows.map((row) => ({
    id: row.id,
    group: true,
    status: "accepted",
    other: { id: null, name: row.name, role: "community", group: true, photoUrl: null, online: null },
    lastMessage: row.lm_id ? {
      ...preview({ id: row.lm_id, kind: row.lm_kind, body: row.lm_body, deleted_at: row.lm_deleted }),
      mine: row.lm_sender === user.id,
      senderName: row.lm_name,
      createdAt: row.lm_at,
    } : null,
    lastMessageAt: row.lm_at,
    unread: row.unread,
    pinned: Boolean(row.pinned_at),
    archived: Boolean(row.archived_at),
    muted: Boolean(row.muted_until && new Date(row.muted_until) > new Date()),
  }));
}

// One bell notification per community until it is read, for members who are offline and have not muted it.
async function notifyOfflineMembers(pool, conversation, senderId, onlineIds, preview) {
  await pool.query(
    `INSERT INTO notifications(user_id,title,body)
     SELECT u.id,$3,$4 FROM conversation_members m JOIN users u ON u.id=m.user_id
     WHERE m.conversation_id=$1 AND m.removed_at IS NULL AND u.id<>$2 AND u.id<>ALL($5::int[]) AND ${activeAccount}
       AND (m.muted_until IS NULL OR m.muted_until<NOW())
       AND NOT EXISTS (SELECT 1 FROM notifications n WHERE n.user_id=u.id AND n.title=$3 AND n.read_at IS NULL
         AND n.created_at > NOW() - INTERVAL '30 minutes')`,
    [conversation.id, senderId, `New message in ${conversation.name}`, String(preview || "").slice(0, 200) || "Open Messages to read it.", onlineIds],
  );
}

function registerCommunityRoutes(app, { pool, authenticate, requireRole, audit, broadcast, communityBroadcast, chatPreview }) {
  const adminOnly = [authenticate, requireRole("admin", "system")];
  const bad = (res, error, status = 400) => res.status(status).json({ error });

  async function findCommunity(req) {
    if (!uuidPattern.test(String(req.params.id))) return null;
    return (await pool.query("SELECT * FROM conversations WHERE id=$1 AND kind='group'", [req.params.id])).rows[0] || null;
  }

  // Dashboard card: the newest message in each of the person's communities.
  app.get("/api/communities/latest", authenticate, async (req, res) => {
    const preview = (message) => (message.kind === "text" && !message.deleted_at
      ? { kind: "text", text: message.body.slice(0, 400) } : chatPreview(message));
    const chats = (await listCommunityChats(pool, req.user, preview))
      .filter((chat) => chat.lastMessage && chat.lastMessage.kind !== "deleted" && !chat.archived);
    res.set("Cache-Control", "no-store");
    res.json({
      items: chats
        .map((chat) => ({
          id: chat.id,
          name: chat.other.name,
          text: chat.lastMessage.text,
          senderName: chat.lastMessage.senderName,
          createdAt: chat.lastMessage.createdAt,
          unread: chat.unread,
        }))
        .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt)),
    });
  });

  app.patch("/api/communities/:id", ...adminOnly, async (req, res) => {
    const community = await findCommunity(req);
    if (!community) return bad(res, "Community not found.", 404);
    const { value, error } = normalizeCommunity(req.body);
    if (error) return bad(res, error);
    await pool.query("UPDATE conversations SET name=$2,description=$3,updated_at=NOW() WHERE id=$1", [community.id, value.name, value.description]);
    await audit(req, "community.update", "conversation", community.id, { name: value.name });
    await communityBroadcast(community, { type: "chat-updated" });
    res.json({ message: "Community saved." });
  });

  app.post("/api/communities/:id/pin", ...adminOnly, async (req, res) => {
    const community = await findCommunity(req);
    if (!community) return bad(res, "Community not found.", 404);
    const messageId = req.body?.messageId ?? null;
    if (messageId !== null) {
      const found = uuidPattern.test(String(messageId)) && (await pool.query(
        "SELECT 1 FROM conversation_messages WHERE id=$1 AND conversation_id=$2 AND deleted_at IS NULL",
        [messageId, community.id],
      )).rowCount;
      if (!found) return bad(res, "Message not found.", 404);
    }
    await pool.query("UPDATE conversations SET pinned_message_id=$2,updated_at=NOW() WHERE id=$1", [community.id, messageId]);
    await audit(req, "community.pin", "conversation", community.id, { messageId });
    await communityBroadcast(community, { type: "chat-updated" });
    res.json({ message: messageId ? "Message pinned for everyone." : "Message unpinned." });
  });

  app.get("/api/communities/:id/members", ...adminOnly, async (req, res) => {
    const community = await findCommunity(req);
    if (!community) return bad(res, "Community not found.", 404);
    const q = String(req.query.q || "").trim().slice(0, 80).replace(/[\\%_]/g, "\\$&");
    const offset = Math.min(Math.max(Number.parseInt(req.query.offset, 10) || 0, 0), 1000000);
    const rows = (await pool.query(
      `SELECT u.id,u.name,u.email,u.role,u.secondary_role "secondaryRole",(m.removed_at IS NOT NULL) removed
       FROM conversation_members m JOIN users u ON u.id=m.user_id
       WHERE m.conversation_id=$1 AND ${activeAccount} AND ($2='' OR u.name ILIKE '%' || $2 || '%' OR u.email ILIKE '%' || $2 || '%')
       ORDER BY (u.role IN ('admin','system')) DESC,LOWER(u.name),u.id LIMIT $3 OFFSET $4`,
      [community.id, q, MEMBERS_PAGE + 1, offset],
    )).rows;
    res.set("Cache-Control", "no-store");
    res.json({
      members: rows.slice(0, MEMBERS_PAGE).map((row) => ({ ...row, isAdmin: isCommunityAdmin(row.role) })),
      hasMore: rows.length > MEMBERS_PAGE,
    });
  });

  // Remove someone, or add back a person who was removed.
  app.patch("/api/communities/:id/members/:userId", ...adminOnly, async (req, res) => {
    const community = await findCommunity(req);
    const userId = Number(req.params.userId);
    if (!community || !Number.isSafeInteger(userId)) return bad(res, "Member not found.", 404);
    if (typeof req.body?.removed !== "boolean") return bad(res, "Choose whether to remove or add this person.");
    const changed = await pool.query(
      `UPDATE conversation_members m SET removed_at=CASE WHEN $3 THEN NOW() END,
         last_read_at=CASE WHEN $3 THEN m.last_read_at ELSE NOW() END
       FROM users u WHERE u.id=m.user_id AND m.conversation_id=$1 AND m.user_id=$2 AND u.role NOT IN ('admin','system')
       RETURNING u.name`,
      [community.id, userId, req.body.removed],
    );
    if (!changed.rowCount) return bad(res, "Member not found. Admins can't be removed.", 404);
    await audit(req, req.body.removed ? "community.member_remove" : "community.member_add", "user", String(userId), { conversationId: community.id });
    broadcast({ type: "chat-updated", userId, conversationId: community.id, community: true });
    res.json({ message: req.body.removed ? `${changed.rows[0].name} was removed.` : `${changed.rows[0].name} was added back.` });
  });
}

module.exports = {
  activeAccount,
  setupCommunities, registerCommunityRoutes, loadCommunityChat, communityHeader, listCommunityChats, notifyOfflineMembers,
};
