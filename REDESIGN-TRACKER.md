# EduPilot Redesign — Portal Tracker

Restructured 2026-12-20 at the user's request: tracked **by portal**, not by
source file. Same mockup design throughout (light blue, pill nav, navy
section labels, tinted cards, radius-16 cards, radius-12 controls, Inter
type, `ep-*` components from `client/components/ui-kit.js`). Keep the
existing logo (`assets/edupilot-logo.jpeg`).

**5 portals** (how the user wants this grouped, not the app's internal
8 `navArea` names):
1. **Parent** — `navArea: "Parent portal"`
2. **Child / Student** — `navArea: "Student learning"` + the child-facing half of `"Home School learner"`
3. **Teacher / Tutor** — `navArea: "Tutor portal"`
4. **Admin** — `navArea: "Content operations"` + `"Academy operations"` + `"Finance operations"`
5. **Super Admin** — `navArea: "System operations"`

**Order: Parent → Child → Teacher/Tutor → Admin → Super Admin.**

Status legend: `[ ]` not started · `[~]` in progress · `[x]` done + verified with screenshots

Shared foundation already in place (reused by every portal below):
- [x] Design tokens (`design-system.css` `:root`) — colors/radius/shadow match the mockup's palette exactly (Primary Blue `#2868EB`, Primary Teal `#27B9C7`, Navy Dark `#102B4C`, Sidebar BG `#0E2A4D`, Page BG `#F3F7FF`)
- [x] Shared `ep-*` components (`client/components/ui-kit.js`), public header/footer (`client/components/site-shell.js`)
- [x] 6 public pages + the whole pre-login auth flow (`client/pages/auth.js`) — built & verified
- [x] **My profile** (`#my-profile`, `client/pages/my-profile.js` + `client/styles/my-profile.css`), 2026-12-21. For Parent, Student, Teacher and Tutor; Admin and Super Admin keep `account-profile`, which redirects to My profile for the four roles. Covers: photo upload, change and remove (topbar and sidebar avatars too), optional personal details with edit and clear, email change by emailed code (password first), the parent's children's photos, the student's school details, the teacher's or tutor's teaching details (accounts with an educator application) plus the dual-workspace switch, preferences, password, and deactivate. Checked against the real local server in headless Edge at 1440px and 390px.
- [x] Card motion (`client/styles/motion.css`), 2026-12-21: wave cards (stat, info, plan) drift and swell; action and feature cards get a scrolling CSS wave strip; card and notice icons float; feature-card bars pulse; hover and focus lift cards; sidebar: logo floats in a turning halo, active item sheen, hover slide and icon pop, waves on the bottom account card. Scoped to signed-in portals (`.app-shell .ep-portal`); off with Reduce motion.
- [x] Sign-up asks only for name, email, password and confirm password (eye toggles). Accounts become active on email verification; there are no profile or phone gates. "Keep me signed in" is unticked by default (30 days when ticked, otherwise a browser-session cookie). The sign-in code step uses the ep design. Educator and family onboarding status screens moved to ep classes.
- [x] Signed-in shell (sidebar/topbar, `renderShell` in `app.js`) — ~200 `.app-shell`-scoped rules already give every portal the navy sidebar, gradient active pill nav, radius-12 buttons/inputs — visually confirmed on the Parent portal

That shell styling is **chrome only**: it does not touch what's inside each
page's `<div class="page-content">`. Every screen audited below still uses
the pre-redesign building blocks — `.panel`, `.spec-stat-card`, `.spec-record`,
`.mock-form`/`.mock-field`, `.stat-grid`/`.stat-card`, `.button`/`.secondary-button`,
`.section-heading` with a plain `.tag` — none of which are the mockup's
`ep-card` / `epBadge` / `epActionCard` components. That page-content rebuild
is the real work for every portal below, same as the 6 public pages got.

---

## 1. Parent portal — rebuilt 2026-12-20

Checked in headless Edge at 1440px and 390px with mocked, fictional API data
(no legacy classes left, no horizontal overflow, no JS errors). Not yet
checked against the real server and database.

