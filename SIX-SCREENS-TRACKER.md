# Six real screens: tracker

Planned 2026-12-29. This is Phase 6 of [AUDIT-FIX-TRACKER.md](AUDIT-FIX-TRACKER.md), split into one phase per screen.

These six screens still use a simple general form that is not connected to anything. Each phase replaces one of them with a real feature.

How to read this file: `[ ]` not started, `[~]` in progress, `[x]` built and tested.

## Progress

| Phase | Screen | Who uses it | Depends on | Status |
|---|---|---|---|---|
| 1 | Academic year | Parent, child | Nothing | Done |
| 2 | Teacher's subjects (was Tutoring requests) | Parent, teacher | Nothing | Built and tested |
| 3 | Rewards & milestones | Parent, child | Phase 1 (attendance streaks skip holidays) | Not started |
| 4 | Digital library | Child, parent | Nothing | Not started |
| 5 | Project studio | Child, teacher, parent | Nothing | Not started |
| 6 | Competitions | Child, teacher, admin, parent | Phase 3 (badges show in Rewards) | Not started |
| 7 | Final check and clean-up | Everyone | Phases 1-6 | Not started |

## Rules for every phase
- Real database tables and checks on the server. Nothing is saved only in the browser.
- A parent sees and changes only their own linked children. A teacher sees only learners they are connected with.
- Same design as the redesigned portals, and it works on phones.
- Everything optional stays optional. An error message says exactly what to fix.
- Reuse what exists before building something new.

**A phase is finished when:**
1. Its boxes are ticked.
2. New tests are added and `npm test` passes.
3. It was tried as a real parent, teacher and child on a temporary database.
4. The old form is removed from that screen.
5. You have seen it and said it is OK.

---

## Phase 1: Academic year (Parent)
**Goal:** the parent sets the school year once, and the timetable and attendance follow it.

Reuses: Learning plan, Timetable, Attendance.

- [x] 1.1 Check the known date problem first (a study plan for 22 December shows as 21 December) and fix it if it is still there, because this phase depends on correct dates
- [x] 1.2 Save per child: year start and end, school days of the week, terms, holidays and breaks
- [x] 1.3 Academic year screen with a child picker, and "Copy to my other children"
- [x] 1.4 Learning plan: choose a term, and its dates fill in
- [x] 1.5 Timetable: holidays are marked, and a lesson added on one shows a warning
- [x] 1.6 Attendance: holidays and non-school days are not counted as absent
- [x] 1.7 The child sees the next holiday and term dates (view only)

**Check:** add a holiday for a child. It shows in the timetable, and that day is not counted as absent. (Tested on 2026-12-29: works.)

How it works:
- Days off count only inside a saved school year. A child without one sees no change.
- A child who was marked present on a holiday still counts as present.
- School days are the same ones as in Home-school setup.
- The old form is gone for parents and teachers. Teachers who open the old link go to Learner plans. Plans already sent stay readable at the bottom of the parent's screen.

## Phase 2: Teacher's subjects (Parent and Teacher), replaces Tutoring requests
**Goal:** the parent chooses which subjects a connected teacher teaches. No request, and nothing for the teacher to accept: they already accepted the family when they connected.

Changed on 2026-12-29: the first plan had a second request with Accept and Decline. You said request functionality is not needed any more.

Reuses: teacher connections, My teachers, Home-school setup (who teaches each subject), Learner plans.

- [x] 2.1 Parent: "Choose subjects" beside each connected teacher in My teachers, for each child
- [x] 2.2 The same choice shows in Home-school setup, whichever screen it is made in
- [x] 2.3 Teacher: the subjects show in My learners and Learner plans straight away
- [x] 2.4 Untick a subject and it goes back to the parent
- [x] 2.5 The teacher is notified when a subject is given or taken back
- [x] 2.6 The old Tutoring requests page is gone: parents go to My teachers, teachers to My learners
- [x] 2.7 Fixed: My learners was empty for a teacher from another organization (on the live site every teacher has their own)

**Check:** choose Maths for a teacher. It shows beside them at once. Untick it, and Maths goes back to the parent. (Tested on 2026-12-29: works.)

**Not fixed, found on the way:** homework, live classes and class batches still work only when the teacher and the family are in the same organization.

## Phase 3: Rewards & milestones (Parent and Child)
**Goal:** the parent promises a family reward for real progress, and progress counts by itself.

