"use strict";

// Group permissions, the photo and details of a group, labels beside names, pinned messages,
// forwarding, stickers, private replies, and who reacted. Works for communities, their groups and teacher
// groups; pins, forwarding, stickers and reactions also work in one-to-one chats.
const { randomUUID } = require("node:crypto");
const { unlink } = require("node:fs/promises");
const { isCommunityAdmin, normalizeCommunity } = require("./community");
const { MAX_PINS, pinHours, normalizeOptions, memberRights, normalizeTag, forwardPlan } = require("./chat-options");
const { addNotice } = require("./chat-notices");
const { stickers } = require("./chat-personal");

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PHOTO_MAX_BYTES = 5 * 1024 * 1024;

const optionsSchemaSql = `
  ALTER TABLE conversations
    ADD COLUMN IF NOT EXISTS replies BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN IF NOT EXISTS sharing BOOLEAN NOT NULL DEFAULT true,
    ADD COLUMN IF NOT EXISTS edit_info TEXT NOT NULL DEFAULT 'managers',
    ADD COLUMN IF NOT EXISTS inviting TEXT NOT NULL DEFAULT 'admins',
    -- Messages a new member can see. Empty = the usual: all in a community, none in a teacher's group.
    ADD COLUMN IF NOT EXISTS history INTEGER,
    ADD COLUMN IF NOT EXISTS disappear_hours INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE conversation_messages ADD COLUMN IF NOT EXISTS expires_at TIMESTAMPTZ;
  ALTER TABLE conversation_members ADD COLUMN IF NOT EXISTS tag TEXT NOT NULL DEFAULT '';
  CREATE TABLE IF NOT EXISTS message_pins (
    message_id UUID PRIMARY KEY REFERENCES conversation_messages(id) ON DELETE CASCADE,
    conversation_id UUID NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
    pinned_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
    pinned_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    expires_at TIMESTAMPTZ
  );
  CREATE INDEX IF NOT EXISTS idx_message_pins_chat ON message_pins(conversation_id,pinned_at);
  -- The single pinned message of earlier versions.
  INSERT INTO message_pins(message_id,conversation_id) SELECT pinned_message_id,id FROM conversations WHERE pinned_message_id IS NOT NULL ON CONFLICT DO NOTHING;
  UPDATE conversations SET pinned_message_id=NULL WHERE pinned_message_id IS NOT NULL;

  CREATE OR REPLACE FUNCTION chat_history_from(chat UUID) RETURNS TIMESTAMPTZ LANGUAGE sql STABLE AS $$
    SELECT CASE COALESCE(c.history,CASE c.kind WHEN 'class' THEN 0 ELSE -1 END) WHEN -1 THEN NULL WHEN 0 THEN clock_timestamp()
      ELSE (SELECT m.created_at-INTERVAL '1 microsecond' FROM conversation_messages m
        WHERE m.conversation_id=c.id AND m.deleted_at IS NULL AND m.kind<>'notice' ORDER BY m.created_at DESC OFFSET GREATEST(c.history,1)-1 LIMIT 1) END
    FROM conversations c WHERE c.id=chat AND c.kind IN ('group','class')
  $$;
  CREATE OR REPLACE FUNCTION conversation_member_history() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN
      UPDATE conversation_members m SET cleared_at=GREATEST(m.cleared_at,h.since) FROM (SELECT chat_history_from(NEW.conversation_id) since) h
        WHERE m.conversation_id=NEW.conversation_id AND m.user_id=NEW.user_id AND h.since IS NOT NULL;
      RETURN NULL;
    END
  $$;
  DROP TRIGGER IF EXISTS conversation_members_history ON conversation_members;
  CREATE TRIGGER conversation_members_history AFTER INSERT ON conversation_members FOR EACH ROW EXECUTE FUNCTION conversation_member_history();
  DROP TRIGGER IF EXISTS conversation_members_history_back ON conversation_members;
  CREATE TRIGGER conversation_members_history_back AFTER UPDATE OF removed_at ON conversation_members
    FOR EACH ROW WHEN (OLD.removed_at IS NOT NULL AND NEW.removed_at IS NULL) EXECUTE FUNCTION conversation_member_history();
`;

