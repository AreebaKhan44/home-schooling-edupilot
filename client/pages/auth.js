import { icon, escapeHtml, localCodeNote } from "../utils.js";
import { epBadge, epArt, epSection, epActionCard, epNotice, epIconBadge } from "../components/ui-kit.js";
import { renderPublicHeader, renderPublicFooter } from "../components/site-shell.js";

const joinSourceKey = "edupilotJoinSource";
const socialPlatforms = {
  facebook: "Facebook", fb: "Facebook", instagram: "Instagram", ig: "Instagram", whatsapp: "WhatsApp",
  tiktok: "TikTok", youtube: "YouTube", twitter: "X (Twitter)", x: "X (Twitter)", linkedin: "LinkedIn",
  snapchat: "Snapchat", telegram: "Telegram",
};
export const joinSourceOptions = [
  ["qr_code", "Scanned a QR code"],
  ["social_media", "Social media"],
  ["referral", "Someone referred me"],
  ["direct", "Found it myself / other"],
];

// Records how a visitor reached EduPilot from a shared link, so sign-up can
// send it. Links look like ?src=qr, ?src=facebook or ?ref=CODE, before or
// after the # route. The latest tagged link wins.
export function captureJoinSource() {
  const params = new URLSearchParams(window.location.search);
  const hashQuery = new URLSearchParams(window.location.hash.split("?")[1] || "");
  const read = (...keys) => keys.map((key) => params.get(key) || hashQuery.get(key)).find(Boolean) || "";
  const ref = read("ref", "referral", "referrer").trim();
  const src = read("src", "source", "utm_source").trim().toLowerCase();
  let found = null;
  if (ref) found = { source: "referral", detail: ref };
  else if (["qr", "qrcode", "qr_code", "qr-code"].includes(src)) found = { source: "qr_code", detail: read("place", "utm_campaign") };
  else if (socialPlatforms[src]) found = { source: "social_media", detail: socialPlatforms[src] };
  else if (["social", "social_media", "social-media"].includes(src)) found = { source: "social_media", detail: read("platform", "utm_campaign") };
  if (!found) return;
  try {
    localStorage.setItem(joinSourceKey, JSON.stringify({ source: found.source, detail: String(found.detail || "").slice(0, 80) }));
  } catch { /* storage blocked: the sign-up field can still be filled in */ }
}

export function readJoinSource() {
  try {
    const saved = JSON.parse(localStorage.getItem(joinSourceKey) || "null");
    if (saved && joinSourceOptions.some(([value]) => value === saved.source)) return { source: saved.source, detail: String(saved.detail || "") };
  } catch { /* ignore a bad stored value */ }
  return { source: "", detail: "" };
}

function renderJoinSourceFields() {
  const saved = readJoinSource();
  return `<div class="ep-fields">
    <label><span>How did you hear about EduPilot? (optional)</span><select name="joinSource"><option value="">Prefer not to say</option>${joinSourceOptions.map(([value, label]) => `<option value="${value}" ${saved.source === value ? "selected" : ""}>${escapeHtml(label)}</option>`).join("")}</select></label>
    <label><span>Referral code, referrer or platform (optional)</span><input type="text" name="joinDetail" maxlength="80" value="${escapeHtml(saved.detail)}" placeholder="e.g. a friend's name, a code, or Instagram" autocomplete="off"></label>
  </div>`;
}

captureJoinSource();