**Mockup pass 2026-12-21** (Dashboard, Reports, Live classes, Plans, Invoices),
checked at 1920/1440/390px with mocked data:

- Header: `client/components/portal-header.js` (`renderPortalTopbar`, used by
  `renderShell`). Parents get top nav pills (Dashboard · Reports · Live
  classes · Plans · Invoices · More ▾); every portal gets "Search anything"
  with Ctrl/⌘ K, a bell whose dot reflects real unread notifications, and a
  profile dropdown (account, notifications, support, log out). Below 1200px
  the pills hide and the breadcrumb returns.
- CSS for this pass: `client/styles/parent-portal.css` (loaded after
  `design-system.css`; kept separate because another session was editing
  `design-system.css` at the same time — merge it in later if wanted).
- Dashboard: "Reports, classes and billing" feature cards (live chip, active
  plan, pending invoices). Reports: summary stats + score chips (no averages).
  Live classes: card grid, Live now first; parents see classes before the
  educator search. Plans: current-plan hero + marked plan card. Invoices:
  summary stats, amount column, refund form folded into a disclosure.
- Shared components upgraded the same day (apply wherever they appear):
  `.ep-empty-line` now shows the mockup "no data" box illustration (all
  portals, CSS only); new `epAvatar` (initials) and `epMetaChips` in
  `ui-kit.js`, used by the dashboard learner card, Family insights and
  Child access.
- Home screens, same day (`renderHomeSchoolPage` in `client/pages/family.js`,
  CSS at the end of `parent-portal.css`), checked at 1440/390px in the
  set-up and not-started states:
  - Setup screens (onboarding, consents, baseline, ILP) share a "Family
    setup" stepper built from the saved state, and an orange notice that
    links any earlier step still missing (the same cases where saving is
    refused).
  - Onboarding, baseline, ILP, mentor and exams put the form beside a status
    aside: the saved learner profile, the plan summary with an Approve button
    while the plan is Proposed, saved requests, and the checklist.
  - Consent and baseline choices are icon cards marked Required or Optional.
  - Portfolio and reports use record cards. Their stats show only when there
    are entries, and the "Not measured" mastery stat was removed.
  - The overview and calendar already had the new design.
- Collapsed "Parent portal" group (A65, A66, A68, A71, A72, A84), same day,
  checked at 1440/390px as a parent and at 1440px as a tutor:
  - `renderFamilyCollaborationPage` (family-records, academic-year,
    family-rewards; the educator routes that use it change too):
    - Status counts appear once any record exists.
    - The form sits beside a "How it works" aside.
    - Submission cards have an avatar head, a status badge per status, meta
      chips, a details grid (`dl.ep-detail-grid`) and a "Conversation"
      thread with author avatars.
  - parent-monitoring: the planner stats come first. Leaderboard privacy and
    reward requests sit side by side, with learner avatars, a Sharing
    on/Private badge and coin chips.
  - timetable-attendance (parent): the notice plus three feature cards
    (planner, Home calendar, live classes).
  - family-insights already had the new design.

### Which code is live
- `parent-dashboard` and `home-parent-dashboard` → `renderParentDashboardPage`
- `parent-report` → `renderLearningService` (`student.js`) + `renderSchoolworkReport` (`app.js`)
- `family-setup` → `renderAccountServicePage` (`app.js`)
- `home-calendar` → `renderFamilyPlannerPage`
- The static demo versions of these pages could never be reached and were removed.

### A. Academy family tracking
- [x] Parent & family overview (`parent-dashboard`)
- [x] Child report (`parent-report`)
- [x] Live classes (`live-classes`, `class-details`, `classroom`, `recordings`) — shared with Child and Teacher/Tutor; the calendar was also checked as a teacher, the joined classroom was not
- [x] Child access (`family-setup`)
- [x] Plans (`plan-subscription`)
- [x] Invoices (`invoices`)
- [x] Family learning insights (`family-insights`)
- [x] Family planning (`family-planner`)
- [x] Parent monitoring (`parent-monitoring`)
- [x] Missed by the first audit: `family-records`, `academic-year`, `family-rewards` (`renderFamilyCollaborationPage`), `timetable-attendance`