async function setupChatOptions(pool) {
  await pool.query(optionsSchemaSql);
}

const isManager = (chat, user) => (chat.classGroup ? chat.isOwner : isCommunityAdmin(user.role));
const rightsOf = (chat, user) => (chat.group
  ? memberRights({ manager: isManager(chat, user), admin: chat.role === "admin", student: user.role === "student" }, chat.conversation)
  : { canEditInfo: false, canShareInvite: false, canShare: true });
const canPin = (chat) => (chat.group ? chat.role === "admin" : !chat.readOnly && chat.conversation.status === "accepted");

// Added to every chat header: pinned messages, and what this person may do.
async function chatToolsHeader(pool, chat, user, preview) {
  const { conversation } = chat;
  const pins = (await pool.query(
    `SELECT m.id,m.kind,m.body,p.expires_at FROM message_pins p JOIN conversation_messages m ON m.id=p.message_id
     LEFT JOIN conversation_members me ON me.conversation_id=$1 AND me.user_id=$2
     WHERE p.conversation_id=$1 AND m.deleted_at IS NULL AND (p.expires_at IS NULL OR p.expires_at>NOW()) AND (m.expires_at IS NULL OR m.expires_at>NOW())
       AND m.created_at > COALESCE(me.cleared_at,'-infinity') AND NOT EXISTS (SELECT 1 FROM message_hidden h WHERE h.message_id=m.id AND h.user_id=$2)
     ORDER BY p.pinned_at DESC`, [conversation.id, user.id],
  )).rows;
  const rights = rightsOf(chat, user);
  const tag = chat.group ? (await pool.query("SELECT tag FROM conversation_members WHERE conversation_id=$1 AND user_id=$2", [conversation.id, user.id])).rows[0]?.tag || "" : "";
  return {
    pins: pins.map((row) => ({ id: row.id, text: preview(row).text, expiresAt: row.expires_at })),
    canPin: canPin(chat),
    ...rights,
    ...(chat.group ? {
      tag,
      canSetOptions: isManager(chat, user),
      options: {
        replies: conversation.replies, sharing: conversation.sharing, editInfo: conversation.edit_info, inviting: conversation.inviting,
        history: conversation.history ?? (chat.classGroup ? 0 : -1), disappear: conversation.disappear_hours,
      },
    } : {}),
  };
}

