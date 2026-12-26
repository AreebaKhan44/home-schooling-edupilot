// Curriculum library: standard grade list, starting boards and subject lists,
// Sindh Textbook Board title matching, spreadsheet rows and AI replies.
// Everything here is plain data and checks, so it can be tested on its own.

const curriculumGrades = [
  ["playgroup", "Playgroup", "Early years"],
  ["nursery", "Nursery", "Early years"],
  ["kg", "KG", "Early years"],
  ...Array.from({ length: 12 }, (_, index) => [
    `class-${index + 1}`,
    `Class ${index + 1}`,
    index < 5 ? "Primary" : index < 8 ? "Middle" : index < 10 ? "Secondary" : "Higher secondary",
  ]),
].map(([code, label, stage], index) => ({ code, label, stage, sortOrder: index + 1 }));

const gradeCodes = new Set(curriculumGrades.map((grade) => grade.code));
const curriculumMediums = ["English", "Urdu", "Sindhi"];
const libraryStatuses = ["draft", "approved"];
const romanNumerals = ["i", "ii", "iii", "iv", "v", "vi", "vii", "viii", "ix", "x", "xi", "xii"];

function gradeLabel(code) {
  return curriculumGrades.find((grade) => grade.code === code)?.label || "";
}

function gradeRange(from, to) {
  const codes = curriculumGrades.map((grade) => grade.code);
  return codes.slice(codes.indexOf(from), codes.indexOf(to) + 1);
}

// Turns what people type ("Grade 5", "V", "5th", "ECCE / KACHI", "First year")
// into one standard grade code, or null when it can't be matched.
function normalizeGradeCode(value) {
  const text = String(value ?? "").toLowerCase().replace(/[._]/g, " ").replace(/\s+/g, " ").trim();
  if (!text) return null;
  if (gradeCodes.has(text)) return text;
  if (/^(play ?group|pg|pre ?nursery)$/.test(text)) return "playgroup";
  if (/^(nursery)$/.test(text)) return "nursery";
  if (/^(kg|k g|kindergarten|prep|ece|ecce|kachi|ecce ?\/ ?kachi|kg ?1|kg ?2)$/.test(text)) return "kg";
  if (/^(first year|1st year|hsc ?(part )?(i|1)|hssc ?-? ?(i|1)|fsc ?(part )?(i|1)|inter ?(part )?(i|1))$/.test(text)) return "class-11";
  if (/^(second year|2nd year|hsc ?(part )?(ii|2)|hssc ?-? ?(ii|2)|fsc ?(part )?(ii|2)|inter ?(part )?(ii|2))$/.test(text)) return "class-12";
  if (/^ssc ?-? ?(i|1)$/.test(text)) return "class-9";
  if (/^ssc ?-? ?(ii|2)$/.test(text)) return "class-10";
  let stripped = text;
  // "Grade Grade 5" and "Class 5th grade" both appear in typed data.
  for (let pass = 0; pass < 3; pass += 1) {
    stripped = stripped.replace(/^(class|grade|std|standard|year)\s*-?\s*/, "").replace(/\s*(class|grade)$/, "").trim();
  }
  const ordinal = stripped.match(/^(\d{1,2})(st|nd|rd|th)?$/);
  if (ordinal) {
    const number = Number(ordinal[1]);
    return number >= 1 && number <= 12 ? `class-${number}` : null;
  }
  const roman = romanNumerals.indexOf(stripped);
  return roman >= 0 ? `class-${roman + 1}` : null;
}

const scienceGroupsSindh = ["Science (Biology)", "Science (Computer)", "General"];
const federalSscGroups = ["Science (Biology)", "Science (Computer Science)", "Humanities"];
const federalHsscGroups = ["Pre-Medical", "Pre-Engineering", "Computer Science (ICS)", "Commerce (I.Com)", "Humanities"];
const biekGroups = ["Pre-Medical", "Pre-Engineering", "Science General", "Commerce", "Humanities"];

