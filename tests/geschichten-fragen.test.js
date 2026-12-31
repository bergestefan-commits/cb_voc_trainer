// Tests für F165 (Leseübung mit Verständnisfragen): storyQuestionsClean, storyDeal, storyList, Plan, Antwortdatei
const test = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const fs = require("node:fs");
const path = require("node:path");

const ctx = vm.createContext({});
for (const f of ["js/shared/dates.js", "js/shared/verben.js", "js/shared/rules.js"]) vm.runInContext(fs.readFileSync(path.join(__dirname, "..", f), "utf8"), ctx, { filename: f });
const R = vm.runInContext(`({ storyQuestionsClean, storyHasQuestions, storyDeal, storyList, storyListNote, storyResultText, storyQPlan, datenPlan, datenPlanText, satzpaketExport, satzpaketImport, satzpaketSummary, SATZPAKET_FORMAT, STORY_POINTS_DAY, POINTS, STORY_Q_MAX })`, ctx);
const J = x => JSON.parse(JSON.stringify(x));   // Objekte aus der vm-Sandbox vergleichbar machen

const TEXT = "Tom has a dog. The dog is big, and Tom likes it.";
const q = (o) => Object.assign({ q: "Who has a dog?", options: ["Tom", "Anna", "Max"], answer: 0, quote: "Tom has a dog." }, o);

test("F165: Fragen prüfen: genau 3 verschiedene Antworten, gültige Nummer, höchstens 5", () => {
  assert.equal(R.storyQuestionsClean([q()], TEXT).length, 1);
  assert.equal(R.storyQuestionsClean([q({ options: ["Tom", "Anna"] })], TEXT).length, 0);              // nur 2 Antworten
  assert.equal(R.storyQuestionsClean([q({ options: ["Tom", "tom", "Max"] })], TEXT).length, 0);        // doppelt (Groß/Klein egal)
  assert.equal(R.storyQuestionsClean([q({ options: ["Tom", "", "Max"] })], TEXT).length, 0);           // leere Antwort
  assert.equal(R.storyQuestionsClean([q({ answer: 3 })], TEXT).length, 0);
  assert.equal(R.storyQuestionsClean([q({ answer: "0" })], TEXT).length, 0);                           // Nummer muss eine Zahl sein
  assert.equal(R.storyQuestionsClean([q({ q: "" })], TEXT).length, 0);
  assert.equal(R.storyQuestionsClean([q({ q: "x".repeat(161) })], TEXT).length, 0);
  assert.equal(R.storyQuestionsClean([q(), q()], TEXT).length, 1);                                      // dieselbe Frage zweimal
  assert.equal(R.storyQuestionsClean(Array.from({ length: 9 }, (_, i) => q({ q: "Q" + i })), TEXT).length, R.STORY_Q_MAX);
  assert.deepEqual(J(R.storyQuestionsClean("kaputt", TEXT)), []);
  assert.deepEqual(J(R.storyQuestionsClean(null, TEXT)), []);
});
test("F165: Textstelle bleibt nur, wenn sie wörtlich im Text steht", () => {
  assert.equal(R.storyQuestionsClean([q({ quote: "tom has a DOG." })], TEXT)[0].quote, "tom has a DOG.");   // Groß/Klein egal
  assert.equal(R.storyQuestionsClean([q({ quote: "Anna has a cat." })], TEXT)[0].quote, "");               // erfunden: leer, Frage bleibt
  assert.equal(R.storyQuestionsClean([q({ quote: undefined })], TEXT)[0].quote, "");
});
test("F165: storyHasQuestions", () => {
  assert.equal(R.storyHasQuestions({ text: TEXT, questions: [q()] }), true);
  assert.equal(R.storyHasQuestions({ text: TEXT, questions: [] }), false);
  assert.equal(R.storyHasQuestions({ text: TEXT }), false);
  assert.equal(R.storyHasQuestions(null), false);
});
test("F165: storyDeal mischt die Antworten, answer zeigt weiter auf die richtige", () => {
  const base = R.storyQuestionsClean([q({ options: ["A", "B", "C"], answer: 1 })], TEXT)[0];
  for (const rnd of [() => 0, () => 0.5, () => 0.99, () => 0.3]) {
    const d = R.storyDeal(base, rnd);
    assert.equal(d.options[d.answer], "B");
    assert.deepEqual(J(d.options).sort(), ["A", "B", "C"]);
  }
});
test("F165: Liste: erst ungelesene, Geschichten mit Fragen zuerst; Hinweistexte", () => {
  const st = [
    { id: "a", deck_id: "d", status: "approved", title: "Beta", text: TEXT },
    { id: "b", deck_id: "d", status: "approved", title: "Alpha", text: TEXT, questions: [q()] },
    { id: "c", deck_id: "d", status: "approved", title: "Gamma", text: TEXT, questions: [q()] },
    { id: "x", deck_id: "d", status: "draft", title: "Entwurf", text: TEXT },
    { id: "y", deck_id: "z", status: "approved", title: "Anderes Set", text: TEXT }];
  const l = R.storyList(st, "d", { c: 5 }, { b: 2 });
  assert.deepEqual(J(l.map(i => i.story.id)), ["b", "a", "c"]);   // c ist gelesen → hinten; b hat Fragen → vor a
  assert.equal(R.storyListNote(l[0]), "Fragen erledigt");
  assert.equal(R.storyListNote(l[1]), "Nur lesen");
  assert.match(R.storyListNote(R.storyList(st, "d", {}, {})[0]), /Punkte beim ersten Mal/);
  assert.equal(R.storyList(st, "d", {}, { b: -1 }).find(i => i.story.id === "b").quizDone, false);    // -1 = begonnen, nicht fertig
});
test("F165: Ergebnis-Text und Punkte", () => {
  assert.match(R.storyResultText(3, 3, 15), /Alles richtig! \+15 Punkte/);
  assert.match(R.storyResultText(1, 3, 5), /1 von 3 richtig\. \+5 Punkte/);
  assert.doesNotMatch(R.storyResultText(0, 3, 0), /Punkte$/);
  assert.equal(R.POINTS.story.ok, 5);
  assert.equal(R.STORY_POINTS_DAY, 3);
});
test("F165: „Daten ergänzen“ plant Fragen für vorhandene Geschichten ohne Fragen (nur Betreiber, nur mit Spalte)", () => {
  const stories = [{ id: "1", unit: "1", title: "A", text: TEXT }, { id: "2", unit: "2", title: "B", text: TEXT, questions: [q()] }, { unit: "3", title: "ohne id", text: TEXT }];
  assert.deepEqual(J(R.storyQPlan(stories).map(s => s.id)), ["1"]);
  const o = { hasExample: true, hasExampleDe: true, hasForms: false, bank: false, ai: true, storyOk: true, storyQ: true, stories };
  const p = R.datenPlan([], {}, o, null);
  assert.equal(p.storyQ.length, 1); assert.equal(p.total, 1);
  assert.match(R.datenPlanText(p, o), /Fragen zu 1 Geschichte \(Claude\)/);
  assert.equal(R.datenPlan([], {}, Object.assign({}, o, { storyOk: false }), null).storyQ.length, 0);
  assert.equal(R.datenPlan([], {}, Object.assign({}, o, { storyQ: false }), null).storyQ.length, 0);   // Migration fehlt
  assert.equal(R.datenPlan([], {}, Object.assign({}, o, { ai: false }), null).storyQ.length, 0);
});

