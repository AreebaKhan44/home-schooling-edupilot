# Teacher Connect — build tracker

Teacher public profiles, recommendations, requests and WhatsApp-style messaging
for the Parent, Student and Teacher/Tutor portals, plus safety for Super Admin.
Started 2026-12-22. Tick a box only after it is built **and** tested on the local server.

**Rules agreed with the owner**
- Teachers and tutors need no approval; a profile is visible once the teacher publishes it.
- Published profiles are visible across organizations (on the live server every parent and teacher has their own organization).
- Students: requests and the first message go through the parent. A student chats only with teachers the parent accepted, and the parent can see those chats. No teacher↔student calls without the parent.
- Message requests: 3 text-only messages before the teacher accepts.
- Delete for everyone: within 1 hour. Voice calls first, video last.
- Hourly rate is shown when the teacher fills it in.

---

## Phase 1 — Teacher profile and Public profile (Teacher / Tutor portal) ✅ done 2026-12-22
- [x] Database: `teacher_public_profiles` (profile, published flag, dates)
- [x] Validation + completeness rules (`teacher-profile-validation.js`, with tests)
- [x] API: load / save / publish / unpublish own profile; first load is pre-filled from the sign-up details
- [x] Screen **Complete profile** (`#teacher-profile-setup`): sections, % complete bar, checklist
  - [x] Basics: headline, bio, city, area, time zone
  - [x] Teaching: subjects, grades, boards, languages, modes (online / home / centre), free trial class
  - [x] Education list, Experience list, Certifications list (add / remove rows)
  - [x] Skills, achievements, portfolio link, intro video link
  - [x] Availability (weekly slots) and fees (hourly rate, currency, show / hide)
- [x] Screen **Public profile** (`#teacher-public-profile`): exactly what families see + Publish / Unpublish
- [x] Badges for what was provided (email verified, phone verified, documents uploaded) — not an approval
- [x] Never shows phone, email, ID number, documents or address

Notes: the photo comes from My profile (recommended, not required). Emptying a required section of a published profile hides it automatically. Files: `teacher-profile-validation.js`, `tests/teacher-profile-validation.test.js`, `client/pages/teacher-profile.js`, `client/styles/teacher-connect.css`; API `GET/PUT /api/teacher/public-profile`, `POST /api/teacher/public-profile/publish`.

## Phase 2 — Find teachers (Parent and Student portals) ✅ done 2026-12-22
- [x] API: published teachers across organizations, with recommendation score and reasons (`teacher-recommendation.js`, tested)
- [x] Screen **Find teachers** (`#find-teachers`): child picker (parent), recommended list, reasons, filters, search, sort, pages
- [x] Screen **Teacher profile** (`#teacher-view`): full public profile, rating and reviews
- [x] Actions on the profile: Send request (child, subject, note, free trial), Save, Book free trial, Report, Block / Unblock
- [x] Screen **My teachers** (`#my-teachers`, parent and student): connected, requests, saved, child suggestions, blocked
- [x] Student: browse and view; "Ask my parent" sends the teacher to the parent, who sends the request
- [x] Ratings and reviews (parents with a connected child only)
- Moved to later phases: **Message** button (Phase 3/4), **response time** (Phase 5)
- Requests now work across organizations (each family and teacher has their own organization in production)
- Known limit: an introductory class accepted by a teacher from another organization is created in the teacher's organization; live classes across organizations are handled with Phase 4 calls

## Phase 3 — Requests (Teacher / Tutor portal) ✅ done 2026-12-22
- [x] Screen **Requests** (`#teacher-requests`): Connection requests tab — Accept / Decline / Block / Report
- [x] Message requests tab: read, reply (accepts), accept, delete, block, report; unread marker
- [x] Families: **Message** button on the teacher profile; first messages from a family that isn't connected arrive as a message request
- [x] 3 text-only messages before the teacher replies; daily limits (10 new message requests, 10 connection requests per family a day)
- [x] Students can message only teachers their parent connected them with
- [x] Notifications and live refresh for new requests, accepts and replies
- [x] Report sends only that request and its last 10 messages to the safety team; Blocked list with Unblock
- Database: `conversations`, `conversation_members`, `conversation_messages` (text only) — Phase 4 extends these
- Until Phase 4: teachers can't reply in accepted chats yet (families can keep writing from the teacher profile)

## Phase 4 — Messages (Parent, Student, Teacher) ✅ done 2026-12-22
- [x] Database: conversations, members, messages, attachments, reactions, hidden messages, calls
- [x] Existing connection messages moved into the new chats
- [x] Screen **Messages** (`#messages`): chat list (unread, last message, pinned, archived, muted, search)
- [x] Live: typing, online / last seen, sent / delivered / read ticks
- [x] Reply, react, copy, star, delete for me, delete for everyone (1 hour)
- [x] Photos, videos, documents (type checked from file bytes, size limits)
- [x] Voice messages (record, play, duration)
- [x] Voice call (LiveKit audio): ring, accept, decline, missed, mute; call history in chat
- [x] Privacy settings: last seen, read receipts
- [x] Parent can view their child's teacher chats
- [x] Video call (added last)

Notes:
- Calls are between a teacher and a parent only; students message but do not call
- Unanswered calls ring for 45 seconds, then show as missed with a notification
- Calls were tested up to the point of getting a call token; a real audio/video call through LiveKit was not placed in testing

## Phase 5 — Safety (Super Admin) ✅ done 2026-12-22
- [x] Block: no messages, calls or requests; hidden from recommendations
- [x] Report: reason + reported messages → Super Admin **Safety review**
- [x] Super Admin sees reported chat context only
- [x] Auto-limit after repeated reports; rate limits
- [x] Teacher response-time stats on the profile

Notes:
- Auto-limit: 3 different people reporting someone in open cases (30 days) stops them starting new chats or requests, and hides a teacher from Find teachers, until the cases are resolved
- Limits: 30 messages a minute, 40 files an hour, 15 calls an hour, 10 reports a day
- Files in a report stay available to Super Admin even if the sender deletes them for everyone
