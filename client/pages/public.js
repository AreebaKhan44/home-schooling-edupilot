import { enhancePublicPage } from "../components/public-motion.js";
import { icon, escapeHtml } from "../utils.js";
import { epBadge, epNotice, epEmptyState, epLoadingState } from "../components/ui-kit.js";
import {
  psBand, psButton, psCard, psFeature, psFrame, psHelpCard, psKicker, psLink, psLinkCard, psPhone,
  psQuestions, psSection, psSteps, psTicks, psTile,
} from "../components/public-kit.js";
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

// During the pilot nobody pays: plans are shown as free, here and on the parent's Plans screen.
// Set this to false when plans get a price; the prices set by the admins are then shown again.
export const pilotPhase = true;

export const editablePublicPageRoutes = ["public-about", "public-pricing", "public-contact"];
export let publicPageContentCache = {};
let publicPageContentLoadedAt = 0;
let publicPageContentLoadPromise = null;
export let publicPageContentError = "";
let publicPlanOffersCache = [];
let publicPlanOffersLoaded = false;
let publicCatalogCache = null;

export function markPublicPageContentFresh() {
  publicPageContentLoadedAt = Date.now();
}

// The words of each page. Admins can replace the title, intro and cards of the editable pages.
export const publicPageData = {
  "public-about": {
    eyebrow: "About EduPilot",
    title: "A learning journey built around each learner.",
    intro: "EduPilot brings structured learning, family support, and educator guidance together in one place.",
    cards: [
      ["Learner-first", "Clear next steps, practice, and reflection in a welcoming learning space."],
      ["Family-connected", "A unified view of Academy and Home School learning for parents and guardians."],
      ["People-supported", "Teacher and tutor workspaces designed to keep human review and support visible."],
    ],
  },
  "public-programs": {
    eyebrow: "Programs",
    title: "Find the right subjects for your child's class.",
    intro: "Choose a board and a class to see its subjects, then decide who teaches them: you, a teacher, or both.",
    cards: [],
  },
  "public-curriculum": {
    eyebrow: "Curriculum",
    title: "Boards and curriculum pathways.",
    intro: "A sourced directory of local examination boards and curriculum pathways. Board affiliation and school offerings vary; this is not a complete school-by-school registry.",
    cards: [],
  },
  "public-pricing": {
    eyebrow: "Plans",
    title: "Choose the kind of learning support you need.",
    intro: pilotPhase
      ? "EduPilot is in its pilot phase, so every plan is free. See what each one covers; there is nothing to pay."
      : "Review the optional monthly plans. Every feature works without an active plan, and plan payments are not available at the moment.",
    cards: [
      ["No plan required", "Create a family account and use courses, live classes, and the family planner without paying.", "Included"],
      pilotPhase
        ? ["Help us improve", "We are trying EduPilot with families and teachers first. Tell us what works well and what should be better.", "Pilot"]
        : ["Plan details", "Prices and features are set by the academy and shown here for reference.", "Monthly"],
    ],
  },
  "public-contact": {
    eyebrow: "Contact",
    title: "Tell us what you would like to explore.",
    intro: "Send EduPilot a message about programs, curriculum, family learning, or educator workspaces. Inquiries are saved for administrator review.",
    cards: [],
  },
};

const publicPlanFaq = pilotPhase ? [
  ["Is EduPilot free?", "Yes. EduPilot is in its pilot phase and we do not charge anyone. Every plan is free right now."],
  ["Do I need a plan to use EduPilot?", "No. Course access, guided practice, live classes, and the family planner all work without a plan."],
  ["Do I need a bank card?", "No. We do not ask for any payment details."],
  ["Will I be charged later without knowing?", "No. EduPilot has no automatic payments, so nothing is ever charged by itself."],
] : [
  ["Do I need a plan to use EduPilot?", "No. Course access, guided practice, live classes, and the family planner all work without an active plan. A plan funds optional extras and is never required for the core learning features."],
  ["How much do plans cost?", "Each plan shows its monthly price above. Plans do not renew automatically, and there is no recurring card charge."],
  ["Can I pay for a plan now?", "Not at the moment. Plan payments are not available on EduPilot, and you do not need one to create an account or start learning."],
  ["Can I get a refund?", "Parents can submit a refund request against their own paid invoice from Invoice History. Finance staff review and record a decision; this records a refund decision, not an automatic payment reversal."],
];

const homeFaq = [
  publicPlanFaq[0],
  ["Can I add more than one child?", "Yes. Add each child to the same family account and switch between them."],
  ["Which boards and curricula can I look up?", "The curriculum page lists national, provincial and international pathways, each linked to its official source."],
  ["Can other people see my child's activity?", "Only the child's own parent can open the Student activity page."],
];

const isParent = () => currentApiUser()?.role === "parent";

/* ---------- Home ---------- */

const portals = [
  { key: "parent", tab: "Parent", iconName: "people", tone: "teal", screen: "parent", label: "Student activity", alt: "Parent portal: Student activity", title: "See what your child did, day by day", text: "Progress, planning and billing", href: "#parent-login", linkLabel: "Parent sign in" },
  { key: "student", tab: "Student", iconName: "graduation-cap", tone: "blue", screen: "student", label: "My week", alt: "Student portal: My week", title: "One page for the whole week", text: "Lessons, practice and live classes", href: "#student-login", linkLabel: "Student sign in" },
  { key: "teacher", tab: "Teacher", iconName: "presentation", tone: "purple", screen: "teacher", label: "Teacher dashboard", alt: "Teacher portal: Teacher dashboard", title: "Everything waiting for the teacher", text: "Classes, marking and rosters", href: "#educator-login", linkLabel: "Educator sign in" },
  { key: "admin", tab: "Administrator", iconName: "shield", tone: "green", screen: "admin", label: "Curriculum library", alt: "Admin portal: Curriculum library", title: "The curriculum, class by class", text: "Academy and system tools", href: "#admin-login", linkLabel: "Admin sign in" },
];

