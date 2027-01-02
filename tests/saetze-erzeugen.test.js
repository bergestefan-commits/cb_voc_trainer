// Tests für F153 (ein Knopf „Sätze erzeugen“): satzPlan/satzPlanText in js/shared/rules.js
const test = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const fs = require("node:fs");
const path = require("node:path");
const ctx = vm.createContext({});
for (const f of ["js/shared/dates.js", "js/shared/rules.js"]) vm.runInContext(fs.readFileSync(path.join(__dirname, "..", f), "utf8"), ctx, { filename: f });
const R = vm.runInContext("({ satzPlan, satzPlanText, SATZ_VORRAT_MIN, satzKnown, satzNeed, satzKnownSet, satzAccept })", ctx);
const words = [
  { id: "a" },                                              // kein Satz
  { id: "b", example: "Ciao!" },                            // Satz ohne Übersetzung
  { id: "c", example: "Ciao!", example_de: "Hallo!" },      // vollständig
];
const on = { hasExample: true, hasExampleDe: true, bank: true };
test("satzKnown zählt Hauptsatz und Vorrat zusammen, ohne Doppelte (F173)", () => {
  assert.equal(R.satzKnown({ example: "Ciao!" }, ["ciao! ", "Ah."]), 2);   // derselbe Satz nur einmal
  assert.equal(R.satzKnown({}, []), 0);
  assert.equal(R.satzNeed({ example: "A." }, ["B."]), 1);
  assert.equal(R.satzNeed({ example: "A." }, ["B.", "C.", "D."]), 0);
});
test("Plan: Wörter mit weniger als drei Sätzen (Hauptsatz + Vorrat) kommen in den Vorrat, kein eigener Hauptsatz mehr", () => {
  const p = R.satzPlan(words, { c: [1, 2, 3], b: [1] }, on);
  assert.equal(p.main.length, 0); assert.equal(p.tr.length, 1); assert.equal(p.bank.length, 2); assert.equal(p.total, 3);
  assert.equal(R.satzPlanText(p, on), "Wird erzeugt: 1 Übersetzung, Sätze für 2 Wörter (bis zu 3 je Wort).");
});
test("Hauptsatz zählt zu den drei: Wort mit Hauptsatz und zwei Vorratssätzen ist versorgt", () => {
  const p = R.satzPlan([{ id: "x", example: "A.", example_de: "a" }], { x: ["A.", "B."] }, on);   // A. steht in beiden = ein Satz, also fehlt noch einer
  assert.equal(p.bank.length, 1);
  assert.equal(R.satzPlan([{ id: "x", example: "A.", example_de: "a" }], { x: ["B.", "C."] }, on).bank.length, 0);
});
test("Ohne bank (kein Vorrat) wird nichts geplant", () => {
  const p = R.satzPlan(words, {}, { hasExample: true, hasExampleDe: true, bank: false });
  assert.equal(p.bank.length, 0); assert.equal(p.total, 1);
});
test("Nichts fehlt: Gesamtzahl 0 und klare Meldung (kein Aufruf)", () => {
  const p = R.satzPlan([words[2]], { c: [1, 2, 3] }, on);
  assert.equal(p.total, 0);
  assert.match(R.satzPlanText(p, on), /^Nichts zu erzeugen.*3 Sätze/);
});
test("Ohne Migration (Spalten fehlen) wird nichts davon geplant", () => {
  const p = R.satzPlan(words, {}, { hasExample: false, hasExampleDe: false, bank: false });
  assert.equal(p.total, 0);
});

test("satzAccept: schon vorhandene und doppelte Sätze kommen nicht nochmal, je Wort höchstens so viele wie fehlen (F173)", () => {
  const w = { id: "a", example: "The cat sleeps." };
  const need = new Map([["a", R.satzNeed(w, ["B."])]]), known = new Map([["a", R.satzKnownSet(w, ["B."])]]);
  assert.equal(need.get("a"), 1);
  const out = R.satzAccept([
    { text: "the cat sleeps. ", text_de: "x", word_ids: ["a"] },   // Hauptsatz nochmal
    { text: "b.", text_de: "x", word_ids: ["a"] },                // Vorratssatz nochmal
    { text: "C.", text_de: "c", word_ids: ["a"] },                // neu
    { text: "D.", text_de: "d", word_ids: ["a"] },                // zu viel
  ], need, known);
  assert.equal(out.map(s => s.text).join("|"), "C.");
  assert.equal(need.get("a"), 0);
  assert.equal(R.satzAccept([{ text: "C.", word_ids: ["a"] }], need, known).length, 0);   // und ein zweites Mal auch nicht
});