export function renderStudentEmailVerificationPage() {
  const applicationId = new URLSearchParams(window.location.hash.split("?")[1] || "")
    .get("applicationId") || "";
  return `<div class="ep-site">
    ${renderPublicHeader("student-verify")}
    <main class="ep-main">
      <div class="ep-signin">
        <section class="ep-signin-intro ep-tone-blue">
          <div class="ep-hero-copy">
            <a class="ep-back-link" href="#student-login">${icon("arrow")}Student sign in</a>
            ${epBadge("Student account", "blue", "graduation-cap")}
            <h1>Verify your email</h1>
            <p>Verify the email for your student account. Once verified, the account is ready to use.</p>
          </div>
          ${epArt("mail")}
          <ul class="ep-signin-features" aria-label="Verification steps">
            <li>${icon("file")}Application reference</li>
            <li>${icon("mail")}Email code</li>
          </ul>
        </section>
        <section class="ep-card ep-signin-card" aria-labelledby="student-verify-heading">
          <h2 class="ep-section-label" id="student-verify-heading">${icon("mail")}<span>Verify Email</span></h2>
          <form class="ep-form" data-form="student-email-verify" data-application-id="${escapeHtml(applicationId)}">
            <label><span>Application reference</span><input name="applicationId" value="${escapeHtml(applicationId)}" autocomplete="off" required></label>
            <label><span>Email verification code</span><input name="emailCode" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6}" maxlength="6" required></label>
            <p class="form-feedback" role="status" aria-live="polite"></p>
            <button class="ep-button ep-button-primary ep-button-full" type="submit">Verify email ${icon("arrow")}</button>
            <button class="ep-button ep-button-secondary ep-button-full" type="button" data-action="resend-student-verification">Resend email code</button>
          </form>
          ${epNotice("One more step", "After verification, sign in with your student email and password. Profile details are optional and can be added in My profile.", { tone: "blue", iconName: "info" })}
        </section>
      </div>
    </main>
    ${renderPublicFooter("student-verify")}
  </div>`;
}

export function renderAdminApplicationVerificationStep(form, application) {
  form.dataset.applicationId = application.applicationId;
  if (application.status !== "pending_verification") {
    form.dataset.form = "admin-verify-complete";
    form.innerHTML = `<section class="educator-verification-status">
      <h2 class="ep-section-label">${icon("shield")}<span>Admin application ${escapeHtml(application.status.replace(/_/g, " "))}</span></h2>
      <p class="ep-caption">${escapeHtml(application.message || "Your admin request is awaiting Super Admin review. Admin access stays disabled until it is approved.")}</p>
      <a class="ep-button ep-button-primary ep-button-full" href="#splash">Return to EduPilot ${icon("arrow")}</a></section>`;
    return;
  }
  form.dataset.form = "admin-verify";
  form.innerHTML = `<h2 class="ep-section-label">${icon("mail")}<span>Verify your email</span></h2>
    <p class="ep-caption">Enter the 6-digit code sent to ${escapeHtml(application.email)}.</p>
    ${application.existing ? `<p class="ep-caption">${escapeHtml(application.message)}</p>` : ""}
    ${localCodeNote("email")}
    <p class="ep-caption">Your application will be reviewed by the Super Admin. Email verification does not activate admin privileges.</p>
    <label><span>Email verification code</span><input name="emailCode" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6}" maxlength="6" required></label>
    <p class="form-feedback" role="status" aria-live="polite"></p>
    <button class="ep-button ep-button-primary ep-button-full" type="submit">Verify email</button>
    <button class="ep-button ep-button-secondary ep-button-full" type="button" data-action="resend-admin-code">Resend email code</button>`;
}

export function renderSuperAdminBootstrapVerificationStep(form, application) {
  form.dataset.applicationId = application.applicationId;
  form.dataset.form = "super-admin-bootstrap-verify";
  form.innerHTML = `<h2 class="ep-section-label">${icon("mail")}<span>Verify your email</span></h2>
    <p class="ep-caption">Enter the 6-digit code sent to ${escapeHtml(application.email)}.</p>
    ${application.existing ? `<p class="ep-caption">${escapeHtml(application.message)}</p>` : ""}
    ${application.delivery?.status === "failed" ? `<p class="ep-caption" role="alert">${escapeHtml(application.message)}</p>` : ""}
    ${localCodeNote("email")}
    <p class="ep-caption">Email verification creates the first global Super Admin account. After verification, you will be signed in automatically.</p>
    <label><span>Email verification code</span><input name="emailCode" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6}" maxlength="6" required></label>
    <p class="form-feedback" role="status" aria-live="polite"></p>
    <button class="ep-button ep-button-primary ep-button-full" type="submit">Verify and create Super Admin</button>
    <button class="ep-button ep-button-secondary ep-button-full" type="button" data-action="resend-super-admin-bootstrap-code">Resend email code</button>`;
}