function renderPortalPreview() {
  return `<section class="ps-section ps-preview-section"><div class="ps-preview">
    <header class="ps-head ps-rise">${psKicker("Portal preview", "grid")}<h2>See each portal before you sign up</h2><p>Choose who you are. The screen below changes to show that portal.</p></header>
    <fieldset class="ps-tabs"><legend>Choose a portal</legend>${portals.map(({ key, tab, iconName }, index) =>
      `<label><input type="radio" name="portal-preview" value="${key}" ${index ? "" : "checked"}><span>${icon(iconName)}${tab}</span></label>`).join("")}</fieldset>
    ${portals.map(({ key, screen, label, alt, title, text, href, linkLabel }) => `<div class="ps-panel" data-portal="${key}">
      ${psFrame(screen, label, alt, { sizes: "(max-width: 1240px) 92vw, 1100px" })}
      <div class="ps-panel-foot"><div><strong>${title}</strong><span>${text}</span></div><a class="ep-button ep-button-white" href="${href}">${linkLabel} ${icon("arrow")}</a></div>
    </div>`).join("")}
  </div></section>`;
}

const questionHelp = () => psHelpCard("Still have a question?", "An administrator reviews each inquiry.", "Ask the EduPilot team", "#public-contact");

export function renderPublicHome() {
  const facts = [
    pilotPhase
      ? ["circle-check", "green", "Free during the pilot", "Nothing to pay, no bank card"]
      : ["circle-check", "green", "No plan required", "Every feature works without paying"],
    ["layers", "purple", "Sourced curriculum", "Each board links to its own site"],
    ["video", "orange", "Live classes", "Whiteboard, notes and attendance"],
    ["people", "teal", "One family account", "Add each child to the same account"],
  ];
  return `<div class="ep-site ps-site">
    ${renderPublicHeader("splash")}
    <main class="ep-main ps-main">
      <section class="ps-hero ps-hero-home"><div class="ps-wrap">
        <div class="ps-hero-copy">
          ${psKicker("Your personal learning companion", "sparkles")}
          <h1>Learning that moves <span>you forward.</span></h1>
          <p>Courses, live classes and an AI tutor for your child, with one parent portal to see how it is going.</p>
          <div class="ep-actions">${psButton("Create family account", "#signup")}<a class="ep-button ep-button-secondary" href="#login">Sign in</a><a class="ps-link" href="#admin-signup">Join as admin ${icon("arrow")}</a></div>
        </div>
        <div class="ps-hero-visual">
          ${psFrame("student", "My week", "Student portal: My week", { sizes: "(max-width: 1000px) 92vw, 720px", first: true })}
          ${psPhone("phone", "Student activity on a parent's phone", { sizes: "190px", first: true })}
          <span class="ps-float ps-float-one ep-tone-purple" aria-hidden="true">${psTile("target", "purple")}<span><strong>Quiz finished</strong><small>8 out of 10</small></span></span>
          <span class="ps-float ps-float-two ep-tone-green" aria-hidden="true">${psTile("circle-check", "green")}<span><strong>Homework marked</strong><small>18 out of 20</small></span></span>
        </div>
      </div>
      <div class="ps-wrap"><ul class="ps-facts">${facts.map(([iconName, tone, title, text]) => `<li>${psTile(iconName, tone)}<span><strong>${title}</strong><small>${text}</small></span></li>`).join("")}</ul></div></section>
      ${renderPortalPreview()}
      <section class="ps-section"><div class="ps-wrap ps-features">
        ${psFeature({
          kicker: "For parents", tone: "teal", stage: "is-phone",
          title: "Know how the day went, without asking twice",
          text: "Student activity lists each lesson, quiz and piece of homework from the last 12 months.",
          points: ["Filter by date, type or subject", "Get an alert when your child has been quiet", "Only a child's own parent can open it"],
          linkLabel: "How we support learners", href: "#public-about",
          visual: psPhone("phone", "Student activity on a parent's phone"),
        })}
        ${psFeature({
          kicker: "For learners", tone: "blue", flip: true,
          title: "Lessons in order, with clear progress",
          text: "A course shows what is finished, what comes next and how long each lesson takes.",
          points: ["Short lessons with practice", "Progress saved after every lesson", "An AI tutor that stays on the lesson"],
          linkLabel: "View programs", href: "#public-programs",
          visual: psFrame("course", "Course overview", "A course with its lessons and progress"),
        })}
        ${psFeature({
          kicker: "For teachers and home schoolers", tone: "purple",
          title: "A clear plan for every week",
          text: "Put lessons on the days that suit you, then mark each one as you teach it.",
          points: ["Plan by day, class and subject", "Move a lesson when a day changes", "Start from a sample plan"],
          linkLabel: "View curriculum", href: "#public-curriculum",
          visual: psFrame("plans", "Lesson plans", "Lesson plans for one week"),
        })}
      </div></section>
      ${psSection(`<div class="ps-bento">
        ${psCard({ title: "A teacher reads the work", text: "Written work gets a mark and a note. Parents see the marks after review.", iconName: "clipboard-check", tone: "orange", className: "is-wide", visual: psFrame("review", "Rubric review", "A teacher marking homework", { sizes: "(max-width: 900px) 92vw, 460px" }) })}
        ${psCard({ title: "AI tutor", text: "Stays anchored to the lesson, with explanations traceable to their source.", iconName: "sparkles", tone: "purple" })}
        ${psCard({ title: "Live classes", text: "Video classrooms with shared whiteboards, notes, and recorded attendance.", iconName: "video", tone: "blue" })}
        ${psCard({ title: "Find a teacher", text: "Look through approved teachers and tutors, then send a request.", iconName: "search", tone: "teal" })}
        ${psCard({ title: "Messages and groups", text: "Talk to teachers and other families, one to one or in a community.", iconName: "message", tone: "green" })}
        ${psCard({ title: "My materials", text: "Keep worksheets and files in one place and share them with a teacher.", iconName: "folder-open", tone: "teal" })}
        ${psCard({ title: "Curriculum library", text: "Boards, classes, subjects, books and chapters in one place, ready for lesson plans.", iconName: "layers", tone: "blue", className: "is-wide", visual: psFrame("admin", "Curriculum library", "Admin portal: Curriculum library", { sizes: "(max-width: 900px) 92vw, 460px" }) })}
      </div>`, { kicker: "What is inside", iconName: "layers", title: "More tools for your home school" })}
      ${psSection(`<div data-public-home-courses aria-live="polite">${renderHomeCourses(publicCatalogCache)}</div>`, { kicker: "Courses & Learning", iconName: "book-open", title: "Published courses", text: "Only explicitly listed, published courses appear here." })}
      ${psSection(`<div data-public-plans>${renderPlanOffers(publicPlanOffersCache)}</div><p class="ps-more">${psLink("Compare all plans", "#public-pricing")}</p>`, { kicker: "Plans", iconName: "crown-line", title: "Choose Your Plan", text: pilotPhase ? "EduPilot is in its pilot phase, so every plan is free." : "" })}
      ${psSection(psSteps([
        ["user-round", "Create a family account", "One account for you and all your children. You confirm your email address."],
        ["people", "Add your child", "Type the details, or import them from a school form and check them."],
        ["play-circle", "Start learning", "Open a course, join a live class, or teach the lesson yourself."],
      ]), { kicker: "How it works", iconName: "workflow", title: "Start in three steps" })}
      ${psQuestions("Questions", "Questions parents ask", homeFaq, questionHelp())}
      ${psBand({ kicker: pilotPhase ? "Free during the pilot" : "Plans are optional", title: "Start your child's learning today", text: "Create a family account, add your child and open the first lesson.", actions: `${psButton("Create family account", "#signup", "white")}${psButton("View plans", "#public-pricing", "glass")}` })}
    </main>
    ${renderPublicFooter("splash")}
  </div>`;
}

