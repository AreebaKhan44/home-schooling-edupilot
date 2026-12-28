"use strict";

// What a person sets for themselves in Messages: marked as unread, favourites, their own chat lists,
// wallpaper, message sound, and the chat lock. Nobody else sees any of it.
const { randomUUID } = require("node:crypto");
const bcrypt = require("bcryptjs");
const { MAX_LISTS, LOCK_TRIES, LOCK_WAIT_MINUTES, LOCK_OPEN_MINUTES, personalChange, normalizeLook, normalizeList, isLockCode } = require("./chat-personal");

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const personalSchemaSql = `
  ALTER TABLE conversation_members
    ADD COLUMN IF NOT EXISTS marked_unread BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN IF NOT EXISTS favourite_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS locked_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS wallpaper TEXT NOT NULL DEFAULT '',
    ADD COLUMN IF NOT EXISTS sound TEXT NOT NULL DEFAULT '';
  ALTER TABLE user_chat_settings
    ADD COLUMN IF NOT EXISTS wallpaper TEXT NOT NULL DEFAULT 'pattern',
    ADD COLUMN IF NOT EXISTS sound TEXT NOT NULL DEFAULT 'ding',
    ADD COLUMN IF NOT EXISTS lock_hash TEXT,
    ADD COLUMN IF NOT EXISTS lock_fails INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS lock_wait_until TIMESTAMPTZ;
  -- Locked chats open on one signed-in device at a time.
  ALTER TABLE user_sessions ADD COLUMN IF NOT EXISTS chats_open_until TIMESTAMPTZ;
  CREATE TABLE IF NOT EXISTS chat_lists (
    id UUID PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );
  CREATE UNIQUE INDEX IF NOT EXISTS idx_chat_lists_name ON chat_lists(user_id,LOWER(name));
  CREATE TABLE IF NOT EXISTS chat_list_items (
    list_id UUID NOT NULL REFERENCES chat_lists(id) ON DELETE CASCADE,
    conversation_id UUID NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
    PRIMARY KEY (list_id, conversation_id)
  );
`;

async function setupChatPersonal(pool) {
  await pool.query(personalSchemaSql);
}

// A locked chat can't be read, searched or changed until the code is typed in this session.
async function isChatLocked(pool, user, conversationId) {
  if (user.chats_open) return false;
  return (await pool.query("SELECT 1 FROM conversation_members WHERE conversation_id=$1 AND user_id=$2 AND locked_at IS NOT NULL", [conversationId, user.id])).rowCount > 0;
}

// Adds the person's own marks to the chat rows, and leaves locked chats out until they are opened.
async function personalizeChats(pool, user, lists) {
  const marks = new Map((await pool.query(
    "SELECT conversation_id,favourite_at,marked_unread,locked_at FROM conversation_members WHERE user_id=$1 AND (favourite_at IS NOT NULL OR marked_unread OR locked_at IS NOT NULL)", [user.id],
  )).rows.map((row) => [row.conversation_id, row]));
  let locked = 0;
  const shown = {};
  for (const [name, chats] of Object.entries(lists)) {
    shown[name] = chats.map((chat) => {
      const mark = marks.get(chat.id);
      return { ...chat, favourite: Boolean(mark?.favourite_at), markedUnread: Boolean(mark?.marked_unread), locked: Boolean(mark?.locked_at) };
    }).filter((chat) => {
      if (chat.locked) locked++;
      return !chat.locked || user.chats_open;
    });
  }
  const settings = (await pool.query("SELECT wallpaper,sound,(lock_hash IS NOT NULL) has_code FROM user_chat_settings WHERE user_id=$1", [user.id])).rows[0];
  const own = (await pool.query(
    `SELECT l.id,l.name,COALESCE(array_agg(i.conversation_id) FILTER (WHERE i.conversation_id IS NOT NULL),'{}') "chatIds"
     FROM chat_lists l LEFT JOIN chat_list_items i ON i.list_id=l.id WHERE l.user_id=$1 GROUP BY l.id ORDER BY l.created_at`, [user.id],
  )).rows;
  return {
    ...shown,
    lists: own,
    lock: { hasCode: Boolean(settings?.has_code), open: Boolean(user.chats_open), count: locked },
    look: { wallpaper: settings?.wallpaper || "pattern", sound: settings?.sound || "ding" },
  };
}

// Added to the header of an open chat.
async function personalHeader(pool, chat, user) {
  if (chat.readOnly) return {};
  const row = (await pool.query("SELECT favourite_at,locked_at,wallpaper,sound FROM conversation_members WHERE conversation_id=$1 AND user_id=$2", [chat.conversation.id, user.id])).rows[0];
  return { favourite: Boolean(row?.favourite_at), locked: Boolean(row?.locked_at), wallpaper: row?.wallpaper || "", sound: row?.sound || "" };
}