function renderFirstSuperAdminSignupForm() {
  return `<form class="ep-form" data-form="super-admin-bootstrap">
    <div class="ep-fields">
      <label><span>Your full name</span><input type="text" name="name" maxlength="100" autocomplete="name" required></label>
      <label><span>Email address</span><input type="email" name="email" maxlength="254" autocomplete="email" required></label>
    </div>
    <div class="ep-field">
      <div class="ep-field-head"><label for="super-admin-bootstrap-password">Create password</label></div>
      <span class="password-input-wrap"><input id="super-admin-bootstrap-password" type="password" name="password" data-password-input minlength="12" maxlength="72" autocomplete="new-password" placeholder="At least 12 characters; 72 UTF-8 bytes max" required><button class="password-toggle" type="button" data-action="toggle-password" aria-label="Show password" aria-pressed="false">${icon("eye")}</button></span>
    </div>
    <p class="ep-caption">The first verified account becomes the global Super Admin.</p>
    <label class="ep-check"><input type="checkbox" name="termsAccepted" value="true" required><span>I agree to the Terms and Privacy Policy.</span></label>
    <button class="ep-button ep-button-primary ep-button-full" type="submit">Send verification code ${icon("arrow")}</button>
    <p class="form-feedback" role="status" aria-live="polite"></p>
  </form>`;
}

function renderAdminApplicationForm() {
  return `<form class="ep-form" data-form="admin-signup">
    <div class="ep-fields">
      <label><span>Your full name</span><input type="text" name="name" maxlength="100" autocomplete="name" required></label>
      <label><span>Email address</span><input type="email" name="email" maxlength="254" autocomplete="email" required></label>
    </div>
    <div class="ep-field">
      <div class="ep-field-head"><label for="admin-application-password">Create password</label></div>
      <span class="password-input-wrap"><input id="admin-application-password" type="password" name="password" data-password-input minlength="12" maxlength="72" autocomplete="new-password" placeholder="At least 12 characters; 72 UTF-8 bytes max" required><button class="password-toggle" type="button" data-action="toggle-password" aria-label="Show password" aria-pressed="false">${icon("eye")}</button></span>
    </div>
    <label><span>Organization name</span><input type="text" name="organizationName" minlength="2" maxlength="160" autocomplete="organization" required></label>
    <p class="ep-caption">Admin applications are reviewed by the Super Admin.</p>
    <label class="ep-check"><input type="checkbox" name="termsAccepted" value="true" required><span>I agree to the Terms and Privacy Policy.</span></label>
    <button class="ep-button ep-button-primary ep-button-full" type="submit">Submit admin application ${icon("arrow")}</button>
    <p class="form-feedback" role="status" aria-live="polite"></p>
  </form>`;
}

export async function loadAdminOnboardingMode() {
  const container = document.querySelector("[data-admin-onboarding-container]");
  if (!container) return;
  container.innerHTML = '<p class="field-hint" role="status">Checking whether the first Super Admin is set up…</p>';
  try {
    const result = await window.edupilotApi.request("/api/auth/admin-onboarding/status");
    if (!container.isConnected) return;
    const firstAdmin = result.mode === "bootstrap";
    container.innerHTML = firstAdmin ? renderFirstSuperAdminSignupForm() : renderAdminApplicationForm();
    const description = document.querySelector("[data-admin-onboarding-description]");
    if (description) {
      description.textContent = firstAdmin
        ? "Create the first account with your profile details and email OTP. This account receives global Super Admin access."
        : "Submit your organization details. A Super Admin must review your request and assign your organization before admin access is enabled.";
    }
  } catch (error) {
    if (!container.isConnected) return;
    container.innerHTML = `<p class="form-feedback" role="alert">${escapeHtml(error.message)}</p><button class="secondary-button" type="button" data-action="load-admin-onboarding">Try again</button>`;
  }
}

export function renderFamilyAccountEmailVerifiedStep(form, result) {
  const isStudent = result.role === "student";
  const loginRoute = isStudent ? "student-login" : "parent-login";
  form.dataset.form = "family-account-email-verified";
  form.innerHTML = `<section class="educator-verification-status">
    <h2 class="ep-section-label">${icon("circle-check")}<span>Email verified</span></h2>
    <p class="ep-caption">${isStudent
      ? "The learner's account is active. They can sign in now and add optional details in My profile."
      : "Your account is active. Sign in now; you can add optional details later in My profile."}</p>
    <a class="ep-button ep-button-primary ep-button-full" href="#${loginRoute}">Continue to sign in ${icon("arrow")}</a></section>`;
}