const seedBoards = [
  {
    slug: "sindh",
    name: "Sindh (STBB / BSEK)",
    shortName: "Sindh",
    region: "Sindh",
    description: "Sindh Textbook Board books from KG to Class 10. The Board of Secondary Education Karachi (BSEK) holds the Class 9–10 exams in Karachi.",
    officialUrl: "https://ebooks.stbb.edu.pk/",
    grades: gradeRange("kg", "class-10"),
    groups: { "class-9": scienceGroupsSindh, "class-10": scienceGroupsSindh },
  },
  {
    slug: "federal",
    name: "Federal (National Curriculum / FBISE)",
    shortName: "Federal",
    region: "Islamabad and federal schools",
    description: "National Curriculum of Pakistan from KG to Class 12. The Federal Board (FBISE) holds the SSC (Class 9–10) and HSSC (Class 11–12) exams.",
    officialUrl: "https://www.fbise.edu.pk/",
    grades: gradeRange("kg", "class-12"),
    groups: {
      "class-9": federalSscGroups, "class-10": federalSscGroups,
      "class-11": federalHsscGroups, "class-12": federalHsscGroups,
    },
  },
  {
    slug: "biek",
    name: "BIEK (Karachi Intermediate)",
    shortName: "BIEK",
    region: "Karachi",
    description: "Board of Intermediate Education Karachi: Class 11–12 (HSC) with Sindh Textbook Board books.",
    officialUrl: "https://www.biek.edu.pk/",
    grades: ["class-11", "class-12"],
    groups: { "class-11": biekGroups, "class-12": biekGroups },
  },
];

const both = (...names) => names;
// Starting subject lists, saved as drafts for a reviewer to check against the
// board's official scheme of studies. [name, groups] where no groups = everyone.
const seedSubjects = {
  federal: {
    kg: [["English"], ["Urdu"], ["Mathematics"]],
    ...Object.fromEntries(gradeRange("class-1", "class-3").map((code) => [code, [
      ["English"], ["Urdu"], ["Mathematics"], ["General Knowledge"], ["Islamiyat"], ["Religious Education"],
    ]])),
    ...Object.fromEntries(gradeRange("class-4", "class-5").map((code) => [code, [
      ["English"], ["Urdu"], ["Mathematics"], ["General Science"], ["Social Studies"], ["Islamiyat"], ["Religious Education"],
    ]])),
    ...Object.fromEntries(gradeRange("class-6", "class-8").map((code) => [code, [
      ["English"], ["Urdu"], ["Mathematics"], ["General Science"], ["History"], ["Geography"],
      ["Computer Science"], ["Islamiyat"], ["Religious Education"],
    ]])),
    ...Object.fromEntries(["class-9", "class-10"].map((code) => [code, [
      ["English"], ["Urdu"], [code === "class-9" ? "Islamiyat" : "Pakistan Studies"], ["Ethics"],
      ["Translation of the Holy Quran"],
      ["Mathematics", both("Science (Biology)", "Science (Computer Science)")],
      ["Physics", both("Science (Biology)", "Science (Computer Science)")],
      ["Chemistry", both("Science (Biology)", "Science (Computer Science)")],
      ["Biology", both("Science (Biology)")],
      ["Computer Science", both("Science (Computer Science)")],
      ["General Mathematics", both("Humanities")], ["General Science", both("Humanities")],
      ["Civics", both("Humanities")], ["Economics", both("Humanities")], ["Education", both("Humanities")],
    ]])),
    ...Object.fromEntries(["class-11", "class-12"].map((code) => [code, [
      ["English"], ["Urdu"], [code === "class-11" ? "Islamiyat" : "Pakistan Studies"], ["Ethics"],
      ["Translation of the Holy Quran"],
      ["Physics", both("Pre-Medical", "Pre-Engineering", "Computer Science (ICS)")],
      ["Chemistry", both("Pre-Medical", "Pre-Engineering")],
      ["Biology", both("Pre-Medical")],
      ["Mathematics", both("Pre-Engineering", "Computer Science (ICS)")],
      ["Computer Science", both("Computer Science (ICS)")],
      ["Principles of Accounting", both("Commerce (I.Com)")],
      ...(code === "class-11"
        ? [["Principles of Economics", both("Commerce (I.Com)")], ["Principles of Commerce", both("Commerce (I.Com)")],
          ["Business Mathematics", both("Commerce (I.Com)")]]
        : [["Business Statistics", both("Commerce (I.Com)")], ["Banking", both("Commerce (I.Com)")],
          ["Commercial Geography", both("Commerce (I.Com)")]]),
      ["Civics", both("Humanities")], ["Economics", both("Humanities", "Commerce (I.Com)")],
      ["Psychology", both("Humanities")], ["Sociology", both("Humanities")], ["Education", both("Humanities")],
    ]])),
  },
  biek: Object.fromEntries(["class-11", "class-12"].map((code) => [code, [
    ["English"], ["Urdu"], ["Sindhi"], [code === "class-11" ? "Islamiyat" : "Pakistan Studies"],
    ["Physics", both("Pre-Medical", "Pre-Engineering", "Science General")],
    ["Chemistry", both("Pre-Medical", "Pre-Engineering")],
    ["Biology", both("Pre-Medical")],
    ["Mathematics", both("Pre-Engineering", "Science General")],
    ["Computer Science", both("Science General")],
    ["Statistics", both("Science General")],
    ["Principles of Accounting", both("Commerce")],
    ...(code === "class-11"
      ? [["Principles of Commerce", both("Commerce")], ["Principles of Economics", both("Commerce")],
        ["Business Mathematics", both("Commerce")]]
      : [["Commercial Geography", both("Commerce")], ["Business Statistics", both("Commerce")],
        ["Banking", both("Commerce")]]),
    ["Economics", both("Humanities", "Science General")], ["Civics", both("Humanities")],
    ["Psychology", both("Humanities")], ["Sociology", both("Humanities")], ["Islamic History", both("Humanities")],
  ]])),
};

