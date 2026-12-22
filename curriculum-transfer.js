// Curriculum library export and import: moves the Super Admin's library
// (subjects, books, chapters, topics, objectives, Learn/Practice content and
// sample lesson plans) from one server to another as a single JSON file.
// Import only adds and updates; it never deletes anything on the server.
const crypto = require("crypto");
const { curriculumGrades, curriculumMediums, cleanText, safeHttpsUrl } = require("./curriculum-library");
const { isUuid, normalizeLearnContent, normalizePracticeContent, normalizeLessonPlan } = require("./curriculum-learning");

const libraryFileFormat = "edupilot-curriculum-library";
const libraryFileVersion = 1;
const transferKinds = ["grades", "subjects", "books", "chapters", "topics", "objectives", "content", "samplePlans"];
const maxItems = 200000;
const maxProblems = 50;

const gradeCodes = new Set(curriculumGrades.map((grade) => grade.code));
const statuses = ["draft", "approved"];
const contentSources = ["ai", "teacher", "manual"];
const list = (value) => (Array.isArray(value) ? value : []);

// JSON with sorted keys and dates as ISO text, so a saved row and a file row compare equal.
function stable(value) {
  if (value instanceof Date) return JSON.stringify(value.toISOString());
  if (Array.isArray(value)) return `[${value.map(stable).join(",")}]`;
  if (value && typeof value === "object") return `{${Object.keys(value).sort().filter((key) => value[key] !== undefined).map((key) => `${JSON.stringify(key)}:${stable(value[key])}`).join(",")}}`;
  return JSON.stringify(value ?? null);
}

/* ---------- Export ---------- */

async function buildLibraryExport(db) {
  const query = async (sql) => (await db.query(sql)).rows;
  const [grades, subjects, books, chapters, topics, objectives, content, plans] = await Promise.all([
    query(`SELECT b.slug,g.grade_code,g.groups FROM curriculum_board_grades g JOIN curriculum_boards b ON b.id=g.board_id ORDER BY b.sort_order,b.slug,g.grade_code`),
    query(`SELECT s.id,b.slug board,s.grade_code,s.name,s.groups,s.sort_order,s.status,s.source FROM curriculum_subjects s JOIN curriculum_boards b ON b.id=s.board_id ORDER BY b.sort_order,s.grade_code,s.sort_order,s.name`),
    query("SELECT id,subject_id,medium,title,edition,official_url,source_label,status,source FROM curriculum_books ORDER BY subject_id,medium,title"),
    query("SELECT id,book_id,number,title,status,source FROM curriculum_chapters ORDER BY book_id,number,created_at"),
    query("SELECT id,chapter_id,number,title,status,source FROM curriculum_topics ORDER BY chapter_id,number,created_at"),
    query("SELECT id,chapter_id,topic_id,code,text,status,source FROM curriculum_objectives ORDER BY chapter_id,created_at"),
    query(`SELECT id,chapter_id,kind,status,content,source,review_note,reviewed_at FROM chapter_content
           WHERE kind IN ('learn','practice') AND status IN ('draft','approved') ORDER BY chapter_id,kind,created_at`),
    query(`SELECT id,title,lesson_type,duration_minutes,chapter_id,topic_id,subject_name,objective_ids,details,private_notes,check_content_id,ai_drafted
           FROM lesson_plans WHERE is_sample ORDER BY created_at`),
  ]);
  const boards = [];
  for (const row of grades) {
    let board = boards.find((item) => item.slug === row.slug);
    if (!board) boards.push(board = { slug: row.slug, grades: [] });
    board.grades.push({ code: row.grade_code, groups: row.groups });
  }
  const contentIds = new Set(content.map((row) => row.id));
  const file = {
    format: libraryFileFormat,
    version: libraryFileVersion,
    exportedAt: new Date().toISOString(),
    boards,
    subjects: subjects.map((row) => ({ id: row.id, board: row.board, grade: row.grade_code, name: row.name, groups: row.groups, sortOrder: row.sort_order, status: row.status, source: row.source })),
    books: books.map((row) => ({ id: row.id, subjectId: row.subject_id, medium: row.medium, title: row.title, edition: row.edition, officialUrl: row.official_url, sourceLabel: row.source_label, status: row.status, source: row.source })),
    chapters: chapters.map((row) => ({ id: row.id, bookId: row.book_id, number: row.number, title: row.title, status: row.status, source: row.source })),
    topics: topics.map((row) => ({ id: row.id, chapterId: row.chapter_id, number: row.number, title: row.title, status: row.status, source: row.source })),
    objectives: objectives.map((row) => ({ id: row.id, chapterId: row.chapter_id, topicId: row.topic_id, code: row.code, text: row.text, status: row.status, source: row.source })),
    content: content.map((row) => ({ id: row.id, chapterId: row.chapter_id, kind: row.kind, status: row.status, content: row.content, source: row.source, reviewNote: row.review_note, reviewedAt: row.reviewed_at })),
    samplePlans: plans.map((row) => ({
      id: row.id, title: row.title, lessonType: row.lesson_type, durationMinutes: row.duration_minutes, chapterId: row.chapter_id, topicId: row.topic_id,
      subjectName: row.subject_name, objectiveIds: row.objective_ids || [], details: row.details || {}, privateNotes: row.private_notes,
      checkContentId: contentIds.has(row.check_content_id) ? row.check_content_id : null, aiDrafted: row.ai_drafted,
    })),
  };
  file.counts = fileCounts(file);
  return file;
}

