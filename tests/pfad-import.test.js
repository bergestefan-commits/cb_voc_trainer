// Tests für das Einlesen eines Lernpakets mit Vorschau (F184): packageDiff vergleicht Datei und Datenbank, nichts wird gelöscht.
const test = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const fs = require("node:fs");
const path = require("node:path");

const ctx = vm.createContext({});
for (const f of ["js/shared/dates.js", "js/shared/rules.js"])
  vm.runInContext(fs.readFileSync(path.join(__dirname, "..", f), "utf8"), ctx, { filename: f });
const plain = x => JSON.parse(JSON.stringify(x));
const R = vm.runInContext(`({ packageDiff, packageHasChanges })`, ctx);
const diff = (f, c) => plain(R.packageDiff(f, c));

const W = (id, unit, en, de, extra) => ({ id, unit, en, de, hint: null, example: null, example_de: null, sort: 1, ...extra });
const curDeck = extra => ({ editable: true, words: [W("w1", "1", "ciao", "hallo"), W("w2", "1", "grazie", "danke", { hint: "Dank" }), W("w3", "2", "acqua", "Wasser")],
  sentences: [{ id: "s1", text: "Ciao a tutti", text_de: "", word_ids: ["w1"] }], stories: [{ id: "g1", unit: "1", title: "Am Bahnhof", text: "Testo", text_de: "", status: "draft" }],
  unitMeta: [{ unit: "1", title: "Begrüßen" }], foreignWords: [], foreignStories: [], ...extra });
const file = set => ({ sets: [{ id: "d1", name: "Set", units: ["1", "2"], ...set }], pfade: [], serie: null });
const cur = extra => ({ decks: { d1: curDeck(extra) }, templates: [], series: [] });

