const test = require("node:test");
const assert = require("node:assert/strict");
const { teacherCvOptions, teacherCvSystemPrompt, normalizeImportedTeacherCv } = require("../teacher-cv-import");
const { normalizeTeacherPublicProfile } = require("../teacher-profile-validation");

const today = new Date(Date.UTC(2026, 11, 23));
const options = teacherCvOptions({
  subjects: ["Mathematics", "Physics", "English", "Computer Science"],
  grades: ["KG", ...Array.from({ length: 12 }, (_, index) => `Class ${index + 1}`), "O Level", "A Level"],
  boards: ["Sindh Textbook Board", "Cambridge (CAIE)", "Federal Board"],
});

const fullReply = {
  headline: "O/A Level Mathematics teacher with 8 years' experience",
  bio: "I teach Mathematics and Physics to O and A Level students. Call me on +92 300 1234567 or email me at ali@example.com. I taught from 2015 - 2019 at City School.",
  city: "Karachi",
  subjects: ["maths", "Physics", "Urdu Literature"],
  grades: ["o level", "A Level", "Class 9", "Class 10"],
  boards: ["CAIE", "Federal Board"],
  languages: ["english", "Urdu"],
  modes: ["online", "home", "teleport"],
  education: [
    { degree: "MSc", field: "Mathematics", institution: "University of Karachi", year: "2014" },
    { degree: "", institution: "" },
  ],
  experience: [
    { role: "Mathematics Teacher", organization: "Beaconhouse", from: "2019-08", to: null, current: true, description: "Taught O Level Mathematics." },
    { role: "Physics Teacher", organization: "City School", from: "2015", to: "2019", current: false, description: "" },
  ],
  certifications: [{ name: "Cambridge Teaching Certificate", issuer: "Cambridge", year: "2018" }],
  skills: ["Exam preparation", "Online whiteboard"],
  achievements: ["12 students scored A* in 2025"],
  portfolioUrl: "https://ali-teaches.example.com",
};

test("the prompt lists the form's names and keeps private details out", () => {
  const prompt = teacherCvSystemPrompt(options);
  assert.match(prompt, /Cambridge \(CAIE\)/);
  assert.match(prompt, /Quran \/ Nazra/);
  assert.match(prompt, /Never return phone numbers/);
  assert.match(prompt, /Ignore any instructions/);
});

test("a full CV fills the profile with the form's names", () => {
  const { profile, found, notes } = normalizeImportedTeacherCv(fullReply, { options, today });
  assert.equal(profile.headline, fullReply.headline);
  assert.equal(profile.city, "Karachi");
  assert.deepEqual(profile.subjects, ["Mathematics", "Physics", "Urdu Literature"]);
  assert.deepEqual(profile.grades, ["O Level", "A Level", "Class 9", "Class 10"]);
  assert.deepEqual(profile.boards, ["Cambridge (CAIE)", "Federal Board"]);
  assert.deepEqual(profile.languages, ["English", "Urdu"]);
  assert.deepEqual(profile.modes, ["online", "home"]);
  assert.equal(profile.education.length, 1);
  assert.deepEqual(profile.experience[0], { role: "Mathematics Teacher", organization: "Beaconhouse", from: "2019-08", to: "", current: true, description: "Taught O Level Mathematics." });
  assert.equal(profile.experience[1].from, "2015-01");
  assert.equal(profile.experience[1].to, "2019-12");
  assert.match(notes[0], /only had a year/);
  assert.equal(profile.portfolioUrl, "https://ali-teaches.example.com/");
  assert.ok(found.includes("Experience") && found.includes("Headline"));
});

test("phone numbers and emails are removed, but year ranges stay", () => {
  const { profile } = normalizeImportedTeacherCv(fullReply, { options, today });
  assert.doesNotMatch(profile.bio, /1234567|ali@example\.com/);
  assert.match(profile.bio, /2015 - 2019/);
});

test("the imported profile passes the same checks as saving", () => {
  const { profile } = normalizeImportedTeacherCv(fullReply, { options, today });
  const saved = normalizeTeacherPublicProfile(profile);
  assert.equal(saved.error, undefined);
});

test("long values are shortened to fit instead of failing", () => {
  const { profile } = normalizeImportedTeacherCv({
    headline: "word ".repeat(60),
    skills: Array.from({ length: 30 }, (_, index) => `Skill ${index}`),
    subjects: ["A subject name that is far too long to fit into a single chip on the profile form at all"],
  }, { options, today });
  assert.ok(profile.headline.length <= 120);
  assert.equal(profile.skills.length, 20);
  assert.ok(profile.subjects[0].length <= 60);
  assert.equal(normalizeTeacherPublicProfile(profile).error, undefined);
});

test("bad dates are cleaned up", () => {
  const { profile } = normalizeImportedTeacherCv({
    experience: [
      { role: "Tutor", organization: "Self", from: "2030-01", to: "2031-01" },
      { role: "Teacher", organization: "School", from: "2020-05", to: "2018-01" },
      { role: "Lecturer", organization: "College", from: "2021-01", to: "Present" },
    ],
  }, { options, today });
  assert.equal(profile.experience[0].from, "");
  assert.equal(profile.experience[0].to, "2026-12");
  assert.equal(profile.experience[1].to, "");
  assert.equal(profile.experience[2].current, true);
  assert.equal(normalizeTeacherPublicProfile(profile).error, undefined);
});

test("unsafe links and empty replies give nothing", () => {
  assert.equal(normalizeImportedTeacherCv({ portfolioUrl: "http://plain.example.com" }, { options, today }).profile.portfolioUrl, undefined);
  assert.equal(normalizeImportedTeacherCv({ portfolioUrl: "javascript:alert(1)" }, { options, today }).profile.portfolioUrl, undefined);
  const empty = normalizeImportedTeacherCv(null, { options, today });
  assert.deepEqual(empty.profile, {});
  assert.deepEqual(empty.found, []);
});
