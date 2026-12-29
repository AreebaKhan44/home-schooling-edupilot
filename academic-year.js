"use strict";

// Academic year (Parent portal → Teach → Academic year): checks for what parents save, and
// the calculations the timetable and attendance use. No database access here.
//
// A child's calendar is { years: [{ id, title, startDate, endDate, terms, holidays }], schoolDays }.
// Days off only count inside a saved year, so nothing changes for a child without one.
const { dayValue, daysBetween, addDaysTo, schoolDays: weekDays } = require("./home-teaching");

const MAX_YEAR_DAYS = 800;
const MAX_DATES = 200;
const MAX_TITLE = 120;
const dayNames = { mon: "Monday", tue: "Tuesday", wed: "Wednesday", thu: "Thursday", fri: "Friday", sat: "Saturday", sun: "Sunday" };

const clean = (value) => String(value ?? "").replace(/\s+/g, " ").trim();
const showDay = (day) => new Date(`${day}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const covers = (range, day) => day >= range.startDate && day <= range.endDate;
const overlaps = (a, b) => a.startDate <= b.endDate && b.startDate <= a.endDate;
const weekdayOf = (day) => weekDays[(new Date(`${day}T00:00:00Z`).getUTCDay() + 6) % 7];

// "2026–27" for a year that runs into the next one, "2026" otherwise.
function defaultTitle(startDate, endDate) {
  const first = startDate.slice(0, 4);
  return first === endDate.slice(0, 4) ? first : `${first}–${endDate.slice(2, 4)}`;
}

function normalizeYear(input) {
  const value = input && typeof input === "object" ? input : {};
  const startDate = dayValue(value.startDate);
  const endDate = dayValue(value.endDate);
  if (!startDate) return { error: "Choose the date the school year starts." };
  if (!endDate) return { error: "Choose the date the school year ends." };
  if (endDate <= startDate) return { error: "The school year must end after it starts." };
  if (daysBetween(startDate, endDate) > MAX_YEAR_DAYS) return { error: "A school year can be up to about two years long. Check the end date." };
  const title = clean(value.title) || defaultTitle(startDate, endDate);
  if (title.length > MAX_TITLE) return { error: `The name is too long. Use up to ${MAX_TITLE} characters.` };
  const out = { title, startDate, endDate };
  if (value.schoolDays !== undefined) {
    const days = new Set((Array.isArray(value.schoolDays) ? value.schoolDays : []).map(String));
    if ([...days].some((day) => !weekDays.includes(day))) return { error: "Choose the school days again." };
    out.schoolDays = weekDays.filter((day) => days.has(day));
  }
  return { value: out };
}

const kinds = { term: "Term", holiday: "Holiday" };

// A term, or a holiday or break, inside `year`. A holiday without an end date is one day.
function normalizeYearDate(input, year) {
  const value = input && typeof input === "object" ? input : {};
  const kind = String(value.kind || "");
  if (!kinds[kind]) return { error: "Choose a term or a holiday." };
  const word = kind === "term" ? "term" : "holiday";
  const startDate = dayValue(value.startDate);
  if (!startDate) return { error: `Choose the date the ${word} starts.` };
  const endDate = kind === "holiday" && !value.endDate ? startDate : dayValue(value.endDate);
  if (!endDate) return { error: `Choose the date the ${word} ends.` };
  if (endDate < startDate) return { error: `The ${word} ends before it starts. Check the dates.` };
  if (kind === "term" && daysBetween(startDate, endDate) < 6) return { error: "A term should be at least one week long." };
  if (startDate < year.startDate || endDate > year.endDate) {
    return { error: `The dates must be inside the school year, ${showDay(year.startDate)} to ${showDay(year.endDate)}.` };
  }
  const title = clean(value.title) || kinds[kind];
  if (title.length > MAX_TITLE) return { error: `The name is too long. Use up to ${MAX_TITLE} characters.` };
  return { value: { kind, title, startDate, endDate } };
}

// Two terms can't cover the same day. Returns the term in the way, or null.
const termClash = (terms, term, ignoreId = null) => terms.find((item) => item.id !== ignoreId && overlaps(item, term)) || null;

// Terms and holidays that would fall outside a year's new dates.
const outsideYear = (year, { startDate, endDate }) => [...year.terms, ...year.holidays]
  .filter((item) => item.startDate < startDate || item.endDate > endDate);

/* ---------- days off ---------- */

// { kind: "holiday" | "rest", title } when the day is off for this child, or null.
function dayOff(calendar, day) {
  const year = calendar.years.find((item) => covers(item, day));
  if (!year) return null;
  const holiday = year.holidays.find((item) => covers(item, day));
  if (holiday) return { kind: "holiday", title: holiday.title };
  if (calendar.schoolDays.length && !calendar.schoolDays.includes(weekdayOf(day))) return { kind: "rest", title: "Not a school day" };
  return null;
}

function daysOffBetween(calendar, start, end) {
  const days = [];
  for (let day = start; day <= end; day = addDaysTo(day, 1)) {
    const off = dayOff(calendar, day);
    if (off) days.push({ day, ...off });
  }
  return days;
}

/* ---------- where the child is in the year ---------- */

// School days in a year without holidays, split into done and left (today counts as left).
function yearProgress(calendar, year, today) {
  let done = 0;
  let left = 0;
  const own = { ...calendar, years: [year] };
  for (let day = year.startDate; day <= year.endDate; day = addDaysTo(day, 1)) {
    if (dayOff(own, day)) continue;
    if (day < today) done += 1;
    else left += 1;
  }
  return { total: done + left, done, left };
}

// The current or next item, with how many days away it is.
function nowOrNext(items, today) {
  const item = [...items].sort((a, b) => a.startDate.localeCompare(b.startDate)).find((entry) => entry.endDate >= today);
  if (!item) return null;
  const now = item.startDate <= today;
  return { title: item.title, startDate: item.startDate, endDate: item.endDate, now, inDays: now ? 0 : daysBetween(today, item.startDate) };
}

// What a child or teacher sees: the year, its term and the next holiday (now or coming up).
function calendarNow(calendar, today) {
  const year = calendar.years.find((item) => covers(item, today))
    || [...calendar.years].sort((a, b) => a.startDate.localeCompare(b.startDate)).find((item) => item.startDate > today);
  if (!year) return null;
  return { title: year.title, startDate: year.startDate, endDate: year.endDate, term: nowOrNext(year.terms, today), holiday: nowOrNext(year.holidays, today) };
}

module.exports = {
  MAX_DATES, dayNames, normalizeYear, normalizeYearDate, defaultTitle, termClash, outsideYear, overlaps, showDay,
  dayOff, daysOffBetween, yearProgress, nowOrNext, calendarNow, weekdayOf,
};
