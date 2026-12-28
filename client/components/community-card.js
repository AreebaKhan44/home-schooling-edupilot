// Dashboard card with the newest message from each of the person's communities.
// Server: /api/communities/latest (community-routes.js).
import { icon, escapeHtml } from "../utils.js";
import { currentApiUser } from "../session.js";

const cache = { userId: null, html: "" };

function when(value) {
  return new Date(value).toLocaleString(undefined, { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
}

function markup(items) {
  if (!items.length) return "";
  return `<section class="ep-card community-card" aria-label="Community">
    <h2 class="community-title">${icon("megaphone")}Community</h2>
    <ul class="community-list">${items.map((item) => `<li class="community-item">
      <div class="community-top"><strong>${escapeHtml(item.name)}</strong>${item.unread ? `<span class="community-unread">${item.unread} new</span>` : ""}</div>
      <p class="community-text">${escapeHtml(item.text)}</p>
      <div class="community-foot"><span>${escapeHtml(item.senderName || "Admin")} · ${escapeHtml(when(item.createdAt))}</span>
        <button type="button" class="ep-pill-link community-open" data-community-open="${escapeHtml(item.id)}">See all ${icon("arrow")}</button></div>
    </li>`).join("")}</ul>
  </section>`;
}

export async function refreshCommunityCard() {
  const userId = currentApiUser()?.id;
  try {
    const data = await window.edupilotApi.request("/api/communities/latest");
    if (currentApiUser()?.id !== userId) return;
    cache.userId = userId;
    cache.html = markup(data.items);
    const slot = document.querySelector("[data-community-card]");
    if (slot) slot.innerHTML = cache.html;
  } catch {
    /* the dashboard works without this card */
  }
}

// Returns the card's place in the page; it fills in as soon as the newest messages arrive.
export function communityCardSlot() {
  void refreshCommunityCard();
  return `<div class="community-slot" data-community-card>${cache.userId === currentApiUser()?.id ? cache.html : ""}</div>`;
}

document.addEventListener("click", (event) => {
  const open = event.target.closest("[data-community-open]");
  if (!open) return;
  sessionStorage.setItem("edupilotActiveChat", open.dataset.communityOpen);
  window.location.hash = "messages";
});