export function renderAuth(route) {
  const recoveryForm = (role, label, loginRole = role) => {
    const rolePage = portalSignInPages[role] || { iconName: "lock", tone: "blue" };
    return `<div class="ep-site">
    ${renderPublicHeader(`${role}-forgot`)}
    <main class="ep-main">
      <div class="ep-signin">
        <section class="ep-signin-intro ep-tone-${rolePage.tone}">
          <div class="ep-hero-copy">
            <a class="ep-back-link" href="#${loginRole}-login">${icon("arrow")}Back to ${role} sign in</a>
            ${epBadge(`${label} account recovery`, rolePage.tone, "lock")}
            <h1>Reset your password</h1>
            <p>We'll help you find your way back to your ${role} portal.</p>
          </div>
          ${epArt(rolePage.iconName)}
          <ul class="ep-signin-features" aria-label="Recovery steps">
            <li>${icon("mail")}Email link</li>
            <li>${icon("lock")}New password</li>
          </ul>
        </section>
        <section class="ep-card ep-signin-card" aria-labelledby="${role}-forgot-heading">
          <h2 class="ep-section-label" id="${role}-forgot-heading">${icon("lock")}<span>Reset Password</span></h2>
          <form class="ep-form" data-form="forgot" data-role="${role}">
            <label><span>Email address</span><input type="email" name="email" placeholder="you@example.com" autocomplete="email" required></label>
            <div class="reset-token-field" hidden>
              <label><span>Reset token</span><input type="text" name="token" autocomplete="one-time-code" placeholder="Enter the token from your email or local reset response"></label>
              <div class="ep-field">
                <div class="ep-field-head"><label for="${role}-reset-password">New password</label></div>
                <span class="password-input-wrap"><input id="${role}-reset-password" type="password" name="password" data-password-input minlength="8" autocomplete="new-password" placeholder="At least 8 characters"><button class="password-toggle" type="button" data-action="toggle-password" aria-label="Show password" aria-pressed="false">${icon("eye")}</button></span>
              </div>
            </div>
            <p class="form-feedback" role="status" aria-live="polite"></p>
            <button class="ep-button ep-button-primary ep-button-full" type="submit">Send reset instructions ${icon("arrow")}</button>
          </form>
          ${epNotice("Check your email", "We'll email you a password reset code. It expires after 30 minutes.", { tone: rolePage.tone, iconName: "info" })}
        </section>
      </div>
    </main>
    ${renderPublicFooter(`${role}-forgot`)}
  </div>`;
  };
  const authScreens = {
    login: renderPortalChooser(),
    "home-login": renderPortalSignIn("parent"),
    "student-login": renderPortalSignIn("student"),
    "student-verify": renderStudentEmailVerificationPage(),
    "parent-login": renderPortalSignIn("parent"),
    "educator-login": renderPortalSignIn("educator"),
    "admin-login": renderPortalSignIn("admin"),
    "student-forgot": recoveryForm("student", "STUDENT"),
    "parent-forgot": recoveryForm("parent", "PARENT"),
    "educator-forgot": recoveryForm("educator", "EDUCATOR", "educator"),
    "admin-forgot": recoveryForm("admin", "ADMIN"),
    signup: `<div class="ep-site">
      ${renderPublicHeader("signup")}
      <main class="ep-main">
        <div class="ep-signin">
          <section class="ep-signin-intro ep-tone-orange">
            <div class="ep-hero-copy">
              <a class="ep-back-link" href="#login">${icon("arrow")}Choose a portal</a>
              ${epBadge("Get started", "orange", "user-plus")}
              <h1>Create your account</h1>
              <p>Only your name, email and a password are needed. We'll send a code to verify your email, then your account is ready.</p>
            </div>
            ${epArt("user-plus")}
            <ul class="ep-signin-features" aria-label="Account roles">
              <li><button type="button" data-signup-pick="parent" aria-pressed="false">${icon("people")}Parent or guardian</button></li>
              <li><button type="button" data-signup-pick="teacher" aria-pressed="false">${icon("presentation")}Teacher</button></li>
              <li><button type="button" data-signup-pick="tutor" aria-pressed="false">${icon("book-open")}Tutor</button></li>
              <li>${icon("shield")}Verified access</li>
            </ul>
          </section>
          <section class="ep-card ep-signin-card ep-signup-card" aria-labelledby="signup-heading">
            <h2 class="ep-section-label" id="signup-heading">${icon("user-plus")}<span>Create Account</span></h2>
            <ol class="ep-steps" data-signup-steps aria-label="Sign-up steps">
              <li class="is-current" aria-current="step"><span class="ep-step-dot">1</span><span>Your details</span></li>
              <li><span class="ep-step-dot">2</span><span>Verify email</span></li>
              <li><span class="ep-step-dot">3</span><span>Ready</span></li>
            </ol>
            <form class="ep-form" data-form="signup">
              <fieldset class="ep-role-pick">
                <legend>Account role</legend>
                <div class="ep-role-options">
                  <label class="ep-role-option"><input type="radio" name="role" value="parent" data-signup-role required><span class="ep-role-card">${icon("people")}<strong>Parent or guardian</strong><small>Guide your children's learning</small></span></label>
                  <label class="ep-role-option"><input type="radio" name="role" value="teacher" data-signup-role required><span class="ep-role-card">${icon("presentation")}<strong>Teacher</strong><small>Teach classes and families</small></span></label>
                  <label class="ep-role-option"><input type="radio" name="role" value="tutor" data-signup-role required><span class="ep-role-card">${icon("book-open")}<strong>Tutor</strong><small>Help learners one to one</small></span></label>
                </div>
              </fieldset>
              <label class="ep-check dual-educator-signup" hidden><input type="checkbox" name="dualEducator"><span>Enable both Teacher and Tutor workspaces<small>You can switch profiles after signing in. This grants access to both educator workspaces.</small></span></label>
              <p class="ep-caption educator-cv-hint" hidden>${icon("sparkles")}Teachers and tutors: first verify your email. After you sign in, you can import your CV to fill in your profile automatically.</p>
              <div class="ep-fields">
                <label><span>Your name</span><input type="text" name="name" placeholder="Your full name" autocomplete="name" required></label>
                <label><span>Email address</span><input type="email" name="email" placeholder="you@example.com" autocomplete="email" required aria-describedby="signup-email-hint"><small class="ep-field-hint" id="signup-email-hint" data-hint="email" aria-live="polite"></small></label>
              </div>
              <div class="ep-fields">
                <div class="ep-field">
                  <div class="ep-field-head"><label for="signup-password">Password</label></div>
                  <span class="password-input-wrap"><input id="signup-password" type="password" name="password" data-password-input placeholder="At least 8 characters" autocomplete="new-password" required minlength="8" maxlength="72" aria-describedby="signup-password-hint"><button class="password-toggle" type="button" data-action="toggle-password" aria-label="Show password" aria-pressed="false">${icon("eye")}</button></span>
                  <span class="ep-strength" data-strength data-level="0" hidden aria-hidden="true"><i></i><i></i><i></i><i></i></span>
                  <small class="ep-field-hint" id="signup-password-hint" data-hint="password" aria-live="polite"></small>
                </div>
                <div class="ep-field">
                  <div class="ep-field-head"><label for="signup-confirm-password">Confirm password</label></div>
                  <span class="password-input-wrap"><input id="signup-confirm-password" type="password" name="confirmPassword" data-password-input placeholder="Re-enter your password" autocomplete="new-password" required minlength="8" maxlength="72" aria-describedby="signup-confirm-hint"><button class="password-toggle" type="button" data-action="toggle-password" aria-label="Show password" aria-pressed="false">${icon("eye")}</button></span>
                  <small class="ep-field-hint" id="signup-confirm-hint" data-hint="confirm" aria-live="polite"></small>
                </div>
              </div>
              ${renderJoinSourceFields()}
              <p class="form-feedback" role="status" aria-live="polite"></p>
              <button class="ep-button ep-button-primary ep-button-full" type="submit">Create account ${icon("arrow")}</button>
              <p class="ep-caption">By creating an account you agree to the Terms and Privacy Policy. Everything else about you is optional and can be added later in My profile.</p>
            </form>
            <p class="ep-caption">Adding a learner? Parents create learner accounts from Child access after signing in. · Already have an account? <a href="#login">Sign in</a></p>
            ${epNotice("Your account is protected", "Your password is encrypted and is never shown to anyone, including EduPilot staff.", { tone: "orange", iconName: "lock" })}
          </section>
        </div>
      </main>
      ${renderPublicFooter("signup")}
    </div>`,
    "admin-signup": `<div class="ep-site">
      ${renderPublicHeader("admin-signup")}
      <main class="ep-main">
        <div class="ep-signin">
          <section class="ep-signin-intro ep-tone-green">
            <div class="ep-hero-copy">
              <a class="ep-back-link" href="#admin-login">${icon("arrow")}Back to admin sign in</a>
              ${epBadge("Admin access", "green", "shield")}
              <h1>Join as admin</h1>
              <p data-admin-onboarding-description>Checking first-time setup…</p>
            </div>
            ${epArt("shield")}
            <ul class="ep-signin-features" aria-label="Admin access">
              <li>${icon("shield")}Verified access</li>
              <li>${icon("circle-check")}Super Admin setup</li>
              <li>${icon("chart")}Operations</li>
              <li>${icon("layers")}Reviewed requests</li>
            </ul>
          </section>
          <section class="ep-card ep-signin-card" aria-labelledby="admin-signup-heading">
            <h2 class="ep-section-label" id="admin-signup-heading">${icon("shield")}<span>Join As Admin</span></h2>
            <div data-admin-onboarding-container><p class="field-hint" role="status">Checking whether the first Super Admin is set up…</p></div>
            <p class="ep-caption">Already have an account? <a href="#admin-login">Sign in</a></p>
          </section>
        </div>
      </main>
      ${renderPublicFooter("admin-signup")}
    </div>`,
    forgot: `<div class="ep-site">
      ${renderPublicHeader("forgot")}
      <main class="ep-main">
        <div class="ep-signin">
          <section class="ep-signin-intro ep-tone-blue">
            <div class="ep-hero-copy">
              <a class="ep-back-link" href="#login">${icon("arrow")}Back to sign in</a>
              ${epBadge("Account recovery", "blue", "lock")}
              <h1>Forgot your password?</h1>
              <p>Enter the email address linked to your account. We'll show a confirmation here.</p>
            </div>
            ${epArt("lock")}
            <ul class="ep-signin-features" aria-label="Recovery steps">
              <li>${icon("mail")}Email link</li>
              <li>${icon("lock")}New password</li>
            </ul>
          </section>
          <section class="ep-card ep-signin-card" aria-labelledby="forgot-heading">
            <h2 class="ep-section-label" id="forgot-heading">${icon("lock")}<span>Reset Password</span></h2>
            <form class="ep-form" data-form="forgot">
              <label><span>Email address</span><input type="email" name="email" placeholder="you@example.com" autocomplete="email" required></label>
              <div class="reset-token-field" hidden>
                <label><span>Reset token</span><input type="text" name="token" autocomplete="one-time-code" placeholder="Enter the token from your email or local reset response"></label>
                <div class="ep-field">
                  <div class="ep-field-head"><label for="forgot-reset-password">New password</label></div>
                  <span class="password-input-wrap"><input id="forgot-reset-password" type="password" name="password" data-password-input minlength="8" autocomplete="new-password" placeholder="At least 8 characters"><button class="password-toggle" type="button" data-action="toggle-password" aria-label="Show password" aria-pressed="false">${icon("eye")}</button></span>
                </div>
              </div>
              <p class="form-feedback" role="status" aria-live="polite"></p>
              <button class="ep-button ep-button-primary ep-button-full" type="submit">Send reset instructions ${icon("arrow")}</button>
            </form>
            ${epNotice("Check your email", "We'll email you a password reset code. It expires after 30 minutes.", { tone: "blue", iconName: "info" })}
          </section>
        </div>
      </main>
      ${renderPublicFooter("forgot")}
    </div>`,
  };
  return authScreens[route] ?? authScreens.login;
}

