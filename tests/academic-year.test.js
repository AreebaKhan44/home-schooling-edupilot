const test = require("node:test");
const assert = require("node:assert/strict");
const {
  normalizeYear, normalizeYearDate, defaultTitle, termClash, outsideYear, dayOff, daysOffBetween, yearProgress, nowOrNext, calendarNow, weekdayOf,
} = require("../academic-year");

const year = {
  id: "y1", title: "2026–27", startDate: "2026-08-03", endDate: "2027-05-31",
  terms: [{ id: "t1", title: "Term 1", startDate: "2026-08-03", endDate: "2026-12-18" }, { id: "t2", title: "Term 2", startDate: "2027-01-04", endDate: "2027-05-31" }],
  holidays: [{ id: "h1", title: "Winter break", startDate: "2026-12-21", endDate: "2027-01-01" }, { id: "h2", title: "Kashmir Day", startDate: "2027-02-05", endDate: "2027-02-05" }],
};
const weekdays = ["mon", "tue", "wed", "thu", "fri"];
const calendar = { years: [year], schoolDays: weekdays };

test("school year: dates are required, the name is optional, and errors say what to fix", () => {
  assert.deepEqual(normalizeYear({ startDate: "2026-08-03", endDate: "2027-05-31" }).value, { title: "2026–27", startDate: "2026-08-03", endDate: "2027-05-31" });
  assert.equal(defaultTitle("2026-01-05", "2026-11-30"), "2026");
  assert.deepEqual(normalizeYear({ startDate: "2026-08-03", endDate: "2027-05-31", schoolDays: ["fri", "mon", "mon"] }).value.schoolDays, ["mon", "fri"]);
  assert.match(normalizeYear({ endDate: "2027-05-31" }).error, /starts/);
  assert.match(normalizeYear({ startDate: "2026-08-03" }).error, /ends/);
  assert.match(normalizeYear({ startDate: "2026-08-03", endDate: "2026-08-03" }).error, /end after/);
  assert.match(normalizeYear({ startDate: "2026-02-30", endDate: "2027-05-31" }).error, /starts/);
  assert.match(normalizeYear({ startDate: "2026-08-03", endDate: "2030-05-31" }).error, /two years/);
  assert.match(normalizeYear({ startDate: "2026-08-03", endDate: "2027-05-31", schoolDays: ["funday"] }).error, /school days/);
});

test("terms and holidays stay inside the year; a holiday can be one day", () => {
  assert.deepEqual(normalizeYearDate({ kind: "holiday", startDate: "2027-03-23" }, year).value, { kind: "holiday", title: "Holiday", startDate: "2027-03-23", endDate: "2027-03-23" });
  assert.match(normalizeYearDate({ kind: "term", startDate: "2027-03-23" }, year).error, /term ends/);
  assert.match(normalizeYearDate({ kind: "term", startDate: "2027-03-23", endDate: "2027-03-25" }, year).error, /one week/);
  assert.match(normalizeYearDate({ kind: "holiday", startDate: "2027-03-23", endDate: "2027-03-20" }, year).error, /ends before/);
  assert.match(normalizeYearDate({ kind: "holiday", startDate: "2027-06-01" }, year).error, /3 Aug 2026 to 31 May 2027/);
  assert.match(normalizeYearDate({ kind: "party", startDate: "2027-03-23" }, year).error, /term or a holiday/);
});

test("terms can't overlap, and shortening a year finds what would fall outside", () => {
  assert.equal(termClash(year.terms, { startDate: "2026-12-18", endDate: "2027-01-02" }).title, "Term 1");
  assert.equal(termClash(year.terms, { startDate: "2026-12-19", endDate: "2027-01-03" }), null);
  assert.equal(termClash(year.terms, { startDate: "2026-08-03", endDate: "2026-12-10" }, "t1"), null);
  assert.deepEqual(outsideYear(year, { startDate: "2026-08-03", endDate: "2027-03-01" }).map((item) => item.title), ["Term 2"]);
  assert.deepEqual(outsideYear(year, year), []);
});

test("days off: holidays, days that aren't school days, and nothing outside a saved year", () => {
  assert.equal(weekdayOf("2026-12-29"), "tue");
  assert.deepEqual(dayOff(calendar, "2026-12-29"), { kind: "holiday", title: "Winter break" });
  assert.deepEqual(dayOff(calendar, "2026-12-26"), { kind: "holiday", title: "Winter break" }, "a holiday wins over a weekend");
  assert.deepEqual(dayOff(calendar, "2027-01-09"), { kind: "rest", title: "Not a school day" });
  assert.equal(dayOff(calendar, "2027-01-04"), null);
  assert.equal(dayOff(calendar, "2026-07-04"), null, "before the year starts");
  assert.equal(dayOff({ ...calendar, schoolDays: [] }, "2027-01-09"), null, "no school days chosen");
  assert.equal(dayOff({ years: [], schoolDays: weekdays }, "2027-01-09"), null, "no school year saved");
  assert.deepEqual(daysOffBetween(calendar, "2027-02-01", "2027-02-07").map((item) => [item.day, item.kind]), [["2027-02-05", "holiday"], ["2027-02-06", "rest"], ["2027-02-07", "rest"]]);
});

test("progress counts school days only", () => {
  const short = { id: "s", title: "Short", startDate: "2027-02-01", endDate: "2027-02-14", terms: [], holidays: [{ title: "Kashmir Day", startDate: "2027-02-05", endDate: "2027-02-05" }] };
  assert.deepEqual(yearProgress({ years: [short], schoolDays: weekdays }, short, "2027-02-04"), { total: 9, done: 3, left: 6 });
  assert.deepEqual(yearProgress({ years: [short], schoolDays: [] }, short, "2027-03-01"), { total: 13, done: 13, left: 0 });
});

test("the current or next term and holiday", () => {
  assert.deepEqual(nowOrNext(year.terms, "2026-12-29"), { title: "Term 2", startDate: "2027-01-04", endDate: "2027-05-31", now: false, inDays: 6 });
  const now = calendarNow(calendar, "2026-12-29");
  assert.equal(now.holiday.title, "Winter break");
  assert.equal(now.holiday.now, true);
  assert.equal(calendarNow(calendar, "2027-03-01").holiday, null);
  assert.equal(calendarNow(calendar, "2026-07-30").term.inDays, 4, "a year that hasn't started yet");
  assert.equal(calendarNow(calendar, "2027-08-01"), null);
});
