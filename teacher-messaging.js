// Teacher Connect, phase 3: rules for message requests between families and
// teachers. Kept free of the database so they can be unit-tested.

const MESSAGE_REQUEST_LIMIT = 3;
const DAILY_NEW_MESSAGE_REQUESTS = 10;
const DAILY_CONNECTION_REQUESTS = 10;
const MAX_MESSAGE_LENGTH = 2000;

const familyReportReasons = [
  "Spam", "Inappropriate messages", "Harassment or unsafe behaviour",
  "Asked for contact details or payment outside EduPilot", "Fake account", "Other",
];

// Returns the trimmed text, or null when it is empty, not text, or too long.
function normalizeChatText(value) {
  if (typeof value !== "string") return null;
  const text = value.replace(/\r\n/g, "\n").trim();
  if (!text || text.length > MAX_MESSAGE_LENGTH) return null;
  return text;
}

// May the family side send one more message in this conversation?
// `conversation` is null when there is none yet.
function familySendDecision(conversation, familyMessageCount) {
  if (!conversation || conversation.status === "accepted") return { ok: true };
  if (conversation.status === "declined") {
    return { ok: false, status: 403, error: "This teacher is not accepting messages from you." };
  }
  if (familyMessageCount >= MESSAGE_REQUEST_LIMIT) {
    return { ok: false, status: 429, error: `You can send ${MESSAGE_REQUEST_LIMIT} messages until the teacher replies.` };
  }
  return { ok: true };
}

function messagesLeft(conversation, familyMessageCount) {
  if (!conversation) return MESSAGE_REQUEST_LIMIT;
  if (conversation.status !== "request") return null;
  return Math.max(0, MESSAGE_REQUEST_LIMIT - familyMessageCount);
}

module.exports = {
  MESSAGE_REQUEST_LIMIT,
  DAILY_NEW_MESSAGE_REQUESTS,
  DAILY_CONNECTION_REQUESTS,
  MAX_MESSAGE_LENGTH,
  familyReportReasons,
  normalizeChatText,
  familySendDecision,
  messagesLeft,
};
