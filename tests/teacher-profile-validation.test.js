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

test("every field is optional: an empty profile saves and publishes with a 0 score", () => {
  const { profile, error } = normalizeTeacherPublicProfile({});
  assert.equal(error, undefined);
  const completeness = teacherProfileCompleteness(profile);
  assert.equal(completeness.canPublish, true);
  assert.equal(completeness.percent, 0);
});

test("the score rises as fields are filled in", () => {
  const score = (input) => teacherProfileCompleteness(normalizeTeacherPublicProfile(input).profile).percent;
  assert.ok(score({ headline: "Teacher" }) > 0);
  assert.ok(score({ headline: "Teacher", bio: "Short" }) > score({ headline: "Teacher" }));
  assert.ok(score(complete) > score({ headline: "Teacher", bio: "Short" }));
});

test("the city only counts towards the score for home or centre classes", () => {
  const { profile } = normalizeTeacherPublicProfile({ ...complete, city: "", modes: ["online"] });
  assert.equal(teacherProfileCompleteness(profile).items.find((item) => item.key === "location").done, true);
  const home = normalizeTeacherPublicProfile({ ...complete, city: "", modes: ["home"] }).profile;
  assert.equal(teacherProfileCompleteness(home).items.find((item) => item.key === "location").done, false);
});

test("no field has a length or count limit", () => {
  const many = Array.from({ length: 300 }, (_, index) => `Item ${index + 1}`);
  const long = "x".repeat(5000);
  const { profile, error } = normalizeTeacherPublicProfile({
    headline: long, bio: long, city: long, availabilityNote: long, hourlyRate: "5000000",
    subjects: many, grades: many, boards: many, languages: many, skills: many, achievements: many,
    education: many.map((degree) => ({ degree, year: "2018 to 2022" })),
    experience: many.map((role) => ({ role, description: long })),
    certifications: many.map((name) => ({ name })),
  });
  assert.equal(error, undefined);
  for (const key of ["headline", "bio", "city", "availabilityNote"]) assert.equal(profile[key].length, 5000);
  for (const key of ["subjects", "grades", "boards", "languages", "skills", "achievements", "education", "experience", "certifications"]) {
    assert.equal(profile[key].length, 300, key);
  }
  assert.equal(profile.education[0].year, "2018 to 2022");
});

test("a time slot left blank is skipped instead of blocking the save", () => {
  const { profile, error } = normalizeTeacherPublicProfile({ availability: [{ day: "mon", from: "", to: "" }] });
  assert.equal(error, undefined);
  assert.deepEqual(profile.availability, []);
});

test("rejects bad values", () => {
  assert.ok(normalizeTeacherPublicProfile({ modes: ["school"] }).error);
  assert.ok(normalizeTeacherPublicProfile({ portfolioUrl: "http://example.com" }).error);
  assert.ok(normalizeTeacherPublicProfile({ portfolioUrl: "javascript:alert(1)" }).error);
  assert.ok(normalizeTeacherPublicProfile({ hourlyRate: "-5" }).error);
  assert.ok(normalizeTeacherPublicProfile({ rateCurrency: "XYZ" }).error);
  assert.ok(normalizeTeacherPublicProfile({ availability: [{ day: "mon", from: "10:00", to: "09:00" }] }).error);
  assert.ok(normalizeTeacherPublicProfile({ experience: [{ role: "Teacher", from: "2020-05", to: "2019-01" }] }).error);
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
