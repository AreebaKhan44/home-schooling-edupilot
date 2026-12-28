"use strict";

// Communities live in the chat tables (conversations.kind='group'), so they open in the
// Messages screen and reuse its photos, files, voice messages, reactions, mute, pin and archive.
// This file holds what only communities need: joining, the list, settings, members and the pinned message.
//
// Platform admins manage every community. They can also make a member a "community admin", who can
// post, pin and delete messages there, but not change settings or see members' email addresses.
const { randomUUID } = require("node:crypto");
const { unlink } = require("node:fs/promises");
const {
  communityGroups, audienceLabel, isCommunityAdmin, normalizeCommunitySettings, normalizePeople, communitySendState,
} = require("./community");

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MEMBERS_PAGE = 50;
const PEOPLE_FOUND = 30;
const MAX_COMMUNITIES = 100;
const PHOTO_MAX_BYTES = 5 * 1024 * 1024;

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
    ADD COLUMN IF NOT EXISTS pinned_message_id UUID REFERENCES conversation_messages(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS roles TEXT[],
    ADD COLUMN IF NOT EXISTS posting TEXT NOT NULL DEFAULT 'admins',
    ADD COLUMN IF NOT EXISTS reactions BOOLEAN NOT NULL DEFAULT true,
    ADD COLUMN IF NOT EXISTS photo_upload_id INTEGER REFERENCES uploads(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS closed_at TIMESTAMPTZ;
  ALTER TABLE conversations DROP CONSTRAINT IF EXISTS conversations_kind_check;
  ALTER TABLE conversations ADD CONSTRAINT conversations_kind_check CHECK (
    (kind='direct' AND teacher_id IS NOT NULL AND family_id IS NOT NULL AND started_by IS NOT NULL)
    OR (kind='group' AND scope IS NOT NULL AND name IS NOT NULL)
    OR (kind='class' AND name IS NOT NULL));
  CREATE UNIQUE INDEX IF NOT EXISTS idx_conversations_scope ON conversations(scope) WHERE scope IS NOT NULL;
  -- added_by_admin: stays when the account types that join are changed.
  ALTER TABLE conversation_members
    ADD COLUMN IF NOT EXISTS removed_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS added_by_admin BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN IF NOT EXISTS is_admin BOOLEAN NOT NULL DEFAULT false;
  UPDATE conversations SET roles=CASE WHEN scope='global' THEN ARRAY['student','parent','teacher','tutor']
    WHEN scope LIKE 'role:%' THEN ARRAY[substr(scope,6)] ELSE '{}' END WHERE kind='group' AND roles IS NULL;

  CREATE OR REPLACE FUNCTION join_communities(account_id INTEGER) RETURNS void LANGUAGE sql AS $$
    INSERT INTO conversation_members(conversation_id,user_id,last_read_at)
    SELECT c.id,u.id,NOW() FROM users u JOIN conversations c ON c.kind='group' AND c.closed_at IS NULL
      AND (u.role IN ('admin','system') OR u.role=ANY(c.roles) OR u.secondary_role=ANY(c.roles))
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
      // A default community that an admin deleted keeps its row (closed_at), so it does not come back.
      `INSERT INTO conversations(id,kind,scope,name,description,roles,status,accepted_at)
       VALUES (gen_random_uuid(),'group',$1,$2,$3,$4,'accepted',NOW()) ON CONFLICT (scope) WHERE scope IS NOT NULL DO NOTHING`,
      [group.scope, group.name, group.description, group.roles],
    );
  }
  await pool.query("SELECT join_communities(NULL)");
}

// Accounts that can sign in; unverified sign-ups are not counted or notified.
const activeAccount = `u.is_active AND CASE WHEN u.role IN ('teacher','tutor') THEN u.educator_approval_status='approved'
  ELSE u.account_approval_status='approved' END`;

const photoUrl = (id, uploadId) => (uploadId ? `/api/communities/${id}/photo?v=${uploadId}` : null);

const memberCountSql = `(SELECT COUNT(*)::int FROM conversation_members cm JOIN users u ON u.id=cm.user_id
  WHERE cm.conversation_id=c.id AND cm.removed_at IS NULL AND ${activeAccount})`;

