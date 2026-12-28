"use strict";

// Groups inside a community. A group is a community with parent_id set, so it opens in Messages and
// uses the same settings, photo and member routes (community-routes.js). This file adds what only
// they need: the list of groups, joining and asking to join, suggestions, the general chat, linking
// an existing community as a group, and leaving.
//
// community_member_changed() keeps the rule that a group's members are members of its community:
// whoever leaves or is removed from the community leaves its groups, whichever code path did it.
const { randomUUID } = require("node:crypto");
const { MAX_GROUPS_PER_COMMUNITY, isCommunityAdmin, normalizeCommunity, normalizeCommunitySettings, defaultSettings } = require("./community");
const { activeAccount, memberCountSql, loadCommunityChat } = require("./community-routes");
const { addNotice } = require("./chat-notices");

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_OPEN_SUGGESTIONS = 5;

const communityGroupSchemaSql = `
  CREATE TABLE IF NOT EXISTS community_join_requests (
    conversation_id UUID NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (conversation_id, user_id)
  );
  CREATE TABLE IF NOT EXISTS community_group_suggestions (
    id UUID PRIMARY KEY,
    conversation_id UUID NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );
  CREATE INDEX IF NOT EXISTS idx_community_group_suggestions ON community_group_suggestions(conversation_id,created_at);

  CREATE OR REPLACE FUNCTION community_member_changed() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN
      IF TG_OP='DELETE' OR NEW.removed_at IS NOT NULL THEN
        DELETE FROM conversation_members m USING conversations c
          WHERE c.parent_id=OLD.conversation_id AND m.conversation_id=c.id AND m.user_id=OLD.user_id AND m.removed_at IS NULL;
        DELETE FROM community_join_requests r USING conversations c
          WHERE c.parent_id=OLD.conversation_id AND r.conversation_id=c.id AND r.user_id=OLD.user_id;
      ELSE
        INSERT INTO conversation_members(conversation_id,user_id,last_read_at)
        SELECT c.id,NEW.user_id,NOW() FROM conversations c WHERE c.parent_id=NEW.conversation_id AND c.is_general AND c.closed_at IS NULL
        ON CONFLICT DO NOTHING;
      END IF;
      RETURN NULL;
    END
  $$;
  DROP TRIGGER IF EXISTS conversation_members_changed ON conversation_members;
  CREATE TRIGGER conversation_members_changed AFTER INSERT OR DELETE OR UPDATE OF removed_at ON conversation_members
    FOR EACH ROW EXECUTE FUNCTION community_member_changed();
`;

async function setupCommunityGroups(pool) {
  await pool.query(communityGroupSchemaSql);
}

// Communities and groups someone left by themselves and can go back to.
async function listLeftCommunities(pool, user) {
  return (await pool.query(
    `SELECT c.id,c.name,p.name "parentName" FROM conversation_members m JOIN conversations c ON c.id=m.conversation_id
     LEFT JOIN conversations p ON p.id=c.parent_id
     WHERE m.user_id=$1 AND m.left_at IS NOT NULL AND m.removed_at IS NOT NULL AND c.kind='group' AND c.closed_at IS NULL
       AND (c.parent_id IS NULL OR EXISTS (SELECT 1 FROM conversation_members x WHERE x.conversation_id=c.parent_id AND x.user_id=$1 AND x.removed_at IS NULL))
     ORDER BY LOWER(c.name)`,
    [user.id],
  )).rows;
}

// The admins to ask: the community's own admins, or the platform admins when it has none.
async function communityAdmins(pool, ids) {
  const own = await pool.query(
    `SELECT DISTINCT u.id FROM conversation_members m JOIN users u ON u.id=m.user_id
     WHERE m.conversation_id=ANY($1::uuid[]) AND m.is_admin AND m.removed_at IS NULL AND ${activeAccount}`, [ids.filter(Boolean)],
  );
  if (own.rowCount) return own.rows.map((row) => row.id);
  return (await pool.query("SELECT id FROM users WHERE role IN ('admin','system') AND is_demo=false AND is_active")).rows.map((row) => row.id);
}

