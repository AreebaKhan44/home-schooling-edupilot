// Word-by-word search shared by every search box on the server. Pure functions.
//
// "Karachi maths" finds a mathematics teacher in Karachi: each word must appear
// somewhere, in any order, and common spellings count as the same word.

const { subjectKey } = require("./curriculum-library");

const spellings = [
  ["math", "maths", "mathematics"],
  ["islamiat", "islamiyat", "islamiyaat"],
  ["class", "grade"],
  ["pak", "pakistan"],
  ["exam", "exams"],
];
const maxWords = 8;

// Patterns that mean the same in PostgreSQL (~*) and JavaScript: only letters,
// digits, | and lookarounds. A number matches whole ("5" does not find "15").
function searchPatterns(query) {
  const words = String(query ?? "").normalize("NFC").toLowerCase().slice(0, 100)
    .split(/[^\p{L}\p{M}\p{N}]+/u).filter(Boolean).slice(0, maxWords);
  return words.map((word) => {
    const number = word.match(/^(\d+)(?:st|nd|rd|th)?$/)?.[1];
    if (number) return `(?<![0-9])${number}(?![0-9])`;
    const same = spellings.find((group) => group.includes(word));
    return same ? `(?:${same.join("|")})` : word;
  });
}

const matchesSearch = (text, patterns) => patterns.every((pattern) => new RegExp(pattern, "iu").test(String(text ?? "").normalize("NFC")));

// SQL that is true when `text` has every word; adds its values to `params`.
function searchSql(text, patterns, params) {
  if (!patterns.length) return "TRUE";
  return `(${patterns.map((pattern) => {
    params.push(pattern);
    return `${text} ~* $${params.length}::text`;
  }).join(" AND ")})`;
}

// Names schools use for one subject at different levels.
const sameAs = new Map([
  ["science", "general science"], ["general mathematics", "mathematics"], ["computer", "computer science"],
  ["coding", "computer science"], ["islamiyaat", "islamiat"], ["islamic study", "islamiat"],
  ["pakistan study", "pakistan studies"], ["pak study", "pakistan studies"], ["english language", "english"],
]);
function subjectGroup(name) {
  const key = subjectKey(name);
  return sameAs.get(key) || key;
}
const sameSubject = (a, b) => Boolean(subjectGroup(a)) && subjectGroup(a) === subjectGroup(b);

module.exports = { searchPatterns, matchesSearch, searchSql, subjectGroup, sameSubject };
