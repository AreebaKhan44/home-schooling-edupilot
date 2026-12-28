"use strict";

// Invite links: rules kept free of the database so they can be unit-tested.
const { randomBytes } = require("node:crypto");
const qr = require("qrcode-generator");

const inviteDays = [0, 1, 7, 30]; // 0 = no end date
const tokenPattern = /^[A-Za-z0-9_-]{16}$/;

const newToken = () => randomBytes(12).toString("base64url");
const isToken = (value) => tokenPattern.test(String(value));
const inviteUrl = (origin, token) => `${origin}/?chat=${token}#messages`;

function normalizeInvite(body = {}, current = { approval: true }) {
  const { approval = current.approval, days } = body;
  if (typeof approval !== "boolean") return { error: "Choose whether an admin approves each person." };
  if (days !== undefined && !inviteDays.includes(days)) return { error: "Choose how long the link works." };
  return { value: { approval, days } };
}

// A QR code as an SVG picture.
function qrSvg(text) {
  const code = qr(0, "M");
  code.addData(text);
  code.make();
  return code.createSvgTag({ cellSize: 8, margin: 32 });
}

module.exports = { inviteDays, newToken, isToken, inviteUrl, normalizeInvite, qrSvg };
