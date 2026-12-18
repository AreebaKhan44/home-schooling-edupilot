function resolveLoginRole(user, requestedRole) {
  const primaryRole = String(user.role || "");
  const secondaryRole = user.secondary_role || null;

  if (!requestedRole) return primaryRole;
  if (requestedRole === "educator") {
    return ["teacher", "tutor"].includes(primaryRole) ? primaryRole : null;
  }
  if (["teacher", "tutor"].includes(requestedRole)) {
    return [primaryRole, secondaryRole].includes(requestedRole) ? requestedRole : null;
  }
  if (requestedRole === "admin" && primaryRole === "system") return primaryRole;
  return requestedRole === primaryRole ? primaryRole : null;
}

module.exports = { resolveLoginRole };
