// Motion and sign-up helpers for every public (signed-out) screen.
// - Page entrance, scroll reveal and card tilt (all off for reduced motion).
// - The paper plane: along the header as the page scrolls, then across the footer.
// - Sign up: role cards, password strength, match and email checks, a step tracker and a
//   picture whose ring fills as the form is completed.
import { icon, escapeHtml } from "../utils.js";
import { flightHeight } from "./site-shell.js";

const signupRoles = {
  parent: {
    iconName: "people",
    title: "As a parent or guardian you can",
    points: [
      "Add your children and give each one their own sign-in",
      "Teach at home with a plan, timetable, attendance and reports",
      "Find teachers, follow live classes and message them",
    ],
  },
  teacher: {
    iconName: "presentation",
    title: "As a teacher you can",
    points: [
      "Build a public profile that families can find",
      "Run live classes, lesson plans and marking",
      "Import your CV after sign-in to fill your profile",
    ],
  },
  tutor: {
    iconName: "book-open",
    title: "As a tutor you can",
    points: [
      "Receive requests from families and chat with them",
      "Schedule classes and follow each learner's progress",
      "Turn on the teacher workspace too and switch any time",
    ],
  },
};

const signupSteps = {
  signup: 1,
  "educator-verify": 2,
  "family-account-email-verify": 2,
  "educator-verify-complete": 3,
  "family-account-email-verified": 3,
};

let lastRoute = "";
let revealObserver = null;
let revealScroll = null;
let stepObserver = null;
let listenersReady = false;

const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches
  || document.body.classList.contains("demo-reduced-motion");

/** Call after a public route renders. Safe to call again when the same page re-renders. */
export function enhancePublicPage(route) {
  revealObserver?.disconnect();
  if (revealScroll) window.removeEventListener("scroll", revealScroll);
  revealScroll = null;
  stepObserver?.disconnect();
  const site = document.querySelector("#app .ep-site");
  if (!site) {
    lastRoute = route;
    return;
  }
  const sameRoute = route === lastRoute;
  lastRoute = route;
  site.classList.add("ep-motion");
  if (!sameRoute) site.classList.add("ep-motion-enter");
  setupListeners();
  if (!reducedMotion()) setupReveal(site, sameRoute);
  if (route === "signup") setupSignup(site);
  moveFlight();
}

/* ---------- The paper plane, header and footer ---------- */

let flightQueued = false;

function queueFlight() {
  if (flightQueued) return;
  flightQueued = true;
  requestAnimationFrame(() => {
    flightQueued = false;
    moveFlight();
  });
}

function moveFlight() {
  const header = document.querySelector("#app .ep-site .ep-header");
  if (!header) return;
  const left = Math.max(0, document.documentElement.scrollHeight - window.innerHeight - window.scrollY);
  const whole = left + window.scrollY;
  header.classList.toggle("is-scrolled", window.scrollY > 12);
  header.style.setProperty("--journey", whole > 0 ? (window.scrollY / whole).toFixed(4) : "0");
  const flight = document.querySelector("#app [data-flight]");
  if (!flight || reducedMotion()) return;
  // Takes off when the sky comes into view and lands before the page ends, on any window height.
  const top = flight.getBoundingClientRect().top;
  const start = window.innerHeight * 0.7;
  const end = Math.max(window.innerHeight * 0.2, top - left + 30);
  const way = Math.min(1, Math.max(0, (start - top) / Math.max(1, start - end)));
  const sky = flight.querySelector(".ps-flight-sky");
  // The slope between two near points tells the plane where to point.
  const before = Math.max(0, way - 0.01);
  const after = Math.min(1, way + 0.01);
  const angle = Math.atan2((flightHeight(after) - flightHeight(before)) * sky.clientHeight, (after - before) * sky.clientWidth);
  sky.style.setProperty("--fly", way.toFixed(4));
  sky.style.setProperty("--fly-height", flightHeight(way).toFixed(4));
  sky.style.setProperty("--fly-angle", `${angle.toFixed(3)}rad`);
  for (const stop of sky.querySelectorAll("li")) stop.classList.toggle("is-reached", way >= Number(stop.dataset.way) - 0.02);
}

