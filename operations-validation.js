"use strict";

const accessRoles = new Set(["student", "parent", "teacher", "tutor", "admin", "finance", "content"]);
const safetyCategories = new Set([
  "Safety concern",
  "Harassment or bullying",
  "Unsafe learning content",
  "Privacy concern",
  "Other safeguarding concern",
]);
const safetyPriorities = new Set(["standard", "urgent"]);
const safetyStatuses = new Set(["open", "in_review", "referred", "resolved", "closed"]);
const reconciliationDecisions = new Set(["matched", "unmatched", "needs_follow_up"]);

function boundedText(value, maximum) {
  const text = typeof value === "string" ? value.trim() : "";
  return text && text.length <= maximum && !/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(text)
    ? text
    : "";
}

function normalizeSafetyReport(input = {}) {
  const category = boundedText(input.category, 80);
  const details = boundedText(input.details, 2000);
  const peopleProvided = input.peopleInvolved != null
    && !(typeof input.peopleInvolved === "string" && !input.peopleInvolved.trim());
  const peopleInvolved = peopleProvided ? boundedText(input.peopleInvolved, 180) : "";
  const priority = input.priority === "urgent" ? "urgent" : input.priority === "standard" ? "standard" : "";
  if (!safetyCategories.has(category) || !details || !priority
    || (peopleProvided && !peopleInvolved)) return null;
  return { category, details, peopleInvolved, priority };
}

function normalizeSafetyCaseDecision(input = {}) {
  const status = boundedText(input.status, 30);
  const reviewerNote = boundedText(input.reviewerNote, 2000);
  if (!safetyStatuses.has(status) || !reviewerNote) return null;
  return { status, reviewerNote };
}

function normalizeFinanceReconciliation(input = {}) {
  const invoiceId = Number(input.invoiceId);
  const decision = boundedText(input.decision, 30);
  const note = boundedText(input.note, 1000);
  if (!Number.isSafeInteger(invoiceId) || invoiceId < 1
    || !reconciliationDecisions.has(decision) || !note) return null;
  return { invoiceId, decision, note };
}

function normalizeAccessRoleChange(input = {}) {
  const role = boundedText(input.role, 20);
  const secondaryRole = input.secondaryRole == null || input.secondaryRole === ""
    ? null
    : boundedText(input.secondaryRole, 20);
  if (!accessRoles.has(role)
    || (secondaryRole !== null
      && (!["teacher", "tutor"].includes(role)
        || !["teacher", "tutor"].includes(secondaryRole)
        || secondaryRole === role))) return null;
  return { role, secondaryRole };
}

module.exports = {
  normalizeAccessRoleChange,
  normalizeFinanceReconciliation,
  normalizeSafetyCaseDecision,
  normalizeSafetyReport,
};