// Adds someone to a community, or to a group together with its community.
// They were let in by hand, so they stay when the account types that join are changed.
async function addCommunityMember(pool, conversationId, userId) {
  await pool.query(
    `INSERT INTO conversation_members(conversation_id,user_id,last_read_at,added_by_admin)
     SELECT x.id,$2,NOW(),true FROM (SELECT parent_id id,0 place FROM conversations WHERE id=$1 AND parent_id IS NOT NULL UNION ALL SELECT $1::uuid,1) x ORDER BY x.place
     ON CONFLICT (conversation_id,user_id) DO UPDATE SET removed_at=NULL,left_at=NULL,last_read_at=NOW() WHERE conversation_members.removed_at IS NOT NULL`,
    [conversationId, userId],
  );
}

function registerCommunityGroupRoutes(app, { pool, authenticate, audit, broadcast, communityBroadcast }) {
  const bad = (res, error, status = 400) => res.status(status).json({ error });
  const valid = (id) => uuidPattern.test(String(id));

  function tell(userIds, conversationId) {
    for (const userId of userIds) broadcast({ type: "chat-updated", userId, conversationId, community: true });
  }

  async function notify(userIds, title, body) {
    if (!userIds.length) return;
    const sent = await pool.query("INSERT INTO notifications(user_id,title,body) SELECT x,$2,$3 FROM unnest($1::int[]) x RETURNING *", [userIds, title, body]);
    for (const notification of sent.rows) broadcast({ type: "notification", userId: notification.user_id, notification });
  }

  const adminsOf = (ids) => communityAdmins(pool, ids);
  const addMember = (conversationId, userId) => addCommunityMember(pool, conversationId, userId);

  // The community in the address, as this person sees it. Null when they are not in it.
  async function openCommunity(req) {
    const chat = valid(req.params.id) ? await loadCommunityChat(pool, req.user, req.params.id) : null;
    return chat && !chat.conversation.parent_id ? chat : null;
  }

  // One group of a community this person is in, whether or not they are in the group itself.
  async function findGroup(req) {
    if (!valid(req.params.id)) return null;
    const row = (await pool.query(
      `SELECT c.*,p.name parent_name,pm.is_admin parent_admin,gm.is_admin group_admin,(gm.user_id IS NOT NULL AND gm.removed_at IS NULL) joined,
         (gm.removed_at IS NOT NULL AND gm.left_at IS NULL) removed
       FROM conversations c JOIN conversations p ON p.id=c.parent_id AND p.closed_at IS NULL
       JOIN conversation_members pm ON pm.conversation_id=p.id AND pm.user_id=$2 AND pm.removed_at IS NULL
       LEFT JOIN conversation_members gm ON gm.conversation_id=c.id AND gm.user_id=$2
       WHERE c.id=$1 AND c.kind='group' AND c.closed_at IS NULL`,
      [req.params.id, req.user.id],
    )).rows[0];
    if (!row) return null;
    const platform = isCommunityAdmin(req.user.role);
    return { ...row, canManage: platform || row.parent_admin || (row.joined && row.group_admin) };
  }

  async function createGroup(db, parent, value, { general = false, creator = null, creatorIsAdmin = false } = {}) {
    await db.query("SELECT pg_advisory_xact_lock(hashtext($1))", [parent.id]);
    const state = (await db.query(
      `SELECT COUNT(*)::int count,COALESCE(BOOL_OR(LOWER(name)=LOWER($2)),false) taken,COALESCE(BOOL_OR(is_general),false) general
       FROM conversations WHERE parent_id=$1 AND closed_at IS NULL`, [parent.id, value.name],
    )).rows[0];
    const problem = state.taken ? "There is already a group with this name."
      : general && state.general ? "This community already has a general chat."
        : state.count >= MAX_GROUPS_PER_COMMUNITY ? `A community can have up to ${MAX_GROUPS_PER_COMMUNITY} groups.` : "";
    if (problem) throw Object.assign(new Error(problem), { status: 400 });
    const id = randomUUID();
    await db.query(
      `INSERT INTO conversations(id,kind,scope,name,description,roles,posting,reactions,joining,parent_id,is_general,status,accepted_at)
       VALUES ($1,'group',$2,$3,$4,'{}',$5,$6,$7,$8,$9,'accepted',NOW())`,
      [id, `custom:${id}`, value.name, value.description, value.posting, value.reactions, value.joining, parent.id, general],
    );
    await db.query(
      `INSERT INTO conversation_members(conversation_id,user_id,last_read_at,is_admin)
       SELECT $1,m.user_id,NOW(),COALESCE(m.user_id=$3 AND $4 AND u.role IN ('parent','teacher','tutor'),false)
       FROM conversation_members m JOIN users u ON u.id=m.user_id
       WHERE m.conversation_id=$2 AND m.removed_at IS NULL AND ($5 OR u.role IN ('admin','system') OR m.user_id=$3) ON CONFLICT DO NOTHING`,
      [id, parent.id, creator, creatorIsAdmin, general],
    );
    await addNotice(db, id, creator, "created the group");
    return id;
  }

  async function transaction(work) {
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const result = await work(client);
      await client.query("COMMIT");
      return result;
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }

  // Runs a route and turns the refusals thrown inside a transaction into normal answers.
  const guarded = (work) => async (req, res) => {
    try {
      await work(req, res);
    } catch (error) {
      if (error.status !== 400) throw error;
      bad(res, error.message);
    }
  };

  app.get("/api/communities/:id/groups", authenticate, async (req, res) => {
    const chat = await openCommunity(req);
    if (!chat) return bad(res, "Community not found.", 404);
    const isAdmin = chat.role === "admin";
    const groups = (await pool.query(
      `SELECT c.id,c.name,c.description,c.is_general "isGeneral",c.joining,c.photo_upload_id,${memberCountSql} members,
         COALESCE(m.user_id IS NOT NULL AND m.removed_at IS NULL,false) joined,(r.user_id IS NOT NULL) requested,
         (SELECT COUNT(*)::int FROM community_join_requests q WHERE q.conversation_id=c.id AND ($3 OR (m.is_admin AND m.removed_at IS NULL))) requests
       FROM conversations c LEFT JOIN conversation_members m ON m.conversation_id=c.id AND m.user_id=$2
       LEFT JOIN community_join_requests r ON r.conversation_id=c.id AND r.user_id=$2
       WHERE c.parent_id=$1 AND c.closed_at IS NULL ORDER BY c.is_general DESC,LOWER(c.name)`,
      [chat.conversation.id, req.user.id, isAdmin],
    )).rows;
    const suggestions = (await pool.query(
      `SELECT s.id,s.name,s.description,u.name "userName",(s.user_id=$2) mine FROM community_group_suggestions s JOIN users u ON u.id=s.user_id
       WHERE s.conversation_id=$1 AND ($3 OR s.user_id=$2) ORDER BY s.created_at`,
      [chat.conversation.id, req.user.id, isAdmin],
    )).rows;
    const linkable = isCommunityAdmin(req.user.role) ? (await pool.query(
      `SELECT c.id,c.name FROM conversations c WHERE c.kind='group' AND c.scope LIKE 'custom:%' AND c.parent_id IS NULL AND c.closed_at IS NULL AND c.id<>$1
         AND NOT EXISTS (SELECT 1 FROM conversations k WHERE k.parent_id=c.id AND k.closed_at IS NULL) ORDER BY LOWER(c.name)`,
      [chat.conversation.id],
    )).rows : [];
    res.set("Cache-Control", "no-store");
    res.json({ groups: groups.map(({ photo_upload_id: photo, ...group }) => ({ ...group, hasPhoto: Boolean(photo) })), suggestions, linkable, isAdmin, canSuggest: !isAdmin && chat.conversation.suggestions });
  });

  // Admins create a group straight away; members suggest one for the admins to approve.
  app.post("/api/communities/:id/groups", authenticate, guarded(async (req, res) => {
    const chat = await openCommunity(req);
    if (!chat) return bad(res, "Community not found.", 404);
    const community = chat.conversation;
    if (chat.role !== "admin") {
      if (!community.suggestions) return bad(res, "Only admins can add groups to this community.", 403);
      const { value, error } = normalizeCommunity(req.body);
      if (error) return bad(res, error);
      const waiting = await pool.query("SELECT COUNT(*)::int count FROM community_group_suggestions WHERE conversation_id=$1 AND user_id=$2", [community.id, req.user.id]);
      if (waiting.rows[0].count >= MAX_OPEN_SUGGESTIONS) return bad(res, "Wait for an admin to answer your earlier suggestions.");
      await pool.query("INSERT INTO community_group_suggestions(id,conversation_id,user_id,name,description) VALUES ($1,$2,$3,$4,$5)", [randomUUID(), community.id, req.user.id, value.name, value.description]);
      const admins = await adminsOf([community.id]);
      await notify(admins, "Group suggested", `${req.user.name} suggested the group "${value.name}" for ${community.name}.`);
      tell(admins, community.id);
      return res.status(201).json({ suggested: true, message: "Sent to the admins. You'll be told when they answer." });
    }
    const general = req.body?.general === true;
    const { value, error } = normalizeCommunitySettings({ posting: "everyone", ...req.body, roles: [] }, defaultSettings);
    if (error) return bad(res, error);
    const id = await transaction((db) => createGroup(db, community, value, { general, creator: req.user.id, creatorIsAdmin: true }));
    await audit(req, "community.group_create", "conversation", id, { name: value.name, community: community.id, general });
    await communityBroadcast(community, { type: "chat-updated" });
    return res.status(201).json({ id, message: general ? "General chat created. Everyone in the community is in it." : "Group created." });
  }));

  app.post("/api/communities/:id/suggestions/:suggestionId", authenticate, guarded(async (req, res) => {
    const chat = await openCommunity(req);
    if (!chat || !valid(req.params.suggestionId)) return bad(res, "Suggestion not found.", 404);
    const suggestion = (await pool.query("SELECT * FROM community_group_suggestions WHERE id=$1 AND conversation_id=$2", [req.params.suggestionId, chat.conversation.id])).rows[0];
    const mine = suggestion?.user_id === req.user.id;
    if (!suggestion || (chat.role !== "admin" && !mine)) return bad(res, "Suggestion not found.", 404);
    if (typeof req.body?.approve !== "boolean") return bad(res, "Choose whether to approve this group.");
    if (req.body.approve && chat.role !== "admin") return bad(res, "Only an admin can approve a group.", 403);
    const id = await transaction(async (db) => {
      const taken = await db.query("DELETE FROM community_group_suggestions WHERE id=$1 RETURNING 1", [suggestion.id]);
      if (!taken.rowCount) throw Object.assign(new Error("Another admin already answered this."), { status: 400 });
      return req.body.approve ? createGroup(db, chat.conversation, { ...defaultSettings, posting: "everyone", name: suggestion.name, description: suggestion.description }, { creator: suggestion.user_id, creatorIsAdmin: true }) : null;
    });
    if (!mine) await notify([suggestion.user_id], id ? "Your group was approved" : "Your group was not approved", id ? `"${suggestion.name}" is open in ${chat.conversation.name}.` : `The admins of ${chat.conversation.name} did not add "${suggestion.name}".`);
    await audit(req, id ? "community.suggestion_approve" : "community.suggestion_reject", "conversation", id || chat.conversation.id, { name: suggestion.name });
    await communityBroadcast(chat.conversation, { type: "chat-updated" });
    return res.json({ id, message: id ? "Group approved." : mine ? "Suggestion withdrawn." : "Suggestion declined." });
  }));

  // Turns a separate community into a group of this one. Its members join the community as well.
  app.post("/api/communities/:id/link", authenticate, guarded(async (req, res) => {
    const chat = await openCommunity(req);
    if (!chat || !isCommunityAdmin(req.user.role)) return bad(res, "Community not found.", 404);
    const childId = req.body?.groupId;
    if (!valid(childId) || childId === chat.conversation.id) return bad(res, "Choose a community to add as a group.");
    const child = await transaction(async (db) => {
      await db.query("SELECT pg_advisory_xact_lock(hashtext($1))", [chat.conversation.id]);
      const row = (await db.query(
        `SELECT c.* FROM conversations c WHERE c.id=$1 AND c.kind='group' AND c.scope LIKE 'custom:%' AND c.parent_id IS NULL AND c.closed_at IS NULL
           AND NOT EXISTS (SELECT 1 FROM conversations k WHERE k.parent_id=c.id AND k.closed_at IS NULL) FOR UPDATE`, [childId],
      )).rows[0];
      if (!row) throw Object.assign(new Error("This community can't be added. The default ones, and those with their own groups, stay separate."), { status: 400 });
      const state = (await db.query("SELECT COUNT(*)::int count,COALESCE(BOOL_OR(LOWER(name)=LOWER($2)),false) taken FROM conversations WHERE parent_id=$1 AND closed_at IS NULL", [chat.conversation.id, row.name])).rows[0];
      if (state.taken) throw Object.assign(new Error("There is already a group with this name."), { status: 400 });
      if (state.count >= MAX_GROUPS_PER_COMMUNITY) throw Object.assign(new Error(`A community can have up to ${MAX_GROUPS_PER_COMMUNITY} groups.`), { status: 400 });
      // Someone an admin removed from the community must not come back through a group.
      await db.query(
        `DELETE FROM conversation_members m WHERE m.conversation_id=$1 AND EXISTS (SELECT 1 FROM conversation_members p WHERE p.conversation_id=$2 AND p.user_id=m.user_id AND p.removed_at IS NOT NULL)`,
        [childId, chat.conversation.id],
      );
      await db.query(
        `INSERT INTO conversation_members(conversation_id,user_id,last_read_at,added_by_admin) SELECT $2,m.user_id,NOW(),true FROM conversation_members m
         WHERE m.conversation_id=$1 AND m.removed_at IS NULL ON CONFLICT DO NOTHING`, [childId, chat.conversation.id],
      );
      await db.query("UPDATE conversations SET parent_id=$2,roles='{}',updated_at=NOW() WHERE id=$1", [childId, chat.conversation.id]);
      return row;
    });
    await audit(req, "community.group_link", "conversation", child.id, { community: chat.conversation.id });
    await communityBroadcast(chat.conversation, { type: "chat-updated" });
    return res.json({ message: `"${child.name}" is now a group in ${chat.conversation.name}.` });
  }));

  // The group carries on as a separate community with the same members.
  app.post("/api/communities/:id/unlink", authenticate, async (req, res) => {
    const group = await findGroup(req);
    if (!group || !isCommunityAdmin(req.user.role)) return bad(res, "Group not found.", 404);
    if (group.is_general) return bad(res, "The general chat belongs to the community. You can delete it instead.");
    const taken = await pool.query("SELECT 1 FROM conversations WHERE kind='group' AND parent_id IS NULL AND closed_at IS NULL AND LOWER(name)=LOWER($1)", [group.name]);
    if (taken.rowCount) return bad(res, "There is already a community with this name. Rename the group first.");
    await pool.query("UPDATE conversations SET parent_id=NULL,updated_at=NOW() WHERE id=$1", [group.id]);
    await pool.query("UPDATE conversation_members SET added_by_admin=true WHERE conversation_id=$1", [group.id]);
    await pool.query("DELETE FROM community_join_requests WHERE conversation_id=$1", [group.id]);
    await audit(req, "community.group_unlink", "conversation", group.id, { community: group.parent_id });
    await communityBroadcast({ id: group.parent_id }, { type: "chat-updated" });
    return res.json({ message: `"${group.name}" is now a separate community.` });
  });

  app.post("/api/communities/:id/join", authenticate, async (req, res) => {
    const group = await findGroup(req);
    if (!group || group.removed) return bad(res, "This group is not available.", 404);
    if (group.joined) return res.json({ joined: true, message: "You're already in this group." });
    if (group.joining === "approval" && !group.canManage) {
      const asked = await pool.query("INSERT INTO community_join_requests(conversation_id,user_id) VALUES ($1,$2) ON CONFLICT DO NOTHING RETURNING 1", [group.id, req.user.id]);
      if (asked.rowCount) {
        const admins = await adminsOf([group.id, group.parent_id]);
        await notify(admins, "Request to join a group", `${req.user.name} asked to join "${group.name}" in ${group.parent_name}.`);
        tell(admins, group.parent_id);
      }
      return res.json({ joined: false, message: "Request sent. An admin will answer it." });
    }
    await addMember(group.id, req.user.id);
    tell([req.user.id], group.id);
    return res.json({ joined: true, message: `You joined ${group.name}.` });
  });

  app.delete("/api/communities/:id/join", authenticate, async (req, res) => {
    if (!valid(req.params.id)) return bad(res, "Request not found.", 404);
    await pool.query("DELETE FROM community_join_requests WHERE conversation_id=$1 AND user_id=$2", [req.params.id, req.user.id]);
    return res.json({ message: "Request cancelled." });
  });

  // Requests come from the Groups window or an invite link, so a whole community can have them too.
  async function findRequested(req) {
    const group = await findGroup(req);
    if (group) return group;
    const chat = await openCommunity(req);
    return chat && { ...chat.conversation, canManage: chat.role === "admin" };
  }

  app.get("/api/communities/:id/requests", authenticate, async (req, res) => {
    const group = await findRequested(req);
    if (!group?.canManage) return bad(res, "Group not found.", 404);
    const rows = (await pool.query(
      `SELECT u.id,u.name,u.role FROM community_join_requests r JOIN users u ON u.id=r.user_id WHERE r.conversation_id=$1 AND ${activeAccount} ORDER BY r.created_at LIMIT 200`, [group.id],
    )).rows;
    res.set("Cache-Control", "no-store");
    return res.json({ requests: rows });
  });

  app.post("/api/communities/:id/requests/:userId", authenticate, async (req, res) => {
    const group = await findRequested(req);
    const userId = Number(req.params.userId);
    if (!group?.canManage || !Number.isSafeInteger(userId)) return bad(res, "Request not found.", 404);
    if (typeof req.body?.approve !== "boolean") return bad(res, "Choose whether to let this person in.");
    const found = await pool.query("DELETE FROM community_join_requests WHERE conversation_id=$1 AND user_id=$2 RETURNING 1", [group.id, userId]);
    if (!found.rowCount) return bad(res, "This request was already answered or cancelled.", 404);
    if (req.body.approve) await addMember(group.id, userId);
    await notify([userId], req.body.approve ? `You're in ${group.name}` : "Request not accepted", req.body.approve ? `You can now open "${group.name}" in Messages.` : `Your request to join "${group.name}" was not accepted.`);
    tell([userId], group.id);
    await audit(req, req.body.approve ? "community.join_approve" : "community.join_reject", "user", String(userId), { conversationId: group.id });
    return res.json({ message: req.body.approve ? "Added." : "Request declined." });
  });

  app.post("/api/communities/:id/leave", authenticate, async (req, res) => {
    const chat = valid(req.params.id) ? await loadCommunityChat(pool, req.user, req.params.id) : null;
    if (!chat) return bad(res, "Community not found.", 404);
    if (isCommunityAdmin(req.user.role)) return bad(res, "Platform admins are in every community and can't leave.");
    if (chat.conversation.is_general) return bad(res, "Everyone in the community is in its general chat. Leave the community instead.");
    await pool.query("UPDATE conversation_members SET removed_at=NOW(),left_at=NOW(),is_admin=false WHERE conversation_id=$1 AND user_id=$2", [chat.conversation.id, req.user.id]);
    await audit(req, "community.leave", "conversation", chat.conversation.id);
    await communityBroadcast(chat.conversation, { type: "chat-updated" }, { adminsOnly: true });
    return res.json({ message: `You left ${chat.conversation.name}. To come back, open Archived in Messages.` });
  });

  app.post("/api/communities/:id/rejoin", authenticate, async (req, res) => {
    const left = (await listLeftCommunities(pool, req.user)).find((item) => item.id === req.params.id);
    if (!left) return bad(res, "You can't rejoin this community. Ask an admin to add you.", 404);
    await addMember(left.id, req.user.id);
    await audit(req, "community.rejoin", "conversation", left.id);
    return res.json({ message: `You're back in ${left.name}.` });
  });
}

module.exports = { communityAdmins, addCommunityMember, setupCommunityGroups, registerCommunityGroupRoutes, listLeftCommunities };
