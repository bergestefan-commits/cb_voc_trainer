// Tests für F153 (ein Knopf „Sätze erzeugen“): satzPlan/satzPlanText in js/shared/rules.js
const test = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const fs = require("node:fs");
const path = require("node:path");
const ctx = vm.createContext({});
for (const f of ["js/shared/dates.js", "js/shared/rules.js"]) vm.runInContext(fs.readFileSync(path.join(__dirname, "..", f), "utf8"), ctx, { filename: f });
const R = vm.runInContext("({ satzPlan, satzPlanText, SATZ_VORRAT_MIN })", ctx);
const words = [
  { id: "a" },                                              // kein Satz
  { id: "b", example: "Ciao!" },                            // Satz ohne Übersetzung
  { id: "c", example: "Ciao!", example_de: "Hallo!" },      // vollständig
];
const on = { hasExample: true, hasExampleDe: true, bank: true };
test("Plan zählt Hauptsätze, Übersetzungen und Vorrat je Wort", () => {
  const p = R.satzPlan(words, { c: [1, 2, 3], b: [1] }, on);
  assert.equal(p.main.length, 1); assert.equal(p.tr.length, 1); assert.equal(p.bank.length, 2); assert.equal(p.total, 4);
  assert.equal(R.satzPlanText(p, on), "Wird erzeugt: 1 Hauptsatz, 1 Übersetzung, Vorrat für 2 Wörter (je 3 Sätze).");
});
test("Eltern (ohne bank) bekommen keinen Vorrat", () => {
  const p = R.satzPlan(words, {}, { hasExample: true, hasExampleDe: true, bank: false });
  assert.equal(p.bank.length, 0); assert.equal(p.total, 2);
});
test("Nichts fehlt: Gesamtzahl 0 und klare Meldung (kein Aufruf)", () => {
  const p = R.satzPlan([words[2]], { c: [1, 2, 3] }, on);
  assert.equal(p.total, 0);
  assert.match(R.satzPlanText(p, on), /^Nichts zu erzeugen.*3 Vorratssätze/);
});
test("Ohne Migration (Spalten fehlen) wird nichts davon geplant", () => {
  const p = R.satzPlan(words, {}, { hasExample: false, hasExampleDe: false, bank: false });
  assert.equal(p.total, 0);
});
