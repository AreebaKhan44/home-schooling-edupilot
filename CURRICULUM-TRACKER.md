# Curriculum and Lesson Plans: tracker

Started 2026-12-22. Every new screen uses the new design (ep- components, same look as the redesigned portals).

How it fits together: one curriculum library (Board → Grade → Subject → Book → Chapter → Topic → Learning objective) that the child setup, teacher profiles, Find teachers, lesson plans, study plan, practice and progress all link to.

Rules for the whole feature:
- No textbook text is copied into EduPilot. Learn and Practice notes are EduPilot's own, reviewed before children see them.
- The AI never receives children's names or personal details.
- Library content needs review (draft → approved); lesson plans don't.

Finding on 2026-12-22: the Sindh Textbook Board site blocks direct PDF downloads (403 without its own viewer) and does not allow being shown inside other sites. So chapters come from a photo or pasted text of the contents page (read by AI), a spreadsheet, or typing, and the **Book** tab (Phase 3) opens the board's own viewer in a new tab.

## Phase 1: Curriculum library (Super Admin, Admin) ✅ (done and tested 2026-12-22)
- [x] Standard lists: grades (Playgroup, Nursery, KG, Class 1–12), mediums (English, Urdu, Sindhi), groups for Class 9–12
- [x] Starting boards: Sindh (STBB / BSEK, KG–Class 10), Federal (National Curriculum / FBISE, KG–Class 12), BIEK (Class 11–12)
- [x] One library for all organizations: subject (with groups) → book (with medium) → chapter → topic → objective
- [x] Draft / approved on every item; only approved items will reach families
- [x] Starting data saved as drafts: boards, grades, groups, Federal and BIEK subject lists
- [x] Import: Sync Sindh Textbook Board → subjects and books (official links), Class XI–XII books go to BIEK
- [x] Import: spreadsheet (template download) for subjects, books, chapters, topics, objectives
- [x] Chapters with AI: photo or pasted text of a book's contents page → editable preview → saved as drafts
- [x] Objectives with AI: pasted text from an official curriculum document → editable preview → saved as drafts
- [x] Super Admin: **Curriculum library**, **Curriculum import**, **Curriculum review** screens (Content-role accounts become Super Admin at server start, so Super Admin is the editor)
- [x] Admin (and Super Admin for their own organization): **Curriculum settings** (which boards and grades the academy offers)

Phase 1 notes:
- The STBB site moved its book links to ebooks.stbb.edu.pk; the sync now reads them from portal.stbb.edu.pk/ebooks.
- The first STBB sync is kept: 85 subjects and 193 books, all drafts waiting for review.
- Seeded drafts: 130 Federal and 38 BIEK subjects.
- The AI reader retries once if the provider cannot be reached.

## Phase 2: Dropdowns everywhere and child setup (Parent, Child, Teacher) ✅ (done and tested 2026-12-22)
- [x] Add child / child curriculum: Board ▾ → Grade ▾ → Medium ▾ → Group ▾ → Subjects (ticked by default), "Other / not listed" goes to review
- [x] Teacher profile: boards, grades and subjects from the same lists; Find teachers filters and matching use them
- [x] Existing typed grades and boards converted to the standard list (fixes "Grade Grade")
- [x] Year-end "Move to next class"
- [x] Child: My subjects

Phase 2 notes:
- One picker (`client/components/curriculum-picker.js`) is used in Child access (add a child, and "Class, board and subjects" on each child) and in the student's My profile → School details. Families only see the boards and classes their academy offers (Curriculum settings) and only approved subjects.
- A typed "Subject not listed?" or "Other / not listed" board is saved for the child and listed for the Super Admin under **Curriculum review → Requests from families** (Added / Dismiss).
- When the parent saves the class in Child access, the child's My profile shows it read-only. The "Edit learner details" form no longer has board/class/subject boxes.
- "Move to next class" fills in the next class on the same board, keeps the group if it exists there, ticks all subjects and moves the academic year on (2026-27 → 2027-28); the parent checks and saves.
- Student **My subjects** (`#my-subjects`): each subject with its textbooks in the child's medium and an "Open book" link to the board's site; chapter pages come in Phase 3.
- Teacher profile chips and Find teachers (new Board filter) use the library lists. "Grade 5" / "Class 5" and "BSEK" / "Sindh (STBB / BSEK)" now match each other.
- Start-up conversion: typed grades → "Class 5", "KG"…; boards like "BSEK (Karachi Board)" → "Sindh (STBB / BSEK)". Rows from before the conversion were saved in the session scratchpad (phase2-before-conversion.json).
- The old per-academy curriculum catalog is no longer used by the Child access forms.

## Phase 3: Chapter pages (Child, Parent, Teacher) ✅ (built and tested 2026-12-22)
- [x] Subject page (`#learn-subject`): books and chapters with status; opened from **My subjects** → "Chapters, notes and practice"
- [x] Chapter page (`#learn-chapter`): Book (board's own viewer in a new tab), Learn, Practice (quiz with hints, marks, retry), From my teacher
- [x] Learn notes and Practice questions: AI draft → Super Admin review (**Chapter content**, `#curriculum-content`) → children see only approved; teachers write notes, reviewed, author shown
- [ ] Starting set: the "Draft the starting set" tool is built (Sindh Class 1–5 Mathematics, English, Science), but the library has no chapters yet, so nothing is drafted. Add chapters (contents-page photo) first, then run it and review.

## Phase 4: Lesson plans (Teacher, Parent) ✅ (built and tested 2026-12-22)
- [x] New lesson plan from Lesson plans, a chapter ("Plan this chapter") or the syllabus map ("Plan next chapter")
- [x] Learner(s) or batch → chapter → objectives; start from standard steps, a copy, a sample plan or Draft with AI
- [x] Sections: title/date/duration, lesson type, objectives, materials, timed steps, support, homework, check, parent tip, private notes
- [x] AI draft (no child names), always editable, no approval
- [x] Teaching mode (full screen, step timer); Mark as taught: how it went, objectives met / partly / not yet per child (kept per lesson), parent note, revision plan offer
- [x] Teacher, Parent, Child, Admin (academy view) and Super Admin (sample plans) views; notifications

## Phase 5: Schedule, teaching and homework ✅ (built and tested 2026-12-22)
- [x] Weekly calendar (`#learning-week`) showing lessons, both existing study-plan lists, homework and live classes together (the two study-plan systems are shown together, not merged in the database)
- [x] Lesson plan linked to a live class; attendance on the plan, and who joined the live class
- [x] Homework through Schoolwork (due 3 days after the lesson unless set)
- [x] Missed lessons → "Needs rescheduling" (2 hours after the end, teacher notified); "Lesson today" reminder 3 hours before

## Phase 6: Progress and reports ✅ (built and tested 2026-12-22)
- [x] Syllabus map per child (`#learning-map`, chapters and objectives)
- [x] Parent report (`#learning-report`, monthly / term, printable)
- [x] Teacher progress view (`#teaching-progress`)
- [x] Admin coverage analytics (`#curriculum-coverage`); Super Admin content-gap analytics (Chapter content → Content gaps)

## Later
- Getting the library and chapter content onto the live server (export/import), when the user asks.
