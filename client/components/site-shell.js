import { icon } from "../utils.js";

export const publicPageLinks = [
  ["Home", "splash"],
  ["About", "public-about"],
  ["Programs", "public-programs"],
  ["Curriculum", "public-curriculum"],
  ["Plans", "public-pricing"],
  ["Contact", "public-contact"],
];

export const publicNavIcons = {
  splash: "house",
  "public-about": "info",
  "public-programs": "book-open",
  "public-curriculum": "layers",
  "public-pricing": "crown-line",
  "public-contact": "headset",
};

// What the small menu says under each page name.
const publicPageNotes = {
  splash: "Start here",
  "public-about": "Who we are and how we work",
  "public-programs": "Subjects for every class",
  "public-curriculum": "Boards and pathways",
  "public-pricing": "Free during the pilot",
  "public-contact": "Ask the EduPilot team",
};

const isPublicPage = (route) => publicPageLinks.some(([, target]) => target === route);
const brand = '<a class="ep-brand" href="#splash" aria-label="EduPilot home"><span class="ep-brand-logo"><img src="assets/screens/logo.webp" width="132" height="132" alt=""></span><span class="ep-brand-name"><strong>EduPilot</strong><small>Home Schooling</small></span></a>';

const plane = '<svg class="ps-plane" viewBox="0 0 24 24" aria-hidden="true"><path d="M1.5 3 23 12 1.5 21l4-9z"/><path class="ps-plane-fold" d="M5.5 12H23L1.5 21z"/></svg>';

/* The flight across the footer: how high the plane is (0 top, 1 bottom) at each point of its way (0 to 1). */
export const flightHeight = (way) => 0.8 - 0.56 * way - 0.13 * Math.sin(way * Math.PI * 3);

const flightStops = [
  ["user-plus", "Sign up free"],
  ["book-open", "Choose subjects"],
  ["play-circle", "Learn and practise"],
  ["chart-line", "See progress"],
];

function footerFlight() {
  const path = Array.from({ length: 81 }, (_, index) => `${index ? "L" : "M"}${(index * 12.5).toFixed(1)} ${(flightHeight(index / 80) * 100).toFixed(2)}`).join("");
  const line = (className) => `<svg class="${className}" viewBox="0 0 1000 100" preserveAspectRatio="none" aria-hidden="true"><path d="${path}"/></svg>`;
  return `<div class="ps-flight" data-flight>
    <div class="ps-flight-words"><h2>Ready for take-off?</h2><p>Four small steps take your child from the first lesson to real progress.</p></div>
    <div class="ps-flight-sky">${line("ps-flight-way")}${line("ps-flight-trail")}<span class="ps-flight-plane" aria-hidden="true">${plane}</span>
      <ol>${flightStops.map(([iconName, label], index) => {
        const way = (index + 0.5) / flightStops.length;
        return `<li class="is-reached" data-way="${way}" style="--way:${way};--height:${flightHeight(way).toFixed(3)}"><i aria-hidden="true">${icon(iconName)}</i><span>${label}</span></li>`;
      }).join("")}</ol>
    </div>
  </div>`;
}

export function renderPublicHeader(route) {
  const links = publicPageLinks.map(([label, target]) =>
    `<a ${target === route ? 'class="active" aria-current="page"' : ""} href="#${target}">${icon(publicNavIcons[target])}${label}</a>`).join("");
  const menuLinks = publicPageLinks.map(([label, target]) =>
    `<a ${target === route ? 'class="active" aria-current="page"' : ""} href="#${target}"><i aria-hidden="true">${icon(publicNavIcons[target])}</i><span><b>${label}</b><small>${publicPageNotes[target]}</small></span></a>`).join("");
  const signIn = (kind) => `<a class="ep-button ep-button-${kind} ep-header-cta" href="#login">Sign in</a>`;
  const create = (extra = "") => `<a class="ep-button ep-button-primary ep-header-cta ${extra}" href="#signup">Create account ${icon("arrow")}</a>`;
  const buttons = isPublicPage(route) ? `${signIn("secondary")}${create("ep-header-create")}` : route.endsWith("login") ? create() : signIn("primary");
  return `<header class="ep-header">
    ${brand}
    <nav class="ep-nav" aria-label="Public navigation">${links}</nav>
    ${buttons}
    <details class="ep-menu"><summary aria-label="Menu">${icon("menu")}</summary><nav aria-label="Mobile navigation">${menuLinks}${isPublicPage(route) ? create() : ""}</nav></details>
    ${isPublicPage(route) ? `<span class="ep-journey" aria-hidden="true"><i></i>${plane}</span>` : ""}
  </header>`;
}

export function renderPublicFooter(route) {
  const list = (links) => links.map(([label, target]) => `<a href="#${target}">${label}</a>`).join("");
  const pages = publicPageLinks.slice(1);
  // The sign-in screens keep one short line, so the form stays the main thing.
  if (!isPublicPage(route)) {
    return `<footer class="ep-footer"><span>© 2026 EduPilot Academy</span><nav aria-label="Footer navigation">${list(pages)}</nav></footer>`;
  }
  const column = (iconName, title, links) => `<nav aria-label="${title}"><strong><i aria-hidden="true">${icon(iconName)}</i><span>${title}</span></strong>${links.map(([label, target]) => `<a href="#${target}"><span>${label}</span>${icon("arrow")}</a>`).join("")}</nav>`;
  return `<footer class="ep-footer ps-footer">
    ${footerFlight()}
    <div class="ps-wrap ps-footer-columns">
      <div class="ps-footer-brand">${brand}<p>Home schooling with structured learning, family support and qualified teachers.</p>
        <span class="ps-footer-pilot"><i aria-hidden="true">${icon("sparkles")}</i><span><b>Free during the pilot</b><small>Nothing to pay, no bank card</small></span></span></div>
      ${column("globe", "Explore EduPilot", pages)}
      ${column("log-in", "Sign in", [["Student sign in", "student-login"], ["Parent sign in", "parent-login"], ["Educator sign in", "educator-login"], ["Admin sign in", "admin-login"]])}
      ${column("user-plus", "New Here?", [["Create family account", "signup"], ["Create a teacher or tutor account", "signup"], ["Join as admin", "admin-signup"], ["Verify account", "student-verify"]])}
    </div>
    <div class="ps-wrap ps-footer-end"><small>© 2026 EduPilot Academy</small><button type="button" data-to-top><span>Back to top</span><i aria-hidden="true">${icon("arrow")}</i></button></div>
    <div class="ps-wordmark" data-word="EduPilot" translate="no" aria-hidden="true">EduPilot</div>
  </footer>`;
}