function registerChatPersonalRoutes(app, { pool, authenticate, requireRole, audit, loadChat, sessionHash }) {
  const signedIn = [authenticate, requireRole("parent", "student", "teacher", "tutor", "admin")];
  const bad = (res, error, status = 400) => res.status(status).json({ error });
  const settingsRow = async (userId) => (await pool.query("SELECT * FROM user_chat_settings WHERE user_id=$1", [userId])).rows[0];
  const setOpen = (req, open) => pool.query(
    `UPDATE user_sessions SET chats_open_until=${open ? `NOW()+INTERVAL '${LOCK_OPEN_MINUTES} minutes'` : "NULL"} WHERE token_hash=$1`, [sessionHash(req)],
  );

  // One mark or choice for one chat; the other parts of PATCH /api/chats/:id are in server.js.
  async function changePersonal(req, res, chat) {
    const change = personalChange(req.body);
    if (!change) return false;
    if (change.error) return bad(res, change.error);
    if (change.name === "locked" && change.value && !(await settingsRow(req.user.id))?.lock_hash) return bad(res, "Choose a code for your locked chats first.", 409);
    await pool.query(
      `UPDATE conversation_members SET ${change.column}=${change.time ? "CASE WHEN $3::boolean THEN NOW() END" : "$3"} WHERE conversation_id=$1 AND user_id=$2`,
      [chat.conversation.id, req.user.id, change.value],
    );
    if (change.name === "locked") {
      if (change.value) await setOpen(req, false);
      await audit(req, change.value ? "chat.lock" : "chat.unlock", "conversation", chat.conversation.id);
    }
    return res.json({ message: change.message });
  }

  // Looking at a locked chat keeps the locked chats open a little longer.
  async function keepOpen(req) {
    if (req.user.chats_open) await setOpen(req, true);
  }

  /* ---------- Lists ---------- */

  async function saveList(req, res, id) {
    const { value, error } = normalizeList(req.body);
    if (error) return bad(res, error);
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      await client.query("SELECT pg_advisory_xact_lock(hashtext('chat-lists'),$1)", [req.user.id]);
      const mine = (await client.query("SELECT id,LOWER(name) name FROM chat_lists WHERE user_id=$1", [req.user.id])).rows;
      const problem = id && !mine.some((list) => list.id === id) ? ["This list is not available.", 404]
        : mine.some((list) => list.name === value.name.toLowerCase() && list.id !== id) ? ["You already have a list with this name."]
          : !id && mine.length >= MAX_LISTS ? [`You can have up to ${MAX_LISTS} lists.`] : null;
      if (problem) {
        await client.query("ROLLBACK");
        return bad(res, ...problem);
      }
      const listId = id || randomUUID();
      if (id) await client.query("UPDATE chat_lists SET name=$2 WHERE id=$1", [id, value.name]);
      else await client.query("INSERT INTO chat_lists(id,user_id,name) VALUES ($1,$2,$3)", [listId, req.user.id, value.name]);
      // Locked chats are not on the screen while they are closed, so they stay in the list.
      await client.query(
        `DELETE FROM chat_list_items i WHERE i.list_id=$1 AND ($3 OR NOT EXISTS (
           SELECT 1 FROM conversation_members m WHERE m.conversation_id=i.conversation_id AND m.user_id=$2 AND m.locked_at IS NOT NULL))`,
        [listId, req.user.id, Boolean(req.user.chats_open)],
      );
      // Only chats this person is in; anything else is left out.
      await client.query(
        "INSERT INTO chat_list_items(list_id,conversation_id) SELECT $1,conversation_id FROM conversation_members WHERE user_id=$2 AND removed_at IS NULL AND conversation_id=ANY($3::uuid[]) ON CONFLICT DO NOTHING",
        [listId, req.user.id, value.chatIds.filter((chatId) => uuidPattern.test(chatId))],
      );
      await client.query("COMMIT");
      return res.status(id ? 200 : 201).json({ id: listId, message: id ? "List saved." : "List created." });
    } catch (failure) {
      await client.query("ROLLBACK");
      throw failure;
    } finally {
      client.release();
    }
  }

  const listId = (req, res) => (uuidPattern.test(req.params.listId) ? req.params.listId : void bad(res, "This list is not available.", 404));
  app.post("/api/chat-lists", ...signedIn, (req, res) => saveList(req, res, null));
  app.patch("/api/chat-lists/:listId", ...signedIn, async (req, res) => {
    const id = listId(req, res);
    return id && saveList(req, res, id);
  });
  app.delete("/api/chat-lists/:listId", ...signedIn, async (req, res) => {
    const id = listId(req, res);
    if (!id) return undefined;
    const gone = await pool.query("DELETE FROM chat_lists WHERE id=$1 AND user_id=$2", [id, req.user.id]);
    return gone.rowCount ? res.json({ message: "List deleted. The chats are still there." }) : bad(res, "This list is not available.", 404);
  });

  /* ---------- Wallpaper and sound ---------- */

  app.put("/api/chat-look", ...signedIn, async (req, res) => {
    const look = normalizeLook(req.body);
    if (!look) return bad(res, "Choose one of the listed settings.");
    await pool.query(
      "INSERT INTO user_chat_settings(user_id,wallpaper,sound) VALUES ($1,$2,$3) ON CONFLICT (user_id) DO UPDATE SET wallpaper=EXCLUDED.wallpaper,sound=EXCLUDED.sound,updated_at=NOW()",
      [req.user.id, look.wallpaper, look.sound],
    );
    return res.json({ ...look, message: "Saved for all your chats." });
  });

  // What to play when a message arrives while another page is open.
  app.get("/api/chat-sounds", ...signedIn, async (req, res) => {
    const [settings, chats] = await Promise.all([
      settingsRow(req.user.id),
      pool.query(`SELECT conversation_id id,sound,muted_until "mutedUntil" FROM conversation_members WHERE user_id=$1 AND removed_at IS NULL AND (sound<>'' OR muted_until>NOW())`, [req.user.id]),
    ]);
    res.set("Cache-Control", "no-store");
    return res.json({ sound: settings?.sound || "ding", chats: chats.rows });
  });

  /* ---------- Lock ---------- */

  // Counts wrong codes and passwords. Returns true when it was right.
  async function check(req, res, secret, hash, wrong) {
    // The try is counted before it is checked, so many at the same moment can't get past the limit.
    const counted = await pool.query(
      `UPDATE user_chat_settings SET lock_fails=CASE WHEN lock_fails>=${LOCK_TRIES} THEN 1 ELSE lock_fails+1 END,
         lock_wait_until=CASE WHEN lock_fails+1=${LOCK_TRIES} THEN NOW()+INTERVAL '${LOCK_WAIT_MINUTES} minutes' END
       WHERE user_id=$1 AND (lock_wait_until IS NULL OR lock_wait_until<=NOW()) RETURNING 1`, [req.user.id],
    );
    if (!counted.rowCount) return void bad(res, "Too many wrong tries. Wait a few minutes and try again.", 429);
    if (hash && await bcrypt.compare(String(secret ?? ""), hash)) {
      await pool.query("UPDATE user_chat_settings SET lock_fails=0,lock_wait_until=NULL WHERE user_id=$1", [req.user.id]);
      return true;
    }
    return void bad(res, wrong, 403);
  }

  // Chooses the code, or changes it with the old one.
  app.put("/api/chat-lock", ...signedIn, async (req, res) => {
    if (!isLockCode(req.body?.code)) return bad(res, "Choose a code of 4 to 12 letters or numbers, without spaces.");
    const row = await settingsRow(req.user.id);
    if (row?.lock_hash && !await check(req, res, req.body.currentCode, row.lock_hash, "The current code is wrong.")) return undefined;
    const saved = await pool.query(
      `INSERT INTO user_chat_settings(user_id,lock_hash) VALUES ($1,$2)
       ON CONFLICT (user_id) DO UPDATE SET lock_hash=EXCLUDED.lock_hash,updated_at=NOW() WHERE user_chat_settings.lock_hash IS NOT DISTINCT FROM $3 RETURNING 1`,
      [req.user.id, await bcrypt.hash(req.body.code, 10), row?.lock_hash || null],
    );
    if (!saved.rowCount) return bad(res, "The code was just changed on another device.", 409);
    await audit(req, "chat.lock_code", "user", String(req.user.id));
    return res.json({ message: "Code saved." });
  });

  app.post("/api/chat-lock/open", ...signedIn, async (req, res) => {
    const row = await settingsRow(req.user.id);
    if (!row?.lock_hash) return bad(res, "You have no locked chats.");
    if (!await check(req, res, req.body?.code, row.lock_hash, "Wrong code.")) return undefined;
    await setOpen(req, true);
    return res.json({ message: "Locked chats are open." });
  });

  app.post("/api/chat-lock/close", ...signedIn, async (req, res) => {
    await setOpen(req, false);
    return res.json({ message: "Chats locked." });
  });

  // For a forgotten code: the account password turns the lock off for every chat.
  app.delete("/api/chat-lock", ...signedIn, async (req, res) => {
    if (!(await settingsRow(req.user.id))?.lock_hash) return bad(res, "You have no locked chats.");
    const hash = (await pool.query("SELECT password_hash FROM users WHERE id=$1", [req.user.id])).rows[0]?.password_hash;
    if (!await check(req, res, req.body?.password, hash, "Wrong password.")) return undefined;
    await pool.query("UPDATE conversation_members SET locked_at=NULL WHERE user_id=$1 AND locked_at IS NOT NULL", [req.user.id]);
    await pool.query("UPDATE user_chat_settings SET lock_hash=NULL WHERE user_id=$1", [req.user.id]);
    await audit(req, "chat.lock_off", "user", String(req.user.id));
    return res.json({ message: "The lock is off. Your chats are back in the usual list." });
  });

  return { changePersonal, keepOpen };
}

module.exports = { setupChatPersonal, isChatLocked, personalizeChats, personalHeader, registerChatPersonalRoutes };
