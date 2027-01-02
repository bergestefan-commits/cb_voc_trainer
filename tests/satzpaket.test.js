// Tests für F149 (Sätze und Geschichten per JSON-Datei): satzpaketExport/satzpaketImport in js/shared/rules.js
const test = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const fs = require("node:fs");
const path = require("node:path");

const ctx = vm.createContext({});
for (const f of ["js/shared/dates.js", "js/shared/verben.js", "js/shared/rules.js"]) vm.runInContext(fs.readFileSync(path.join(__dirname, "..", f), "utf8"), ctx, { filename: f });
const R = vm.runInContext(`({ storyPlan, STORY_MIN_WORDS, verbListFor, verbInfoFor, datenPlan, datenPlanText, verbMatches, IRREGULAR_VERBS, mainFromBank, satzpaketExport, satzpaketImport, satzpaketSummary, SATZPAKET_FORMAT })`, ctx);
const deck = { id: "it", name: "Italienisch", lang: "it-IT", lang_name: "Italienisch" };
const words = [
  { id: "u1-ciao", unit: "1", en: "ciao", de: "hallo", hint: "", example: "Ciao, Anna!" },
  { id: "u1-ciao-2", unit: "1", en: "ciao", de: "tschüss", hint: "beim Abschied" },
  { id: "u2-casa", unit: "2", en: "casa", de: "Haus" },
];
const base = () => ({ deckId: "it", wordIds: new Set(words.map(w => w.id)), units: new Set(["1", "2"]), sentenceTexts: new Set(), stories: [] });
const file = o => JSON.stringify(Object.assign({ format: R.SATZPAKET_FORMAT, version: 1, set: { id: "it" } }, o));

test("Export enthält nur Wortdaten und eindeutige Ids, auch bei doppeltem Wort", () => {
  const e = R.satzpaketExport(deck, words, { "u1-casa": [] });
  assert.equal(e.format, "vokabelheft-satzpaket");
  assert.equal(JSON.stringify(e.woerter.map(w => w.id)), JSON.stringify(["u1-ciao", "u1-ciao-2", "u2-casa"]));
  assert.equal(JSON.stringify(Object.keys(e.woerter[0]).sort()), JSON.stringify(["de", "en", "example", "example_de", "hint", "id", "luecken", "participle", "past", "unit", "vorhandene_saetze"]));
  assert.equal(JSON.stringify(e.woerter[0].vorhandene_saetze), JSON.stringify(["Ciao, Anna!"]));
  assert.ok(e.anweisung.length > 3);
});
test("Import: gültige Datei, Zuordnung über Id", () => {
  const r = R.satzpaketImport(file({ sentences: [{ text: "Ciao, come stai?", text_de: "Hallo, wie geht's?", word_ids: ["u1-ciao"] }],
    stories: [{ unit: "2", title: "La casa", text: "Questa è la casa.", text_de: "Das ist das Haus." }] }), base());
  assert.equal(r.errors.length, 0);
  assert.equal(r.sentences.length, 1); assert.equal(r.sentences[0].word_ids.join(), "u1-ciao");
  assert.equal(r.stories.length, 1);
});
test("Import: Code-Zaun wird entfernt, falsches Set und fremdes Format abgelehnt", () => {
  const ok = "```json\n" + file({ sentences: [{ text: "A b", text_de: "x", word_ids: ["u2-casa"] }] }) + "\n```";
  assert.equal(R.satzpaketImport(ok, base()).sentences.length, 1);
  assert.ok(R.satzpaketImport(file({ set: { id: "en" }, sentences: [{}] }), base()).errors.length);
  assert.ok(R.satzpaketImport("[1,2]", base()).errors.length);
  assert.ok(R.satzpaketImport("kein json", base()).errors.length);
  assert.ok(R.satzpaketImport(JSON.stringify({ format: "x" }), base()).errors.length);
});
test("Import: unbekannte Ids, fehlende Übersetzung, zu lange Sätze werden übersprungen", () => {
  const r = R.satzpaketImport(file({ sentences: [
    { text: "A", text_de: "x", word_ids: ["fremd"] },
    { text: "B", text_de: "", word_ids: ["u2-casa"] },
    { text: "C".repeat(201), text_de: "x", word_ids: ["u2-casa"] },
    { text: "D", text_de: "x", word_ids: [] },
    { text: "E", text_de: "x", word_ids: ["u2-casa"] }] }), base());
  assert.equal(r.sentences.length, 1); assert.equal(r.skipped.unknownWords, 1); assert.equal(r.skipped.sentences, 3);
});
test("Import: zweiter Upload derselben Datei legt nichts doppelt an", () => {
  const f = file({ sentences: [{ text: "Ciao!", text_de: "Hallo!", word_ids: ["u1-ciao"] }, { text: "ciao!", text_de: "Hallo", word_ids: ["u1-ciao"] }],
    stories: [{ unit: "1", title: "Ciao", text: "Ciao a tutti.", text_de: "Hallo zusammen." }, { unit: "1", title: "Ciao", text: "Anderer Text.", text_de: "x" }] });
  const first = R.satzpaketImport(f, base());
  assert.equal(first.sentences.length, 1); assert.equal(first.skipped.duplicates, 1);
  assert.equal(first.stories.length, 1); assert.equal(first.skipped.storyDuplicates, 1);
  const c = base(); c.sentenceTexts = new Set(first.sentences.map(s => s.text.toLowerCase())); c.stories = first.stories;
  const second = R.satzpaketImport(f, c);
  assert.equal(second.sentences.length, 0); assert.equal(second.stories.length, 0);
});
test("Import: Geschichte mit unbekannter Unit oder zu langem Text wird übersprungen; Steuerzeichen entfernt", () => {
  const r = R.satzpaketImport(file({ sentences: [{ text: "A\u0000b\nc", text_de: "x", word_ids: ["u2-casa"] }],
    stories: [{ unit: "9", title: "T", text: "t", text_de: "d" }, { unit: "1", title: "T", text: "t".repeat(1201), text_de: "d" }] }), base());
  assert.equal(r.sentences[0].text, "A b c"); assert.equal(r.stories.length, 0); assert.equal(r.skipped.stories, 2);
  assert.match(R.satzpaketSummary(r), /1 neue Sätze, 0 neue Geschichten/);
});

