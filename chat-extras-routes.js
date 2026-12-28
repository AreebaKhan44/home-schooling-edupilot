"use strict";

// Polls, events, @mentions, edited messages and "seen by" for chats in the Messages screen.
//
// Community member lists are hidden, so names of voters, people attending and readers go only to
// that community's admins. In a teacher's group everyone already sees the names, so everyone does.
const {
  ALL_MENTION_LIMIT, eventAnswers, normalizePoll, normalizeVote, pollClosed, normalizeEvent, normalizeMentions, canEdit,
} = require("./chat-extras");
const { activeAccount } = require("./community-routes");

const chatRoles = ["parent", "student", "teacher", "tutor", "admin"];
const NAMES_SHOWN = 200;

const chatExtrasSchemaSql = `
  ALTER TABLE conversation_messages ADD COLUMN IF NOT EXISTS edited_at TIMESTAMPTZ;
  -- Earlier wording, kept so that a safety report shows what was really sent.
  CREATE TABLE IF NOT EXISTS message_edits (
    id BIGSERIAL PRIMARY KEY,
    message_id UUID NOT NULL REFERENCES conversation_messages(id) ON DELETE CASCADE,
    body TEXT NOT NULL,
    replaced_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );
  CREATE INDEX IF NOT EXISTS idx_message_edits ON message_edits(message_id,id);
  CREATE TABLE IF NOT EXISTS message_mentions (
    message_id UUID NOT NULL REFERENCES conversation_messages(id) ON DELETE CASCADE,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    PRIMARY KEY (message_id, user_id)
  );
  CREATE INDEX IF NOT EXISTS idx_message_mentions_user ON message_mentions(user_id);
  CREATE TABLE IF NOT EXISTS chat_polls (
    message_id UUID PRIMARY KEY REFERENCES conversation_messages(id) ON DELETE CASCADE,
    options JSONB NOT NULL,
    multiple BOOLEAN NOT NULL,
    anonymous BOOLEAN NOT NULL,
    closes_at TIMESTAMPTZ,
    closed_at TIMESTAMPTZ
  );
  CREATE TABLE IF NOT EXISTS chat_poll_votes (
    message_id UUID NOT NULL REFERENCES chat_polls(message_id) ON DELETE CASCADE,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    option_index INTEGER NOT NULL,
    PRIMARY KEY (message_id, user_id, option_index)
  );
  CREATE TABLE IF NOT EXISTS chat_events (
    message_id UUID PRIMARY KEY REFERENCES conversation_messages(id) ON DELETE CASCADE,
    details TEXT NOT NULL DEFAULT '',
    place TEXT NOT NULL DEFAULT '',
    starts_at TIMESTAMPTZ NOT NULL,
    ends_at TIMESTAMPTZ,
    reminder INTEGER NOT NULL,
    reminded_at TIMESTAMPTZ,
    cancelled_at TIMESTAMPTZ
  );
  CREATE INDEX IF NOT EXISTS idx_chat_events_due ON chat_events(starts_at) WHERE reminded_at IS NULL AND cancelled_at IS NULL;
  CREATE TABLE IF NOT EXISTS chat_event_answers (
    message_id UUID NOT NULL REFERENCES chat_events(message_id) ON DELETE CASCADE,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    answer TEXT NOT NULL CHECK (answer IN ('going','maybe','no')),
    PRIMARY KEY (message_id, user_id)
  );
  -- When someone joined; empty for people who joined before this was recorded.
  ALTER TABLE conversation_members ADD COLUMN IF NOT EXISTS joined_at TIMESTAMPTZ;
  ALTER TABLE conversation_members ALTER COLUMN joined_at SET DEFAULT NOW();
  CREATE OR REPLACE FUNCTION conversation_member_back() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN
      IF OLD.removed_at IS NOT NULL AND NEW.removed_at IS NULL THEN NEW.joined_at := NOW(); END IF;
      RETURN NEW;
    END
  $$;
  DROP TRIGGER IF EXISTS conversation_members_back ON conversation_members;
  CREATE TRIGGER conversation_members_back BEFORE UPDATE OF removed_at ON conversation_members
    FOR EACH ROW EXECUTE FUNCTION conversation_member_back();
`;

async function setupChatExtras(pool) {
  await pool.query(chatExtrasSchemaSql);
}

