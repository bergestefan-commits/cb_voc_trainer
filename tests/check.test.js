// Tests für den Bedeutungsvergleich der Multiple-Choice-Ablenker (js/app/check.js, F22 Synonyme).
// Laufen ohne Browser:  node --test "tests/*.test.js"
const test = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const fs = require("node:fs");
const path = require("node:path");

const ctx = vm.createContext({});
for (const f of ["js/app/synonyms.js", "js/app/check.js"])
  vm.runInContext(fs.readFileSync(path.join(__dirname, "..", f), "utf8"), ctx, { filename: f });
const C = vm.runInContext(`({ SYNONYMS, meanings, senses, pickDistractors })`, ctx);

const overlap = (a, b) => { const s = new Set(C.senses(a)); return C.senses(b).some(m => s.has(m)); };
const W = (id, en, de) => ({ id, en, de });
const ids = list => Array.from(list, v => v.id).join(",");

/* ---------- senses: Synonyme gelten als gleiche Bedeutung ---------- */
test("groß / riesig gelten als gleich", () => {
  assert.equal(overlap("groß", "riesig"), true);
  assert.equal(overlap("riesig, gewaltig", "groß"), true);
});
test("Papa / Vater und Mama / die Mutter gelten als gleich (echte Wörter aus Unit 5)", () => {
  assert.equal(overlap("Papa", "Vater"), true);
  assert.equal(overlap("Mama", "die Mutter"), true);
  assert.equal(overlap("Opa", "der Großvater"), true);
});
test("Großschreibung, Artikel und Klammerzusatz stören nicht", () => {
  assert.equal(overlap("Bild (Zeichnung)", "das Foto"), true);
  assert.equal(overlap("Danke!", "vielen Dank"), true);
  assert.equal(overlap("Tschüss", "auf Wiedersehen"), true);
});
test("Synonyme innerhalb eines Satzes", () => {
  assert.equal(overlap("Inlineskaten ist toll.", "Inlineskaten ist super."), true);
  assert.equal(overlap("Der Park ist groß.", "Der Park ist riesig."), true);
});
test("einfache Endungen: große / riesige, Zahlen / Nummer", () => {
  assert.equal(overlap("ein großer Hund", "ein riesiger Hund"), true);
  assert.equal(overlap("Zahlen", "Nummer"), true);
  assert.equal(overlap("kleine", "winzig"), true);
});
test("Verschiedenes bleibt verschieden", () => {
  assert.equal(overlap("groß", "klein"), false);
  assert.equal(overlap("Vater", "Mutter"), false);
  assert.equal(overlap("Inlineskaten ist toll.", "Volleyball ist toll."), false);
  assert.equal(overlap("Hund", "Katze"), false);
  assert.equal(overlap("Super", "Supermarkt"), false);
});
test("bisherige Regel gilt weiter: gleiche Bedeutung mit anderem Zusatz", () => {
  assert.equal(overlap("die Küche", "Küche (Raum)"), true);
  assert.equal(overlap("Schrank, Küchenschrank", "Küchenschrank"), true);
});

/* ---------- Synonymliste ---------- */
test("kein Wort steht in zwei Synonymgruppen", () => {
  const seen = new Map();
  C.SYNONYMS.forEach((g, i) => g.forEach(x => C.meanings(x).forEach(m => {
    assert.ok(!seen.has(m) || seen.get(m) === i, `"${m}" steht in Gruppe ${seen.get(m)} und ${i}`);
    seen.set(m, i);
  })));
});
test("jede Synonymgruppe hat mindestens zwei Wörter und nur Kleinbuchstaben", () => {
  for (const g of C.SYNONYMS) {
    assert.ok(g.length >= 2, g.join(", "));
    for (const x of g) assert.equal(x, x.toLowerCase());
  }
});

/* ---------- pickDistractors ---------- */
test("Ablenker: kein Synonym des gesuchten Worts", () => {
  const w = W("big", "big", "groß");
  const list = [W("huge", "huge", "riesig"), W("dog", "dog", "Hund"), W("cat", "cat", "Katze"), W("small", "small", "klein")];
  assert.equal(ids(C.pickDistractors(w, [list], 3, true)), "dog,cat,small");
});
test("Ablenker: keine zwei Ablenker mit gleicher Bedeutung", () => {
  const w = W("dog", "dog", "Hund");
  const list = [W("dad", "dad", "Papa"), W("father", "father", "Vater"), W("cat", "cat", "Katze"), W("mum", "mum", "Mama")];
  assert.equal(ids(C.pickDistractors(w, [list], 3, true)), "dad,cat,mum");
});
test("Ablenker: bevorzugte Liste zuerst, höchstens n, nie das Wort selbst oder gleiches Fremdwort", () => {
  const w = W("a", "big / large", "groß");
  const unit = [w, W("b", "large", "weit"), W("c", "dog", "Hund")];
  const other = [W("d", "cat", "Katze"), W("e", "mouse", "Maus"), W("f", "rat", "Ratte")];
  assert.equal(ids(C.pickDistractors(w, [unit, other], 3, true)), "c,d,e");
});