function renderHomeCourses(catalog, error = "") {
  const courses = Array.isArray(catalog?.courses) ? catalog.courses : [];
  if (courses.length) {
    return `<div class="ps-courses">${courses.slice(0, 3).map(renderCourseCard).join("")}</div>
      <p class="ps-more"><span>${courses.length === 1 ? "1 published course available." : `${courses.length} published courses available.`}</span>${psLink("View programs", "#public-programs")}</p>`;
  }
  if (!catalog && !error) return epLoadingState("Loading learning resources…");
  const count = Array.isArray(catalog?.curricula) ? catalog.curricula.length : 0;
  const [badge, title, text, label, href] = error
    ? ["Catalog unavailable", "Courses could not be loaded", "Open the programs page to try again.", "View programs", "#public-programs"]
    : ["Curriculum directory", "Find the right board and pathway", count
      ? `Compare ${count} curriculum and examination references, each linked to its source.`
      : "Curriculum and examination references, each linked to its source.", "View curriculum", "#public-curriculum"];
  return `<div class="ps-card ps-directory">${psTile(error ? "warning" : "layers", error ? "orange" : "blue")}<div>${epBadge(badge, error ? "orange" : "blue")}<h3>${title}</h3><p>${text}</p></div>${psButton(label, href)}</div>`;
}

/* ---------- Plans ---------- */

const planLooks = [["book-open", "blue"], ["video", "purple"], ["people", "teal"], ["star", "orange"]];
const planLook = (index) => planLooks[index % planLooks.length];

export function renderPlanOffers(offers) {
  if (!offers.length) {
    if (publicPageContentError) return epEmptyState({ title: "Plans are temporarily unavailable", text: publicPageContentError });
    if (!publicPlanOffersLoaded) return epLoadingState("Loading plans…");
    return epEmptyState({ title: "No plans are listed right now", text: "Core learning features never need a plan, so you can start without one." });
  }
  return `<div class="ps-plans">${offers.map((offer, index) => {
    const [iconName, tone] = planLook(index);
    const onSale = !pilotPhase && offer.saleAmountPaisa != null && offer.effectiveAmountPaisa < offer.amountPaisa;
    const price = formatPublicPlanPrice(onSale ? offer.effectiveAmountPaisa : offer.amountPaisa, offer.currency);
    return `<article class="ps-card ps-plan ps-rise ep-tone-${tone}">
      <div class="ps-card-top">${psTile(iconName, tone)}${pilotPhase ? epBadge("Pilot", tone) : onSale ? epBadge("Sale", "orange") : epBadge("Monthly", tone)}</div>
      <h3>${escapeHtml(offer.name)}</h3>
      <p class="ps-price"><strong>${pilotPhase ? "Free now" : escapeHtml(price)}</strong><span>${pilotPhase ? "during the pilot" : "/ month"}</span>${onSale ? `<s>${escapeHtml(formatPublicPlanPrice(offer.amountPaisa, offer.currency))}</s>` : ""}</p>
      <p>${escapeHtml(offer.description)}</p>
      ${offer.features.length ? psTicks(offer.features) : ""}
      ${isParent() ? "" : psButton("Create family account", "#signup", "secondary")}
    </article>`;
  }).join("")}</div>
  ${pilotPhase
    ? epNotice("Free during the pilot", "EduPilot is in its pilot phase. We do not charge anyone, and every feature works with or without a plan.", { iconName: "sparkles", tone: "green" })
    : epNotice("Plans are optional", "Plan payments are not available at the moment. Every feature works without an active plan.", { iconName: "credit" })}`;
}