/* The soft pill that slides from one menu link to the next under the pointer. */
function slideNavPill(link) {
  const nav = link.parentElement;
  const shown = nav.classList.contains("is-pointed");
  if (!shown) nav.classList.add("is-placing");
  nav.style.setProperty("--pill-x", `${link.offsetLeft}px`);
  nav.style.setProperty("--pill-width", `${link.offsetWidth}px`);
  if (shown) return;
  void nav.offsetWidth;
  nav.classList.remove("is-placing");
  nav.classList.add("is-pointed");
}

/* ---------- Scroll reveal ---------- */

function setupReveal(site, sameRoute) {
  const groups = [
    ...site.querySelectorAll(".ep-main > .ep-section, .ep-main > .ep-hero, .ep-main > .ep-signin, .ep-main > section"),
  ];
  const targets = [];
  for (const group of groups) {
    const cards = [...group.querySelectorAll(":scope > .ep-grid > *, :scope .ep-grid > .ep-card, :scope > .ep-section-label, :scope > .ep-notice, :scope > p, :scope .ps-rise")];
    if (cards.length) {
      cards.forEach((card, index) => targets.push([card, Math.min(index, 6)]));
    } else if (!group.matches(".ep-hero, .ep-signin, .ps-hero")) {
      targets.push([group, 0]);
    }
  }
  if (!targets.length) return;
  // A jump past cards (End key, a link to the bottom) never makes them intersect, so a scroll check reveals them too.
  let queued = false;
  revealScroll = () => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => {
      queued = false;
      for (const element of site.querySelectorAll("[data-reveal]:not(.is-revealed)")) {
        if (element.getBoundingClientRect().top < window.innerHeight) element.classList.add("is-revealed");
      }
    });
  };
  window.addEventListener("scroll", revealScroll, { passive: true });
  revealObserver = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      entry.target.classList.add("is-revealed");
      revealObserver.unobserve(entry.target);
    }
  }, { threshold: 0.12, rootMargin: "0px 0px -40px 0px" });
  const viewport = window.innerHeight;
  for (const [element, index] of new Set(targets)) {
    // On a same-page re-render (for example after plans load) keep what is already on screen still.
    if (sameRoute && element.getBoundingClientRect().top < viewport) continue;
    element.dataset.reveal = "";
    element.style.setProperty("--reveal-delay", `${index * 70}ms`);
    revealObserver.observe(element);
  }
}

/* ---------- Shared listeners (tilt and sign-up), added once ---------- */

