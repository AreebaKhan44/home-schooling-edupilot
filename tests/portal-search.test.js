const test = require("node:test");
const assert = require("node:assert/strict");
const { searchPatterns, matchesSearch, searchSql, sameSubject } = require("../search-text");
const { learnerContext, scoreTeacher } = require("../teacher-recommendation");
const { registerPortalSearchRoutes } = require("../portal-search");

const finds = (text, query) => matchesSearch(text, searchPatterns(query));

test("finds words in any order and common spellings", () => {
  const teacher = "Hina Shah Patient mathematics teacher Mathematics Class 5 Class 15 Sindh Board Karachi Gulshan";
  for (const query of ["karachi maths", "MATH hina", "grade 5", "5th gulshan", "class 5, sindh"]) assert.ok(finds(teacher, query), query);
  assert.equal(finds(teacher, "karachi physics"), false);
  assert.equal(finds("Class 15", "5"), false);
  assert.ok(finds("Islamiat notes", "islamiyat"));
  assert.ok(finds("کسور کو جمع کریں", "جمع کسور"));
});

test("search text cannot change the query pattern", () => {
  const params = [];
  const sql = searchSql("p.title", searchPatterns("a%' OR (1=1) .*"), params);
  assert.equal(sql.includes("OR"), false);
  assert.deepEqual(params, ["a", "or", "(?<![0-9])1(?![0-9])", "(?<![0-9])1(?![0-9])"]);
  assert.deepEqual(searchPatterns(" .*% "), []);
});

test("matches subjects written in different ways", () => {
  for (const [a, b] of [["Science", "General Science"], ["Islamiat", "Islamiyat"], ["Maths", "Mathematics"], ["Computer", "Computer Science"]]) {
    assert.ok(sameSubject(a, b), `${a} = ${b}`);
  }
  for (const [a, b] of [["Physics", "General Science"], ["", ""], ["Urdu", "Sindhi"]]) assert.equal(sameSubject(a, b), false);
  const context = learnerContext({ academicProfile: { subjects: ["General Science", "Islamiat"] } });
  assert.deepEqual(scoreTeacher({ subjects: ["Science", "Islamiyat", "Art"] }, context).reasons, ["Teaches Science, Islamiyat"]);
});

async function call(user, q) {
  let handler;
  const queries = [];
  const pool = { query: async (sql, params) => {
    queries.push({ sql, params });
    if (sql.includes("family_links")) return { rows: [{ id: 5, name: "Ayaan", academic: { grade: "5" } }] };
    return { rows: [] };
  } };
  registerPortalSearchRoutes({ get: (_path, ...handlers) => { handler = handlers.at(-1); } }, { pool, authenticate: null, searchTeachers: async () => [] });
  let body;
  await handler({ user, query: { q } }, { set() {}, json: (value) => { body = value; } });
  return { body, queries };
}

test("a parent finds their child, and records are limited to their children", async () => {
  const { body, queries } = await call({ id: 1, tenant_id: 1, role: "parent" }, "ayaan");
  assert.deepEqual(body.groups, [{ kind: "learners", items: [{ id: 5, title: "Ayaan", detail: "Class 5" }] }]);
  assert.equal(queries.some(({ sql }) => sql.includes("u.email")), false);
  const lessons = queries.find(({ sql }) => sql.includes("lesson_plans"));
  assert.deepEqual(lessons.params.slice(0, 2), [1, [5]]);
});

test("one letter searches nothing", async () => {
  assert.deepEqual(await call({ id: 1, tenant_id: 1, role: "parent" }, "a"), { body: { groups: [] }, queries: [] });
});
