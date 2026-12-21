import { icon, escapeHtml } from "../utils.js";
import { currentApiUser, currentApiUserId } from "../session.js";
import { readLearningDemoState, renderLocalTimedExamPanel, learningServiceError, renderLearningStudyPlan } from "./student.js";
import { formatPublicPlanPrice, formatInvoiceStatus, invoiceStatusClass, publicPageData, editablePublicPageRoutes } from "./public.js";
import { publicPageLinks } from "../components/site-shell.js";
import {
  epActionCard, epAvatar, epBadge, epEmptyState, epIconBadge, epLoadingState, epMetaChips, epNotice, epPage, epProgress, epRecord, epStat, epWave,
} from "../components/ui-kit.js";

export const homeschoolDefaults = {
  enrollmentStatus: "Draft",
  guardianVerified: false,
  consentComplete: false,
  consents: {},
  baselineComplete: false,
  ilpStatus: "Draft",
  blocks: [
    { time: "08:30", title: "Morning planning and check-in", subject: "Daily goals", status: "Planned" },
    { time: "08:45", title: "Mathematics concepts and practice", subject: "Mathematics · Fractions", status: "Planned" },
    { time: "09:30", title: "Reading and writing", subject: "Language arts", status: "Planned" },
    { time: "10:15", title: "Movement and outdoor break", subject: "Offline activity", status: "Planned" },
    { time: "10:45", title: "Science investigation", subject: "Science · observations", status: "Planned" },
    { time: "11:30", title: "Creative project", subject: "STEAM · build and reflect", status: "Planned" },
    { time: "12:00", title: "Daily reflection", subject: "Review and plan", status: "Planned" },
  ],
  portfolio: [],
  mentorRequests: [],
  examPathway: { jurisdiction: "", board: "", eligibility: "Not verified", source: "", reviewedOn: "" },
  reportExports: [],
};

export function readHomeschoolState() {
  try {
    return { ...JSON.parse(JSON.stringify(homeschoolDefaults)), ...JSON.parse(sessionStorage.getItem("edupilotHomeschool") ?? "{}") };
  } catch (error) {
    console.error("Unable to read Home School demo state.", error);
    return { ...homeschoolDefaults };
  }
}

export function writeHomeschoolState(state) {
  window.appShared.writePersistentSessionState("edupilotHomeschool", JSON.stringify(state));
}

export const homeOperationsDefaults = {
  activeProfileId: "",
  profiles: [],
  academicPlans: {},
  materials: [],
  calendar: [],
  assignments: [],
  exams: [],
  performanceBaselines: [],
  goals: [],
  expenses: [],
  tutors: [],
  tutorAssignments: [],
  tutorMessages: [],
  rewardRequests: [],
  parentSettings: { notifications: "In-app preview", assignmentAlerts: true, attendanceAlerts: true, leaderboardOptIn: false },
  resources: [],
  development: [],
  aiPreviews: [],
  userRoles: [],
  roleEntries: [],
  adminSettings: {},
  recoveryEvents: [],
  auditEvents: [],
  scheduleApprovals: {},
  settings: {
    academicYear: "Not set",
    notifications: "In-app",
    privacy: "Family only",
    retention: "Session only",
    backup: "Not created",
  },
  audit: [],
};

// Ids of the fictional records that older versions seeded into this state.
const removedSeedIds = new Set([
  "learner-ayaan", "learner-mina", "tutor-sara", "tutor-ahmed", "allocation-sara-ayaan",
  "resource-algebra", "resource-reading", "resource-lab", "user-parent", "user-teacher",
]);

function withoutSeedRecords(state) {
  for (const key of ["profiles", "tutors", "tutorAssignments", "resources", "userRoles"]) {
    state[key] = state[key].filter((item) => !removedSeedIds.has(item?.id));
  }
  if (removedSeedIds.has(state.activeProfileId)) state.activeProfileId = state.profiles[0]?.id ?? "";
  return state;
}

export function readHomeOperationsState() {
  const defaults = JSON.parse(JSON.stringify(homeOperationsDefaults));
  try {
    const saved = JSON.parse(sessionStorage.getItem("edupilotHomeOperations") ?? "null");
    if (!saved || typeof saved !== "object" || Array.isArray(saved)) return defaults;
    return withoutSeedRecords({
      ...defaults,
      ...saved,
      profiles: Array.isArray(saved.profiles) ? saved.profiles : defaults.profiles,
      parentSettings: { ...defaults.parentSettings, ...(saved.parentSettings ?? {}) },
      academicPlans: saved.academicPlans && typeof saved.academicPlans === "object" ? saved.academicPlans : defaults.academicPlans,
      materials: Array.isArray(saved.materials) ? saved.materials : defaults.materials,
      calendar: Array.isArray(saved.calendar) ? saved.calendar : defaults.calendar,
      assignments: Array.isArray(saved.assignments) ? saved.assignments : defaults.assignments,
      exams: Array.isArray(saved.exams) ? saved.exams : defaults.exams,
      performanceBaselines: Array.isArray(saved.performanceBaselines) ? saved.performanceBaselines : defaults.performanceBaselines,
      goals: Array.isArray(saved.goals) ? saved.goals : defaults.goals,
      expenses: Array.isArray(saved.expenses) ? saved.expenses : defaults.expenses,
      tutors: Array.isArray(saved.tutors) ? saved.tutors : defaults.tutors,
      tutorAssignments: Array.isArray(saved.tutorAssignments) ? saved.tutorAssignments : defaults.tutorAssignments,
      tutorMessages: Array.isArray(saved.tutorMessages) ? saved.tutorMessages : defaults.tutorMessages,
      rewardRequests: Array.isArray(saved.rewardRequests) ? saved.rewardRequests : defaults.rewardRequests,
      resources: Array.isArray(saved.resources) ? saved.resources : defaults.resources,
      development: Array.isArray(saved.development) ? saved.development : defaults.development,
      aiPreviews: Array.isArray(saved.aiPreviews) ? saved.aiPreviews : defaults.aiPreviews,
      userRoles: Array.isArray(saved.userRoles) ? saved.userRoles : defaults.userRoles,
      roleEntries: Array.isArray(saved.roleEntries) ? saved.roleEntries : defaults.roleEntries,
      adminSettings: saved.adminSettings && typeof saved.adminSettings === "object" ? saved.adminSettings : defaults.adminSettings,
      recoveryEvents: Array.isArray(saved.recoveryEvents) ? saved.recoveryEvents : defaults.recoveryEvents,
      auditEvents: Array.isArray(saved.auditEvents) ? saved.auditEvents : defaults.auditEvents,
      scheduleApprovals: saved.scheduleApprovals && typeof saved.scheduleApprovals === "object" ? saved.scheduleApprovals : defaults.scheduleApprovals,
      parentSettings: { ...defaults.parentSettings, ...(saved.parentSettings ?? {}) },
      settings: { ...defaults.settings, ...(saved.settings ?? {}) },
      audit: Array.isArray(saved.audit) ? saved.audit : defaults.audit,
    });
  } catch (error) {
    console.error("Unable to read homeschool operations demo state.", error);
    return defaults;
  }
}

export function writeHomeOperationsState(state) {
  return window.appShared.writePersistentSessionState("edupilotHomeOperations", JSON.stringify(state));
}