### B. Home School (parent side)
- [x] `home-parent-dashboard`, `home-onboarding`, `home-consents`, `home-baseline`, `home-ilp`, `home-calendar`, `home-portfolio`, `home-reports`, `home-mentor`, `home-exams`

### Other screens parents reach, mockup pass 2026-12-21
Checked at 1440/390px as a parent; the shared ones were also checked at
1440px as a tutor. Mock data only.
- [x] Child access (`family-setup`):
  - Stats appear once a learner is linked.
  - Each card has a top stripe.
  - The learner profile is a details grid.
  - The notice and create-form text now say an account is active once the
    learner verifies their email (fixed 2026-12-21; matches the server).
- [x] `notifications`: New and Earlier groups, plus an unread badge.
- [x] `support`:
  - The form sits beside a "Before you send" aside.
  - Request cards have a status badge and a reply thread.
  - Every portal uses this page.
- [x] `study-plan`:
  - A learner switch card with an avatar.
  - Stats appear once there are plan items.
  - The add form sits beside Board and syllabus.
- [x] `assignments-hub`, `exams-reports` (`renderSchoolworkItem`):
  - Status counts appear once items exist.
  - Cards have an icon head and meta chips.
  - Submission and feedback blocks.
  - Shared with Child and Teacher/Tutor.
- [x] Parent `classroom`:
  - A class summary card with a LIVE chip and meta chips.
  - Labelled document and whiteboard panels.
  - An empty-document hint.
- [x] `my-profile` already matched the mockup and was left alone (another
  session edits it). Note: my mock server needed `/api/auth/my-profile` added
  to show it.

### New functionality, 2026-12-21 (uncommitted)
Tested against the real server on a throwaway Postgres database (since
dropped): 43 API checks plus browser flows at 1440/390px.
- [x] Schoolwork attachments:
  - Learners attach PDF, PNG, JPG or WebP files, up to 10 MB each and 5 per
    submission, when submitting or while the work awaits review.
  - Route: `POST /api/schoolwork/submissions/:id/files`.
  - The type is checked from the file's bytes (`upload-validation.js`).
- [x] Notifications:
  - Open button (screen chosen by title and role, see
    `notificationTargets` in `app.js`), Mark all as read, Delete.
  - Routes: `POST /api/notifications/read-all`,
    `DELETE /api/notifications/:id`.
- [x] Support conversation:
  - New tables `support_request_messages` and `support_request_files`.
  - The requester can reply; a reply reopens a resolved request.
  - Both sides can attach files, up to 5 MB each and 5 per request.
  - Old single staff replies are copied into the conversation on startup.
- Uploads are saved as `unscanned`; schoolwork and support downloads allow
  that (forced download, nosniff), since no virus scanner exists yet.

### Reusable pieces for the next portals
- `ui-kit.js`: `epPage` (wrapper, required), `epStat`, `epRecord`, `epProgress`
- `panelHeader` (`app.js`, also on `window.appShared`): navy label; follow it with `<div class="ep-card ep-panel-body">`
- CSS: last section of `design-system.css`, scoped to `.app-shell .ep-portal`

---

## 2. Child / Student portal — rebuilt 2026-12-21 (uncommitted)
The Home School child views (`home-today`, `home-lesson`, `home-projects`, `home-child-portfolio`, `home-child-help`) were done with the Parent portal (same function).

### Audit: which code really serves each tab
| Route(s) | Renderer |
|---|---|
| dashboard, courses, course-detail, learner-catalog, lesson, diagnostic, diagnostic-question, practice, assessments, assessment-attempt, results, progress, source-viewer, exam-readiness, result-review | `renderLearningService` (`student.js`) |
| tutor, ai-learning-center, ai-assistant-lab, tutor-agent-hub, recommendation-center, learning-intelligence, adaptive-profile | `renderAIServicePage` (`student.js`) — Learning profile / Learning intelligence / Recommendations open the same page, and so do the two AI assistant links |
| study-plan | `renderFamilyStudyPlanService` (`family.js`), now also shows the student's own activities (`renderLearningStudyPlan`) |
| challenges, rewards, leaderboard | `renderLearningPage` → `renderStudentGamificationPage` |
| assignments-hub, exams-reports | `renderSchoolworkPage` (`app.js`) |
| notifications, support, account-profile | `renderAccountServicePage` (`app.js`) |
| learning-experience-hub, assessment-intelligence | their `*Service` functions (`student.js`) |
| experiential-studio, learning-systems | `advancedPages` (`app.js`) |
| analytics-studio | `renderOperationsAnalyticsPage` (`app.js`) |
| competition-center, learning-materials, development-library, family-rewards | family collaboration page (done with Parent) |