function setupListeners() {
  if (listenersReady) return;
  listenersReady = true;
  const finePointer = window.matchMedia("(hover: hover) and (pointer: fine)");
  const tiltSelector = ".ep-site.ep-motion :is(.ep-action-card, .ep-feature-card, .ep-card-wave, .ep-course-card)";
  document.addEventListener("pointermove", (event) => {
    if (!finePointer.matches || reducedMotion()) return;
    const card = event.target.closest?.(tiltSelector);
    if (!card) return;
    const box = card.getBoundingClientRect();
    const x = (event.clientX - box.left) / box.width - 0.5;
    const y = (event.clientY - box.top) / box.height - 0.5;
    card.style.setProperty("--tilt-x", `${(-y * 5).toFixed(2)}deg`);
    card.style.setProperty("--tilt-y", `${(x * 6).toFixed(2)}deg`);
    card.style.setProperty("--glow-x", `${((x + 0.5) * 100).toFixed(0)}%`);
    card.style.setProperty("--glow-y", `${((y + 0.5) * 100).toFixed(0)}%`);
  });
  window.addEventListener("scroll", queueFlight, { passive: true });
  window.addEventListener("resize", queueFlight, { passive: true });
  document.addEventListener("pointerover", (event) => {
    const link = finePointer.matches && event.target.closest?.(".ep-site .ep-nav a");
    if (link) slideNavPill(link);
    else document.querySelector(".ep-site .ep-nav.is-pointed")?.classList.remove("is-pointed");
  });
  // The large name at the end of the page lights up around the pointer.
  document.addEventListener("pointermove", (event) => {
    const word = finePointer.matches && event.target.closest?.(".ps-wordmark");
    if (!word) return;
    const box = word.getBoundingClientRect();
    word.classList.add("is-lit");
    word.style.setProperty("--light-x", `${event.clientX - box.left}px`);
    word.style.setProperty("--light-y", `${event.clientY - box.top}px`);
  });
  document.addEventListener("click", (event) => {
    if (event.target.closest?.("[data-to-top]")) {
      window.scrollTo({ top: 0, behavior: reducedMotion() ? "auto" : "smooth" });
      document.querySelector("#app .ep-header .ep-brand")?.focus({ preventScroll: true });
    }
    const menu = document.querySelector(".ep-site .ep-menu[open]");
    if (menu && !menu.contains(event.target)) menu.open = false;
  });
  document.addEventListener("keydown", (event) => {
    const menu = event.key === "Escape" && document.querySelector(".ep-site .ep-menu[open]");
    if (!menu) return;
    menu.open = false;
    menu.querySelector("summary").focus();
  });
  document.addEventListener("pointerout", (event) => {
    const word = event.target.closest?.(".ps-wordmark");
    if (word && !word.contains(event.relatedTarget)) word.classList.remove("is-lit");
    const card = event.target.closest?.(tiltSelector);
    if (!card || card.contains(event.relatedTarget)) return;
    card.style.removeProperty("--tilt-x");
    card.style.removeProperty("--tilt-y");
  });
  document.addEventListener("input", (event) => {
    const form = event.target.closest?.('.ep-signup-card form[data-form="signup"]');
    if (form) updateSignup(form, event.target);
  });
  document.addEventListener("change", (event) => {
    const form = event.target.closest?.('.ep-signup-card form[data-form="signup"]');
    if (form) updateSignup(form, event.target);
  });
  document.addEventListener("focusout", (event) => {
    const form = event.target.closest?.('.ep-signup-card form[data-form="signup"]');
    if (form && event.target.name === "email") updateSignup(form, event.target, { blurred: true });
  });
  document.addEventListener("click", (event) => {
    const pick = event.target.closest?.("[data-signup-pick]");
    if (!pick) return;
    const radio = document.querySelector(`.ep-signup-card input[name="role"][value="${pick.dataset.signupPick}"]`);
    if (!radio) return;
    radio.checked = true;
    radio.dispatchEvent(new Event("change", { bubbles: true }));
    radio.focus({ preventScroll: true });
  });
}

/* ---------- Sign up ---------- */

function setupSignup(site) {
  const art = site.querySelector(".ep-signin-intro .ep-art");
  const card = site.querySelector(".ep-signup-card");
  const form = card?.querySelector("form");
  if (!art || !form) return;
  // The picture now carries the role summary, so only its decorations stay hidden from screen readers.
  art.removeAttribute("aria-hidden");
  art.classList.add("ep-art-signup");
  art.querySelectorAll(":scope > svg, :scope > .ep-art-glyph").forEach((node) => node.setAttribute("aria-hidden", "true"));
  art.querySelector(".ep-art-glyph")?.insertAdjacentHTML("beforeend",
    '<svg class="ep-art-ring" viewBox="0 0 160 160" aria-hidden="true"><circle cx="80" cy="80" r="72" class="ep-art-ring-track"/><circle cx="80" cy="80" r="72" class="ep-art-ring-fill" pathLength="100"/></svg>');
  art.insertAdjacentHTML("beforeend", '<div class="ep-art-role" aria-live="polite"></div>');
  const syncStep = () => {
    const step = signupSteps[form.dataset.form] ?? 1;
    card.querySelectorAll("[data-signup-steps] li").forEach((item, index) => {
      item.classList.toggle("is-done", index + 1 < step || step === 3);
      item.classList.toggle("is-current", index + 1 === step && step !== 3);
      if (index + 1 === step) item.setAttribute("aria-current", "step");
      else item.removeAttribute("aria-current");
    });
    if (step > 1) {
      art.style.setProperty("--ring", "100");
      art.classList.add("is-complete", "has-progress");
    }
  };
  stepObserver = new MutationObserver(syncStep);
  stepObserver.observe(form, { attributes: true, attributeFilter: ["data-form"] });
  syncStep();
  updateSignup(form, null);
}

