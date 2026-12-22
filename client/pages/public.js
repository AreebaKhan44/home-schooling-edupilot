import { enhancePublicPage } from "../components/public-motion.js";
import { icon, escapeHtml } from "../utils.js";
import {
  epIconBadge, epBadge, epSection, epWave, epInfoCard,
  epActionCard, epNotice, epEmptyState, epLoadingState, epArt,
} from "../components/ui-kit.js";
import { publicNavIcons, renderPublicHeader, renderPublicFooter } from "../components/site-shell.js";
import { currentApiUser } from "../session.js";

export function readPublicSiteState() {
  try {
    const saved = JSON.parse(sessionStorage.getItem("edupilotPublicSite") ?? "{}");
    return {
      content: saved.content && typeof saved.content === "object" ? saved.content : {},
      inquiries: Array.isArray(saved.inquiries) ? saved.inquiries : [],
    };
  } catch (error) {
    console.error("Unable to read public-site demo state.", error);
    return { content: {}, inquiries: [] };
  }
}

export function writePublicSiteState(state) {
  sessionStorage.setItem("edupilotPublicSite", JSON.stringify(state));
}

export const editablePublicPageRoutes = ["public-about", "public-pricing", "public-contact"];
export let publicPageContentCache = {};
let publicPageContentLoadedAt = 0;
let publicPageContentLoadPromise = null;
export let publicPageContentError = "";
let publicPlanOffersCache = [];

export function markPublicPageContentFresh() {
  publicPageContentLoadedAt = Date.now();
}

export const publicPageData = {
  "public-about": {
    eyebrow: "ABOUT EDUPILOT",
    title: "A learning journey built around each learner.",
    intro: "EduPilot brings structured learning, family support, and educator guidance together in one place.",
    cards: [
      ["Learner-first", "Clear next steps, practice, and reflection in a welcoming learning space."],
      ["Family-connected", "A unified view of Academy and Home School learning for parents and guardians."],
      ["People-supported", "Teacher and tutor workspaces designed to keep human review and support visible."],
    ],
  },
  "public-programs": {
    eyebrow: "PROGRAMS",
    title: "Published courses and learning resources.",
    intro: "This list is loaded from EduPilot's public course catalog. Courses appear only after an administrator explicitly lists them; a listing does not certify curriculum alignment.",
    cards: [
      ["How a course appears here", "A tenant administrator publishes a course and explicitly enables public listing before it shows on this page.", "How it works"],
      ["Don't see what you need?", "Ask about a specific board, grade, or subject and EduPilot's team can follow up.", "Ask us"],
    ],
  },
  "public-curriculum": {
    eyebrow: "CURRICULUM",
    title: "Boards and curriculum pathways used in Karachi.",
    intro: "A sourced directory of local examination boards and curriculum pathways. Board affiliation and school offerings vary; this is not a complete school-by-school registry.",
    cards: [
      ["Sourced, not invented", "Every reference on this page links to its official board or curriculum source so you can verify it directly.", "Sourced"],
      ["Always confirm with the school", "A school's current board affiliation, grade coverage, and exam provider should be confirmed with that school directly.", "Verify"],
    ],
  },
  "public-pricing": {
    eyebrow: "PLANS",
    title: "Choose the kind of learning support you need.",
    intro: "Review the optional monthly plans. Every feature works without an active plan, and plan payments are not available at the moment.",
    cards: [
      ["No plan required", "Create a family account and use courses, live classes, and the family planner without paying.", "Included"],
      ["Plan details", "Prices and features are set by the academy and shown here for reference.", "Monthly"],
    ],
  },
  "public-contact": {
    eyebrow: "CONTACT",
    title: "Tell us what you would like to explore.",
    intro: "Send EduPilot a message about programs, curriculum, family learning, or educator workspaces. Inquiries are saved for administrator review.",
    cards: [],
  },
};