export function renderPlanComparisonTable(offers) {
  if (!offers.length) return "";
  const yes = `<span class="ps-yes">${icon("check")}<span>Yes</span></span>`;
  const row = (iconName, label, first, cells) => `<tr><th scope="row"><span class="ps-row-name">${icon(iconName)}<span>${label}</span></span></th><td>${first}</td>${cells.map((cell) => `<td>${cell}</td>`).join("")}</tr>`;
  const column = (iconName, tone, name) => `<th scope="col"><span class="ps-column">${psTile(iconName, tone)}<span>${escapeHtml(name)}</span></span></th>`;
  const everyone = offers.map(() => yes);
  const price = (...amount) => `<strong>${pilotPhase ? "Free now" : escapeHtml(formatPublicPlanPrice(...amount))}</strong>`;
  return psSection(`<div class="ps-card ps-table ps-rise" tabindex="0" role="region" aria-label="Plan comparison table"><table>
      <thead><tr><th scope="col">Feature</th>${column("circle-check", "green", "No plan")}${offers.map((offer, index) => column(...planLook(index), offer.name)).join("")}</tr></thead>
      <tbody>
        ${row("credit", pilotPhase ? "Price during the pilot" : "Per month", price(0), offers.map((offer) => price(offer.effectiveAmountPaisa, offer.currency)))}
        ${[["book-open", "Course access"], ["target", "Guided practice"], ["video", "Live classes"], ["calendar", "Family planner"]].map(([iconName, label]) => row(iconName, label, yes, everyone)).join("")}
        ${row("layers", pilotPhase ? "What it covers" : "What it funds", pilotPhase ? "The core learning features" : "Nothing to pay", offers.map((offer) => escapeHtml(offer.description)))}
        ${pilotPhase ? "" : row("refresh", "Renews by itself", "No", offers.map(() => "No"))}
      </tbody>
    </table></div>
    <p class="ps-caption">No plan renews automatically. Course access, guided practice, live classes, and the family planner are available to every signed-in account regardless of plan.</p>`,
  { kicker: "Compare Plans", iconName: "chart", title: "See the plans side by side", text: "The core learning features are the same for everyone." });
}

export function renderPlanFaq() {
  return psQuestions("Questions", "Questions about plans", publicPlanFaq, questionHelp());
}

/* ---------- Contact ---------- */

export function renderPublicContact() {
  return `<form class="ps-card ep-form ps-contact-form" data-form="public-contact">
      <h2>Send an Inquiry</h2>
      <div class="ep-fields">
        <label><span>Your name</span><input name="name" maxlength="80" autocomplete="name" required></label>
        <label><span>Email address</span><input name="email" type="email" maxlength="254" autocomplete="email" required></label>
        <label class="ep-field-wide"><span>Topic</span><select name="topic" required><option value="">Choose a topic</option><option>Programs</option><option>Curriculum</option><option>Family learning</option><option>Educator workspace</option></select></label>
        <label class="ep-field-wide"><span>Message</span><textarea name="message" rows="5" maxlength="500" placeholder="Your child's class, the board, and what you want to know" required></textarea></label>
      </div>
      <button class="ep-button ep-button-primary" type="submit">Send inquiry ${icon("arrow")}</button>
      <p class="mock-feedback" role="status" aria-live="polite"></p>
    </form>`;
}

const contactSteps = [
  ["Saved for the administrator", "Your inquiry goes to the EduPilot administrator inbox."],
  ["Read by a person", "An administrator reviews each inquiry."],
  ["Followed up", "The team uses the email address you gave, so please check it."],
];

/* ---------- The five inner pages ---------- */

const cardStyles = {
  "public-about": [["user-round", "blue"], ["people", "teal"], ["graduation-cap", "purple"]],
  "public-pricing": [["circle-check", "green"], ["credit", "teal"]],
  "public-contact": [["message", "blue"], ["people", "teal"]],
};

function renderHero(route, page, { actions = "", visual = "" } = {}) {
  return `<section class="ps-hero ${visual ? "ps-hero-split" : "ps-hero-plain"}"><div class="ps-wrap">
    <div class="ps-hero-copy">${psKicker(page.eyebrow, publicNavIcons[route])}<h1>${escapeHtml(page.title)}</h1><p>${escapeHtml(page.intro)}</p>${actions ? `<div class="ep-actions">${actions}</div>` : ""}</div>
    ${visual ? `<div class="ps-hero-visual">${visual}</div>` : ""}
  </div></section>`;
}

const heroScreen = { sizes: "(max-width: 1000px) 92vw, 720px", first: true };

