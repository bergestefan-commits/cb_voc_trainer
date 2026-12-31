// Tests für F167 (Story-Konzept): storyConceptClean/Problem, storyChapterPlan, storyChapterBrief, storyConceptBrief, datenPlan, JSON-Weg
const test = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const fs = require("node:fs");
const path = require("node:path");

const ctx = vm.createContext({});
for (const f of ["js/shared/dates.js", "js/shared/verben.js", "js/shared/rules.js"]) vm.runInContext(fs.readFileSync(path.join(__dirname, "..", f), "utf8"), ctx, { filename: f });
const R = vm.runInContext(`({ storyConceptClean, storyConceptProblem, storyConceptEmpty, storySummaryOf, storyChapterPlan, storyChapterBrief, storyConceptBrief, datenPlan, datenPlanText, storyAudienceOk, storyAudienceLabel, STORY_AUDIENCE_HINT, satzpaketExport, satzpaketImport, satzpaketSummary, satzpaketAnweisung, STORY_RUN_MAX, STORY_EARLIER_WORDS, STORY_CONCEPT_MAX })`, ctx);
const J = x => JSON.parse(JSON.stringify(x));

const W = (unit, n) => Array.from({ length: n }, (_, i) => ({ id: "u" + unit + "-w" + i, unit: String(unit), en: "word" + unit + "_" + i, de: "Wort", hint: "" }));
const words = [].concat(W(1, 4), W(2, 4), W(3, 4), W(4, 2));
const order = ["1", "2", "3", "4"];
const story = (unit, extra) => Object.assign({ id: "s" + unit, unit: String(unit), title: "Kapitel " + unit, text: "Text " + unit + ".", text_de: "Deutsch " + unit + ". Noch ein Satz.", status: "draft" }, extra);
const concept = { audience: "Erwachsene", characters: "Mia", plot: "Sie sucht einen Schlüssel", ending: "Er öffnet die Kapelle", threads: "Der Brief" };

