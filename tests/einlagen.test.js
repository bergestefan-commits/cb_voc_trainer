// F163: Einlagen in der gemischten Wiederholung (extrasInsert in js/shared/rules.js).
const test = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const fs = require("node:fs");
const path = require("node:path");

const ctx = vm.createContext({});
for (const f of ["js/shared/dates.js", "js/shared/rules.js"])
  vm.runInContext(fs.readFileSync(path.join(__dirname, "..", f), "utf8"), ctx, { filename: f });
const R = vm.runInContext("({ extrasInsert, EXTRA_MAX, EXTRA_MIN_ROUND })", ctx);
const word = i => ({ id: "w" + i, en: "word" + i, de: "wort" + i, example: "This is my word " + i + ".", example_de: "Das ist mein Wort " + i + "." });
const roundOf = n => Array.from({ length: n }, (_, i) => ({ w: word(i), dir: i % 2 ? "recall" : "recognize", rep: 0 }));
const opts = o => ({ dictate: true, recallBox: () => 2, senses: w => [w.de], rnd: () => 0.3, ...o });

test("kurze Runden bekommen keine Einlage", () => {
  const r = roundOf(4); assert.equal(R.extrasInsert(r, opts()), r);
});
test("20 Karten: höchstens drei Einlagen, Reihenfolge der übrigen bleibt", () => {
  const r = roundOf(20), out = R.extrasInsert(r, opts());
  const ex = out.filter(c => c.extra);
  assert.ok(ex.length >= 1 && ex.length <= R.EXTRA_MAX);
  assert.deepEqual(out.filter(c => !c.extra).map(c => c.w.id), r.map(c => c.w.id));
  assert.equal(out.length, 20 + ex.length);
  assert.ok(!out[0].extra && !out[out.length - 1].extra);
});
test("Einlagen nehmen nur Wörter aus der Runde, ohne Wiederholung", () => {
  const r = roundOf(20), ids = new Set(r.map(c => c.w.id)), out = R.extrasInsert(r, opts());
  const used = out.filter(c => c.extra).flatMap(c => (c.words || [c.w]).map(w => w.id));
  assert.ok(used.every(id => ids.has(id)));
  assert.equal(new Set(used).size, used.length);
});
test("ohne Sprachausgabe kein Diktat, ohne Satz kein Puzzle", () => {
  const r = roundOf(20).map(c => ({ ...c, w: { ...c.w, example_de: "" } }));
  const out = R.extrasInsert(r, opts({ dictate: false }));
  assert.ok(out.filter(c => c.extra).every(c => c.dir === "match"));
});
test("wenn nichts passt, bleibt die Runde unverändert", () => {
  const r = roundOf(5).map(c => ({ ...c, w: { ...c.w, example_de: "" } }));
  assert.equal(R.extrasInsert(r, opts({ dictate: false, senses: () => ["gleich"] })), r);   // keine Sätze, keine vier verschiedenen Bedeutungen
});
test("Einlagen wechseln die Art", () => {
  const out = R.extrasInsert(roundOf(20), opts());
  const kinds = out.filter(c => c.extra).map(c => c.dir);
  assert.equal(new Set(kinds).size, kinds.length);
});
