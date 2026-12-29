// Tests für große Pfade mit Etappen (F140): Wegleiste, Gesamtfortschritt, Auswahl. Die Datenbankseite prüft supabase/tests/pfad-serien.sql.
const test = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const fs = require("node:fs");
const path = require("node:path");

const ctx = vm.createContext({});
for (const f of ["js/shared/dates.js", "js/shared/rules.js"])
  vm.runInContext(fs.readFileSync(path.join(__dirname, "..", f), "utf8"), ctx, { filename: f });
const plain = x => JSON.parse(JSON.stringify(x));
const R = vm.runInContext(`({ pathSeriesMap, pathSeriesText, pathSeriesTotalText, pathStagesOf, pathChoices })`, ctx);

const steps = n => Array.from({ length: n }, (_, i) => ({ deck: "d", unit: String(i + 1) }));
const T = (id, no, level, n, extra) => ({ id, title: "Reise " + level, level, steps: steps(n), series_id: "it", stage_no: no, owner_account: null, ...extra });
const stages = [T("b1", 3, "B1", 10), T("a1", 1, "A1", 10), T("b2", 4, "B2", 8), T("a2", 2, "A2", 12)];   // absichtlich durcheinander

test("Wegleiste: laufende Etappe, geschaffte und kommende", () => {
  const m = plain(R.pathSeriesMap(stages, "a2", ["a1"], 3, false));
  assert.deepEqual(m.stages.map(x => [x.label, x.state]), [["A1", "done"], ["A2", "cur"], ["B1", "todo"], ["B2", "todo"]]);
  assert.equal(m.no, 2); assert.equal(m.count, 4);
  assert.equal(m.doneUnits, 13); assert.equal(m.totalUnits, 40);
  assert.equal(R.pathSeriesText(m), "Etappe 2 von 4 · A2");
  assert.equal(R.pathSeriesTotalText(m), "Gesamt: 13 von 40 Units");
});
test("Einstieg per Test: Etappen davor sind übersprungen und zählen nicht zum Gesamtweg", () => {
  const m = plain(R.pathSeriesMap(stages, "b1", [], 0, false));
  assert.deepEqual(m.stages.map(x => x.state), ["skipped", "skipped", "cur", "todo"]);
  assert.equal(m.doneUnits, 0); assert.equal(m.totalUnits, 18);
});
test("Laufende Etappe ganz geschafft zählt voll; mehr Units als vorhanden werden gekappt", () => {
  const m = plain(R.pathSeriesMap(stages, "a1", [], 99, true));
  assert.equal(m.stages[0].state, "done"); assert.equal(m.doneUnits, 10);
  assert.equal(plain(R.pathSeriesMap(stages, "a1", [], 99, false)).doneUnits, 10);
});
test("Laufende Etappe nicht im großen Pfad: keine Karte", () => {
  assert.equal(R.pathSeriesMap(stages, "x", [], 0, false), null);
  assert.equal(R.pathSeriesText(null), "");
});
test("Etappen nach Nummer, Auswahl: großer Pfad als ein Eintrag, Einzelpfade bleiben", () => {
  assert.deepEqual(plain(R.pathStagesOf("it", stages).map(t => t.id)), ["a1", "a2", "b1", "b2"]);
  assert.deepEqual(plain(R.pathStagesOf(null, stages)), []);
  const solo = { id: "es-x", title: "Spanisch", level: "A1", steps: steps(2), owner_account: null };
  const own = { id: "eaaaa-1", title: "Eigener", steps: steps(1), owner_account: "acc" };
  const ch = R.pathChoices([...stages, solo, own], [{ id: "it", title: "Italienisch für die Reise" }]);
  assert.deepEqual(plain(ch.map(c => c.key)), ["s:it", "t:es-x", "t:eaaaa-1"]);
  assert.equal(ch[0].stages.length, 4); assert.equal(ch[0].title, "Italienisch für die Reise");
  // Serie unbekannt (Migration fehlt / Serie nicht lesbar): alle Pfade einzeln
  assert.equal(R.pathChoices(stages, []).length, 4);
});
