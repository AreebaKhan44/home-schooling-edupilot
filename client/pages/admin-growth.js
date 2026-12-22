import { icon, escapeHtml } from "../utils.js";
import { epBadge, epStat } from "../components/ui-kit.js";

/* Applicant totals (Admin and Super Admin) and the Super Admin growth audit:
   monthly sign-ups, how people joined, top referrers/platforms and the
   applicant list, filtered by join source, role and period. */

function panelHeader(title, iconName) {
  return `<div class="ep-panel-head"><h2 class="ep-section-label">${icon(iconName)}<span>${escapeHtml(title)}</span></h2></div>`;
}

export const growthFilters = { source: "all", role: "all", months: 12 };

export const joinSourceLabels = {
  qr_code: "QR code",
  social_media: "Social media",
  referral: "Referral",
  direct: "Direct / other",
  parent_added: "Added by parent or admin",
  not_recorded: "Not recorded",
};
const joinSourceIcons = {
  qr_code: "grid", social_media: "globe", referral: "user-plus", direct: "arrow",
  parent_added: "users-round", not_recorded: "help",
};
const roleLabels = { parent: "Parents", student: "Students", teacher: "Teachers", tutor: "Tutors" };
const roleSingular = { parent: "Parent", student: "Student", teacher: "Teacher", tutor: "Tutor" };

export function growthQuery() {
  const params = new URLSearchParams({
    source: growthFilters.source,
    role: growthFilters.role,
    months: String(growthFilters.months),
  });
  return `/api/analytics/growth?${params}`;
}

function count(value) {
  return Number(value || 0).toLocaleString();
}

function changeLabel(current, previous) {
  if (!previous) return current ? "New this period" : "No change";
  const percent = Math.round(((current - previous) / previous) * 100);
  return `${percent > 0 ? "+" : ""}${percent}% vs previous 30 days`;
}

function applicantStatus(row) {
  if (!row.isActive) return ["Inactive", "slate"];
  if (["approved", "not_required"].includes(row.status)) return ["Approved", "green"];
  if (row.status === "rejected") return ["Rejected", "red"];
  return ["Pending", "orange"];
}

function renderTotals(totals, systemWide) {
  const cards = [
    [count(totals.total), "Total applicants", "users", "blue"],
    [count(totals.parents), "Parents", "people", "teal"],
    [count(totals.students), "Students", "graduation-cap", "purple"],
    [count(totals.teachers), "Teachers", "presentation", "orange"],
    [count(totals.tutors), "Tutors", "book-open", "blue"],
    [count(totals.pending), "Pending review or verification", "clock", "orange"],
    [count(totals.approved), "Approved and active", "circle-check", "green"],
    [count(totals.last30Days), `Joined in the last 30 days · ${changeLabel(totals.last30Days, totals.previous30Days)}`, "user-plus", "teal"],
  ];
  return `<section class="ep-panel">${panelHeader(systemWide ? "Applicants across all organizations" : "Applicants in your organization", "users")}
    <div class="ep-grid ep-stats">${cards.map(([value, label, iconName, tone]) => epStat({ value, label, iconName, tone })).join("")}</div>
    <p class="ep-caption">Applicants are parent, student, teacher and tutor accounts (demo accounts excluded). ${count(totals.rejected)} rejected · ${count(totals.inactive)} inactive · ${count(totals.last7Days)} joined in the last 7 days.</p>
  </section>`;
}

function filterButton(key, value, label, extra = "") {
  const active = String(growthFilters[key]) === String(value);
  return `<button class="ep-growth-chip${active ? " is-active" : ""}" type="button" data-action="growth-filter" data-key="${key}" data-value="${escapeHtml(value)}" aria-pressed="${active}">${escapeHtml(label)}${extra ? ` <span>${escapeHtml(extra)}</span>` : ""}</button>`;
}

function renderFilters(data) {
  const sourceCounts = Object.fromEntries((data.sources || []).map((row) => [row.source, row.count]));
  const sourceTotal = (data.sources || []).reduce((sum, row) => sum + row.count, 0);
  return `<div class="ep-growth-filters" role="group" aria-label="Growth filters">
    <div><span class="ep-growth-filter-label">How they joined</span>${filterButton("source", "all", "All sources", count(sourceTotal))}${Object.entries(joinSourceLabels).map(([value, label]) => filterButton("source", value, label, count(sourceCounts[value]))).join("")}</div>
    <div><span class="ep-growth-filter-label">Role</span>${filterButton("role", "all", "All roles")}${Object.entries(roleLabels).map(([value, label]) => filterButton("role", value, label)).join("")}</div>
    <div><span class="ep-growth-filter-label">Period</span>${[3, 6, 12, 24].map((months) => filterButton("months", months, `${months} months`)).join("")}</div>
  </div>`;
}

function monthLabel(month, long = false) {
  const [year, monthNumber] = month.split("-").map(Number);
  return new Date(year, monthNumber - 1, 1).toLocaleDateString(undefined, long ? { month: "long", year: "numeric" } : { month: "short" });
}