export function renderPortalChooser() {
  return `<div class="ep-site">
    ${renderPublicHeader("login")}
    <main class="ep-main">
      <section class="ep-hero ep-hero-page ep-hero-compact">
        <div class="ep-hero-copy">
          ${epBadge("Welcome to EduPilot", "blue", "sparkles")}
          <h1>Choose your portal</h1>
          <p>Sign in through the portal that matches your role.</p>
        </div>
        ${epArt()}
      </section>
      ${epSection("Sign In", "log-in", `<div class="ep-grid ep-grid-4 ep-portal-grid ep-portal-chooser">
        ${epActionCard({ title: "Student portal", text: "Courses, practice, tutor, study plan and progress", iconName: "graduation-cap", tone: "blue", href: "#student-login", linkLabel: "Student sign in" })}
        ${epActionCard({ title: "Parent & family portal", text: "Academy progress, billing, home learning, portfolio and exam pathways", iconName: "people", tone: "teal", href: "#parent-login", linkLabel: "Parent sign in" })}
        ${epActionCard({ title: "Teacher & Tutor portal", text: "One educator workspace for teaching, tutoring, classes, marking and feedback", iconName: "presentation", tone: "purple", href: "#educator-login", linkLabel: "Educator sign in" })}
        ${epActionCard({ title: "Admin portal", text: "Users, courses, curriculum, content, subscriptions and reports", iconName: "shield", tone: "green", href: "#admin-login", linkLabel: "Admin sign in" })}
      </div>`)}
      ${epSection("New Here?", "user-plus", `<div class="ep-grid ep-grid-3">
        <article class="ep-card ep-feature-card"><div>${epIconBadge("star", "orange")}<div><h3>New to EduPilot?</h3><p>Create a parent or educator account.</p></div></div><a class="ep-button ep-button-outline" href="#signup">Create account ${icon("arrow")}</a></article>
        ${epActionCard({ title: "Join as admin", text: "Request access for your academy", iconName: "shield", tone: "green", href: "#admin-signup", linkLabel: "Join as admin" })}
        ${epActionCard({ title: "Programs and curriculum", text: "Explore before you sign in", iconName: "book-open", tone: "blue", href: "#public-programs", linkLabel: "Explore programs" })}
      </div>`)}
      <p class="ep-caption">Your account is authenticated by the local EduPilot server.</p>
    </main>
    ${renderPublicFooter("login")}
  </div>`;
}