export function homeOperationsId(prefix) {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

export function homeOperationsProfile(state, profileId = state.activeProfileId) {
  return state.profiles.find((profile) => profile.id === profileId) ?? state.profiles[0] ?? null;
}

export function homeOperationsAudit(state, action, summary, values = {}) {
  state.audit.unshift({
    id: homeOperationsId("event"),
    action,
    summary,
    actor: sessionStorage.getItem("edupilotRole") ?? "demo",
    savedAt: new Date().toISOString(),
    values,
  });
  state.audit = state.audit.slice(0, 100);
}

export function homeOperationsFormValues(form) {
  return Object.fromEntries(new FormData(form).entries());
}


const epLoading = (label) => epPage(epLoadingState(label));

export function renderFamilyLearningInsights(data = {}) {
  const learners = data.learners || [];
  const formatActivityDate = (value) => {
    if (!value) return "No learning activity recorded";
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? "Time not recorded" : date.toLocaleString();
  };
  const totals = learners.reduce((sum, learner) => ({
    overdueGoals: sum.overdueGoals + learner.overdueGoals,
    activeGoals: sum.activeGoals + learner.activeGoals,
    academicPlans: sum.academicPlans + learner.academicPlans,
    pendingAssessments: sum.pendingAssessments + learner.pendingAssessments,
    assignedSchoolwork: sum.assignedSchoolwork + learner.assignedSchoolwork,
  }), { overdueGoals: 0, activeGoals: 0, academicPlans: 0, pendingAssessments: 0, assignedSchoolwork: 0 });
  const learnerCards = learners.map((learner) => `<article class="ep-item-card">
    <div class="ep-row-head"><div class="ep-learner-head">${epAvatar(learner.learnerName)}<h3>${escapeHtml(learner.learnerName)}</h3></div>${epBadge("Linked learner", "blue", "people")}</div>
    ${learner.availableLessons ? epProgress(learner.completedLessons, learner.availableLessons, "Lessons completed") : ""}
    <div class="ep-grid ep-stats">
      ${epStat({ value: `${learner.activeGoals}`, label: "Active family goals", iconName: "target", tone: "purple" })}
      ${epStat({ value: `${learner.overdueGoals}`, label: "Goals past review date", iconName: "clock", tone: "orange" })}
      ${epStat({ value: `${learner.assignedSchoolwork}`, label: "Published assignments / exams", iconName: "clipboard-check", tone: "purple" })}
      ${epStat({ value: `${learner.pendingAssessments}`, label: "Assessment attempts awaiting review", iconName: "clock", tone: "orange" })}
    </div>
    <div class="ep-record-list">
      ${epRecord({ title: "Course learning", detail: `${learner.completedLessons}/${learner.availableLessons} published lessons completed across ${learner.enrolledCourses} active course(s)`, iconName: "book-open" })}
      ${epRecord({ title: "Last learning activity", detail: formatActivityDate(learner.lastLearningActivity), iconName: "clock", tone: "teal" })}
      ${epRecord({ title: "Academic plans", detail: `${learner.academicPlans} submitted or reviewed plan record(s)`, iconName: "calendar-check", tone: "purple" })}
      ${epRecord({ title: "Learning resources", detail: `${learner.learningResources} submitted or reviewed resource record(s)`, iconName: "folder-open", tone: "orange" })}
      ${epRecord({ title: "Assessment attempts", detail: `${learner.reviewedAssessments} teacher-reviewed · ${learner.pendingAssessments} awaiting review`, iconName: "clipboard-check", tone: "purple" })}
      ${epRecord({ title: "Family submissions", detail: `${learner.sharedRecords} submitted or reviewed record(s)`, iconName: "file-up", tone: "green" })}
    </div>
  </article>`).join("");
  return `<div class="ep-notice ep-notice-line ep-tone-blue">${icon("shield")}<span>${escapeHtml(data.notice || "Family insights summarize recorded goals, submissions, assigned schoolwork, and assessment attempts. They do not diagnose, predict outcomes, or issue official grades.")}</span></div>
    <div class="ep-grid ep-stats">
      ${epStat({ value: `${learners.length}`, label: "Linked learners", iconName: "people", tone: "blue" })}
      ${epStat({ value: `${totals.activeGoals}`, label: "Active goals", iconName: "target", tone: "purple" })}
      ${epStat({ value: `${totals.overdueGoals}`, label: "Goals due for review", iconName: "clock", tone: "orange" })}
      ${epStat({ value: `${totals.pendingAssessments}`, label: "Assessment attempts awaiting review", iconName: "clock", tone: "orange" })}
    </div>
    <section class="ep-panel">${window.appShared.panelHeader("Family learning activity", '<span class="ep-panel-note">LIVE SAVED RECORDS</span>')}<div class="ep-card ep-panel-body"><div class="ep-split ep-panel-grid">${learnerCards || '<p class="ep-empty-line">No approved learners are linked to this parent account.</p>'}</div>
    <div class="ep-actions"><a class="ep-button ep-button-secondary" href="#family-planner">Open family goals and planner</a><a class="ep-button ep-button-secondary" href="#family-records">Review family submissions</a><a class="ep-button ep-button-secondary" href="#exams-reports">Open assigned schoolwork</a></div>
    <p class="ep-caption">Assessment scores remain provisional until an assigned educator completes review. These counts are descriptive only and do not determine learner ability or progress.</p></div></section>`;
}

export async function renderFamilyInsightsService() {
  const app = document.querySelector("#app");
  const route = "family-insights";
  const title = window.appShared.specScreenByRoute[route]?.title ?? "Family learning insights";
  if (currentApiUser()?.role !== "parent") {
    app.innerHTML = window.appShared.renderShell(epPage('<section class="ep-card ep-message"><h2>Parent access required</h2><p>Family insights are available only to a signed-in parent with linked learners.</p></section>'), title, "PRIVATE FAMILY DATA");
    return;
  }
  app.innerHTML = window.appShared.renderShell(epLoading("Loading linked family records…"), title, "PRIVATE FAMILY DATA · LIVE SCHOOLWORK AND ASSESSMENTS");
  try {
    const data = await window.edupilotApi.request("/api/family/insights");
    if (window.location.hash.slice(1) !== route) return;
    app.innerHTML = window.appShared.renderShell(epPage(renderFamilyLearningInsights(data)), title, "PRIVATE FAMILY DATA · LIVE SCHOOLWORK AND ASSESSMENTS");
  } catch (error) {
    if (window.location.hash.slice(1) !== route) return;
    app.innerHTML = window.appShared.renderShell(epPage(`<section class="ep-card ep-message"><h2>Family insights unavailable</h2><p role="alert">${escapeHtml(error.message)}</p></section>`), title, "PRIVATE FAMILY DATA");
  }
}

/* Mockup "feature" card (Family Report / Live Classes style). `chip` is trusted markup. */
function parentFeatureCard({ title, text, iconName, tone, href, linkLabel, chip = "", art = "" }) {
  const bars = art === "bars"
    ? '<svg class="ep-feature-art" viewBox="0 0 64 44" aria-hidden="true"><rect x="2" y="26" width="10" height="18" rx="3"/><rect x="18" y="16" width="10" height="28" rx="3"/><rect x="34" y="22" width="10" height="22" rx="3"/><rect x="50" y="6" width="10" height="38" rx="3"/></svg>'
    : "";
  return `<a class="ep-card ep-feature-card ep-tone-${tone}" href="${escapeHtml(href)}">
    <span class="ep-feature-top">${epIconBadge(iconName, tone)}${chip}</span>
    <strong class="ep-feature-title">${escapeHtml(title)}</strong>
    <span class="ep-feature-text">${escapeHtml(text)}</span>
    <span class="ep-pill-link">${escapeHtml(linkLabel)} ${icon("arrow")}</span>
    ${bars}
  </a>`;
}

export async function renderParentDashboardPage(route) {
  const app = document.querySelector("#app");
  const routeAtStart = window.location.hash.slice(1);
  const homeSchool = route === "home-parent-dashboard";
  const title = homeSchool ? "Home School family overview" : "Parent & family overview";
  const subtitle = "LIVE FAMILY RECORDS · PRIVATE TO YOUR ACCOUNT";
  if (currentApiUser()?.role !== "parent") {
    app.innerHTML = window.appShared.renderShell(
      epPage('<section class="ep-card ep-gate">${epIconBadge("lock")}<h2>Parent account required</h2><p>Sign in with a parent account to view linked learners and family activity.</p><a class="ep-button ep-button-primary" href="#parent-login">Parent sign in</a></section>'),
      title,
      "PRIVATE FAMILY DATA",
    );
    return;
  }
  app.innerHTML = window.appShared.renderShell(epLoading("Loading your family records…"), title, subtitle);
  try {
    const [learnersData, insightsData, plannerData, classesData, schoolworkData, subscriptionData, invoiceData] = await Promise.all([
      window.edupilotApi.request("/api/family/learners"),
      window.edupilotApi.request("/api/family/insights"),
      window.edupilotApi.request("/api/family/planner"),
      window.edupilotApi.request("/api/live/classes"),
      window.edupilotApi.request("/api/schoolwork"),
      window.edupilotApi.request("/api/plan-subscriptions").catch(() => null),
      window.edupilotApi.request("/api/invoices").catch(() => null),
    ]);
    if (window.location.hash.slice(1) !== routeAtStart) return;

    const learners = learnersData.learners ?? [];
    const learnerInsights = insightsData.learners ?? [];
    const activeLearners = learners.filter((learner) => learner.account_approval_status === "approved");
    const now = Date.now();
    const formatDate = (value) => {
      const date = new Date(value);
      return Number.isNaN(date.getTime()) ? "Time not recorded" : date.toLocaleString();
    };
    const allSessions = [
      ...(classesData.classes ?? [])
        .filter((item) => item.status === "live" || (new Date(item.scheduled_at).getTime() >= now && item.status !== "cancelled"))
        .map((item) => ({
          title: item.title,
          detail: `${item.subject} · ${item.teacher_name} · ${formatDate(item.scheduled_at)}`,
          status: item.status === "live" ? "Live now" : "Scheduled",
          time: new Date(item.scheduled_at).getTime(),
        })),
      ...(plannerData.activities ?? [])
        .filter((item) => new Date(item.startsAt).getTime() >= now && !["completed", "cancelled"].includes(item.status))
        .map((item) => ({
          title: item.title,
          detail: `${item.learnerName || "Family activity"} · ${formatDate(item.startsAt)}`,
          status: item.status || "Planned",
          time: new Date(item.startsAt).getTime(),
        })),
    ].sort((a, b) => a.time - b.time);
    const sessions = allSessions.slice(0, 5);
    const routines = (plannerData.routines ?? []).filter((item) => item.isActive);
    const workItems = [...(schoolworkData.items ?? [])]
      .sort((a, b) => new Date(a.due_at).getTime() - new Date(b.due_at).getTime())
      .slice(0, 5);
    const learnerRows = learners.map((learner) => {
      const status = learner.account_approval_status || "approved";
      const statusLabel = status === "approved" ? "Active" : status.replaceAll("_", " ");
      const learnerInsight = learnerInsights.find((item) => String(item.learnerId) === String(learner.learner_id));
      const lastActivity = learnerInsight?.lastLearningActivity
        ? `Last activity ${formatDate(learnerInsight.lastLearningActivity)}`
        : "No learning activity recorded yet";
      const courses = Number(learnerInsight?.enrolledCourses || 0);
      const pending = Number(learnerInsight?.pendingAssessments || 0);
      const progress = !learnerInsight
        ? '<p class="ep-learner-note">Learning activity could not be loaded.</p>'
        : learnerInsight.availableLessons
          ? epProgress(learnerInsight.completedLessons, learnerInsight.availableLessons, `${learnerInsight.completedLessons} of ${learnerInsight.availableLessons} lessons complete`)
          : `<p class="ep-learner-note">${icon("book-open")}<span>${courses ? "No published lessons in their courses yet." : "Not enrolled in a course yet."}</span></p>`;
      return `<article class="ep-item-card ep-learner-card">
        <div class="ep-learner-head">${epAvatar(learner.learner_name)}<span class="ep-record-copy"><strong>${escapeHtml(learner.learner_name)}</strong><small>${escapeHtml(learner.relationship)} · ${escapeHtml(lastActivity)}</small></span>${epBadge(statusLabel, status === "approved" ? "green" : "orange")}</div>
        ${progress}
        <div class="ep-learner-foot">
          ${learnerInsight ? epMetaChips([["book-open", `${courses} course${courses === 1 ? "" : "s"}`], ["clipboard-check", `${pending} review${pending === 1 ? "" : "s"} pending`]]) : ""}
          <span class="ep-learner-links ep-tone-blue"><a class="ep-pill-link" href="#parent-report">Report ${icon("arrow")}</a><a class="ep-pill-link" href="#family-insights">Insights ${icon("arrow")}</a></span>
        </div>
      </article>`;
    }).join("");
    const sessionRows = sessions.map((item) => epRecord({
      title: item.title, detail: item.detail, iconName: item.status === "Live now" ? "video" : "calendar", tone: item.status === "Live now" ? "red" : "teal",
      badge: item.status, badgeTone: item.status === "Live now" ? "red" : "blue",
    })).join("");
    const weekdayNames = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
    const routineRows = routines.slice(0, 5).map((item) => epRecord({
      title: item.title,
      detail: `${item.learnerName || "Entire family"} · ${(item.weekdays ?? []).map((day) => weekdayNames[day] ?? day).join(", ") || "Days not set"} · ${String(item.timeOfDay || "").slice(0, 5) || "Time not set"}`,
      iconName: "clock", tone: "purple", badge: "Active", badgeTone: "green",
    })).join("");
    const workRows = workItems.map((item) => epRecord({
      title: item.title, detail: `${item.learner_name} · ${item.course_title} · Due ${formatDate(item.due_at)}`,
      iconName: "clipboard-check", tone: "purple", badge: String(item.submission_status || "Not submitted").replaceAll("_", " "), badgeTone: item.submission_status === "graded" ? "green" : "orange",
    })).join("");
    const activeGoals = learnerInsights.reduce((total, item) => total + Number(item.activeGoals || 0), 0);
    const assignedItems = (schoolworkData.items ?? []).length;
    const context = homeSchool
      ? "This overview combines linked learner accounts, family planner entries, scheduled classes, and published schoolwork. Only saved records are shown."
      : "Counts and schedules come from linked learner accounts, the family planner, live classes, and published schoolwork. Only saved records are shown.";
    const shortDate = (value) => {
      const date = new Date(value);
      return Number.isNaN(date.getTime()) ? "" : date.toLocaleString(undefined, { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
    };
    const classes = classesData.classes ?? [];
    const liveClass = classes.find((item) => item.status === "live");
    const nextClass = classes
      .filter((item) => item.status === "scheduled" && new Date(item.scheduled_at).getTime() >= now)
      .sort((a, b) => new Date(a.scheduled_at).getTime() - new Date(b.scheduled_at).getTime())[0];
    const activePlan = (subscriptionData?.subscriptions ?? []).find((item) => item.status === "active");
    const invoiceList = invoiceData?.invoices ?? [];
    const pendingInvoices = invoiceList.filter((item) => String(item.status).includes("pending")).length;
    const featureCards = `<section class="ep-panel">${window.appShared.panelHeader("Reports, classes and billing", "", "reports")}
      <div class="ep-grid ep-feature-grid">
        ${parentFeatureCard({ title: "Family report", text: "Educator-reviewed marks for each linked learner.", iconName: "users-round", tone: "teal", href: "#parent-report", linkLabel: "View details", art: "bars" })}
        ${parentFeatureCard({
          title: "Live classes", iconName: "play", tone: "blue", href: "#live-classes", linkLabel: liveClass ? "View live class" : "View classes",
          chip: liveClass ? '<span class="ep-live-chip"><i aria-hidden="true"></i>LIVE</span>' : "",
          text: liveClass ? `${liveClass.title} is live now.` : nextClass ? `Next: ${nextClass.title} · ${shortDate(nextClass.scheduled_at)}` : "No upcoming classes are scheduled.",
        })}
        ${parentFeatureCard({
          title: "Your plan", iconName: "crown", tone: "purple", href: "#plan-subscription", linkLabel: "View plans",
          text: subscriptionData === null ? "Plan details could not be loaded." : activePlan ? `${activePlan.plan} · active until ${new Date(activePlan.endsAt).toLocaleDateString()}` : "No plan is active. Every feature works without one.",
        })}
        ${parentFeatureCard({
          title: "Invoices", iconName: "file-text", tone: "orange", href: "#invoices", linkLabel: "View invoices",
          chip: pendingInvoices ? epBadge(`${pendingInvoices} pending`, "orange") : "",
          text: invoiceData === null ? "Invoices could not be loaded." : !invoiceList.length ? "No invoices on your account." : pendingInvoices ? `${pendingInvoices} of ${invoiceList.length} invoice${invoiceList.length === 1 ? "" : "s"} pending.` : `All ${invoiceList.length} invoice${invoiceList.length === 1 ? " is" : "s are"} paid.`,
        })}
      </div></section>`;
    const content = `<div class="ep-notice ep-notice-line ep-tone-blue">${icon("shield")}<span>${escapeHtml(context)}</span></div>
      <div class="ep-grid ep-stats">
        ${epStat({ value: `${activeLearners.length}`, label: "Active linked learners", iconName: "people", tone: "blue" })}
        ${epStat({ value: `${assignedItems}`, label: "Published schoolwork items", iconName: "clipboard-check", tone: "purple" })}
        ${epStat({ value: `${activeGoals}`, label: "Active family goals", iconName: "target", tone: "purple" })}
        ${epStat({ value: `${allSessions.length}`, label: "Upcoming sessions and activities", iconName: "video", tone: "teal" })}
      </div>
      ${featureCards}
      <section class="ep-panel">${window.appShared.panelHeader("Linked learner accounts", '<a class="ep-pill-link" href="#family-setup">Manage learners ' + icon("arrow") + "</a>")}<div class="ep-card ep-panel-body"><div class="ep-grid ep-grid-2">${learnerRows || '<p class="ep-empty-line">No learners are linked to this parent account yet.</p>'}</div></div></section>
      <div class="ep-split ep-panel-grid">
        <section class="ep-panel">${window.appShared.panelHeader("Upcoming classes and family activities", '<a class="ep-pill-link" href="#live-classes">Open classes ' + icon("arrow") + "</a>", "live classes")}<div class="ep-card ep-panel-body"><div class="ep-record-list">${sessionRows || '<p class="ep-empty-line">No upcoming classes or planned family activities.</p>'}</div></div></section>
        <section class="ep-panel">${window.appShared.panelHeader("Active family routines", '<a class="ep-pill-link" href="#family-planner">Open planner ' + icon("arrow") + "</a>", "calendar")}<div class="ep-card ep-panel-body"><div class="ep-record-list">${routineRows || '<p class="ep-empty-line">No active routines have been saved.</p>'}</div></div></section>
      </div>
      <section class="ep-panel">${window.appShared.panelHeader("Published assignments and exams", '<a class="ep-pill-link" href="#exams-reports">Open schoolwork ' + icon("arrow") + "</a>", "exam")}<div class="ep-card ep-panel-body"><div class="ep-record-list">${workRows || '<p class="ep-empty-line">No published schoolwork is assigned to linked learners.</p>'}</div></div></section>
      <div class="ep-grid ep-grid-3">
        ${epActionCard({ title: "Learning insights", text: "Goals, submissions and activity for each learner.", iconName: "chart", tone: "blue", href: "#family-insights", linkLabel: "Open insights" })}
        ${epActionCard({ title: "Family planning", text: "Routines, goals and activities for the family.", iconName: "calendar", tone: "teal", href: "#family-planner", linkLabel: "Open planner" })}
        ${epActionCard({ title: "Child access", text: "Add learners and manage their sign-in.", iconName: "user-plus", tone: "purple", href: "#family-setup", linkLabel: "Manage access" })}
      </div>`;
    app.innerHTML = window.appShared.renderShell(epPage(content), title, subtitle);
  } catch (error) {
    if (window.location.hash.slice(1) !== routeAtStart) return;
    app.innerHTML = window.appShared.renderShell(epPage(`<section class="ep-card ep-message"><h2>Family dashboard unavailable</h2><p role="alert">${escapeHtml(error.message)}</p><button class="ep-button ep-button-secondary" type="button" data-action="reload-workspace">Try again</button></section>`), title, "PRIVATE FAMILY DATA");
  }
}

export function summarizeCourseEnrollmentRequests(requests = {}) {
  const statuses = Object.values(requests);
  if (statuses.includes("Requested")) return "Requested";
  if (statuses.some((status) => status !== "Not requested")) return "Decision recorded · demo";
  return "Not requested";
}


export function renderParentPortalPage(route) {
  if (!["plan-subscription", "invoices"].includes(route)) return null;
  const billing = parentBillingState;
  const planLooks = [["book-open", "blue"], ["sparkles", "purple"], ["users", "teal"]];
  const activeSubscription = billing.subscriptions.find((subscription) => subscription.status === "active");
  const planOfferCards = billing.offers.map((offer, index) => {
    const [iconName, tone] = planLooks[index % planLooks.length];
    const onSale = offer.saleAmountPaisa != null && offer.effectiveAmountPaisa < offer.amountPaisa;
    const price = escapeHtml(formatPublicPlanPrice(onSale ? offer.effectiveAmountPaisa : offer.amountPaisa, offer.currency));
    const current = activeSubscription && [offer.name, offer.code].includes(activeSubscription.plan);
    return `<article class="ep-card ep-card-wave ep-plan-card ep-tone-${tone} ${current ? "ep-plan-current" : ""}">
      <div class="ep-card-top">${epIconBadge(iconName, tone)}<span class="ep-plan-badges">${current ? epBadge("Current plan", "green", "circle-check") : ""}${onSale ? epBadge("Sale", "orange") : current ? "" : epBadge("Monthly", tone)}</span></div>
      <h3>${escapeHtml(offer.name)}</h3>
      <p class="ep-price">${price}<span> / month</span>${onSale ? ` <s>${escapeHtml(formatPublicPlanPrice(offer.amountPaisa, offer.currency))}</s>` : ""}</p>
      <p>${escapeHtml(offer.description)}</p>
      ${offer.features.length ? `<ul class="ep-plan-features">${offer.features.map((feature) => `<li>${icon("circle-check")}${escapeHtml(feature)}</li>`).join("")}</ul>` : ""}
      ${epWave()}
    </article>`;
  }).join("");
  const planOfferContent = planOfferCards || (billing.loading
    ? epLoadingState("Loading available plans…")
    : '<p class="ep-empty-line">Plan offers could not be loaded.</p>');
  const billingError = billing.error ? epNotice("Billing records could not be refreshed", `${escapeHtml(billing.error)} <button class="ep-text-button" type="button" data-action="reload-parent-billing">Try again</button>`, { iconName: "warning", tone: "orange" }) : "";
  const subscriptionRows = billing.subscriptions.map((subscription) => epRecord({
    title: subscription.plan,
    detail: `${new Date(subscription.startsAt).toLocaleDateString()} – ${new Date(subscription.endsAt).toLocaleDateString()}`,
    iconName: "credit", tone: subscription.status === "active" ? "green" : "slate",
    badge: subscription.status,
  })).join("");
  const planHero = !billing.loadedAt || billing.error ? "" : `<section class="ep-portal-hero ep-plan-hero">
      <div><span>${activeSubscription ? "YOUR CURRENT PLAN" : "NO ACTIVE PLAN"}</span>
      <h2>${activeSubscription ? escapeHtml(activeSubscription.plan) : "Every feature is available"}</h2>
      <p>${activeSubscription ? `Active from ${escapeHtml(new Date(activeSubscription.startsAt).toLocaleDateString())} to ${escapeHtml(new Date(activeSubscription.endsAt).toLocaleDateString())}.` : "Plans are optional. You can use EduPilot without one."}</p></div>
      <a class="ep-button ep-button-secondary" href="#invoices">${icon("file-text")} View invoices</a>
    </section>`;
  const plans = `<div class="ep-notice ep-notice-line ep-tone-blue">${icon("shield")}<span>Plans are optional: every feature works without an active plan. Plan payments are not available at the moment.</span></div>${billingError}${planHero}<section class="ep-panel">${window.appShared.panelHeader("Monthly plans", "", "pricing")}<div class="ep-card ep-panel-body">${planOfferCards ? `<div class="ep-grid ep-grid-3">${planOfferContent}</div>` : planOfferContent}</div></section><section class="ep-panel">${window.appShared.panelHeader("Your active and past plans", "", "study plan")}<div class="ep-card ep-panel-body"><div class="ep-record-list">${subscriptionRows || '<p class="ep-empty-line">No plan has been activated on this account.</p>'}</div></div></section><div class="ep-actions"><a class="ep-button ep-button-secondary" href="#invoices">View invoices ${icon("arrow")}</a></div>`;
  const invoiceRows = billing.invoices.map((invoice) => {
    const refundRequests = billing.refundRequests.filter((refund) => Number(refund.invoice_id) === Number(invoice.id));
    const pendingRefund = refundRequests.some((refund) => refund.status === "pending");
    const approvedRefund = refundRequests.some((refund) => refund.status === "approved");
    const refundHistory = refundRequests.map((refund) => `<p class="ep-caption">Refund ${escapeHtml(refund.request_ref)} · ${escapeHtml(refund.status === "approved" ? "approved (payment not issued)" : refund.status)}${refund.finance_note ? ` · ${escapeHtml(refund.finance_note)}` : ""}</p>`).join("");
    const statusTone = { "status-complete": "green", "status-progress": "orange" }[invoiceStatusClass(invoice.status)] ?? "slate";
    return `<article class="ep-item-card ep-invoice-card">
      <header class="ep-record">
        <span class="ep-record-mark ep-tone-${statusTone === "slate" ? "orange" : statusTone}">${icon("file-text")}</span>
        <span class="ep-record-copy">
          <strong>${escapeHtml(invoice.invoice_ref)} · ${escapeHtml(invoice.plan)}</strong>
          <small>Created ${escapeHtml(new Date(invoice.created_at).toLocaleDateString())}</small>
        </span>
        <strong class="ep-invoice-amount">${escapeHtml(formatPublicPlanPrice(invoice.amount_paisa, invoice.currency))}</strong>
        <span class="ep-badge ${{ "status-complete": "ep-tone-green", "status-progress": "ep-tone-orange" }[invoiceStatusClass(invoice.status)] ?? "ep-tone-slate"}">${escapeHtml(formatInvoiceStatus(invoice.status))}</span>
      </header>
      ${refundHistory}
      ${!currentApiUser()?.is_demo && invoice.plan_code && invoice.status === "paid_manual" && !pendingRefund && !approvedRefund ? `<details class="ep-disclosure ep-refund-disclosure"><summary>${refundRequests.length ? "Request another refund" : "Request a refund"}</summary><form class="ep-form" data-form="invoice-refund-request" data-invoice-id="${escapeHtml(invoice.id)}"><label class="ep-field"><span>Reason for refund request</span><textarea name="reason" maxlength="1000" rows="2" required></textarea></label><div class="ep-form-footer"><p class="mock-feedback" role="status" aria-live="polite"></p><button class="ep-button ep-button-secondary" type="submit">${refundRequests.length ? "Submit another refund request" : "Request refund"}</button></div></form></details>` : pendingRefund ? '<p class="ep-caption">A refund request for this invoice is pending finance review.</p>' : approvedRefund ? '<p class="ep-caption">Finance approved this request; payment has not been issued through this app.</p>' : ""}
    </article>`;
  }).join("");
  const paidInvoices = billing.invoices.filter((invoice) => invoiceStatusClass(invoice.status) === "status-complete").length;
  const pendingInvoices = billing.invoices.filter((invoice) => String(invoice.status).includes("pending")).length;
  const openRefunds = billing.refundRequests.filter((refund) => refund.status === "pending").length;
  const invoiceSummary = billing.invoices.length ? `<div class="ep-grid ep-stats">
      ${epStat({ value: `${billing.invoices.length}`, label: billing.invoices.length === 1 ? "Invoice on your account" : "Invoices on your account", iconName: "file-text", tone: "blue" })}
      ${epStat({ value: `${paidInvoices}`, label: "Paid", iconName: "circle-check", tone: "teal" })}
      ${epStat({ value: `${pendingInvoices}`, label: "Pending", iconName: "clock", tone: "orange" })}
      ${epStat({ value: `${openRefunds}`, label: openRefunds === 1 ? "Refund request in review" : "Refund requests in review", iconName: "refresh", tone: "purple" })}
    </div>` : "";
  const invoices = `<div class="ep-notice ep-notice-line ep-tone-blue">${icon("shield")}<span>This is a record of invoices already on your account. No new plan invoices are being issued at the moment.</span></div>${billingError}${invoiceSummary}<section class="ep-panel">${window.appShared.panelHeader("Invoice history", '<span class="ep-panel-note">ACCOUNT RECORDS</span>')}<div class="ep-card ep-panel-body"><div class="ep-record-list">${invoiceRows || '<p class="ep-empty-line">No plan invoices yet.</p>'}</div></div></section><div class="ep-actions"><a class="ep-button ep-button-primary" href="#plan-subscription">Review plans ${icon("arrow")}</a></div>`;
  const pages = {
    "plan-subscription": { title: "Plans", subtitle: "OPTIONAL MONTHLY PLANS", content: epPage(plans) },
    invoices: { title: "Invoices", subtitle: "INVOICE HISTORY", content: epPage(invoices) },
  };
  return pages[route];
}

export let parentBillingState = {
  offers: [],
  invoices: [],
  refundRequests: [],
  subscriptions: [],
  loadedAt: 0,
  loading: false,
  error: "",
};
export let familyPlannerState = {
  routines: [],
  goals: [],
  expenses: [],
  activities: [],
  learners: [],
  leaderboardLearners: [],
  rewardRedemptions: [],
  leaderboardError: null,
  rewardRedemptionsError: null,
  leaderboardLoadedAt: 0,
  accountId: null,
  loadedAt: 0,
  loading: false,
  error: null,
};

export async function loadParentBillingData(route, force = false) {
  const cacheFresh = parentBillingState.loadedAt && Date.now() - parentBillingState.loadedAt < 30000;
  if (!force && cacheFresh) return;
  if (parentBillingState.loading) return;
  parentBillingState.loading = true;
  parentBillingState.error = "";
  try {
    const [siteContent, invoices, subscriptions, refunds] = await Promise.all([
      window.edupilotApi.request("/api/public/site-content"),
      window.edupilotApi.request("/api/invoices"),
      window.edupilotApi.request("/api/plan-subscriptions"),
      currentApiUser()?.role === "parent" && !currentApiUser()?.is_demo
        ? window.edupilotApi.request("/api/refunds")
        : Promise.resolve({ refunds: [] }),
    ]);
    parentBillingState.offers = Array.isArray(siteContent.planOffers) ? siteContent.planOffers : [];
    parentBillingState.invoices = Array.isArray(invoices.invoices) ? invoices.invoices : [];
    parentBillingState.refundRequests = Array.isArray(refunds.refunds) ? refunds.refunds : [];
    parentBillingState.subscriptions = Array.isArray(subscriptions.subscriptions) ? subscriptions.subscriptions : [];
    parentBillingState.loadedAt = Date.now();
  } catch (error) {
    parentBillingState.error = error.message;
    parentBillingState.loadedAt = Date.now();
    console.error("Unable to load parent billing data.", error);
  } finally {
    parentBillingState.loading = false;
    if (window.location.hash.slice(1) === route) window.render();
  }
}

export function renderFamilyPlannerPage(route) {
  const title = route === "parent-monitoring"
    ? "Parent monitoring and privacy"
    : route === "home-calendar" ? "Home learning calendar" : "Family planner";
  const subtitle = route === "parent-monitoring"
    ? "LIVE LEARNER PRIVACY · EXPLICIT LEADERBOARD CONSENT"
    : "FAMILY ROUTINES · GOALS · EXPENSES · ACTIVITIES";
  const data = familyPlannerState;
  const leaderboardConsentPanel = route === "parent-monitoring"
    ? `<section class="ep-panel">${window.appShared.panelHeader("Leaderboard privacy")}<div class="ep-card ep-panel-body">
        <p>Turning sharing on makes the chosen display name, XP and rank visible to all signed-in EduPilot users. Previously stored profile photos, date of birth, certificates, email and academic details stay private. You can revoke consent at any time.</p>
        <div class="ep-record-list">${data.leaderboardError
    ? `<p role="alert">Leaderboard privacy settings unavailable: ${escapeHtml(data.leaderboardError)}</p><button class="ep-button ep-button-secondary" type="button" data-planner-action="reload">Try again</button>`
    : data.leaderboardLearners.length
      ? data.leaderboardLearners.map((learner) => `<form class="ep-item-card ep-form" data-form="leaderboard-consent" data-learner-id="${escapeHtml(String(learner.learner_id))}"><div class="ep-learner-head">${epAvatar(learner.learner_name)}<span class="ep-record-copy"><strong>${escapeHtml(learner.learner_name)}</strong><small>${learner.opted_in ? "Sharing enabled" : "Not ranked"}${learner.has_profile_photo ? " · photo available" : " · default avatar"}</small></span>${epBadge(learner.opted_in ? "Sharing on" : "Private", learner.opted_in ? "green" : "slate")}</div><label class="ep-field"><span>Chosen leaderboard display name</span><input name="displayName" maxlength="40" value="${escapeHtml(learner.display_name || "")}" placeholder="Not the account email"></label><label class="ep-check"><input name="optIn" type="checkbox" ${learner.opted_in ? "checked" : ""}><span>Share display name, photo, XP and rank with all signed-in users</span></label><div class="ep-form-footer"><p class="mock-feedback" role="status" aria-live="polite"></p><button class="ep-button ep-button-secondary" type="submit">${learner.opted_in ? "Save privacy setting" : "Enable sharing"}</button></div></form>`).join("")
      : '<p class="ep-empty-line">No actively linked learner accounts are available to manage.</p>'}</div>
      </div></section>`
    : "";
  const rewardApprovalPanel = route === "parent-monitoring"
    ? `<section class="ep-panel">${window.appShared.panelHeader("Student in-app reward requests")}<div class="ep-card ep-panel-body">
        <p>Approve a learner’s request before coins are spent. Declined requests release their reserved coins. These rewards are in-app cosmetics only and have no cash value.</p>
        <div class="ep-record-list">${data.rewardRedemptionsError
    ? `<p role="alert">Reward requests unavailable: ${escapeHtml(data.rewardRedemptionsError)}</p>`
    : data.rewardRedemptions.length
      ? data.rewardRedemptions.map((request) => `<article class="ep-item-card"><div class="ep-row-head"><div class="ep-learner-head">${epAvatar(request.learner_name)}<span class="ep-record-copy"><strong>${escapeHtml(request.reward_title)}</strong><small>${escapeHtml(request.learner_name)}</small></span></div><span class="ep-badge ${request.status === "pending_parent" ? "ep-tone-orange" : request.status === "approved" ? "ep-tone-green" : "ep-tone-slate"}">${escapeHtml(request.status.replaceAll("_", " "))}</span></div>${epMetaChips([["star", `${Number(request.cost)} coins`], ["clock", `Requested ${new Date(request.created_at).toLocaleString()}`]])}${request.review_note ? `<p class="ep-caption">Review note: ${escapeHtml(request.review_note)}</p>` : ""}${request.status === "pending_parent" ? `<form class="ep-form" data-form="family-reward-redemption-review" data-redemption-id="${escapeHtml(request.id)}"><label class="ep-field"><span>Optional note</span><input name="note" maxlength="500"></label><div class="ep-form-footer"><p class="mock-feedback" role="status" aria-live="polite"></p><button class="ep-button ep-button-secondary" type="submit" name="decision" value="rejected">Decline</button><button class="ep-button ep-button-primary" type="submit" name="decision" value="approved">Approve and spend coins</button></div></form>` : ""}</article>`).join("")
      : '<p class="ep-empty-line">No student reward requests yet.</p>'}</div>
      </div></section>`
    : "";
  if (familyPlannerState.loading && familyPlannerState.accountId === currentApiUserId()) {
    return { title, subtitle, content: epLoading("Loading your family planner…") };
  }
  if (familyPlannerState.error) {
    const error = familyPlannerState.error;
    const plannerErrorPanel = `<section class="ep-card ep-message"><h2>Planner unavailable</h2><p>${escapeHtml(error.message)}</p><button class="ep-button ep-button-secondary" type="button" data-planner-action="reload">Try again</button></section>`;
    return { title, subtitle, content: epPage(`${plannerErrorPanel}${leaderboardConsentPanel}${rewardApprovalPanel}`) };
  }

  const weekdayNames = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  const now = new Date();
  const monthPrefix = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
  const monthExpenses = data.expenses
    .filter((expense) => String(expense.expenseDate).slice(0, 7) === monthPrefix)
    .reduce((total, expense) => total + Number(expense.amountPaisa || 0), 0);
  const upcoming = data.activities.filter((activity) =>
    activity.status === "planned" && Date.parse(activity.startsAt) >= Date.now()).length;
  const learnerOptions = `<option value="">Entire family</option>${data.learners.map((learner) =>
    `<option value="${escapeHtml(String(learner.id))}">${escapeHtml(learner.name)}</option>`).join("")}`;
  const categoryOptions = (categories) => categories.map((category) =>
    `<option>${escapeHtml(category)}</option>`).join("");
  const recordActions = (type, id, action, label, extra = "") =>
    `<button class="ep-button ep-button-secondary" type="button" data-planner-action="${action}" data-planner-type="${type}" data-planner-id="${escapeHtml(id)}" ${extra}>${label}</button>`;
  const recordLooks = { routine: ["clock", "purple"], goal: ["target", "blue"], activity: ["calendar", "teal"], expense: ["credit", "orange"] };
  const record = (type, titleText, detail, status, controls = "") => epRecord({
    title: titleText, detail, iconName: recordLooks[type][0], tone: recordLooks[type][1], badge: status,
    badgeTone: ["completed", "active"].includes(status) ? "green" : status === "planned" ? "blue" : "slate", actions: controls,
  });
  const empty = (message) => `<p class="ep-empty-line">${message}</p>`;
  const routines = data.routines.map((item) => {
    const days = item.weekdays.map((day) => weekdayNames[day]).join(", ");
    const controls = `${recordActions("routine", item.id, "toggle-routine", item.isActive ? "Pause" : "Resume", `data-active="${String(!item.isActive)}"`)}${recordActions("routine", item.id, "delete", "Delete")}`;
    return record("routine", item.title, `${days} · ${String(item.timeOfDay).slice(0, 5)} · ${item.durationMinutes} min · ${item.learnerName || "Entire family"}${item.supportNote ? ` · ${item.supportNote}` : ""}`, item.isActive ? "active" : "paused", controls);
  }).join("");
  const goals = data.goals.map((item) => {
    const controls = `${recordActions("goal", item.id, "set-goal-status", item.status === "completed" ? "Reopen" : "Complete", `data-status="${item.status === "completed" ? "active" : "completed"}"`)}${recordActions("goal", item.id, "delete", "Delete")}`;
    return record("goal", item.title, `${item.category} · ${item.target} · review ${item.reviewDate || "not scheduled"} · ${item.learnerName || "Entire family"}${item.supportNote ? ` · ${item.supportNote}` : ""}`, item.status, controls);
  }).join("");
  const activities = data.activities.map((item) => {
    const controls = `${item.status !== "completed" ? recordActions("activity", item.id, "set-activity-status", "Complete", 'data-status="completed"') : ""}${item.status !== "cancelled" ? recordActions("activity", item.id, "set-activity-status", "Cancel", 'data-status="cancelled"') : ""}${recordActions("activity", item.id, "delete", "Delete")}`;
    return record("activity", item.title, `${new Date(item.startsAt).toLocaleString()} · ${item.category} · ${item.durationMinutes} min · ${item.learnerName || "Entire family"}${item.note ? ` · ${item.note}` : ""}`, item.status, controls);
  }).join("");
  const expenses = data.expenses.map((item) => {
    const amount = (Number(item.amountPaisa) / 100).toLocaleString("en-PK", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    const controls = recordActions("expense", item.id, "delete", "Delete");
    return record("expense", item.title, `PKR ${amount} · ${item.category} · ${String(item.expenseDate).slice(0, 10)} · ${item.learnerName || "Entire family"}${item.note ? ` · ${item.note}` : ""}`, "recorded", controls);
  }).join("");
  const days = [["1", "Mon"], ["2", "Tue"], ["3", "Wed"], ["4", "Thu"], ["5", "Fri"], ["6", "Sat"], ["0", "Sun"]];

  const content = `<div class="ep-notice ep-notice-line ep-tone-blue">${icon("shield")}<span>Planner entries are saved in PostgreSQL under your family account. They are separate from Home School admin-managed attendance and do not sync with external calendars. Existing fictional sample entries were not imported.</span></div>
    <div class="ep-grid ep-stats">${epStat({ value: `${data.routines.filter((item) => item.isActive).length}`, label: "Active weekly routines", iconName: "calendar-check", tone: "teal" })}${epStat({ value: `${data.goals.filter((item) => item.status === "active").length}`, label: "Active family goals", iconName: "target", tone: "purple" })}${epStat({ value: `${upcoming}`, label: "Upcoming activities", iconName: "video", tone: "teal" })}${epStat({ value: `PKR ${(monthExpenses / 100).toLocaleString("en-PK", { maximumFractionDigits: 2 })}`, label: "Expenses this month", iconName: "credit", tone: "orange" })}</div>
    ${route === "parent-monitoring" ? `<div class="ep-split ep-panel-grid ep-monitor-grid">${leaderboardConsentPanel}${rewardApprovalPanel}</div>` : ""}
    <div class="ep-split ep-panel-grid">
      <section class="ep-panel">${window.appShared.panelHeader("Create a weekly routine", "", "calendar")}<div class="ep-card ep-panel-body"><form class="ep-form" data-form="family-planner" data-planner-kind="routine"><div class="ep-fields">
        <label class="ep-field"><span>Routine name</span><input name="title" maxlength="120" required></label>
        <label class="ep-field"><span>Category</span><select name="category">${categoryOptions(["Learning", "Reading", "Movement", "Break", "Family time", "Other"])}</select></label>
        <fieldset class="ep-field family-planner-days"><legend>Repeat on</legend>${days.map(([value, label]) => `<label><input type="checkbox" name="weekdays" value="${value}"><span>${label}</span></label>`).join("")}</fieldset>
        <label class="ep-field"><span>Start time</span><input type="time" name="time" required></label>
        <label class="ep-field"><span>Duration (minutes)</span><input type="number" name="durationMinutes" min="5" max="480" value="30" required></label>
        <label class="ep-field"><span>For learner</span><select name="learnerId">${learnerOptions}</select></label>
        <label class="ep-field"><span>Support note</span><input name="supportNote" maxlength="500"></label>
      </div><div class="ep-form-footer"><p class="mock-feedback" role="status" aria-live="polite"></p><button class="ep-button ep-button-primary" type="submit">Save routine</button></div></form><div class="ep-record-list">${routines || empty("No weekly routines yet.")}</div></div></section>
      <section class="ep-panel">${window.appShared.panelHeader("Add a family goal")}<div class="ep-card ep-panel-body"><form class="ep-form" data-form="family-planner" data-planner-kind="goal"><div class="ep-fields">
        <label class="ep-field"><span>Goal</span><input name="title" maxlength="120" required></label>
        <label class="ep-field"><span>Category</span><select name="category">${categoryOptions(["Study hours", "Lesson completion", "Homework", "Reading", "Offline activity", "Wellbeing"])}</select></label>
        <label class="ep-field"><span>Target</span><input name="target" maxlength="240" placeholder="A measurable family target" required></label>
        <label class="ep-field"><span>Review date</span><input name="reviewDate" type="date"></label>
        <label class="ep-field"><span>For learner</span><select name="learnerId">${learnerOptions}</select></label>
        <label class="ep-field"><span>Support note</span><input name="supportNote" maxlength="500"></label>
      </div><div class="ep-form-footer"><p class="mock-feedback" role="status" aria-live="polite"></p><button class="ep-button ep-button-primary" type="submit">Save goal</button></div></form><div class="ep-record-list">${goals || empty("No family goals yet.")}</div></div></section>
      <section class="ep-panel">${window.appShared.panelHeader("Plan or log an activity", "", "learning activity")}<div class="ep-card ep-panel-body"><form class="ep-form" data-form="family-planner" data-planner-kind="activity"><div class="ep-fields">
        <label class="ep-field"><span>Activity</span><input name="title" maxlength="120" required></label>
        <label class="ep-field"><span>Category</span><select name="category">${categoryOptions(["Learning", "Reading", "Movement", "Creative", "Family", "Other"])}</select></label>
        <label class="ep-field"><span>Date and time</span><input name="startsAt" type="datetime-local" required></label>
        <label class="ep-field"><span>Duration (minutes)</span><input name="durationMinutes" type="number" min="5" max="480" value="30" required></label>
        <label class="ep-field"><span>For learner</span><select name="learnerId">${learnerOptions}</select></label>
        <label class="ep-field"><span>Notes</span><input name="note" maxlength="500"></label>
      </div><div class="ep-form-footer"><p class="mock-feedback" role="status" aria-live="polite"></p><button class="ep-button ep-button-primary" type="submit">Save activity</button></div></form><div class="ep-record-list">${activities || empty("No activities scheduled or logged yet.")}</div></div></section>
      <section class="ep-panel">${window.appShared.panelHeader("Record a learning expense")}<div class="ep-card ep-panel-body"><form class="ep-form" data-form="family-planner" data-planner-kind="expense"><div class="ep-fields">
        <label class="ep-field"><span>Description</span><input name="title" maxlength="120" required></label>
        <label class="ep-field"><span>Category</span><select name="category">${categoryOptions(["Books and materials", "Tutor", "Trips and transport", "Activities", "Other"])}</select></label>
        <label class="ep-field"><span>Amount (PKR)</span><input name="amountPkr" type="number" min="0" max="9999999.99" step="0.01" required></label>
        <label class="ep-field"><span>Date</span><input name="expenseDate" type="date" required></label>
        <label class="ep-field"><span>For learner</span><select name="learnerId">${learnerOptions}</select></label>
        <label class="ep-field"><span>Notes</span><input name="note" maxlength="500"></label>
      </div><div class="ep-form-footer"><p class="mock-feedback" role="status" aria-live="polite"></p><button class="ep-button ep-button-primary" type="submit">Save expense</button></div></form><div class="ep-record-list">${expenses || empty("No expenses recorded yet.")}</div></div></section>
    </div>`;
  return { title, subtitle, content: epPage(content) };
}

export async function loadFamilyPlannerPage(route, force = false) {
  if (!["family-planner", "home-calendar", "parent-monitoring"].includes(route)
    || currentApiUser()?.role !== "parent") return;
  const accountId = currentApiUserId();
  const cacheFresh = familyPlannerState.accountId === accountId
    && familyPlannerState.loadedAt && Date.now() - familyPlannerState.loadedAt < 10000
    && (route !== "parent-monitoring"
      || (familyPlannerState.leaderboardLoadedAt && Date.now() - familyPlannerState.leaderboardLoadedAt < 10000));
  if (!force && cacheFresh) {
    const page = renderFamilyPlannerPage(route);
    document.querySelector("#app").innerHTML = window.appShared.renderShell(page.content, page.title, page.subtitle);
    return;
  }
  if (familyPlannerState.loading && familyPlannerState.accountId === accountId) {
    const loadingPage = renderFamilyPlannerPage(route);
    document.querySelector("#app").innerHTML = window.appShared.renderShell(loadingPage.content, loadingPage.title, loadingPage.subtitle);
    return;
  }
  familyPlannerState.accountId = accountId;
  familyPlannerState.loading = true;
  familyPlannerState.error = null;
  if (route === "parent-monitoring") {
    familyPlannerState.leaderboardLearners = [];
    familyPlannerState.leaderboardError = null;
    familyPlannerState.rewardRedemptions = [];
    familyPlannerState.rewardRedemptionsError = null;
    familyPlannerState.leaderboardLoadedAt = 0;
  }
  const loadingPage = renderFamilyPlannerPage(route);
  document.querySelector("#app").innerHTML = window.appShared.renderShell(loadingPage.content, loadingPage.title, loadingPage.subtitle);
  try {
    const [plannerResult, leaderboardConsentResult, rewardRedemptionsResult] = await Promise.allSettled([
      window.edupilotApi.request("/api/family/planner"),
      route === "parent-monitoring"
        ? window.edupilotApi.request("/api/family/leaderboard-consent")
        : Promise.resolve({ learners: [] }),
      route === "parent-monitoring"
        ? window.edupilotApi.request("/api/family/student-reward-redemptions")
        : Promise.resolve({ redemptions: [] }),
    ]);
    if (currentApiUserId() !== accountId) return;
    if (plannerResult.status === "fulfilled") {
      const result = plannerResult.value;
      familyPlannerState.routines = Array.isArray(result.routines) ? result.routines : [];
      familyPlannerState.goals = Array.isArray(result.goals) ? result.goals : [];
      familyPlannerState.expenses = Array.isArray(result.expenses) ? result.expenses : [];
      familyPlannerState.activities = Array.isArray(result.activities) ? result.activities : [];
      familyPlannerState.learners = Array.isArray(result.learners) ? result.learners : [];
      familyPlannerState.error = null;
    } else {
      familyPlannerState.error = plannerResult.reason;
    }
    if (route === "parent-monitoring") {
      if (leaderboardConsentResult.status === "fulfilled") {
        familyPlannerState.leaderboardLearners = Array.isArray(leaderboardConsentResult.value.learners)
          ? leaderboardConsentResult.value.learners
          : [];
        familyPlannerState.leaderboardError = null;
      } else {
        familyPlannerState.leaderboardError = leaderboardConsentResult.reason?.message || "Unable to load privacy settings.";
      }
      if (rewardRedemptionsResult.status === "fulfilled") {
        familyPlannerState.rewardRedemptions = Array.isArray(rewardRedemptionsResult.value.redemptions)
          ? rewardRedemptionsResult.value.redemptions
          : [];
        familyPlannerState.rewardRedemptionsError = null;
      } else {
        familyPlannerState.rewardRedemptionsError = rewardRedemptionsResult.reason?.message || "Unable to load student reward requests.";
      }
      familyPlannerState.leaderboardLoadedAt = Date.now();
    }
    familyPlannerState.loadedAt = Date.now();
  } catch (error) {
    if (familyPlannerState.accountId === accountId) {
      familyPlannerState.error = error;
      familyPlannerState.loadedAt = Date.now();
    }
  } finally {
    if (familyPlannerState.accountId === accountId) familyPlannerState.loading = false;
    const activeRoute = window.location.hash.slice(1);
    if (["family-planner", "home-calendar", "parent-monitoring"].includes(activeRoute)
      && currentApiUserId() === accountId) {
      const page = renderFamilyPlannerPage(activeRoute);
      document.querySelector("#app").innerHTML = window.appShared.renderShell(page.content, page.title, page.subtitle);
    }
  }
}

export async function handleFamilyPlannerForm(form) {
  const route = window.location.hash.slice(1);
  const accountId = currentApiUserId();
  const feedback = form.querySelector(".mock-feedback");
  const button = form.querySelector('button[type="submit"]');
  const values = new FormData(form);
  const kind = form.dataset.plannerKind;
  const learnerId = String(values.get("learnerId") || "");
  const body = {
    title: String(values.get("title") || "").trim(),
    category: String(values.get("category") || ""),
    learnerId: learnerId || null,
  };
  let endpoint = "";

  if (kind === "routine") {
    endpoint = "/api/family/planner/routines";
    body.weekdays = values.getAll("weekdays").map(String);
    body.time = String(values.get("time") || "");
    body.durationMinutes = Number(values.get("durationMinutes"));
    body.supportNote = String(values.get("supportNote") || "").trim();
  } else if (kind === "goal") {
    endpoint = "/api/family/planner/goals";
    body.target = String(values.get("target") || "").trim();
    body.reviewDate = String(values.get("reviewDate") || "");
    body.supportNote = String(values.get("supportNote") || "").trim();
  } else if (kind === "activity") {
    endpoint = "/api/family/planner/activities";
    const startsAt = new Date(String(values.get("startsAt") || ""));
    if (Number.isNaN(startsAt.getTime())) {
      if (feedback) feedback.textContent = "Choose a valid activity date and time.";
      return;
    }
    body.startsAt = startsAt.toISOString();
    body.durationMinutes = Number(values.get("durationMinutes"));
    body.note = String(values.get("note") || "").trim();
  } else if (kind === "expense") {
    endpoint = "/api/family/planner/expenses";
    body.amountPkr = String(values.get("amountPkr") || "");
    body.expenseDate = String(values.get("expenseDate") || "");
    body.note = String(values.get("note") || "").trim();
  } else {
    return;
  }

  if (button) button.disabled = true;
  if (feedback) feedback.textContent = "Saving to your family account…";
  try {
    await window.edupilotApi.request(endpoint, { method: "POST", body: JSON.stringify(body) });
    familyPlannerState.loadedAt = 0;
    window.appShared.showDemoToast("Planner record saved.");
    if (currentApiUserId() === accountId
      && ["family-planner", "home-calendar", "parent-monitoring"].includes(window.location.hash.slice(1))) {
      await loadFamilyPlannerPage(window.location.hash.slice(1), true);
    }
  } catch (error) {
    if (feedback) feedback.textContent = error.message;
    if (button) button.disabled = false;
  }
}

export async function handleFamilyPlannerAction(button) {
  const accountId = currentApiUserId();
  const action = button.dataset.plannerAction;
  const type = button.dataset.plannerType;
  const id = button.dataset.plannerId;
  if (action === "reload") {
    familyPlannerState.loadedAt = 0;
    familyPlannerState.error = null;
    await loadFamilyPlannerPage(window.location.hash.slice(1), true);
    return;
  }
  const routes = {
    routine: "/api/family/planner/routines",
    goal: "/api/family/planner/goals",
    expense: "/api/family/planner/expenses",
    activity: "/api/family/planner/activities",
  };
  const base = routes[type];
  if (!base || !id) return;
  let method = "DELETE";
  let body;
  if (action === "toggle-routine" && type === "routine") {
    method = "PATCH";
    body = { isActive: button.dataset.active === "true" };
  } else if (action === "set-goal-status" && type === "goal") {
    method = "PATCH";
    body = { status: button.dataset.status };
  } else if (action === "set-activity-status" && type === "activity") {
    method = "PATCH";
    body = { status: button.dataset.status };
  } else if (action !== "delete") {
    return;
  }
  if (method === "DELETE" && !window.confirm("Delete this family planner record? This cannot be undone.")) return;
  button.disabled = true;
  try {
    await window.edupilotApi.request(`${base}/${encodeURIComponent(id)}`, {
      method,
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    familyPlannerState.loadedAt = 0;
    window.appShared.showDemoToast(method === "DELETE" ? "Planner record deleted." : "Planner record updated.");
    if (currentApiUserId() === accountId
      && ["family-planner", "home-calendar", "parent-monitoring"].includes(window.location.hash.slice(1))) {
      await loadFamilyPlannerPage(window.location.hash.slice(1), true);
    }
  } catch (error) {
    window.appShared.showDemoToast(error.message);
    button.disabled = false;
  }
}



export function renderHomeBlocks(blocks, controls = true) {
  return `<div class="ep-record-list">${blocks.map((block, index) => {
    const complete = block.status === "Complete";
    return epRecord({
      title: `${block.time} · ${block.title}`, detail: block.subject,
      iconName: complete ? "check" : "clock", tone: complete ? "green" : "blue", badge: block.status,
      actions: controls && !complete ? `<button class="ep-button ep-button-secondary" type="button" data-home-block="${index}" data-home-action="complete-block">Complete</button><button class="ep-button ep-button-secondary" type="button" aria-label="Reschedule activity" data-home-block="${index}" data-home-action="reschedule-block">${icon("calendar")}</button>` : "",
    });
  }).join("")}</div>`;
}

const homeSetupStepList = [
  { route: "home-onboarding", label: "Learner profile" },
  { route: "home-consents", label: "Family permissions" },
  { route: "home-baseline", label: "Baseline check" },
  { route: "home-ilp", label: "Learning plan" },
];

function homeSetupStatus(state) {
  return {
    "home-onboarding": state.guardianVerified ? ["done", "Saved"] : ["todo", "Not started"],
    "home-consents": state.consentComplete
      ? ["done", "Complete"]
      : Object.keys(state.consents || {}).length ? ["active", "Required choices missing"] : ["todo", "Not started"],
    "home-baseline": state.baselineComplete ? ["done", "Complete"] : ["todo", "Not started"],
    "home-ilp": state.ilpStatus === "Approved"
      ? ["done", "Approved"]
      : state.ilpStatus === "Proposed" ? ["active", "Awaiting your approval"] : ["todo", "Not proposed yet"],
  };
}

/* Setup progress across the four guardian steps; every value comes from the saved Home School state. */
function renderHomeSetupSteps(state, route) {
  const status = homeSetupStatus(state);
  const done = homeSetupStepList.filter((step) => status[step.route][0] === "done").length;
  const percent = Math.round((done / homeSetupStepList.length) * 100);
  const summary = done === homeSetupStepList.length
    ? "All setup steps are complete"
    : done ? `${done} of ${homeSetupStepList.length} steps complete` : "Start with the learner profile";
  return `<nav class="ep-card ep-home-steps" aria-label="Home School setup steps">
    <div class="ep-home-steps-head"><strong>Family setup</strong><span>${summary}</span></div>
    <div class="ep-home-steps-bar" aria-hidden="true"><i style="width:${percent}%"></i></div>
    <ol>${homeSetupStepList.map((step, index) => {
      const [kind, label] = status[step.route];
      const current = step.route === route;
      return `<li class="is-${kind}${current ? " is-current" : ""}"><a href="#${step.route}"${current ? ' aria-current="step"' : ""}><span class="ep-home-step-mark">${kind === "done" ? icon("check") : index + 1}</span><span class="ep-home-step-copy"><strong>${step.label}</strong><small>${label}</small></span></a></li>`;
    }).join("")}</ol>
  </nav>`;
}

/* Warns when an earlier step is missing; the form handlers refuse to save in the same cases. */
function renderHomeStepGate(state, route) {
  const missing = [];
  if (route !== "home-onboarding" && !state.guardianVerified) missing.push(["learner profile", "home-onboarding"]);
  if (["home-baseline", "home-ilp"].includes(route) && !state.consentComplete) missing.push(["required permissions", "home-consents"]);
  if (route === "home-ilp" && !state.baselineComplete) missing.push(["baseline check", "home-baseline"]);
  if (!missing.length) return "";
  const links = missing.map(([label, href]) => `<a href="#${href}">${label}</a>`).join(", ");
  return `<div class="ep-notice ep-notice-line ep-tone-orange">${icon("warning")}<span>Finish these steps first: ${links}. This step cannot be saved until then.</span></div>`;
}

function homeStatusRow({ label, value, tone = "blue", iconName = "shield", action = "" }) {
  return `<div class="home-approval-row"><span class="ep-record-mark ep-tone-${tone}">${icon(iconName)}</span><span>${escapeHtml(label)}</span>${epBadge(value, tone)}${action}</div>`;
}

function formatHomeDate(value) {
  const date = new Date(`${value}T00:00:00`);
  return value && !Number.isNaN(date.getTime())
    ? date.toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" })
    : "date not set";
}

function homeEnrollmentTone(status) {
  if (status === "Draft") return "slate";
  if (status === "Consent incomplete") return "orange";
  return "green";
}

export function renderHomeSchoolPage(route) {
  const state = readHomeschoolState();
  const unfinished = state.blocks.filter((block) => block.status !== "Complete").length;
  const approvedEntries = state.portfolio.filter((entry) => entry.status === "Parent verified").length;
  const pendingEntries = state.portfolio.filter((entry) => entry.status !== "Parent verified").length;
  const completedBlocks = state.blocks.length - unfinished;
  const profile = state.childProfile || null;
  const ilp = state.ilp || null;
  const consentItems = [
    ["childAccount", "Child account and learning profile", "user-round", "teal", true],
    ["aiLearning", "AI-assisted learning within age policies", "sparkles", "purple", false],
    ["teacherSessions", "Teacher and mentor sessions", "video", "blue", false],
    ["recordings", "Class recordings", "play-circle", "orange", false],
    ["messaging", "Platform messaging", "message", "blue", false],
    ["dataRetention", "Learning record retention policy", "folder-open", "teal", true],
  ];
  const consentsSaved = Object.keys(state.consents || {}).length > 0;
  const consentsOn = consentItems.filter(([name]) => state.consents?.[name]).length;
  const baselineItems = [
    ["Literacy and reading", "book-open", "blue"],
    ["Numeracy", "chart-no-axes-column-increasing", "teal"],
    ["Science reasoning", "activity", "purple"],
    ["Language and writing", "file", "orange"],
  ];
  const examChecks = [
    ["Jurisdiction and exam board recorded", Boolean(state.examPathway?.jurisdiction && state.examPathway?.board)],
    ["Private-candidate eligibility status", state.examPathway?.eligibility === "Provider confirmed"],
    ["Provider source and review date recorded", Boolean(state.examPathway?.source && state.examPathway?.reviewedOn)],
  ];
  const examDone = examChecks.filter(([, done]) => done).length;
  const ilpTone = state.ilpStatus === "Approved" ? "green" : state.ilpStatus === "Proposed" ? "orange" : "slate";
  const ilpLabel = state.ilpStatus === "Draft" ? "Not proposed yet" : state.ilpStatus;
  const selectedOption = (current, value) => (current === value ? " selected" : "");
  const pages = {
    "home-onboarding": {
      title: "Family and learner setup",
      subtitle: "HOME SCHOOL ENROLLMENT · GUARDIAN-MANAGED",
      content: `<div class="ep-notice ep-notice-line ep-tone-blue">${icon("shield")}<span>Collect only necessary information. Eligibility and examination guidance must be verified with the relevant local authority.</span></div>${renderHomeSetupSteps(state, route)}<div class="ep-split ep-panel-grid ep-home-split"><section class="ep-panel">${window.appShared.panelHeader("Create a demo learner profile")}<div class="ep-card ep-panel-body"><form class="ep-form" data-form="home-workflow" data-home-flow="onboarding"><div class="ep-fields"><label class="ep-field"><span>Child display name</span><input name="childName" value="${escapeHtml(profile?.childName ?? "")}" placeholder="Child's name" required></label><label class="ep-field"><span>Age band</span><select name="ageBand">${["8–10", "11–14", "15–17"].map((item) => `<option${selectedOption(profile?.ageBand ?? "11–14", item)}>${item}</option>`).join("")}</select></label><label class="ep-field"><span>Learning pathway</span><select name="pathway">${["Home education core", "Hybrid schooling", "Tuition support", "Exam preparation"].map((item) => `<option${selectedOption(profile?.pathway ?? "Home education core", item)}>${item}</option>`).join("")}</select></label><label class="ep-field"><span>Curriculum / level</span><input name="curriculum" value="${escapeHtml(profile?.curriculum ?? "")}" placeholder="e.g. Sindh Board · Grade 7"></label><label class="ep-field"><span>Languages</span><input name="languages" value="${escapeHtml(profile?.languages ?? "English, Urdu")}"></label><label class="ep-field"><span>Adult supervision availability</span><select name="supervision">${["Parent available for key activities", "Scheduled caregiver support"].map((item) => `<option${selectedOption(profile?.supervision ?? "Parent available for key activities", item)}>${item}</option>`).join("")}</select></label></div><div class="ep-form-footer"><p class="mock-feedback" role="status"></p><button class="ep-button ep-button-primary" type="submit">Save learner profile ${icon("arrow")}</button></div></form></div></section><aside class="ep-panel">${window.appShared.panelHeader("Enrollment status")}<div class="ep-card ep-panel-body">${homeStatusRow({ label: "Enrollment state", value: state.enrollmentStatus, tone: homeEnrollmentTone(state.enrollmentStatus), iconName: "users" })}${profile?.childName ? `<div class="ep-learner-head">${epAvatar(profile.childName)}<span class="ep-record-copy"><strong>${escapeHtml(profile.childName)}</strong><small>${escapeHtml(profile.ageBand || "")} years · ${escapeHtml(profile.pathway || "")}</small></span></div>${epMetaChips([["book-open", profile.curriculum || "Curriculum not set"], ["message", profile.languages || "Languages not set"], ["users", profile.supervision || "Supervision not set"]])}` : state.guardianVerified ? '<p class="ep-caption">Profile details are not available in this browser.</p>' : '<p class="ep-empty-line">No learner profile saved yet.</p>'}<a class="ep-pill-link" href="#home-consents">Next: family permissions ${icon("arrow")}</a></div></aside></div>`,
    },
    "home-consents": {
      title: "Consent and family permissions",
      subtitle: "SEPARATE, REVOCABLE GUARDIAN CHOICES",
      content: `<div class="ep-notice ep-notice-line ep-tone-blue">${icon("shield")}<span>Each consent is a separate demo choice; nothing is recorded by a service. In production, policy versions, grant/revoke times, and child-specific settings must be auditable.</span></div>${renderHomeSetupSteps(state, route)}${renderHomeStepGate(state, route)}<section class="ep-panel">${window.appShared.panelHeader("Choose demo permissions", consentsSaved ? `<span class="ep-panel-note">${consentsOn} OF ${consentItems.length} ALLOWED</span>` : "")}<div class="ep-card ep-panel-body"><form class="ep-form" data-form="home-workflow" data-home-flow="consents"><div class="ep-choice-list">${consentItems.map(([name, label, iconName, tone, required]) => `<label class="ep-choice ep-choice-rich"><input type="checkbox" name="${name}" ${state.consents?.[name] ? "checked" : ""}><span class="ep-record-mark ep-tone-${tone}">${icon(iconName)}</span><span class="ep-choice-copy"><strong>${label}</strong><small>${required ? "Needed to finish setup. You can change it later." : "Optional. You can change it at any time."}</small></span>${epBadge(required ? "Required" : "Optional", required ? "blue" : "slate")}</label>`).join("")}</div><div class="ep-form-footer"><p class="mock-feedback" role="status"></p><button class="ep-button ep-button-primary" type="submit">Save consent choices ${icon("arrow")}</button></div></form>${homeStatusRow({ label: "Current state", value: state.enrollmentStatus, tone: homeEnrollmentTone(state.enrollmentStatus), iconName: "shield", action: state.consentComplete ? `<a class="ep-pill-link" href="#home-baseline">Next: baseline check ${icon("arrow")}</a>` : "" })}</div></section>`,
    },
    "home-baseline": {
      title: "Baseline learning check",
      subtitle: "SAMPLE STARTING POINT · NOT A GRADE",
      content: `<div class="ep-notice ep-notice-line ep-tone-blue">${icon("help")}<span>These checks only mark the demo baseline step complete; they do not score a child or create validated academic evidence.</span></div>${renderHomeSetupSteps(state, route)}${renderHomeStepGate(state, route)}<div class="ep-split ep-panel-grid ep-home-split"><section class="ep-panel">${window.appShared.panelHeader("Choose baseline areas", `<span class="ep-panel-note">${state.baselineComplete ? "COMPLETE" : "NOT STARTED"}</span>`)}<div class="ep-card ep-panel-body"><form class="ep-form" data-form="home-workflow" data-home-flow="baseline"><div class="ep-choice-list">${baselineItems.map(([label, iconName, tone], index) => `<label class="ep-choice ep-choice-rich"><input type="checkbox" name="baseline-${index}" ${!Array.isArray(state.baselineAreas) || state.baselineAreas.includes(`baseline-${index}`) ? "checked" : ""}><span class="ep-record-mark ep-tone-${tone}">${icon(iconName)}</span><span class="ep-choice-copy"><strong>${label}</strong><small>Short age-appropriate activity · sample only</small></span></label>`).join("")}</div><div class="ep-form-footer"><p class="mock-feedback" role="status"></p><button class="ep-button ep-button-primary" type="submit">Complete sample baseline ${icon("arrow")}</button></div></form>${state.baselineComplete ? homeStatusRow({ label: "Baseline step", value: "Complete · no score created", tone: "green", iconName: "clipboard-check", action: `<a class="ep-pill-link" href="#home-ilp">Next: learning plan ${icon("arrow")}</a>` }) : ""}</div></section><aside class="ep-panel">${window.appShared.panelHeader("Optional observations")}<div class="ep-card ep-panel-body"><p>Parents and teachers can add context without turning observations into formal test scores.</p><form class="ep-form" data-form="home-workflow" data-home-flow="observation"><label class="ep-field"><span>Learning context note</span><textarea name="observation" rows="4" placeholder="Optional support or learning context">${escapeHtml(state.parentObservation ?? "")}</textarea></label><div class="ep-form-footer"><p class="mock-feedback" role="status"></p><button class="ep-button ep-button-secondary" type="submit">Save demo note</button></div></form></div></aside></div>`,
    },
    "home-ilp": {
      title: "Individual Learning Plan",
      subtitle: "DRAFT GOALS · GUARDIAN / MENTOR APPROVAL",
      content: `<div class="ep-notice ep-notice-line ep-tone-blue">${icon("help")}<span>Goals and workload are fictional. An approved ILP must map goals to an approved, versioned curriculum and account for accommodations.</span></div>${renderHomeSetupSteps(state, route)}${renderHomeStepGate(state, route)}<div class="ep-split ep-panel-grid ep-home-split"><section class="ep-panel">${window.appShared.panelHeader("Propose a weekly plan", `<span class="ep-panel-note">STATUS · ${escapeHtml(state.ilpStatus.toUpperCase())}</span>`)}<div class="ep-card ep-panel-body"><form class="ep-form" data-form="home-workflow" data-home-flow="ilp"><div class="ep-fields"><label class="ep-field"><span>Curriculum objective</span><select name="objective">${["Mathematics · fractions", "Reading · comprehension", "Science · observations"].map((item) => `<option${selectedOption(ilp?.objective, item)}>${item}</option>`).join("")}</select></label><label class="ep-field"><span>Weekly learning time (minutes)</span><input type="number" name="weeklyMinutes" min="30" max="1800" value="${escapeHtml(ilp?.weeklyMinutes ?? "900")}"></label><label class="ep-field"><span>Target review date</span><input type="date" name="reviewAt" value="${escapeHtml(ilp?.reviewAt ?? "2026-11-01")}"></label><label class="ep-field"><span>Offline activity target per week</span><input type="number" name="offlineTargets" min="0" max="14" value="${escapeHtml(ilp?.offlineTargets ?? "3")}"></label><label class="ep-check"><input type="checkbox" name="support" ${!ilp || ilp.support ? "checked" : ""}><span>Include parent-supervised project and accessibility supports</span></label></div><div class="ep-form-footer"><p class="mock-feedback" role="status"></p><button class="ep-button ep-button-primary" type="submit">Save proposed ILP ${icon("arrow")}</button></div></form></div></section><aside class="ep-panel">${window.appShared.panelHeader("Plan approval")}<div class="ep-card ep-panel-body">${homeStatusRow({ label: "Parent approval", value: ilpLabel, tone: ilpTone, iconName: "shield" })}${ilp ? epMetaChips([["target", ilp.objective || "Objective not set"], ["clock", `${ilp.weeklyMinutes || "—"} min a week`], ["activity", `${ilp.offlineTargets ?? "—"} offline activities a week`], ["calendar", `Review ${formatHomeDate(ilp.reviewAt)}`]]) : state.ilpStatus === "Draft" ? '<p class="ep-empty-line">No plan proposed yet.</p>' : '<p class="ep-caption">Plan details are not available in this browser.</p>'}${state.ilpStatus === "Proposed" ? `<button class="ep-button ep-button-primary" type="button" data-home-action="approve-ilp">Approve sample plan ${icon("arrow")}</button>` : ""}${state.ilpStatus === "Approved" ? `<a class="ep-pill-link" href="#home-calendar">Open the weekly calendar ${icon("arrow")}</a>` : ""}</div></aside></div>`,
    },
    "home-today": {
      title: "My learning day",
      subtitle: "CHILD VIEW · GUARDIAN-SUPERVISED",
      content: state.ilpStatus !== "Approved" ? `<section class="ep-card ep-gate">${epIconBadge("lock")}<h2>Your family is finishing setup</h2><p>A parent or guardian needs to approve the learning plan before opening the child learning day.</p><a class="ep-button ep-button-primary" href="#home-parent-dashboard">Return to family workspace ${icon("arrow")}</a></section>` : `<section class="ep-portal-hero"><div><span>MY DAY · SAMPLE</span><h2>One activity at a time.</h2><p>Take breaks, ask a trusted adult for help, and choose a hands-on activity away from the screen.</p><a class="ep-button ep-button-secondary" href="#home-lesson">Start next lesson ${icon("arrow")}</a></div></section><div class="ep-notice ep-notice-line ep-tone-blue">${icon("help")}<span>Activities are examples. Completion here does not imply attendance, a grade, or mastery.</span></div><section class="ep-panel">${window.appShared.panelHeader("Today's plan", `<span class="ep-panel-note">${state.blocks.filter((block) => block.status === "Complete").length} COMPLETE · ${unfinished} TO GO</span>`)}<div class="ep-card ep-panel-body">${renderHomeBlocks(state.blocks)}<a class="ep-button ep-button-secondary" href="#home-child-portfolio">My portfolio ${icon("arrow")}</a></div></section>`,
    },
    "home-lesson": {
      title: "Guided home lesson",
      subtitle: "MATHEMATICS · FRACTIONS · SAMPLE CONTENT",
      content: state.ilpStatus !== "Approved" ? `<section class="ep-card ep-gate">${epIconBadge("lock")}<h2>Learning plan approval needed</h2><p>Ask your parent or guardian to approve your plan before opening lessons.</p><a class="ep-button ep-button-primary" href="#home-ilp">Review plan setup ${icon("arrow")}</a></section>` : !state.consents.aiLearning ? `<section class="ep-card ep-gate">${epIconBadge("lock")}<h2>AI learning is not enabled</h2><p>Your guardian has not enabled AI-assisted learning for this demo account. You can still use offline activities.</p><a class="ep-button ep-button-primary" href="#home-consents">Review family permissions ${icon("arrow")}</a></section>` : `<div class="ep-split ep-panel-grid"><section class="ep-panel">${window.appShared.panelHeader("A fraction is part of a whole")}<div class="ep-card ep-panel-body"><p>Imagine sharing one roti equally between four people. Each person receives one out of four equal parts: <strong>1/4</strong>.</p><div class="home-example">If two of the four equal parts are shaded, what fraction is shaded?</div><form class="ep-form" data-form="home-workflow" data-home-flow="lesson"><div class="home-answer-options"><label><input type="radio" name="answer" value="1/2">1/2</label><label><input type="radio" name="answer" value="1/4">1/4</label><label><input type="radio" name="answer" value="2/4">2/4</label></div><div class="ep-form-footer"><p class="mock-feedback" role="status"></p><button class="ep-button ep-button-primary" type="submit">Check my thinking ${icon("arrow")}</button></div></form><p class="ep-caption">Practice feedback is illustrative only and does not update mastery.</p></div></section><aside class="ep-panel">${window.appShared.panelHeader("Need a hint?")}<div class="ep-card ep-panel-body"><p>Count the equal parts in the whole, then count how many are shaded.</p><button class="ep-button ep-button-secondary" type="button" data-home-action="lesson-hint">Show hint</button><p class="home-hint" hidden>There are four equal parts in total. Two are shaded.</p></div></aside></div>`,
    },
    "home-projects": {
      title: "Offline projects and activities",
      subtitle: "HANDS-ON LEARNING · ADULT SUPERVISION",
      content: `<div class="ep-notice ep-notice-line ep-tone-blue">${icon("shield")}<span>Choose a safe activity with an adult. No camera, location, or device monitoring is used by this demo.</span></div><div class="ep-split ep-panel-grid"><section class="ep-panel">${window.appShared.panelHeader("Choose a project")}<div class="ep-card ep-panel-body"><div class="home-project-options"><article><strong>Measure a household object</strong><small>Practice length, units, and careful observation.</small></article><article><strong>Read aloud and retell</strong><small>Share a short story with a caregiver.</small></article><article><strong>Build a paper model</strong><small>Sketch a design, make it, and explain what changed.</small></article></div><form class="ep-form" data-form="home-workflow" data-home-flow="project"><label class="ep-field"><span>What did you do?</span><input name="projectTitle" placeholder="Activity or project name" required></label><label class="ep-field"><span>Reflection (optional)</span><textarea name="reflection" rows="3" placeholder="What did you notice or learn?"></textarea></label><div class="ep-form-footer"><p class="mock-feedback" role="status"></p><button class="ep-button ep-button-primary" type="submit">Add to demo portfolio ${icon("arrow")}</button></div></form></div></section><aside class="ep-panel">${window.appShared.panelHeader("Safety reminder")}<div class="ep-card ep-panel-body"><p>Ask an adult before using tools, ingredients, going outdoors, or sharing a photo. A written reflection is enough for this demo.</p></div></aside></div>`,
    },
    "home-portfolio": {
      title: "Family learning portfolio",
      subtitle: "PARENT REVIEW · EVIDENCE PROVENANCE",
      content: `<div class="ep-notice ep-notice-line ep-tone-blue">${icon("file")}<span>Portfolio entries are learner or guardian submissions. Parent verification is an attestation, not a formal grade or official qualification.</span></div>${state.portfolio.length ? `<div class="ep-grid ep-stats">${epStat({ value: String(state.portfolio.length), label: "Portfolio entries", iconName: "folder-open", tone: "blue" })}${epStat({ value: `${approvedEntries} of ${state.portfolio.length}`, label: "Verified by a parent", iconName: "shield", tone: "green" })}${epStat({ value: String(pendingEntries), label: "Awaiting your review", iconName: "clock", tone: "orange" })}</div>` : ""}<section class="ep-panel">${window.appShared.panelHeader("Submitted activities", `<a class="ep-pill-link" href="#home-projects">Add a project ${icon("arrow")}</a>`)}<div class="ep-card ep-panel-body">${state.portfolio.length ? `<div class="ep-record-list">${state.portfolio.map((entry, index) => {
        const verified = entry.status === "Parent verified";
        return epRecord({
          title: entry.title,
          detail: `${entry.reflection || "No reflection added"} · ${entry.createdAt}`,
          iconName: verified ? "circle-check" : "file",
          tone: verified ? "green" : "orange",
          badge: entry.status,
          actions: verified ? "" : `<button class="ep-button ep-button-secondary" type="button" data-home-action="verify-entry" data-entry="${index}">Verify offline activity</button>`,
        });
      }).join("")}</div>` : '<p class="ep-empty-line">No portfolio entries yet. A learner can add a project or offline activity.</p>'}</div></section>`,
    },
    "home-child-portfolio": {
      title: "My learning portfolio",
      subtitle: "CHILD VIEW · FAMILY-REVIEWED",
      content: `<div class="ep-notice ep-notice-line ep-tone-blue">${icon("file")}<span>These are your submitted activities. A parent can review offline activities with you.</span></div><section class="ep-panel">${window.appShared.panelHeader("My activities")}<div class="ep-card ep-panel-body">${state.portfolio.length ? `<div class="ep-record-list">${state.portfolio.map((entry)=>`<article><div><strong>${escapeHtml(entry.title)}</strong><small>${escapeHtml(entry.reflection || "Activity submitted")} · ${escapeHtml(entry.createdAt)}</small></div><span class="ep-badge ${entry.status === "Parent verified" ? "ep-tone-green" : "ep-tone-orange"}">${escapeHtml(entry.status)}</span></article>`).join("")}</div>` : `<p>You haven't added an activity yet.</p>`}<a class="ep-button ep-button-primary" href="#home-projects">Choose a project ${icon("arrow")}</a></div></section>`,
    },
    "home-reports": {
      title: "Weekly family report",
      subtitle: "VERIFIED RECORDS ONLY · SAMPLE SUMMARY",
      content: `<div class="ep-notice ep-notice-line ep-tone-blue">${icon("chart")}<span>This summary uses only demo activity completion and parent-verified portfolio entries. No test marks or mastery scores are invented, and academic mastery is not measured.</span></div><div class="ep-grid ep-stats">${epStat({ value: `${completedBlocks} of ${state.blocks.length}`, label: "Activities marked complete", iconName: "circle-check", tone: "green" })}${epStat({ value: ilpLabel, label: "Learning plan", iconName: "target", tone: "purple" })}${state.portfolio.length ? `${epStat({ value: `${approvedEntries} of ${state.portfolio.length}`, label: "Parent-verified portfolio items", iconName: "shield", tone: "blue" })}${epStat({ value: String(pendingEntries), label: "Awaiting family review", iconName: "clock", tone: "orange" })}` : ""}</div><section class="ep-panel">${window.appShared.panelHeader("Learning activity", state.blocks.length ? `<span class="ep-panel-note">${completedBlocks} COMPLETE · ${unfinished} TO GO</span>` : "")}<div class="ep-card ep-panel-body">${state.blocks.length ? `<div class="ep-record-list">${state.blocks.map((block) => {
        const complete = block.status === "Complete";
        return epRecord({ title: `${block.time} · ${block.title}`, detail: block.subject, iconName: complete ? "check" : "calendar", tone: complete ? "green" : "blue", badge: block.status, badgeTone: complete ? "green" : "orange" });
      }).join("")}</div>` : '<p class="ep-empty-line">No scheduled activity is available.</p>'}</div></section><div class="ep-split ep-panel-grid"><section class="ep-panel">${window.appShared.panelHeader("Portfolio evidence", `<a class="ep-pill-link" href="#home-portfolio">Open portfolio ${icon("arrow")}</a>`)}<div class="ep-card ep-panel-body">${state.portfolio.length ? `<div class="ep-record-list">${state.portfolio.map((entry) => {
        const verified = entry.status === "Parent verified";
        return epRecord({ title: entry.title, detail: `Portfolio activity · ${entry.createdAt}`, iconName: verified ? "circle-check" : "file", tone: verified ? "green" : "orange", badge: entry.status });
      }).join("")}</div>` : '<p class="ep-empty-line">No portfolio evidence yet.</p>'}</div></section><section class="ep-panel">${window.appShared.panelHeader("Evidence summary")}<div class="ep-card ep-panel-body"><p>Activity completion is not proof of mastery. Academic objectives require validated assessment evidence and appropriate teacher review.</p><div class="ep-actions"><a class="ep-button ep-button-secondary" href="#home-portfolio">Review portfolio evidence ${icon("arrow")}</a><button class="ep-button ep-button-primary" type="button" data-action="download-home-report">Download demo activity report ${icon("arrow")}</button></div>${state.reportExports.length ? `<div class="home-export-history"><strong>Saved to this account</strong><div class="ep-record-list">${state.reportExports.map((item) => epRecord({ title: `${item.format} report`, detail: item.createdAt, iconName: "download", tone: "teal", badge: item.status, badgeTone: "slate" })).join("")}</div></div>` : ""}</div></section></div>`,
    },
    "home-mentor": {
      title: "Request mentor support",
      subtitle: "HUMAN REVIEW · FAMILY-INITIATED",
      content: `<div class="ep-notice ep-notice-line ep-tone-blue">${icon("help")}<span>This is not an emergency or monitoring service. For immediate danger, contact a trusted adult and local emergency services.</span></div><div class="ep-split ep-panel-grid ep-home-split"><section class="ep-panel">${window.appShared.panelHeader("Ask for an academic check-in")}<div class="ep-card ep-panel-body"><form class="ep-form" data-form="home-workflow" data-home-flow="mentor"><div class="ep-fields"><label class="ep-field"><span>Topic</span><select name="topic"><option>Learning plan review</option><option>Subject learning support</option><option>Wellbeing or workload concern</option><option>Offline learning ideas</option></select></label><label class="ep-field"><span>Preferred contact window</span><select name="window"><option>This week</option><option>Next week</option></select></label></div><label class="ep-field"><span>What would you like help with?</span><textarea name="details" rows="4" placeholder="Share only necessary information"></textarea></label><div class="ep-form-footer"><p class="mock-feedback" role="status"></p><button class="ep-button ep-button-primary" type="submit">Save demo support request ${icon("arrow")}</button></div></form></div></section><aside class="ep-panel">${window.appShared.panelHeader("Your requests", state.mentorRequests.length ? `<span class="ep-panel-note">${state.mentorRequests.length} SAVED</span>` : "")}<div class="ep-card ep-panel-body">${state.mentorRequests.length ? `<div class="ep-record-list home-mentor-list">${state.mentorRequests.map((request) => epRecord({ title: request.topic, detail: request.details || "No details added", iconName: "message", tone: "purple", badge: request.status, badgeTone: "slate" })).join("")}</div>` : '<p class="ep-empty-line">No support requests saved yet.</p>'}<p class="ep-caption">Requests stay in this demo. No mentor is contacted.</p></div></aside></div>`,
    },
    "home-child-help": {
      title: "Ask a trusted adult for help",
      subtitle: "CHILD SUPPORT · DEMO REQUEST",
      content: `<div class="ep-notice ep-notice-line ep-tone-blue">${icon("help")}<span>If you feel unsafe or need urgent help, talk to a trusted adult now. This demo does not monitor messages or contact anyone.</span></div><section class="ep-panel">${window.appShared.panelHeader("Request a check-in")}<div class="ep-card ep-panel-body"><form class="ep-form" data-form="home-workflow" data-home-flow="mentor"><label class="ep-field"><span>What do you need help with?</span><select name="topic"><option>Help with a lesson</option><option>I need a break or schedule change</option><option>I want to talk to my parent or mentor</option></select></label><label class="ep-field"><span>Optional note</span><textarea name="details" rows="3" placeholder="Keep it simple"></textarea></label><div class="ep-form-footer"><p class="mock-feedback" role="status"></p><button class="ep-button ep-button-primary" type="submit">Save demo request ${icon("arrow")}</button></div></form></div></section>`,
    },
    "home-exams": {
      title: "External exam pathways",
      subtitle: "INFORMATIONAL ONLY · VERIFY WITH PROVIDERS",
      content: `<div class="ep-notice ep-notice-line ep-tone-blue">${icon("shield")}<span>EduPilot is not automatically a registered school or exam body. Eligibility, syllabus availability, practical requirements, and registration must be checked directly with the relevant provider and local authority.</span></div><div class="ep-split ep-panel-grid ep-home-split"><section class="ep-panel">${window.appShared.panelHeader("Record an exam-pathway check")}<div class="ep-card ep-panel-body"><form class="ep-form" data-form="home-workflow" data-home-flow="exam-pathway"><div class="ep-fields"><label class="ep-field"><span>Jurisdiction</span><input name="jurisdiction" value="${escapeHtml(state.examPathway?.jurisdiction ?? "")}" placeholder="Country or region" required></label><label class="ep-field"><span>Exam board / provider</span><input name="board" value="${escapeHtml(state.examPathway?.board ?? "")}" placeholder="Name of board or provider" required></label><label class="ep-field"><span>Eligibility status recorded</span><select name="eligibility"><option ${!state.examPathway?.eligibility || state.examPathway.eligibility === "Not verified" ? "selected" : ""}>Not verified</option><option ${state.examPathway?.eligibility === "Contacted provider" ? "selected" : ""}>Contacted provider</option><option ${state.examPathway?.eligibility === "Provider confirmed" ? "selected" : ""}>Provider confirmed</option></select></label><label class="ep-field"><span>Official source or contact reference</span><input name="source" value="${escapeHtml(state.examPathway?.source ?? "")}" placeholder="URL or office/contact reference" required></label><label class="ep-field"><span>Last checked</span><input name="reviewedOn" type="date" value="${escapeHtml(state.examPathway?.reviewedOn ?? "")}" required></label></div><p class="ep-caption">This only saves your own note. EduPilot does not verify the source or eligibility claim.</p><div class="ep-form-footer"><p class="mock-feedback" role="status" aria-live="polite"></p><button class="ep-button ep-button-primary" type="submit">Save pathway notes ${icon("arrow")}</button></div></form></div></section><aside class="ep-panel">${window.appShared.panelHeader("Pathway checklist", `<span class="ep-panel-note">${examDone} OF ${examChecks.length} RECORDED</span>`)}<div class="ep-card ep-panel-body"><div class="ep-checklist ep-home-checklist">${examChecks.map(([label, done]) => `<div class="${done ? "is-done" : ""}"><span class="ep-check-mark ${done ? "is-done" : ""}">${done ? icon("check") : icon("help")}</span><span>${label}</span><strong>${done ? "Recorded · not verified" : "Needs review"}</strong></div>`).join("")}</div><p class="ep-caption">Portfolio exports from this platform are learning records, not state-recognized qualifications.</p></div></aside></div>`,
    },
  };
  const page = pages[route];
  return page ? { ...page, content: epPage(page.content) } : null;
}



export const familyCollaborationRoutes = {
  "family-records": {
    kind: "profile",
    title: "Family learning profile",
    description: "Share learning-profile details for an already linked learner with their assigned educator. This does not change verified account identity.",
  },
  "academic-year": {
    kind: "academic_plan",
    title: "Academic plan",
    description: "Send the family’s academic-year plan to the learner’s assigned educator for discussion and feedback.",
  },
  "learning-materials": {
    kind: "material",
    title: "Learning materials",
    description: "Submit learning-material details and source notes for the assigned educator to review.",
  },
  "family-rewards": {
    kind: "reward",
    title: "Family reward request",
    description: "Share a family milestone or reward request with the educator. Requests do not grant money, XP, or store credit.",
  },
  "development-library": {
    kind: "library",
    title: "Family library",
    description: "Share a library resource or activity with the assigned educator.",
  },
  "tutor-management": {
    kind: "tutor_request",
    title: "Tutor support and management",
    description: "Ask an educator assigned to your learner about tutoring or a schedule. This is a request, not a hire, booking, or payment.",
  },
  "competition-center": {
    kind: "competition_entry",
    title: "Competition entry",
    description: "Submit an accessible learning-competition entry to the learner’s assigned educator for review. Finalization records a decision only; no points or rewards are issued.",
  },
  "experiential-studio": {
    kind: "experiential_project",
    title: "Experiential project",
    description: "Create a project record, share progress with an assigned educator, and receive feedback and a final review. This does not certify skills or execute experiments.",
  },
};

export function renderFamilyRecordFields(route, details = {}, includeFiles = true, curricula = []) {
  const fieldValue = (name) => escapeHtml(String(details[name] ?? ""));
  const selected = (name, value) => String(details[name] ?? "") === value ? "selected" : "";
  const commonAttachment = "";
  if (route === "family-records") return `
    <label class="ep-field"><span>Submission title</span><input name="title" maxlength="180" value="${fieldValue("title") || "Learning profile update"}" required></label>
    <label class="ep-field"><span>Age band (optional)</span><select name="ageBand"><option value="">Not provided</option>${["5–7", "8–10", "11–14", "15–17"].map((item) => `<option ${selected("ageBand", item)}>${item}</option>`).join("")}</select></label>
    <label class="ep-field"><span>Grade / learning level</span><input name="grade" maxlength="60" value="${fieldValue("grade")}" required></label>
    <label class="ep-field"><span>Curriculum in use</span><input name="curriculum" maxlength="120" value="${fieldValue("curriculum")}" required></label>
    <label class="ep-field"><span>Learning preference</span><select name="learningPreference"><option value="">Not provided</option>${["Step by step", "Read and practise", "Watch and discuss", "Build a project"].map((item) => `<option ${selected("learningPreference", item)}>${item}</option>`).join("")}</select></label>
    <label class="ep-field"><span>Context for the educator (optional)</span><textarea name="note" rows="3" maxlength="2000">${fieldValue("note")}</textarea></label>${commonAttachment}`;
  if (route === "academic-year") return `
    <label class="ep-field"><span>Academic year</span><input name="academicYear" maxlength="20" placeholder="2026–27" value="${fieldValue("academicYear")}" required></label>
    <label class="ep-field"><span>Term / semester</span><input name="semester" maxlength="80" placeholder="Full year, semester 1, term 1" value="${fieldValue("semester")}" required></label>
    ${curricula.length ? `<label class="ep-field"><span>Use an approved curriculum entry (optional)</span><select name="catalogEntry"><option value="">Custom / not listed</option>${curricula.map((entry) => {
      const subjects = Array.isArray(entry.subjects) ? entry.subjects : [];
      const books = subjects.flatMap((subject) => (subject.books || []).map((book) =>
        `${subject.name}: ${book.title}${book.publisher ? ` · ${book.publisher}` : ""}${book.edition ? ` · ${book.edition}` : ""}${book.medium ? ` · Medium: ${book.medium}` : ""}`));
      return `<option value="${escapeHtml(entry.id)}" data-board="${escapeHtml(entry.board)}" data-curriculum="${escapeHtml(entry.curriculum)}" data-grade="${escapeHtml(entry.grade)}" data-subjects="${escapeHtml(subjects.map((subject) => subject.name).join(", "))}" data-books="${escapeHtml(books.join("\n"))}" data-syllabus-url="${escapeHtml(entry.syllabus_url || entry.source_url || "")}" data-source-label="${escapeHtml(entry.source_label || "")}">${escapeHtml(`${entry.curriculum} · ${entry.board} · ${entry.grade} · ${entry.academic_year}`)}</option>`;
    }).join("")}</select><small class="ep-caption">Selecting a catalog entry fills the plan fields below. You can still edit the family plan before submission.</small></label>` : ""}
    <label class="ep-field"><span>Curriculum</span><input name="curriculum" maxlength="120" value="${fieldValue("curriculum")}" required></label>
    <label class="ep-field"><span>Board / framework (optional)</span><input name="board" maxlength="120" value="${fieldValue("board")}"></label>
    <label class="ep-field"><span>School (optional)</span><input name="schoolName" maxlength="120" value="${fieldValue("schoolName")}"></label>
    <label class="ep-field"><span>Grade / level</span><input name="grade" maxlength="60" value="${fieldValue("grade")}" required></label>
    <label class="ep-field"><span>Subjects</span><textarea name="subjects" rows="3" maxlength="3000" placeholder="One subject per line" required>${fieldValue("subjects")}</textarea></label>
    <label class="ep-field"><span>Books · title, publisher, edition, medium (optional)</span><textarea name="books" rows="4" maxlength="3000" placeholder="One book per line">${fieldValue("books")}</textarea></label>
    <label class="ep-field"><span>Official syllabus / source URL (optional)</span><input name="syllabusUrl" type="url" maxlength="500" placeholder="https://" value="${fieldValue("syllabusUrl")}"></label>
    <label class="ep-field"><span>Source label (optional)</span><input name="sourceLabel" maxlength="160" value="${fieldValue("sourceLabel")}"></label>
    <label class="ep-field"><span>Weekly learning hours (optional)</span><input name="weeklyHours" type="number" min="1" max="60" value="${fieldValue("weeklyHours")}"></label>
    <label class="ep-field"><span>Promotion target (planning only)</span><input name="promotionTarget" maxlength="80" value="${fieldValue("promotionTarget")}"></label>
    <label class="ep-field"><span>Annual goals</span><textarea name="annualGoal" rows="3" maxlength="2000" required>${fieldValue("annualGoal")}</textarea></label>
    <label class="ep-field"><span>Current chapter / topic (optional)</span><input name="chapter" maxlength="180" value="${fieldValue("chapter")}"></label>
    <label class="ep-field"><span>Objectives or questions for the educator (optional)</span><textarea name="objectives" rows="3" maxlength="2000">${fieldValue("objectives")}</textarea></label>${commonAttachment}`;
  if (route === "learning-materials") return `
    <label class="ep-field"><span>Material title</span><input name="title" maxlength="180" value="${fieldValue("title")}" required></label>
    <label class="ep-field"><span>Format</span><select name="format" required>${["Reading material", "PDF worksheet", "Video lecture", "Audio lesson", "Interactive lesson", "Practice exercise", "Other"].map((item) => `<option ${selected("format", item)}>${item}</option>`).join("")}</select></label>
    <label class="ep-field"><span>Subject</span><input name="subject" maxlength="120" value="${fieldValue("subject")}" required></label>
    <label class="ep-field"><span>Grade</span><input name="grade" maxlength="60" value="${fieldValue("grade")}" required></label>
    <label class="ep-field"><span>Chapter / topic</span><input name="chapter" maxlength="180" value="${fieldValue("chapter")}" required></label>
    <label class="ep-field"><span>Source / rights reference (optional)</span><input name="source" maxlength="1000" value="${fieldValue("source")}"></label>
    <label class="ep-field"><span>Note for the educator (optional)</span><textarea name="note" rows="2" maxlength="2000">${fieldValue("note")}</textarea></label>${commonAttachment}`;
  if (route === "family-rewards") return `
    <label class="ep-field"><span>Request title</span><input name="title" maxlength="180" value="${fieldValue("title")}" required></label>
    <label class="ep-field"><span>Milestone or family goal</span><input name="milestone" maxlength="160" value="${fieldValue("milestone")}" required></label>
    <label class="ep-field"><span>Reward idea</span><select name="rewardType" required>${["Family activity", "Choose a book", "Creative project", "Badge idea", "Other"].map((item) => `<option ${selected("rewardType", item)}>${item}</option>`).join("")}</select></label>
    <label class="ep-field"><span>Context or question for the educator (optional)</span><textarea name="note" rows="3" maxlength="1000">${fieldValue("note")}</textarea></label>${commonAttachment}`;
  if (route === "development-library") return `
    <label class="ep-field"><span>Resource title</span><input name="title" maxlength="180" value="${fieldValue("title")}" required></label>
    <label class="ep-field"><span>Format</span><select name="format">${["Digital book", "PDF worksheet", "Video", "Audio", "Flashcards", "Educational game", "Science activity", "Reading material"].map((item) => `<option ${selected("format", item)}>${item}</option>`).join("")}</select></label>
    <label class="ep-field"><span>Subject / development area</span><input name="subject" maxlength="120" value="${fieldValue("subject")}" required></label>
    <label class="ep-field"><span>Grade range</span><input name="grade" maxlength="60" value="${fieldValue("grade")}" required></label>
    <label class="ep-field"><span>Source / citation (optional)</span><input name="source" maxlength="1000" value="${fieldValue("source")}"></label>
    <label class="ep-field"><span>Note for the educator (optional)</span><textarea name="note" rows="2" maxlength="2000">${fieldValue("note")}</textarea></label>${commonAttachment}`;
  if (route === "competition-center") return `
    <label class="ep-field"><span>Competition or event</span><input name="competition" maxlength="120" value="${fieldValue("competition")}" required></label>
    <label class="ep-field"><span>Category</span><select name="category">${["Mathematics", "Science", "Reading", "Coding", "Creative project", "Team challenge"].map((item) => `<option ${selected("category", item)}>${item}</option>`).join("")}</select></label>
    <label class="ep-field"><span>Age / grade group</span><input name="ageGroup" maxlength="80" placeholder="Grade 5 or ages 10–12" value="${fieldValue("ageGroup")}" required></label>
    <label class="ep-field"><span>Accessibility support (optional)</span><input name="accessibility" maxlength="100" value="${fieldValue("accessibility")}"></label>
    <label class="ep-field"><span>Guardian participation / consent note</span><input name="guardianParticipation" maxlength="100" value="${fieldValue("guardianParticipation")}"></label>
    <label class="ep-field"><span>Question or note (optional)</span><textarea name="note" rows="2" maxlength="1000">${fieldValue("note")}</textarea></label>${commonAttachment}`;
  if (route === "experiential-studio") return `
    <label class="ep-field"><span>Project title</span><input name="title" maxlength="180" value="${fieldValue("title")}" required></label>
    <label class="ep-field"><span>Project area</span><select name="category">${["STEM lab", "Robotics and electronics", "Coding", "Science observation", "Creative studio", "Research", "Life skills"].map((item) => `<option ${selected("category", item)}>${item}</option>`).join("")}</select></label>
    <label class="ep-field"><span>Learning goal</span><textarea name="goal" rows="2" maxlength="500" required>${fieldValue("goal")}</textarea></label>
    <label class="ep-field"><span>Skills to demonstrate</span><input name="skills" maxlength="300" value="${fieldValue("skills")}" required></label>
    <label class="ep-field"><span>Review rubric / focus (optional)</span><input name="rubric" maxlength="160" value="${fieldValue("rubric")}"></label>
    <label class="ep-field"><span>Reflection for educator (optional)</span><textarea name="reflection" rows="2" maxlength="2000">${fieldValue("reflection")}</textarea></label>${commonAttachment}`;
  return `
    <label class="ep-field"><span>Request title</span><input name="title" maxlength="180" value="${fieldValue("title") || "Tutor support request"}" required></label>
    <label class="ep-field"><span>Subject</span><input name="subject" maxlength="120" value="${fieldValue("subject")}" required></label>
    <label class="ep-field"><span>Support needed</span><textarea name="supportDetails" rows="3" maxlength="2000" required>${fieldValue("supportDetails")}</textarea></label>
    <label class="ep-field"><span>Preferred days / times (optional)</span><input name="preferredTimes" maxlength="300" value="${fieldValue("preferredTimes")}"></label>
    <label class="ep-field"><span>Preferred teaching mode (optional)</span><select name="preferredMode"><option value="" ${selected("preferredMode", "")}>No preference</option>${["Online", "In person · discuss with educator", "Either"].map((item) => `<option ${selected("preferredMode", item)}>${item}</option>`).join("")}</select></label>${commonAttachment}`;
}

export function familyRecordDetailsFromForm(route, formData) {
  const namesByRoute = {
    "family-records": ["ageBand", "grade", "curriculum", "learningPreference", "note"],
    "academic-year": ["academicYear", "semester", "curriculum", "board", "schoolName", "grade", "subjects", "books", "syllabusUrl", "sourceLabel", "weeklyHours", "promotionTarget", "annualGoal", "chapter", "objectives"],
    "learning-materials": ["format", "subject", "grade", "chapter", "source", "note"],
    "family-rewards": ["milestone", "rewardType", "note"],
    "development-library": ["format", "subject", "grade", "source", "note"],
    "tutor-management": ["subject", "supportDetails", "preferredTimes", "preferredMode"],
    "competition-center": ["competition", "category", "ageGroup", "accessibility", "guardianParticipation", "note"],
    "experiential-studio": ["category", "goal", "skills", "rubric", "reflection"],
  };
  const details = {};
  for (const name of namesByRoute[route] || []) {
    const raw = String(formData.get(name) || "").trim();
    if (!raw) continue;
    details[name] = name === "weeklyHours" ? Number(raw) : raw;
  }
  return details;
}

export function familyRecordTitleFromForm(route, formData) {
  const entered = String(formData.get("title") || "").trim();
  if (entered) return entered;
  if (route === "academic-year") {
    return [String(formData.get("academicYear") || "").trim(), String(formData.get("semester") || "").trim()]
      .filter(Boolean).join(" · ") || "Academic plan";
  }
  if (route === "competition-center") return String(formData.get("competition") || "").trim();
  return "";
}

const familyRecordStatusTones = {
  draft: "slate", submitted: "blue", in_review: "orange", responded: "green",
  revision_requested: "orange", finalized: "green", closed: "slate",
};

function familyRecordStatusTone(status) {
  return familyRecordStatusTones[status] || "blue";
}

function familyRecordStatusLabel(status) {
  const text = String(status || "").replaceAll("_", " ");
  return text ? text[0].toUpperCase() + text.slice(1) : "Unknown";
}

/* Counts from the loaded records only; shown when at least one record exists. */
function renderFamilyRecordSummary(records, parent) {
  if (!records.length) return "";
  const count = (statuses) => records.filter((record) => statuses.includes(record.status)).length;
  return `<div class="ep-grid ep-stats">${epStat({ value: String(records.length), label: parent ? "Your submissions" : "Submissions", iconName: "folder-open", tone: "blue" })}${epStat({ value: String(count(["submitted", "in_review"])), label: parent ? "Waiting for the educator" : "Waiting for review", iconName: "clock", tone: "orange" })}${epStat({ value: String(count(["responded", "finalized"])), label: "Replied or reviewed", iconName: "circle-check", tone: "green" })}${epStat({ value: String(count(["draft", "revision_requested"])), label: parent ? "Drafts or changes requested" : "With the family", iconName: "file", tone: "purple" })}</div>`;
}

function renderFamilyRecordHowItWorks(parent) {
  const steps = parent
    ? [["Submit", "Save a draft or send it to the learner's assigned educator."], ["Talk it through", "The educator replies here. You can reply until the conversation closes."], ["Review", "The educator finalises it or asks for changes you can edit and resubmit."]]
    : [["Create", "Save a draft or submit a record for the linked learner."], ["Discuss", "Replies from the family and the educator stay in one thread."], ["Review", "An assigned educator finalises the record or requests changes."]];
  return `<aside class="ep-panel">${window.appShared.panelHeader("How it works")}<div class="ep-card ep-panel-body"><ol class="ep-step-list">${steps.map(([title, text], index) => `<li><span class="ep-home-step-mark">${index + 1}</span><span class="ep-home-step-copy"><strong>${title}</strong><small>${text}</small></span></li>`).join("")}</ol><p class="ep-caption">Submissions are private to the family and the assigned educator team.</p></div></aside>`;
}

export function renderFamilyRecordCard(record, account, route, curricula = []) {
  const labels = {
    ageBand: "Age band", grade: "Grade", curriculum: "Curriculum", board: "Board / framework",
    schoolName: "School", learningPreference: "Learning preference",
    note: "Family note", academicYear: "Academic year", semester: "Term", subjects: "Subjects",
    books: "Books", syllabusUrl: "Syllabus / source URL", sourceLabel: "Source label",
    weeklyHours: "Hours per week", promotionTarget: "Promotion target", annualGoal: "Annual goals",
    chapter: "Current topic", objectives: "Objectives", format: "Format", subject: "Subject / area",
    source: "Source", milestone: "Milestone", rewardType: "Reward idea", supportDetails: "Support needed",
    preferredTimes: "Preferred time", preferredMode: "Mode", area: "Development area",
    reflection: "Reflection", minutes: "Minutes", activityDate: "Activity date",
    competition: "Competition", category: "Category", ageGroup: "Age / grade group",
    accessibility: "Accessibility support", guardianParticipation: "Guardian participation",
    goal: "Learning goal", skills: "Skills to demonstrate", rubric: "Review focus",
  };
  const details = Object.entries(record.details || {})
    .map(([key, value]) => `<div><dt>${escapeHtml(labels[key] || key)}</dt><dd>${escapeHtml(String(value))}</dd></div>`)
    .join("");
  const files = (record.files || []).map((file) =>
    `<a class="ep-button ep-button-secondary" href="${escapeHtml(file.downloadUrl)}">${icon("download")} ${escapeHtml(file.name)} · ${Math.ceil(Number(file.sizeBytes) / 1024)} KB</a>`,
  ).join("");
  const messages = (record.messages || []).map((item) => `
    <article class="family-thread-message ${Number(item.authorId) === Number(account.id) ? "is-current-user" : ""}">
      <div class="ep-row-head"><span class="ep-thread-author">${epAvatar(item.authorName)}<strong>${escapeHtml(item.authorName)}</strong></span><small>${escapeHtml(item.authorRole)} · ${escapeHtml(new Date(item.createdAt).toLocaleString())}</small></div>
      <p>${escapeHtml(item.message)}</p>
    </article>`).join("");
  const canReply = !["closed", "finalized"].includes(record.status);
  const replyForm = canReply ? `<form class="ep-form family-reply-form" data-form="family-record-message" data-record-id="${escapeHtml(record.id)}">
      <label class="ep-field"><span>Reply to ${Number(account.id) === Number(record.guardian_id) ? "the assigned educator" : "the family"}</span><textarea name="message" rows="2" maxlength="4000" required></textarea></label>
      <div class="ep-form-footer"><p class="mock-feedback" role="status" aria-live="polite"></p><button class="ep-button ep-button-secondary" type="submit">Send reply</button></div>
    </form>` : '<p class="ep-caption">This conversation is closed.</p>';
  const isOwner = Number(record.created_by) === Number(account.id);
  const canEdit = isOwner && ["draft", "revision_requested"].includes(record.status);
  const editTitle = ["academic-year", "competition-center"].includes(route)
    ? `<label class="ep-field"><span>Record title</span><input name="title" maxlength="180" value="${escapeHtml(record.title)}" required></label>`
    : "";
  const editForm = canEdit ? `<details class="ep-disclosure"><summary>Edit your draft</summary>
    <form class="ep-form" data-form="family-record-update" data-route="${escapeHtml(route)}" data-kind="${escapeHtml(record.kind)}" data-record-id="${escapeHtml(record.id)}">
      <div class="ep-fields">${editTitle}${renderFamilyRecordFields(route, { ...record.details, title: record.title }, false, curricula)}</div>
      <div class="ep-form-footer"><p class="mock-feedback" role="status" aria-live="polite"></p><button class="ep-button ep-button-secondary" type="submit" name="intent" value="draft">Save draft</button><button class="ep-button ep-button-primary" type="submit" name="intent" value="submit">Submit / resubmit</button><button class="ep-button ep-button-secondary" type="button" data-action="delete-family-record" data-record-id="${escapeHtml(record.id)}">Delete draft</button></div>
    </form></details>` : "";
  const educatorRole = ["teacher", "tutor", "admin", "system"].includes(account.role);
  const canReview = educatorRole && !isOwner && ["submitted", "in_review", "responded"].includes(record.status);
  const reviewForm = canReview ? `<form class="ep-form family-review-form" data-form="family-record-review" data-record-id="${escapeHtml(record.id)}">
    <label class="ep-field"><span>Review note</span><textarea name="note" rows="2" maxlength="2000" ${""}></textarea></label>
    <div class="ep-form-footer"><p class="mock-feedback" role="status" aria-live="polite"></p><button class="ep-button ep-button-secondary" type="submit" name="decision" value="request_changes">Request changes</button><button class="ep-button ep-button-primary" type="submit" name="decision" value="finalize">Finalize review</button></div>
  </form>` : "";
  const reviews = (record.reviews || []).map((item) => `<article class="family-thread-message"><div class="ep-row-head"><span class="ep-thread-author">${epAvatar(item.reviewerName)}<strong>${escapeHtml(item.reviewerName)}</strong></span><small>${escapeHtml(item.decision.replaceAll("_", " "))} · ${escapeHtml(new Date(item.createdAt).toLocaleString())}</small></div><p>${escapeHtml(item.note || "No review note.")}</p></article>`).join("");
  const statusLabel = familyRecordStatusLabel(record.status);
  return `<article class="ep-item-card ep-family-record">
    <div class="ep-family-record-head">${epAvatar(record.learner_name)}<span class="ep-record-copy"><strong>${escapeHtml(record.title)}</strong><small>${escapeHtml(record.learner_name)} · ${escapeHtml(record.kind.replaceAll("_", " "))}</small></span>${epBadge(statusLabel, familyRecordStatusTone(record.status))}</div>
    ${epMetaChips([["user-round", `By ${record.creator_name}`], ["clock", new Date(record.created_at).toLocaleString()], ...(record.assigned_name ? [["users", `Assigned to ${record.assigned_name}`]] : [])])}
    ${details ? `<dl class="ep-detail-grid">${details}</dl>` : ""}
    ${files ? `<div class="ep-actions">${files}</div>` : ""}
    ${editForm}
    ${reviews ? `<section class="family-thread">${reviews}</section>` : ""}
    ${reviewForm}
    <section class="family-thread"><h3 class="ep-thread-title">${icon("message")}<span>Conversation</span></h3>${messages || '<p class="ep-empty-line">No replies yet.</p>'}${replyForm}</section>
  </article>`;
}

export async function renderFamilyCollaborationPage(route) {
  const config = familyCollaborationRoutes[route];
  if (!config) return;
  const app = document.querySelector("#app");
  const title = config.title;
  const account = currentApiUser();
  const parent = account?.role === "parent";
  const educator = ["teacher", "tutor", "admin", "system"].includes(account?.role);
  const student = account?.role === "student";
  const studentWorkspaceRoute = ["competition-center", "experiential-studio"].includes(route);
  if (!parent && !educator && !(student && studentWorkspaceRoute)) {
    app.innerHTML = window.appShared.renderShell(epPage('<section class="ep-card ep-message"><h2>Parent or educator access required</h2><p>Sign in as an approved parent, assigned teacher/tutor, or administrator to use this family workspace.</p><a class="ep-button ep-button-primary" href="#login">Sign in</a></section>'), title, "PRIVATE FAMILY LEARNING WORKSPACE");
    return;
  }
  app.innerHTML = window.appShared.renderShell(epLoading("Loading family submissions…"), title, "FAMILY SUBMISSIONS · PRIVATE EDUCATOR REPLIES");
  try {
    const [recordsData, candidateData, curriculaData] = await Promise.all([
      window.edupilotApi.request(`/api/home-school/family-records?kind=${encodeURIComponent(config.kind)}`),
      ["parent", "student", "teacher", "tutor"].includes(account?.role)
        ? window.edupilotApi.request("/api/home-school/family-workspace/candidates")
        : Promise.resolve({ learners: [], educators: [] }),
      route === "academic-year"
        ? window.edupilotApi.request("/api/academy/curricula/catalog")
        : Promise.resolve({ curricula: [] }),
    ]);
    const approvedCurricula = curriculaData.curricula || [];
    const learners = candidateData.learners.filter((item) => item.account_approval_status === "approved");
    const educatorsByLearner = new Map();
    for (const educatorItem of candidateData.educators) {
      const key = String(educatorItem.learner_id);
      if (!educatorsByLearner.has(key)) educatorsByLearner.set(key, []);
      educatorsByLearner.get(key).push(educatorItem);
    }
    const learnerOptions = learners.map((item) =>
      `<option value="${escapeHtml(item.learner_id)}">${escapeHtml(item.learner_name)}</option>`,
    ).join("");
    const firstLearnerId = String(learners[0]?.learner_id || "");
    const educatorOptions = learners.flatMap((learnerItem) =>
      (educatorsByLearner.get(String(learnerItem.learner_id)) || []).map((educatorItem) =>
        `<option data-learner-id="${escapeHtml(learnerItem.learner_id)}" value="${escapeHtml(educatorItem.educator_id)}" ${String(learnerItem.learner_id) !== firstLearnerId ? "hidden" : ""}>${escapeHtml(`${educatorItem.educator_name} · ${educatorItem.role} · ${educatorItem.subjects}`)}</option>`,
      ),
    ).join("");
    const canCreate = parent || ["teacher", "tutor"].includes(account?.role) || (student && studentWorkspaceRoute);
    let parentForm = "";
    if (canCreate) {
      parentForm = learners.length ? `<div class="ep-split ep-panel-grid ep-home-split"><section class="ep-panel">${window.appShared.panelHeader(parent ? "Create a family submission" : "Create a learner record")}<div class="ep-card ep-panel-body">
        <p>${escapeHtml(config.description)} File attachments are disabled; previously stored attachments remain available in existing records.</p>
        <form class="ep-form" data-form="family-record-submit" data-route="${escapeHtml(route)}" data-kind="${escapeHtml(config.kind)}">
          <div class="ep-fields">
            <label class="ep-field"><span>${student ? "Your learner account" : "Linked learner"}</span><select name="learnerId" data-family-learner required ${student ? "disabled" : ""}>${learnerOptions}</select>${student ? `<input type="hidden" name="learnerId" value="${escapeHtml(account.id)}">` : ""}</label>
            ${parent || student
              ? `<label class="ep-field"><span>${student ? "Assigned educator" : "Assigned educator (optional)"}</span><select name="assignedTo" data-family-educator ${student ? "required" : ""}><option value="">${student ? "Choose an assigned educator" : "Any educator assigned to this learner"}</option>${educatorOptions}</select><small class="ep-caption">Only educators assigned to this learner’s published courses are listed.</small></label>`
              : `<input type="hidden" name="assignedTo" value="${escapeHtml(account.id)}"><p class="ep-caption">Your educator account must currently be assigned to this learner’s published course.</p>`}
            ${renderFamilyRecordFields(route, {}, true, approvedCurricula)}
          </div>
          <div class="ep-form-footer"><p class="mock-feedback" role="status" aria-live="polite"></p><button class="ep-button ep-button-secondary" type="submit" name="intent" value="draft">Save draft</button><button class="ep-button ep-button-primary" type="submit" name="intent" value="submit">Submit for review ${icon("arrow")}</button></div>
        </form></div></section>${renderFamilyRecordHowItWorks(parent)}</div>` : `<section class="ep-card ep-message"><h2>No approved linked learners</h2><p>Complete parent/student account approval and link an approved learner before submitting records.</p><a class="ep-button ep-button-secondary" href="#family-setup">Open family setup ${icon("arrow")}</a></section>`;
    }
    const rows = recordsData.records.map((record) => renderFamilyRecordCard(record, account, route, approvedCurricula)).join("");
    const educatorNote = educator
      ? `<div class="ep-notice ep-notice-line ep-tone-blue">${icon("shield")}<span>Only submissions assigned to you or to educators assigned to these learners are shown. Parent replies and educator feedback are saved in the thread. New file attachments are disabled; existing attachments remain access-controlled.</span></div>`
      : `<div class="ep-notice ep-notice-line ep-tone-blue">${icon("shield")}<span>Submissions are private to your linked family and the assigned educator team. Academic plans are planning records, reward requests do not create monetary value, and profile notes do not change verified account details.</span></div>`;
    const content = `${educatorNote}${renderFamilyRecordSummary(recordsData.records, parent)}${parentForm}
      <section class="ep-panel">${window.appShared.panelHeader(parent ? "Your family submissions" : "Family submissions for your learners", epBadge(`${recordsData.records.length} record${recordsData.records.length === 1 ? "" : "s"}`))}<div class="ep-card ep-panel-body">
        <div class="ep-record-list">${rows || `<p class="ep-empty-line">${parent ? "No submissions yet for this workspace." : "No submissions are assigned to your learner group yet."}</p>`}</div>
      </div></section>`;
    if (window.location.hash.slice(1) === route) {
      app.innerHTML = window.appShared.renderShell(epPage(content), title, "PRIVATE FAMILY LEARNING WORKSPACE · LIVE REPLIES");
    }
  } catch (error) {
    if (window.location.hash.slice(1) !== route) return;
    app.innerHTML = window.appShared.renderShell(epPage(`<section class="ep-card ep-message"><h2>Family workspace unavailable</h2><p role="alert">${escapeHtml(error.message)}</p><button class="ep-button ep-button-secondary" type="button" data-action="reload-workspace">Try again</button></section>`), title, "PRIVATE FAMILY LEARNING WORKSPACE");
  }
}

export function renderHomeOperationsPage(route) {
  const screen = window.appShared.specScreenByRoute[route];
  if (!screen || !["family-records", "academic-year", "learning-materials", "timetable-attendance", "assignments-hub", "exams-reports", "parent-monitoring", "family-rewards", "development-library", "tutor-management", "ai-learning-center", "school-admin-settings"].includes(route)) return null;
  if (route === "school-admin-settings" && currentApiUser()?.role !== "system") {
    return {
      title: screen.title,
      subtitle: "SYSTEM ADMINISTRATOR ACCESS REQUIRED",
      content: `<section class="panel"><h2>Access restricted</h2><p>Sign in as a system administrator to manage public website content and inquiries.</p></section>`,
    };
  }
  if (route === "timetable-attendance") {
    return {
      title: screen.title,
      subtitle: "ADMIN-MANAGED CALENDAR · FAMILY PLANNER REMAINS PRIVATE",
      content: epPage(`<div class="ep-notice ep-notice-line ep-tone-blue">${icon("info")}<span>Shared events, roster management and attendance are handled in the Super Admin workspace. Family learning routines remain available in your private family planner.</span></div><section class="ep-panel">${window.appShared.panelHeader("Where to plan and follow learning time", "", "calendar")}<div class="ep-grid ep-feature-grid ep-feature-grid-3">${parentFeatureCard({ title: "Family planner", text: "Weekly routines, goals, activities and learning expenses for the family.", iconName: "calendar-check", tone: "teal", href: "#family-planner", linkLabel: "Open planner" })}${parentFeatureCard({ title: "Home weekly calendar", text: "The Home School view of the same family routines and activities.", iconName: "calendar", tone: "blue", href: "#home-calendar", linkLabel: "Open calendar" })}${parentFeatureCard({ title: "Live classes", text: "Scheduled and live classes for your linked learners.", iconName: "video", tone: "purple", href: "#live-classes", linkLabel: "View classes" })}</div></section>`),
    };
  }
  const state = readHomeOperationsState();
  // The public-site admin branch below does not use a learner; the others need one.
  const learner = homeOperationsProfile(state)
    ?? (route === "school-admin-settings" ? { id: "", name: "", ageBand: "", grade: "", curriculum: "" } : null);
  if (!learner) return null;
  const profileOptions = state.profiles.map((profile) => `<option value="${escapeHtml(profile.id)}" ${profile.id === learner.id ? "selected" : ""}>${escapeHtml(profile.name)} · ${escapeHtml(profile.grade)}</option>`).join("");
  const profileSwitcher = `<section class="panel homeops-profile-switch"><div><span class="side-kicker">ACTIVE DEMO LEARNER</span><strong>${escapeHtml(learner.name)}</strong><small>${escapeHtml(learner.ageBand)} years · ${escapeHtml(learner.grade)} · ${escapeHtml(learner.curriculum)}</small></div><form data-form="home-ops" data-home-flow="switch-profile"><label class="mock-field"><span>Switch learner</span><select name="profileId" required>${profileOptions}</select></label><button class="secondary-button" type="submit">Open learner</button></form></section>`;
  const formPanel = (heading, flow, fields, submitLabel) => `<section class="panel homeops-form-panel">${window.appShared.cardHeader(heading, '<span class="subtle-label">LOCAL DEMO · SESSION ONLY</span>')}<form class="mock-form" data-form="home-ops" data-home-flow="${flow}"><div class="mock-fields">${fields}</div><div class="mock-form-footer"><p class="mock-feedback" role="status" aria-live="polite"></p><button class="button button-primary" type="submit">${submitLabel} ${icon("arrow")}</button></div></form></section>`;
  const activeAssignments = state.assignments.filter((item) => item.profileId === learner.id);
  const activeExams = state.exams.filter((item) => item.profileId === learner.id);
  const currentPlan = state.academicPlans[learner.id] ?? null;
  const optionList = (values) => values.map((value) => `<option>${escapeHtml(value)}</option>`).join("");
  let title = screen.title;
  let subtitle = "HOMESCHOOL WORKSPACE · FICTIONAL DATA";
  let content = "";

  if (route === "family-records") {
    const profileRows = state.profiles.map((profile) => window.appShared.renderHomeOperationsRecord(
      `${profile.name} · ${profile.ageBand} years`,
      `${profile.grade} · ${profile.curriculum} · Guardian: ${profile.guardianName} · Emergency contact: ${profile.emergencyName} (${profile.emergencyPhone})`,
      profile.id === learner.id ? "Active learner" : "Linked demo learner",
      profile.id === learner.id ? "" : `<button class="secondary-button" type="button" data-homeops-action="select-profile" data-profile-id="${escapeHtml(profile.id)}">Make active</button>`,
    )).join("");
    const historyRows = [
      ...activeAssignments.map((item) => [item.title, `${item.subject} · ${item.status}${item.grade ? ` · ${item.grade}/${item.maxScore}` : ""}`, item.status]),
      ...activeExams.map((item) => [item.title, `${item.type} · ${item.subject}${item.score !== undefined ? ` · ${item.score}/${item.maxScore}` : ""}`, item.resultStatus ?? "Planned"]),
    ].map(([entryTitle, detail, status]) => window.appShared.renderHomeOperationsRecord(entryTitle, detail, status)).join("");
    content = `<div class="sample-banner">${icon("shield")}<span>Use fictional details only. Profiles, contacts, and permissions are saved to your account; identity and family relationships are not verified.</span></div>
      <section class="panel">${window.appShared.cardHeader("Children and sibling profiles", `<span class="subtle-label">${state.profiles.length} DEMO LEARNERS</span>`)}<div class="spec-record-list">${profileRows || '<p class="empty-state">No demo learner profiles yet.</p>'}</div></section>
      ${formPanel("Register another learner", "add-profile", `
        <label class="mock-field"><span>Student name</span><input name="name" maxlength="80" placeholder="Fictional learner name" required></label>
        <label class="mock-field"><span>Age band</span><select name="ageBand" required>${optionList(["5–7", "8–10", "11–14", "15–17"])}</select></label>
        <label class="mock-field"><span>Grade / academic level</span><input name="grade" placeholder="e.g. Grade 6" required></label>
        <label class="mock-field"><span>Curriculum</span><select name="curriculum" required>${optionList(["British", "American", "Cambridge", "National", "Customized"])}</select></label>
        <label class="mock-field"><span>Parent / guardian name</span><input name="guardianName" placeholder="Demo guardian" required></label>
        <label class="mock-field"><span>Relationship</span><select name="relationship" required>${optionList(["Parent / guardian · sample", "Caregiver · sample"])}</select></label>
        <label class="mock-field"><span>Emergency contact name</span><input name="emergencyName" placeholder="Fictional contact"></label>
        <label class="mock-field"><span>Emergency contact number</span><input name="emergencyPhone" type="tel" placeholder="Do not enter a real number"></label>
        <label class="mock-field"><span>Learning preference</span><select name="preferences" required>${optionList(["Step by step", "Read and practise", "Watch and discuss", "Build a project"])}</select></label>
        <label class="mock-check"><input name="tutorAccess" type="checkbox" checked><span>Allow assigned tutor access in this demo</span></label>
        <label class="mock-check"><input name="reportsAccess" type="checkbox" checked><span>Include this learner in family reports</span></label>`, "Add demo learner")}
      <section class="panel">${window.appShared.cardHeader(`Academic history · ${learner.name}`, '<span class="subtle-label">SESSION DEMO RECORDS</span>')}<div class="spec-record-list">${historyRows || '<p class="empty-state">Assignments and exam results will appear here after you create demo records.</p>'}</div><div class="spec-record-actions"><a class="secondary-button" href="#academic-year">Academic plan ${icon("arrow")}</a><a class="secondary-button" href="#exams-reports">Shared course schoolwork ${icon("arrow")}</a><a class="secondary-button" href="#home-legacy-assignments">Private Home School assignments ${icon("arrow")}</a><a class="secondary-button" href="#home-legacy-exams">Private Home School mock exams ${icon("arrow")}</a></div></section>`;
  } else if (route === "academic-year") {
    const objectives = currentPlan?.objectives ?? [];
    const completedObjectives = objectives.filter((item) => item.status === "Complete").length;
    const objectiveRows = objectives.map((item, index) => window.appShared.renderHomeOperationsRecord(
      item.title,
      `${item.subject} · target ${item.targetDate || "not set"}`,
      item.status,
      `<button class="secondary-button" type="button" data-homeops-action="toggle-objective" data-objective-index="${index}">${item.status === "Complete" ? "Reopen" : "Mark complete"}</button>`,
    )).join("");
    content = `<div class="sample-banner">${icon("help")}<span>Curriculum choices are planning examples, not approved syllabus mappings. Objective completion is a family demo record, not verified mastery or grade promotion.</span></div>
      ${profileSwitcher}
      <div class="spec-stats"><article class="spec-stat-card"><strong>${currentPlan?.academicYear ?? "Not planned"}</strong><small>Academic year · demo</small></article><article class="spec-stat-card"><strong>${objectives.length ? `${completedObjectives}/${objectives.length}` : "0"}</strong><small>Objectives complete · demo</small></article><article class="spec-stat-card"><strong>${currentPlan?.weeklyHours ?? "—"}</strong><small>Weekly learning hours</small></article><article class="spec-stat-card"><strong>${currentPlan?.promotionTarget ?? "Not set"}</strong><small>Promotion target · planning only</small></article></div>
      ${formPanel("Annual and semester plan", "save-academic-plan", `
        <label class="mock-field"><span>Academic year</span><select name="academicYear" required>${optionList(["2026–27", "2027–28", "Custom year"])}</select></label>
        <label class="mock-field"><span>Term / semester</span><select name="semester" required>${optionList(["Full academic year", "Semester 1", "Semester 2", "Custom term"])}</select></label>
        <label class="mock-field"><span>Curriculum</span><select name="curriculum" required>${optionList(["British", "American", "Cambridge", "National", "Customized"])}</select></label>
        <label class="mock-field"><span>Grade / level</span><input name="grade" value="${escapeHtml(learner.grade)}" required></label>
        <label class="mock-field"><span>Subjects</span><input name="subjects" placeholder="Mathematics, English, Science" required></label>
        <label class="mock-field"><span>Learning hours per week</span><input name="weeklyHours" type="number" min="1" max="60" value="8" required></label>
        <label class="mock-field"><span>Promotion target grade · planning only</span><input name="promotionTarget" placeholder="e.g. Grade 10"></label>
        <label class="mock-field"><span>Year goal and promotion plan</span><textarea name="annualGoal" rows="3" placeholder="Record the family learning goal and review criteria" required></textarea></label>
        <label class="mock-field"><span>Current chapter / topic</span><input name="chapter" placeholder="e.g. Fractions and equivalent values"></label>`, "Save academic plan")}
      ${formPanel("Add a mapped learning objective", "add-objective", `
        <label class="mock-field"><span>Objective</span><input name="title" maxlength="120" placeholder="Observable learning goal" required></label>
        <label class="mock-field"><span>Subject</span><select name="subject" required>${optionList(["Mathematics", "Reading and writing", "Science", "Technology", "Life skills"])}</select></label>
        <label class="mock-field"><span>Target date</span><input name="targetDate" type="date"></label>
        <label class="mock-field"><span>Planning period</span><select name="period" required>${optionList(["Annual", "Semester", "Monthly", "Weekly", "Daily"])}</select></label>`, "Add objective")}
      <section class="panel">${window.appShared.cardHeader("Curriculum coverage and progression")}<p class="demo-disclaimer">Coverage below reflects only objectives explicitly checked in this demo. It is not an accredited curriculum report.</p><div class="spec-record-list">${objectiveRows || '<p class="empty-state">Create a plan and add objectives to build a sample curriculum map.</p>'}</div><div class="report-stat-row"><div><strong>${objectives.length ? Math.round((completedObjectives / objectives.length) * 100) : 0}%</strong><span>Objective checklist completion</span></div><div><strong>${escapeHtml(currentPlan?.semester ?? "Not set")}</strong><span>Current planning period</span></div></div></section>`;
  } else if (route === "learning-materials") {
    const rows = state.materials.filter((item) => item.profileId === learner.id).map((item) => window.appShared.renderHomeOperationsRecord(
      item.title,
      `${item.format} · ${item.subject} · ${item.grade} · ${item.file || item.source || "No source reference"}`,
      item.status,
      `<button class="secondary-button" type="button" data-homeops-action="preview-material" data-material-id="${escapeHtml(item.id)}">Preview</button>`,
    )).join("");
    content = `<div class="sample-banner">${icon("shield")}<span>Video, PDF, audio, live, and recorded lesson entries are metadata previews only. No file is uploaded, streamed, downloaded, or recorded.</span></div>${profileSwitcher}
      ${formPanel("Add a lesson or resource", "add-material", `
        <label class="mock-field"><span>Title</span><input name="title" maxlength="120" placeholder="Lesson or resource title" required></label>
        <label class="mock-field"><span>Format</span><select name="format" required>${optionList(["Reading material", "PDF worksheet", "Video lecture", "Audio lesson", "Interactive lesson", "Live online class", "Recorded class", "Practice exercise"])}</select></label>
        <label class="mock-field"><span>Subject</span><select name="subject" required>${optionList(["Mathematics", "Reading and writing", "Science", "Technology", "Art and creativity", "Physical education"])}</select></label>
        <label class="mock-field"><span>Grade</span><input name="grade" value="${escapeHtml(learner.grade)}" required></label>
        <label class="mock-field"><span>Chapter / topic</span><input name="chapter" placeholder="Chapter, unit, or topic" required></label>
        <label class="mock-field"><span>Source URL or citation</span><input name="source" placeholder="Optional demo reference"></label>
        <label class="mock-check"><input name="offline" type="checkbox"><span>Mark as a planned offline resource</span></label>`, "Save resource metadata")}
      <section class="panel">${window.appShared.cardHeader("Learner materials", `<span class="subtle-label">${state.materials.filter((item) => item.profileId === learner.id).length} SESSION ITEMS</span>`)}<div class="spec-record-list">${rows || '<p class="empty-state">Add demo lesson or resource metadata to see it here.</p>'}</div><div class="spec-record-actions"><a class="secondary-button" href="#development-library">Open digital library ${icon("arrow")}</a><a class="secondary-button" href="#academic-year">Map curriculum objectives ${icon("arrow")}</a></div></section>`;
  } else if (route === "assignments-hub") {
    const assignmentOptions = activeAssignments.map((item) => `<option value="${escapeHtml(item.id)}">${escapeHtml(item.title)} · ${escapeHtml(item.status)}</option>`).join("");
    const assignmentRows = activeAssignments.map((item) => window.appShared.renderHomeOperationsRecord(
      `${item.title} · due ${item.dueDate}`,
      `${item.subject} · ${item.chapter} · ${item.gradingMode} · ${item.submission?.file ?? "No file"}${item.feedback ? ` · Feedback: ${item.feedback}` : ""}${item.score !== undefined ? ` · Score ${item.score}/${item.maxScore}` : ""}`,
      item.status,
      item.status.startsWith("Graded") ? `<button class="secondary-button" type="button" data-homeops-action="resubmit-assignment" data-assignment-id="${escapeHtml(item.id)}">Resubmit</button>` : "",
    )).join("");
    content = `<div class="sample-banner">${icon("shield")}<span>Assignment status, submissions, feedback, and marks are fictional session data; no files are uploaded or grades published.</span></div>${profileSwitcher}
      ${formPanel("Create subject or chapter homework", "create-assignment", `
        <label class="mock-field"><span>Assignment title</span><input name="title" maxlength="120" placeholder="Homework or project title" required></label>
        <label class="mock-field"><span>Assignment type</span><select name="type" required>${optionList(["Homework", "Practice quiz", "Reading response", "Project", "Practical activity"])}</select></label>
        <label class="mock-field"><span>Subject</span><select name="subject" required>${optionList(["Mathematics", "Reading and writing", "Science", "Technology", "Life skills"])}</select></label>
        <label class="mock-field"><span>Chapter / topic</span><input name="chapter" placeholder="Chapter or topic" required></label>
        <label class="mock-field"><span>Deadline</span><input name="dueDate" type="date" required></label>
        <label class="mock-field"><span>Maximum points</span><input name="maxScore" type="number" min="1" max="1000" value="10" required></label>
        <label class="mock-field"><span>Grading mode</span><select name="gradingMode" required>${optionList(["Manual teacher review", "Illustrative automatic check", "Parent feedback only"])}</select></label>
        <label class="mock-field"><span>Late submission policy</span><select name="latePolicy" required>${optionList(["Accept and label late", "Request parent review", "No late work · sample policy"])}</select></label>
        `, "Create assignment")}
      <div class="homeops-two-column">
        <section class="panel">${window.appShared.cardHeader("Submit or complete online")}<p class="demo-disclaimer">A learner can enter a short response; no file upload is available.</p>${activeAssignments.length ? `<form class="mock-form" data-form="home-ops" data-home-flow="submit-assignment"><div class="mock-fields"><label class="mock-field"><span>Assignment</span><select name="assignmentId" required>${assignmentOptions}</select></label><label class="mock-field"><span>Written response</span><textarea name="response" rows="3" maxlength="1000" placeholder="Type a fictional response"></textarea></label></div><div class="mock-form-footer"><p class="mock-feedback" role="status" aria-live="polite"></p><button class="button button-primary" type="submit">Save learner submission</button></div></form>` : '<p class="empty-state">Create a sample assignment before submitting learner work.</p>'}</section>
        <section class="panel">${window.appShared.cardHeader("Teacher grading and feedback")}<p class="demo-disclaimer">Marks and comments are illustrative; no academic grade is issued.</p>${activeAssignments.length ? `<form class="mock-form" data-form="home-ops" data-home-flow="grade-assignment"><div class="mock-fields"><label class="mock-field"><span>Submitted assignment</span><select name="assignmentId" required>${assignmentOptions}</select></label><label class="mock-field"><span>Sample score</span><input name="score" type="number" min="0" max="1000" required></label><label class="mock-field"><span>Feedback</span><textarea name="feedback" rows="3" maxlength="500" required></textarea></label><label class="mock-field"><span>Next step</span><select name="nextStep" required>${optionList(["Complete", "Revise and resubmit", "Discuss with tutor"])}</select></label></div><div class="mock-form-footer"><p class="mock-feedback" role="status" aria-live="polite"></p><button class="button button-primary" type="submit">Save provisional feedback</button></div></form>` : '<p class="empty-state">Assignments appear here after creation.</p>'}</section>
      </div>
      <section class="panel">${window.appShared.cardHeader("Assignment progress", `<span class="subtle-label">${activeAssignments.length} ITEMS · ${activeAssignments.filter((item) => item.status.startsWith("Graded")).length} REVIEWED</span>`)}<div class="spec-record-list">${assignmentRows || '<p class="empty-state">Create a homework item to begin the demo workflow.</p>'}</div></section>`;
  } else if (route === "exams-reports") {
    const examOptions = activeExams.map((item) => `<option value="${escapeHtml(item.id)}">${escapeHtml(item.title)} · ${escapeHtml(item.type)}</option>`).join("");
    const examRows = activeExams.map((item) => window.appShared.renderHomeOperationsRecord(
      `${item.title} · ${item.date}`,
      `${item.type} · ${item.subject} · ${item.questionCount} questions · ${item.format} · ${item.score === undefined ? "No result recorded" : `Score ${item.score}/${item.maxScore} · ${item.gradeLabel}`}`,
      item.resultStatus ?? "Scheduled · demo",
    )).join("");
    const gradedAssignments = activeAssignments.filter((item) => item.status.startsWith("Graded"));
    const gradedExams = activeExams.filter((item) => item.score !== undefined);
    const comparisonSubjects = ["Mathematics", "Reading and writing", "Science", "Technology", "Life skills"];
    const comparisonRows = comparisonSubjects.map((subject) => {
      const currentResults = [
        ...gradedAssignments.filter((item) => item.subject === subject),
        ...gradedExams.filter((item) => item.subject === subject),
      ];
      const currentPercent = currentResults.length
        ? Math.round(currentResults.reduce((total, item) => total + (Number(item.score) / Number(item.maxScore)) * 100, 0) / currentResults.length)
        : null;
      const baseline = state.performanceBaselines.find((item) => item.profileId === learner.id && item.subject === subject);
      const change = currentPercent !== null && baseline ? currentPercent - baseline.previousPercent : null;
      return window.appShared.renderHomeOperationsRecord(
        `${subject} · period comparison`,
        `Previous period: ${baseline ? `${baseline.previousPercent}% (${baseline.period})` : "not recorded"} · Current demo average: ${currentPercent === null ? "no graded sample" : `${currentPercent}%`}${change === null ? "" : ` · Change ${change > 0 ? "+" : ""}${change} points`}`,
        "Illustrative · not verified",
      );
    }).join("");
    content = `<div class="sample-banner">${icon("shield")}<span>Exam attempts, auto-marking, manual marking, grades, comparisons, and report cards are sample-only. The timed local attempt below is recorded but is not a secure exam or official result.</span></div>${profileSwitcher}
      ${formPanel("Schedule a chapter, subject, or term examination", "create-exam", `
        <label class="mock-field"><span>Exam title</span><input name="title" maxlength="120" placeholder="Sample exam title" required></label>
        <label class="mock-field"><span>Exam type</span><select name="type" required>${optionList(["Chapter test", "Subject test", "Monthly examination", "Midterm", "Final examination", "Mock test"])}</select></label>
        <label class="mock-field"><span>Subject</span><select name="subject" required>${optionList(["Mathematics", "Reading and writing", "Science", "Technology"])}</select></label>
        <label class="mock-field"><span>Chapter / scope</span><input name="chapter" placeholder="Chapter or exam scope" required></label>
        <label class="mock-field"><span>Exam date</span><input name="date" type="date" required></label>
        <label class="mock-field"><span>Question format</span><select name="format" required>${optionList(["MCQ", "Short answer", "Long answer", "Fill in the blanks", "True / false", "Matching", "Oral assessment", "Practical assessment"])}</select></label>
        <label class="mock-field"><span>Number of questions</span><input name="questionCount" type="number" min="1" max="100" value="10" required></label>
        <label class="mock-field"><span>Marking</span><select name="gradingMode" required>${optionList(["Illustrative auto result", "Manual marking preview"])}</select></label>`, "Schedule mock examination")}
      ${renderLocalTimedExamPanel()}
      <section class="panel">${window.appShared.cardHeader("Record a sample examination result")}<p class="demo-disclaimer">Any auto result below is a fabricated example, not generated from a real exam attempt.</p>${activeExams.length ? `<form class="mock-form" data-form="home-ops" data-home-flow="record-exam-result"><div class="mock-fields"><label class="mock-field"><span>Examination</span><select name="examId" required>${examOptions}</select></label><label class="mock-field"><span>Sample score</span><input name="score" type="number" min="0" max="1000" required></label><label class="mock-field"><span>Maximum score</span><input name="maxScore" type="number" min="1" max="1000" value="100" required></label><label class="mock-field"><span>Marker note</span><textarea name="markerNote" rows="2" placeholder="Optional sample marking note"></textarea></label></div><div class="mock-form-footer"><p class="mock-feedback" role="status" aria-live="polite"></p><button class="button button-primary" type="submit">Save provisional result</button></div></form>` : '<p class="empty-state">Schedule a mock examination before recording a result.</p>'}</section>
      <section class="panel">${window.appShared.cardHeader("Learner report card preview", `<span class="subtle-label">${learner.name.toUpperCase()} · NOT OFFICIAL</span>`)}<div class="report-stat-row"><div><strong>${gradedAssignments.length}</strong><span>Graded demo assignments</span></div><div><strong>${gradedExams.length}</strong><span>Recorded mock exams</span></div><div><strong>${currentPlan?.objectives?.filter((item) => item.status === "Complete").length ?? 0}</strong><span>Objectives checked</span></div></div><div class="spec-record-list">${examRows || '<p class="empty-state">No examinations recorded yet.</p>'}</div><div class="spec-record-actions"><button class="secondary-button" type="button" data-homeops-action="download-academic-report">Download demo report card CSV</button></div><p class="demo-disclaimer">The sample report includes only session data and is not an official transcript or report card.</p></section>
      <section class="panel">${window.appShared.cardHeader("Subject performance comparison preview")}<p class="demo-disclaimer">Enter a fictional previous-period percentage to compare with current provisional marks. This is not a verified trend or school report.</p><form class="mock-form" data-form="home-ops" data-home-flow="save-performance-baseline"><div class="mock-fields"><label class="mock-field"><span>Subject</span><select name="subject" required>${optionList(comparisonSubjects)}</select></label><label class="mock-field"><span>Previous-period label</span><input name="period" maxlength="40" placeholder="e.g. Previous term · sample" required></label><label class="mock-field"><span>Previous-period score (%)</span><input name="previousPercent" type="number" min="0" max="100" required></label></div><div class="mock-form-footer"><p class="mock-feedback" role="status" aria-live="polite"></p><button class="secondary-button" type="submit">Save comparison baseline</button></div></form><div class="spec-record-list">${comparisonRows}</div></section>`;
  } else if (route === "parent-monitoring") {
    const profileCards = state.profiles.map((profile) => {
      const goals = state.goals.filter((item) => item.profileId === profile.id);
      const completedObjectives = state.academicPlans[profile.id]?.objectives?.filter((item) => item.status === "Complete").length ?? 0;
      return `<article class="panel parent-monitor-card"><div class="section-heading"><h2>${escapeHtml(profile.name)}</h2><span class="status-chip status-progress">${escapeHtml(profile.grade)} · demo</span></div><div class="report-stat-row"><div><strong>${goals.length}</strong><span>Family goals · demo</span></div><div><strong>${completedObjectives}</strong><span>Objectives checked · demo</span></div></div><p class="report-copy">This family overview contains local planning data only. Shared assignments, exam submissions, and educator-reviewed marks are shown in the schoolwork service.</p><a class="secondary-button" href="#exams-reports">Open shared schoolwork and report cards ${icon("arrow")}</a></article>`;
    }).join("");
    const goalRows = (state.goals ?? []).filter((item) => item.profileId === learner.id).map((item) => window.appShared.renderHomeOperationsRecord(item.title, `${item.target} · ${item.reviewDate || "Review date not set"}`, item.status)).join("");
    const messageRows = (state.tutorMessages ?? []).filter((item) => item.profileId === learner.id).map((item) => window.appShared.renderHomeOperationsRecord(`Tutor check-in · ${item.subject}`, item.note, item.status)).join("");
    const expenseRows = (state.expenses ?? []).filter((item) => item.profileId === learner.id).map((item) => window.appShared.renderHomeOperationsRecord(item.title, `${item.category} · ${item.amount} · ${item.date}`, "Planning note only")).join("");
    content = `<div class="sample-banner">${icon("shield")}<span>Parent monitoring uses local demo records only. Home School schedule and attendance are maintained in the separate admin service.</span></div>
      <div class="spec-record-actions"><a class="secondary-button" href="#timetable-attendance">Open Home School calendar and attendance ${icon("arrow")}</a></div>
      <div class="homeops-monitor-grid">${profileCards}</div>${profileSwitcher}
      ${formPanel("Set a family learning goal", "add-goal", `
        <label class="mock-field"><span>Goal</span><input name="title" maxlength="100" placeholder="e.g. Read four days this week" required></label>
        <label class="mock-field"><span>Goal category</span><select name="target" required>${optionList(["Study hours", "Lesson completion", "Homework", "Reading", "Offline activity", "Wellbeing break"])}</select></label>
        <label class="mock-field"><span>Review date</span><input name="reviewDate" type="date"></label>
        <label class="mock-field"><span>Family support note</span><input name="supportNote" placeholder="Optional reminder"></label>`, "Save family goal")}
      <section class="panel">${window.appShared.cardHeader("Learning goals and tutor communication")}<div class="spec-record-list">${goalRows || '<p class="empty-state">Set a goal for the active learner.</p>'}${messageRows || ""}</div><form class="mock-form" data-form="home-ops" data-home-flow="send-tutor-message"><div class="mock-fields"><label class="mock-field"><span>Message topic</span><select name="subject" required>${optionList(["Learning plan check-in", "Assignment question", "Schedule adjustment", "General progress"])}</select></label><label class="mock-field"><span>Message preview</span><textarea name="note" rows="2" maxlength="400" placeholder="Fictional note only" required></textarea></label></div><div class="mock-form-footer"><p class="mock-feedback" role="status" aria-live="polite"></p><button class="secondary-button" type="submit">Save tutor message preview</button></div></form></section>
      <div class="homeops-two-column"><section class="panel">${window.appShared.cardHeader("Parent notifications and privacy")}<p class="report-copy">Choose a local preference; no email, SMS, push notification, or public ranking is sent.</p><form class="mock-form" data-form="home-ops" data-home-flow="save-parent-settings"><div class="mock-fields"><label class="mock-field"><span>Notification preference</span><select name="notifications" required>${["In-app preview", "Email · not connected", "SMS · not connected", "Off"].map((item) => `<option ${state.parentSettings.notifications === item ? "selected" : ""}>${escapeHtml(item)}</option>`).join("")}</select></label><label class="mock-check"><input name="assignmentAlerts" type="checkbox" ${state.parentSettings.assignmentAlerts ? "checked" : ""}><span>Assignment reminders</span></label><label class="mock-check"><input name="attendanceAlerts" type="checkbox" ${state.parentSettings.attendanceAlerts ? "checked" : ""}><span>Attendance summaries</span></label><label class="mock-check"><input name="leaderboardOptIn" type="checkbox" ${state.parentSettings.leaderboardOptIn ? "checked" : ""}><span>Opt this demo learner into fictional leaderboard previews</span></label></div><div class="mock-form-footer"><p class="mock-feedback" role="status" aria-live="polite"></p><button class="secondary-button" type="submit">Save preference</button></div></form></section>
      <section class="panel">${window.appShared.cardHeader("Learning expense note")}<form class="mock-form" data-form="home-ops" data-home-flow="add-expense"><div class="mock-fields"><label class="mock-field"><span>Expense description</span><input name="title" maxlength="100" placeholder="e.g. Art materials · demo" required></label><label class="mock-field"><span>Category</span><select name="category" required>${optionList(["Books and materials", "Tutor planning note", "Trip budget", "Other"])}</select></label><label class="mock-field"><span>Amount note</span><input name="amount" placeholder="Optional sample amount"></label><label class="mock-field"><span>Date</span><input name="date" type="date" required></label></div><div class="mock-form-footer"><p class="mock-feedback" role="status" aria-live="polite"></p><button class="secondary-button" type="submit">Save expense note</button></div></form><div class="spec-record-list">${expenseRows || '<p class="empty-state">No demo expense notes.</p>'}</div></section></div>
      <section class="panel">${window.appShared.cardHeader("Family activity report")}<div class="spec-record-actions"><button class="button button-primary" type="button" data-homeops-action="download-family-report">Download family activity CSV</button></div><p class="demo-disclaimer">The fictional activity export excludes calendar and attendance records, which are managed in the Super Admin Home School workspace.</p></section>`;
  } else if (route === "family-rewards") {
    const rewards = readLearningDemoState().rewards ?? { xp: 0, coins: 0, completedChallenges: [], redeemedRewards: [] };
    const rewardRows = (state.rewardRequests ?? []).filter((item) => item.profileId === learner.id).map((item) => window.appShared.renderHomeOperationsRecord(
      item.title,
      `${item.milestone} · ${item.rewardType} · ${item.cost} demo coins`,
      item.status,
      item.status === "Awaiting parent approval" ? `<button class="secondary-button" type="button" data-homeops-action="approve-reward" data-reward-id="${escapeHtml(item.id)}">Approve demo reward</button>` : "",
    )).join("");
    content = `<div class="sample-banner">${icon("sparkles")}<span>XP and rewards have no monetary value. Certificates and competitions are participation previews, not qualifications or public rankings.</span></div>${profileSwitcher}
      <div class="spec-stats"><article class="spec-stat-card"><strong>${rewards.xp ?? 0}</strong><small>Student demo XP</small></article><article class="spec-stat-card"><strong>${rewards.coins ?? 0}</strong><small>Demo coins · no cash value</small></article><article class="spec-stat-card"><strong>${rewards.completedChallenges?.length ?? 0}</strong><small>Sample challenges claimed</small></article></div>
      ${formPanel("Request a parent-approved reward", "request-family-reward", `
        <label class="mock-field"><span>Reward / milestone</span><input name="title" maxlength="100" placeholder="e.g. Choose a family activity" required></label>
        <label class="mock-field"><span>Related achievement</span><select name="milestone" required>${optionList(["Daily learning streak", "Weekly challenge", "Subject progress", "Most improved · sample", "Creative project", "Reading milestone"])}</select></label>
        <label class="mock-field"><span>Reward type</span><select name="rewardType" required>${optionList(["Family activity", "Demo store item", "Badge preview", "Certificate preview", "Competition entry"])}</select></label>
        <label class="mock-field"><span>Demo coin cost</span><input name="cost" type="number" min="0" max="1000" value="0" required></label>`, "Submit reward request")}
      <section class="panel">${window.appShared.cardHeader("Reward and competition requests")}<div class="spec-record-list">${rewardRows || '<p class="empty-state">No requests yet. Add a milestone for the active learner.</p>'}</div><div class="spec-record-actions"><a class="secondary-button" href="#challenges">Daily and weekly challenges ${icon("arrow")}</a><a class="secondary-button" href="#rewards">Student reward store ${icon("arrow")}</a><a class="secondary-button" href="#leaderboard">Private leaderboard preview ${icon("arrow")}</a></div></section>`;
  } else if (route === "development-library") {
    const developmentAreas = ["Reading", "Writing", "Communication", "Mathematics", "Science", "Technology and coding", "Creativity and arts", "Physical education", "Social skills", "Life skills", "Financial literacy", "Critical thinking"];
    const resources = state.resources.map((item) => window.appShared.renderHomeOperationsRecord(
      item.title,
      `${item.format} · ${item.subject} · ${item.grade} · ${item.access}`,
      item.bookmarked ? "Bookmarked · demo" : "Library preview",
      `<span class="homeops-inline-actions"><button class="secondary-button" type="button" data-homeops-action="toggle-bookmark" data-resource-id="${escapeHtml(item.id)}">${item.bookmarked ? "Remove bookmark" : "Bookmark"}</button><button class="secondary-button" type="button" data-homeops-action="preview-download" data-resource-id="${escapeHtml(item.id)}">Offline preview</button></span>`,
    )).join("");
    const activityRows = state.development.filter((item) => item.profileId === learner.id).map((item) => window.appShared.renderHomeOperationsRecord(
      `${item.area} · ${item.title}`,
      `${item.minutes} minutes · ${item.reflection || "No reflection added"} · ${item.date}`,
      "Portfolio activity · demo",
    )).join("");
    content = `<div class="sample-banner">${icon("book")}<span>The digital library contains fictional entries only. Bookmarks are saved to your account; offline preview buttons do not download files or contact a service.</span></div>${profileSwitcher}
      ${formPanel("Add a family library resource", "add-resource", `
        <label class="mock-field"><span>Resource title</span><input name="title" maxlength="120" placeholder="Book, worksheet, audio, or activity" required></label>
        <label class="mock-field"><span>Format</span><select name="format" required>${optionList(["Digital book", "PDF worksheet", "Video", "Audio", "Flashcards", "Educational game", "Science experiment", "Reading material"])}</select></label>
        <label class="mock-field"><span>Subject / development area</span><select name="subject" required>${optionList(developmentAreas)}</select></label>
        <label class="mock-field"><span>Grade range</span><input name="grade" placeholder="e.g. Grades 5–7" required></label>
        <label class="mock-field"><span>Source / note</span><input name="source" placeholder="Optional demo citation or note"></label>`, "Add library item")}
      ${formPanel("Record a child-development activity", "add-development-activity", `
        <label class="mock-field"><span>Development area</span><select name="area" required>${optionList(developmentAreas)}</select></label>
        <label class="mock-field"><span>Activity</span><input name="title" maxlength="100" placeholder="e.g. Read a story aloud" required></label>
        <label class="mock-field"><span>Minutes</span><input name="minutes" type="number" min="1" max="600" value="20" required></label>
        <label class="mock-field"><span>Reflection</span><textarea name="reflection" rows="2" placeholder="What did the learner practise?"></textarea></label>`, "Add portfolio activity")}
      <section class="panel">${window.appShared.cardHeader("Digital library", `<span class="subtle-label">${state.resources.length} SAMPLE ITEMS</span>`)}<div class="spec-record-list">${resources}</div></section>
      <section class="panel">${window.appShared.cardHeader("Whole-child development portfolio", `<span class="subtle-label">${developmentAreas.length} DEVELOPMENT AREAS</span>`)}<div class="report-stat-row">${developmentAreas.map((area) => `<div><strong>${state.development.filter((item) => item.profileId === learner.id && item.area === area).length}</strong><span>${area}</span></div>`).join("")}</div><div class="spec-record-list">${activityRows || '<p class="empty-state">Log an activity to start a fictional child-development portfolio.</p>'}</div></section>`;
  } else if (route === "tutor-management") {
    const tutorOptions = state.tutors.map((item) => `<option value="${escapeHtml(item.id)}">${escapeHtml(item.name)} · ${escapeHtml(item.subjects)}</option>`).join("");
    const tutorRows = state.tutors.map((item) => window.appShared.renderHomeOperationsRecord(
      `${item.name} · ${item.subjects}`,
      `${item.qualifications} · Availability: ${item.availability} · ${item.performance}`,
      "Tutor profile · demo",
    )).join("");
    const tutorPerformanceRows = state.tutors.map((tutor) => {
      const allocations = state.tutorAssignments.filter((item) => item.tutorId === tutor.id);
      const graded = state.assignments.filter((item) => item.tutorId === tutor.id && item.status.startsWith("Graded"));
      const average = graded.length
        ? Math.round(graded.reduce((total, item) => total + (Number(item.score) / Number(item.maxScore)) * 100, 0) / graded.length)
        : null;
      return window.appShared.renderHomeOperationsRecord(
        tutor.name,
        `${allocations.length} learner allocations · ${graded.length} provisional reviews · ${average === null ? "No linked grade data" : `sample average ${average}%`}`,
        "Performance preview · not verified",
      );
    }).join("");
    const allocationRows = state.tutorAssignments.map((item) => {
      const tutor = state.tutors.find((entry) => entry.id === item.tutorId);
      const profile = state.profiles.find((entry) => entry.id === item.profileId);
      return window.appShared.renderHomeOperationsRecord(`${profile?.name ?? "Learner"} · ${item.subject}`, `Assigned to ${tutor?.name ?? "Tutor"} · class schedule ${item.schedule || "not set"} · availability ${tutor?.availability ?? "not set"}`, item.status);
    }).join("");
    const tutorCommunicationRows = state.tutorMessages.map((item) => {
      const profile = state.profiles.find((entry) => entry.id === item.profileId);
      return window.appShared.renderHomeOperationsRecord(
        `${profile?.name ?? "Learner"} · ${item.subject}`,
        `${item.note} · ${item.createdAt ? new Date(item.createdAt).toLocaleString() : "No date"}`,
        item.status,
      );
    }).join("");
    content = `<div class="sample-banner">${icon("users")}<span>Tutor qualifications, availability, performance, and communication are fictional. No tutor is hired, contacted, paid, or assigned through this UI.</span></div>${profileSwitcher}
      ${formPanel("Add a tutor profile", "add-tutor", `
        <label class="mock-field"><span>Tutor name</span><input name="name" maxlength="80" placeholder="Fictional tutor name" required></label>
        <label class="mock-field"><span>Qualifications</span><input name="qualifications" placeholder="Sample qualification" required></label>
        <label class="mock-field"><span>Subjects</span><input name="subjects" placeholder="Mathematics, Science" required></label>
        <label class="mock-field"><span>Availability</span><input name="availability" placeholder="Days and times · sample" required></label>
        <label class="mock-field"><span>Performance review note</span><textarea name="performance" rows="2" placeholder="No verified performance data"></textarea></label>`, "Save tutor profile")}
      <section class="panel">${window.appShared.cardHeader("Allocate tutor to learner and subject")}<form class="mock-form" data-form="home-ops" data-home-flow="assign-tutor"><div class="mock-fields"><label class="mock-field"><span>Tutor</span><select name="tutorId" required>${tutorOptions}</select></label><label class="mock-field"><span>Learner</span><select name="profileId" required>${profileOptions}</select></label><label class="mock-field"><span>Subject</span><select name="subject" required>${optionList(["Mathematics", "Reading and writing", "Science", "Technology", "Life skills"])}</select></label><label class="mock-field"><span>Class schedule</span><input name="schedule" placeholder="Availability slot · sample" required></label></div><div class="mock-form-footer"><p class="mock-feedback" role="status" aria-live="polite"></p><button class="button button-primary" type="submit">Save tutor allocation</button></div></form><div class="spec-record-list">${allocationRows || '<p class="empty-state">No tutor allocations.</p>'}</div></section>
      <section class="panel">${window.appShared.cardHeader("Tutor profiles and availability")}<div class="spec-record-list">${tutorRows}</div></section>`;
    content += `<section class="panel">${window.appShared.cardHeader("Tutor performance report preview")}<div class="spec-record-list">${tutorPerformanceRows}</div><p class="demo-disclaimer">Only assignments explicitly linked to a tutor are counted. These sample figures are not a performance evaluation.</p></section><section class="panel">${window.appShared.cardHeader("Family communication previews")}<div class="spec-record-list">${tutorCommunicationRows || '<p class="empty-state">No family messages recorded. Parent previews are not sent to tutors.</p>'}</div></section>`;
  } else if (route === "ai-learning-center") {
    const previewRows = (state.aiPreviews ?? []).filter((item) => item.profileId === learner.id).map((item) => window.appShared.renderHomeOperationsRecord(
      `${item.mode} · ${item.topic}`,
      `${item.output} · ${item.createdAt}`,
      "Scripted preview · not AI",
    )).join("");
    content = `<div class="sample-banner">${icon("sparkles")}<span>Every response below is a fixed local template. No AI model, learner profiling, voice/image input, adaptive difficulty, or automated decision-making is connected.</span></div>${profileSwitcher}
      <section class="panel">${window.appShared.cardHeader("Learning assistant preview")}<form class="mock-form" data-form="home-ops" data-home-flow="run-ai-preview"><div class="mock-fields">
        <label class="mock-field"><span>Preview mode</span><select name="mode" required>${optionList(["Quiz question", "Adaptive difficulty suggestion", "Learning gap analysis", "Weekly lesson plan", "Parent progress summary", "Tutor feedback draft", "Voice input preview", "Image input preview"])}</select></label>
        <label class="mock-field"><span>Subject</span><select name="subject" required>${optionList(["Mathematics", "Reading and writing", "Science", "Technology", "Life skills"])}</select></label>
        <label class="mock-field"><span>Topic or learning need</span><textarea name="topic" rows="2" maxlength="300" placeholder="Use fictional example text only" required></textarea></label>
        <label class="mock-field"><span>Difficulty</span><select name="difficulty" required>${optionList(["Starting", "Practising", "Confident", "Not applicable"])}</select></label>
      </div><div class="mock-form-footer"><p class="mock-feedback" role="status" aria-live="polite"></p><button class="button button-primary" type="submit">Show scripted preview</button></div></form></section>
      <section class="panel">${window.appShared.cardHeader("Preview history")}<div class="spec-record-list">${previewRows || '<p class="empty-state">Run a sample preview to see it here.</p>'}</div><p class="demo-disclaimer">Generated text is not instructional advice. A parent or teacher should review any real learning plan.</p></section>`;
  } else if (route === "school-admin-settings") {
    const settings = state.adminSettings ?? {};
    const publicSite = window.appShared.getPublicSiteAdminState();
    const requestedEditorRoute = publicSite.editorRoute ?? "public-about";
    const editorRoute = ["public-programs", "public-curriculum"].includes(requestedEditorRoute)
      ? "public-about"
      : requestedEditorRoute;
    const editorPage = publicPageData[editorRoute] ?? publicPageData["public-about"];
    const editorContent = publicSite.pages[editorRoute] ?? {};
    const editorCards = Array.isArray(editorContent.cards)
      ? editorContent.cards
      : editorPage.cards;
    const editorCardText = editorCards.map(([cardTitle, detail, note = "Explore the demo"]) => `${cardTitle} | ${detail} | ${note}`).join("\n");
    const inquiryRows = publicSite.inquiries.map((item) => window.appShared.renderHomeOperationsRecord(
      `${item.topic} · ${item.name}`,
      `${item.email} · ${item.message} · email forwarding: ${item.emailDelivery || "not recorded"} · ${new Date(item.createdAt).toLocaleString()}`,
      item.status,
      `<div class="spec-record-actions">${item.status === "new" ? `<button class="secondary-button" type="button" data-action="public-inquiry-reviewed" data-inquiry-id="${escapeHtml(item.id)}">Mark reviewed</button>` : ""}${item.status !== "archived" ? `<button class="secondary-button" type="button" data-action="public-inquiry-archive" data-inquiry-id="${escapeHtml(item.id)}">Archive</button>` : ""}</div>`,
    )).join("");
    const roleRows = (state.roleEntries ?? []).map((item) => window.appShared.renderHomeOperationsRecord(
      `${item.name} · ${item.role}`,
      `${item.scope} · ${item.status}`,
      "Access preview · not authorization",
    )).join("");
    const auditRows = (state.audit ?? []).slice(0, 8).map((item) => window.appShared.renderHomeOperationsRecord(
      item.action,
      `${item.actor} · ${item.savedAt} · ${item.summary}`,
      "Local demo audit",
    )).join("");
    const recoveryRows = (state.recoveryEvents ?? []).slice(-5).reverse().map((item) => window.appShared.renderHomeOperationsRecord(
      item.filename,
      `${item.size} bytes · ${item.date}`,
      item.status,
    )).join("");
    const publicSiteStatus = publicSite.loading
      ? window.appShared.renderLoadingState("Loading published pages and inquiries…")
      : publicSite.error
        ? `<p class="form-feedback" role="alert">Public site data could not be loaded: ${escapeHtml(publicSite.error)}</p><button class="secondary-button" type="button" data-action="reload-public-site-admin">Retry</button>`
        : "";
    const inquiryList = publicSite.loading
      ? window.appShared.renderLoadingState("Loading inquiries…")
      : inquiryRows || '<p class="empty-state">No inquiries have been received.</p>';
    content = `<div class="sample-banner">${icon("shield")}<span>Public page content and contact inquiries are managed in PostgreSQL. Other homeschool administration previews on this screen remain separate workflows.</span></div>
      <div class="homeops-two-column"><section class="panel">${window.appShared.cardHeader("Academic session and curriculum settings")}<form class="mock-form" data-form="home-ops" data-home-flow="save-admin-settings"><div class="mock-fields">
        <label class="mock-field"><span>Organization name</span><input name="organization" value="${escapeHtml(settings.organization ?? "Demo homeschool")}" maxlength="100" required></label>
        <label class="mock-field"><span>Academic year</span><input name="academicYear" value="${escapeHtml(settings.academicYear ?? new Date().getFullYear() + "–" + (new Date().getFullYear() + 1))}" maxlength="20" required></label>
        <label class="mock-field"><span>Curriculum framework</span><select name="curriculum" required>${optionList(["Custom homeschool plan", "National curriculum · sample", "International curriculum · sample", "Unmapped / draft"])}</select></label>
        <label class="mock-field"><span>Term structure</span><select name="termStructure" required>${optionList(["Two semesters", "Three terms", "Four quarters", "Flexible year"])}</select></label>
        <label class="mock-field"><span>Content approval</span><select name="approval" required>${optionList(["Parent review required", "Tutor review required", "Draft · no approval"])}</select></label>
        <label class="mock-field"><span>Data retention note</span><select name="retention" required>${optionList(["Session only", "Demo: clear at session end", "No retention policy · preview"])}</select></label>
        <label class="mock-check"><input name="privacyReviewed" type="checkbox" ${settings.privacyReviewed ? "checked" : ""}><span>Privacy notice preview reviewed</span></label>
        <label class="mock-check"><input name="securityReviewed" type="checkbox" ${settings.securityReviewed ? "checked" : ""}><span>Security checklist preview reviewed</span></label>
      </div><div class="mock-form-footer"><p class="mock-feedback" role="status" aria-live="polite"></p><button class="button button-primary" type="submit">Save admin preview</button></div></form></section>
      <section class="panel">${window.appShared.cardHeader("Role and access-control preview")}<p class="demo-disclaimer">Role entries are labels for the prototype only; they grant no access permissions.</p><form class="mock-form" data-form="home-ops" data-home-flow="add-role-entry"><div class="mock-fields"><label class="mock-field"><span>Name</span><input name="name" maxlength="80" placeholder="Fictional user" required></label><label class="mock-field"><span>Role</span><select name="role" required>${optionList(["Student", "Parent", "Teacher", "Tutor", "Admin"])}</select></label><label class="mock-field"><span>Scope</span><input name="scope" placeholder="e.g. Child profile · demo" required></label></div><div class="mock-form-footer"><p class="mock-feedback" role="status" aria-live="polite"></p><button class="secondary-button" type="submit">Add role preview</button></div></form><div class="spec-record-list">${roleRows || '<p class="empty-state">No role previews configured.</p>'}</div></section></div>
      <div class="homeops-two-column"><section class="panel">${window.appShared.cardHeader("Backup and recovery preview")}<p class="report-copy">Download exports this browser demo's known fictional records. Restoring data from a file is disabled.</p><div class="spec-record-actions"><button class="button button-primary" type="button" data-homeops-action="download-demo-backup">Download demo backup JSON</button></div><div class="spec-record-list">${recoveryRows || '<p class="empty-state">No recovery requests recorded.</p>'}</div></section>
      <section class="panel">${window.appShared.cardHeader("Privacy, security, and audit preview")}<div class="report-stat-row"><div><strong>${settings.privacyReviewed ? "Reviewed" : "Pending"}</strong><span>Privacy notice preview</span></div><div><strong>${settings.securityReviewed ? "Reviewed" : "Pending"}</strong><span>Security checklist preview</span></div><div><strong>Session only</strong><span>Data handling</span></div></div><div class="spec-record-list">${auditRows || '<p class="empty-state">Admin actions will appear in the local preview audit.</p>'}</div><p class="demo-disclaimer">Production-grade access control, consent records, encryption, retention, audit exports, and disaster recovery remain outside this UI prototype.</p></section></div>
      <section class="panel">${window.appShared.cardHeader("Public website content editor", '<span class="subtle-label">PUBLISHED CONTENT</span>')}${publicSiteStatus}<form class="mock-form" data-form="public-content-editor"><div class="mock-fields">
        <label class="mock-field"><span>Page</span><select name="page">${publicPageLinks.filter(([, target]) => editablePublicPageRoutes.includes(target)).map(([label, target]) => `<option value="${target}" ${target === editorRoute ? "selected" : ""}>${escapeHtml(label)}</option>`).join("")}</select></label>
        <label class="mock-field"><span>Headline</span><input name="title" maxlength="120" value="${escapeHtml(editorContent.title ?? editorPage.title)}" required></label>
        <label class="mock-field"><span>Introduction</span><textarea name="intro" rows="3" maxlength="400" required>${escapeHtml(editorContent.intro ?? editorPage.intro)}</textarea></label>
        <label class="mock-field"><span>Feature cards · one per line: title | description | label</span><textarea name="cards" rows="5" maxlength="2400">${escapeHtml(editorCardText)}</textarea></label>
      </div><div class="mock-form-footer"><p class="mock-feedback" role="status" aria-live="polite"></p><button class="button button-primary" type="submit">Publish page copy</button><button class="secondary-button" type="button" data-action="reset-public-content" data-page="${escapeHtml(editorRoute)}">Restore defaults</button></div></form><p class="report-copy">Changes are published immediately and appear on the public page.</p></section>
      <section class="panel">${window.appShared.cardHeader(`Public inquiry inbox · ${publicSite.inquiries.length}`)}<p class="report-copy">New contact submissions are available here for review.</p><div class="spec-record-list">${inquiryList}</div></section>`;
  }
  const isPublicSiteAdmin = route === "school-admin-settings";
  return content ? {
    title,
    subtitle: isPublicSiteAdmin ? "PUBLIC WEBSITE MANAGEMENT · DATABASE-BACKED" : subtitle,
    content: isPublicSiteAdmin
      ? content
      : `<div class="sample-banner">${icon("shield")}<span>Session-only homeschool UI preview · fictional records · no production services connected.</span></div>${content}`,
  } : null;
}


function studyPlanRow(plan, subjects, learnerId) {
  const looks = { completed: ["check", "green"], in_progress: ["play", "orange"] };
  const [iconName, tone] = looks[plan.status] ?? ["calendar", "blue"];
  const date = String(plan.studyDate).slice(0, 10);
  const day = new Date(`${date}T00:00:00`);
  const planSubjects = Array.isArray(plan.selectionSubjects) ? plan.selectionSubjects : subjects;
  const statuses = [["planned", "Planned"], ["in_progress", "In progress"], ["completed", "Completed"]];
  return `<article class="ep-item-card ep-plan-card">
    ${epRecord({
    title: plan.title,
    detail: `${plan.subject} · ${plan.topic} · ${Number.isNaN(day.getTime()) ? date : day.toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short", year: "numeric" })} · ${plan.durationMinutes} min${plan.board ? ` · ${plan.board} · Grade ${plan.grade}` : ""}`,
    iconName, tone, badge: plan.status.replaceAll("_", " "),
  })}
    ${plan.notes ? `<p class="ep-caption">${escapeHtml(plan.notes)}</p>` : ""}
    <details class="ep-disclosure"><summary>Update this item</summary>
      <form class="ep-form" data-form="family-study-plan-update" data-plan-id="${escapeHtml(plan.id)}" data-learner-id="${escapeHtml(learnerId)}"><div class="ep-fields">
        <label class="ep-field"><span>Title</span><input name="title" maxlength="160" value="${escapeHtml(plan.title)}" required></label>
        <label class="ep-field"><span>Subject</span><select name="subject" required>${planSubjects.map((subject) => `<option ${subject === plan.subject ? "selected" : ""}>${escapeHtml(subject)}</option>`).join("")}</select></label>
        <label class="ep-field"><span>Topic</span><input name="topic" maxlength="240" value="${escapeHtml(plan.topic)}" required></label>
        <label class="ep-field"><span>Study date</span><input name="studyDate" type="date" value="${escapeHtml(date)}" required></label>
        <label class="ep-field"><span>Minutes</span><input name="durationMinutes" type="number" min="5" max="600" value="${escapeHtml(plan.durationMinutes)}" required></label>
        <label class="ep-field"><span>Status</span><select name="status">${statuses.map(([value, label]) => `<option value="${value}" ${plan.status === value ? "selected" : ""}>${label}</option>`).join("")}</select></label>
        <label class="ep-field"><span>Notes</span><textarea name="notes" maxlength="2000" rows="2">${escapeHtml(plan.notes || "")}</textarea></label>
      </div><div class="ep-form-footer"><p class="mock-feedback" role="status" aria-live="polite"></p><button class="ep-button ep-button-secondary" type="button" data-action="delete-study-plan" data-plan-id="${escapeHtml(plan.id)}" data-learner-id="${escapeHtml(learnerId)}">Delete</button><button class="ep-button ep-button-primary" type="submit">Save changes</button></div></form>
    </details>
  </article>`;
}

export async function renderFamilyStudyPlanService() {
  const app = document.querySelector("#app");
  const routeAtStart = window.location.hash.slice(1);
  const account = currentApiUser();
  const isStudent = account?.role === "student";
  const isParent = account?.role === "parent";
  const { panelHeader } = window.appShared;
  const show = (content) => {
    if (window.location.hash.slice(1) !== routeAtStart) return;
    app.innerHTML = window.appShared.renderShell(content, "Study plan", "CURRICULUM · PLANNED ACTIVITIES");
  };
  show(epLoading("Loading the curriculum and study plan…"));
  try {
    let learnerId;
    let data = await window.edupilotApi.request("/api/learning/study-plans");
    // A student's own activities (including AI suggestions they saved) live in a separate list.
    const ownPlan = isStudent ? await window.edupilotApi.request("/api/learning/study-plan") : null;
    const learners = Array.isArray(data.learners) ? data.learners : [];
    if (isStudent) {
      learnerId = String(data.learnerId);
    } else {
      if (!learners.length) {
        show(epPage(isParent
          ? epEmptyState({ title: "No linked learners yet", text: "Add a child in Child access first, then plan their study time here.", action: `<a class="ep-button ep-button-primary" href="#family-setup">Add a child ${icon("arrow")}</a>` })
          : epEmptyState({ title: "No connected learners yet", text: "Curriculum and study plans appear here after a learner connection is accepted.", action: `<a class="ep-button ep-button-primary" href="#tutor-dashboard">Open dashboard ${icon("arrow")}</a>` })));
        return;
      }
      const saved = sessionStorage.getItem("edupilotStudyPlanLearnerId") || "";
      learnerId = learners.some((learner) => String(learner.id) === saved) ? saved : String(learners[0].id);
      sessionStorage.setItem("edupilotStudyPlanLearnerId", learnerId);
      data = await window.edupilotApi.request(`/api/learning/study-plans?learnerId=${encodeURIComponent(learnerId)}`);
    }
    const selection = data.selection;
    const subjects = Array.isArray(selection?.subjects) ? selection.subjects : [];
    const plans = Array.isArray(data.plans) ? data.plans : [];
    const learnerSelector = isStudent ? ""
      : `<section class="ep-card ep-learner-switch">${epAvatar(learners.find((learner) => String(learner.id) === learnerId)?.name)}<span class="ep-record-copy"><strong>${escapeHtml(learners.find((learner) => String(learner.id) === learnerId)?.name || "")}</strong><small>Study plan shown for this ${isParent ? "child" : "learner"}</small></span><label class="ep-field"><span>${isParent ? "Switch child" : "Switch learner"}</span><select data-action="choose-study-plan-learner">${learners.map((learner) => `<option value="${escapeHtml(learner.id)}" ${String(learner.id) === learnerId ? "selected" : ""}>${escapeHtml(learner.name)}</option>`).join("")}</select></label></section>`;
    const selectionPanel = `<section class="ep-panel">${panelHeader("Board and syllabus", "", "curriculum")}<div class="ep-card ep-panel-body">${selection
      ? `<div class="ep-record-list">
          ${epRecord({ title: `${selection.board} · Grade ${selection.grade}`, detail: [selection.curriculum, selection.academicYear].filter(Boolean).join(" · "), iconName: "graduation-cap" })}
          ${epRecord({ title: "Subjects", detail: subjects.join(", ") || "None selected", iconName: "book-open", tone: "purple" })}
        </div>
        ${selection.syllabusUrl || isParent ? `<div class="ep-actions">${selection.syllabusUrl ? `<a class="ep-button ep-button-secondary" href="${escapeHtml(selection.syllabusUrl)}">${icon("download")} ${escapeHtml(selection.syllabusName || "Download syllabus")}</a>` : ""}${isParent ? '<a class="ep-button ep-button-secondary" href="#family-setup">Change curriculum</a>' : ""}</div>` : ""}`
      : `<p class="ep-empty-line">${isStudent ? "Your parent or guardian has not chosen your board, grade and subjects yet. Shared plans start after that; you can still plan your own activities below." : "The parent or guardian needs to choose the learner's board, grade and subjects before shared plans can be created."}</p>${isParent ? '<a class="ep-button ep-button-primary" href="#family-setup">Choose a curriculum</a>' : ""}`}</div></section>`;
    const createForm = selection ? `<section class="ep-panel">${panelHeader("Add to the study plan", "", "planning")}<div class="ep-card ep-panel-body">
      <form class="ep-form" data-form="family-study-plan-create" data-learner-id="${escapeHtml(learnerId)}"><div class="ep-fields">
        <label class="ep-field"><span>Plan title</span><input name="title" maxlength="160" required></label>
        <label class="ep-field"><span>Subject</span><select name="subject" required><option value="">Choose a subject</option>${subjects.map((subject) => `<option>${escapeHtml(subject)}</option>`).join("")}</select></label>
        <label class="ep-field"><span>Topic or goal</span><input name="topic" maxlength="240" required></label>
        <label class="ep-field"><span>Study date</span><input name="studyDate" type="date" required></label>
        <label class="ep-field"><span>Minutes</span><input name="durationMinutes" type="number" min="5" max="600" value="30" required></label>
        <label class="ep-field"><span>Notes · optional</span><textarea name="notes" maxlength="2000" rows="2"></textarea></label>
      </div><div class="ep-form-footer"><p class="mock-feedback" role="status" aria-live="polite"></p><button class="ep-button ep-button-primary" type="submit">Add to plan</button></div></form></div></section>` : "";
    const completedPlans = plans.filter((plan) => plan.status === "completed").length;
    const planSummary = plans.length ? `<div class="ep-grid ep-stats">${epStat({ value: String(plans.length), label: "Planned items", iconName: "calendar-check", tone: "blue" })}${epStat({ value: `${completedPlans} of ${plans.length}`, label: "Completed", iconName: "circle-check", tone: "green" })}${epStat({ value: String(plans.filter((plan) => plan.status === "in_progress").length), label: "In progress", iconName: "play", tone: "orange" })}${epStat({ value: `${plans.filter((plan) => plan.status !== "completed").reduce((total, plan) => total + Number(plan.durationMinutes || 0), 0)} min`, label: "Study time still planned", iconName: "clock", tone: "purple" })}</div>` : "";
    const planPanel = selection || plans.length ? `<section class="ep-panel">${panelHeader(`Shared study plan · ${plans.length} item${plans.length === 1 ? "" : "s"}`, "", "study plan")}<div class="ep-card ep-panel-body">${plans.length
      ? `${epProgress(plans.filter((plan) => plan.status === "completed").length, plans.length, "Items completed")}<div class="ep-stack">${plans.map((plan) => studyPlanRow(plan, subjects, learnerId)).join("")}</div>`
      : '<p class="ep-empty-line">Nothing is planned yet. Add the first item above.</p>'}</div></section>` : "";
    show(epPage(`<div class="ep-notice ep-notice-line ep-tone-blue">${icon("shield")}<span>The learner, linked parents and connected educators can all see and update the shared plan.</span></div>
      ${learnerSelector}${planSummary}${createForm ? `<div class="ep-split ep-panel-grid ep-home-split">${createForm}${selectionPanel.replace('<section class="ep-panel">', '<aside class="ep-panel">').replace(/<\/section>$/, "</aside>")}</div>` : selectionPanel}${planPanel}${ownPlan ? renderLearningStudyPlan(ownPlan) : ""}`));
  } catch (error) {
    show(learningServiceError(error.message));
  }
}
