// Tests für die Formen unregelmäßiger Verben in js/shared/rules.js (F06): Eingabe in der Verwaltung und Import.
const test = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const fs = require("node:fs");
const path = require("node:path");

const ctx = vm.createContext({});
for (const f of ["js/shared/dates.js", "js/shared/rules.js"])
  vm.runInContext(fs.readFileSync(path.join(__dirname, "..", f), "utf8"), ctx, { filename: f });
const R = vm.runInContext(`({ parseForms, formsText, importForms, FORMS_MAX })`, ctx);
const same = (a, b) => assert.equal(JSON.stringify(a), JSON.stringify(b));

test("parseForms liest verschiedene Trennzeichen", () => {
  same(R.parseForms("went – gone"), { past: "went", participle: "gone" });
  same(R.parseForms("went - gone"), { past: "went", participle: "gone" });
  same(R.parseForms("went | gone"), { past: "went", participle: "gone" });
  same(R.parseForms("got – got / gotten"), { past: "got", participle: "got / gotten" });
});
test("parseForms: leer löscht, Unsinn wird abgelehnt", () => {
  assert.equal(R.parseForms("  "), null);
  assert.equal(R.parseForms("went"), undefined);
  assert.equal(R.parseForms("a – b – c"), undefined);
  assert.equal(R.parseForms("x – " + "y".repeat(R.FORMS_MAX + 1)), undefined);
});
test("formsText ist die Umkehrung", () => {
  assert.equal(R.formsText({ past: "went", participle: "gone" }), "went – gone");
  assert.equal(R.formsText({ past: null, participle: null }), "");
  same(R.parseForms(R.formsText({ past: "got", participle: "got / gotten" })), { past: "got", participle: "got / gotten" });
});
test("importForms: fehlt alles, bleibt der alte Wert; beide leer löscht; nur eine Form ist ein Fehler", () => {
  const old = { past: "went", participle: "gone" };
  same(R.importForms({ en: "go" }, old), old);
  assert.equal(R.importForms({ en: "go" }, null), null);
  assert.equal(R.importForms({ en: "go", past: "", participle: "" }, old), null);
  assert.equal(R.importForms({ en: "go", past: "went" }, old), undefined);
  same(R.importForms({ en: "go", past: " went ", participle: "gone" }, null), { past: "went", participle: "gone" });
});

// F158: Muster und Vorlesetext
const R2 = vm.runInContext(`({ verbPattern, verbPatternHint, verbSpeech, VERB_PATTERNS })`, ctx);
const LIST = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "docs/unregelmaessige-verben-entwurf.json"), "utf8")).words;
test("verbPattern erkennt die Familien", () => {
  const p = (a, b, c) => R2.verbPattern(a, b, c);
  assert.equal(p("cut", "cut", "cut"), "gleich");
  assert.equal(p("buy", "bought", "bought"), "ought");
  assert.equal(p("teach", "taught", "taught"), "ought");
  assert.equal(p("pay", "paid", "paid"), "abb");
  assert.equal(p("come", "came", "come"), "aba");
  assert.equal(p("sing", "sang", "sung"), "iau");
  assert.equal(p("write", "wrote", "written"), "en");
  assert.equal(p("go", "went", "gone"), "rest");
  assert.equal(p("do", "did", "done"), "rest");
  assert.equal(p("be", "was / were", "been"), "rest");
  assert.equal(p("learn", "learnt / learned", "learnt / learned"), "abb");
  assert.equal(p("go", "", ""), null);
});
test("jedes Verb der Liste hat ein Muster und die Units folgen den Mustern", () => {
  const byUnit = {};
  for (const w of LIST) { const id = R2.verbPattern(w.en, w.past, w.participle); assert.ok(id, w.en); (byUnit[w.unit] = byUnit[w.unit] || new Set()).add(id); }
  assert.equal(LIST.length, 63);
  assert.deepEqual([...byUnit["2"]], ["gleich"]);
  assert.deepEqual([...byUnit["3"]], ["ought"]);
  assert.deepEqual([...byUnit["8"]], ["en"]);
  assert.deepEqual([...byUnit["9"]], ["en"]);
});
test("Beispielsätze der Liste sind kurz genug und enthalten die Form", () => {
  for (const w of LIST) {
    const forms = (w.past + " / " + w.en).toLowerCase().split(" / ");
    assert.ok(forms.some(f => new RegExp("\\b" + f + "\\b").test(w.example.toLowerCase())) || w.en === "be", w.en + ": " + w.example);
    assert.ok(w.example.length <= 200 && w.example_de.length <= 200);
  }
});
test("verbPatternHint nimmt ein Verb derselben Familie als Beispiel", () => {
  const pool = [{ id: "a", en: "sing", past: "sang", participle: "sung" }, { id: "b", en: "drink", past: "drank", participle: "drunk" }];
  assert.equal(R2.verbPatternHint(pool[1], pool).example, "sing – sang – sung");
  assert.equal(R2.verbPatternHint(pool[1], [pool[1]]).example, "sing – sang – sung");   // kein anderes Verb im Set: festes Beispiel
  assert.equal(R2.verbPatternHint({ id: "z", en: "go" }, pool), null);
});
test("verbSpeech liest alle Formen", () => {
  assert.equal(R2.verbSpeech({ en: "begin", past: "began", participle: "begun" }), "begin, began, begun");
  assert.equal(R2.verbSpeech({ en: "be", past: "was / were", participle: "been" }), "be, was, were, been");
});

