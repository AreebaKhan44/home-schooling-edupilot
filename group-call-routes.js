"use strict";

// Group calls, voice chats and call links in teacher groups and in groups inside a community (LiveKit).
// The link of a group is /?call=<chat id>#messages: it only works for people who are already in that group.
const { randomUUID } = require("node:crypto");
const { MAX_CALL_PEOPLE, MAX_CALL_HOURS, normalizeCall, callRights, callSources, callName, callSummary } = require("./group-calls");
const { addNotice } = require("./chat-notices");

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CHECK_MS = 30000;

const callSchemaSql = `
  CREATE TABLE IF NOT EXISTS group_calls (
    id UUID PRIMARY KEY,
    conversation_id UUID NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
    started_by INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    kind TEXT NOT NULL CHECK (kind IN ('call','voice')),
    video BOOLEAN NOT NULL DEFAULT false,
    notice_id UUID,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    ended_at TIMESTAMPTZ
  );
  CREATE UNIQUE INDEX IF NOT EXISTS idx_group_calls_live ON group_calls(conversation_id) WHERE ended_at IS NULL;
  CREATE TABLE IF NOT EXISTS group_call_people (
    call_id UUID NOT NULL REFERENCES group_calls(id) ON DELETE CASCADE,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    joined_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    left_at TIMESTAMPTZ,
    removed_at TIMESTAMPTZ,
    PRIMARY KEY (call_id, user_id)
  );
`;

async function setupGroupCalls(pool) {
  await pool.query(callSchemaSql);
}

const rightsIn = (chat, user) => (chat.group ? callRights({
  classGroup: chat.classGroup, parentId: chat.conversation.parent_id, isGeneral: chat.conversation.is_general, admin: chat.role === "admin", role: user.role,
}) : { canJoin: false, canStart: false });

const liveCallSql = `SELECT k.*,u.name starter,(SELECT COUNT(*)::int FROM group_call_people p WHERE p.call_id=k.id AND p.left_at IS NULL) people
  FROM group_calls k JOIN users u ON u.id=k.started_by WHERE k.ended_at IS NULL AND `;
const callShape = (row) => ({ id: row.id, conversationId: row.conversation_id, kind: row.kind, video: row.video, startedByName: row.starter, people: row.people });

// Added to the header of a group chat.
async function groupCallHeader(pool, chat, user) {
  const { canJoin, canStart } = rightsIn(chat, user);
  if (!canJoin) return {};
  const row = (await pool.query(`${liveCallSql} k.conversation_id=$1`, [chat.conversation.id])).rows[0];
  return { canStartCall: canStart, groupCall: row ? callShape(row) : null };
}

// Which of these chats have a call going on, for the chat list.
async function markLiveCalls(pool, user, chats) {
  if (user.role === "student" || !chats.length) return chats;
  const live = new Set((await pool.query("SELECT conversation_id id FROM group_calls WHERE ended_at IS NULL AND conversation_id=ANY($1::uuid[])", [chats.map((chat) => chat.id)])).rows.map((row) => row.id));
  return live.size ? chats.map((chat) => ({ ...chat, liveCall: live.has(chat.id) })) : chats;
}