const seesNames = (chat) => !chat.group || Boolean(chat.classGroup) || chat.role === "admin";
const runsMessage = (chat, message, userId) => chat.role === "admin" || Number(message.senderId ?? message.sender_id) === userId;

// Adds poll, event and mention details to the messages of one page.
async function attachExtras(pool, chat, messages, user) {
  const live = messages.filter((message) => !message.deletedAt);
  const ids = live.map((message) => message.id);
  if (!ids.length) return;
  const byId = new Map(live.map((message) => [message.id, message]));
  const kinds = new Set(live.map((message) => message.kind));
  for (const message of live) {
    message.canEdit = canEdit(message, user.id);
    message.canSeeReaders = Boolean(chat.group) && Number(message.senderId) === user.id;
  }
  const mentions = await pool.query(
    "SELECT mm.message_id,u.name,(mm.user_id=$2) me FROM message_mentions mm JOIN users u ON u.id=mm.user_id WHERE mm.message_id=ANY($1::uuid[])", [ids, user.id],
  );
  for (const row of mentions.rows) {
    const message = byId.get(row.message_id);
    if (row.me) message.mentionsMe = true;
    // With @all the names of hidden members must not be sent.
    if (!message.meta?.mentionAll) (message.mentions ||= []).push(row.name);
  }
  if (kinds.has("poll")) {
    const rows = (await pool.query(
      `SELECT p.*,COALESCE((SELECT jsonb_object_agg(option_index,n) FROM (SELECT option_index,COUNT(*)::int n FROM chat_poll_votes v WHERE v.message_id=p.message_id GROUP BY option_index) x),'{}') counts,
         (SELECT COUNT(DISTINCT user_id)::int FROM chat_poll_votes v WHERE v.message_id=p.message_id) voters,
         COALESCE((SELECT array_agg(option_index) FROM chat_poll_votes v WHERE v.message_id=p.message_id AND v.user_id=$2),'{}') mine
       FROM chat_polls p WHERE p.message_id=ANY($1::uuid[])`, [ids, user.id],
    )).rows;
    for (const row of rows) {
      const message = byId.get(row.message_id);
      const closed = pollClosed(row);
      message.poll = {
        options: row.options.map((text, index) => ({ text, count: row.counts[index] || 0, mine: row.mine.includes(index) })),
        multiple: row.multiple, anonymous: row.anonymous, voters: row.voters, closed, closesAt: row.closes_at,
        canClose: !closed && runsMessage(chat, message, user.id), canSeeVoters: !row.anonymous && seesNames(chat) && row.voters > 0,
      };
    }
  }
  if (kinds.has("event")) {
    const rows = (await pool.query(
      `SELECT e.*,(SELECT answer FROM chat_event_answers a WHERE a.message_id=e.message_id AND a.user_id=$2) mine,
         (SELECT COUNT(*)::int FROM chat_event_answers a WHERE a.message_id=e.message_id AND a.answer='going') going,
         (SELECT COUNT(*)::int FROM chat_event_answers a WHERE a.message_id=e.message_id AND a.answer='maybe') maybe,
         (SELECT COUNT(*)::int FROM chat_event_answers a WHERE a.message_id=e.message_id AND a.answer='no') no
       FROM chat_events e WHERE e.message_id=ANY($1::uuid[])`, [ids, user.id],
    )).rows;
    for (const row of rows) {
      const message = byId.get(row.message_id);
      const over = new Date(row.ends_at || row.starts_at) <= new Date();
      message.event = {
        details: row.details, place: row.place, startsAt: row.starts_at, endsAt: row.ends_at, reminder: row.reminder, cancelled: Boolean(row.cancelled_at), over,
        mine: row.mine, going: row.going, maybe: row.maybe, no: row.no,
        canChange: !row.cancelled_at && !over && runsMessage(chat, message, user.id), canSeeAnswers: seesNames(chat) && row.going + row.maybe + row.no > 0,
      };
    }
  }
}