// F158: Formen als eigene Übung
const R3 = vm.runInContext(`({ formsDue, formsTyped, formsCardDir, rowDue, stepOf, isCheck, POINTS, FORMS_FROM, FORMS_TYPE_FROM, dayNum })`, ctx);
test("Formen sind dran, sobald die Grundform sitzt, danach nach dem normalen Termin", () => {
  const today = R3.dayNum(new Date("2026-12-31T10:00:00"));
  assert.equal(R3.formsDue(null, 2, today), false);
  assert.equal(R3.formsDue(null, R3.FORMS_FROM, today), true);
  const p = { box: 2, last_seen: new Date("2026-12-31T08:00:00").toISOString() };
  assert.equal(R3.formsDue(p, 6, today), false);   // heute schon geübt, Stufe 2 = 3 Tage Abstand
  assert.equal(R3.formsDue({ ...p, last_seen: new Date("2026-12-27T08:00:00").toISOString() }, 0, today), true);
});
test("neue Formen-Karten werden ausgewählt, ab Stufe 3 getippt", () => {
  assert.equal(R3.formsTyped(null), false);
  assert.equal(R3.formsTyped({ box: 2 }), false);
  assert.equal(R3.formsTyped({ box: R3.FORMS_TYPE_FROM }), true);
});
test("formsCardDir: die Grundform-Karte hat Vorrang, sonst passt die Formen-Karte zur Richtung", () => {
  assert.equal(R3.formsCardDir("recall", true, true, true, true), "recall");
  assert.equal(R3.formsCardDir("recall", false, true, true, true), "forms");
  assert.equal(R3.formsCardDir("recognize", false, true, true, false), "forms");
  assert.equal(R3.formsCardDir("recall", false, true, true, false), "recall");   // Auswahl-Karte kommt beim Erkennen, nicht beim Schreiben
  assert.equal(R3.formsCardDir("recognize", false, true, true, true), "recognize");
  assert.equal(R3.formsCardDir("recall", false, false, true, true), "recall");   // kein Verb
  assert.equal(R3.formsCardDir("recall", false, true, false, true), "recall");   // Formen nicht dran
});
test("Formen: Stufen wie beim Schreiben, Langzeit-Check, Punkte", () => {
  assert.equal(R3.stepOf("forms", { box: 3 }, "ok").box, 4);
  assert.equal(R3.stepOf("forms", { box: 3 }, "no").box, 1);
  assert.equal(R3.isCheck("forms", { box: 6 }), true);
  assert.equal(R3.rowDue("forms", { box: 6, checks: 0, last_seen: new Date("2026-01-01").toISOString() }, R3.dayNum(new Date("2026-12-31"))), true);
  assert.equal(R3.rowDue("recognize", { box: 6, last_seen: new Date("2026-01-01").toISOString() }, R3.dayNum(new Date("2026-12-31"))), false);
  assert.deepEqual({ ...R3.POINTS.forms }, { ok: 12, near: 6, no: 0 });
});
test("verbPatternHint zeigt nie das Verb selbst als Beispiel", () => {
  assert.equal(R2.verbPatternHint({ id: "x", en: "cut", past: "cut", participle: "cut" }, []).example, "");
});