test("Konzept: Felder werden bereinigt und gekürzt", () => {
  const c = R.storyConceptClean({ audience: "  a\u0000b  ", characters: "x".repeat(2000), plot: 5 });
  assert.equal(c.audience, "a b");
  assert.equal(c.characters.length, R.STORY_CONCEPT_MAX);
  assert.equal(c.plot, "5");
  assert.equal(c.ending, "");
  assert.equal(R.storyConceptClean(null).threads, "");
});
test("Konzept: ohne Titel, Figuren oder roten Faden ist es unvollständig", () => {
  assert.match(R.storyConceptProblem(concept, ""), /Titel/);
  assert.match(R.storyConceptProblem({ plot: "x" }, "T"), /Figuren/);
  assert.match(R.storyConceptProblem({ characters: "x" }, "T"), /roten Faden/);
  assert.equal(R.storyConceptProblem(concept, "The Secret Key"), "");
  assert.equal(R.storyConceptEmpty({}), true);
  assert.equal(R.storyConceptEmpty(concept), false);
});
test("Kurzfassung: gespeicherte, sonst Anfang der deutschen Fassung am Satzende", () => {
  assert.equal(R.storySummaryOf({ summary: " Mia findet. " }), "Mia findet.");
  assert.equal(R.storySummaryOf({ text_de: "Kurz." }), "Kurz.");
  const long = "Ein Satz mit etwas Länge, damit er den Anfang füllt und weit über sechzig Zeichen kommt. " + "Zweiter ".repeat(40);
  const s = R.storySummaryOf({ text_de: long });
  assert.ok(s.length <= 201 && s.endsWith("kommt."), s);
});
test("Kapitelplan: nacheinander in Unit-Reihenfolge, zu kleine Units zählen als wenige", () => {
  const p = R.storyChapterPlan(words, [], order);
  assert.deepEqual(J(p.todo.map(x => x.unit)), ["1", "2", "3"]);
  assert.equal(p.few, 1);
  assert.equal(p.inserted, 0);
});
test("Kapitelplan: nur am Ende weiter, Units vor vorhandenen Kapiteln werden nicht eingefügt", () => {
  const p = R.storyChapterPlan(words, [story(2)], order);
  assert.deepEqual(J(p.todo.map(x => x.unit)), ["3"]);
  assert.equal(p.inserted, 1);   // Unit 1 liegt vor Kapitel 2
});
test("Kapitelplan: höchstens STORY_RUN_MAX je Lauf, Rest wird gemeldet", () => {
  const many = [], ord = [];
  for (let u = 1; u <= 14; u++) { many.push(...W(u, 3)); ord.push(String(u)); }
  const p = R.storyChapterPlan(many, [], ord);
  assert.equal(p.todo.length, R.STORY_RUN_MAX);
  assert.equal(p.more, 4);
  assert.equal(p.todo[0].unit, "1");
});
test("Kapitelplan: Lückensätze zählen nicht, die Reihenfolge folgt dem Set, nicht dem Wortbestand", () => {
  const ws = [...W(5, 3), ...W(6, 3).map(w => Object.assign(w, { cloze: "x ___" }))];
  const p = R.storyChapterPlan(ws, [], ["6", "5"]);
  assert.deepEqual(J(p.todo.map(x => x.unit)), ["5"]);
  assert.equal(p.few, 0);
});
test("Kapitel-Eingabe: erstes Kapitel hat keine früheren, später das letzte ganz und die übrigen als Kurzfassung", () => {
  const b1 = R.storyChapterBrief({ concept, title: "Titel", order, words, stories: [], unit: "1", level: "A1" });
  assert.equal(b1.chapter_no, 1);
  assert.equal(b1.last, null);
  assert.equal(b1.previous.length, 0);
  assert.equal(b1.level, "A1");
  assert.equal(b1.words.length, 4);
  assert.equal(b1.concept.title, "Titel");
  assert.equal(b1.concept.ending, concept.ending);
  const s = [story(1, { summary: "Mia reist ab." }), story(2)];
  const b3 = R.storyChapterBrief({ concept, title: "Titel", order, words, stories: s, unit: "3", level: "A2" });
  assert.equal(b3.chapter_no, 3);
  assert.deepEqual(J(b3.last), { n: 2, title: "Kapitel 2", text: "Text 2." });
  assert.deepEqual(J(b3.previous), [{ n: 1, title: "Kapitel 1", summary: "Mia reist ab." }]);
  assert.equal(b3.earlier_words[0], "word2_0");   // jüngste Unit zuerst
  assert.equal(b3.words.every(w => w.id.startsWith("u3-")), true);
});
test("Kapitel-Eingabe: Geschichten späterer Units und Wörter späterer Units bleiben draußen", () => {
  const b = R.storyChapterBrief({ concept, title: "T", order, words, stories: [story(1), story(3)], unit: "2" });
  assert.equal(b.last.n, 1);
  assert.equal(b.chapter_no, 2);
  assert.ok(b.earlier_words.every(w => w.startsWith("word1_")));
});
test("Kapitel-Eingabe: höchstens STORY_EARLIER_WORDS frühere Wörter", () => {
  const ord = [], many = [];
  for (let u = 1; u <= 20; u++) { many.push(...W(u, 5)); ord.push(String(u)); }
  const b = R.storyChapterBrief({ concept, title: "T", order: ord, words: many, stories: [], unit: "20" });
  assert.equal(b.earlier_words.length, R.STORY_EARLIER_WORDS);
});
test("Konzept-Vorschlag: Units in Reihenfolge mit Namen, Niveau und wenigen Wörtern", () => {
  const b = R.storyConceptBrief("Italienisch", ["2", "1"], words, [{ deck_id: "d", unit: "2", title: "Am Bahnhof", level: "A1" }], "Erwachsene");
  assert.deepEqual(J(b.units.map(u => u.unit)), ["2", "1"]);
  assert.equal(b.units[0].name, "Am Bahnhof");
  assert.equal(b.units[0].level, "A1");
  assert.equal(b.units[0].words.length, 4);
  assert.equal(b.audience, "Erwachsene");
});

