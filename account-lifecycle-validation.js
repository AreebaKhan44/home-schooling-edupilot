function normalizePasswordChangeInput(input = {}) {
  const currentPassword = typeof input.currentPassword === "string" ? input.currentPassword : "";
  const newPassword = typeof input.newPassword === "string" ? input.newPassword : "";
  const newPasswordBytes = Buffer.byteLength(newPassword, "utf8");
  if (!currentPassword || newPasswordBytes < 8 || newPasswordBytes > 72) return null;
  return { currentPassword, newPassword };
}

function normalizeAccountActiveInput(value) {
  return typeof value === "boolean" ? value : null;
}

module.exports = { normalizeAccountActiveInput, normalizePasswordChangeInput };
