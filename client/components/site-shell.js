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

export function renderPublicHeader(route) {
  const links = publicPageLinks.map(([label, target]) =>
    `<a ${target === route ? 'class="active" aria-current="page"' : ""} href="#${target}">${icon(publicNavIcons[target])}${label}</a>`).join("");
  return `<header class="ep-header">
    <a class="ep-brand" href="#splash" aria-label="EduPilot home"><span class="ep-brand-logo"><img src="assets/edupilot-logo.jpeg" alt=""></span><span class="ep-brand-name"><strong>EduPilot</strong><small>Home Schooling</small></span></a>
    <nav class="ep-nav" aria-label="Public navigation">${links}</nav>
    ${route.endsWith("login")
      ? `<a class="ep-button ep-button-primary ep-header-cta" href="#signup">Create account ${icon("arrow")}</a>`
      : `<a class="ep-button ep-button-primary ep-header-cta" href="#login">Sign in ${icon("arrow")}</a>`}
    <details class="ep-menu"><summary aria-label="Menu">${icon("menu")}</summary><nav aria-label="Mobile navigation">${links}</nav></details>
  </header>`;
}

export function renderPublicFooter(route) {
  const links = publicPageLinks.slice(1).filter(([, target]) =>
    route !== "public-pricing" || target !== "public-contact");
  return `<footer class="ep-footer"><span>© 2026 EduPilot Academy</span><nav aria-label="Footer navigation">${links.map(([label, target]) => `<a href="#${target}">${label}</a>`).join("")}</nav></footer>`;
}