// ---- Antwortdatei ----
const deck = { id: "englisch", name: "Englisch", lang: "en-GB", lang_name: "Englisch" };
const words = [{ id: "u1-dog", unit: "1", en: "dog", de: "Hund" }];
const file = o => JSON.stringify(Object.assign({ format: R.SATZPAKET_FORMAT, version: 1, set: { id: "englisch" } }, o));
const ctxOf = stories => ({ deckId: "englisch", wordIds: new Set(["u1-dog"]), units: new Set(["1"]), sentenceTexts: new Set(), stories });
const story = o => Object.assign({ unit: "1", title: "Dog", text: TEXT, text_de: "Tom hat einen Hund.", questions: [q()] }, o);

test("F165: neue Geschichte mit Fragen wird mit Fragen eingelesen", () => {
  const r = R.satzpaketImport(file({ stories: [story()] }), ctxOf([]));
  assert.equal(r.stories.length, 1); assert.equal(r.stories[0].questions.length, 1); assert.equal(r.storyQuestions.length, 0);
});
test("F165: Geschichte ohne Fragen oder mit kaputten Fragen bleibt lesbar (alte Antwortdateien)", () => {
  const a = R.satzpaketImport(file({ stories: [story({ questions: undefined })] }), ctxOf([]));
  assert.equal(a.stories.length, 1); assert.equal(a.stories[0].questions.length, 0);
  const b = R.satzpaketImport(file({ stories: [story({ questions: [{ q: "x", options: ["a"], answer: 0 }] })] }), ctxOf([]));
  assert.equal(b.stories.length, 1); assert.equal(b.stories[0].questions.length, 0); assert.equal(b.skipped.badQuestions, 1);
  assert.match(R.satzpaketSummary(b), /Fragen unbrauchbar/);
});
test("F165: steht die Geschichte schon im Set ohne Fragen, werden die Fragen nachgetragen (nicht als Duplikat verworfen)", () => {
  const r = R.satzpaketImport(file({ stories: [story()] }), ctxOf([{ id: "sid", unit: "1", title: "Dog", text: TEXT }]));
  assert.equal(r.stories.length, 0); assert.equal(r.skipped.storyDuplicates, 0);
  assert.equal(r.storyQuestions.length, 1); assert.equal(r.storyQuestions[0].id, "sid");
  assert.match(R.satzpaketSummary(r), /Fragen zu 1 vorhandenen Geschichten/);
  // auch wenn der Titel in der Datei anders ist, solange der Text gleich ist
  const r2 = R.satzpaketImport(file({ stories: [story({ title: "Anderer Titel" })] }), ctxOf([{ id: "sid", unit: "1", title: "Dog", text: TEXT }]));
  assert.equal(r2.storyQuestions.length, 1);
});
test("F165: hat die vorhandene Geschichte schon Fragen, bleibt sie ein Duplikat; ohne Fragen in der Datei ebenso", () => {
  const withQ = [{ id: "sid", unit: "1", title: "Dog", text: TEXT, questions: [q()] }];
  const a = R.satzpaketImport(file({ stories: [story()] }), ctxOf(withQ));
  assert.equal(a.storyQuestions.length, 0); assert.equal(a.skipped.storyDuplicates, 1);
  const b = R.satzpaketImport(file({ stories: [story({ questions: undefined })] }), ctxOf([{ id: "sid", unit: "1", title: "Dog", text: TEXT }]));
  assert.equal(b.storyQuestions.length, 0); assert.equal(b.skipped.storyDuplicates, 1);
});
test("F165: Export nennt vorhandene Geschichten (mit hat_fragen) und die Anweisung erklärt die Fragen", () => {
  const e = R.satzpaketExport(deck, words, {}, [], [{ unit: "1", title: "Dog", text: TEXT, text_de: "x", questions: [q()] }, { unit: "2", title: "Cat", text: "Cat." }]);
  assert.deepEqual(J(e.vorhandene_geschichten.map(s => s.hat_fragen)), [true, false]);
  assert.ok(e.anweisung.some(l => /Verständnisfragen/.test(l) && /questions/.test(l)));
  assert.equal(R.satzpaketExport(deck, words, {}).vorhandene_geschichten, undefined);
  assert.ok(e.antwort_beispiel.stories[0].questions[0].options.length === 3);
});
test("F165: Antwortdatei mit Fragen im Projektordner ist einlesbar (Geschichten neu und nachgetragen)", { skip: !fs.existsSync("/mnt/project-files/satzpaket/antwort-englisch-mit-fragen.json") }, () => {
  const raw = fs.readFileSync("/mnt/project-files/satzpaket/antwort-englisch-mit-fragen.json", "utf8"), d = JSON.parse(raw);
  const units = new Set(d.stories.map(s => String(s.unit))), ids = new Set(d.sentences.flatMap(s => s.word_ids));
  const c = stories => ({ deckId: "englisch", wordIds: ids, units, sentenceTexts: new Set(), stories });
  const neu = R.satzpaketImport(raw, c([]));
  assert.equal(neu.stories.length, 11); assert.ok(neu.stories.every(s => s.questions.length === 3 && s.questions.every(x => x.quote)));
  const alt = R.satzpaketImport(raw, c(d.stories.map((s, i) => ({ id: "s" + i, unit: s.unit, title: s.title, text: s.text }))));   // Geschichten stehen schon im Set (Datei ohne Fragen eingelesen)
  assert.equal(alt.stories.length, 0); assert.equal(alt.storyQuestions.length, 11);
  // Wörterbuch (F165, Antippen): wird auch dann vollständig übernommen, wenn Sätze und Geschichten schon im Set stehen
  const g = R.satzpaketImport(raw, Object.assign(c([]), { glossOk: true, glossKnown: new Set() }));
  assert.ok(g.gloss.length > 400); assert.equal(g.skipped.gloss, 0);
  const g2 = R.satzpaketImport(raw, Object.assign(c(d.stories.map((s, i) => ({ id: "s" + i, unit: s.unit, title: s.title, text: s.text }))), { glossOk: true, glossKnown: new Set(), sentenceTexts: new Set(d.sentences.map(s => s.text.toLowerCase())) }));
  assert.equal(g2.gloss.length, g.gloss.length); assert.equal(g2.skipped.gloss, 0); assert.equal(g2.skipped.badQuestions, 0);
});

// 0.148.1: Die Kinder-App muss die Spalte questions mit laden (sonst erscheinen die Fragen nie) und ohne Migration (42703) zurückfallen.
test("F165: sync.js lädt Geschichten mit questions und fällt bei 42703 zurück", () => {
  const src = require("node:fs").readFileSync(require("node:path").join(__dirname, "..", "js/app/sync.js"), "utf8");
  const sels = [...src.matchAll(/from\("stories"\)\.select\("([^"]+)"\)/g)].map(m => m[1].split(","));
  assert.ok(sels.length >= 2, "erste Abfrage und Rückfall");
  assert.ok(sels[0].includes("questions"), "erste Abfrage nennt questions");
  assert.ok(!sels[sels.length - 1].includes("questions"), "Rückfall ohne questions");
  assert.match(src, /42703/);
});
