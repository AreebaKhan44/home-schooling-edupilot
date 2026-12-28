import { icon, escapeHtml } from "../utils.js";
import { restorePortalSearch } from "./portal-search.js";

/*
 * Signed-in portal header (mockup layout): top navigation pills (Parent portal),
 * "Search anything" with a Ctrl/⌘ K shortcut, notification bell with a real
 * unread dot, and a profile dropdown menu. Styles: client/styles/parent-portal.css.
 */

const parentTopNav = [
  ["Dashboard", "house", "parent-dashboard", []],
  ["Reports", "chart", "parent-report", []],
  ["Live classes", "video", "live-classes", ["class-details", "classroom", "recordings"]],
  ["Plans", "credit", "plan-subscription", []],
  ["Invoices", "file", "invoices", []],
];

const unreadNotifications = { count: 0, checkedAt: 0, pending: false };

function refreshUnreadNotifications(force) {
  if (!window.edupilotApi || unreadNotifications.pending) return;
  if (!force && unreadNotifications.checkedAt && Date.now() - unreadNotifications.checkedAt < 60000) return;
  unreadNotifications.pending = true;
  window.edupilotApi.request("/api/notifications")
    .then((data) => {
      unreadNotifications.count = (Array.isArray(data?.notifications) ? data.notifications : [])
        .filter((item) => !item.read_at).length;
    })
    .catch(() => {})
    .finally(() => {
      unreadNotifications.pending = false;
      unreadNotifications.checkedAt = Date.now();
      document.querySelectorAll(".topbar .notification-button").forEach((button) => {
        const dot = button.querySelector(".notification-dot");
        if (dot) dot.hidden = unreadNotifications.count === 0;
        button.setAttribute("aria-label", unreadNotifications.count
          ? `Notifications, ${unreadNotifications.count} unread` : "Notifications");
      });
    });
}

function shortcutLabel() {
  return /Mac|iPhone|iPad/i.test(navigator.platform || navigator.userAgent) ? "⌘ K" : "Ctrl K";
}

function renderTopNav(navArea, activeRoute, screenNavigation) {
  if (navArea !== "Parent portal") return "";
  const pillRoutes = new Set(parentTopNav.map(([, , route]) => route));
  const moreLinks = screenNavigation.filter(([, , route]) => !pillRoutes.has(route));
  const moreActive = moreLinks.some(([, , route]) => route === activeRoute);
  const pills = parentTopNav.map(([label, iconName, route, related]) => {
    const active = route === activeRoute || related.includes(activeRoute);
    return `<a class="ep-topnav-link ${active ? "active" : ""}" href="#${route}" ${active ? 'aria-current="page"' : ""}>${icon(iconName)}<span>${label}</span></a>`;
  }).join("");
  const more = moreLinks.length
    ? `<details class="ep-topnav-more ep-header-menu">
        <summary class="ep-topnav-link ${moreActive ? "active" : ""}"><span>More</span>${icon("chevron")}</summary>
        <div class="ep-menu-panel" role="menu">${moreLinks.map(([label, iconName, route]) => `<a role="menuitem" class="${route === activeRoute ? "active" : ""}" href="#${route}">${icon(iconName)}<span>${escapeHtml(label)}</span></a>`).join("")}</div>
      </details>`
    : "";
  return `<nav class="ep-topnav" aria-label="Parent portal shortcuts">${pills}${more}</nav>`;
}