test("Wörter: gleich, geändert, neu; fehlende bleiben", () => {
  const d = diff(file({ woerter: [
    { id: "w1", unit: "1", en: "ciao", de: "hallo", hint: "" },
    { id: "w2", unit: "1", en: "grazie", de: "vielen Dank" },
    { id: "w9", unit: "3", en: "pane", de: "Brot" }] }), cur());
  const s = d.sets[0];
  assert.equal(s.words.gleich, 1); assert.equal(s.words.aendern.length, 1); assert.deepEqual(s.words.aendern[0].changes, ["de"]);
  assert.deepEqual(s.words.aendern[0].row, { id: "w2", de: "vielen Dank" });
  assert.equal(s.words.neu.length, 1); assert.equal(s.words.neu[0].row.deck, "d1"); assert.equal(s.words.neu[0].newUnit, true); assert.ok(s.words.neu[0].row.sort > 1);
  assert.equal(s.words.bleiben, 1);   // acqua fehlt in der Datei und bleibt
});
test("Wort mit neuer Id, aber gleicher Unit und gleichem Wort behält die alte Id; Sätze folgen", () => {
  const d = diff(file({ woerter: [{ id: "neu-id", unit: "1", en: "ciao", de: "hallo" }], saetze: [{ text: "Ciao, Anna", text_de: "Hallo, Anna", word_ids: ["neu-id"] }] }), cur());
  const s = d.sets[0];
  assert.equal(s.words.neu.length, 0); assert.equal(s.words.gleich, 1);
  assert.deepEqual(s.sentences.neu[0].word_ids, ["w1"]);
});
test("Id eines Worts aus anderem Set wird blockiert, nichts angelegt", () => {
  const d = diff(file({ woerter: [{ id: "x1", unit: "1", en: "nuovo", de: "neu" }] }), cur({ foreignWords: ["x1"] }));
  assert.equal(d.sets[0].words.neu.length, 0); assert.equal(d.sets[0].words.blockiert.length, 1);
});
test("Leere Pflichtfelder löschen nichts", () => {
  const d = diff(file({ woerter: [{ id: "w1", unit: "1", en: "ciao", de: "" }] }), cur());
  assert.equal(d.sets[0].words.blockiert.length, 1); assert.equal(d.sets[0].words.aendern.length, 0);
});
test("Archiviertes Wort kommt zurück, wird angezeigt", () => {
  const c = cur(); c.decks.d1.words[0].archived_at = "2027-01-01";
  const d = diff(file({ woerter: [{ id: "w1", unit: "1", en: "ciao", de: "hallo" }] }), c);
  assert.equal(d.sets[0].words.aendern[0].back, true); assert.equal(d.sets[0].words.aendern[0].row.archived_at, null);
});
test("Unit-Namen, Sätze, Geschichten", () => {
  const d = diff(file({ woerter: [{ id: "w1", unit: "1", en: "ciao", de: "hallo" }],
    unit_namen: [{ unit: "1", name: "Begrüßen" }, { unit: "2", name: "Essen" }, { unit: "1", name: "" }],
    saetze: [{ text: "Ciao a tutti", text_de: "Hallo zusammen", word_ids: ["w1"] }, { text: "Mai", word_ids: ["unbekannt"] }],
    geschichten: [{ id: "g1", unit: "1", title: "Am Bahnhof", text: "Testo", status: "approved" }, { id: "g2", unit: "2", title: "Neu", text: "Nuovo" }] }), cur());
  const s = d.sets[0];
  assert.equal(s.units.gleich, 1); assert.equal(s.units.neu.length, 1);
  assert.equal(s.sentences.aendern.length, 1); assert.equal(s.sentences.aendern[0].text_de, "Hallo zusammen"); assert.equal(s.sentences.blockiert, 1);
  assert.deepEqual(s.stories.aendern[0].row, { status: "approved" }); assert.equal(s.stories.neu.length, 1); assert.equal(s.stories.neu[0].row.status, "draft");
});
test("Sperre und Verweis: nichts als neu, geändert oder fehlend", () => {
  const f = { sets: [{ id: "d1", units: ["1"], woerter: [{ id: "n", unit: "1", en: "a", de: "b" }] }, { id: "d2", units: ["1"], ohne_inhalt: true }], pfade: [], serie: null };
  const d = diff(f, { decks: { d1: curDeck({ editable: false, why: "Starter-Set" }), d2: curDeck() }, templates: [], series: [] });
  assert.equal(d.sets[0].state, "gesperrt"); assert.equal(d.sets[1].state, "verweis");
  for (const s of d.sets) { assert.equal(s.words.neu.length + s.words.aendern.length + s.words.bleiben, 0); }
  assert.equal(R.packageHasChanges(d), false);
});
test("Pfade und Serie: Etappen, die fehlen, werden gemeldet", () => {
  const step = [{ deck: "d1", unit: "1" }];
  const f = { sets: [], serie: { id: "s", title: "S", lang: "it", goal: "reise", description: null }, pfade: [{ id: "a", title: "A", lang: "it", level: "A1", goal: "reise", steps: step, focus: null }, { id: "n", title: "N", lang: "it", level: "A2", goal: "reise", steps: step, focus: null }] };
  const c = { decks: {}, series: [{ id: "s", title: "S", lang: "it", goal: "reise", description: null }],
    templates: [{ id: "a", title: "A alt", lang: "it", level: "A1", goal: "reise", steps: step, focus: null, series_id: "s" }, { id: "b", title: "B", lang: "it", steps: step, series_id: "s" }] };
  const d = diff(f, c);
  assert.equal(d.paths.neu.length, 1); assert.deepEqual(d.paths.aendern[0].changes, ["Titel"]);
  assert.deepEqual(d.removed.map(t => t.id), ["b"]); assert.equal(d.series.status, "gleich");
  assert.equal(R.packageHasChanges(d), true);
});
test("Erneutes Einlesen derselben Datei ändert nichts", () => {
  const d = diff(file({ woerter: [{ id: "w1", unit: "1", en: "ciao", de: "hallo" }, { id: "w2", unit: "1", en: "grazie", de: "danke", hint: "Dank" }], unit_namen: [{ unit: "1", name: "Begrüßen" }], saetze: [{ text: "Ciao a tutti", text_de: "", word_ids: ["w1"] }], geschichten: [{ id: "g1", unit: "1", title: "Am Bahnhof", text: "Testo", status: "draft" }] }), cur());
  assert.equal(R.packageHasChanges(d), false);
});

