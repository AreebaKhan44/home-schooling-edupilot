"use strict";

// Small notices inside a chat, such as "Tariq changed the group name to …".
// The text starts after the person's name, so each reader sees "You …" for their own actions.
const { randomUUID } = require("node:crypto");

// Returns the id of the notice.
async function addNotice(db, conversationId, userId, text) {
  const id = randomUUID();
  await db.query("INSERT INTO conversation_messages(id,conversation_id,sender_id,kind,body) VALUES ($1,$2,$3,'notice',$4)", [id, conversationId, userId, text.slice(0, 400)]);
  return id;
}

module.exports = { addNotice };