const pageBodies = {
  "public-about": (page, notice, cards) => `
    ${renderHero("public-about", page, { actions: `${psButton("Get started", "#signup")}${psButton("View programs", "#public-programs", "secondary")}`, visual: psFrame("parent", "Student activity", "Parent portal: Student activity", heroScreen) })}
    ${notice}${cards ? `<section class="ps-section"><div class="ps-wrap">${cards}</div></section>` : ""}
    <section class="ps-section"><div class="ps-wrap ps-features">
      ${psFeature({
        kicker: "Learner-first", tone: "blue",
        title: "Your child always knows what comes next",
        text: "The course page shows which lesson to continue, so there is no searching for where to start.",
        points: ["One clear next step", "Practice after the lesson", "Finished lessons stay open to read again"],
        linkLabel: "View programs", href: "#public-programs",
        visual: psFrame("course", "Course overview", "A course with its lessons and progress"),
      })}
      ${psFeature({
        kicker: "Family-connected", tone: "teal", flip: true,
        title: "Academy and Home School, side by side",
        text: "Lessons you teach at home and live classes with a teacher share the same week.",
        points: ["One account for all your children", "Teach a subject yourself, or invite a teacher", "Homework in the same place"],
        linkLabel: "View plans", href: "#public-pricing",
        visual: psFrame("student", "My week", "Student portal: My week"),
      })}
      ${psFeature({
        kicker: "People-supported", tone: "orange",
        title: "A teacher reads the work",
        text: "Teachers mark homework, leave a note, and answer questions in live classes.",
        points: ["Marks come with a written note", "Parents see reviewed marks", "Tutors have their own workspace"],
        linkLabel: "Ask us", href: "#public-contact",
        visual: psFrame("review", "Rubric review", "A teacher marking homework"),
      })}
    </div></section>
    ${psSection(`<div class="ps-choices">
      ${psLinkCard({ title: "New to EduPilot?", text: "Set up one family account for you and your learners.", iconName: "star", tone: "orange", href: "#signup", linkLabel: "Create account" })}
      ${psLinkCard({ title: "Student", text: "Lessons, practice and live classes", iconName: "graduation-cap", tone: "blue", href: "#student-login", linkLabel: "Student sign in" })}
      ${psLinkCard({ title: "Parent", text: "Progress, planning and billing", iconName: "people", tone: "teal", href: "#parent-login", linkLabel: "Parent sign in" })}
      ${psLinkCard({ title: "Teacher & tutor", text: "Classes, marking and rosters", iconName: "presentation", tone: "purple", href: "#educator-login", linkLabel: "Educator sign in" })}
      ${psLinkCard({ title: "Administrator", text: "Academy and system tools", iconName: "shield", tone: "green", href: "#admin-login", linkLabel: "Admin sign in" })}
    </div>`, { kicker: "Choose Your Portal", iconName: "grid", title: "Where would you like to go?" })}
    ${psBand({ kicker: "No plan required", title: "Start with one family account", text: "Add your child and open the first lesson. You can look at plans later.", actions: `${psButton("Create family account", "#signup", "white")}${psButton("Contact Us", "#public-contact", "glass")}` })}`,

  "public-programs": (page, notice, cards, catalog, catalogError) => `
    ${renderHero("public-programs", page, { actions: `${psButton("Get started", "#signup")}${psButton("View curriculum", "#public-curriculum", "secondary")}`, visual: psFrame("course", "Course overview", "A course with its lessons and progress", heroScreen) })}
    ${renderPublicPrograms(catalog, catalogError)}
    ${psSection(`<div class="ps-choices is-three">
      ${psCard({ title: "Teach at home yourself", text: "Plan the week, start from sample lesson plans, and keep attendance and reports.", iconName: "house", tone: "teal" })}
      ${psCard({ title: "Learn with a teacher", text: "Find a teacher, join live classes, and get homework marked.", iconName: "presentation", tone: "purple" })}
      ${psCard({ title: "Share the teaching", text: "Teach some subjects yourself and give the others to a teacher.", iconName: "people", tone: "orange" })}
    </div>`, { kicker: "Ways to Learn", iconName: "workflow", title: "Three ways to learn with EduPilot" })}
    <section class="ps-section"><div class="ps-wrap ps-features">${psFeature({
      kicker: "With a teacher", tone: "purple",
      title: "Someone follows each learner",
      text: "The teacher sees every learner, course and piece of written work in one dashboard.",
      points: ["Homework is marked by a teacher", "Live classes are planned inside the course", "Parents and teachers can chat"],
      linkLabel: "How we support learners", href: "#public-about",
      visual: psFrame("teacher", "Teacher dashboard", "Teacher portal: Teacher dashboard"),
    })}</div></section>
    ${!catalog?.courses?.length ? "" : psSection(psSteps([
      ["pencil", "A course is written", "Chapters, objectives and practice are added and checked in the academy."],
      ["clipboard-check", "An administrator lists it", "The administrator publishes the course and turns on public listing."],
      ["globe", "You can find it here", "The course shows its subject, class, and whether its curriculum match has been reviewed."],
    ]), { kicker: "How Programs Work", iconName: "info", title: "How a course appears here" })}
    ${psBand({ kicker: "Ask us", title: "Don't see what you need?", text: "Ask about a specific board, grade, or subject and EduPilot's team can follow up.", actions: `${psButton("Ask about programs", "#public-contact", "white")}${psButton("View curriculum", "#public-curriculum", "glass")}` })}`,

  "public-curriculum": (page, notice, cards, catalog, catalogError) => `
    ${renderHero("public-curriculum", page, { actions: `${psButton("Get started", "#signup")}${psButton("View programs", "#public-programs", "secondary")}`, visual: psFrame("admin", "Curriculum library", "Admin portal: Curriculum library", heroScreen) })}
    ${psSection(renderPublicCurricula(catalog, catalogError))}
    <section class="ps-section"><div class="ps-wrap ps-features">${psFeature({
      kicker: "From board to lesson", tone: "green",
      title: "Turn a chapter into this week's lessons",
      text: "Pick the board, class and subject, choose a chapter, and put its lessons on the days that suit you.",
      points: ["Books and chapters kept by class", "Sample plans to start from", "Each lesson marked when it is taught"],
      linkLabel: "Create family account", href: "#signup",
      visual: psFrame("plans", "Lesson plans", "Lesson plans for one week"),
    })}</div></section>
    ${psSection(`<div class="ps-pair">
      ${psCard({ title: "Sourced, not invented", text: "Every reference on this page links to its official board or curriculum source so you can verify it directly.", note: "Sourced", iconName: "circle-check", tone: "green" })}
      ${psCard({ title: "Always confirm with the school", text: "A school's current board affiliation, grade coverage, and exam provider should be confirmed with that school directly.", note: "Verify", iconName: "house", tone: "orange" })}
    </div>`, { kicker: "Good To Know", iconName: "shield", title: "Before you choose" })}
    ${psBand({ kicker: "Need Help?", title: "Tell us your child's class and school", text: "Ask about a specific board, grade, or subject and EduPilot's team can follow up.", actions: `${psButton("Contact Us", "#public-contact", "white")}${psButton("View programs", "#public-programs", "glass")}` })}`,

  "public-pricing": (page, notice, cards) => `
    ${renderHero("public-pricing", page)}
    ${notice}<section class="ps-section ps-first"><div class="ps-wrap" data-public-plans>${renderPlanOffers(publicPlanOffersCache)}</div></section>
    ${renderPlanComparisonTable(publicPlanOffersCache)}
    ${cards ? psSection(cards, { kicker: "How Plans Work", iconName: "info", title: "Good To Know" }) : ""}
    ${renderPlanFaq()}
    ${psBand({ kicker: pilotPhase ? "Free during the pilot" : "No plan required", title: "Try EduPilot first", text: "Create a family account and use the core learning features without paying.", actions: `${psButton("Create family account", "#signup", "white")}${psButton("Contact Us", "#public-contact", "glass")}` })}`,

  "public-contact": (page, notice, cards) => `
    <section class="ps-hero ps-hero-contact"><div class="ps-wrap">
      <div class="ps-hero-copy">${psKicker(page.eyebrow, publicNavIcons["public-contact"])}<h1>${escapeHtml(page.title)}</h1><p>${escapeHtml(page.intro)}</p></div>
      ${renderPublicContact()}
      <div class="ps-path"><h2>Where your message goes</h2><ol>${contactSteps.map(([title, text], index) => `<li><b>${index + 1}</b><span><strong>${title}</strong><small>${text}</small></span></li>`).join("")}</ol></div>
    </div></section>
    ${notice}${cards ? psSection(cards, { kicker: "More Information", iconName: "info", title: "Good To Know" }) : ""}
    ${psSection(`<div class="ps-choices is-three">
      ${psLinkCard({ title: "Programs", text: "Subjects for every class", iconName: "book-open", tone: "blue", href: "#public-programs", linkLabel: "View programs" })}
      ${psLinkCard({ title: "Curriculum", text: "Boards and pathways", iconName: "layers", tone: "teal", href: "#public-curriculum", linkLabel: "View boards" })}
      ${psLinkCard({ title: "Plans", text: pilotPhase ? "Free during the pilot" : "Optional monthly support", iconName: "crown-line", tone: "orange", href: "#public-pricing", linkLabel: "View plans" })}
    </div>`, { kicker: "Helpful Links", iconName: "info", title: "Your answer may already be here" })}`,
};