/* ---------- Sindh Textbook Board import ---------- */

const stbbSubjectRules = [
  [/computer\s*science/i, "Computer Science"],
  [/computer/i, "Computer Education"],
  [/pak(istan)?\s*studies|mutala/i, "Pakistan Studies"],
  [/biology/i, "Biology"],
  [/chemistry/i, "Chemistry"],
  [/physics/i, "Physics"],
  [/science/i, "General Science"],
  [/math|riazi/i, "Mathematics"],
  [/english/i, "English"],
  [/urdu/i, "Urdu"],
  [/sindhi/i, "Sindhi"],
  [/general\s*knowledge/i, "General Knowledge"],
  [/social\s*studies|mashrati|smajhi|samajhi/i, "Social Studies"],
  [/islamiyat|islamiat|ismaiyat/i, "Islamiyat"],
  [/mazhabi|religious/i, "Religious Education"],
  [/arabic/i, "Arabic"],
];

// Groups a science subject belongs to when the import creates it.
const stbbGroups = {
  sindh: {
    Biology: ["Science (Biology)"],
    "Computer Science": ["Science (Computer)"],
    Physics: ["Science (Biology)", "Science (Computer)"],
    Chemistry: ["Science (Biology)", "Science (Computer)"],
  },
  biek: {
    Biology: ["Pre-Medical"],
    Mathematics: ["Pre-Engineering", "Science General"],
    Physics: ["Pre-Medical", "Pre-Engineering", "Science General"],
    Chemistry: ["Pre-Medical", "Pre-Engineering"],
    "Computer Science": ["Science General"],
  },
};

function stbbSubjectFor(title) {
  return stbbSubjectRules.find(([pattern]) => pattern.test(title))?.[1] || null;
}

function normalizeMedium(value) {
  const text = String(value || "").trim().toLowerCase();
  return curriculumMediums.find((medium) => medium.toLowerCase() === text) || "";
}

// Converts the Sindh Textbook Board sync result into library rows.
function stbbLibraryItems(curricula) {
  const items = [];
  const unmatched = [];
  for (const entry of curricula || []) {
    const gradeCode = normalizeGradeCode(entry.grade);
    if (!gradeCode) {
      unmatched.push(`${entry.grade}: grade not recognised`);
      continue;
    }
    const board = ["class-11", "class-12"].includes(gradeCode) ? "biek" : "sindh";
    for (const subject of entry.subjects || []) {
      for (const book of subject.books || []) {
        const name = stbbSubjectFor(book.title);
        if (!name) {
          unmatched.push(`${book.title} (${entry.grade})`);
          continue;
        }
        items.push({
          board,
          gradeCode,
          subject: name,
          groups: stbbGroups[board]?.[name] || [],
          medium: normalizeMedium(book.medium),
          bookTitle: book.title,
          bookUrl: book.sourceUrl || "",
          sourceLabel: "Sindh Textbook Board eBooks portal",
        });
      }
    }
  }
  return { items, unmatched };
}

/* ---------- Spreadsheet import ---------- */