test("piApplyContent schreibt in der richtigen Reihenfolge, ohne zu löschen", async () => {
  const calls = [];
  const q = (table) => { const o = { table, op: null, arg: null };
    const api = { insert: a => { o.op = "insert"; o.arg = a; return api; }, update: a => { o.op = "update"; o.arg = a; return api; }, upsert: a => { o.op = "upsert"; o.arg = a; return api; },
      eq: () => api, select: () => api, then: (res) => { calls.push(o); res({ error: null, data: [{ id: "x" }] }); } };
    return api; };
  const c2 = vm.createContext({ sb: { from: q }, crypto: { randomUUID: (() => { let n = 0; return () => "uuid" + (++n); })() }, console });
  vm.runInContext(fs.readFileSync(path.join(__dirname, "..", "js/shared/pfad-import.js"), "utf8").replace(/^const PI_/gm, "var PI_"), c2);
  const d = diff(file({ woerter: [{ id: "w2", unit: "1", en: "grazie", de: "vielen Dank" }, { id: "w9", unit: "3", en: "pane", de: "Brot" }], unit_namen: [{ unit: "3", name: "Essen" }],
    saetze: [{ text: "Pane fresco", text_de: "Frisches Brot", word_ids: ["w9"] }], geschichten: [{ id: "g7", unit: "3", title: "Bäcker", text: "Testo" }] }), cur());
  const r = await vm.runInContext("piApplyContent", c2)(d, () => {});
  assert.equal(r.ok, true);
  assert.deepEqual(calls.map(x => x.table + ":" + x.op), ["vocab:insert", "vocab:update", "deck_units:upsert", "vocab_sentences:insert", "sentence_words:insert", "stories:insert"]);
  assert.ok(!calls.some(x => x.op === "delete"));
  assert.equal(calls[1].arg.id, undefined);
});

test("Derselbe Satztext an zwei Wörtern: unveränderter Export zeigt keine Änderung", () => {
  const c = cur(); c.decks.d1.sentences = [{ id: "s1", text: "Parlo un po' di italiano.", text_de: "Ich spreche ein bisschen Italienisch.", word_ids: ["w1"] }, { id: "s2", text: "Parlo un po' di italiano.", text_de: "Ich spreche ein bisschen Italienisch.", word_ids: ["w2"] }];
  const f = file({ woerter: [{ id: "w1", unit: "1", en: "ciao", de: "hallo" }, { id: "w2", unit: "1", en: "grazie", de: "danke", hint: "Dank" }],
    saetze: [{ text: "Parlo un po' di italiano.", text_de: "Ich spreche ein bisschen Italienisch.", word_ids: ["w2"] }, { text: "Parlo un po' di italiano.", text_de: "Ich spreche ein bisschen Italienisch.", word_ids: ["w1"] }] });
  const s = diff(f, c).sets[0].sentences;
  assert.equal(s.gleich, 2); assert.equal(s.aendern.length, 0); assert.equal(s.neu.length, 0); assert.equal(s.blockiert, 0);
});
test("Geschichten: Fragen in anderer Schlüssel-Reihenfolge gelten als gleich", () => {
  const c = cur(); c.decks.d1.stories[0].questions = [{ q: "Wo?", options: ["a", "b", "c"], answer: 1 }];
  const f = file({ geschichten: [{ id: "g1", unit: "1", title: "Am Bahnhof", text: "Testo", questions: [{ answer: 1, options: ["a", "b", "c"], q: "Wo?" }] }] });
  assert.equal(diff(f, c).sets[0].stories.gleich, 1);
  const g = file({ geschichten: [{ id: "g1", unit: "1", title: "Am Bahnhof", text: "Testo", questions: [{ answer: 2, options: ["a", "b", "c"], q: "Wo?" }] }] });
  assert.equal(diff(g, c).sets[0].stories.aendern.length, 1);
});
