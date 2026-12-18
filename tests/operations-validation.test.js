"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const {
  normalizeAccessRoleChange,
  normalizeFinanceReconciliation,
  normalizeSafetyCaseDecision,
  normalizeSafetyReport,
} = require("../operations-validation");

test("safety reports require a supported category, priority, and bounded details", () => {
  assert.deepEqual(normalizeSafetyReport({
    category: "Safety concern",
    priority: "urgent",
    details: "Please review this interaction.",
  }), {
    category: "Safety concern",
    priority: "urgent",
    details: "Please review this interaction.",
    peopleInvolved: "",
  });
  assert.equal(normalizeSafetyReport({ category: "Unknown", priority: "urgent", details: "Concern" }), null);
  assert.equal(normalizeSafetyReport({ category: "Safety concern", priority: "urgent", details: "x".repeat(2001) }), null);
  assert.deepEqual(normalizeSafetyReport({
    category: "Safety concern",
    priority: "standard",
    details: "Please review this interaction.",
    peopleInvolved: "   ",
  }).peopleInvolved, "");
  assert.equal(normalizeSafetyReport({
    category: "Safety concern",
    priority: "standard",
    details: "Please review this interaction.",
    peopleInvolved: 12,
  }), null);
});

test("safety decisions require an allowed status and a reviewer note", () => {
  assert.deepEqual(normalizeSafetyCaseDecision({ status: "in_review", reviewerNote: "Assigned for review." }), {
    status: "in_review",
    reviewerNote: "Assigned for review.",
  });
  assert.equal(normalizeSafetyCaseDecision({ status: "deleted", reviewerNote: "Close" }), null);
  assert.equal(normalizeSafetyCaseDecision({ status: "resolved", reviewerNote: " " }), null);
});

test("reconciliation decisions require an invoice id, supported outcome, and note", () => {
  assert.deepEqual(normalizeFinanceReconciliation({
    invoiceId: "12",
    decision: "unmatched",
    note: "Reference did not match the submitted transfer.",
  }), {
    invoiceId: 12,
    decision: "unmatched",
    note: "Reference did not match the submitted transfer.",
  });
  assert.equal(normalizeFinanceReconciliation({ invoiceId: "0", decision: "matched", note: "OK" }), null);
  assert.equal(normalizeFinanceReconciliation({ invoiceId: 12, decision: "approved", note: "OK" }), null);
});

test("access changes allow supported roles and only valid teacher/tutor dual roles", () => {
  assert.deepEqual(normalizeAccessRoleChange({ role: "teacher", secondaryRole: "tutor" }), {
    role: "teacher",
    secondaryRole: "tutor",
  });
  assert.deepEqual(normalizeAccessRoleChange({ role: "finance" }), { role: "finance", secondaryRole: null });
  assert.equal(normalizeAccessRoleChange({ role: "system" }), null);
  assert.equal(normalizeAccessRoleChange({ role: "student", secondaryRole: "teacher" }), null);
});