export function renderPublicPage(route, catalog = publicCatalogCache, catalogError = "") {
  const defaults = publicPageData[route];
  if (!defaults) return null;
  const content = editablePublicPageRoutes.includes(route) ? (publicPageContentCache[route] ?? {}) : {};
  const page = { eyebrow: defaults.eyebrow, title: content.title || defaults.title, intro: content.intro || defaults.intro };
  const pageCards = Array.isArray(content.cards)
    ? content.cards.filter((card) => Array.isArray(card) && card.length >= 2)
    : defaults.cards;
  const cards = pageCards.length ? `<div class="${pageCards.length % 3 === 0 ? "ps-trio" : "ps-pair"}">${pageCards.map(([title, text, note = ""], index) => {
    const [iconName, tone] = cardStyles[route][index % cardStyles[route].length];
    return psCard({ title, text, note, iconName, tone });
  }).join("")}</div>` : "";
  const notice = publicPageContentError && editablePublicPageRoutes.includes(route)
    ? `<div class="ps-wrap">${epNotice("Page content could not be refreshed", `${escapeHtml(publicPageContentError)} <button class="ep-text-button" type="button" data-action="reload-public-page-content">Try again</button>`, { iconName: "warning", tone: "orange" })}</div>`
    : "";
  return `<div class="ep-site ps-site">
    ${renderPublicHeader(route)}
    <main class="ep-main ps-main">${pageBodies[route](page, notice, cards, catalog, catalogError)}</main>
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
  const cacheFresh = Date.now() - publicPageContentLoadedAt < 30000 && (publicPlanOffersLoaded || publicPageContentError);
  if (!force && cacheFresh) return;
  if (publicPageContentLoadPromise) return publicPageContentLoadPromise;
  const contentOf = (page) => JSON.stringify([publicPageContentCache[page], publicPageContentError]);
  const plans = () => JSON.stringify([publicPlanOffersCache, publicPlanOffersLoaded, publicPageContentError]);
  const contentBefore = Object.fromEntries(editablePublicPageRoutes.map((page) => [page, contentOf(page)]));
  const plansBefore = plans();
  publicPageContentLoadPromise = window.edupilotApi.request("/api/public/site-content")
    .then(({ pages, planOffers }) => {
      publicPageContentCache = pages && typeof pages === "object" ? pages : {};
      publicPlanOffersCache = Array.isArray(planOffers) ? planOffers : [];
      publicPlanOffersLoaded = true;
      publicPageContentError = "";
    })
    .catch((error) => {
      publicPageContentError = error.message;
      console.error("Unable to load public page content.", error);
    })
    .finally(() => {
      publicPageContentLoadedAt = Date.now();
      publicPageContentLoadPromise = null;
      // Only what changed is drawn again, so an open tab or a half-written message is kept.
      const shown = window.location.hash.slice(1) || "splash";
      const plansChanged = plans() !== plansBefore;
      if (shown === "splash") {
        const holder = document.querySelector("[data-public-plans]");
        if (holder && plansChanged) holder.innerHTML = renderPlanOffers(publicPlanOffersCache);
      } else if (editablePublicPageRoutes.includes(shown)
        && (contentOf(shown) !== contentBefore[shown] || (shown === "public-pricing" && plansChanged))) {
        window.render();
      }
    });
  return publicPageContentLoadPromise;
}

/* ---------- Programs ---------- */

function courseLook(subject) {
  const looks = [
    [/math|رياض/i, "chart", "blue"], [/scien|physic|chemis|biolog/i, "zap", "green"], [/english|read|liter/i, "book-open", "purple"],
    [/comput|cod|program/i, "workflow", "orange"], [/urdu|sindhi|arabic|language/i, "pencil", "teal"], [/social|history|geograph|pakistan/i, "globe", "orange"],
    [/islam|quran|ethic|relig/i, "star", "green"], [/econom|account|commerce|bank|business|statistic/i, "chart", "orange"],
    [/civic|sociolog|psycholog/i, "people", "blue"], [/knowledge|education/i, "graduation-cap", "purple"], [/art|draw|music/i, "image", "purple"],
  ];
  const [, iconName, tone] = looks.find(([words]) => words.test(subject)) ?? ["", "layers", "blue"];
  return [iconName, tone];
}

// The groups of Classes 9 to 12, such as Pre-Medical or Commerce.
function groupLook(group) {
  const looks = [
    [/medical|biolog/i, "activity", "green"], [/engineer/i, "circle-gauge", "blue"], [/comput/i, "workflow", "purple"],
    [/commerce/i, "chart", "orange"], [/humanit|arts/i, "globe", "teal"], [/science/i, "zap", "purple"],
  ];
  const [, iconName, tone] = looks.find(([words]) => words.test(group)) ?? ["", "layers", "blue"];
  return [iconName, tone];
}

const alignmentWords = { unverified: "not reviewed", under_review: "under review", verified: "reviewed" };

function renderCourseCard(course) {
  const [iconName, tone] = courseLook(String(course.subject || ""));
  return `<article class="ps-card ps-course ps-rise ep-tone-${tone} course-card-option" data-course-grade="${escapeHtml(course.grade || "")}" data-course-subject="${escapeHtml(course.subject || "")}" data-course-board="" data-course-language="">
    <div class="ps-cover" aria-hidden="true">${icon(iconName)}</div>
    <div class="ps-card-copy">
      <div class="ep-badges">${epBadge(`${course.subject} · ${course.grade}`, tone)}${epBadge("Published", "green", "circle-check")}</div>
      <h3>${escapeHtml(course.title)}</h3>
      <p>${escapeHtml(course.description || "No course description has been provided.")}</p>
      <p class="ps-caption">${escapeHtml(course.curriculum)} · Alignment: ${alignmentWords[course.alignment_status] ?? "not reviewed"}</p>
      ${isParent() ? "" : psLink("Create an account to explore", "#signup")}
    </div>
  </article>`;
}

// Published courses first, then the subjects of every class. With no courses the subjects lead the page.
function renderPublicPrograms(catalog, catalogError) {
  if (catalogError) {
    return psSection(epEmptyState({
      title: "Public catalog unavailable", text: catalogError,
      action: '<button class="ep-button ep-button-secondary" type="button" data-action="reload-public-catalog">Try again</button>',
    }));
  }
  if (!catalog) return psSection(epLoadingState("Loading programs…"));
  const courses = Array.isArray(catalog.courses) ? catalog.courses : [];
  const finder = programBoards().length ? psSection(renderProgramFinder(), {
    kicker: "Subjects by Class", iconName: "layers", title: "What will your child study?", text: "These are the subjects you can plan, teach, or find a teacher for.",
  }) : "";
  if (!courses.length) {
    return finder || psSection(epEmptyState({
      title: "No public courses listed yet",
      text: "Published courses will appear here after an administrator chooses to list them publicly.",
      action: psButton("Ask about programs", "#public-contact"),
    }));
  }
  const values = (key) => [...new Set(courses.map((course) => String(course[key] || "").trim()).filter(Boolean))]
    .sort((a, b) => a.localeCompare(b, "en", { numeric: true }));
  const pill = (value, label, count, checked = "") =>
    `<label><input type="radio" name="subject" value="${escapeHtml(value)}" ${checked}><span>${escapeHtml(label)} <small>${count}</small></span></label>`;
  return `${psSection(`
    <form class="ps-filters ps-rise" data-course-filters>
      <fieldset class="ps-pills"><legend>Subject</legend>${pill("", "All subjects", courses.length, "checked")}${values("subject").map((subject) =>
        pill(subject, subject, courses.filter((course) => String(course.subject || "").trim() === subject).length)).join("")}</fieldset>
      <div class="ps-filter-fields">
        <label><span>Search programs</span><input type="search" name="query" placeholder="Search courses and subjects" autocomplete="off"></label>
        <label><span>Grade</span><select name="grade"><option value="">All grades</option>${values("grade").map((grade) => `<option value="${escapeHtml(grade)}">${escapeHtml(grade)}</option>`).join("")}</select></label>
      </div>
      <p class="course-filter-feedback" role="status" aria-live="polite"></p>
    </form>
    <div class="ps-courses">${courses.map(renderCourseCard).join("")}</div>`)}${finder}`;
}

/* The subjects of one class on one board, from the approved curriculum library. */

const programPick = { board: "", grade: "class-5" };

function programBoards() {
  return (publicCatalogCache?.programs ?? [])
    .map((board) => ({ ...board, grades: board.grades.filter((grade) => grade.subjects.length) }))
    .filter((board) => board.grades.length);
}

function pickedProgram() {
  const boards = programBoards();
  const board = boards.find((item) => item.slug === programPick.board) ?? boards[0];
  return { boards, board, grade: board.grades.find((item) => item.code === programPick.grade) ?? board.grades[0] };
}

const programPill = (name, value, label, checked) =>
  `<label><input type="radio" name="${name}" value="${escapeHtml(value)}" ${checked ? "checked" : ""}><span>${escapeHtml(label)}</span></label>`;

function renderProgramClasses() {
  const { board, grade } = pickedProgram();
  return `<legend>Class</legend>${board.grades.map((item) => programPill("program-class", item.code, item.label, item === grade)).join("")}`;
}

function renderProgramSubjects() {
  const { board, grade } = pickedProgram();
  const everyone = grade.subjects.filter((subject) => !subject.groups.length);
  const groups = grade.groups
    .map((group) => [group, grade.subjects.filter((subject) => subject.groups.includes(group))])
    .filter(([, subjects]) => subjects.length);
  const tile = ({ name }) => {
    const [iconName, tone] = courseLook(name);
    return `<li class="ep-tone-${tone}">${psTile(iconName, tone)}<span>${escapeHtml(name)}</span></li>`;
  };
  const groupCard = ([group, subjects]) => {
    const [iconName, tone] = groupLook(group);
    return `<section class="ps-group ep-tone-${tone}">
      <div class="ps-group-top">${psTile(iconName, tone)}<span class="ps-chip">${subjects.length === 1 ? "1 subject" : `${subjects.length} subjects`}</span></div>
      <h5>${escapeHtml(group)}</h5>${psTicks(subjects.map(({ name }) => name))}
    </section>`;
  };
  return `<header><h3>${escapeHtml(grade.label)}</h3><p>${escapeHtml(board.name)}</p></header>
    ${everyone.length ? `${groups.length ? "<h4>Main subjects</h4>" : ""}<ul class="ps-subjects">${everyone.map(tile).join("")}</ul>` : ""}
    ${groups.length ? `<h4>Then choose one group</h4><div class="ps-groups" data-count="${groups.length}">${groups.map(groupCard).join("")}</div>` : ""}`;
}

function renderProgramFinder() {
  const { boards, board } = pickedProgram();
  return `<div class="ps-card ps-finder ps-rise" data-program-finder>
    <div class="ps-finder-pick">
      <fieldset class="ps-pills"><legend>Board</legend>${boards.map((item) => programPill("program-board", item.slug, item.name, item === board)).join("")}</fieldset>
      <fieldset class="ps-pills ps-classes" data-program-classes>${renderProgramClasses()}</fieldset>
    </div>
    <div class="ps-finder-result" data-program-subjects aria-live="polite">${renderProgramSubjects()}</div>
    <footer><p>A school's own subject list can differ, so please check with the school.</p><div class="ep-actions">${isParent() ? "" : psButton("Create family account", "#signup")}${psButton("Ask about a class", "#public-contact", "secondary")}</div></footer>
  </div>`;
}

document.addEventListener("change", ({ target }) => {
  const finder = target.closest?.("[data-program-finder]");
  if (!finder) return;
  if (target.name === "program-board") {
    programPick.board = target.value;
    finder.querySelector("[data-program-classes]").innerHTML = renderProgramClasses();
  } else {
    programPick.grade = target.value;
  }
  finder.querySelector("[data-program-subjects]").innerHTML = renderProgramSubjects();
});

/* ---------- Curriculum ---------- */

const curriculumGroups = [["local", "Pakistan curriculum", "award"], ["exam", "Examination boards", "clipboard-check"], ["world", "International", "globe"]];

function curriculumLook(category) {
  if (/exam/i.test(category)) return ["exam", "clipboard-check", "purple"];
  if (/international|cambridge|baccalaureate/i.test(category)) return ["world", "globe", "blue"];
  if (/textbook/i.test(category)) return ["local", "book-open", "orange"];
  if (/\bnational/i.test(category)) return ["local", "award", "green"];
  return ["local", "layers", "teal"];
}

function renderPublicCurricula(catalog, catalogError) {
  if (catalogError) {
    return epEmptyState({
      title: "Curriculum directory unavailable", text: catalogError,
      action: '<button class="ep-button ep-button-secondary" type="button" data-action="reload-public-catalog">Try again</button>',
    });
  }
  if (!catalog) return epLoadingState("Loading curriculum references…");
  const curricula = Array.isArray(catalog.curricula) ? catalog.curricula : [];
  if (!curricula.length) return epEmptyState({ title: "No curriculum references are available", text: "Please try again later." });
  const items = curricula.map((item) => [item, ...curriculumLook(String(item.category))]);
  const sourceLink = (url, label) => `<a href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">${icon("external")}<span>${escapeHtml(label)}</span></a>`;
  const pill = (value, label, iconName, count, checked = "") => `<label><input type="radio" name="curriculum-group" value="${value}" ${checked}><span>${icon(iconName)}${label} <small>${count}</small></span></label>`;
  const groups = curriculumGroups.map(([value, label, iconName]) => [value, label, iconName, items.filter(([, group]) => group === value).length]).filter(([, , , count]) => count);
  return `<div class="ps-directory-list">
    <fieldset class="ps-pills ps-rise"><legend>Boards &amp; Pathways</legend>${pill("all", "All", "grid", items.length, "checked")}${groups.map((group) => pill(...group)).join("")}</fieldset>
    <div class="ps-references">${items.map(([item, group, iconName, tone]) => `<article class="ps-card ps-reference ps-rise ep-tone-${tone}" data-group="${group}">
      <div class="ps-reference-top">${psTile(iconName, tone)}<span class="ps-eyebrow">${escapeHtml(item.category)}</span></div>
      <h3 translate="no">${escapeHtml(item.name)}</h3>
      <p class="ps-reference-owner" translate="no">${escapeHtml(item.organization)}</p>
      <p>${escapeHtml(item.coverage)}</p>
      <details><summary>Learn more ${icon("chevron")}</summary><p>${escapeHtml(item.description)}</p></details>
      <div class="ps-reference-links">${sourceLink(item.source_url, item.source_label)}${item.local_evidence_url ? sourceLink(item.local_evidence_url, item.local_evidence_label) : ""}<small>${icon("circle-check")}<span>Reference checked ${escapeHtml(String(item.verified_on).slice(0, 10))}</span></small></div>
    </article>`).join("")}</div>
  </div>
  ${epNotice("Confirm with the school and board", "There is no single public registry that establishes every current school affiliation. Ask each school which board and pathway it uses for the learner's grade, and verify current affiliation directly with that authority.", { iconName: "shield", tone: "green" })}`;
}