function renderGrowthChart(growth) {
  const max = Math.max(1, ...growth.map((row) => row.count));
  const total = growth.reduce((sum, row) => sum + row.count, 0);
  const bars = growth.map((row) => {
    const label = `${monthLabel(row.month, true)}: ${count(row.count)} applicant${row.count === 1 ? "" : "s"}`;
    return `<div class="ep-growth-bar" tabindex="0" aria-label="${escapeHtml(label)}">
      <span class="ep-growth-tip" role="tooltip"><strong>${count(row.count)}</strong> ${escapeHtml(monthLabel(row.month, true))}</span>
      <span class="ep-growth-fill" style="height:${row.count ? Math.max(3, (row.count / max) * 100) : 0}%"></span>
      <small>${escapeHtml(monthLabel(row.month))}</small>
    </div>`;
  }).join("");
  const table = growth.map((row) => `<tr><td>${escapeHtml(monthLabel(row.month, true))}</td><td>${count(row.count)}</td></tr>`).join("");
  return `<article class="ep-card ep-panel-body ep-growth-card">
    <div class="ep-growth-card-head"><h3>New applicants per month</h3><span>${count(total)} in ${growth.length} months · peak ${count(max === 1 && !total ? 0 : max)}</span></div>
    <div class="ep-growth-chart" role="img" aria-label="New applicants per month">
      <div class="ep-growth-axis" aria-hidden="true"><span>${count(max)}</span><span>${count(Math.round(max / 2))}</span><span>0</span></div>
      <div class="ep-growth-bars" style="--growth-columns:${growth.length}">${bars}</div>
    </div>
    <details class="ep-growth-table"><summary>Show as table</summary><div class="ep-table-wrap"><table class="ep-table"><thead><tr><th>Month</th><th>New applicants</th></tr></thead><tbody>${table}</tbody></table></div></details>
  </article>`;
}

function renderSourceBreakdown(sources) {
  const total = sources.reduce((sum, row) => sum + row.count, 0);
  const max = Math.max(1, ...sources.map((row) => row.count));
  const rows = Object.keys(joinSourceLabels).map((source) => {
    const value = sources.find((row) => row.source === source)?.count || 0;
    const share = total ? Math.round((value / total) * 100) : 0;
    return `<li class="ep-growth-source" tabindex="0" aria-label="${escapeHtml(`${joinSourceLabels[source]}: ${value} (${share}%)`)}">
      <span class="ep-growth-source-name">${icon(joinSourceIcons[source])}${escapeHtml(joinSourceLabels[source])}</span>
      <span class="ep-growth-track"><span style="width:${value ? Math.max(2, (value / max) * 100) : 0}%"></span></span>
      <strong>${count(value)}</strong><small>${share}%</small>
    </li>`;
  }).join("");
  return `<article class="ep-card ep-panel-body ep-growth-card">
    <div class="ep-growth-card-head"><h3>How applicants joined</h3><span>${count(total)} in this period</span></div>
    <ul class="ep-growth-sources">${rows}</ul>
    <p class="ep-caption">Tagged links record the source: <code>?src=qr</code> for QR codes, <code>?src=facebook</code> (or instagram, whatsapp, tiktok, youtube, x, linkedin) for social posts, and <code>?ref=CODE</code> for referrals, placed before the <code>#</code>. People can also choose it on the sign-up form.</p>
  </article>`;
}

function renderTopDetails(details) {
  const rows = details.map((row) => `<tr><td>${escapeHtml(row.detail)}</td><td>${escapeHtml(joinSourceLabels[row.source] || row.source)}</td><td>${count(row.count)}</td></tr>`).join("");
  return `<article class="ep-card ep-panel-body ep-growth-card">
    <div class="ep-growth-card-head"><h3>Top referrers, codes and platforms</h3><span>From the referral or platform detail</span></div>
    ${rows ? `<div class="ep-table-wrap"><table class="ep-table"><thead><tr><th>Referrer / code / platform</th><th>Source</th><th>Applicants</th></tr></thead><tbody>${rows}</tbody></table></div>` : '<p class="ep-caption">No referral codes or platform names recorded for this filter yet.</p>'}
  </article>`;
}

function renderApplicantAudit(data) {
  const rows = data.applicants.map((row) => {
    const [statusLabel, statusTone] = applicantStatus(row);
    return `<tr>
      <td><strong>${escapeHtml(row.name)}</strong><br><small>${escapeHtml(row.email)}</small></td>
      <td>${escapeHtml(roleSingular[row.role] || row.role)}</td>
      <td>${escapeHtml(joinSourceLabels[row.source] || row.source)}${row.detail ? `<br><small>${escapeHtml(row.detail)}</small>` : ""}</td>
      <td>${epBadge(statusLabel, statusTone)}</td>
      <td><time datetime="${escapeHtml(row.createdAt)}">${escapeHtml(new Date(row.createdAt).toLocaleString())}</time></td>
    </tr>`;
  }).join("");
  const shown = data.applicants.length;
  return `<section class="ep-panel">${panelHeader(`Applicant audit · ${count(data.matchCount)}`, "clipboard-list")}
    <div class="ep-card ep-panel-body">
      <p class="ep-caption">Every applicant matching the filters above, newest first${data.matchCount > shown ? ` (showing the latest ${count(shown)})` : ""}.</p>
      ${rows ? `<div class="ep-table-wrap"><table class="ep-table ep-growth-audit"><thead><tr><th>Applicant</th><th>Role</th><th>How they joined</th><th>Status</th><th>Joined</th></tr></thead><tbody>${rows}</tbody></table></div>` : '<p class="ep-caption">No applicants match these filters.</p>'}
    </div>
  </section>`;
}

export function renderApplicantGrowth(data) {
  if (data.scope !== "system") return renderTotals(data.totals, false);
  return `${renderTotals(data.totals, true)}
    <section class="ep-panel">${panelHeader("Growth audit", "chart-line")}
      ${renderFilters(data)}
      <div class="ep-growth-grid">${renderGrowthChart(data.growth)}${renderSourceBreakdown(data.sources)}</div>
      ${renderTopDetails(data.topDetails)}
    </section>
    ${renderApplicantAudit(data)}`;
}