// People who can be mentioned by this person, with a key that does not reveal the account id.
// In a community, members can only mention people whose names they already see: admins and people who wrote there.
const mentionableSql = `
  SELECT u.id,u.name,u.role,md5(m.conversation_id::text || ':' || u.id) "key" FROM conversation_members m JOIN users u ON u.id=m.user_id
  WHERE m.conversation_id=$1 AND m.removed_at IS NULL AND u.id<>$2 AND ${activeAccount}
    AND ($3 OR m.is_admin OR EXISTS (SELECT 1 FROM conversation_messages w WHERE w.conversation_id=m.conversation_id AND w.sender_id=u.id AND w.deleted_at IS NULL))`;

// Turns what the message box sent into account ids, or an error.
async function resolveMentions(pool, chat, user, sent) {
  const mentions = normalizeMentions(sent);
  if (!mentions) return { error: "Mention up to 50 people." };
  if (!chat.group || (!mentions.all && !mentions.keys.length)) return { ids: [], all: false };
  if (mentions.all) {
    const members = (await pool.query("SELECT user_id FROM conversation_members WHERE conversation_id=$1 AND removed_at IS NULL AND user_id<>$2", [chat.conversation.id, user.id])).rows;
    if (chat.role !== "admin" && members.length >= ALL_MENTION_LIMIT) return { error: `Only admins can use @all in groups with more than ${ALL_MENTION_LIMIT} people.` };
    return { ids: members.map((row) => row.user_id), all: true };
  }
  const found = await pool.query(`${mentionableSql} AND md5(m.conversation_id::text || ':' || u.id)=ANY($4::text[])`, [chat.conversation.id, user.id, seesNames(chat), mentions.keys]);
  return { ids: found.rows.map((row) => row.id), all: false };
}