// Same shape as a one-to-one chat from loadChat, with group: true. Null when it is not a
// group, or the person is not in it.
async function loadCommunityChat(pool, user, conversationId) {
  const conversation = (await pool.query(
    `SELECT c.*,me.is_admin FROM conversations c JOIN conversation_members me ON me.conversation_id=c.id AND me.user_id=$2 AND me.removed_at IS NULL
     WHERE c.id=$1 AND c.kind='group' AND c.closed_at IS NULL`,
    [conversationId, user.id],
  )).rows[0];
  if (!conversation) return null;
  const isAdmin = isCommunityAdmin(user.role) || conversation.is_admin;
  return {
    group: true,
    conversation,
    role: isAdmin ? "admin" : "member",
    otherId: null,
    otherName: conversation.name,
    otherRole: "community",
    readOnly: false,
    send: communitySendState(isAdmin, conversation),
  };
}

async function communityHeader(pool, chat, user, preview, reportReasons = []) {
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
    canManage: isCommunityAdmin(user.role),
    roles: conversation.roles || [],
    posting: conversation.posting,
    reactions: conversation.reactions,
    createdAt: conversation.created_at,
    status: "accepted",
    role: chat.role,
    readOnly: false,
    description: conversation.description,
    audienceLabel: audienceLabel(conversation.roles),
    memberCount: row.members,
    pinnedMessage: row.p_id ? { id: row.p_id, text: preview({ id: row.p_id, kind: row.p_kind, body: row.p_body }).text } : null,
    other: { id: null, name: conversation.name, role: "community", group: true, photoUrl: photoUrl(conversation.id, conversation.photo_upload_id), online: null, lastSeenAt: null },
    ...chat.send,
    canCall: false,
    canMedia: chat.send.canSend,
    pinned: Boolean(row.pinned_at),
    archived: Boolean(row.archived_at),
    mutedUntil: row.muted_until,
    reportReasons,
  };
}