const publicPlanFaq = [
  ["Do I need a plan to use EduPilot?", "No. Course access, guided practice, live classes, and the family planner all work without an active plan. A plan funds optional extras and is never required for the core learning features."],
  ["How much do plans cost?", "Each plan shows its monthly price above. Plans do not renew automatically, and there is no recurring card charge."],
  ["Can I pay for a plan now?", "Not at the moment. Plan payments are not available on EduPilot, and you do not need one to create an account or start learning."],
  ["Can I get a refund?", "Parents can submit a refund request against their own paid invoice from Invoice History. Finance staff review and record a decision; this records a refund decision, not an automatic payment reversal."],
];

export function renderPortalChoices() {
  return epSection("Choose Your Portal", "grid", `<div class="ep-grid ep-portal-grid">
    <article class="ep-card ep-feature-card"><div>${epIconBadge("star", "orange")}<div><h3>New to EduPilot?</h3><p>Set up one family account for you and your learners.</p></div></div><a class="ep-button ep-button-outline" href="#signup">Create family account ${icon("arrow")}</a></article>
    ${epActionCard({ title: "Student", text: "Lessons, practice and live classes", iconName: "graduation-cap", tone: "blue", href: "#student-login", linkLabel: "Student sign in" })}
    ${epActionCard({ title: "Parent", text: "Progress, planning and billing", iconName: "people", tone: "teal", href: "#parent-login", linkLabel: "Parent sign in" })}
    ${epActionCard({ title: "Teacher & tutor", text: "Classes, marking and rosters", iconName: "presentation", tone: "purple", href: "#educator-login", linkLabel: "Educator sign in" })}
    ${epActionCard({ title: "Administrator", text: "Academy and system tools", iconName: "shield", tone: "green", href: "#admin-login", linkLabel: "Admin sign in" })}
  </div>`);
}

const publicExploreCards = {
  "public-programs": { title: "Programs", text: "See published courses", iconName: "book-open", tone: "blue", linkLabel: "View programs" },
  "public-curriculum": { title: "Curriculum", text: "Boards and pathways in Karachi", iconName: "layers", tone: "teal", linkLabel: "View boards" },
  "public-pricing": { title: "Choose Your Plan", text: "Optional monthly support", iconName: "crown-line", tone: "orange", linkLabel: "View plans" },
  "public-contact": { title: "Contact Us", text: "Ask the EduPilot team", iconName: "headset", tone: "purple", linkLabel: "Get support" },
  "public-about": { title: "About EduPilot", text: "How we support learners", iconName: "info", tone: "blue", linkLabel: "Learn more" },
};

