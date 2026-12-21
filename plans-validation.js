"use strict";

const billingIntervals = new Set(["monthly", "yearly"]);
const maxFeatures = 20;

function boundedText(value, maximum, { allowEmpty = false } = {}) {
  const text = typeof value === "string" ? value.trim() : "";
  if (!text) return allowEmpty ? "" : null;
  return text.length <= maximum && !/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(text)
    ? text
    : null;
}

function boundedAmountPaisa(value) {
  const amount = Number(value);
  return Number.isSafeInteger(amount) && amount >= 0 ? amount : null;
}

function normalizeFeatures(value) {
  if (value == null) return [];
  if (!Array.isArray(value) || value.length > maxFeatures) return null;
  const features = [];
  for (const entry of value) {
    const feature = boundedText(entry, 160);
    if (feature === null) return null;
    features.push(feature);
  }
  return features;
}

function normalizePlan(input = {}) {
  const name = boundedText(input.name, 80);
  const description = boundedText(input.description, 500, { allowEmpty: true });
  const features = normalizeFeatures(input.features);
  const amountPaisa = boundedAmountPaisa(input.amountPaisa);
  const currency = boundedText(input.currency, 8) || "PKR";
  const billingInterval = billingIntervals.has(input.billingInterval) ? input.billingInterval : "monthly";
  const isActive = input.isActive !== false;
  const sortOrder = Number.isSafeInteger(Number(input.sortOrder)) ? Number(input.sortOrder) : 0;
  let saleAmountPaisa = null;
  if (input.saleAmountPaisa != null && input.saleAmountPaisa !== "") {
    saleAmountPaisa = boundedAmountPaisa(input.saleAmountPaisa);
    if (saleAmountPaisa === null || amountPaisa === null || saleAmountPaisa >= amountPaisa) return null;
  }
  let saleEndsAt = null;
  if (input.saleEndsAt) {
    const parsed = new Date(input.saleEndsAt);
    if (Number.isNaN(parsed.getTime())) return null;
    saleEndsAt = parsed.toISOString();
  }
  if (name === null || description === null || features === null || amountPaisa === null) return null;
  return { name, description, features, amountPaisa, saleAmountPaisa, saleEndsAt, currency, billingInterval, isActive, sortOrder };
}

module.exports = {
  normalizePlan,
};
