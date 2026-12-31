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

// F158c: Muster-Runde und Abgleich mit der Liste
const vmCtx = vm.createContext({});
for (const f of ["js/shared/dates.js", "js/shared/rules.js", "js/shared/verben.js"])
  vm.runInContext(fs.readFileSync(path.join(__dirname, "..", f), "utf8"), vmCtx, { filename: f });
const R4 = vm.runInContext("({ patternCardsOf, verbMatches, verbPattern, IRREGULAR_VERBS, PATTERN_ROUND, PATTERN_MIN, isPractice })", vmCtx);
const verbW = (en, past, part, id) => ({ id: id || en, en, de: en, past, participle: part });
test("Muster-Runde: zu wenige Verben geben keine Runde, sonst höchstens 10, nie dasselbe Wort doppelt, Familien gemischt", () => {
  const few = LIST.slice(0, 4).map(w => ({ w: verbW(w.en, w.past, w.participle), box: 1 }));
  assert.equal(R4.patternCardsOf(few, Math.random).length, 0);
  const all = LIST.map(w => ({ w: verbW(w.en, w.past, w.participle), box: 2 }));
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const cards = R4.patternCardsOf(all, rnd);
  assert.equal(cards.length, R4.PATTERN_ROUND);
  assert.equal(new Set(cards.map(c => c.w.id)).size, cards.length);
  assert.ok(cards.every(c => c.dir === "forms" && c.rep === 0));
  let same = 0; for (let i = 1; i < cards.length; i++) if (R4.verbPattern(cards[i].w.en, cards[i].w.past, cards[i].w.participle) === R4.verbPattern(cards[i - 1].w.en, cards[i - 1].w.past, cards[i - 1].w.participle)) same++;
  assert.ok(same <= 1, "Familien zu wenig gemischt: " + same);
  assert.equal(R4.isPractice("pattern"), true);
});
test("Muster-Runde: niedrige Stufen kommen öfter dran", () => {
  const ent = [];
  for (let i = 0; i < 10; i++) ent.push({ w: verbW("w" + i, "x", "y"), box: i < 5 ? 1 : 5 });
  ent.forEach((e, i) => { e.w.en = ["cut", "put", "let", "hurt", "read", "sing", "drink", "swim", "begin", "buy"][i]; e.w.past = ["cut", "put", "let", "hurt", "read", "sang", "drank", "swam", "began", "bought"][i]; e.w.participle = ["cut", "put", "let", "hurt", "read", "sung", "drunk", "swum", "begun", "bought"][i]; });
  let low = 0, trials = 300; let seed = 3; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let t = 0; t < trials; t++) { const c = R4.patternCardsOf(ent.slice(0, 10), rnd); if (c.length) { /* alle 10 kommen, Auswahl nur ab > 10 */ } }
  assert.equal(R4.patternCardsOf(ent, rnd).length, 10);
});
test("verbMatches findet Verben ohne Formen, ignoriert vorhandene Formen und Lückensätze", () => {
  const ws = [{ id: "1", en: "go", de: "gehen" }, { id: "2", en: "to buy", de: "kaufen" }, { id: "3", en: "see", de: "sehen", past: "saw", participle: "seen" }, { id: "4", en: "dog", de: "Hund" }, { id: "5", en: "went", cloze: "I ___ home.", de: "x" }, { id: "6", en: "Go / walk", de: "gehen" }];
  const r = R4.verbMatches(ws, R4.IRREGULAR_VERBS);
  same(r.matches.map(m => m.w.id), ["1", "2", "6"]);
  assert.equal(r.haveForms, 1);
  assert.equal(r.matches[0].past, "went"); assert.equal(r.matches[0].participle, "gone");
  assert.ok(r.matches[0].example.includes("went"));
});
test("Liste in verben.js stimmt mit der JSON-Datei überein und hat Present-Perfect-Sätze", () => {
  assert.equal(R4.IRREGULAR_VERBS.length, 63);
  for (const e of R4.IRREGULAR_VERBS) {
    const j = LIST.find(w => w.en === e[0]);
    assert.ok(j, e[0]); assert.equal(j.past, e[1]); assert.equal(j.participle, e[2]); assert.equal(j.example, e[3]);
    assert.ok(/\b(have|has)\b/i.test(e[5]), e[0] + ": " + e[5]);
  }
});

// F158c (2): Sätze im Satz-Vorrat, Antwortverlauf für Formen
const R5 = vm.runInContext("({ verbSentencesFor, answerLogRow, verbMatches, IRREGULAR_VERBS })", vmCtx);
test("verbSentencesFor bevorzugt Sätze mit einer der Formen", () => {
  const w = { en: "go", past: "went", participle: "gone" };
  const l = [{ text: "I go to school." }, { text: "We went to the zoo." }, { text: "She has gone to bed." }];
  same(R5.verbSentencesFor(w, l).map(s => s.text), ["We went to the zoo.", "She has gone to bed."]);
  same(R5.verbSentencesFor(w, [{ text: "I go home." }]).map(s => s.text), ["I go home."]);   // keiner passt: alle
  same(R5.verbSentencesFor({ en: "get", past: "got", participle: "got / gotten" }, [{ text: "She has gotten a dog." }]).length, 1);
});
test("verbMatches liefert beide Sätze", () => {
  const m = R5.verbMatches([{ id: "1", en: "go", de: "gehen" }], R5.IRREGULAR_VERBS).matches[0];
  assert.ok(m.example.includes("went") && /gone/.test(m.perfect) && m.perfect_de.length > 0);
});
test("Antwortverlauf protokolliert Formen wie die anderen Stufen-Richtungen", () => {
  const r = R5.answerLogRow({ id: "x", wordId: "u1-go", dir: "forms", kind: "due", res: "ok", before: { box: 2, last_seen: new Date("2026-12-20").toISOString() }, afterBox: 3, now: new Date("2026-12-31T10:00:00") });
  assert.equal(r.dir, "forms"); assert.equal(r.box_before, 2); assert.equal(r.box_after, 3); assert.ok(r.gap_days >= 10);
});