const spreadsheetColumns = [
  "board", "grade", "subject", "groups", "medium", "book_title", "book_url", "edition",
  "chapter_number", "chapter_title", "topic", "objective", "objective_code",
];

const spreadsheetExample = [
  ["sindh", "Class 5", "Mathematics", "", "English", "Math V", "https://ebooks.stbb.edu.pk/book.php?id=95", "", "1", "Numbers and Arithmetic Operations", "Place value", "Read and write numbers up to one billion", ""],
  ["federal", "Class 9", "Biology", "Science (Biology)", "English", "", "", "", "", "", "", "", ""],
];

function safeHttpsUrl(value) {
  const text = String(value || "").trim();
  if (!text) return "";
  if (text.length > 500) return null;
  try {
    const url = new URL(text);
    return url.protocol === "https:" && !url.username && !url.password ? url.toString() : null;
  } catch {
    return null;
  }
}

function cleanText(value, max) {
  const text = String(value ?? "").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "").replace(/\s+/g, " ").trim();
  return text.length > max ? null : text;
}

// rows: array of arrays, first row = headers. boards: [{slug,name,shortName}].
function normalizeSpreadsheetRows(rows, boards) {
  const errors = [];
  if (!Array.isArray(rows) || rows.length < 2) return { items: [], errors: [{ line: 1, message: "The file has no rows under the header." }] };
  if (rows.length > 3001) return { items: [], errors: [{ line: 1, message: "Up to 3,000 rows per file." }] };
  const headers = rows[0].map((header) => String(header || "").trim().toLowerCase().replace(/\s+/g, "_"));
  const unknown = headers.filter((header) => header && !spreadsheetColumns.includes(header));
  if (unknown.length) return { items: [], errors: [{ line: 1, message: `Unknown column: ${unknown.join(", ")}. Use the template's columns.` }] };
  for (const required of ["board", "grade", "subject"]) {
    if (!headers.includes(required)) return { items: [], errors: [{ line: 1, message: `The "${required}" column is missing.` }] };
  }
  const boardByKey = new Map();
  for (const board of boards) {
    for (const key of [board.slug, board.name, board.shortName]) if (key) boardByKey.set(key.toLowerCase(), board.slug);
  }
  const items = [];
  rows.slice(1).forEach((row, index) => {
    const line = index + 2;
    const value = (name) => (headers.includes(name) ? row[headers.indexOf(name)] : "");
    if (!row.some((cell) => String(cell || "").trim())) return;
    const fail = (message) => errors.push({ line, message });
    const board = boardByKey.get(String(value("board") || "").trim().toLowerCase());
    if (!board) return fail(`Board "${value("board")}" is not in the library.`);
    const gradeCode = normalizeGradeCode(value("grade"));
    if (!gradeCode) return fail(`Grade "${value("grade")}" is not recognised. Use KG or Class 1–12.`);
    const subject = cleanText(value("subject"), 120);
    if (!subject) return fail("Subject is required (up to 120 characters).");
    const groups = String(value("groups") || "").split(";").map((group) => cleanText(group, 80)).filter(Boolean);
    const mediumText = String(value("medium") || "").trim();
    const medium = normalizeMedium(mediumText);
    if (mediumText && !medium) return fail(`Medium "${mediumText}" must be English, Urdu or Sindhi.`);
    const bookTitle = cleanText(value("book_title"), 180);
    const bookUrl = safeHttpsUrl(value("book_url"));
    const edition = cleanText(value("edition"), 80);
    if (bookTitle === null || edition === null) return fail("Book title or edition is too long.");
    if (bookUrl === null) return fail("Book link must be a full https:// address.");
    const chapterTitle = cleanText(value("chapter_title"), 200);
    const chapterNumberText = String(value("chapter_number") || "").trim();
    const chapterNumber = chapterNumberText ? Number(chapterNumberText) : null;
    if (chapterTitle === null) return fail("Chapter title is too long (up to 200 characters).");
    if (chapterNumberText && (!Number.isInteger(chapterNumber) || chapterNumber < 1 || chapterNumber > 200)) return fail("Chapter number must be 1–200.");
    const topic = cleanText(value("topic"), 200);
    const objective = cleanText(value("objective"), 500);
    const objectiveCode = cleanText(value("objective_code"), 40);
    if (topic === null || objective === null || objectiveCode === null) return fail("Topic, objective or objective code is too long.");
    if ((chapterTitle || chapterNumber) && !bookTitle) return fail("Add the book title for a chapter.");
    if (chapterNumber && !chapterTitle) return fail("Add the chapter title.");
    if ((topic || objective) && !chapterTitle) return fail("Add the chapter for a topic or objective.");
    items.push({
      line, board, gradeCode, subject, groups, medium, bookTitle, bookUrl, edition,
      chapterNumber, chapterTitle, topic, objective, objectiveCode, sourceLabel: "Spreadsheet upload",
    });
  });
  return { items, errors };
}