const base = { storyOk: true, ai: true, unitOrder: order, stories: [] };
test("Daten ergänzen ohne Konzept: nur der Vorschlag, noch keine Kapitel", () => {
  const p = R.datenPlan(words, {}, Object.assign({ conceptOk: true, concept: null }, base), null);
  assert.equal(p.needConcept, true);
  assert.equal(p.stories.length, 0);
  assert.ok(p.total >= 1);
  assert.match(R.datenPlanText(p, {}), /Story-Konzept/);
});
test("Daten ergänzen mit Konzept: Kapitel nacheinander, kein neuer Vorschlag", () => {
  const p = R.datenPlan(words, {}, Object.assign({ conceptOk: true, concept }, base), null);
  assert.equal(p.needConcept, false);
  assert.deepEqual(J(p.stories.map(x => x.unit)), ["1", "2", "3"]);
  assert.match(R.datenPlanText(p, {}), /3 Kapitel/);
});
test("Daten ergänzen ohne die Konzept-Tabelle: wie bisher je Unit eine Geschichte", () => {
  const p = R.datenPlan(words, {}, Object.assign({ conceptOk: false, concept: null }, base), null);
  assert.equal(p.needConcept, false);
  assert.equal(p.stories.length, 3);
});
test("Daten ergänzen: nicht der Betreiber = keine Geschichten, kein Konzept", () => {
  const p = R.datenPlan(words, {}, Object.assign({}, base, { storyOk: false, conceptOk: true, concept: null }), null);
  assert.equal(p.needConcept, false);
  assert.equal(p.stories.length, 0);
});

const deck = { id: "d", name: "Reise", lang: "it-IT", lang_name: "Italienisch" };
test("Export: mit Konzept enthält Datei Konzept, Reihenfolge und Kurzfassungen", () => {
  const e = R.satzpaketExport(deck, words, {}, [], [story(1)], { concept, title: "Reise", units: order, meta: [{ deck_id: "d", unit: "1", title: "Ankunft", level: "A1" }] });
  assert.equal(e.story_konzept.titel, "Reise");
  assert.equal(e.story_konzept.figuren, "Mia");
  assert.equal(e.units_in_reihenfolge[0].name, "Ankunft");
  assert.equal(e.units_in_reihenfolge[0].niveau, "A1");
  assert.ok(e.vorhandene_geschichten[0].summary);
  assert.ok(e.anweisung.some(a => /Geschichte in Kapiteln/.test(a) && /story_konzept/.test(a)));
  assert.ok(!e.anweisung.some(a => /noch kein Story-Konzept/.test(a)));
});
test("Export: ohne Konzept bittet die Anweisung um ein Konzept, ohne Kapitel", () => {
  const e = R.satzpaketExport(deck, words, {}, [], [], { concept: null, title: "", units: order, meta: [] });
  assert.equal(e.story_konzept, undefined);
  assert.ok(e.anweisung.some(a => /noch kein Story-Konzept/.test(a)));
  assert.ok(e.antwort_beispiel.story_konzept);
});
test("Export: ohne sc bleibt alles wie vor F167", () => {
  const e = R.satzpaketExport(deck, words, {}, [], []);
  assert.equal(e.story_konzept, undefined);
  assert.equal(e.units_in_reihenfolge, undefined);
  assert.ok(e.anweisung.some(a => /Aufgabe 2 \(Geschichten\)/.test(a)));
});

