const test = require("node:test");
const assert = require("node:assert/strict");
const {
  normalizeTeacherPublicProfile,
  teacherProfileCompleteness,
  experienceYears,
} = require("../teacher-profile-validation");

const complete = {
  headline: "Maths and Physics teacher for O/A Level",
  bio: "I have taught mathematics and physics for eight years in Karachi schools and online.",
  city: "Karachi",
  subjects: "Mathematics, Physics, mathematics",
  grades: ["O Level", "A Level"],
  languages: ["English", "Urdu"],
  modes: ["online", "home"],
  education: [{ degree: "MSc", field: "Mathematics", institution: "University of Karachi", year: "2015" }],
};

test("saves a complete profile and removes duplicate list items", () => {
  const { profile, error } = normalizeTeacherPublicProfile(complete);
  assert.equal(error, undefined);
  assert.deepEqual(profile.subjects, ["Mathematics", "Physics"]);
  assert.equal(profile.rateCurrency, "PKR");
  assert.equal(profile.showRate, true);
  assert.equal(teacherProfileCompleteness(profile).canPublish, true);
});

test("everything is optional to save, but an empty profile cannot be published", () => {
  const { profile } = normalizeTeacherPublicProfile({});
  const completeness = teacherProfileCompleteness(profile);
  assert.equal(completeness.canPublish, false);
  assert.equal(completeness.percent, 0);
});

test("an online-only teacher does not need a city to publish", () => {
  const { profile } = normalizeTeacherPublicProfile({ ...complete, city: "", modes: ["online"] });
  assert.equal(teacherProfileCompleteness(profile).items.find((item) => item.key === "location").done, true);
  const home = normalizeTeacherPublicProfile({ ...complete, city: "", modes: ["home"] }).profile;
  assert.equal(teacherProfileCompleteness(home).canPublish, false);
});

test("rejects bad values", () => {
  assert.ok(normalizeTeacherPublicProfile({ modes: ["school"] }).error);
  assert.ok(normalizeTeacherPublicProfile({ portfolioUrl: "http://example.com" }).error);
  assert.ok(normalizeTeacherPublicProfile({ portfolioUrl: "javascript:alert(1)" }).error);
  assert.ok(normalizeTeacherPublicProfile({ hourlyRate: "-5" }).error);
  assert.ok(normalizeTeacherPublicProfile({ rateCurrency: "XYZ" }).error);
  assert.ok(normalizeTeacherPublicProfile({ availability: [{ day: "mon", from: "10:00", to: "09:00" }] }).error);
  assert.ok(normalizeTeacherPublicProfile({ experience: [{ role: "Teacher", from: "2020-05", to: "2019-01" }] }).error);
  assert.ok(normalizeTeacherPublicProfile({ education: [{ year: "20x5" }] }).error);
  assert.ok(normalizeTeacherPublicProfile({ headline: "x".repeat(121) }).error);
  assert.ok(normalizeTeacherPublicProfile([]).error);
});

test("drops empty repeated rows and keeps https links", () => {
  const { profile } = normalizeTeacherPublicProfile({
    education: [{ degree: "", institution: "", field: "", year: "" }],
    portfolioUrl: "https://example.com/me",
    availability: [{ day: "sat", from: "09:00", to: "12:00" }],
  });
  assert.deepEqual(profile.education, []);
  assert.equal(profile.portfolioUrl, "https://example.com/me");
  assert.equal(profile.availability.length, 1);
});

test("counts experience years, including a current role", () => {
  const today = new Date("2026-12-01T00:00:00Z");
  assert.equal(experienceYears([{ from: "2020-01", to: "2021-12" }, { from: "2023-01", current: true }], today), 6);
  assert.equal(experienceYears([], today), 0);
});