// F160: Ergänzungen in der Antwortdatei, Plan „Daten ergänzen“
const J = x => JSON.parse(JSON.stringify(x));
const baseW = () => Object.assign(base(), { forms: true, words: { "u1-ciao": words[0], "u2-casa": { id: "u2-casa" }, "u1-go": { id: "u1-go", en: "go" }, "u1-cl": { id: "u1-cl", cloze: "x ___" } } });
test("Import: Ergänzungen füllen nur Leeres, ohne Sätze oder Geschichten gültig", () => {
  const r = R.satzpaketImport(file({ ergaenzungen: [
    { id: "u2-casa", example: "La casa è grande.", example_de: "Das Haus ist groß." },
    { id: "u1-ciao", example: "Neuer Satz", example_de: "Nur Übersetzung" },
    { id: "u1-go", past: "went", participle: "gone" },
    { id: "u1-cl", past: "a", participle: "b" },
    { id: "unbekannt", example: "x" }] }), baseW());
  assert.deepEqual(J(r.errors), []);
  assert.equal(r.additions.length, 3);
  assert.deepEqual(J(r.additions[0].fields), { example: "La casa è grande.", example_de: "Das Haus ist groß." });
  assert.deepEqual(J(r.additions[1].fields), { example_de: "Nur Übersetzung" });   // Satz vorhanden: bleibt, Übersetzung fehlt
  assert.deepEqual(J(r.additions[2].fields), { past: "went", participle: "gone" });
  assert.equal(r.skipped.unknownAdds, 1); assert.equal(r.skipped.unknownWords, 0); assert.equal(r.skipped.additions, 1);
  assert.match(R.satzpaketSummary(r), /1 Ergänzung zu einem Wort, das es im Set nicht gibt/);
  assert.match(R.satzpaketSummary(r), /3 Ergänzungen zu Wörtern/);
});
test("Import: alte Antwortdatei (nur sentences) liest weiter, additions leer", () => {
  const r = R.satzpaketImport(file({ sentences: [{ text: "Ciao!", text_de: "Hallo!", word_ids: ["u1-ciao"] }] }), baseW());
  assert.equal(r.sentences.length, 1); assert.deepEqual(J(r.additions), []);
});
test("datenPlan: Verb-Treffer ohne KI, Satz aus der Liste ersetzt den Hauptsatz, ohne KI-Recht nur Verben", () => {
  const ws = [{ id: "a", en: "go", de: "gehen" }, { id: "b", en: "table", de: "Tisch" }, { id: "c", en: "see", de: "sehen", past: "saw", participle: "seen" }];
  const o = { hasExample: true, hasExampleDe: true, hasForms: true, bank: true, ai: true };
  let p = R.datenPlan(ws, {}, o, R.IRREGULAR_VERBS);
  assert.equal(p.verbs.length, 1); assert.equal(p.main.length, 0); assert.deepEqual(J(p.bank.map(w => w.id)), ["b", "c"]);   // F173: kein eigener Hauptsatz; das Verb aus der Liste bringt seine Sätze selbst mit
  assert.match(R.datenPlanText(p, o), /^Wird ergänzt: 1 unregelmäßiges Verb .*ohne KI.*; Sätze für 2 Wörter.*\(Claude\)/);
  p = R.datenPlan(ws, {}, Object.assign({}, o, { ai: false }), R.IRREGULAR_VERBS);
  assert.equal(p.verbs.length, 1); assert.equal(p.main.length, 0); assert.equal(p.total, 1); assert.match(R.datenPlanText(p, o), /nicht freigeschaltet/);
  p = R.datenPlan(ws, {}, Object.assign({}, o, { hasForms: false }), R.IRREGULAR_VERBS);
  assert.equal(p.verbs.length, 0);
  p = R.datenPlan([ws[2]], {}, Object.assign({}, o, { ai: false }), R.IRREGULAR_VERBS);
  assert.equal(p.total, 0);
});
test("Verbformen hängen an der Sprache des Sets: Englisch, Spanisch, Französisch, Italienisch ja, Niederländisch (noch) nein", () => {
  assert.ok(R.verbListFor("en-GB").length > 50); assert.equal(R.verbListFor("nl-NL"), null); assert.equal(R.verbInfoFor("nl-NL"), null);
  const en = R.satzpaketExport({ id: "e", name: "E", lang: "en-GB", lang_name: "Englisch" }, words, {});
  assert.ok("past" in en.woerter[0]); assert.ok(en.anweisung.join(" ").includes("Simple Past")); assert.ok("past" in en.antwort_beispiel.ergaenzungen[0]);
  const it = R.satzpaketExport({ id: "n", name: "N", lang: "nl-NL", lang_name: "Niederländisch" }, words, {});
  assert.ok(!("past" in it.woerter[0])); assert.ok(!it.anweisung.join(" ").includes("participle"));
  const c = baseW(); c.forms = false;
  const r = R.satzpaketImport(file({ ergaenzungen: [{ id: "u1-go", past: "x", participle: "y" }] }), c);
  assert.equal(r.additions.length, 0);   // Sprache ohne Verbformen: past/participle werden nicht übernommen
});

