// Tests für F149 (Sätze und Geschichten per JSON-Datei): satzpaketExport/satzpaketImport in js/shared/rules.js
const test = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const fs = require("node:fs");
const path = require("node:path");

const ctx = vm.createContext({});
for (const f of ["js/shared/dates.js", "js/shared/rules.js"]) vm.runInContext(fs.readFileSync(path.join(__dirname, "..", f), "utf8"), ctx, { filename: f });
const R = vm.runInContext(`({ satzpaketExport, satzpaketImport, satzpaketSummary, SATZPAKET_FORMAT })`, ctx);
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
  assert.equal(JSON.stringify(Object.keys(e.woerter[0]).sort()), JSON.stringify(["de", "en", "hint", "id", "unit", "vorhandene_saetze"]));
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
