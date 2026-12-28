"use strict";

// Finding and saving things from one chat: search, the gallery of photos, files and links, and export.
const { searchPatterns, searchSql } = require("./search-text");
const { exportCounts } = require("./chat-personal");

const SEARCH_RESULTS = 50;
const GALLERY_PAGE = 60;
const galleryKinds = { media: "m.kind IN ('image','video') AND m.upload_id IS NOT NULL", docs: "m.kind='document' AND m.upload_id IS NOT NULL", links: "m.body ~* 'https?://'" };

function registerChatLibraryRoutes(app, { pool, authenticate, requireRole, audit, loadChat, chatPreview, rightsOf }) {
  const signedIn = [authenticate, requireRole("parent", "student", "teacher", "tutor", "admin")];

  // Messages this person can still see: not deleted, hidden, or from before they cleared the chat.
  const visibleSql = `m.conversation_id=$1 AND m.deleted_at IS NULL AND m.kind<>'notice' AND (m.expires_at IS NULL OR m.expires_at>NOW())
    AND m.created_at > COALESCE((SELECT cleared_at FROM conversation_members WHERE conversation_id=$1 AND user_id=$2),'-infinity')
    AND NOT EXISTS (SELECT 1 FROM message_hidden h WHERE h.message_id=m.id AND h.user_id=$2)`;

  // Finds messages by words in the text, the file name or the sender's name.
  app.get("/api/chats/:conversationId/search", ...signedIn, async (req, res) => {
    const chat = await loadChat(req.user, req.params.conversationId);
    if (!chat) return res.status(404).json({ error: "This chat is not available." });
    const patterns = searchPatterns(req.query.q);
    res.set("Cache-Control", "no-store");
    if (!patterns.length) return res.json({ results: [], hasMore: false });
    const params = [chat.conversation.id, req.user.id];
    const rows = (await pool.query(
      `SELECT m.id,m.kind,m.body,m.created_at "createdAt",s.name "senderName",(m.sender_id=$2) mine,up.original_name
       FROM conversation_messages m JOIN users s ON s.id=m.sender_id LEFT JOIN uploads up ON up.id=m.upload_id
       WHERE ${visibleSql} AND m.kind<>'call' AND ${searchSql("(m.body || ' ' || CASE WHEN m.kind='document' THEN COALESCE(up.original_name,'') ELSE '' END || ' ' || s.name)", patterns, params)}
       ORDER BY m.created_at DESC,m.id DESC LIMIT ${SEARCH_RESULTS + 1}`, params,
    )).rows;
    return res.json({
      results: rows.slice(0, SEARCH_RESULTS).map((row) => ({ id: row.id, senderName: row.mine ? "You" : row.senderName, createdAt: row.createdAt, text: row.kind === "text" ? row.body.slice(0, 300) : row.kind === "document" && !row.body ? `📄 ${row.original_name}` : chatPreview(row).text })),
      hasMore: rows.length > SEARCH_RESULTS,
    });
  });

  app.get("/api/chats/:conversationId/gallery", ...signedIn, async (req, res) => {
    const chat = await loadChat(req.user, req.params.conversationId);
    if (!chat) return res.status(404).json({ error: "This chat is not available." });
    const kind = Object.hasOwn(galleryKinds, req.query.kind) ? req.query.kind : "media";
    const before = req.query.before && !Number.isNaN(Date.parse(req.query.before)) ? new Date(req.query.before).toISOString() : null;
    const rows = (await pool.query(
      `SELECT m.id,m.kind,m.body,m.meta,m.duration_ms "durationMs",m.created_at "createdAt",s.name "senderName",(m.sender_id=$2) mine,up.original_name "fileName",up.size_bytes "sizeBytes"
       FROM conversation_messages m JOIN users s ON s.id=m.sender_id LEFT JOIN uploads up ON up.id=m.upload_id
       WHERE ${visibleSql} AND ${galleryKinds[kind]} AND ($3::timestamptz IS NULL OR m.created_at<$3) ORDER BY m.created_at DESC,m.id DESC LIMIT ${GALLERY_PAGE + 1}`,
      [chat.conversation.id, req.user.id, before],
    )).rows;
    res.set("Cache-Control", "no-store");
    return res.json({
      items: rows.slice(0, GALLERY_PAGE).map(({ body, meta, mine, ...row }) => ({
        ...row, senderName: mine ? "You" : row.senderName, round: Boolean(meta?.round), ...(kind === "links" ? { links: body.match(/https?:\/\/[^\s<]+/gi).slice(0, 5), text: body.slice(0, 200) } : {}),
      })),
      hasMore: rows.length > GALLERY_PAGE,
    });
  });

  // The newest messages as rows; the shared Download window turns them into a file.
  app.get("/api/chats/:conversationId/export", ...signedIn, async (req, res) => {
    const chat = await loadChat(req.user, req.params.conversationId);
    if (!chat) return res.status(404).json({ error: "This chat is not available." });
    if (!rightsOf(chat, req.user).canShare) return res.status(403).json({ error: "Export is turned off in this chat." });
    const count = Number(req.query.count);
    if (!exportCounts.includes(count)) return res.status(400).json({ error: "Choose how many messages to export." });
    const rows = (await pool.query(
      `SELECT m.id,m.kind,m.body,m.meta,m.created_at "createdAt",s.name "senderName",up.original_name,p.options
       FROM conversation_messages m JOIN users s ON s.id=m.sender_id LEFT JOIN uploads up ON up.id=m.upload_id LEFT JOIN chat_polls p ON p.message_id=m.id
       WHERE ${visibleSql} ORDER BY m.created_at DESC,m.id DESC LIMIT ${count + 1}`, [chat.conversation.id, req.user.id],
    )).rows;
    await audit(req, "chat.export", "conversation", chat.conversation.id, { messages: Math.min(rows.length, count) });
    const words = (row) => {
      if (row.kind === "text") return row.body;
      const label = { image: "Photo", video: row.meta?.round ? "Video note" : "Video", document: "Document", voice: "Voice message", sticker: "Sticker", poll: "Poll", event: "Event" }[row.kind] || chatPreview(row).text;
      return [label, row.kind === "document" && row.original_name, row.kind !== "call" && row.body, row.options?.join(" / ")].filter(Boolean).join(": ");
    };
    res.set("Cache-Control", "no-store");
    return res.json({ messages: rows.slice(0, count).reverse().map((row) => ({ createdAt: row.createdAt, senderName: row.senderName, text: words(row) })), hasMore: rows.length > count });
  });
}

module.exports = { registerChatLibraryRoutes };
