# Teach my children (parent as teacher): tracker

Planned 2026-12-23. Every new screen uses the new design (ep- components, same look as the redesigned portals).

What this is: a parent who home-schools teaches their own children inside the **Parent portal**. They do not need a teacher account. The nine "Home …" screens in the parent menu are demo screens today. This plan replaces them with one **Teach** section that works on real children.

Why the Parent portal and not the Teacher portal:
- A teacher account gets a public profile and shows up in Find teachers. A parent teaching their own child shouldn't be listed for other families.
- In the Teacher portal, the parent would have to connect to their own child like a stranger's child.
- The children, curriculum choices and study plans already live in the Parent portal.
- (Teacher sign-up no longer needs admin approval: a verified email activates the account. So approval is not the reason.)

Rules for the whole feature:
- Every screen works on the parent's **linked children** (Child access), with a child picker at the top. No demo learners.
- Data is saved in proper database tables, not in the `edupilotHomeschool` / `edupilotHomeOperations` account-state blobs.
- A parent can only see and change their own linked children.
- What the parent sets for a child also shows in that child's student portal.
- Reuse what exists: curriculum library and child curriculum selection, lesson plans, My materials, learning assessments, schoolwork, live-class recording consent, teacher messaging.
- The AI never receives children's names or personal details.

Starting point (2026-12-23):
- Real today: **Home learning overview** is a copy of Parent & family overview; **Home weekly calendar** is a copy of Family planning.
- Demo today: Home learner setup, Home consent & permissions, Home baseline checks, Home learning plan, Home portfolio, Home family reports, Home mentor support. Their data is one JSON blob per account, not linked to a real child. Mentor requests are never sent.
- Schoolwork (assigning and checking work) is teacher-only on the server (`POST /api/schoolwork`, submission review).

Built 2026-12-23 (Phases 1-5; Phase 6 not started):
- Server: `home-teaching.js` (checks and calculations, tests in `tests/home-teaching.test.js`), `home-teaching-routes.js` (`/api/teach/*`, tables `home_*`).
- Client: `client/pages/teach.js` (Today, Setup, Ask for help, teacher "Shared by families", admin "Family help requests", child "Starting checks"), `teach-plan.js` (Learning plan, Timetable), `teach-records.js` (Work, Portfolio, Starting checks, Reports), `client/components/teach-common.js`, `client/styles/teach.css`.
- The old `home-*` routes redirect to their Teach screen; the demo pages and their form handlers are removed (Exam pathways stays).
- Permissions are enforced on the server: AI routes, child-teacher messaging, recording requests.

## Phase 1: Teach section, learner setup and permissions (Parent, Child)
- [x] Parent menu: replace the nine "Home …" items with a **Teach** group (Exam pathways and Family planning stay where they are)
- [x] "I teach my children" switch per child; the Teach screens only list children where it is on
- [x] **Home-school profile** for a linked child: start date, school days and hours per week, grade level per subject, curriculum and board (from the existing child curriculum selection)
- [x] Learning needs: learning style, special needs, accommodations (extra time, shorter tasks, read-aloud)
- [x] Who teaches each subject: Parent, other family member, or a connected teacher
- [x] **Permissions** per child that the app actually enforces: AI tutor, messaging with teachers, live-class recording (linked to the existing recording consent), leaderboard visibility (linked to the existing leaderboard consent)
- [x] Permission history: every allow / revoke with date and who changed it
- [x] Child portal follows the permissions (for example, the AI tutor is hidden when it is off)
- [x] Old demo data in `edupilotHomeschool` is not moved over (it only held made-up records); stop reading and writing it

## Phase 2: Learning plan and weekly timetable (Parent, Child)
- [x] **Learning plan** per child per term: goals per subject, each linked to curriculum objectives from the library
- [x] Suggested weekly pace from the chosen curriculum (chapters spread across the term); the parent edits it
- [x] Add lesson plans (existing builder) and materials (My materials) to plan goals
- [x] Goal status: not started, in progress, achieved
- [x] Optional: invite a connected teacher to review the plan and comment
- [x] **Weekly timetable** per child: lessons come from the plan, drag to move, add one-off lessons
- [x] Mark each lesson done, skipped or moved, and the time spent
- [x] Live classes with teachers show in the same timetable
- [x] Child sees "My day" / "My week" in the student portal

## Phase 3: Assign work, check work, portfolio (Parent, Child)
- [x] Server: a parent can create schoolwork and review submissions, **only for their own linked children**
- [x] Assign work from a lesson, a plan goal or a chapter; the child hands it in through the existing schoolwork screens (built: from a plan goal, Today and the work screen; lesson-plan homework stays in Lesson plans; not from a chapter)
- [x] Parent checking: mark, comment, send back for another try
- [x] **Portfolio** per child: photos, files and notes, tagged by subject and plan goal
- [x] Handed-in and checked work goes into the portfolio automatically
- [x] Filter by subject, term or goal; export the portfolio as a PDF (built: subject filter and print / save as PDF; no term or goal filter yet)

## Phase 4: Starting check and reports (Parent, Child)
- [x] **Starting check** per subject: a short placement quiz from the existing assessments for the child's class and board
- [x] The child takes it in the student portal, or the parent records an offline result
- [x] Result: starting level per subject, used to suggest the plan's pace (Phase 2)
- [x] Retake each term to compare
- [x] **Reports** from real data: hours per subject, school days, goals achieved, starting check vs latest, portfolio highlights
- [x] Weekly, term and year reports; download as PDF
- [x] Share a report with a connected teacher

## Phase 5: Today screen and mentor help (Parent)
- [x] **Today** (replaces Home learning overview): each child's lessons today, done so far, work waiting to be checked
- [x] Setup checklist per child (profile → permissions → starting check → plan)
- [x] This week's hours per subject; quick buttons: Start lesson, Assign work, Log activity
- [x] **Ask for help** (replaces Home mentor support): send to a connected teacher through Messages, or to the academy admins when there is none
- [x] Track the request: sent, replied, closed; attach the plan or a report

## Phase 6 (optional, later): Parent who also teaches other families
- [ ] Let a parent account add a teacher role and switch between Parent and Teacher portals (today `secondary_role` only allows teacher ↔ tutor)
- [ ] Teacher side gets the normal public profile and Find teachers listing; the parent's own children stay private on the parent side

## Open questions (defaults used unless changed)
- Per-child "I teach my children" switch, or one switch for the whole family? Default: per child.
- Term dates: set by the parent per child. Default: parent picks start and end dates.
- Hours log and attendance: needed for official records? Default: tracked and exportable, no official claims.