export const portalSignInPages = {
  student: {
    badge: "Student portal",
    iconName: "graduation-cap",
    tone: "blue",
    title: "Student sign in",
    text: "Continue to your personal learning space.",
    features: [["book-open", "Courses"], ["check", "Practice"], ["video", "Live classes"], ["calendar", "Study plan"]],
    accountLabel: "Student email address",
    accountPlaceholder: "student@example.com",
    accountAutocomplete: "username",
    forgotRoute: "student-forgot",
    help: [
      { title: "New student account?", text: "Enter the code sent to your email", iconName: "mail", tone: "teal", href: "#student-verify", linkLabel: "Verify account" },
      { title: "Are you a parent?", text: "Parents set up learner access", iconName: "people", tone: "green", href: "#parent-login", linkLabel: "Parent sign in" },
      { title: "Not a student?", text: "Pick the portal for your role", iconName: "grid", tone: "purple", href: "#login", linkLabel: "All portals" },
    ],
    note: ["Need learner access?", "Ask your parent, guardian, or school administrator to set it up."],
  },
  parent: {
    badge: "Parent & family portal",
    iconName: "people",
    tone: "teal",
    title: "Parent sign in",
    text: "Manage Academy learning and your Home School family from one portal.",
    features: [["chart", "Progress"], ["house", "Home learning"], ["calendar", "Planning"], ["credit", "Billing"]],
    accountLabel: "Parent email address",
    accountPlaceholder: "you@example.com",
    accountAutocomplete: "email",
    forgotRoute: "parent-forgot",
    help: [
      { title: "New to EduPilot?", text: "Set up your family account", iconName: "user-plus", tone: "orange", href: "#signup", linkLabel: "Create account" },
      { title: "Signing in a learner?", text: "Students have their own portal", iconName: "graduation-cap", tone: "blue", href: "#student-login", linkLabel: "Student sign in" },
      { title: "Not a parent?", text: "Pick the portal for your role", iconName: "grid", tone: "purple", href: "#login", linkLabel: "All portals" },
    ],
    note: ["One account for the family", "Academy and Home School features share the same parent sign-in."],
  },
  educator: {
    badge: "Teacher & Tutor portal",
    iconName: "presentation",
    tone: "purple",
    title: "Educator sign in",
    text: "Sign in once to your Teacher or Tutor workspace. Available tools depend on your approved account access.",
    features: [["presentation", "Classes"], ["clipboard-check", "Marking"], ["users", "Students"], ["book-open", "Content"]],
    accountLabel: "Educator email address",
    accountPlaceholder: "you@example.com",
    accountAutocomplete: "email",
    forgotRoute: "educator-forgot",
    help: [
      { title: "New educator account?", text: "Create a teacher or tutor account", iconName: "user-plus", tone: "orange", href: "#signup", linkLabel: "Create account" },
      { title: "Signing in a learner?", text: "Students have their own portal", iconName: "graduation-cap", tone: "blue", href: "#student-login", linkLabel: "Student sign in" },
      { title: "Not an educator?", text: "Pick the portal for your role", iconName: "grid", tone: "purple", href: "#login", linkLabel: "All portals" },
    ],
    note: ["Need educator access?", "Teacher and Tutor accounts are verified before they can sign in."],
  },
  admin: {
    badge: "Admin portal",
    iconName: "shield",
    tone: "green",
    title: "Admin sign in",
    text: "Open the academy admin overview and its connected operations workspaces.",
    features: [["shield", "Access control"], ["chart", "Reports"], ["credit", "Billing"], ["layers", "Content"]],
    accountLabel: "Admin email address",
    accountPlaceholder: "admin@example.com",
    accountAutocomplete: "email",
    forgotRoute: "admin-forgot",
    help: [
      { title: "New to admin?", text: "Request access for your academy", iconName: "shield", tone: "green", href: "#admin-signup", linkLabel: "Join as admin" },
      { title: "Signing in a learner?", text: "Students have their own portal", iconName: "graduation-cap", tone: "blue", href: "#student-login", linkLabel: "Student sign in" },
      { title: "Not an admin?", text: "Pick the portal for your role", iconName: "grid", tone: "purple", href: "#login", linkLabel: "All portals" },
    ],
    note: ["One workspace, connected operations", "Admin accounts require verification; the first verified account becomes Super Admin."],
  },
};

