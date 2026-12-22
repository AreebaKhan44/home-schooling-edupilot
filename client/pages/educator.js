import { icon, escapeHtml } from "../utils.js";
import { currentApiUser } from "../session.js";
import { teacherScreenRoutes, renderTeacherScreen } from "./teacher-screens.js";

// ---- app.js lines 5024-5417 ----
export const academyOperationalRoutes = new Set([
  "tutor-dashboard", "tutor-roster", "tutor-scheduling", "rubric-workspace", "educator-studio",
  "curriculum-catalog", "question-bank", "question-editor", "assessment-blueprint",
  "assessment-studio", "academy-overview", "enrollment-admin", "tutor-assignments",
]);

export const academyOperationalTitles = {
  "curriculum-catalog": "Curriculum objectives",
  "question-bank": "Question bank",
  "question-editor": "Question editor",
  "academy-overview": "Academy overview",
  "enrollment-admin": "Enrollment administration",
  "tutor-assignments": "Tutor assignments",
};

export function academyOpsForm(op, id, fields, submitLabel) {
  return `<form class="mock-form" data-form="academy-ops" data-op="${escapeHtml(op)}"${id ? ` data-id="${escapeHtml(id)}"` : ""}>
    <div class="mock-fields">${fields}</div>
    <div class="mock-form-footer"><p class="mock-feedback" role="status" aria-live="polite"></p><button class="secondary-button" type="submit">${escapeHtml(submitLabel)}</button></div>
  </form>`;
}

export function academyOptions(items, valueKey, labelFor, placeholder) {
  return `<option value="">${escapeHtml(placeholder)}</option>${items.map((item) =>
    `<option value="${escapeHtml(item[valueKey])}">${escapeHtml(labelFor(item))}</option>`,
  ).join("")}`;
}

export function academyStatusChip(status) {
  const classes = {
    approved: "status-complete",
    published: "status-complete",
    active: "status-complete",
    in_review: "status-progress",
    pending_review: "status-progress",
    revision_requested: "status-progress",
    draft: "status-locked",
    rejected: "status-locked",
    withdrawn: "status-locked",
  };
  return `<span class="status-chip ${classes[status] || "status-progress"}">${escapeHtml(String(status).replaceAll("_", " "))}</span>`;
}

export function academyReviewControls(kind, record, userId) {
  if (record.status === "in_review" && String(record.assigned_reviewer) === String(userId)) {
    return academyOpsForm(`review-${kind}`, record.id, `
      <label class="mock-field"><span>Decision</span><select name="decision" required><option value="approved">Approve</option><option value="rejected">Return for changes</option></select></label>
      <label class="mock-field"><span>Review note</span><textarea name="reviewerNote" rows="2" maxlength="2000" required></textarea></label>`, "Save review");
  }
  if (["draft", "rejected"].includes(record.status) && String(record.created_by) === String(userId)) {
    return `<a class="field-hint" href="#${escapeHtml(kind === "objective" ? "curriculum-catalog" : kind === "question" ? "question-editor" : "assessment-blueprint")}">Edit this record in its authoring workspace before resubmitting.</a>`;
  }
  return "";
}