export function renderPublicExplore(routes) {
  return epSection("Explore EduPilot", "globe", `<div class="ep-grid ep-grid-3">${routes.map((target) =>
    epActionCard({ ...publicExploreCards[target], href: `#${target}` })).join("")}</div>`);
}

export function renderPublicHome() {
  return `<div class="ep-site">
    ${renderPublicHeader("splash")}
    <main class="ep-main">
      <section class="ep-hero ep-hero-home">
        <div class="ep-hero-copy">
          ${epBadge("Your personal learning companion", "blue", "sparkles")}
          <h1>Learning that moves <span>you forward.</span></h1>
          <p>Explore original learning resources and published courses. Curriculum references are sourced, and course alignment is shown only when reviewed.</p>
          <div class="ep-actions"><a class="ep-button ep-button-primary" href="#login">Sign in ${icon("arrow")}</a><a class="ep-button ep-button-secondary" href="#signup">Create family account</a><a class="ep-button ep-button-ghost" href="#admin-signup">Join as admin</a></div>
        </div>
        <div class="ep-hero-visual">
          <article class="ep-card ep-course-card">
            ${epArt()}
            <div class="ep-course-copy">
              <div class="ep-badges" data-public-home-catalog aria-live="polite">${epBadge("Learning resources")}</div>
              <h2 data-public-home-course>Loading learning resources…</h2>
              <p data-public-home-meta>Only explicitly listed, published courses appear here.</p>
              <a class="ep-button ep-button-primary" data-public-home-link href="#public-programs">Explore ${icon("arrow")}</a>
            </div>
          </article>
          <div class="ep-hero-notes">
            ${epActionCard({ title: "Published courses", text: "Browse courses listed by EduPilot", iconName: "check", tone: "green", href: "#public-programs", linkLabel: "View programs" })}
            ${epActionCard({ title: "Sourced curriculum", text: "Course alignment is not implied", iconName: "layers", tone: "purple", href: "#public-curriculum", linkLabel: "Check sources" })}
          </div>
        </div>
      </section>
      ${epSection("Courses & Learning", "book-open", `<div class="ep-grid ep-grid-4">
        ${epInfoCard({ title: "Structured courses", text: "Chapters with clear objectives, guided practice, and teacher-reviewed evidence.", iconName: "graduation-cap", tone: "blue" })}
        ${epInfoCard({ title: "AI tutor", text: "Stays anchored to the lesson, with explanations traceable to their source.", iconName: "sparkles", tone: "purple" })}
        ${epInfoCard({ title: "Live classes", text: "Video classrooms with shared whiteboards, notes, and recorded attendance.", iconName: "video", tone: "orange" })}
        ${epInfoCard({ title: "Family collaboration", text: "Verified progress, reviewed marks, and billing in one parent portal.", iconName: "people", tone: "green" })}
      </div>`)}
      ${epSection("Plans", "crown-line", `${renderPlanOffers(publicPlanOffersCache)}<p class="ep-plan-home-note">${icon("info")} Plans are optional. Core learning features never require an active plan. <a href="#public-pricing">Compare all plans ${icon("arrow")}</a></p>`)}
      ${renderPortalChoices()}
      ${renderPublicExplore(["public-pricing", "public-contact", "public-about"])}
    </main>
    ${renderPublicFooter("splash")}
  </div>`;
}

export function renderPlanOffers(offers) {
  if (!offers.length) {
    return publicPageContentError
      ? epEmptyState({ title: "Plans are temporarily unavailable", text: publicPageContentError })
      : epLoadingState("Loading plans…");
  }
  const styles = [["book-open", "blue"], ["video", "purple"], ["people", "teal"], ["star", "orange"]];
  const isParent = currentApiUser()?.role === "parent";
  return `<div class="ep-grid ep-grid-3">${offers.map((offer, index) => {
    const [iconName, tone] = styles[index % styles.length];
    const onSale = offer.saleAmountPaisa != null && offer.effectiveAmountPaisa < offer.amountPaisa;
    const priceMarkup = onSale
      ? `<p class="ep-price">${escapeHtml(formatPublicPlanPrice(offer.effectiveAmountPaisa, offer.currency))}<span> / month</span> <s>${escapeHtml(formatPublicPlanPrice(offer.amountPaisa, offer.currency))}</s> ${epBadge("Sale", "orange")}</p>`
      : `<p class="ep-price">${escapeHtml(formatPublicPlanPrice(offer.amountPaisa, offer.currency))}<span> / month</span></p>`;
    return `<article class="ep-card ep-card-wave ep-plan-card ep-tone-${tone}">
      <div class="ep-card-top">${epIconBadge(iconName, tone)}${epBadge("Monthly", tone)}</div>
      <h3>${escapeHtml(offer.name)}</h3>
      ${priceMarkup}
      <p>${escapeHtml(offer.description)}</p>
      ${offer.features.length ? `<ul class="ep-plan-features">${offer.features.map((feature) => `<li>${icon("circle-check")}${escapeHtml(feature)}</li>`).join("")}</ul>` : ""}
      ${isParent ? "" : `<a class="ep-button ep-button-primary" href="#signup">Create family account ${icon("arrow")}</a>`}
      ${epWave()}
    </article>`;
  }).join("")}</div>
  ${epNotice("Plans are optional", "Plan payments are not available at the moment. Every feature works without an active plan.", { iconName: "credit" })}`;
}

export function renderPlanComparisonTable(offers) {
  if (!offers.length) return "";
  return epSection("Compare Plans", "chart", `<div class="ep-card">
    <div class="ep-table-wrap" tabindex="0" role="region" aria-label="Plan comparison table">
      <table class="ep-table">
        <thead><tr><th scope="col">Plan</th><th scope="col">Per month</th><th scope="col">What it funds</th></tr></thead>
        <tbody>${offers.map((offer) => `<tr><th scope="row">${escapeHtml(offer.name)}</th><td><strong>${escapeHtml(formatPublicPlanPrice(offer.effectiveAmountPaisa, offer.currency))}</strong></td><td>${escapeHtml(offer.description)}</td></tr>`).join("")}</tbody>
      </table>
    </div>
    <p class="ep-caption">No plan renews automatically. Course access, guided practice, live classes, and the family planner are available to every signed-in account regardless of plan.</p>
  </div>`);
}

export function renderPlanFaq() {
  return epSection("Frequently Asked Questions", "help", `<div class="ep-card ep-accordion">
    ${publicPlanFaq.map(([question, answer]) => `<details><summary>${escapeHtml(question)}${icon("chevron")}</summary><p>${escapeHtml(answer)}</p></details>`).join("")}
  </div>`);
}

export function renderPublicContact() {
  return `<div class="ep-split">
    ${epSection("Send an Inquiry", "mail", `<form class="ep-card ep-form" data-form="public-contact">
      <div class="ep-fields">
        <label><span>Your name</span><input name="name" maxlength="80" autocomplete="name" required></label>
        <label><span>Email address</span><input name="email" type="email" maxlength="254" autocomplete="email" required></label>
        <label class="ep-field-wide"><span>Topic</span><select name="topic" required><option value="">Choose a topic</option><option>Programs</option><option>Curriculum</option><option>Family learning</option><option>Educator workspace</option></select></label>
        <label class="ep-field-wide"><span>Message</span><textarea name="message" rows="5" maxlength="500" required></textarea></label>
      </div>
      <button class="ep-button ep-button-primary" type="submit">Send inquiry ${icon("arrow")}</button>
      <p class="mock-feedback" role="status" aria-live="polite"></p>
    </form>`)}
    ${epSection("Helpful Links", "info", `<div class="ep-stack">
      ${epNotice("Where your message goes", "Inquiries are saved to the administrator inbox, and forwarded by email when email delivery is configured.", { iconName: "mail" })}
      ${["public-programs", "public-curriculum", "public-pricing"].map((target) => epActionCard({ ...publicExploreCards[target], href: `#${target}` })).join("")}
    </div>`)}
  </div>`;
}

const publicPageDesign = {
  "public-about": { art: "house", label: "What We Value", labelIcon: "star", cards: [["user-round", "blue"], ["people", "teal"], ["graduation-cap", "purple"]] },
  "public-programs": { art: "", label: "How Programs Work", labelIcon: "info", cards: [["clipboard-check", "blue"], ["headset", "purple"]] },
  "public-curriculum": { art: "layers", label: "Good To Know", labelIcon: "shield", cards: [["circle-check", "green"], ["house", "orange"]] },
  "public-pricing": { art: "crown-line", label: "How Plans Work", labelIcon: "info", cards: [["credit", "teal"], ["circle-check", "green"]] },
  "public-contact": { art: "headset", label: "More Information", labelIcon: "info", cards: [["message", "blue"], ["people", "teal"]] },
};

export function renderPublicPage(route, catalog = null, catalogError = "") {
  const page = publicPageData[route];
  if (!page) return null;
  const design = publicPageDesign[route];
  const liveCatalogPage = ["public-programs", "public-curriculum"].includes(route);
  const content = liveCatalogPage ? {} : (publicPageContentCache[route] ?? {});
  const pageCards = Array.isArray(content.cards)
    ? content.cards.filter((card) => Array.isArray(card) && card.length >= 2)
    : page.cards;
  const infoSection = pageCards.length ? epSection(design.label, design.labelIcon,
    `<div class="ep-grid ${pageCards.length % 3 === 0 ? "ep-grid-3" : "ep-grid-2"}">${pageCards.map(([title, text, note = ""], index) => {
      const [iconName, tone] = design.cards[index % design.cards.length];
      return epInfoCard({ title, text, note, iconName, tone });
    }).join("")}</div>`) : "";
  const body = {
    "public-about": () => `${infoSection}${renderPortalChoices()}${renderPublicExplore(["public-programs", "public-curriculum", "public-contact"])}`,
    "public-programs": () => `${renderPublicPrograms(catalog, catalogError)}${infoSection}`,
    "public-curriculum": () => `${renderPublicCurricula(catalog, catalogError)}${infoSection}`,
    "public-pricing": () => `${epSection("Plans", "crown-line", renderPlanOffers(publicPlanOffersCache))}${infoSection}<div class="ep-split">${renderPlanComparisonTable(publicPlanOffersCache)}${renderPlanFaq()}</div>`,
    "public-contact": () => `${renderPublicContact()}${infoSection}`,
  }[route]();
  const contentError = publicPageContentError && !liveCatalogPage
    ? epNotice("Page content could not be refreshed", `${escapeHtml(publicPageContentError)} <button class="ep-text-button" type="button" data-action="reload-public-page-content">Try again</button>`, { iconName: "warning", tone: "orange" })
    : "";
  const [secondaryLabel, secondaryRoute] = route === "public-programs"
    ? ["View curriculum", "public-curriculum"] : ["View programs", "public-programs"];
  return `<div class="ep-site">
    ${renderPublicHeader(route)}
    <main class="ep-main">
      <section class="ep-hero ep-hero-page">
        <div class="ep-hero-copy">
          ${epBadge(page.eyebrow, "blue", publicNavIcons[route])}
          <h1>${escapeHtml(content.title || page.title)}</h1>
          <p>${escapeHtml(content.intro || page.intro)}</p>
          <div class="ep-actions"><a class="ep-button ep-button-primary" href="#signup">Get started ${icon("arrow")}</a><a class="ep-button ep-button-secondary" href="#${secondaryRoute}">${secondaryLabel}</a></div>
        </div>
        ${epArt(design.art)}
      </section>
      ${contentError}
      ${body}
    </main>
    ${renderPublicFooter(route)}
  </div>`;
}

const invoiceStatuses = {
  paid_manual: ["Paid", "status-complete"],
  pending_manual: ["Pending", "status-progress"],
};

export function formatInvoiceStatus(status) {
  return invoiceStatuses[status]?.[0] ?? String(status).replaceAll("_", " ").replace(/^\w/, (char) => char.toUpperCase());
}

export function invoiceStatusClass(status) {
  return invoiceStatuses[status]?.[1] ?? "status-locked";
}

export function formatPublicPlanPrice(amountPaisa, currency = "PKR") {
  const amount = Number(amountPaisa);
  if (!Number.isFinite(amount) || amount < 0) return `${currency} —`;
  return `${currency} ${(amount / 100).toLocaleString("en-PK", { maximumFractionDigits: 2 })}`;
}

export async function loadPublicPageContent(route, force = false) {
  const cacheFresh = publicPageContentLoadedAt && Date.now() - publicPageContentLoadedAt < 30000;
  if (!force && cacheFresh) return;
  if (publicPageContentLoadPromise) return publicPageContentLoadPromise;
  publicPageContentLoadPromise = window.edupilotApi.request("/api/public/site-content")
    .then(({ pages, planOffers }) => {
      publicPageContentCache = pages && typeof pages === "object" ? pages : {};
      publicPlanOffersCache = Array.isArray(planOffers) ? planOffers : [];
      publicPageContentError = "";
    })
    .catch((error) => {
      publicPageContentError = error.message;
      console.error("Unable to load public page content.", error);
    })
    .finally(() => {
      publicPageContentLoadedAt = Date.now();
      publicPageContentLoadPromise = null;
      if ([...editablePublicPageRoutes, "splash"].includes(window.location.hash.slice(1))) window.render();
    });
  return publicPageContentLoadPromise;
}

function renderPublicPrograms(catalog, catalogError) {
  const retry = '<button class="ep-button ep-button-secondary" type="button" data-action="reload-public-catalog">Try again</button>';
  const section = (content) => epSection("Course Catalog", "book-open", content);
  if (catalogError) return section(epEmptyState({ title: "Public catalog unavailable", text: catalogError, action: retry }));
  if (!catalog) return section(epLoadingState("Loading published courses…"));
  const courses = Array.isArray(catalog.courses) ? catalog.courses : [];
  if (!courses.length) {
    return section(epEmptyState({
      title: "No public courses listed yet",
      text: "Published courses will appear here after an administrator chooses to list them publicly.",
      action: `<a class="ep-button ep-button-primary" href="#public-contact">Ask about programs ${icon("arrow")}</a>`,
    }));
  }
  const options = (key) => [...new Set(courses.map((course) => String(course[key] || "").trim()).filter(Boolean))].sort()
    .map((value) => `<option value="${escapeHtml(value)}">${escapeHtml(value)}</option>`).join("");
  return section(`
    <form class="ep-card ep-filters" data-course-filters>
      <label><span>Search programs</span><input type="search" name="query" placeholder="Search courses and subjects" autocomplete="off"></label>
      <label><span>Grade</span><select name="grade"><option value="">All grades</option>${options("grade")}</select></label>
      <label><span>Subject</span><select name="subject"><option value="">All subjects</option>${options("subject")}</select></label>
      <p class="course-filter-feedback" role="status" aria-live="polite"></p>
    </form>
    <div class="ep-grid ep-grid-2">${courses.map((course) => `
      <article class="ep-card ep-course-card course-card-option" data-course-grade="${escapeHtml(course.grade || "")}" data-course-subject="${escapeHtml(course.subject || "")}" data-course-board="" data-course-language="">
        ${epArt()}
        <div class="ep-course-copy">
          <div class="ep-badges">${epBadge(`${course.subject} · ${course.grade}`)}${epBadge("Published", "green", "circle-check")}</div>
          <h3>${escapeHtml(course.title)}</h3>
          <p>${escapeHtml(course.description || "No course description has been provided.")}</p>
          <p class="ep-caption">${escapeHtml(course.curriculum)} · Alignment: ${escapeHtml(String(course.alignment_status).replaceAll("_", " "))}</p>
          <a class="ep-button ep-button-primary" href="#signup">Create an account to explore ${icon("arrow")}</a>
        </div>
      </article>`).join("")}</div>`);
}

function renderPublicCurricula(catalog, catalogError) {
  const section = (content) => epSection("Boards & Pathways", "layers", content);
  if (catalogError) {
    return section(epEmptyState({
      title: "Curriculum directory unavailable",
      text: catalogError,
      action: '<button class="ep-button ep-button-secondary" type="button" data-action="reload-public-catalog">Try again</button>',
    }));
  }
  if (!catalog) return section(epLoadingState("Loading curriculum references…"));
  const curricula = Array.isArray(catalog.curricula) ? catalog.curricula : [];
  if (!curricula.length) return section(epEmptyState({ title: "No curriculum references are available", text: "Please try again later." }));
  const styleFor = (category) => {
    if (/examination|exam/i.test(category)) return ["clipboard-check", "purple"];
    if (/textbook/i.test(category)) return ["book-open", "orange"];
    if (/\bnational/i.test(category)) return ["award", "green"];
    if (/international|cambridge|baccalaureate/i.test(category)) return ["globe", "blue"];
    return ["layers", "teal"];
  };
  const sourceLink = (url, label) => `<a href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(label)} ↗</a>`;
  return section(`<div class="ep-grid ep-grid-3">${curricula.map((item) => {
    const [iconName, tone] = styleFor(String(item.category));
    return `<article class="ep-card ep-reference-card ep-tone-${tone}">
      <div class="ep-reference-head">${epIconBadge(iconName, tone)}<div>${epBadge(item.category, tone)}<h3>${escapeHtml(item.name)}</h3></div></div>
      <p class="ep-reference-org">${escapeHtml(item.organization)}</p>
      <p>${escapeHtml(item.coverage)}</p>
      <p>${escapeHtml(item.description)}</p>
      <div class="ep-reference-links">${sourceLink(item.source_url, item.source_label)}${item.local_evidence_url ? sourceLink(item.local_evidence_url, item.local_evidence_label) : ""}<small>Reference checked ${escapeHtml(String(item.verified_on).slice(0, 10))}</small></div>
    </article>`;
  }).join("")}</div>
  ${epNotice("Confirm with the school and board", "There is no single public registry that establishes every current Karachi school affiliation. Ask each school which board and pathway it uses for the learner's grade, and verify current affiliation directly with that authority.", { iconName: "shield", tone: "green" })}`);
}

export async function loadPublicCatalogPage(route) {
  try {
    const catalog = await window.edupilotApi.request("/api/public/catalog");
    if (window.location.hash.slice(1) === route) {
      document.querySelector("#app").innerHTML = renderPublicPage(route, catalog); enhancePublicPage(route);
    }
  } catch (error) {
    if (window.location.hash.slice(1) === route) {
      document.querySelector("#app").innerHTML = renderPublicPage(route, null, error.message); enhancePublicPage(route);
    }
  }
}

export async function loadPublicHomeCatalog() {
  const update = ({ badges, title, meta, href }) => {
    if ((window.location.hash.slice(1) || "splash") !== "splash") return;
    const badgeRow = document.querySelector("[data-public-home-catalog]");
    const courseTitle = document.querySelector("[data-public-home-course]");
    const courseMeta = document.querySelector("[data-public-home-meta]");
    const courseLink = document.querySelector("[data-public-home-link]");
    if (!badgeRow || !courseTitle || !courseMeta || !courseLink) return;
    badgeRow.innerHTML = badges;
    courseTitle.textContent = title;
    courseMeta.textContent = meta;
    courseLink.setAttribute("href", href);
  };
  try {
    const catalog = await window.edupilotApi.request("/api/public/catalog");
    const courses = Array.isArray(catalog.courses) ? catalog.courses : [];
    const curricula = Array.isArray(catalog.curricula) ? catalog.curricula : [];
    if (courses.length) {
      const [course] = courses;
      update({
        badges: `${epBadge(`${course.subject} · ${course.grade}`)}${epBadge("Published", "green", "circle-check")}`,
        title: course.title,
        meta: course.description || `${courses.length} published course${courses.length === 1 ? "" : "s"} available.`,
        href: "#public-programs",
      });
      return;
    }
    update({
      badges: `${epBadge("Curriculum directory")}${curricula.length ? epBadge("Sourced", "green", "circle-check") : ""}`,
      title: "Find the right board and pathway",
      meta: curricula.length
        ? `Compare ${curricula.length} curriculum and examination references used in Karachi, each linked to its source.`
        : "Curriculum and examination references used in Karachi, each linked to its source.",
      href: "#public-curriculum",
    });
  } catch (error) {
    console.error("Unable to load the public home catalog.", error);
    update({
      badges: epBadge("Catalog unavailable", "orange", "warning"),
      title: "Courses could not be loaded",
      meta: "Open the programs page to try again.",
      href: "#public-programs",
    });
  }
}