function registerChatExtrasRoutes(app, {
  pool, authenticate, requireRole, audit, broadcast, communityBroadcast, chatBroadcast, loadChat, loadChatMessage, chatSendState, chatRateLimited,
  insertChatMessage, normalizeChatText, chatSettingsFor,
}) {
  const signedIn = [authenticate, requireRole(...chatRoles)];
  const bad = (res, error, status = 400) => res.status(status).json({ error });

  async function changed(chat, { quiet = false } = {}) {
    if (!chat.group) chatBroadcast(chat.conversation, { type: "chat-updated" });
    // Telling everyone about every vote would flood a large community; members see new totals when they open it.
    else await communityBroadcast(chat.conversation, { type: "chat-updated" }, { adminsOnly: quiet && !chat.classGroup });
  }

  // A group chat this person may post in, or null after answering the request.
  async function postable(req, res) {
    const chat = await loadChat(req.user, req.params.conversationId);
    if (!chat?.group) return void bad(res, "Polls and events are for groups.", 404);
    const send = await chatSendState(chat, req.user);
    if (!send.canSend) return void bad(res, send.reason, 403);
    if (await chatRateLimited(req.user.id, "1 minute", 30)) return void bad(res, "You're sending messages too fast. Wait a moment.", 429);
    return chat;
  }

  async function find(req, res, kind) {
    const found = await loadChatMessage(req.user, req.params.messageId);
    if (!found || found.chat.readOnly || found.message.deleted_at || (kind && found.message.kind !== kind)) return void bad(res, "This message is no longer available.", 404);
    return found;
  }

  app.get("/api/chats/:conversationId/mentionable", ...signedIn, async (req, res) => {
    const chat = await loadChat(req.user, req.params.conversationId);
    if (!chat?.group) return bad(res, "This chat is not available.", 404);
    const q = String(req.query.q || "").trim().slice(0, 60).replace(/[\\%_]/g, "\\$&");
    const rows = (await pool.query(`${mentionableSql} AND u.name ILIKE '%' || $4 || '%' ORDER BY LOWER(u.name),u.id LIMIT 8`, [chat.conversation.id, req.user.id, seesNames(chat), q])).rows;
    const total = (await pool.query("SELECT COUNT(*)::int n FROM conversation_members WHERE conversation_id=$1 AND removed_at IS NULL", [chat.conversation.id])).rows[0].n;
    res.set("Cache-Control", "no-store");
    return res.json({ people: rows.map(({ key, name, role }) => ({ key, name, role })), canMentionAll: chat.role === "admin" || total <= ALL_MENTION_LIMIT });
  });

  app.patch("/api/chat-messages/:messageId", ...signedIn, async (req, res) => {
    const found = await find(req, res);
    if (!found) return undefined;
    const { chat, message } = found;
    const body = normalizeChatText(req.body?.body);
    if (!body) return bad(res, "Write a message of up to 2,000 characters.");
    if (!canEdit({ senderId: message.sender_id, kind: message.kind, createdAt: message.created_at, deletedAt: message.deleted_at }, req.user.id)) return bad(res, "You can edit your own messages for 15 minutes after sending them.", 403);
    const send = await chatSendState(chat, req.user);
    if (!send.canSend) return bad(res, send.reason, 403);
    if (body === message.body) return res.json({ message: "Nothing changed." });
    // One statement, so the earlier wording is always kept with the change.
    await pool.query(
      `WITH old AS (SELECT id,body FROM conversation_messages WHERE id=$1 AND deleted_at IS NULL FOR UPDATE), kept AS (INSERT INTO message_edits(message_id,body) SELECT id,body FROM old)
       UPDATE conversation_messages SET body=$2,edited_at=NOW() WHERE id=(SELECT id FROM old)`, [message.id, body],
    );
    await changed(chat);
    return res.json({ message: "Message edited." });
  });

  // Who has opened the chat since this message. Respects the read receipt setting on both sides.
  app.get("/api/chat-messages/:messageId/seen", ...signedIn, async (req, res) => {
    const found = await find(req, res);
    if (!found) return undefined;
    const { chat, message } = found;
    if (!chat.group || !runsMessage(chat, message, req.user.id)) return bad(res, "Only the sender and admins can see this.", 403);
    if ((await chatSettingsFor([req.user.id])).get(req.user.id)?.readReceipts === false) return bad(res, "Turn on read receipts in Privacy to see who has read your messages.", 403);
    const rows = (await pool.query(
      `SELECT u.name,(m.last_read_at>=$2) seen,COUNT(*) OVER (PARTITION BY m.last_read_at>=$2)::int n FROM conversation_members m JOIN users u ON u.id=m.user_id
       LEFT JOIN user_chat_settings s ON s.user_id=u.id
       WHERE m.conversation_id=$1 AND m.removed_at IS NULL AND u.id<>$3 AND ${activeAccount} AND COALESCE(s.read_receipts,true) AND (m.joined_at IS NULL OR m.joined_at<=$2)
       ORDER BY (m.last_read_at>=$2) DESC NULLS LAST,LOWER(u.name)`, [chat.conversation.id, message.created_at, message.sender_id],
    )).rows;
    const names = seesNames(chat);
    const part = (seen) => rows.filter((row) => Boolean(row.seen) === seen);
    res.set("Cache-Control", "no-store");
    return res.json({ seenCount: part(true).length, waitingCount: part(false).length, namesHidden: !names, seen: names ? part(true).slice(0, NAMES_SHOWN).map((row) => row.name) : [], waiting: names ? part(false).slice(0, NAMES_SHOWN).map((row) => row.name) : [] });
  });

  app.post("/api/chats/:conversationId/polls", ...signedIn, async (req, res) => {
    const { value, error } = normalizePoll(req.body);
    if (error) return bad(res, error);
    const chat = await postable(req, res);
    if (!chat) return undefined;
    const message = await insertChatMessage(chat, req.user, {
      kind: "poll", body: value.question,
      extra: (db, id) => db.query("INSERT INTO chat_polls(message_id,options,multiple,anonymous,closes_at) VALUES ($1,$2,$3,$4,$5)", [id, JSON.stringify(value.options), value.multiple, value.anonymous, value.closesAt]),
    });
    return res.status(201).json({ id: message.id, message: "Poll sent." });
  });

  app.post("/api/chat-messages/:messageId/vote", ...signedIn, async (req, res) => {
    const found = await find(req, res, "poll");
    if (!found) return undefined;
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const poll = (await client.query("SELECT * FROM chat_polls WHERE message_id=$1 FOR SHARE", [found.message.id])).rows[0];
      const chosen = poll && normalizeVote(req.body?.options, poll);
      const problem = !poll || pollClosed(poll) ? "This poll has ended." : !chosen ? (poll.multiple ? "Choose from the answers in the poll." : "Choose one answer.") : "";
      if (problem) {
        await client.query("ROLLBACK");
        return bad(res, problem);
      }
      await client.query("SELECT pg_advisory_xact_lock(hashtext($1),$2)", [found.message.id, req.user.id]);
      await client.query("DELETE FROM chat_poll_votes WHERE message_id=$1 AND user_id=$2", [found.message.id, req.user.id]);
      await client.query("INSERT INTO chat_poll_votes(message_id,user_id,option_index) SELECT $1,$2,x FROM unnest($3::int[]) x", [found.message.id, req.user.id, chosen]);
      await client.query("COMMIT");
    } catch (failure) {
      await client.query("ROLLBACK");
      throw failure;
    } finally {
      client.release();
    }
    await changed(found.chat, { quiet: true });
    return res.json({ ok: true });
  });

  app.get("/api/chat-messages/:messageId/votes", ...signedIn, async (req, res) => {
    const found = await find(req, res, "poll");
    if (!found) return undefined;
    const poll = (await pool.query("SELECT * FROM chat_polls WHERE message_id=$1", [found.message.id])).rows[0];
    if (!poll || poll.anonymous || !seesNames(found.chat)) return bad(res, poll?.anonymous ? "This poll is anonymous." : "Only admins can see who voted.", 403);
    const rows = (await pool.query("SELECT v.option_index,u.name FROM chat_poll_votes v JOIN users u ON u.id=v.user_id WHERE v.message_id=$1 ORDER BY LOWER(u.name)", [found.message.id])).rows;
    res.set("Cache-Control", "no-store");
    return res.json({ question: found.message.body, options: poll.options.map((text, index) => ({ text, names: rows.filter((row) => row.option_index === index).map((row) => row.name) })) });
  });

  app.post("/api/chat-messages/:messageId/close-poll", ...signedIn, async (req, res) => {
    const found = await find(req, res, "poll");
    if (!found) return undefined;
    if (!runsMessage(found.chat, found.message, req.user.id)) return bad(res, "Only the person who made the poll, or an admin, can end it.", 403);
    await pool.query("UPDATE chat_polls SET closed_at=NOW() WHERE message_id=$1 AND closed_at IS NULL", [found.message.id]);
    await changed(found.chat);
    return res.json({ message: "Poll ended." });
  });

  app.post("/api/chats/:conversationId/events", ...signedIn, async (req, res) => {
    const { value, error } = normalizeEvent(req.body);
    if (error) return bad(res, error);
    const chat = await postable(req, res);
    if (!chat) return undefined;
    const message = await insertChatMessage(chat, req.user, {
      kind: "event", body: value.title,
      extra: async (db, id) => {
        await db.query("INSERT INTO chat_events(message_id,details,place,starts_at,ends_at,reminder) VALUES ($1,$2,$3,$4,$5,$6)", [id, value.details, value.place, value.startsAt, value.endsAt, value.reminder]);
        await db.query("INSERT INTO chat_event_answers(message_id,user_id,answer) VALUES ($1,$2,'going')", [id, req.user.id]);
      },
    });
    return res.status(201).json({ id: message.id, message: "Event sent." });
  });

  // People who said they are coming, except whoever made the change.
  async function tellAttending(messageId, exceptId, title, body) {
    const sent = await pool.query(
      `INSERT INTO notifications(user_id,title,body) SELECT a.user_id,$3,$4 FROM chat_event_answers a JOIN conversation_messages m ON m.id=a.message_id
       JOIN conversation_members cm ON cm.conversation_id=m.conversation_id AND cm.user_id=a.user_id AND cm.removed_at IS NULL
       WHERE a.message_id=$1 AND a.answer IN ('going','maybe') AND a.user_id IS DISTINCT FROM $2 RETURNING *`, [messageId, exceptId, title, body],
    );
    for (const notification of sent.rows) broadcast({ type: "notification", userId: notification.user_id, notification });
  }

  app.patch("/api/chat-messages/:messageId/event", ...signedIn, async (req, res) => {
    const found = await find(req, res, "event");
    if (!found) return undefined;
    const { chat, message } = found;
    if (!runsMessage(chat, message, req.user.id)) return bad(res, "Only the person who made the event, or an admin, can change it.", 403);
    const event = (await pool.query("SELECT * FROM chat_events WHERE message_id=$1", [message.id])).rows[0];
    if (!event || event.cancelled_at || new Date(event.ends_at || event.starts_at) <= new Date()) return bad(res, "This event is over or was cancelled.");
    if (req.body?.cancel === true) {
      await pool.query("UPDATE chat_events SET cancelled_at=NOW() WHERE message_id=$1", [message.id]);
      await tellAttending(message.id, req.user.id, "Event cancelled", `"${message.body}" in ${chat.conversation.name} was cancelled.`);
      await changed(chat);
      return res.json({ message: "Event cancelled." });
    }
    const { value, error } = normalizeEvent(req.body);
    if (error) return bad(res, error);
    await pool.query("UPDATE conversation_messages SET body=$2 WHERE id=$1", [message.id, value.title]);
    await pool.query(
      `UPDATE chat_events SET details=$2,place=$3,starts_at=$4,ends_at=$5,reminder=$6,
         reminded_at=CASE WHEN starts_at=$4 AND reminder=$6 THEN reminded_at END WHERE message_id=$1`,
      [message.id, value.details, value.place, value.startsAt, value.endsAt, value.reminder],
    );
    await tellAttending(message.id, req.user.id, "Event changed", `"${value.title}" in ${chat.conversation.name} was changed. Open Messages to see the details.`);
    await changed(chat);
    return res.json({ message: "Event saved." });
  });

  app.post("/api/chat-messages/:messageId/answer", ...signedIn, async (req, res) => {
    const found = await find(req, res, "event");
    if (!found) return undefined;
    if (!eventAnswers.includes(req.body?.answer)) return bad(res, "Choose Going, Maybe or Can't go.");
    const saved = await pool.query(
      `INSERT INTO chat_event_answers(message_id,user_id,answer) SELECT message_id,$2,$3 FROM chat_events
         WHERE message_id=$1 AND cancelled_at IS NULL AND COALESCE(ends_at,starts_at)>NOW()
       ON CONFLICT (message_id,user_id) DO UPDATE SET answer=EXCLUDED.answer`, [found.message.id, req.user.id, req.body.answer],
    );
    if (!saved.rowCount) return bad(res, "This event is over or was cancelled.");
    await changed(found.chat, { quiet: true });
    return res.json({ ok: true });
  });

  app.get("/api/chat-messages/:messageId/answers", ...signedIn, async (req, res) => {
    const found = await find(req, res, "event");
    if (!found) return undefined;
    if (!seesNames(found.chat)) return bad(res, "Only admins can see who is going.", 403);
    const rows = (await pool.query("SELECT a.answer,u.name FROM chat_event_answers a JOIN users u ON u.id=a.user_id WHERE a.message_id=$1 ORDER BY LOWER(u.name)", [found.message.id])).rows;
    res.set("Cache-Control", "no-store");
    return res.json({ title: found.message.body, answers: Object.fromEntries(eventAnswers.map((answer) => [answer, rows.filter((row) => row.answer === answer).map((row) => row.name)])) });
  });

  async function sendEventReminders() {
    // Marked first, so two runs can never send the same reminder.
    const due = await pool.query(
      `UPDATE chat_events e SET reminded_at=NOW() FROM conversation_messages m JOIN conversations c ON c.id=m.conversation_id
       WHERE m.id=e.message_id AND e.reminded_at IS NULL AND e.cancelled_at IS NULL AND m.deleted_at IS NULL AND c.closed_at IS NULL
         AND e.starts_at>NOW() AND e.starts_at-make_interval(mins => e.reminder)<=NOW() AND e.reminder>0
       RETURNING e.message_id,m.body,c.name,CEIL(EXTRACT(EPOCH FROM e.starts_at-NOW())/60)::int minutes`,
    );
    for (const row of due.rows) {
      const wait = row.minutes >= 120 ? `about ${Math.round(row.minutes / 60)} hours` : row.minutes === 1 ? "1 minute" : `${row.minutes} minutes`;
      await tellAttending(row.message_id, null, "Event reminder", `"${row.body}" in ${row.name} starts in ${wait}.`);
    }
    return due.rowCount;
  }
  setInterval(() => void sendEventReminders().catch((error) => console.error(`[chat-events] reminders failed: ${error.message}`)), 60 * 1000).unref();
}

module.exports = { setupChatExtras, attachExtras, resolveMentions, registerChatExtrasRoutes };