export async function renderAcademyOperationsPage(route) {
  // Teacher / Tutor portal screens use the new design (teacher-screens.js).
  if (teacherScreenRoutes.has(route)) return renderTeacherScreen(route);
  const app = document.querySelector("#app");
  const title = academyOperationalTitles[route] || "Academy operations";
  const account = currentApiUser();
  if (!account) {
    app.innerHTML = window.appShared.renderShell('<section class="panel"><h2>Sign in to continue</h2><p>Academy records are available to authorized account roles.</p><a class="button button-primary" href="#login">Sign in</a></section>', title, "LIVE ACADEMY RECORDS");
    return;
  }
  app.innerHTML = window.appShared.renderShell(window.appShared.renderLoadingPanel("Loading live academy records…"), title, "POSTGRESQL RECORDS · TENANT-SCOPED ACCESS");
  try {
    let content = "";
    const role = account.role;
    const userId = account.id;
    if (route === "curriculum-catalog") {
      const [data, reviewersData, curriculumData] = await Promise.all([
        window.edupilotApi.request("/api/academy/curriculum-objectives"),
        window.edupilotApi.request("/api/academy/operations/reviewers"),
        ["content", "admin", "system"].includes(role)
          ? window.edupilotApi.request("/api/academy/curricula")
          : Promise.resolve({ curricula: [] }),
      ]);
      const reviewers = reviewersData.reviewers.filter((reviewer) => String(reviewer.id) !== String(userId));
      const canManageCurricula = ["content", "admin", "system"].includes(role);
      const curriculumRecords = curriculumData.curricula.map((entry) => {
        const subjects = (entry.subjects || []).map((subject) => {
          const books = (subject.books || []).map((book) => {
            const details = `${book.title}${book.publisher ? ` · ${book.publisher}` : ""}${book.edition ? ` · ${book.edition}` : ""}${book.isbn ? ` · ISBN ${book.isbn}` : ""}${book.medium ? ` · Medium: ${book.medium}` : ""}`;
            return `<li>${escapeHtml(details)}${book.sourceUrl ? ` · <a href="${escapeHtml(book.sourceUrl)}" target="_blank" rel="noopener noreferrer">book source ↗</a>` : ""}</li>`;
          });
          return `<li><strong>${escapeHtml(subject.name)}</strong>${subject.sourceUrl ? ` · <a href="${escapeHtml(subject.sourceUrl)}" target="_blank" rel="noopener noreferrer">official subject details ↗</a>` : ""}${books.length ? `<ul>${books.join("")}</ul>` : ""}</li>`;
        }).join("");
        const independentReviewer = canManageCurricula && String(entry.created_by) !== String(userId)
          && ["pending_review", "revision_requested"].includes(entry.status)
          ? `<label class="mock-field"><span>Review note</span><textarea id="curriculum-review-note-${escapeHtml(entry.id)}" rows="2" maxlength="2000" required></textarea></label>
            <div class="spec-record-actions"><button class="secondary-button" type="button" data-action="review-curriculum-catalog" data-item-id="${escapeHtml(entry.id)}" data-decision="approve">Approve for family plans</button><button class="secondary-button" type="button" data-action="review-curriculum-catalog" data-item-id="${escapeHtml(entry.id)}" data-decision="request_changes">Request changes</button><button class="secondary-button" type="button" data-action="review-curriculum-catalog" data-item-id="${escapeHtml(entry.id)}" data-decision="reject">Reject</button></div>`
          : "";
        return `<article class="panel"><div class="section-heading"><div><span class="tag tag-blue">${escapeHtml(entry.board)} · ${escapeHtml(entry.grade)} · ${escapeHtml(entry.academic_year)}</span><h3>${escapeHtml(entry.curriculum)}</h3></div>${academyStatusChip(entry.status)}</div>
          <ul>${subjects}</ul>
          ${entry.syllabus_url ? `<p><a href="${escapeHtml(entry.syllabus_url)}" target="_blank" rel="noopener noreferrer">Open syllabus source ↗</a></p>` : ""}
          ${entry.source_url ? `<p><a href="${escapeHtml(entry.source_url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(entry.source_label || "Open official source")} ↗</a></p>` : ""}
          ${entry.source_upload_id ? `<p><a href="/api/academy/curricula/${encodeURIComponent(entry.id)}/source" target="_blank" rel="noopener noreferrer">View previously stored source file ↗</a></p>` : ""}
          <p class="field-hint">Uploaded by ${escapeHtml(entry.author_name)}${entry.reviewer_name ? ` · reviewed by ${escapeHtml(entry.reviewer_name)}` : ""}${entry.reviewer_note ? ` · ${escapeHtml(entry.reviewer_note)}` : ""}</p>
          ${independentReviewer}</article>`;
      }).join("");
      const curriculumImportForm = "";
      const curriculumSection = `<section class="panel"><h2>Structured curricula, subjects, and books</h2>
        <p>Approved entries appear in parent academic plans. This tenant catalog is not an official board endorsement. Verify sources and book editions before approval.</p>
        ${canManageCurricula ? '<section class="panel"><h3>Import official STBB catalog</h3><p>Fetches current book titles and medium from the official portal for ECCE/Kachi through Class XII. The portal does not identify subjects or academic years consistently; those fields will be marked accordingly. Nothing is published until reviewed.</p><p class="mock-feedback" id="stbb-sync-feedback" role="status" aria-live="polite"></p><button class="secondary-button" type="button" data-action="sync-stbb-catalog">Fetch STBB catalog for review</button></section>' : ""}
        ${curriculumImportForm}<div class="spec-record-list">${curriculumRecords || '<p class="empty-state">No structured curriculum entries are available for this tenant.</p>'}</div></section>`;
      const records = data.objectives.map((record) => `<article class="panel"><div class="section-heading"><div><span class="tag tag-blue">${escapeHtml(record.board)} · ${escapeHtml(record.grade)} · ${escapeHtml(record.subject)}</span><h2>${escapeHtml(record.topic || "Learning objective")}</h2></div>${academyStatusChip(record.status)}</div>
        <p>${escapeHtml(record.objective)}</p><p class="field-hint">Created by ${escapeHtml(record.author_name)}${record.reviewer_name ? ` · reviewer ${escapeHtml(record.reviewer_name)}` : ""}${record.reviewer_note ? ` · note: ${escapeHtml(record.reviewer_note)}` : ""}</p>
        ${record.status === "approved" ? '<p class="field-hint">Approved in this tenant’s review workflow; this is not an external board accreditation.</p>' : ""}
        ${academyReviewControls("objective", record, userId)}
        ${["draft", "rejected"].includes(record.status) && String(record.created_by) === String(userId) ? academyOpsForm("submit-objective", record.id, `<label class="mock-field"><span>Assign reviewer</span><select name="reviewerId" required>${academyOptions(reviewers, "id", (item) => `${item.name} · ${item.role}`, "Choose reviewer")}</select></label>`, "Submit for review") : ""}</article>`).join("");
      const createForm = academyOpsForm("create-objective", "", `
        <label class="mock-field"><span>Board / framework</span><input name="board" maxlength="120" required></label>
        <label class="mock-field"><span>Grade</span><input name="grade" maxlength="60" required></label>
        <label class="mock-field"><span>Subject</span><input name="subject" maxlength="120" required></label>
        <label class="mock-field"><span>Topic / chapter</span><input name="topic" maxlength="180"></label>
        <label class="mock-field"><span>Objective</span><textarea name="objective" rows="3" maxlength="1000" required></textarea></label>`, "Save objective draft");
      content = `${curriculumSection}<section class="panel"><h2>Add curriculum objective</h2><p>New objectives start as drafts and must be reviewed before questions can reference them. Approval is an internal workflow, not official curriculum endorsement.</p>${createForm}</section>${records || '<section class="panel"><p class="empty-state">No curriculum objectives recorded for this tenant.</p></section>'}`;
    } else if (route === "question-bank" || route === "question-editor") {
      const [data, objectivesData, reviewersData] = await Promise.all([
        window.edupilotApi.request("/api/academy/questions"),
        window.edupilotApi.request("/api/academy/curriculum-objectives"),
        window.edupilotApi.request("/api/academy/operations/reviewers"),
      ]);
      const approvedObjectives = objectivesData.objectives.filter((item) => item.status === "approved");
      const reviewers = reviewersData.reviewers.filter((reviewer) => String(reviewer.id) !== String(userId));
      const records = data.questions.map((record) => `<article class="panel"><div class="section-heading"><div><span class="tag tag-blue">${escapeHtml(record.board)} · ${escapeHtml(record.grade)} · ${escapeHtml(record.subject)} · ${escapeHtml(record.difficulty)}</span><h2>${escapeHtml(record.prompt)}</h2></div>${academyStatusChip(record.status)}</div>
        <ol>${record.choices.map((choice, index) => `<li>${escapeHtml(choice)}${index === record.answer_index ? " · correct answer" : ""}</li>`).join("")}</ol>
        <p>${escapeHtml(record.objective)}</p>${record.explanation ? `<p class="field-hint">Explanation: ${escapeHtml(record.explanation)}</p>` : ""}
        ${record.source_reference ? `<p class="field-hint">Source: ${escapeHtml(record.source_reference)}</p>` : ""}
        ${record.reviewer_note ? `<p class="field-hint">Review note: ${escapeHtml(record.reviewer_note)}</p>` : ""}
        ${academyReviewControls("question", record, userId)}
        ${["draft", "rejected"].includes(record.status) && String(record.created_by) === String(userId) ? academyOpsForm("submit-question", record.id, `<label class="mock-field"><span>Assign reviewer</span><select name="reviewerId" required>${academyOptions(reviewers, "id", (item) => `${item.name} · ${item.role}`, "Choose reviewer")}</select></label>`, "Submit for review") : ""}</article>`).join("");
      let editor = "";
      if (route === "question-editor") {
        const objectiveOptions = approvedObjectives.map((item) => `<option value="${escapeHtml(item.id)}">${escapeHtml(`${item.board} · ${item.grade} · ${item.subject} · ${item.topic || item.objective}`)}</option>`).join("");
        editor = `<section class="panel"><h2>Create a question</h2><p>Only questions linked to an internally approved objective can be saved. Source citations are retained for review; licensing must still be verified by your organization.</p>${approvedObjectives.length ? academyOpsForm("create-question", "", `
          <label class="mock-field"><span>Approved objective</span><select name="objectiveId" required><option value="">Choose objective</option>${objectiveOptions}</select></label>
          <label class="mock-field"><span>Question prompt</span><textarea name="prompt" rows="3" maxlength="1000" required></textarea></label>
          <label class="mock-field"><span>Answer choices · one per line</span><textarea name="choices" rows="4" required></textarea></label>
          <label class="mock-field"><span>Correct choice number</span><input name="answerIndex" type="number" min="1" value="1" required><small class="field-hint">Count from 1, in the same order as the choices.</small></label>
          <label class="mock-field"><span>Explanation</span><textarea name="explanation" rows="2" maxlength="2000"></textarea></label>
          <label class="mock-field"><span>Source reference</span><input name="sourceReference" maxlength="500"></label>
          <label class="mock-field"><span>Difficulty</span><select name="difficulty"><option value="introductory">Introductory</option><option value="standard" selected>Standard</option><option value="advanced">Advanced</option></select></label>`, "Save question draft") : '<p class="empty-state">Approve a curriculum objective before authoring a question.</p>'}</section>`;
      }
      content = `${editor}<section class="panel"><div class="section-heading"><h2>${route === "question-bank" ? "Question bank records" : "Recent questions"}</h2><a class="secondary-button" href="#${route === "question-bank" ? "question-editor" : "question-bank"}">${route === "question-bank" ? "Create question" : "Open question bank"} ${icon("arrow")}</a></div><p>Answer keys are visible only to authorized educator and content roles.</p></section>${records || '<section class="panel"><p class="empty-state">No questions have been added to this tenant’s question bank.</p></section>'}`;
    } else if (route === "academy-overview") {
      const data = await window.edupilotApi.request("/api/academy/operations/overview");
      const overview = data.overview;
      content = `<div class="sample-banner">${icon("shield")}<span>Tenant totals are derived from approved accounts, published courses, active enrollments, and submitted review queues.</span></div>
        <div class="spec-stats"><article class="spec-stat-card"><strong>${overview.learners}</strong><small>Approved learners</small></article><article class="spec-stat-card"><strong>${overview.educators}</strong><small>Approved educators</small></article><article class="spec-stat-card"><strong>${overview.published_courses}</strong><small>Published courses</small></article><article class="spec-stat-card"><strong>${overview.active_enrollments}</strong><small>Active enrollments</small></article><article class="spec-stat-card"><strong>${overview.pending_academic_approvals}</strong><small>Academic approvals pending</small></article><article class="spec-stat-card"><strong>${overview.pending_assessment_reviews}</strong><small>Assessment reviews pending</small></article><article class="spec-stat-card"><strong>${overview.pending_schoolwork_reviews}</strong><small>Schoolwork reviews pending</small></article></div>
        <section class="panel"><h2>Manage live academy records</h2><div class="spec-record-actions"><a class="secondary-button" href="#enrollment-admin">Enrollment administration ${icon("arrow")}</a><a class="secondary-button" href="#tutor-assignments">Tutor assignments ${icon("arrow")}</a><a class="secondary-button" href="#curriculum-catalog">Curriculum workflow ${icon("arrow")}</a><a class="secondary-button" href="#assessment-blueprint">Assessment studio ${icon("arrow")}</a></div></section>`;
    } else if (route === "enrollment-admin") {
      const [data, candidates] = await Promise.all([
        window.edupilotApi.request("/api/academy/operations/enrollments"),
        window.edupilotApi.request("/api/academy/operations/candidates"),
      ]);
      const form = candidates.courses.length && candidates.learners.length ? academyOpsForm("create-enrollment", "", `
        <label class="mock-field"><span>Published course</span><select name="courseId" required>${academyOptions(candidates.courses, "id", (item) => `${item.title} · ${item.subject} · ${item.grade}`, "Choose course")}</select></label>
        <label class="mock-field"><span>Approved learner</span><select name="learnerId" required>${academyOptions(candidates.learners, "id", (item) => `${item.name} · ${item.email}`, "Choose learner")}</select></label>`, "Activate enrollment") : '<p class="empty-state">A published course and approved learner are required.</p>';
      const rows = data.enrollments.map((record) => `<article class="academy-operation-card"><div class="academy-operation-summary"><span class="spec-record-copy"><strong>${escapeHtml(record.learner_name)} · ${escapeHtml(record.course_title)}</strong><small>${escapeHtml(record.learner_email)} · ${escapeHtml(record.subject)} · ${escapeHtml(record.grade)} · updated ${escapeHtml(new Date(record.updated_at).toLocaleString())}</small></span>${academyStatusChip(record.status)}</div>${academyOpsForm("update-enrollment", record.id, `<label class="mock-field"><span>Status</span><select name="status"><option value="active" ${record.status === "active" ? "selected" : ""}>Active</option><option value="withdrawn" ${record.status === "withdrawn" ? "selected" : ""}>Withdrawn</option></select></label>`, "Update")}</article>`).join("");
      content = `<section class="panel"><h2>Enroll an approved learner</h2><p>Enrollment is available only for approved learners and published courses in this tenant.</p>${form}</section><section class="panel"><h2>Current and past enrollments</h2><div class="spec-record-list">${rows || '<p class="empty-state">No enrollments recorded.</p>'}</div></section>`;
    } else if (route === "tutor-assignments") {
      if (!["admin", "system"].includes(role)) {
        content = '<section class="panel"><h2>Administrator access required</h2><p>Only tenant administrators can assign or remove educator course staffing.</p></section>';
      } else {
        const [assignments, candidates] = await Promise.all([
          window.edupilotApi.request("/api/academy/operations/staff-assignments"),
          window.edupilotApi.request("/api/academy/operations/candidates"),
        ]);
        const courseOptions = academyOptions(candidates.courses, "id", (item) => `${item.title} · ${item.subject} · ${item.grade}`, "Choose published course");
        const staffOptions = academyOptions(candidates.staff, "id", (item) => `${item.name} · ${item.role}`, "Choose approved educator");
        const form = candidates.courses.length && candidates.staff.length ? academyOpsForm("assign-staff", "", `
          <label class="mock-field"><span>Published course</span><select name="courseId" required>${courseOptions}</select></label>
          <label class="mock-field"><span>Educator</span><select name="staffUserId" required>${staffOptions}</select></label>`, "Assign educator") : '<p class="empty-state">A published course and approved educator are required.</p>';
        const rows = assignments.assignments.map((record) => `<article class="academy-operation-card"><div class="academy-operation-summary"><span class="spec-record-copy"><strong>${escapeHtml(record.staff_name)} · ${escapeHtml(record.course_title)}</strong><small>${escapeHtml(record.staff_role)} · ${escapeHtml(record.subject)} · ${escapeHtml(record.grade)} · assigned ${escapeHtml(new Date(record.assigned_at).toLocaleDateString())}</small></span></div><form class="mock-form" data-form="academy-ops" data-op="remove-staff" data-course-id="${escapeHtml(record.course_id)}" data-staff-id="${escapeHtml(record.staff_user_id)}"><div class="mock-form-footer"><p class="mock-feedback" role="status" aria-live="polite"></p><button class="secondary-button" type="submit">Remove assignment</button></div></form></article>`).join("");
        content = `<section class="panel"><h2>Assign educator to a course</h2><p>Assigned teachers and tutors receive course roster and review access.</p>${form}</section><section class="panel"><h2>Current staffing assignments</h2><div class="spec-record-list">${rows || '<p class="empty-state">No course staffing assignments recorded.</p>'}</div></section>`;
      }
    }
    if (window.location.hash.slice(1) !== route) return;
    app.innerHTML = window.appShared.renderShell(content, title, "LIVE ACADEMY RECORDS · TENANT-SCOPED ACCESS");
  } catch (error) {
    if (window.location.hash.slice(1) !== route) return;
    app.innerHTML = window.appShared.renderShell(`<section class="panel"><h2>Unable to load academy records</h2><p role="alert">${escapeHtml(error.message)}</p><button class="secondary-button" type="button" data-action="reload-workspace">Try again</button></section>`, title, "LIVE ACADEMY RECORDS");
  }
}

export async function handleAcademyOperationsForm(form) {
  const feedback = form.querySelector(".mock-feedback");
  const button = form.querySelector('button[type="submit"]');
  const values = new FormData(form);
  const value = (name) => String(values.get(name) || "").trim();
  const op = form.dataset.op;
  const id = encodeURIComponent(form.dataset.id || "");
  const request = async (path, method, body) => window.edupilotApi.request(path, {
    method,
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  if (button) button.disabled = true;
  if (feedback) feedback.textContent = "Saving live record…";
  try {
    if (op === "create-objective") {
      await request("/api/academy/curriculum-objectives", "POST", {
        board: value("board"), grade: value("grade"), subject: value("subject"),
        topic: value("topic"), objective: value("objective"),
      });
    } else if (op === "submit-objective") {
      await request(`/api/academy/curriculum-objectives/${id}/submit`, "POST", { reviewerId: value("reviewerId") });
    } else if (op === "review-objective") {
      await request(`/api/academy/curriculum-objectives/${id}/review`, "POST", {
        decision: value("decision"), reviewerNote: value("reviewerNote"),
      });
    } else if (op === "create-question") {
      const choices = value("choices").split(/\r?\n/).map((choice) => choice.trim()).filter(Boolean);
      await request("/api/academy/questions", "POST", {
        objectiveId: value("objectiveId"), prompt: value("prompt"), choices,
        answerIndex: Number(value("answerIndex")) - 1, explanation: value("explanation"),
        sourceReference: value("sourceReference"), difficulty: value("difficulty"),
      });
    } else if (op === "submit-question") {
      await request(`/api/academy/questions/${id}/submit`, "POST", { reviewerId: value("reviewerId") });
    } else if (op === "review-question") {
      await request(`/api/academy/questions/${id}/review`, "POST", {
        decision: value("decision"), reviewerNote: value("reviewerNote"),
      });
    } else if (op === "create-blueprint") {
      await request("/api/academy/assessment-blueprints", "POST", {
        courseId: value("courseId"), title: value("title"), kind: value("kind"),
        version: Number(value("version")),
        questionIds: values.getAll("questionIds").map(String), reviewerId: value("reviewerId"),
      });
    } else if (op === "submit-blueprint") {
      await request(`/api/academy/assessment-blueprints/${id}/submit`, "POST", {});
    } else if (op === "review-blueprint") {
      await request(`/api/academy/assessment-blueprints/${id}/review`, "POST", {
        decision: value("decision"), reviewerNote: value("reviewerNote"),
      });
    } else if (op === "publish-blueprint") {
      await request(`/api/academy/assessment-blueprints/${id}/publish`, "POST", { releaseNote: value("releaseNote") });
    } else if (op === "create-enrollment") {
      await request("/api/academy/operations/enrollments", "POST", {
        courseId: value("courseId"), learnerId: Number(value("learnerId")),
      });
    } else if (op === "update-enrollment") {
      await request(`/api/academy/operations/enrollments/${id}`, "PATCH", { status: value("status") });
    } else if (op === "assign-staff") {
      await request(`/api/learning/courses/${encodeURIComponent(value("courseId"))}/staff`, "POST", {
        staffUserId: Number(value("staffUserId")),
      });
    } else if (op === "remove-staff") {
      await request(`/api/learning/courses/${encodeURIComponent(form.dataset.courseId)}/staff/${encodeURIComponent(form.dataset.staffId)}`, "DELETE");
    } else {
      throw new Error("Unknown academy operation.");
    }
    window.appShared.showDemoToast("Academy record updated.");
    await renderAcademyOperationsPage(window.location.hash.slice(1));
  } catch (error) {
    if (feedback) feedback.textContent = error.message;
    if (button) button.disabled = false;
  }
}

// ---- app.js lines 5492-5513 ----
export async function handleEducatorGuardianMessage(form) {
  const feedback = form.querySelector(".mock-feedback");
  const button = form.querySelector('button[type="submit"]');
  const values = new FormData(form);
  if (button) button.disabled = true;
  if (feedback) feedback.textContent = "Sending in-app message…";
  try {
    const result = await window.edupilotApi.request("/api/learning/guardian-messages", {
      method: "POST",
      body: JSON.stringify({
        courseId: String(values.get("courseId") || ""),
        learnerId: Number(values.get("learnerId")),
        message: String(values.get("message") || "").trim(),
      }),
    });
    window.appShared.showDemoToast(`In-app message delivered to ${result.recipientCount} linked guardian${result.recipientCount === 1 ? "" : "s"}.`);
    window.render();
  } catch (error) {
    if (feedback) feedback.textContent = error.message;
    if (button) button.disabled = false;
  }
}
