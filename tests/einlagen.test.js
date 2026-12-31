// F163: Einlagen in der gemischten Wiederholung (extrasInsert, extraResolve in js/shared/rules.js).
const test = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const fs = require("node:fs");
const path = require("node:path");

const ctx = vm.createContext({});
for (const f of ["js/shared/dates.js", "js/shared/rules.js"])
  vm.runInContext(fs.readFileSync(path.join(__dirname, "..", f), "utf8"), ctx, { filename: f });
const R = vm.runInContext("({ extrasInsert, extraResolve, EXTRA_MAX })", ctx);
const word = i => ({ id: "w" + i, en: "word" + i, de: "wort" + i, example: "This is my word " + i + ".", example_de: "Das ist mein Wort " + i + "." });
const roundOf = n => Array.from({ length: n }, (_, i) => ({ w: word(i), dir: i % 2 ? "recall" : "recognize", rep: 0 }));
const opts = o => ({ dictate: true, recallBox: () => 2, senses: w => [w.de], rnd: () => 0.3, ...o });
const pool = n => Array.from({ length: n }, (_, i) => word(100 + i));
const kinds = ["dictate", "puzzle", "match"];

test("kurze Runden bekommen keine Einlage", () => {
  const r = roundOf(4); assert.equal(R.extrasInsert(r, opts()), r);
});
test("20 Karten: höchstens drei Platzhalter, Reihenfolge der übrigen bleibt, nie am Rand", () => {
  const r = roundOf(20), out = R.extrasInsert(r, opts());
  const ex = out.filter(c => c.extra);
  assert.ok(ex.length >= 1 && ex.length <= R.EXTRA_MAX);
  assert.ok(ex.every(c => c.pending && c.kinds.length === 3));
  assert.deepEqual(out.filter(c => !c.extra).map(c => c.w.id), r.map(c => c.w.id));
  assert.ok(!out[0].extra && !out[out.length - 1].extra);
  assert.equal(new Set(ex.map(c => c.kinds[0])).size, ex.length);   // Arten wechseln
});
test("Einlage nimmt nur Wörter aus dem übergebenen Pool, ohne Wiederholung", () => {
  const p = pool(8), ids = new Set(p.map(w => w.id));
  for (const k of kinds) {
    const c = R.extraResolve({ extra: true, pending: true, kinds: [k, ...kinds.filter(x => x !== k)] }, p, new Set(), opts());
    assert.ok(c && c.extra);
    assert.ok((c.words || [c.w]).every(w => ids.has(w.id)));
  }
  const used = new Set(p.slice(1).map(w => w.id));
  const c = R.extraResolve({ extra: true, kinds: ["dictate"] }, p, used, opts());
  assert.equal(c.w.id, p[0].id);
});
test("leerer Pool oder lauter benutzte Wörter: keine Einlage", () => {
  assert.equal(R.extraResolve({ extra: true, kinds: kinds }, [], new Set(), opts()), null);
  const p = pool(5);
  assert.equal(R.extraResolve({ extra: true, kinds: kinds }, p, new Set(p.map(w => w.id)), opts()), null);
});
test("Art wechselt, wenn die erste nicht geht", () => {
  const p = pool(2);   // für Paare zu wenig
  const c = R.extraResolve({ extra: true, kinds: ["match", "puzzle", "dictate"] }, p, new Set(), opts());
  assert.equal(c.dir, "puzzle");
  const noPuzzle = p.map(w => ({ ...w, example_de: "" }));
  assert.equal(R.extraResolve({ extra: true, kinds: ["match", "puzzle", "dictate"] }, noPuzzle, new Set(), opts()).dir, "dictate");
  assert.equal(R.extraResolve({ extra: true, kinds: ["match", "puzzle", "dictate"] }, noPuzzle, new Set(), opts({ dictate: false })), null);
});
