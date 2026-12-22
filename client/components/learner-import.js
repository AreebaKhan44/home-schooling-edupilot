// "Import from document" on Child access: the parent uploads a report card,
// certificate or child profile, the server reads it with the AI
// (POST /api/family/learners/import-extract), and the "Create and link a
// learner account" form fills in. Nothing is created until the parent checks
// the form and presses its own button. Styles: li-* in client/styles/learner-import.css.
import { icon, escapeHtml } from "../utils.js";
import { setCurriculumPickerState } from "./curriculum-picker.js";

const maxBytes = 5 * 1024 * 1024;
const allowedExtensions = [".pdf", ".docx", ".jpg", ".jpeg", ".png"];
const accept = ".pdf,.docx,.jpg,.jpeg,.png,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,image/jpeg,image/png";

// The strip shown at the top of the create panel.
export function learnerImportStrip() {
  return `<div class="li-strip" data-learner-import>
    <span class="li-strip-icon" aria-hidden="true">${icon("sparkles")}</span>
    <div class="li-strip-text">
      <strong>Import from document</strong>
      <span>Upload a report card, school certificate or child profile (PDF, Word .docx, JPG or PNG, up to 5 MB). We'll fill in this form for you to check.</span>
      <small>The file is sent to our AI provider to read it and is not stored.</small>
    </div>
    <input class="li-file" type="file" accept="${accept}" data-learner-import-file hidden>
    <button class="ep-button ep-button-secondary li-button" type="button" data-action="learner-import-open">${icon("upload")}<span>Import data</span></button>
  </div>
  <div class="li-result" data-learner-import-result role="status" aria-live="polite" hidden></div>`;
}

const tag = '<em class="li-tag">From document</em>';

function markImported(target) {
  if (!target || target.classList.contains("li-imported")) return;
  target.classList.add("li-imported");
  const label = target.querySelector(":scope > span, :scope > h3");
  label?.insertAdjacentHTML("beforeend", tag);
}

function clearImported(target) {
  target?.classList.remove("li-imported");
  target?.querySelectorAll(".li-tag").forEach((element) => element.remove());
}

function setField(form, name, value) {
  const input = form.elements.namedItem(name);
  if (!input || !value) return false;
  if (input.tagName === "SELECT" && ![...input.options].some((option) => option.value === value)) return false;
  input.value = value;
  markImported(input.closest(".ep-field"));
  return true;
}

function setBusy(strip, busy) {
  const button = strip.querySelector('[data-action="learner-import-open"]');
  if (!button) return;
  button.disabled = busy;
  button.querySelector("span").textContent = busy ? "Reading document…" : "Import data";
  strip.classList.toggle("is-busy", busy);
}

function showResult(box, html, tone) {
  box.hidden = false;
  box.className = `li-result li-result-${tone}`;
  box.innerHTML = html;
}

function resultHtml(fileName, result) {
  const list = (items) => items.map((item) => `<li>${escapeHtml(item)}</li>`).join("");
  return `<p class="li-result-title">${icon("circle-check")}<span>Filled from ${escapeHtml(fileName)}. Check each field marked "From document".</span></p>
    ${result.found.length ? `<p><strong>Found:</strong> ${escapeHtml(result.found.join(", "))}</p>` : ""}
    ${result.missing.length ? `<p><strong>Not in the document, please fill in:</strong> ${escapeHtml(result.missing.join(", "))}</p>` : ""}
    ${result.notes.length ? `<ul class="li-notes">${list(result.notes)}</ul>` : ""}
    <p class="li-next">Then set the initial password, choose your relationship and tick the consent box.</p>`;
}

async function importFile(strip, file) {
  const form = strip.closest(".family-create-panel")?.querySelector('form[data-form="family-link"]');
  const box = strip.parentElement.querySelector("[data-learner-import-result]");
  if (!form || !box) return;
  const name = file.name.toLowerCase();
  if (!allowedExtensions.some((extension) => name.endsWith(extension))) {
    showResult(box, `<p>${icon("info")}<span>Upload a PDF, a Word .docx file, or a JPG or PNG photo.</span></p>`, "error");
    return;
  }
  if (!file.size || file.size > maxBytes) {
    showResult(box, `<p>${icon("info")}<span>${file.size ? "The file is larger than 5 MB. Upload a smaller copy or a photo of the main page." : "The file is empty."}</span></p>`, "error");
    return;
  }
  setBusy(strip, true);
  showResult(box, `<p>${icon("sparkles")}<span>Reading ${escapeHtml(file.name)}… this can take a few seconds.</span></p>`, "busy");
  try {
    const result = await window.edupilotApi.request("/api/family/learners/import-extract", {
      method: "POST",
      headers: { "Content-Type": "application/octet-stream", "X-Original-Name": encodeURIComponent(file.name) },
      body: file,
    });
    form.querySelectorAll(".li-imported").forEach(clearImported);
    const { fields = {}, curriculum } = result;
    for (const key of ["name", "email", "dateOfBirth", "gender"]) setField(form, key, fields[key]);
    if (curriculum && setCurriculumPickerState(form, curriculum)) {
      markImported(form.querySelector("[data-cp]")?.closest(".family-link-section"));
    }
    showResult(box, resultHtml(file.name, result), "done");
    form.querySelector(".li-imported input, .li-imported select")?.focus();
  } catch (error) {
    showResult(box, `<p>${icon("info")}<span>${escapeHtml(error.message || "The document couldn't be read. Fill in the form yourself.")}</span></p>`, "error");
  } finally {
    setBusy(strip, false);
  }
}

document.addEventListener("click", (event) => {
  const button = event.target.closest?.('[data-action="learner-import-open"]');
  if (!button) return;
  const input = button.closest("[data-learner-import]")?.querySelector("[data-learner-import-file]");
  if (input) {
    input.value = "";
    input.click();
  }
});

document.addEventListener("change", (event) => {
  if (event.target.matches?.("[data-learner-import-file]")) {
    const file = event.target.files?.[0];
    if (file) void importFile(event.target.closest("[data-learner-import]"), file);
    return;
  }
  // Editing a filled field removes its "From document" mark.
  const field = event.target.closest?.(".li-imported");
  if (field && field.classList.contains("ep-field")) clearImported(field);
});

document.addEventListener("input", (event) => {
  const field = event.target.closest?.(".ep-field.li-imported");
  if (field) clearImported(field);
});