Reuses: learning goals, attendance, checked work, lessons done, the child's Rewards screen.

- [ ] 3.1 Save the milestone: child, type (goals achieved, attendance streak, work checked, lessons done), target, reward, end date
- [ ] 3.2 Count progress from real records, never typed in by hand
- [ ] 3.3 Parent screen: create, edit and delete milestones, with a progress bar on each
- [ ] 3.4 Child: "My milestones" in Rewards, showing progress and the reward
- [ ] 3.5 When the target is reached, both are notified, and the parent marks the reward as given
- [ ] 3.6 Move the child's reward requests here from Monitoring

**Check:** set "5 lessons done". Finish 5 lessons. The milestone completes, and the parent can mark the reward as given.

## Phase 4: Digital library (Child and Parent)
**Goal:** the child finds their books and materials in one place and records what they read.

Reuses: curriculum library books, My materials sharing, Child report.

- [ ] 4.1 "My books": textbooks for the child's class and subjects, with an Open button
- [ ] 4.2 "Shared with me": files shared by the parent or a teacher
- [ ] 4.3 Search, and a filter by subject
- [ ] 4.4 Reading log: book, date, pages or minutes, note
- [ ] 4.5 The child's reading this week and this month
- [ ] 4.6 The parent sees the reading log in Child report

**Check:** the child logs 20 minutes of reading. The parent sees it in Child report.

## Phase 5: Project studio (Child, Teacher and Parent)
**Goal:** a child completes a project step by step, with feedback, and keeps the result.

Reuses: file uploads, teacher connections, the Teach portfolio.

- [ ] 5.1 Save projects: child, subject, goal, steps with due dates, and status
- [ ] 5.2 A parent or connected teacher sets a project; a child can also start their own
- [ ] 5.3 The child ticks off steps and uploads photos or files for each one
- [ ] 5.4 The teacher or parent leaves feedback on a step, or asks for a change
- [ ] 5.5 Final review: finished, or needs more work
- [ ] 5.6 A finished project is added to the child's portfolio automatically
- [ ] 5.7 Reminders before a step is due

**Check:** set a 3-step project, upload work, give feedback and finish it. It appears in the portfolio.

## Phase 6: Competitions (Child, Teacher, Admin and Parent)
**Goal:** a teacher or admin runs a fair competition that children enter with their parent's permission.

Reuses: the parent's leaderboard permission, file uploads, Rewards.

- [ ] 6.1 Save the competition: title, subject, classes, dates, rules, how it is judged, status
- [ ] 6.2 Teacher and admin screens to create, edit, open and close a competition
- [ ] 6.3 The child sees open competitions for their class and submits an entry
- [ ] 6.4 A child can enter only if their parent allows the leaderboard; otherwise the screen says to ask the parent
- [ ] 6.5 The judge scores each entry and publishes the results
- [ ] 6.6 Winners get a badge in Rewards and a place on the leaderboard
- [ ] 6.7 Children's entries are private to the child, their parent and the judges

**Check:** enter with permission, judge it and publish. The badge appears. A child without permission cannot enter.

## Phase 7: Final check and clean-up
- [ ] 7.1 Remove the old general form code that is no longer used
- [ ] 7.2 Check that no menu, card or notification still opens an old form
- [ ] 7.3 Go through all six screens as a parent, teacher, child and admin, on a computer and a phone size
- [ ] 7.4 `npm test` passes
- [ ] 7.5 Tick Phase 6 in AUDIT-FIX-TRACKER.md

---

## Choices I made (tell me if you want something different)
- **Competitions:** teachers and admins create them, and the parent's leaderboard permission is needed to enter.
- **Rewards:** these are family rewards given by the parent. No money goes through the app.
- **Teacher's subjects:** only for teachers already connected. Fees are not handled here.
- **Project studio:** a child can start their own project without waiting for an adult.
- **Old records:** none existed on this computer's database on 2026-12-29, so there is nothing to move. Check the live site before removing the old forms; if it has records, keep them readable.

## Log
| Date | What happened |
|---|---|
| 2026-12-29 | Plan created. Nothing built yet. |
| 2026-12-29 | Phase 1 built and tested. The date problem in 1.1 was already fixed on 2026-12-21; checked again and correct. Approved the same day. |
| 2026-12-29 | Phase 2 built and tested, without a second request step. |