function registerGroupCallRoutes(app, { pool, authenticate, requireRole, audit, broadcast, communityBroadcast, onlineUsers, loadChat, isLimitedUser, limitedMessage, signCallToken, liveKit }) {
  const signedIn = [authenticate, requireRole("parent", "teacher", "tutor", "admin")];
  const bad = (res, error, status = 400) => res.status(status).json({ error });
  const roomOf = (callId) => `group-${callId}`;
  const conversationOf = (call) => ({ id: call.conversation_id });
  const changed = (call) => communityBroadcast(conversationOf(call), { type: "chat-updated" });

  // Tells people who are here; people who muted or locked the chat are left alone.
  async function ring(call, chat, user) {
    const online = [...onlineUsers()];
    const people = (await pool.query(
      `SELECT m.user_id id,(m.user_id=ANY($3::int[])) online FROM conversation_members m JOIN users u ON u.id=m.user_id
       WHERE m.conversation_id=$1 AND m.removed_at IS NULL AND m.user_id<>$2 AND u.role<>'student' AND u.is_active
         AND (m.muted_until IS NULL OR m.muted_until<NOW()) AND m.locked_at IS NULL`, [call.conversationId, user.id, online],
    )).rows;
    for (const person of people) if (person.online) broadcast({ type: "call-group", userId: person.id, call: { ...call, chatName: chat.conversation.name } });
    const away = people.filter((person) => !person.online).map((person) => person.id);
    if (away.length) {
      await pool.query("INSERT INTO notifications(user_id,title,body) SELECT x,$2,$3 FROM unnest($1::int[]) x",
        [away, `Group call in ${chat.conversation.name}`, `${user.name} started a ${callName(call)}. Open Messages to join.`]);
    }
  }

  async function endCall(callId) {
    const call = (await pool.query("UPDATE group_calls SET ended_at=NOW() WHERE id=$1 AND ended_at IS NULL RETURNING *", [callId])).rows[0];
    if (!call) return;
    await pool.query("UPDATE group_call_people SET left_at=NOW() WHERE call_id=$1 AND left_at IS NULL", [callId]);
    const people = (await pool.query("SELECT COUNT(*)::int n FROM group_call_people WHERE call_id=$1", [callId])).rows[0].n;
    // The notice of the start then also says how long it was.
    await pool.query("UPDATE conversation_messages SET body=$2 WHERE id=$1 AND kind='notice'", [call.notice_id, callSummary(call, (new Date(call.ended_at) - new Date(call.created_at)) / 1000, people)]);
    await liveKit("DeleteRoom", { room: roomOf(callId) }).catch(() => {});
    await changed(call);
  }

  async function leave(callId, userId, { removed = false } = {}) {
    await pool.query(`UPDATE group_call_people SET left_at=NOW()${removed ? ",removed_at=NOW()" : ""} WHERE call_id=$1 AND user_id=$2 AND left_at IS NULL`, [callId, userId]);
    const call = (await pool.query(`${liveCallSql} k.id=$1`, [callId])).rows[0];
    if (!call) return;
    if (!call.people) await endCall(callId);
    else await changed(call);
  }

  const access = (call, user, admin) => ({
    call, admin,
    ...signCallToken(user, { roomJoin: true, room: roomOf(call.id), canPublish: true, canSubscribe: true, canPublishData: false, canPublishSources: callSources(call.kind) }),
  });

  // Puts a person in the call; the row of the call is locked so the limit holds when many join together.
  async function join(callId, user) {
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const live = (await client.query("SELECT id FROM group_calls WHERE id=$1 AND ended_at IS NULL FOR UPDATE", [callId])).rowCount;
      const people = (await client.query("SELECT user_id,left_at,removed_at FROM group_call_people WHERE call_id=$1", [callId])).rows;
      const problem = !live ? ["This call has ended.", 409]
        : people.some((person) => person.user_id === user.id && person.removed_at) ? ["An admin removed you from this call.", 403]
          : people.filter((person) => !person.left_at && person.user_id !== user.id).length >= MAX_CALL_PEOPLE ? [`This call is full. Up to ${MAX_CALL_PEOPLE} people can join.`, 409] : null;
      if (!problem) await client.query("INSERT INTO group_call_people(call_id,user_id) VALUES ($1,$2) ON CONFLICT (call_id,user_id) DO UPDATE SET joined_at=NOW(),left_at=NULL", [callId, user.id]);
      await client.query("COMMIT");
      return problem;
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }

  app.post("/api/chats/:conversationId/group-calls", ...signedIn, async (req, res) => {
    const chat = await loadChat(req.user, req.params.conversationId);
    if (!chat?.group) return bad(res, "This group is not available.", 404);
    if (!rightsIn(chat, req.user).canStart) return bad(res, "Only admins can start calls, and only in a group.", 403);
    if (await isLimitedUser(req.user.id)) return bad(res, limitedMessage, 403);
    const { value, error } = normalizeCall(req.body);
    if (error) return bad(res, error);
    const recent = (await pool.query("SELECT COUNT(*)::int n FROM group_calls WHERE started_by=$1 AND created_at>NOW()-INTERVAL '1 hour'", [req.user.id])).rows[0].n;
    if (recent >= 15) return bad(res, "You've started many calls in the last hour. Try again later.", 429);
    const id = randomUUID();
    const credentials = access({ id, conversationId: chat.conversation.id, ...value, startedByName: req.user.name, people: 1 }, req.user, true); // fails early when calls are not set up
    const made = await pool.query("INSERT INTO group_calls(id,conversation_id,started_by,kind,video) VALUES ($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING RETURNING 1", [id, chat.conversation.id, req.user.id, value.kind, value.video]);
    if (!made.rowCount) return bad(res, "There is already a call in this group. Join it instead.", 409);
    await join(id, req.user);
    await pool.query("UPDATE group_calls SET notice_id=$2 WHERE id=$1", [id, await addNotice(pool, chat.conversation.id, req.user.id, `started a ${callName(value)}`)]);
    await audit(req, "chat.group_call.start", "conversation", chat.conversation.id, { callId: id, ...value });
    await changed({ conversation_id: chat.conversation.id });
    if (value.kind === "call") await ring(credentials.call, chat, req.user);
    return res.status(201).json(credentials);
  });

  // The live call and its chat, when this person may be in it.
  async function findCall(req, res, { admin = false } = {}) {
    const call = uuidPattern.test(req.params.callId) ? (await pool.query(`${liveCallSql} k.id=$1`, [req.params.callId])).rows[0] : null;
    if (!call) return void bad(res, "This call has ended.", 404);
    const chat = await loadChat(req.user, call.conversation_id);
    const rights = chat && rightsIn(chat, req.user);
    if (!rights?.canJoin) return void bad(res, "This call is not available.", 404);
    if (admin && !rights.canStart) return void bad(res, "Only admins can do this.", 403);
    return { ...call, admin: rights.canStart };
  }

  app.post("/api/group-calls/:callId/join", ...signedIn, async (req, res) => {
    const call = await findCall(req, res);
    if (!call) return undefined;
    if (await isLimitedUser(req.user.id)) return bad(res, limitedMessage, 403);
    const credentials = access(callShape(call), req.user, call.admin);
    const problem = await join(call.id, req.user);
    if (problem) return bad(res, ...problem);
    await changed(call);
    return res.json(credentials);
  });

  // Works after losing access to the group too, so nobody is counted for longer than they were there.
  app.post("/api/group-calls/:callId/leave", authenticate, async (req, res) => {
    if (uuidPattern.test(req.params.callId)) await leave(req.params.callId, req.user.id);
    return res.json({ ok: true });
  });

  app.post("/api/group-calls/:callId/end", ...signedIn, async (req, res) => {
    const call = await findCall(req, res, { admin: true });
    if (!call) return undefined;
    await endCall(call.id);
    await audit(req, "chat.group_call.end", "conversation", call.conversation_id, { callId: call.id });
    return res.json({ message: "Call ended for everyone." });
  });

  app.post("/api/group-calls/:callId/people/:userId/:action", ...signedIn, async (req, res) => {
    const call = await findCall(req, res, { admin: true });
    if (!call) return undefined;
    const { action } = req.params;
    const userId = Number(req.params.userId);
    const here = Number.isSafeInteger(userId) && userId !== req.user.id && (await pool.query("SELECT 1 FROM group_call_people WHERE call_id=$1 AND user_id=$2 AND left_at IS NULL", [call.id, userId])).rowCount;
    if (!here || !["mute", "remove"].includes(action)) return bad(res, "This person is not in the call.", 404);
    const room = roomOf(call.id);
    const identity = String(userId);
    if (action === "mute") {
      const person = await liveKit("GetParticipant", { room, identity });
      for (const track of person.tracks || []) {
        if (["MICROPHONE", 2].includes(track.source) && !track.muted) await liveKit("MutePublishedTrack", { room, identity, track_sid: track.sid, muted: true });
      }
      return res.json({ message: "Muted. They can turn their microphone on again." });
    }
    await leave(call.id, userId, { removed: true });
    await liveKit("RemoveParticipant", { room, identity }).catch(() => {});
    await audit(req, "chat.group_call.remove", "user", identity, { callId: call.id });
    return res.json({ message: "Removed from the call." });
  });

  // Every half minute: people whose browser closed are taken off, people who left the group are taken out of the
  // call, and empty or very long calls end.
  async function checkCalls() {
    const calls = (await pool.query(
      `SELECT k.id,k.conversation_id,(c.closed_at IS NOT NULL OR k.created_at<NOW()-INTERVAL '${MAX_CALL_HOURS} hours') finished FROM group_calls k JOIN conversations c ON c.id=k.conversation_id WHERE k.ended_at IS NULL`,
    )).rows;
    for (const call of calls.filter((item) => item.finished)) await endCall(call.id);
    const live = calls.filter((item) => !item.finished);
    if (!live.length) return;
    // Asked first, because asking who is in a room that is gone does not get an answer.
    const { rooms = [] } = await liveKit("ListRooms", { names: live.map((call) => roomOf(call.id)) });
    const open = new Set(rooms.map((room) => room.name));
    await Promise.all(live.map((call) => checkCall(call, open.has(roomOf(call.id)))));
  }

  async function checkCall(call, isOpen) {
    const room = roomOf(call.id);
    const { participants = [] } = isOpen ? await liveKit("ListParticipants", { room }) : {};
    const connected = participants.map((person) => Number(person.identity));
    const gone = await pool.query(
      `UPDATE group_call_people p SET left_at=NOW() WHERE p.call_id=$1 AND p.left_at IS NULL AND (
         (p.joined_at<NOW()-INTERVAL '45 seconds' AND p.user_id<>ALL($3::int[]))
         OR NOT EXISTS (SELECT 1 FROM conversation_members m WHERE m.conversation_id=$2 AND m.user_id=p.user_id AND m.removed_at IS NULL))`,
      [call.id, call.conversation_id, connected],
    );
    const here = (await pool.query("SELECT user_id id FROM group_call_people WHERE call_id=$1 AND left_at IS NULL", [call.id])).rows.map((row) => row.id);
    // Also someone who was taken out but connected again with the same pass.
    for (const userId of connected) {
      if (!here.includes(userId)) await liveKit("RemoveParticipant", { room, identity: String(userId) }).catch(() => {});
    }
    if (!here.length) await endCall(call.id);
    else if (gone.rowCount) await changed(call);
  }

  let checking = false;
  setInterval(async () => {
    if (checking) return;
    checking = true;
    try {
      await checkCalls();
    } catch (error) {
      console.error(`[group-calls] check failed: ${error.message}`);
    } finally {
      checking = false;
    }
  }, CHECK_MS).unref();
}

module.exports = { setupGroupCalls, groupCallHeader, markLiveCalls, registerGroupCallRoutes };