function fileCounts(library) {
  return {
    grades: library.boards.reduce((total, board) => total + board.grades.length, 0),
    ...Object.fromEntries(transferKinds.slice(1).map((kind) => [kind, library[kind].length])),
  };
}

/* ---------- Checking a file ---------- */

// Returns { library, problems }. Any problem means nothing is imported.
function checkLibraryFile(data) {
  const problems = [];
  let problemCount = 0;
  const fail = (where, message) => {
    if (problems.length < maxProblems) problems.push({ where, message });
    problemCount += 1;
  };
  const whole = (message) => ({ library: null, problems: [{ where: "File", message }], problemCount: 1 });
  if (!data || typeof data !== "object" || Array.isArray(data) || data.format !== libraryFileFormat) {
    return whole("This isn't a curriculum library file exported from EduPilot.");
  }
  if (data.version !== libraryFileVersion) {
    return whole("This file was made by a different version of EduPilot. Export it again from an up-to-date server.");
  }
  const total = ["boards", ...transferKinds.slice(1)].reduce((sum, kind) => sum + list(data[kind]).length, 0);
  if (total > maxItems) return whole(`The file has more than ${maxItems.toLocaleString("en")} items.`);

  const seen = new Set();
  const uniqueId = (id, where) => {
    if (!isUuid(id)) fail(where, "It has no valid id.");
    else if (seen.has(id)) fail(where, "Its id appears twice in the file.");
    else {
      seen.add(id);
      return true;
    }
    return false;
  };
  const status = (value, where) => {
    if (statuses.includes(value)) return value;
    fail(where, "Its status must be draft or approved.");
    return null;
  };
  const source = (value) => cleanText(value, 40) || "manual";
  const groups = (value, where) => {
    const items = list(value).map((item) => cleanText(item, 80));
    if (Array.isArray(value) && items.length <= 10 && items.every(Boolean)) return items;
    fail(where, "Its groups must be a list of up to 10 names.");
    return [];
  };
  const number = (value, where) => {
    if (Number.isInteger(value) && value >= 1 && value <= 200) return value;
    fail(where, "Its number must be 1 to 200.");
    return null;
  };

  const boards = [];
  const boardGrades = new Map();
  for (const [index, raw] of list(data.boards).entries()) {
    const where = `Board ${index + 1}`;
    const slug = cleanText(raw?.slug, 60);
    if (!slug) { fail(where, "It has no board name."); continue; }
    if (boardGrades.has(slug)) { fail(where, `Board "${slug}" appears twice.`); continue; }
    const codes = new Set();
    const grades = [];
    for (const grade of list(raw.grades)) {
      if (!gradeCodes.has(grade?.code) || codes.has(grade.code)) { fail(`${where} (${slug})`, `Grade "${grade?.code}" isn't a known grade or appears twice.`); continue; }
      codes.add(grade.code);
      grades.push({ code: grade.code, groups: groups(grade.groups, `${slug} ${grade.code}`) });
    }
    boardGrades.set(slug, codes);
    boards.push({ slug, grades });
  }

  const subjects = [];
  const subjectKeys = new Set();
  for (const [index, raw] of list(data.subjects).entries()) {
    const where = `Subject ${index + 1}${raw?.name ? ` (${String(raw.name).slice(0, 60)})` : ""}`;
    if (!uniqueId(raw?.id, where)) continue;
    const name = cleanText(raw.name, 120);
    if (!name) { fail(where, "Its name is missing or longer than 120 characters."); continue; }
    if (!boardGrades.get(raw.board)?.has(raw.grade)) { fail(where, "Its board and grade aren't in the file's board list."); continue; }
    const key = `${raw.board}|${raw.grade}|${name}`;
    if (subjectKeys.has(key)) { fail(where, "The same subject appears twice in this grade."); continue; }
    subjectKeys.add(key);
    const sortOrder = Number.isInteger(raw.sortOrder) ? raw.sortOrder : 0;
    subjects.push({ id: raw.id, board: raw.board, grade: raw.grade, name, groups: groups(raw.groups ?? [], where), sortOrder, status: status(raw.status, where), source: source(raw.source) });
  }
  const subjectIds = new Set(subjects.map((item) => item.id));

  const books = [];
  const bookKeys = new Set();
  for (const [index, raw] of list(data.books).entries()) {
    const where = `Book ${index + 1}${raw?.title ? ` (${String(raw.title).slice(0, 60)})` : ""}`;
    if (!uniqueId(raw?.id, where)) continue;
    if (!subjectIds.has(raw.subjectId)) { fail(where, "Its subject isn't in the file."); continue; }
    const title = cleanText(raw.title, 180);
    const medium = raw.medium === "" || raw.medium == null ? "" : curriculumMediums.includes(raw.medium) ? raw.medium : null;
    const officialUrl = safeHttpsUrl(raw.officialUrl);
    const edition = cleanText(raw.edition, 80);
    const sourceLabel = cleanText(raw.sourceLabel, 200);
    if (!title || medium === null || officialUrl === null || edition === null || sourceLabel === null) { fail(where, "Its title, medium, edition, link or source label isn't valid."); continue; }
    const key = `${raw.subjectId}|${medium}|${title}`;
    if (bookKeys.has(key)) { fail(where, "The same book appears twice under its subject."); continue; }
    bookKeys.add(key);
    books.push({ id: raw.id, subjectId: raw.subjectId, medium, title, edition, officialUrl, sourceLabel, status: status(raw.status, where), source: source(raw.source) });
  }
  const bookIds = new Set(books.map((item) => item.id));

  const chapters = [];
  for (const [index, raw] of list(data.chapters).entries()) {
    const where = `Chapter ${index + 1}${raw?.title ? ` (${String(raw.title).slice(0, 60)})` : ""}`;
    if (!uniqueId(raw?.id, where)) continue;
    if (!bookIds.has(raw.bookId)) { fail(where, "Its book isn't in the file."); continue; }
    const title = cleanText(raw.title, 200);
    if (!title) { fail(where, "Its title is missing or longer than 200 characters."); continue; }
    chapters.push({ id: raw.id, bookId: raw.bookId, number: number(raw.number, where), title, status: status(raw.status, where), source: source(raw.source) });
  }
  const chapterIds = new Set(chapters.map((item) => item.id));

  const topics = [];
  const topicChapter = new Map();
  for (const [index, raw] of list(data.topics).entries()) {
    const where = `Topic ${index + 1}${raw?.title ? ` (${String(raw.title).slice(0, 60)})` : ""}`;
    if (!uniqueId(raw?.id, where)) continue;
    if (!chapterIds.has(raw.chapterId)) { fail(where, "Its chapter isn't in the file."); continue; }
    const title = cleanText(raw.title, 200);
    if (!title) { fail(where, "Its title is missing or longer than 200 characters."); continue; }
    topicChapter.set(raw.id, raw.chapterId);
    topics.push({ id: raw.id, chapterId: raw.chapterId, number: number(raw.number, where), title, status: status(raw.status, where), source: source(raw.source) });
  }

  const objectives = [];
  for (const [index, raw] of list(data.objectives).entries()) {
    const where = `Objective ${index + 1}`;
    if (!uniqueId(raw?.id, where)) continue;
    if (!chapterIds.has(raw.chapterId)) { fail(where, "Its chapter isn't in the file."); continue; }
    if (raw.topicId != null && topicChapter.get(raw.topicId) !== raw.chapterId) { fail(where, "Its topic isn't in the same chapter in the file."); continue; }
    const text = cleanText(raw.text, 500);
    const code = cleanText(raw.code, 40);
    if (!text || code === null) { fail(where, "Its text is missing or too long."); continue; }
    objectives.push({ id: raw.id, chapterId: raw.chapterId, topicId: raw.topicId ?? null, code, text, status: status(raw.status, where), source: source(raw.source) });
  }
  const objectiveIds = objectives.map((item) => item.id);
  const objectiveIdSet = new Set(objectiveIds);

  const content = [];
  for (const [index, raw] of list(data.content).entries()) {
    const where = `Learn/Practice item ${index + 1}`;
    if (!uniqueId(raw?.id, where)) continue;
    if (!chapterIds.has(raw.chapterId)) { fail(where, "Its chapter isn't in the file."); continue; }
    if (!["learn", "practice"].includes(raw.kind)) { fail(where, "It must be Learn or Practice content."); continue; }
    const checked = raw.kind === "learn" ? normalizeLearnContent(raw.content) : normalizePracticeContent(raw.content, objectiveIds);
    if (checked.error) { fail(where, checked.error); continue; }
    const reviewNote = cleanText(raw.reviewNote, 1000);
    const reviewedAt = raw.reviewedAt ? new Date(raw.reviewedAt) : null;
    if (reviewNote === null || (reviewedAt && Number.isNaN(reviewedAt.getTime()))) { fail(where, "Its review note or review date isn't valid."); continue; }
    content.push({
      id: raw.id, chapterId: raw.chapterId, kind: raw.kind, status: status(raw.status, where), content: checked.content,
      source: contentSources.includes(raw.source) ? raw.source : "manual", reviewNote, reviewedAt: reviewedAt ? reviewedAt.toISOString() : null,
    });
  }
  const contentIds = new Set(content.map((item) => item.id));

  const samplePlans = [];
  for (const [index, raw] of list(data.samplePlans).entries()) {
    const where = `Sample plan ${index + 1}${raw?.title ? ` (${String(raw.title).slice(0, 60)})` : ""}`;
    if (!uniqueId(raw?.id, where)) continue;
    const details = raw.details && typeof raw.details === "object" ? raw.details : {};
    const checked = normalizeLessonPlan({
      ...details, title: raw.title, lessonType: raw.lessonType, durationMinutes: raw.durationMinutes, chapterId: raw.chapterId, topicId: raw.topicId,
      subjectName: raw.subjectName, objectiveIds: raw.objectiveIds, checkContentId: raw.checkContentId, privateNotes: raw.privateNotes,
      aiDrafted: raw.aiDrafted, scheduledAt: null, learnerIds: [], batchId: null, liveClassId: null,
    });
    if (checked.error) { fail(where, checked.error); continue; }
    const plan = checked.plan;
    if ((plan.chapterId && !chapterIds.has(plan.chapterId)) || (plan.topicId && !topicChapter.has(plan.topicId))
      || plan.objectiveIds.some((id) => !objectiveIdSet.has(id)) || (plan.checkContentId && !contentIds.has(plan.checkContentId))) {
      fail(where, "It refers to a chapter, topic, objective or quiz that isn't in the file.");
      continue;
    }
    samplePlans.push({
      id: raw.id, title: plan.title, lessonType: plan.lessonType, durationMinutes: plan.durationMinutes, chapterId: plan.chapterId, topicId: plan.topicId,
      subjectName: plan.subjectName || "", objectiveIds: plan.objectiveIds, checkContentId: plan.checkContentId, privateNotes: plan.privateNotes,
      aiDrafted: plan.aiDrafted,
      details: { customObjectives: plan.customObjectives, materials: plan.materials, steps: plan.steps, support: plan.support, homework: plan.homework, parentTip: plan.parentTip },
    });
  }

  return { library: problemCount ? null : { boards, subjects, books, chapters, topics, objectives, content, samplePlans }, problems, problemCount };
}