function passwordStrength(password) {
  if (!password) return { level: 0, label: "" };
  if (password.length < 8) return { level: 1, label: `Too short: ${8 - password.length} more character${password.length === 7 ? "" : "s"}` };
  const score = 1 + (password.length >= 12) + (/[a-z]/.test(password) && /[A-Z]/.test(password)) + /\d/.test(password) + /[^A-Za-z0-9]/.test(password);
  const level = Math.min(4, score);
  return { level, label: ["", "Weak: add numbers, capitals or symbols", "Fair", "Good", "Strong"][level] };
}

function setHint(form, name, text, tone = "") {
  const hint = form.querySelector(`[data-hint="${name}"]`);
  if (!hint) return;
  hint.className = `ep-field-hint ${tone ? `is-${tone}` : ""}`;
  hint.innerHTML = text ? `${tone === "ok" ? icon("circle-check") : tone === "bad" ? icon("circle-x") : ""}<span>${escapeHtml(text)}</span>` : "";
}

function updateSignup(form, target, { blurred = false } = {}) {
  const site = form.closest(".ep-site");
  const art = site?.querySelector(".ep-art-signup");
  const role = form.querySelector('input[name="role"]:checked')?.value || "";
  const name = form.elements.name?.value.trim() || "";
  const email = form.elements.email;
  const password = form.elements.password?.value || "";
  const confirm = form.elements.confirmPassword?.value || "";

  // Role: highlight the matching tile on the left and show what the role gets in the picture.
  site?.querySelectorAll("[data-signup-pick]").forEach((tile) => {
    const active = tile.dataset.signupPick === role;
    tile.classList.toggle("is-active", active);
    tile.setAttribute("aria-pressed", String(active));
  });
  if (art && (!target || target.name === "role")) {
    const info = signupRoles[role];
    const panel = art.querySelector(".ep-art-role");
    const glyph = art.querySelector(".ep-art-glyph");
    art.classList.toggle("has-role", Boolean(info));
    glyph?.querySelector(":scope > .icon")?.replaceWith(document.createRange().createContextualFragment(icon(info?.iconName || "user-plus")));
    if (panel) {
      panel.innerHTML = info
        ? `<strong>${escapeHtml(info.title)}</strong><ul>${info.points.map((point) => `<li>${icon("circle-check")}<span>${escapeHtml(point)}</span></li>`).join("")}</ul>`
        : "";
    }
  }

  // Email check: a tick once it looks right; a nudge only after leaving the field.
  const emailValue = email?.value.trim() || "";
  const emailOk = Boolean(emailValue) && email.checkValidity() && /@[^@\s]+\.[^@\s]+$/.test(emailValue);
  if (!target || target.name === "email") {
    if (emailOk) setHint(form, "email", "Looks good", "ok");
    else if (emailValue && (blurred || form.dataset.emailTouched)) {
      form.dataset.emailTouched = "1";
      setHint(form, "email", "Enter an email like name@example.com", "bad");
    } else setHint(form, "email", "");
  }

  // Password strength bar and the match check.
  const strength = passwordStrength(password);
  const meter = form.querySelector("[data-strength]");
  if (meter) {
    meter.dataset.level = String(strength.level);
    meter.hidden = !password;
  }
  setHint(form, "password", strength.label, strength.level >= 3 ? "ok" : strength.level ? "warn" : "");
  const matches = Boolean(confirm) && confirm === password;
  if (!confirm) setHint(form, "confirm", "");
  else if (matches) setHint(form, "confirm", "Passwords match", "ok");
  else if (password.startsWith(confirm) && confirm.length < password.length) setHint(form, "confirm", "");
  else setHint(form, "confirm", "Passwords don't match yet", "bad");

  // The ring around the picture fills as each part is done.
  const parts = [Boolean(role), name.length >= 2, emailOk, password.length >= 8, matches && password.length >= 8];
  const done = parts.filter(Boolean).length;
  if (art && form.dataset.form === "signup") {
    art.style.setProperty("--ring", String(Math.round((done / parts.length) * 100)));
    art.classList.toggle("is-complete", done === parts.length);
    art.classList.toggle("has-progress", done > 0);
  }
}