// Teacher groups (class-group-routes.js) reuse this list with kind 'class' and their own extra condition.
async function listCommunityChats(pool, user, preview, { kind = "group", where = "" } = {}) {
  const rows = (await pool.query(
    `SELECT c.id,c.name,c.roles,c.photo_upload_id,c.last_message_at,${isCommunityAdmin(user.role) ? memberCountSql : "NULL::int"} members,me.pinned_at,me.archived_at,me.muted_until,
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
     WHERE me.user_id=$1 AND me.removed_at IS NULL AND c.closed_at IS NULL ${where}
     ORDER BY me.pinned_at DESC NULLS LAST,(c.scope='global') DESC NULLS LAST,CASE WHEN c.kind='class' THEN c.last_message_at END DESC,c.name`,
    [user.id, kind],
  )).rows;
  return rows.map((row) => ({
    id: row.id,
    group: true,
    status: "accepted",
    other: { id: null, name: row.name, role: "community", group: true, photoUrl: photoUrl(row.id, row.photo_upload_id), online: null },
    memberCount: row.members,
    audienceLabel: audienceLabel(row.roles),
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

function registerCommunityRoutes(app, {
  pool, authenticate, requireRole, audit, broadcast, communityBroadcast, chatPreview, receiveChatFile, detectChatMedia, normalizeAttachmentName, sendChatFile, deleteUnusedUpload,
}) {
  const adminOnly = [authenticate, requireRole("admin", "system")];
  const bad = (res, error, status = 400) => res.status(status).json({ error });

  async function findCommunity(req) {
    if (!uuidPattern.test(String(req.params.id))) return null;
    return (await pool.query("SELECT * FROM conversations WHERE id=$1 AND kind='group' AND closed_at IS NULL", [req.params.id])).rows[0] || null;
  }

  // Tells these people's open screens to reload the community, including people who just lost access.
  function tell(userIds, conversationId) {
    for (const userId of userIds) broadcast({ type: "chat-updated", userId, conversationId, community: true });
  }

  // Adds chosen people (or adds back removed ones) and returns the ids of those who were not in it before.
  async function addPeople(db, community, ids, addedBy) {
    if (!ids.length) return [];
    const added = (await db.query(
      `INSERT INTO conversation_members(conversation_id,user_id,last_read_at,added_by_admin)
       SELECT $1,u.id,NOW(),true FROM users u WHERE u.id=ANY($2::int[]) AND u.role IN ('student','parent','teacher','tutor') AND ${activeAccount}
       ON CONFLICT (conversation_id,user_id) DO UPDATE SET removed_at=NULL,last_read_at=NOW(),added_by_admin=true
         WHERE conversation_members.removed_at IS NOT NULL
       RETURNING user_id`,
      [community.id, ids],
    )).rows.map((row) => row.user_id);
    if (added.length) {
      await db.query(
        `INSERT INTO notifications(user_id,title,body) SELECT x,'Added to a community',$2 FROM unnest($1::int[]) x`,
        [added, `${addedBy} added you to "${community.name}". Open Messages to read it.`],
      );
    }
    return added;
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

  app.post("/api/communities", ...adminOnly, async (req, res) => {
    const { value, error } = normalizeCommunitySettings(req.body);
    if (error) return bad(res, error);
    const people = normalizePeople(req.body?.people);
    if (!people) return bad(res, "Choose up to 200 people at a time.");
    if (!value.roles.length && !people.length) return bad(res, "Choose who is in the community: a type of account, or people.");
    const id = randomUUID();
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      // Locked so two admins can't pass the limit or create the same name together.
      await client.query("SELECT pg_advisory_xact_lock(hashtext('communities'))");
      const open = (await client.query(
        "SELECT COUNT(*)::int count,COALESCE(BOOL_OR(LOWER(name)=LOWER($1)),false) taken FROM conversations WHERE kind='group' AND closed_at IS NULL", [value.name],
      )).rows[0];
      const problem = open.taken ? "There is already a community with this name."
        : open.count >= MAX_COMMUNITIES ? `You can have up to ${MAX_COMMUNITIES} communities. Delete one you no longer use.` : "";
      if (problem) {
        await client.query("ROLLBACK");
        return bad(res, problem);
      }
      await client.query(
        `INSERT INTO conversations(id,kind,scope,name,description,roles,posting,reactions,status,accepted_at)
         VALUES ($1,'group',$2,$3,$4,$5,$6,$7,'accepted',NOW())`,
        [id, `custom:${id}`, value.name, value.description, value.roles, value.posting, value.reactions],
      );
      await addPeople(client, { id, name: value.name }, people, req.user.name);
      await client.query("SELECT join_communities(NULL)");
      await client.query("COMMIT");
    } catch (failure) {
      await client.query("ROLLBACK");
      throw failure;
    } finally {
      client.release();
    }
    await audit(req, "community.create", "conversation", id, { name: value.name, roles: value.roles, posting: value.posting, people: people.length });
    await communityBroadcast({ id }, { type: "chat-updated" });
    res.status(201).json({ id, message: "Community created." });
  });

  app.patch("/api/communities/:id", ...adminOnly, async (req, res) => {
    const community = await findCommunity(req);
    if (!community) return bad(res, "Community not found.", 404);
    const { value, error } = normalizeCommunitySettings(req.body, community);
    if (error) return bad(res, error);
    const taken = await pool.query(
      "SELECT 1 FROM conversations WHERE kind='group' AND closed_at IS NULL AND LOWER(name)=LOWER($2) AND id<>$1", [community.id, value.name],
    );
    if (taken.rowCount) return bad(res, "There is already a community with this name.");
    let left = [];
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      await client.query(
        "UPDATE conversations SET name=$2,description=$3,roles=$4,posting=$5,reactions=$6,updated_at=NOW() WHERE id=$1",
        [community.id, value.name, value.description, value.roles, value.posting, value.reactions],
      );
      if (value.roles.join() !== (community.roles || []).join()) {
        // People who only joined because of their account type leave with it.
        left = (await client.query(
          `DELETE FROM conversation_members m USING users u WHERE u.id=m.user_id AND m.conversation_id=$1
             AND m.removed_at IS NULL AND NOT m.added_by_admin AND NOT m.is_admin AND u.role NOT IN ('admin','system')
             AND NOT u.role=ANY($2::text[]) AND NOT COALESCE(u.secondary_role=ANY($2::text[]),false)
           RETURNING m.user_id`,
          [community.id, value.roles],
        )).rows.map((row) => row.user_id);
        await client.query("SELECT join_communities(NULL)");
      }
      await client.query("COMMIT");
    } catch (failure) {
      await client.query("ROLLBACK");
      throw failure;
    } finally {
      client.release();
    }
    await audit(req, "community.update", "conversation", community.id, { name: value.name, roles: value.roles, posting: value.posting, reactions: value.reactions });
    await communityBroadcast(community, { type: "chat-updated" });
    tell(left, community.id);
    res.json({ message: "Community saved." });
  });

  // The messages stay in the database so a safety report can still be reviewed.
  app.delete("/api/communities/:id", ...adminOnly, async (req, res) => {
    const community = await findCommunity(req);
    if (!community) return bad(res, "Community not found.", 404);
    await pool.query("UPDATE conversations SET closed_at=NOW(),updated_at=NOW() WHERE id=$1", [community.id]);
    await audit(req, "community.delete", "conversation", community.id, { name: community.name });
    await communityBroadcast(community, { type: "chat-updated" });
    res.json({ message: "Community deleted." });
  });

  app.get("/api/communities/:id/photo", authenticate, async (req, res, next) => {
    const chat = uuidPattern.test(String(req.params.id)) ? await loadCommunityChat(pool, req.user, req.params.id) : null;
    const upload = chat?.conversation.photo_upload_id
      ? (await pool.query("SELECT stored_name,mime_type,original_name FROM uploads WHERE id=$1", [chat.conversation.photo_upload_id])).rows[0] : null;
    if (!upload) return bad(res, "Photo not found.", 404);
    return sendChatFile(res, next, upload, true);
  });

  async function setPhoto(community, uploadId) {
    await pool.query("UPDATE conversations SET photo_upload_id=$2,updated_at=NOW() WHERE id=$1", [community.id, uploadId]);
    if (community.photo_upload_id) await deleteUnusedUpload(community.photo_upload_id);
    await communityBroadcast(community, { type: "chat-updated" });
  }

  app.post("/api/communities/:id/photo", ...adminOnly, async (req, res) => {
    const community = await findCommunity(req);
    if (!community) return bad(res, "Community not found.", 404);
    const name = normalizeAttachmentName(req.headers["x-original-name"]);
    if (!name) return bad(res, "Choose a photo with a valid name.");
    const file = await receiveChatFile(req, PHOTO_MAX_BYTES);
    const discard = () => unlink(file.storedPath).catch(() => {});
    const detected = detectChatMedia(file.header, "image", name);
    if (!file.sizeBytes || detected.error) {
      await discard();
      return bad(res, detected.error || "The file is empty.", 415);
    }
    let upload;
    try {
      upload = (await pool.query(
        "INSERT INTO uploads(user_id,tenant_id,original_name,stored_name,mime_type,size_bytes) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id",
        [req.user.id, req.user.tenant_id, name, file.storedName, detected.mimeType, file.sizeBytes],
      )).rows[0];
    } catch (failure) {
      await discard();
      throw failure;
    }
    await setPhoto(community, upload.id);
    await audit(req, "community.photo", "conversation", community.id);
    res.json({ photoUrl: photoUrl(community.id, upload.id), message: "Photo saved." });
  });

  app.delete("/api/communities/:id/photo", ...adminOnly, async (req, res) => {
    const community = await findCommunity(req);
    if (!community) return bad(res, "Community not found.", 404);
    await setPhoto(community, null);
    await audit(req, "community.photo_remove", "conversation", community.id);
    res.json({ photoUrl: null, message: "Photo removed." });
  });

  // Finds accounts to add. With ?community=, people already in it are left out.
  app.get("/api/communities/people", ...adminOnly, async (req, res) => {
    const q = String(req.query.q || "").trim().slice(0, 80).replace(/[\\%_]/g, "\\$&");
    const community = uuidPattern.test(String(req.query.community)) ? req.query.community : null;
    const rows = (await pool.query(
      `SELECT u.id,u.name,u.email,u.role,u.secondary_role "secondaryRole" FROM users u
       WHERE u.role IN ('student','parent','teacher','tutor') AND ${activeAccount}
         AND ($1='' OR u.name ILIKE '%' || $1 || '%' OR u.email ILIKE '%' || $1 || '%')
         AND NOT EXISTS (SELECT 1 FROM conversation_members m WHERE m.conversation_id=$2::uuid AND m.user_id=u.id AND m.removed_at IS NULL)
       ORDER BY LOWER(u.name),u.id LIMIT $3`,
      [q, community, PEOPLE_FOUND + 1],
    )).rows;
    res.set("Cache-Control", "no-store");
    res.json({ people: rows.slice(0, PEOPLE_FOUND), hasMore: rows.length > PEOPLE_FOUND });
  });

  app.post("/api/communities/:id/members", ...adminOnly, async (req, res) => {
    const community = await findCommunity(req);
    if (!community) return bad(res, "Community not found.", 404);
    const people = normalizePeople(req.body?.people);
    if (!people?.length) return bad(res, "Choose the people to add, up to 200 at a time.");
    const added = await addPeople(pool, community, people, req.user.name);
    if (!added.length) return bad(res, "These people are already in the community or can't be added.");
    await audit(req, "community.members_add", "conversation", community.id, { people: added });
    tell(added, community.id);
    res.json({ message: added.length === 1 ? "1 person added." : `${added.length} people added.` });
  });

  app.post("/api/communities/:id/pin", authenticate, async (req, res) => {
    const chat = uuidPattern.test(String(req.params.id)) ? await loadCommunityChat(pool, req.user, req.params.id) : null;
    if (!chat) return bad(res, "Community not found.", 404);
    if (chat.role !== "admin") return bad(res, "Only admins can pin messages.", 403);
    const community = chat.conversation;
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
      `SELECT u.id,u.name,u.email,u.role,u.secondary_role "secondaryRole",(m.removed_at IS NOT NULL) removed,m.is_admin "communityAdmin"
       FROM conversation_members m JOIN users u ON u.id=m.user_id
       WHERE m.conversation_id=$1 AND ${activeAccount} AND ($2='' OR u.name ILIKE '%' || $2 || '%' OR u.email ILIKE '%' || $2 || '%')
       ORDER BY (u.role IN ('admin','system')) DESC,m.is_admin DESC,LOWER(u.name),u.id LIMIT $3 OFFSET $4`,
      [community.id, q, MEMBERS_PAGE + 1, offset],
    )).rows;
    res.set("Cache-Control", "no-store");
    res.json({
      members: rows.slice(0, MEMBERS_PAGE).map((row) => ({ ...row, isAdmin: isCommunityAdmin(row.role) })),
      hasMore: rows.length > MEMBERS_PAGE,
    });
  });

  // Remove someone, add back a person who was removed, or make them a community admin.
  app.patch("/api/communities/:id/members/:userId", ...adminOnly, async (req, res) => {
    const community = await findCommunity(req);
    const userId = Number(req.params.userId);
    if (!community || !Number.isSafeInteger(userId)) return bad(res, "Member not found.", 404);
    if (typeof req.body?.admin === "boolean") {
      // Community admins can delete other people's messages, so a student can't be one.
      const changed = await pool.query(
        `UPDATE conversation_members m SET is_admin=$3 FROM users u
         WHERE u.id=m.user_id AND m.conversation_id=$1 AND m.user_id=$2 AND m.removed_at IS NULL AND u.role IN ('parent','teacher','tutor') RETURNING u.name`,
        [community.id, userId, req.body.admin],
      );
      if (!changed.rowCount) return bad(res, "Only parents, teachers and tutors in this community can be community admins.");
      await audit(req, req.body.admin ? "community.admin_add" : "community.admin_remove", "user", String(userId), { conversationId: community.id });
      tell([userId], community.id);
      return res.json({ message: req.body.admin ? `${changed.rows[0].name} is now a community admin.` : `${changed.rows[0].name} is no longer a community admin.` });
    }
    if (typeof req.body?.removed !== "boolean") return bad(res, "Choose whether to remove or add this person.");
    const changed = await pool.query(
      `UPDATE conversation_members m SET removed_at=CASE WHEN $3 THEN NOW() END,is_admin=m.is_admin AND NOT $3,
         last_read_at=CASE WHEN $3 THEN m.last_read_at ELSE NOW() END
       FROM users u WHERE u.id=m.user_id AND m.conversation_id=$1 AND m.user_id=$2 AND u.role NOT IN ('admin','system')
       RETURNING u.name`,
      [community.id, userId, req.body.removed],
    );
    if (!changed.rowCount) return bad(res, "Member not found. Admins can't be removed.", 404);
    await audit(req, req.body.removed ? "community.member_remove" : "community.member_add", "user", String(userId), { conversationId: community.id });
    tell([userId], community.id);
    res.json({ message: req.body.removed ? `${changed.rows[0].name} was removed.` : `${changed.rows[0].name} was added back.` });
  });
}

module.exports = {
  activeAccount,
  setupCommunities, registerCommunityRoutes, loadCommunityChat, communityHeader, listCommunityChats, notifyOfflineMembers,
};