/* ---------- Applying a checked file ---------- */

// Matches each file item to a row already on this server, then adds or updates it.
// Run inside a transaction; roll back for a preview.
async function applyLibrary(db, library, { userId = null } = {}) {
  const counts = Object.fromEntries(transferKinds.map((kind) => [kind, { added: 0, updated: 0, unchanged: 0 }]));
  const rows = async (sql) => (await db.query(sql)).rows;

  const boardRows = await rows("SELECT id,slug FROM curriculum_boards");
  const boardIds = new Map(boardRows.map((row) => [row.slug, row.id]));
  const missingBoards = library.boards.map((board) => board.slug).filter((slug) => !boardIds.has(slug));
  if (missingBoards.length) {
    return { error: `This server doesn't have ${missingBoards.length === 1 ? "this board" : "these boards"} yet: ${missingBoards.join(", ")}. Update the app on this server first, then import again.` };
  }

  // Adds a row or updates the columns that differ. values: column → value.
  async function save(table, kind, row, id, values, { insertOnly = {}, updateOnly = {} } = {}) {
    if (!row) {
      const all = { id, ...values, ...insertOnly };
      const columns = Object.keys(all);
      await db.query(`INSERT INTO ${table}(${columns.join(",")}) VALUES (${columns.map((_, index) => `$${index + 1}`).join(",")})`, Object.values(all));
      counts[kind].added += 1;
      return id;
    }
    const changed = Object.keys(values).filter((column) => stable(row[column]) !== stable(values[column]));
    if (!changed.length) {
      counts[kind].unchanged += 1;
      return row.id;
    }
    const set = { ...Object.fromEntries(changed.map((column) => [column, values[column]])), ...updateOnly };
    const columns = Object.keys(set);
    await db.query(
      `UPDATE ${table} SET ${columns.map((column, index) => `${column}=$${index + 1}`).join(",")},updated_at=NOW() WHERE id=$${columns.length + 1}`,
      [...Object.values(set), row.id],
    );
    Object.assign(row, values);
    counts[kind].updated += 1;
    return row.id;
  }

  // Finds the server row for a file item from candidate lists in order of preference; each row is used once.
  // A new row keeps the file's id, so importing the same file again matches it by id.
  function matcher(existing) {
    const used = new Set();
    const byId = new Map(existing.map((row) => [row.id, row]));
    return {
      byId: (id) => (byId.has(id) ? [byId.get(id)] : []),
      find(...candidates) {
        const row = candidates.flat().find((item) => !used.has(item.id)) || null;
        if (row) used.add(row.id);
        return row;
      },
      newId: (id) => (byId.has(id) ? crypto.randomUUID() : id),
      notInFile: () => existing.filter((row) => !used.has(row.id)).length,
    };
  }
  const groupBy = (items, key) => {
    const map = new Map();
    for (const item of items) {
      const value = key(item);
      if (!map.has(value)) map.set(value, []);
      map.get(value).push(item);
    }
    return map;
  };
  const editor = { created_by: userId, updated_by: userId };

  // Grades
  const gradeRows = await rows("SELECT board_id,grade_code,groups FROM curriculum_board_grades");
  const gradeMap = new Map(gradeRows.map((row) => [`${row.board_id}|${row.grade_code}`, row]));
  const usedGrades = new Set();
  for (const board of library.boards) {
    for (const grade of board.grades) {
      const key = `${boardIds.get(board.slug)}|${grade.code}`;
      usedGrades.add(key);
      const row = gradeMap.get(key);
      if (!row) {
        await db.query("INSERT INTO curriculum_board_grades(board_id,grade_code,groups) VALUES ($1,$2,$3)", [boardIds.get(board.slug), grade.code, grade.groups]);
        counts.grades.added += 1;
      } else if (stable(row.groups) !== stable(grade.groups)) {
        await db.query("UPDATE curriculum_board_grades SET groups=$1,updated_at=NOW() WHERE board_id=$2 AND grade_code=$3", [grade.groups, row.board_id, row.grade_code]);
        counts.grades.updated += 1;
      } else {
        counts.grades.unchanged += 1;
      }
    }
  }

  // Subjects: by name in the grade first, because each server made its own starting subjects.
  const subjectRows = await rows("SELECT id,board_id,grade_code,name,groups,sort_order,status,source FROM curriculum_subjects");
  const subjects = matcher(subjectRows);
  const subjectKey = groupBy(subjectRows, (row) => `${row.board_id}|${row.grade_code}|${row.name}`);
  const subjectMap = new Map();
  for (const item of library.subjects) {
    const boardId = boardIds.get(item.board);
    const row = subjects.find(subjectKey.get(`${boardId}|${item.grade}|${item.name}`) || [], subjects.byId(item.id));
    const values = { board_id: boardId, grade_code: item.grade, name: item.name, groups: item.groups, sort_order: item.sortOrder, status: item.status, source: item.source };
    subjectMap.set(item.id, await save("curriculum_subjects", "subjects", row, subjects.newId(item.id), values, { insertOnly: editor, updateOnly: { updated_by: userId } }));
  }

  // Books: by medium and title under the subject, then by id.
  const bookRows = await rows("SELECT id,subject_id,medium,title,edition,official_url,source_label,status,source FROM curriculum_books");
  const books = matcher(bookRows);
  const bookKey = groupBy(bookRows, (row) => `${row.subject_id}|${row.medium}|${row.title}`);
  const bookMap = new Map();
  for (const item of library.books) {
    const subjectId = subjectMap.get(item.subjectId);
    const row = books.find(bookKey.get(`${subjectId}|${item.medium}|${item.title}`) || [], books.byId(item.id));
    const values = { subject_id: subjectId, medium: item.medium, title: item.title, edition: item.edition, official_url: item.officialUrl, source_label: item.sourceLabel, status: item.status, source: item.source };
    bookMap.set(item.id, await save("curriculum_books", "books", row, books.newId(item.id), values, { insertOnly: editor, updateOnly: { updated_by: userId } }));
  }

  // Chapters and topics: by id, then by number and title, then by number alone.
  async function numbered(table, kind, parentColumn, items, parentOf, parentMap) {
    const existing = await rows(`SELECT id,${parentColumn},number,title,status,source FROM ${table}`);
    const match = matcher(existing);
    const byNumber = groupBy(existing, (row) => `${row[parentColumn]}|${row.number}`);
    const map = new Map();
    for (const item of items) {
      const parentId = parentMap.get(parentOf(item));
      const same = byNumber.get(`${parentId}|${item.number}`) || [];
      const row = match.find(match.byId(item.id), same.filter((candidate) => candidate.title === item.title), same.length === 1 ? same : []);
      const values = { [parentColumn]: parentId, number: item.number, title: item.title, status: item.status, source: item.source };
      map.set(item.id, await save(table, kind, row, match.newId(item.id), values, { insertOnly: editor, updateOnly: { updated_by: userId } }));
    }
    return { map, notInFile: match.notInFile };
  }
  const chapterResult = await numbered("curriculum_chapters", "chapters", "book_id", library.chapters, (item) => item.bookId, bookMap);
  const topicResult = await numbered("curriculum_topics", "topics", "chapter_id", library.topics, (item) => item.chapterId, chapterResult.map);
  const chapterMap = chapterResult.map;
  const topicMap = topicResult.map;

  // Objectives: by id, then by code (or text when there's no code) in the chapter.
  const objectiveRows = await rows("SELECT id,chapter_id,topic_id,code,text,status,source FROM curriculum_objectives");
  const objectives = matcher(objectiveRows);
  const objectiveByCode = groupBy(objectiveRows.filter((row) => row.code), (row) => `${row.chapter_id}|${row.code}`);
  const objectiveByText = groupBy(objectiveRows, (row) => `${row.chapter_id}|${row.text}`);
  const objectiveMap = new Map();
  for (const item of library.objectives) {
    const chapterId = chapterMap.get(item.chapterId);
    const row = objectives.find(objectives.byId(item.id), item.code ? objectiveByCode.get(`${chapterId}|${item.code}`) || [] : objectiveByText.get(`${chapterId}|${item.text}`) || []);
    const values = { chapter_id: chapterId, topic_id: item.topicId ? topicMap.get(item.topicId) : null, code: item.code, text: item.text, status: item.status, source: item.source };
    objectiveMap.set(item.id, await save("curriculum_objectives", "objectives", row, objectives.newId(item.id), values, { insertOnly: editor, updateOnly: { updated_by: userId } }));
  }

  // Learn and Practice content: by id, then by identical content in the chapter.
  const contentRows = await rows(`SELECT id,chapter_id,kind,status,content,source,review_note,reviewed_at FROM chapter_content
                                  WHERE kind IN ('learn','practice') AND status IN ('draft','approved')`);
  const contents = matcher(contentRows);
  const contentKey = groupBy(contentRows, (row) => `${row.chapter_id}|${row.kind}|${stable(row.content)}`);
  const contentMap = new Map();
  for (const item of library.content) {
    const chapterId = chapterMap.get(item.chapterId);
    const body = item.kind === "practice"
      ? { questions: item.content.questions.map((question) => ({ ...question, objectiveId: question.objectiveId ? objectiveMap.get(question.objectiveId) : null })) }
      : item.content;
    const row = contents.find(contents.byId(item.id), contentKey.get(`${chapterId}|${item.kind}|${stable(body)}`) || []);
    const values = { chapter_id: chapterId, kind: item.kind, status: item.status, content: body, source: item.source, review_note: item.reviewNote, reviewed_at: item.reviewedAt ? new Date(item.reviewedAt) : null };
    contentMap.set(item.id, await save("chapter_content", "content", row, contents.newId(item.id), values));
  }

  // Sample lesson plans: by id, then by title in the same chapter.
  const planRows = await rows(`SELECT id,title,lesson_type,duration_minutes,chapter_id,topic_id,subject_name,objective_ids,details,private_notes,check_content_id,ai_drafted
                               FROM lesson_plans WHERE is_sample`);
  const plans = matcher(planRows);
  const planKey = groupBy(planRows, (row) => `${row.chapter_id}|${row.title}`);
  const takenPlanIds = new Set((await db.query("SELECT id FROM lesson_plans WHERE id=ANY($1::uuid[]) AND NOT is_sample", [library.samplePlans.map((plan) => plan.id)])).rows.map((row) => row.id));
  for (const item of library.samplePlans) {
    const chapterId = item.chapterId ? chapterMap.get(item.chapterId) : null;
    const row = plans.find(plans.byId(item.id), planKey.get(`${chapterId}|${item.title}`) || []);
    const values = {
      title: item.title, lesson_type: item.lessonType, duration_minutes: item.durationMinutes, chapter_id: chapterId,
      topic_id: item.topicId ? topicMap.get(item.topicId) : null, subject_name: item.subjectName,
      objective_ids: item.objectiveIds.map((id) => objectiveMap.get(id)), details: item.details, private_notes: item.privateNotes,
      check_content_id: item.checkContentId ? contentMap.get(item.checkContentId) : null, ai_drafted: item.aiDrafted,
    };
    const id = takenPlanIds.has(item.id) ? crypto.randomUUID() : plans.newId(item.id);
    await save("lesson_plans", "samplePlans", row, id, values, { insertOnly: { tenant_id: null, author_id: userId, author_role: "system", is_sample: true, status: "draft" } });
  }

  return {
    counts,
    notInFile: {
      grades: gradeRows.filter((row) => !usedGrades.has(`${row.board_id}|${row.grade_code}`)).length,
      subjects: subjects.notInFile(), books: books.notInFile(), chapters: chapterResult.notInFile(), topics: topicResult.notInFile(),
      objectives: objectives.notInFile(), content: contents.notInFile(), samplePlans: plans.notInFile(),
    },
  };
}

module.exports = { libraryFileFormat, libraryFileVersion, transferKinds, stable, buildLibraryExport, fileCounts, checkLibraryFile, applyLibrary };