/* ---------- The public catalog ---------- */

// The last catalog is shown at once and checked again in the background.
async function refreshPublicCatalog() {
  const before = JSON.stringify(publicCatalogCache);
  publicCatalogCache = await window.edupilotApi.request("/api/public/catalog");
  return JSON.stringify(publicCatalogCache) !== before;
}

export async function loadPublicCatalogPage(route) {
  const showPage = (...data) => {
    if (window.location.hash.slice(1) !== route) return;
    document.querySelector("#app").innerHTML = renderPublicPage(route, ...data);
    enhancePublicPage(route);
  };
  try {
    if (await refreshPublicCatalog() || document.querySelector('[data-action="reload-public-catalog"]')) showPage();
  } catch (error) {
    console.error("Unable to load the public catalog.", error);
    if (!publicCatalogCache) showPage(null, error.message);
  }
}

export async function loadPublicHomeCatalog() {
  const update = (error = "") => {
    const holder = document.querySelector("[data-public-home-courses]");
    if (holder) holder.innerHTML = renderHomeCourses(publicCatalogCache, error);
  };
  try {
    if (await refreshPublicCatalog()) update();
  } catch (error) {
    console.error("Unable to load the public home catalog.", error);
    if (!publicCatalogCache) update(error.message);
  }
}