/* ---------- AI replies ---------- */

function jsonFromAi(text) {
  const raw = String(text || "");
  const fenced = raw.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const body = (fenced ? fenced[1] : raw).trim();
  const start = body.search(/[[{]/);
  if (start < 0) return null;
  try {
    return JSON.parse(body.slice(start));
  } catch {
    const end = Math.max(body.lastIndexOf("]"), body.lastIndexOf("}"));
    try {
      return JSON.parse(body.slice(start, end + 1));
    } catch {
      return null;
    }
  }
}

// Expected: {"chapters":[{"number":1,"title":"...","topics":["..."]}]}
function parseAiChapters(text) {
  const data = jsonFromAi(text);
  const list = Array.isArray(data) ? data : data?.chapters;
  if (!Array.isArray(list)) return null;
  const chapters = [];
  for (const [index, item] of list.slice(0, 80).entries()) {
    // "Unit 1 Fractions" → "Fractions": the number has its own field.
    const raw = cleanText(item?.title, 200);
    const stripped = raw ? raw.replace(/^(?:unit|chapter|lesson|ch\.?|part)\s*[-–:.#]?\s*\d+\s*[-–:.)]*\s*/i, "") : raw;
    const title = stripped || raw;
    if (!title) continue;
    const number = Number.isInteger(Number(item?.number)) && Number(item.number) >= 1 && Number(item.number) <= 200 ? Number(item.number) : index + 1;
    const topics = Array.isArray(item?.topics)
      ? item.topics.map((topic) => cleanText(typeof topic === "string" ? topic : topic?.title, 200)).filter(Boolean).slice(0, 30)
      : [];
    chapters.push({ number, title, topics });
  }
  return chapters;
}

// Expected: {"objectives":[{"code":"M5-A1","text":"..."}]}
function parseAiObjectives(text) {
  const data = jsonFromAi(text);
  const list = Array.isArray(data) ? data : data?.objectives;
  if (!Array.isArray(list)) return null;
  return list.slice(0, 100).map((item) => ({
    code: cleanText(typeof item === "string" ? "" : item?.code, 40) || "",
    text: cleanText(typeof item === "string" ? item : item?.text, 500),
  })).filter((item) => item.text);
}

/* ---------- Phase 2: one choice of board, class and subjects ---------- */

// What families, teachers and older records call each board.
const boardCurricula = {
  sindh: "Sindh Curriculum",
  federal: "National Curriculum of Pakistan",
  biek: "Sindh Curriculum (Intermediate)",
};

// "BSEK (Karachi Board)", "Sindh Curriculum", "FBISE", "Single National
// Curriculum", "BIEK" → the library board's slug, or null.
function boardSlugFor(value) {
  const text = String(value ?? "").toLowerCase();
  if (!text.trim()) return null;
  if (/\bbiek\b|intermediate education karachi|karachi intermediate/.test(text)) return "biek";
  if (/\bfbise\b|federal|national curriculum|\bsnc\b|single national/.test(text)) return "federal";
  if (/\bbsek\b|\bstbb\b|sindh|karachi board|secondary education karachi/.test(text)) return "sindh";
  return null;
}

function nextGradeCode(code) {
  const index = curriculumGrades.findIndex((grade) => grade.code === code);
  return index >= 0 && index < curriculumGrades.length - 1 ? curriculumGrades[index + 1].code : null;
}

// "2026-27" → "2027-28"; "2026" → "2027"; anything else is left alone.
function nextAcademicYear(value) {
  const text = String(value ?? "").trim();
  const range = text.match(/^(\d{4})\s*[-/]\s*(\d{2}|\d{4})$/);
  if (range) {
    const start = Number(range[1]) + 1;
    const end = range[2].length === 2 ? String((Number(range[2]) + 1) % 100).padStart(2, "0") : String(Number(range[2]) + 1);
    return `${start}-${end}`;
  }
  return /^\d{4}$/.test(text) ? String(Number(text) + 1) : text;
}

// Grades and boards a teacher can choose: the library's, plus the ones the
// library doesn't hold yet.
const teacherExtraGrades = ["O Level", "A Level", "IGCSE", "University"];
const teacherExtraBoards = ["Cambridge (CAIE)", "Edexcel", "IB", "BISE Punjab", "BISE KPK"];

// A teacher's typed grade → the standard label ("Grade 5" → "Class 5",
// "Kindergarten" → "KG"); unknown values are kept as typed.
function standardGradeLabel(value) {
  const text = String(value ?? "").trim();
  const code = normalizeGradeCode(text);
  return code ? gradeLabel(code) : text;
}

function standardBoardName(value) {
  const text = String(value ?? "").trim();
  const slug = boardSlugFor(text);
  return slug ? seedBoards.find((board) => board.slug === slug)?.name || text : text;
}

const splitList = (value) => [...new Set((Array.isArray(value) ? value : String(value ?? "").split(/[,\n]/))
  .map((item) => String(item ?? "").replace(/\s+/g, " ").trim()).filter(Boolean))];

// Typed subject names → library subjects. "Maths", "Islamiat" and
// "Islamiyat" all find the same library subject.
const subjectAliases = new Map([
  ["maths", "mathematics"], ["math", "mathematics"], ["eng", "english"], ["comp", "computer"],
  ["computer studies", "computer science"], ["computers", "computer science"], ["isl", "islamiat"],
  ["islamiyat", "islamiat"], ["islamic studies", "islamiat"], ["pak studies", "pakistan studies"],
  ["social study", "social studies"], ["gen science", "general science"], ["g science", "general science"],
]);
function subjectKey(name) {
  const key = String(name || "").toLowerCase().replace(/&/g, "and").replace(/[^a-z0-9]+/g, " ").trim();
  return subjectAliases.get(key) || key;
}

// available: [{id,name}]. Returns { matched: ids[], pairs: [{name,id}], unmatched: names[] };
// a name whose subject is already matched is dropped.
function matchLibrarySubjects(names, available) {
  const matched = [];
  const pairs = [];
  const unmatched = [];
  for (const name of names) {
    const key = subjectKey(name);
    if (!key) continue;
    const subject = available.find((item) => subjectKey(item.name) === key)
      || available.find((item) => {
        const itemKey = subjectKey(item.name);
        return key.length >= 4 && itemKey.length >= 4 && (itemKey.startsWith(key) || key.startsWith(itemKey));
      });
    if (subject && !matched.includes(subject.id)) {
      matched.push(subject.id);
      pairs.push({ name, id: subject.id });
    } else if (!subject && !unmatched.some((item) => subjectKey(item) === key)) unmatched.push(name);
  }
  return { matched, pairs, unmatched };
}

// The library subjects a learner of this class and group can take.
const subjectsForGroup = (subjects, group) => (subjects || []).filter((subject) => !subject.groups?.length || subject.groups.includes(group || ""));

/*
 * A saved academic profile whose board and class are in the library: links its
 * typed subject names to library subjects. available: the class's approved
 * subjects [{id,name,groups}]. A linked subject keeps the family's name in
 * subjects (plans, goals and "who teaches it" use that name); subjects[i]
 * belongs to subjectIds[i]. Typed names that match nothing stay as
 * extraSubjects. Returns the changed profile, or null when nothing changes.
 */
function linkAcademicSubjects(academic, available) {
  if (!academic || typeof academic !== "object" || !academic.boardSlug || !academic.gradeCode) return null;
  const offered = subjectsForGroup(available, academic.group);
  const fromLibrary = academic.source === "library";
  const linkedIds = (fromLibrary && Array.isArray(academic.subjectIds) ? academic.subjectIds : []).map(String);
  const ownNames = Array.isArray(academic.subjects) ? academic.subjects : [];
  const linked = linkedIds.map((id, index) => ({ id, own: ownNames[index], library: (available || []).find((subject) => subject.id === id)?.name }));
  const typed = fromLibrary
    ? (Array.isArray(academic.extraSubjects) ? academic.extraSubjects : [])
    : (Array.isArray(academic.subjects) ? academic.subjects : splitList(academic.subjects));
  const taken = new Set(linked.flatMap((item) => [item.own, item.library]).filter(Boolean).map(subjectKey));
  const { matched, pairs, unmatched } = matchLibrarySubjects(
    typed.filter((name) => !taken.has(subjectKey(name))),
    offered.filter((subject) => !linkedIds.includes(subject.id)),
  );
  const extras = unmatched.map((name) => String(name).replace(/\s+/g, " ").trim()).filter(Boolean);
  if (!matched.length && extras.length === typed.length) return null;
  const ids = [...linkedIds, ...matched];
  const names = [...linked.map((item) => item.own || item.library || "Subject"), ...pairs.map((pair) => String(pair.name).replace(/\s+/g, " ").trim())];
  return {
    ...academic,
    subjects: [...names, ...extras],
    subjectIds: ids, extraSubjects: extras,
    medium: academic.medium || "English", group: academic.group || "",
    source: "library",
  };
}

// The parent links one typed subject to a library subject of the class by hand.
// Returns { academicProfile } or { error }.
function linkSubjectByHand(academic, name, subjectId, available) {
  if (!academic || typeof academic !== "object" || !academic.boardSlug || !academic.gradeCode) {
    return { error: "This child's board and class aren't in the library yet, so there's nothing to link to." };
  }
  const subject = subjectsForGroup(available, academic.group).find((item) => item.id === String(subjectId || ""));
  if (!subject) return { error: "Choose one of this class's library subjects." };
  const fromLibrary = academic.source === "library";
  const ownNames = Array.isArray(academic.subjects) ? academic.subjects.map(String) : splitList(academic.subjects);
  const ids = (fromLibrary && Array.isArray(academic.subjectIds) ? academic.subjectIds : []).map(String);
  const linkedNames = ids.map((id, index) => ownNames[index] || (available || []).find((item) => item.id === id)?.name || "Subject");
  const typed = fromLibrary ? (Array.isArray(academic.extraSubjects) ? academic.extraSubjects.map(String) : []) : ownNames;
  const wantedKey = String(name || "").replace(/\s+/g, " ").trim().toLowerCase();
  const wanted = typed.find((item) => item.replace(/\s+/g, " ").trim().toLowerCase() === wantedKey);
  if (!wantedKey || !wanted) return { error: "That subject isn't waiting to be linked. Refresh and try again." };
  const extras = typed.filter((item) => item !== wanted);
  if (!ids.includes(subject.id)) {
    ids.push(subject.id);
    linkedNames.push(wanted);
  }
  return {
    academicProfile: {
      ...academic,
      subjects: [...linkedNames, ...extras], subjectIds: ids, extraSubjects: extras,
      medium: academic.medium || "English", group: academic.group || "", source: "library",
    },
    subject,
  };
}

/*
 * Checks a learner's board / class / medium / group / subjects choice.
 * input: { board: slug | "other", grade, medium, group, subjectIds[], extraSubjects,
 *          academicYear, otherBoard, otherGrade, otherSubjects }
 * library (null when the board isn't offered): { board: {slug,name,shortName},
 *          grade: {code, groups[]}, subjects: [{id,name,groups[]}] } — approved subjects only.
 * Returns { academicProfile, request } or { error }. request lists what the
 * family typed that isn't in the library, for the Super Admin to review.
 */
function resolveLearnerCurriculum(input, library) {
  const value = input && typeof input === "object" && !Array.isArray(input) ? input : {};
  const academicYear = cleanText(value.academicYear, 20);
  if (academicYear === null) return { error: "The academic year is too long." };
  const medium = normalizeMedium(value.medium);
  if (!medium) return { error: "Choose the medium the learner studies in." };
  if (value.board === "other") {
    const board = cleanText(value.otherBoard, 120);
    const gradeText = cleanText(value.otherGrade, 40);
    const subjects = splitList(value.otherSubjects);
    if (!board || board.length < 2) return { error: "Type the board or curriculum the learner follows." };
    if (!gradeText) return { error: "Type the learner's class or level." };
    if (!subjects.length || subjects.length > 20 || subjects.some((item) => item.length > 80)) {
      return { error: "Type at least one subject (up to 20)." };
    }
    const gradeCode = normalizeGradeCode(gradeText);
    return {
      academicProfile: {
        board, curriculum: board, grade: gradeCode ? gradeLabel(gradeCode) : gradeText, academicYear, subjects,
        boardSlug: null, gradeCode, medium, group: "", subjectIds: [], extraSubjects: subjects,
        source: "parent-provided-unverified",
      },
      request: { board, grade: gradeCode ? gradeLabel(gradeCode) : gradeText, subjects },
    };
  }
  if (!library?.board) return { error: "Choose a board from the list, or Other." };
  if (!library.grade) return { error: `${library.board.shortName} doesn't offer that class here.` };
  const groups = library.grade.groups || [];
  const group = String(value.group ?? "").trim();
  if (groups.length && !groups.includes(group)) return { error: "Choose the learner's group." };
  if (!groups.length && group) return { error: "This class has no groups." };
  const available = (library.subjects || []).filter((subject) => !subject.groups?.length || subject.groups.includes(group));
  const ids = [...new Set((Array.isArray(value.subjectIds) ? value.subjectIds : []).map(String))];
  const chosen = ids.map((id) => available.find((subject) => subject.id === id));
  if (chosen.some((subject) => !subject)) return { error: "One of the subjects isn't offered for this class and group." };
  // Typed "not listed" names that are in fact library subjects get linked.
  const typed = matchLibrarySubjects(splitList(value.extraSubjects), available.filter((subject) => !ids.includes(subject.id)));
  chosen.push(...typed.matched.map((id) => available.find((subject) => subject.id === id)));
  const names = chosen.map((subject) => subject.name);
  const extras = typed.unmatched.filter((name) => !names.some((own) => subjectKey(own) === subjectKey(name)));
  if (extras.length > 10 || extras.some((item) => item.length > 80)) return { error: "Add up to 10 other subjects, each up to 80 characters." };
  if (!names.length && !extras.length) return { error: "Choose at least one subject." };
  const gradeName = gradeLabel(library.grade.code);
  return {
    academicProfile: {
      board: library.board.name,
      curriculum: boardCurricula[library.board.slug] || library.board.name,
      grade: gradeName,
      academicYear,
      subjects: [...names, ...extras],
      boardSlug: library.board.slug, gradeCode: library.grade.code, medium, group,
      subjectIds: chosen.map((subject) => subject.id), extraSubjects: extras,
      source: "library",
    },
    request: extras.length ? { board: library.board.name, grade: gradeName, subjects: extras } : null,
  };
}

// Older typed records → the standard names. Returns the changed academic
// profile, or null when nothing needs to change.
function standardizeAcademicProfile(academic, gradeLevel = "") {
  if (!academic || typeof academic !== "object") return null;
  const next = { ...academic };
  const gradeCode = academic.gradeCode || normalizeGradeCode(academic.grade || gradeLevel);
  if (gradeCode) {
    next.gradeCode = gradeCode;
    next.grade = gradeLabel(gradeCode);
  }
  const boardSlug = academic.boardSlug !== undefined ? academic.boardSlug : boardSlugFor(`${academic.board || ""} ${academic.curriculum || ""}`);
  if (boardSlug) {
    const board = seedBoards.find((item) => item.slug === boardSlug);
    next.boardSlug = boardSlug;
    if (board && academic.source !== "library") next.board = board.name;
  } else if (next.boardSlug === undefined) {
    next.boardSlug = null;
  }
  return JSON.stringify(next) === JSON.stringify(academic) ? null : next;
}

module.exports = {
  boardCurricula,
  boardSlugFor,
  nextGradeCode,
  nextAcademicYear,
  teacherExtraGrades,
  teacherExtraBoards,
  standardGradeLabel,
  standardBoardName,
  resolveLearnerCurriculum,
  standardizeAcademicProfile,
  subjectKey,
  matchLibrarySubjects,
  linkAcademicSubjects,
  linkSubjectByHand,
  curriculumGrades,
  curriculumMediums,
  libraryStatuses,
  gradeLabel,
  gradeRange,
  normalizeGradeCode,
  normalizeMedium,
  seedBoards,
  seedSubjects,
  stbbSubjectFor,
  stbbLibraryItems,
  spreadsheetColumns,
  spreadsheetExample,
  normalizeSpreadsheetRows,
  safeHttpsUrl,
  cleanText,
  parseAiChapters,
  parseAiObjectives,
  jsonFromAi,
};