function registerChatOptionsRoutes(app, {
  pool, authenticate, requireRole, audit, broadcast, communityBroadcast, chatBroadcast, loadChat, loadChatMessage, chatSendState, chatRateLimited, insertChatMessage,
  receiveChatFile, detectChatMedia, normalizeAttachmentName, sendChatFile, deleteUnusedUpload, familyMessagingAccess,
}) {
  const signedIn = [authenticate, requireRole("parent", "student", "teacher", "tutor", "admin")];
  const bad = (res, error, status = 400) => res.status(status).json({ error });
  const changed = (chat) => (chat.group ? communityBroadcast(chat.conversation, { type: "chat-updated" }) : chatBroadcast(chat.conversation, { type: "chat-updated" }));

  async function group(req, res) {
    const chat = await loadChat(req.user, req.params.conversationId);
    if (!chat?.group) return void bad(res, "This group is not available.", 404);
    return chat;
  }

  /* ---------- Permissions ---------- */

  const hoursText = { 24: "24 hours", 168: "7 days", 2160: "90 days" };

  app.patch("/api/chats/:conversationId/options", ...signedIn, async (req, res) => {
    const chat = await group(req, res);
    if (!chat) return undefined;
    if (!isManager(chat, req.user)) return bad(res, "You can't change these settings.", 403);
    const { value, error } = normalizeOptions(req.body);
    if (error) return bad(res, error);
    const columns = { replies: "replies", sharing: "sharing", editInfo: "edit_info", inviting: "inviting", history: "history", disappear: "disappear_hours" };
    const names = Object.keys(value);
    await pool.query(`UPDATE conversations SET ${names.map((name, index) => `${columns[name]}=$${index + 2}`).join(",")},updated_at=NOW() WHERE id=$1`, [chat.conversation.id, ...names.map((name) => value[name])]);
    if (value.disappear !== undefined && value.disappear !== chat.conversation.disappear_hours) {
      await addNotice(pool, chat.conversation.id, req.user.id, value.disappear ? `turned on disappearing messages. New messages disappear after ${hoursText[value.disappear]}` : "turned off disappearing messages");
    }
    await audit(req, "chat.options", "conversation", chat.conversation.id, value);
    await changed(chat);
    return res.json({ message: "Permissions saved." });
  });

  // For people who may change the details but not the other settings.
  app.patch("/api/chats/:conversationId/info", ...signedIn, async (req, res) => {
    const chat = await group(req, res);
    if (!chat) return undefined;
    if (!rightsOf(chat, req.user).canEditInfo) return bad(res, "You can't change these details.", 403);
    const { conversation } = chat;
    const { value, error } = normalizeCommunity(req.body);
    if (error) return bad(res, error);
    if (!chat.classGroup) {
      const taken = await pool.query("SELECT 1 FROM conversations WHERE kind='group' AND closed_at IS NULL AND LOWER(name)=LOWER($2) AND id<>$1 AND parent_id IS NOT DISTINCT FROM $3", [conversation.id, value.name, conversation.parent_id]);
      if (taken.rowCount) return bad(res, "This name is already in use.");
    }
    await pool.query("UPDATE conversations SET name=$2,description=$3,updated_at=NOW() WHERE id=$1", [conversation.id, value.name, value.description]);
    await noticeOfDetails(pool, conversation, value, req.user.id);
    await audit(req, "chat.info", "conversation", conversation.id, { name: value.name });
    await changed(chat);
    return res.json({ message: "Saved." });
  });

  /* ---------- Photo ---------- */

  app.get("/api/chats/:conversationId/photo", authenticate, async (req, res, next) => {
    const chat = await loadChat(req.user, req.params.conversationId);
    const upload = chat?.group && chat.conversation.photo_upload_id
      ? (await pool.query("SELECT stored_name,mime_type,original_name FROM uploads WHERE id=$1", [chat.conversation.photo_upload_id])).rows[0] : null;
    if (!upload) return bad(res, "Photo not found.", 404);
    return sendChatFile(res, next, upload, true);
  });

  async function setPhoto(chat, user, uploadId) {
    const { conversation } = chat;
    await pool.query("UPDATE conversations SET photo_upload_id=$2,updated_at=NOW() WHERE id=$1", [conversation.id, uploadId]);
    if (conversation.photo_upload_id) await deleteUnusedUpload(conversation.photo_upload_id);
    await addNotice(pool, conversation.id, user.id, uploadId ? "changed the photo" : "removed the photo");
    await changed(chat);
  }

  app.post("/api/chats/:conversationId/photo", ...signedIn, async (req, res) => {
    const chat = await group(req, res);
    if (!chat) return undefined;
    if (!rightsOf(chat, req.user).canEditInfo) return bad(res, "You can't change the photo.", 403);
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
    await setPhoto(chat, req.user, upload.id);
    await audit(req, "chat.photo", "conversation", chat.conversation.id);
    return res.json({ photoUrl: `/api/chats/${chat.conversation.id}/photo?v=${upload.id}`, message: "Photo saved." });
  });

  app.delete("/api/chats/:conversationId/photo", ...signedIn, async (req, res) => {
    const chat = await group(req, res);
    if (!chat) return undefined;
    if (!rightsOf(chat, req.user).canEditInfo) return bad(res, "You can't change the photo.", 403);
    if (chat.conversation.photo_upload_id) await setPhoto(chat, req.user, null);
    await audit(req, "chat.photo_remove", "conversation", chat.conversation.id);
    return res.json({ photoUrl: null, message: "Photo removed." });
  });

  /* ---------- Labels ---------- */

  // Everyone writes their own label. An admin can only clear someone else's, using one of that person's messages.
  app.put("/api/chats/:conversationId/tag", ...signedIn, async (req, res) => {
    const chat = await group(req, res);
    if (!chat) return undefined;
    let userId = req.user.id;
    let tag = normalizeTag(req.body?.tag);
    if (tag === null) return bad(res, "Keep the label under 30 characters.");
    if (req.body?.messageId !== undefined) {
      if (chat.role !== "admin") return bad(res, "Only admins can remove someone's label.", 403);
      const sender = uuidPattern.test(String(req.body.messageId)) ? (await pool.query("SELECT sender_id FROM conversation_messages WHERE id=$1 AND conversation_id=$2", [req.body.messageId, chat.conversation.id])).rows[0] : null;
      if (!sender) return bad(res, "Message not found.", 404);
      userId = sender.sender_id;
      tag = "";
    }
    await pool.query("UPDATE conversation_members SET tag=$3 WHERE conversation_id=$1 AND user_id=$2", [chat.conversation.id, userId, tag]);
    await audit(req, "chat.tag", "user", String(userId), { conversationId: chat.conversation.id, tag });
    await changed(chat);
    return res.json({ message: tag ? "Label saved." : "Label removed." });
  });

  /* ---------- Pinned messages ---------- */

  async function pinnable(req, res) {
    const found = await loadChatMessage(req.user, req.params.messageId);
    if (!found || found.message.deleted_at) return void bad(res, "Message not found.", 404);
    if (!canPin(found.chat)) return void bad(res, "Only admins can pin messages.", 403);
    return found;
  }

  app.post("/api/chat-messages/:messageId/pin", ...signedIn, async (req, res) => {
    const found = await pinnable(req, res);
    if (!found) return undefined;
    if (!pinHours.includes(req.body?.hours)) return bad(res, "Choose how long to pin the message.");
    const { id } = found.chat.conversation;
    const pinned = await pool.query(
      `WITH gone AS (DELETE FROM message_pins WHERE conversation_id=$2 AND expires_at<=NOW())
       INSERT INTO message_pins(message_id,conversation_id,pinned_by,expires_at)
       SELECT $1,$2,$3,CASE WHEN $4::int>0 THEN NOW()+make_interval(hours => $4) END
       WHERE (SELECT COUNT(*) FROM message_pins p JOIN conversation_messages m ON m.id=p.message_id WHERE p.conversation_id=$2 AND p.message_id<>$1 AND m.deleted_at IS NULL AND (p.expires_at IS NULL OR p.expires_at>NOW()))<${MAX_PINS}
       ON CONFLICT (message_id) DO UPDATE SET expires_at=EXCLUDED.expires_at,pinned_at=NOW(),pinned_by=EXCLUDED.pinned_by RETURNING 1`,
      [found.message.id, id, req.user.id, req.body.hours],
    );
    if (!pinned.rowCount) return bad(res, `You can pin up to ${MAX_PINS} messages. Unpin one first.`);
    await addNotice(pool, id, req.user.id, "pinned a message");
    await audit(req, "chat.pin", "conversation", id, { messageId: found.message.id, hours: req.body.hours });
    await changed(found.chat);
    return res.json({ message: "Message pinned for everyone." });
  });

  app.delete("/api/chat-messages/:messageId/pin", ...signedIn, async (req, res) => {
    const found = await pinnable(req, res);
    if (!found) return undefined;
    await pool.query("DELETE FROM message_pins WHERE message_id=$1", [found.message.id]);
    await audit(req, "chat.unpin", "conversation", found.chat.conversation.id, { messageId: found.message.id });
    await changed(found.chat);
    return res.json({ message: "Message unpinned." });
  });

  /* ---------- Forwarding ---------- */

  app.post("/api/chat-messages/:messageId/forward", ...signedIn, async (req, res) => {
    const found = await loadChatMessage(req.user, req.params.messageId);
    if (!found) return bad(res, "Message not found.", 404);
    const { message, chat } = found;
    if (chat.readOnly || !rightsOf(chat, req.user).canShare) return bad(res, "Forwarding is turned off in this chat.", 403);
    const plan = forwardPlan({ kind: message.kind, deletedAt: message.deleted_at, meta: message.meta }, req.body?.chatIds);
    if (plan.error) return bad(res, plan.error);
    const targets = [];
    // Every chat is checked before anything is sent.
    for (const id of plan.ids) {
      const target = uuidPattern.test(id) ? await loadChat(req.user, id) : null;
      const send = target && !target.readOnly ? await chatSendState(target, req.user) : null;
      if (!send?.canSend || target.conversation.status !== "accepted") return bad(res, `You can't send messages to ${target?.otherName || "one of these chats"}.`, 403);
      targets.push(target);
    }
    if (await chatRateLimited(req.user.id, "1 minute", 30)) return bad(res, "You're sending messages too fast. Wait a moment.", 429);
    const { forwarded } = plan;
    for (const target of targets) {
      await insertChatMessage(target, req.user, {
        kind: message.kind, body: message.body, uploadId: message.upload_id, durationMs: message.duration_ms,
        meta: { forwarded, ...(message.meta?.sticker ? { sticker: message.meta.sticker } : {}), ...(message.meta?.round ? { round: true } : {}) },
      });
    }
    await audit(req, "chat.forward", "conversation", chat.conversation.id, { messageId: message.id, to: plan.ids });
    return res.status(201).json({ message: targets.length === 1 ? `Forwarded to ${targets[0].otherName}.` : `Forwarded to ${targets.length} chats.` });
  });

  /* ---------- Stickers ---------- */

  app.post("/api/chats/:conversationId/stickers", ...signedIn, async (req, res) => {
    const chat = await loadChat(req.user, req.params.conversationId);
    if (!chat) return bad(res, "This chat is not available.", 404);
    const { sticker } = req.body || {};
    if (!Object.hasOwn(stickers, String(sticker))) return bad(res, "Choose a sticker.");
    const send = await chatSendState(chat, req.user);
    if (!send.canSend || send.textOnly || chat.conversation.status !== "accepted") return bad(res, send.reason || "You can send stickers once the teacher accepts your message request.", 403);
    if (await chatRateLimited(req.user.id, "1 minute", 30)) return bad(res, "You're sending messages too fast. Wait a moment.", 429);
    const replyToId = uuidPattern.test(String(req.body.replyToId)) ? req.body.replyToId : null;
    const message = await insertChatMessage(chat, req.user, { kind: "sticker", body: stickers[sticker], replyToId, meta: { sticker, ...await privateReplyMeta(loadChatMessage, chat, req.user, req.body.privateReplyTo) } });
    return res.status(201).json({ id: message.id, createdAt: message.created_at });
  });

  /* ---------- Private reply ---------- */

  // The one-to-one chat with the sender of a group message. A family member can start one with the teacher of their
  // own group; anyone else only gets a chat that is already there, so a group never opens the way to a stranger.
  app.post("/api/chat-messages/:messageId/private-chat", ...signedIn, async (req, res) => {
    const found = await loadChatMessage(req.user, req.params.messageId);
    if (!found?.chat.group || found.message.deleted_at || found.message.sender_id === req.user.id) return bad(res, "Message not found.", 404);
    const senderId = found.message.sender_id;
    const existing = (await pool.query(
      "SELECT id,status FROM conversations WHERE kind='direct' AND ((teacher_id=$1 AND family_id=$2) OR (teacher_id=$2 AND family_id=$1)) ORDER BY (status='accepted') DESC LIMIT 1", [req.user.id, senderId],
    )).rows[0];
    if (existing?.status === "accepted") return res.json({ id: existing.id });
    const toTeacher = found.chat.classGroup && found.chat.conversation.owner_id === senderId && ["parent", "student"].includes(req.user.role);
    if (existing || !toTeacher) return bad(res, "You don't have a private chat with this person.", 403);
    const access = await familyMessagingAccess(req.user, senderId);
    if (access.error || !access.connected) return bad(res, access.error || "You can't message this teacher.", 403);
    // The teacher sees the chat when the first message arrives.
    const made = await pool.query(
      `WITH made AS (INSERT INTO conversations(id,teacher_id,family_id,started_by,status,accepted_at) VALUES ($1,$2,$3,$3,'accepted',NOW()) ON CONFLICT (teacher_id,family_id) DO NOTHING RETURNING id)
       INSERT INTO conversation_members(conversation_id,user_id,last_read_at,hidden_at) SELECT id,x.user_id,x.seen,x.hidden FROM made CROSS JOIN (VALUES ($3::int,NOW(),NULL::timestamptz),($2::int,NULL,NOW())) x(user_id,seen,hidden) RETURNING conversation_id`,
      [randomUUID(), senderId, req.user.id],
    );
    const id = made.rows[0]?.conversation_id || (await pool.query("SELECT id FROM conversations WHERE teacher_id=$1 AND family_id=$2", [senderId, req.user.id])).rows[0].id;
    return res.status(made.rowCount ? 201 : 200).json({ id });
  });

  /* ---------- Reactions ---------- */

  app.get("/api/chat-messages/:messageId/reactions", ...signedIn, async (req, res) => {
    const found = await loadChatMessage(req.user, req.params.messageId);
    if (!found || found.message.deleted_at) return bad(res, "Message not found.", 404);
    // The member list of a community is hidden, so names go to its admins only.
    if (found.chat.group && !found.chat.classGroup && found.chat.role !== "admin") return bad(res, "Only admins can see who reacted.", 403);
    const rows = (await pool.query("SELECT r.emoji,u.name FROM message_reactions r JOIN users u ON u.id=r.user_id WHERE r.message_id=$1 ORDER BY r.created_at LIMIT 500", [found.message.id])).rows;
    res.set("Cache-Control", "no-store");
    return res.json({ reactions: rows });
  });
}