const ictx = (o) => Object.assign({ deckId: "d", wordIds: new Set(words.map(w => w.id)), words: {}, forms: false, units: new Set(order), sentenceTexts: new Set(), stories: [] }, o);
const file = (extra) => JSON.stringify(Object.assign({ format: "vokabelheft-satzpaket", version: 1, set: { id: "d" } }, extra));
const kon = { titel: "The Secret Key", zielgruppe: "Erwachsene", figuren: "Mia", faden: "Suche", ende: "Kapelle", offene_faeden: "Brief" };
test("Import: Konzept der Datei wird gelesen, Kapitel behalten ihre Kurzfassung", () => {
  const r = R.satzpaketImport(file({ story_konzept: kon, stories: [{ unit: "1", title: "Eins", text: "Ciao.", text_de: "Hallo.", summary: "Mia kommt an." }] }), ictx({ concepts: true }));
  assert.equal(r.concept.title, "The Secret Key");
  assert.equal(r.concept.characters, "Mia");
  assert.equal(r.stories[0].summary, "Mia kommt an.");
});
test("Import: schon vorhandenes Konzept wird nicht überschrieben, alte Dateien ohne Konzept gehen weiter", () => {
  const r = R.satzpaketImport(file({ story_konzept: kon }), ictx({ concepts: true, hasConcept: true }));
  assert.equal(r.concept, null);
  assert.equal(r.skipped.concept, true);
  const old = R.satzpaketImport(file({ stories: [{ unit: "1", title: "Eins", text: "Ciao.", text_de: "Hallo." }] }), ictx({}));
  assert.equal(old.errors.length, 0);
  assert.equal(old.concept, null);
  assert.equal(old.stories.length, 1);
  assert.equal(old.stories[0].summary, "");
});
test("Import: unvollständiges Konzept oder Set ohne Konzepte wird übersprungen", () => {
  assert.equal(R.satzpaketImport(file({ story_konzept: { titel: "T", figuren: "" } }), ictx({ concepts: true })).concept, null);
  assert.equal(R.satzpaketImport(file({ story_konzept: kon }), ictx({ concepts: false })).concept, null);
});

test("Konzept liegt nur in story_concepts, nicht in einer für Kinder lesbaren Tabelle", () => {
  const sql = fs.readFileSync(path.join(__dirname, "..", "supabase/migration-geschichten-konzept.sql"), "utf8");
  assert.match(sql, /create policy story_concepts_all[\s\S]*can_edit_deck/);
  assert.ok(!/story_concepts[\s\S]{0,200}can_see_deck/.test(sql));
  const schema = fs.readFileSync(path.join(__dirname, "..", "supabase/schema.sql"), "utf8");
  assert.ok(schema.includes("create table if not exists public.story_concepts"));
  const manifest = fs.readFileSync(path.join(__dirname, "..", "supabase/deploy/manifest.txt"), "utf8").split("\n");
  assert.equal(manifest.filter(x => x.trim() === "migration-geschichten-konzept.sql").length, 1);
});