function renderProfileMenu({ role, actor, avatarCosmeticClass }) {
  const items = [
    ["parent", "student", "teacher", "tutor"].includes(role)
      ? ["My profile", "user-round", "my-profile"]
      : ["Account settings", "settings", "account-profile"],
    ...(role === "parent" ? [["Child access", "user-plus", "family-setup"], ["Plans and billing", "credit", "plan-subscription"]] : []),
    ["Notifications", "bell", "notifications"],
    ["Help and support", "help", "support"],
  ];
  // actor[3] is the profile photo URL when the account has one.
  const avatar = actor[3]
    ? `<span class="avatar avatar-student avatar-photo ${avatarCosmeticClass}"><img src="${escapeHtml(actor[3])}" alt=""></span>`
    : `<span class="avatar avatar-student ${avatarCosmeticClass}">${escapeHtml(actor[2])}</span>`;
  return `<details class="ep-profile-menu ep-header-menu">
      <summary class="profile-button" aria-label="Account menu">
        ${avatar}<span class="profile-copy"><span class="profile-name">${escapeHtml(actor[0])}</span><small class="profile-workspace">${escapeHtml(actor[1])}</small></span>${icon("chevron", "profile-chevron")}
      </summary>
      <div class="ep-menu-panel ep-profile-panel" role="menu">
        <div class="ep-profile-panel-head">${avatar}<span><strong>${escapeHtml(actor[0])}</strong><small>${escapeHtml(actor[1])}</small></span></div>
        ${items.map(([label, iconName, route]) => `<a role="menuitem" href="#${route}">${icon(iconName)}<span>${label}</span></a>`).join("")}
        <button role="menuitem" class="ep-menu-logout" type="button" data-action="logout">${icon("logout")}<span>Log out</span></button>
      </div>
    </details>`;
}

export function renderPortalTopbar({
  navArea, activeRoute, activeTitle, role, actor, avatarCosmeticClass, sidebarExpanded, screenNavigation,
}) {
  const showBell = role !== "admin";
  if (showBell) setTimeout(() => refreshUnreadNotifications(activeRoute === "notifications"), 0);
  setTimeout(restorePortalSearch, 0);
  const topNav = renderTopNav(navArea, activeRoute, screenNavigation);
  return `<header class="topbar ${topNav ? "has-topnav" : ""}">
      <button class="icon-button menu-button" type="button" data-action="toggle-sidebar" aria-label="Toggle navigation" aria-expanded="${sidebarExpanded}">${icon("menu")}</button>
      <div class="breadcrumb"><span>Academy</span><span class="breadcrumb-slash">/</span><strong>${activeTitle}</strong></div>
      ${topNav}
      <div class="topbar-actions">
        <label class="search-box">${icon("search")}<input type="search" placeholder="Search anything..." aria-label="Search this portal" role="combobox" aria-expanded="false" aria-controls="workspace-search-results" aria-autocomplete="list" autocomplete="off" maxlength="100" aria-keyshortcuts="Control+K Meta+K"><kbd>${shortcutLabel()}</kbd></label>
        ${showBell ? `<a class="icon-button notification-button" href="#notifications" aria-label="Notifications">${icon("bell")}<span class="notification-dot" ${unreadNotifications.count ? "" : "hidden"}></span></a>` : ""}
        <div class="topbar-divider"></div>
        ${renderProfileMenu({ role, actor, avatarCosmeticClass })}
      </div>
      <div id="workspace-search-results" class="workspace-search-results" role="listbox" aria-label="Portal search results" hidden></div>
    </header>`;
}

function closeHeaderMenus(except) {
  document.querySelectorAll(".topbar .ep-header-menu[open]").forEach((menu) => {
    if (menu !== except) menu.removeAttribute("open");
  });
}

document.addEventListener("keydown", (event) => {
  if ((event.ctrlKey || event.metaKey) && !event.altKey && event.key.toLowerCase() === "k") {
    const input = document.querySelector('.topbar .search-box input[type="search"]');
    if (!input) return;
    event.preventDefault();
    closeHeaderMenus();
    input.focus();
    input.select();
    return;
  }
  if (event.key !== "Escape") return;
  const openMenu = document.querySelector(".topbar .ep-header-menu[open]");
  if (openMenu) {
    openMenu.removeAttribute("open");
    openMenu.querySelector("summary")?.focus();
    return;
  }
  const input = event.target.closest?.('.topbar .search-box input[type="search"]');
  if (input && input.value) {
    input.value = "";
    input.dispatchEvent(new Event("input", { bubbles: true }));
  }
});

document.addEventListener("click", (event) => {
  const menu = event.target.closest(".topbar .ep-header-menu");
  closeHeaderMenus(menu);
  if (menu && event.target.closest(".ep-menu-panel a")) menu.removeAttribute("open");
});