20 unreachable demo renderers were removed from `student.js`, and so were dead router branches and the post-render demo banners in `app.js`.

### Screens (checked at 1440px and 390px, with data and empty, headless Edge + mocked API)
- [x] Overview — stats, My courses (art tile cards), XP card / level / My badges, 3 challenges, study shortcuts
- [x] Course catalog, My courses, Course overview (hero, lessons, checks)
- [x] Lesson (reading column + objectives + continue links, Next lesson), Source evidence
- [x] Starting check / Practice / Assessments lists, Assessment attempt (question cards), Result (score ring + answer review)
- [x] Learning report, Assessment readiness, Result recheck, Assessment intelligence
- [x] AI tutor (chat), AI learning profile / assistant / recommendations
- [x] Study plan (shared plan + own activities), Learning library, Project studio, Learning systems, Analytics
- [x] Challenges, Rewards, Leaderboard
- [x] Assignments, Exams and report cards, Notifications, Support, Account profile
- Shared pages rechecked as parent and teacher: study plan, schoolwork, support, notifications, account, marking-queue, academic-studio

### Bugs fixed
- `assessment-attempt` was missing from the course branch, so graded assessments opened an empty page (already in the original code).
- AI "Add to my study plan" saved to a list no page showed; the study plan page now shows it.
- Invented data removed: sample scores (Algebra 45% …) in Learning systems, a "Gems 2" balance and a fake marketplace, "You're making steady progress this week" in the sidebar.
- Enroll button no longer shown to parents (the server only lets students enrol).
- `window.appShared.refreshLiveClasses` was used by `educator.js` but never shared (live-class actions there would throw).
- Dashboard XP/challenges were never shown; now from the real reward snapshot.

### Not tested
- Against the real server/database. Click-through ran on the mock (enrol, finish lesson, submit attempt, claim challenge, reward, both study plans, AI tutor, AI add-to-plan, support, notification, schoolwork submit, flashcard, schedule comparison): each sent the expected request.

## 3. Teacher / Tutor portal — not yet audited
`Tutor portal` navArea (dashboard, roster, scheduling, marking queue, rubric
workspace, educator studio, assessment studio, educator-facing messaging) —
spread across `app.js` (still unextracted educator-onboarding/connection
screens) and `client/pages/educator.js`. Audit before starting.

## 4. Admin portal — not yet audited
Folds together `Content operations` + `Academy operations` + `Finance operations`
navAreas (curriculum/content approval, question bank, enrollment admin,
course authoring, gamification admin, finance reconciliation, refunds,
invoices-for-staff). Mostly the generic `renderSpecPage` template
(`specPageData`/`specScreenByRoute` in `app.js`) plus `client/pages/educator.js`.
Audit before starting.

## 5. Super Admin portal — not yet audited
`System operations` navArea (access control, admin access requests, safety
review, AI monitoring, platform controls, interoperability, audit &
integrations, Home School calendar/attendance admin) plus the internal
`renderPlatformArchitecturePage`/`renderDevelopmentRoadmapPage` pages. Audit
before starting.

---

## Working rules (carried over)
- Reuse `ep-*` tokens/components — don't reinvent per screen.
- `design-system.css` loads after `styles.css` and overrides it — add new rules there, not in `styles.css`.
- No invented/zero/embarrassing stats on real screens.
- Verify each screen with real screenshots before marking `[x]`. Headless Edge works: `C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe` with `--headless=new --remote-debugging-port`.
- Don't touch the logo.
- Check the router in `app.js` (`render`) for which renderer a route really uses before redesigning it.