test("Zielgruppe: Set-Zielgruppe oder Konzeptfeld, sonst fehlt sie (nie raten)", () => {
  assert.equal(R.storyAudienceOk("erwachsene", ""), true);
  assert.equal(R.storyAudienceOk(null, "Erwachsene, trocken"), true);
  assert.equal(R.storyAudienceOk(null, "  "), false);
  assert.equal(R.storyAudienceOk("quatsch", ""), false);
  assert.equal(R.storyAudienceLabel("kinder"), "Kinder");
  assert.equal(R.storyAudienceLabel(null), "");
});
test("Kapitel-Eingabe trägt die Zielgruppe des Sets mit", () => {
  const b = R.storyChapterBrief({ concept, title: "T", order, words, stories: [], unit: "1", setAudience: "erwachsene" });
  assert.equal(b.set_audience, "Erwachsene");
  assert.equal(R.storyChapterBrief({ concept, title: "T", order, words, stories: [], unit: "1" }).set_audience, "");
});
test("Daten ergänzen ohne Zielgruppe: weder Konzept-Vorschlag noch Kapitel, dafür der Hinweis", () => {
  for (const c of [null, concept]) {
    const p = R.datenPlan(words, {}, Object.assign({ conceptOk: true, concept: c, audienceOk: false }, base), null);
    assert.equal(p.needConcept, false);
    assert.equal(p.stories.length, 0);
    assert.equal(p.noAudience, true);
    assert.ok(R.datenPlanText(p, {}).includes(R.STORY_AUDIENCE_HINT) || R.datenPlanText(p, {}).includes("keine Zielgruppe"));
  }
  const ok = R.datenPlan(words, {}, Object.assign({ conceptOk: true, concept, audienceOk: true }, base), null);
  assert.equal(ok.stories.length, 3);
  assert.equal(ok.noAudience, false);
});
test("Antwortdatei in Fortsetzungs-Set: Unit mit Kapitel wird übersprungen, mit Hinweis", () => {
  const f = file({ stories: [{ unit: "1", title: "Neu", text: "Ciao.", text_de: "Hallo." }, { unit: "2", title: "Zwei", text: "Due.", text_de: "Zwei." }] });
  const r = R.satzpaketImport(f, ictx({ series: true, stories: [{ id: "s1", unit: "1", title: "Alt", text: "Vecchio." }] }));
  assert.deepEqual(J(r.stories.map(s => s.unit)), ["2"]);
  assert.deepEqual(J(r.skipped.chapterUnits), ["1"]);
  assert.match(R.satzpaketSummary(r), /Unit 1 hat schon ein Kapitel, zum Ersetzen erst das alte löschen/);
});
test("Antwortdatei in Fortsetzungs-Set: zwei Geschichten zur selben Unit in der Datei ergeben nur ein Kapitel", () => {
  const f = file({ stories: [{ unit: "2", title: "A", text: "Uno.", text_de: "Eins." }, { unit: "2", title: "B", text: "Due.", text_de: "Zwei." }] });
  const r = R.satzpaketImport(f, ictx({ series: true }));
  assert.equal(r.stories.length, 1);
  assert.deepEqual(J(r.skipped.chapterUnits), ["2"]);
});
test("Antwortdatei in Fortsetzungs-Set: Fragen zu einer vorhandenen Geschichte werden weiter nachgetragen", () => {
  const q = [{ q: "Wer?", options: ["a", "b", "c"], answer: 0, quote: "" }];
  const r = R.satzpaketImport(file({ stories: [{ unit: "1", title: "Alt", text: "Vecchio.", text_de: "Alt.", questions: q }] }), ictx({ series: true, stories: [{ id: "s1", unit: "1", title: "Alt", text: "Vecchio." }] }));
  assert.equal(r.storyQuestions.length, 1);
  assert.equal(r.skipped.chapterUnits.length, 0);
});
test("Sets ohne Fortsetzung: eine zweite Geschichte zur Unit bleibt erlaubt (wie bisher)", () => {
  const f = file({ stories: [{ unit: "1", title: "Neu", text: "Ciao.", text_de: "Hallo." }] });
  const r = R.satzpaketImport(f, ictx({ stories: [{ id: "s1", unit: "1", title: "Alt", text: "Vecchio." }] }));
  assert.equal(r.stories.length, 1);
  assert.equal(r.skipped.chapterUnits.length, 0);
});
test("Function: Zielgruppe wird nie geraten (Konzept und Kapitel brauchen sie)", () => {
  const f = fs.readFileSync(path.join(__dirname, "..", "supabase/functions/vokabeln-saetze/index.ts"), "utf8");
  assert.ok(/concept && !briefIn!\.audience/.test(f));
  assert.ok(/chapterIn && !chapterIn\.set_audience && !chapterIn\.concept\.audience/.test(f));
  assert.ok(/set_audience/.test(f));
});