// A private reply points at a message in a group: checks that both people are in that group and the message is the other
// person's. Returns what to store with the new message.
async function privateReplyMeta(loadChatMessage, chat, user, messageId) {
  if (chat.group || !uuidPattern.test(String(messageId))) return {};
  const found = await loadChatMessage(user, messageId);
  return found?.chat.group && !found.message.deleted_at && found.message.sender_id === chat.otherId ? { privateReply: messageId } : {};
}

// Adds the group message that a private reply answers.
async function attachPrivateReplies(pool, messages) {
  const ids = messages.map((message) => message.meta?.privateReply).filter(Boolean);
  if (!ids.length) return;
  const rows = (await pool.query(
    `SELECT m.id,m.sender_id "senderId",s.name "senderName",m.kind,LEFT(m.body,200) body,(m.deleted_at IS NOT NULL OR COALESCE(m.expires_at<=NOW(),false)) deleted,c.name "chatName"
     FROM conversation_messages m JOIN users s ON s.id=m.sender_id JOIN conversations c ON c.id=m.conversation_id WHERE m.id=ANY($1::uuid[])`, [ids],
  )).rows;
  const byId = new Map(rows.map((row) => [row.id, row.deleted ? { ...row, body: "" } : row]));
  for (const message of messages) message.privateReply = byId.get(message.meta?.privateReply);
}

// "changed the name to …" and "changed the description", when they really changed.
async function noticeOfDetails(db, before, after, userId) {
  if (before.name !== after.name) await addNotice(db, before.id, userId, `changed the name to "${after.name}"`);
  if (before.description !== after.description) await addNotice(db, before.id, userId, after.description ? "changed the description" : "removed the description");
}

module.exports = { rightsOf, setupChatOptions, chatToolsHeader, noticeOfDetails, privateReplyMeta, attachPrivateReplies, registerChatOptionsRoutes };
