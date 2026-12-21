export function currentApiUser() {
  try {
    return JSON.parse(localStorage.getItem("edupilotApiUser") ?? "null");
  } catch (error) {
    console.error("Unable to read the signed-in account.", error);
    return null;
  }
}

export function currentApiUserId() {
  return currentApiUser()?.id ?? null;
}
