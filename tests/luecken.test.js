// Tests für Lückensätze (F18): js/app/check.js (isCloze, clozeFill, clozeChoices), js/shared/rules.js (clozeProblem, importCloze)
// und die Startlisten in docs/. Die Datenbankseite prüft supabase/tests/luecken.sql.
const test = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const fs = require("node:fs");
const path = require("node:path");

const ctx = vm.createContext({});
for (const f of ["js/shared/dates.js", "js/shared/rules.js", "js/app/synonyms.js", "js/app/check.js"])
  vm.runInContext(fs.readFileSync(path.join(__dirname, "..", f), "utf8"), ctx, { filename: f });
const C = vm.runInContext(`({ isCloze, clozeAnswer, clozeFill, clozeChoices, clozeProblem, importCloze, judge, isVerb })`, ctx);
const W = (id, unit, cloze, en) => ({ id, unit, cloze, en, de: "x" });

test("isCloze: braucht Lücke und Lösung", () => {
  assert.equal(C.isCloze(W("a", "1", "She ___ (go) to school.", "goes")), true);
  assert.equal(C.isCloze(W("a", "1", "She goes to school.", "goes")), false);
  assert.equal(C.isCloze(W("a", "1", "She ___ to school.", " ")), false);
  assert.equal(C.isCloze({ id: "a", en: "dog", de: "Hund" }), false);
});
test("clozeFill setzt die erste Lösung in die Lücke", () => {
  assert.equal(C.clozeFill(W("a", "1", "She ___ (go) to school.", "goes")), "She goes to school.");
  assert.equal(C.clozeFill(W("a", "1", "I ___ a book.", "have got / have")), "I have got a book.");
  assert.equal(C.clozeFill(W("a", "1", "one mouse, two ___", "mice")), "one mouse, two mice");
});
test("clozeChoices: richtige Lösung dabei, keine Dopplung, nie eine zweite richtige, gleiche Unit zuerst", () => {
  const w = W("1", "A", "She ___ (go) to school.", "goes");
  const others = [W("2", "A", "He ___ (play).", "plays"), W("3", "A", "It ___ (rain).", "rains"), W("4", "A", "She ___ (fly).", "flies"),
    W("5", "B", "one mouse, two ___", "mice"), W("6", "A", "He ___ (go) too.", "goes"), w];
  for (let k = 0; k < 30; k++) {
    const r = C.clozeChoices(w, others, 4, Math.random, true);
    assert.equal(r.right, "goes");
    assert.equal(r.list.length, 4);
    assert.equal(new Set(r.list).size, 4);
    assert.ok(r.list.includes("goes"));
    assert.ok(!r.list.includes("mice"), "andere Unit nur, wenn die eigene nicht reicht");
  }
});
test("clozeChoices: wenige Sätze geben weniger Antworten, aber die richtige ist immer dabei", () => {
  const w = W("1", "A", "She ___ (go).", "goes");
  assert.deepEqual(Array.from(C.clozeChoices(w, [], 4, () => 0.5).list), ["goes"]);
  const r = C.clozeChoices(w, [W("2", "B", "x ___", "mice")], 4, () => 0.5);
  assert.equal(r.list.length, 2);
});
test("clozeChoices: Alternativen zählen als richtig und kommen nicht als falsche Antwort vor", () => {
  const w = W("1", "A", "I ___ a car.", "have / have got");
  const others = [W("2", "A", "I ___ a bike.", "have"), W("3", "A", "He ___ a cat.", "has"), W("4", "A", "We ___ pets.", "have got")];
  const r = C.clozeChoices(w, others, 4, () => 0.2);
  assert.equal(r.list.filter(t => C.judge(t, w.en, true) === "ok").length, 1);
});
test("clozeProblem / importCloze", () => {
  assert.equal(C.clozeProblem(""), "");
  assert.equal(C.clozeProblem("She ___ to school."), "");
  assert.match(C.clozeProblem("She goes to school."), /Lücke/);
  assert.match(C.clozeProblem("___" + "a".repeat(200)), /zu lang/);
  assert.equal(C.importCloze(undefined, "alt ___"), "alt ___");
  assert.equal(C.importCloze("", "alt ___"), null);
  assert.equal(C.importCloze(" Neu ___ ", null), "Neu ___");
  assert.equal(C.importCloze("ohne Lücke", null), undefined);
});

/* ---------- Startlisten in docs/ ---------- */
const load = f => JSON.parse(fs.readFileSync(path.join(__dirname, "..", "docs", f), "utf8"));
test("Startliste Lückensätze: jeder Satz hat Lücke, Lösung, Übersetzung, Hinweis; je Unit genug verschiedene Lösungen", () => {
  const d = load("grammatik-luecken-entwurf.json"), byUnit = {};
  for (const w of d.words) {
    assert.equal(C.clozeProblem(w.cloze), "", w.cloze);
    assert.ok(w.cloze.includes("___") && w.en && w.de && w.hint, w.cloze);
    (byUnit[w.unit] = byUnit[w.unit] || new Set()).add(w.en);
  }
  for (const [u, set] of Object.entries(byUnit)) assert.ok(set.size >= 4, "Unit " + u + " hat zu wenige verschiedene Lösungen");
});
test("Startliste Verben: beide Formen, Längen, keine doppelten Verben", () => {
  const d = load("unregelmaessige-verben-entwurf.json"), seen = new Set();
  for (const w of d.words) {
    assert.equal(C.isVerb(w), true, w.en);
    assert.ok(w.past.length <= 60 && w.participle.length <= 60);
    assert.ok(!seen.has(w.en), "doppelt: " + w.en); seen.add(w.en);
  }
});