export function renderPortalSignIn(role) {
  const page = portalSignInPages[role];
  return `<div class="ep-site">
    ${renderPublicHeader(`${role}-login`)}
    <main class="ep-main">
      <div class="ep-signin">
        <section class="ep-signin-intro ep-tone-${page.tone}">
          <div class="ep-hero-copy">
            <a class="ep-back-link" href="#login">${icon("arrow")}Choose a portal</a>
            ${epBadge(page.badge, page.tone, page.iconName)}
            <h1>${escapeHtml(page.title)}</h1>
            <p>${escapeHtml(page.text)}</p>
          </div>
          ${epArt(role === "student" ? "" : page.iconName)}
          <ul class="ep-signin-features" aria-label="In this portal">${page.features.map(([iconName, label]) =>
            `<li>${icon(iconName)}${escapeHtml(label)}</li>`).join("")}</ul>
        </section>
        <section class="ep-card ep-signin-card" aria-labelledby="portal-signin-heading">
          <h2 class="ep-section-label" id="portal-signin-heading">${icon("log-in")}<span>Sign In</span></h2>
          <form class="ep-form" data-form="login" data-role="${role}">
            <label><span>${escapeHtml(page.accountLabel)}</span><input type="email" name="account" placeholder="${escapeHtml(page.accountPlaceholder)}" autocomplete="${page.accountAutocomplete}" required></label>
            <div class="ep-field">
              <div class="ep-field-head"><label for="portal-signin-password">Password</label><a href="#${page.forgotRoute}">Forgot password?</a></div>
              <span class="password-input-wrap"><input id="portal-signin-password" type="password" name="password" data-password-input placeholder="Enter your password" autocomplete="current-password" required minlength="8"><button class="password-toggle" type="button" data-action="toggle-password" aria-label="Show password" aria-pressed="false">${icon("eye")}</button></span>
            </div>
            <label class="ep-check"><input type="checkbox" name="remember"><span>Keep me signed in for 30 days<small>Leave unticked on a shared computer: you will be signed out when the browser closes.</small></span></label>
            <p class="form-feedback auth-feedback" role="status" aria-live="polite"></p>
            <button class="ep-button ep-button-primary ep-button-full" type="submit">Sign in ${icon("arrow")}</button>
          </form>
          ${epNotice(page.note[0], escapeHtml(page.note[1]), { tone: page.tone })}
        </section>
      </div>
      ${epSection("Need Help?", "help", `<div class="ep-grid ep-grid-3">${page.help.map(epActionCard).join("")}</div>`)}
    </main>
    ${renderPublicFooter(`${role}-login`)}
  </div>`;
}
