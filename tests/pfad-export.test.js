// Tests für den Export und das Einlesen von Lernpfaden (F182): Format "vokabelheft-lernpfad", Runde Export → Einlesen.
const test = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const fs = require("node:fs");
const path = require("node:path");

const ctx = vm.createContext({});
for (const f of ["js/shared/dates.js", "js/shared/rules.js"])
  vm.runInContext(fs.readFileSync(path.join(__dirname, "..", f), "utf8"), ctx, { filename: f });
const plain = x => JSON.parse(JSON.stringify(x));
const R = vm.runInContext(`({ pathExportBuild, pathExportParse, pathExportName, PATH_EXPORT_FORMAT })`, ctx);

const decks = [{ id: "it-a1", name: "Italienisch A1", lang: "it-IT", lang_name: "Italienisch" }, { id: "it-a2", name: "Italienisch A2", lang: "it-IT", lang_name: "Italienisch" }];
const T = (id, no, level, deck, extra) => ({ id, title: "Reise " + level, lang: "it", level, goal: "reise", series_id: "it-reise", stage_no: no, next_id: null, focus: null,
  steps: [{ deck, unit: "1" }, { deck, unit: "2", typ: "grammatik", erklaerung: "Präsens" }], ...extra });
const series = { id: "it-reise", title: "Italienisch für die Reise", lang: "it", goal: "reise", description: "Von A1 bis B2" };
const stages = [T("it-a2-reise", 2, "A2", "it-a2"), T("it-a1-reise", 1, "A1", "it-a1")];

test("Export: Serie in Etappen-Reihenfolge, Sets mit Units, kein next_id", () => {
  const d = plain(R.pathExportBuild(series, stages, decks, "2027-01-02"));
  assert.equal(d.format, "vokabelheft-lernpfad"); assert.equal(d.version, 1); assert.equal(d.exportiert, "2027-01-02");
  assert.deepEqual(d.pfade.map(p => p.id), ["it-a1-reise", "it-a2-reise"]);
  assert.equal(d.serie.title, "Italienisch für die Reise");
  assert.ok(d.pfade.every(p => !("next_id" in p)));
  assert.deepEqual(d.pfade[0].steps, [{ deck: "it-a1", unit: "1" }, { deck: "it-a1", unit: "2", typ: "grammatik", erklaerung: "Präsens" }]);
  assert.deepEqual(d.sets.map(s => [s.id, s.name, s.units]), [["it-a1", "Italienisch A1", ["1", "2"]], ["it-a2", "Italienisch A2", ["1", "2"]]]);
});

test("Export: einzelner Pfad behält next_id und Gewichtung, ohne Serie", () => {
  const t = T("x", 1, "A1", "it-a1", { series_id: null, stage_no: null, next_id: "y", focus: { lesen: 2, hoeren: 1, schreiben: 0 } });
  const d = plain(R.pathExportBuild(null, [t], decks, null));
  assert.equal(d.serie, null); assert.equal(d.pfade[0].next_id, "y"); assert.deepEqual(d.pfade[0].focus, { lesen: 2, hoeren: 1, schreiben: 0 });
  assert.equal(R.pathExportName(null, [t]), "lernpfad-x.json");
  assert.equal(R.pathExportName(series, stages), "lernpfad-it-reise.json");
});

test("Runde: Export einlesen ergibt dieselben Pfade und die Serie", () => {
  const d = plain(R.pathExportBuild(series, stages, decks, "2027-01-02"));
  const r = plain(R.pathExportParse(JSON.parse(JSON.stringify(d)), ["it-a1", "it-a2"], decks));
  assert.ok(r.ok, r.problem);
  assert.deepEqual(r.pfade.map(p => p.id), ["it-a1-reise", "it-a2-reise"]);
  assert.equal(r.serie.id, "it-reise"); assert.equal(r.serie.goal, "reise");
  assert.equal(r.pfade[0].steps[1].erklaerung, "Präsens");
});

test("Einlesen: einzelne Pfad-Datei wie bisher, Fehler werden genannt", () => {
  const one = { id: "es-a1", title: "Spanisch", lang: "es", level: "A1", goal: "reise", steps: [{ deck: "d", unit: "1" }] };
  const ok = plain(R.pathExportParse(one, ["d"], []));
  assert.ok(ok.ok); assert.equal(ok.serie, null); assert.equal(ok.pfade.length, 1);
  assert.match(R.pathExportParse(one, ["x"], []).problem, /gibt es nicht/);
  assert.match(R.pathExportParse({ format: "anderes" }, [], []).problem, /keine Lernpfad-Datei/);
  assert.match(R.pathExportParse({ format: "vokabelheft-lernpfad", version: 2, pfade: [one] }, ["d"], []).problem, /Version/);
  assert.match(R.pathExportParse({ format: "vokabelheft-lernpfad", version: 1, pfade: [] }, ["d"], []).problem, /keinen Pfad/);
  assert.match(R.pathExportParse({ format: "vokabelheft-lernpfad", version: 1, pfade: [one, one] }, ["d"], []).problem, /zweimal/);
});

test("Einlesen: unbekannte Set-Id wird über den Namen aus sets gefunden", () => {
  const d = plain(R.pathExportBuild(null, [T("a", 1, "A1", "alt-id", { series_id: null, stage_no: null })], [{ id: "alt-id", name: "Italienisch A1" }], null));
  const r = plain(R.pathExportParse(d, ["it-a1"], decks));
  assert.ok(r.ok, r.problem); assert.equal(r.pfade[0].steps[0].deck, "it-a1");
});

test("Einlesen: Serie mit anderer Sprache einer Etappe wird abgelehnt", () => {
  const d = plain(R.pathExportBuild(series, stages, decks, null)); d.pfade[0].lang = "es";
  assert.match(R.pathExportParse(d, ["it-a1", "it-a2"], decks).problem, /Sprache/);
});