test("F164: storyPlan = je Unit ohne Geschichte eine, zu kleine Units und Lückensätze zählen nicht", () => {
  const w = (u, n, extra) => Array.from({ length: n }, (_, i) => Object.assign({ id: u + i, unit: u, en: "w" + i, de: "x" }, extra));
  const ws = [...w("1", 5), ...w("2", 4), ...w("3", 2), ...w("4", 40), ...w("5", 5, { cloze: "a ___" })];
  const p = R.storyPlan(ws, [{ unit: "2" }]);
  assert.deepEqual(J(p.todo.map(t => t.unit)), ["1", "4"]);
  assert.equal(p.todo[1].words.length, 30);   // höchstens 30 Wörter je Aufruf
  assert.equal(p.few, 1);                      // Unit 3 (2 Wörter); Unit 5 (nur Lückensätze) hat keine Wörter für eine Geschichte und wird nicht gezählt
  const o = { hasExample: true, hasExampleDe: true, hasForms: false, bank: false, ai: true, storyOk: true, stories: [{ unit: "2" }] };
  const plan = R.datenPlan(ws, {}, o, null);
  assert.equal(plan.stories.length, 2); assert.match(R.datenPlanText(plan, o), /2 Geschichten \(Claude, als Entwurf\)/);
  assert.match(R.datenPlanText(plan, o), /1 Unit hat zu wenige Wörter/);
  assert.equal(R.datenPlan(ws, {}, Object.assign({}, o, { storyOk: false }), null).stories.length, 0);   // Eltern: keine Geschichten
  assert.equal(R.datenPlan(ws, {}, Object.assign({}, o, { ai: false }), null).stories.length, 0);
});

test("F174: Export nimmt alle Wörter mit, markiert je Wort die Lücken", () => {
  const ws = [
    { id: "a", unit: "1", en: "house", de: "Haus", example: "A house.", example_de: "" },
    { id: "b", unit: "1", en: "dog", de: "Hund", example: "", example_de: "" },
    { id: "c", unit: "1", en: "cat", de: "Katze", example: "", example_de: "" },
  ];
  const e = R.satzpaketExport({ id: "en", name: "E", lang: "en-GB", lang_name: "Englisch" }, ws, { b: ["One.", "Two.", "Three."], c: ["x"] });
  assert.equal(e.woerter.length, 3);
  assert.equal(JSON.stringify(e.woerter[0].luecken), JSON.stringify({ saetze: 2, uebersetzung: true }));
  assert.equal(JSON.stringify(e.woerter[1].luecken), "{}");
  assert.equal(e.woerter[2].luecken.saetze, 2);
  assert.ok(e.anweisung.some(t => t.includes("luecken")));
  const v = R.satzpaketExport({ id: "en", name: "E", lang: "en-GB", lang_name: "Englisch" }, [{ id: "g", unit: "1", en: "go", de: "gehen", example: "", example_de: "" }], { g: ["a", "b", "c"] });
  assert.equal(v.woerter[0].luecken.verbformen, true);
});

test("F174: Einlesen setzt den ersten Satz als Hauptsatz, überschreibt aber keinen vorhandenen", () => {
  const r = { text: "A dog.", text_de: "Ein Hund." };
  assert.equal(JSON.stringify(R.mainFromBank({ id: "a", example: "" }, r, true)), JSON.stringify({ example: "A dog.", example_de: "Ein Hund." }));
  assert.equal(JSON.stringify(R.mainFromBank({ id: "a" }, r, false)), JSON.stringify({ example: "A dog." }));
  assert.equal(R.mainFromBank({ id: "a", example: "Mein Satz." }, r, true), null);
  assert.equal(R.mainFromBank({ id: "a", example: "" }, { text: " " }, true), null);
});
