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

// F183: Lernpaket mit Wörtern, Sätzen und Geschichten
test("Lernpaket: Wörter, Sätze, Geschichten nur der benutzten Units, in Pfad-Reihenfolge, mit Lücken", () => {
  const tpl = T("a", 1, "A1", "it-a1", { series_id: null, stage_no: null, steps: [{ deck: "it-a1", unit: "2" }, { deck: "it-a1", unit: "1" }] });
  const content = { "it-a1": {
    words: [
      { id: "u1-ciao", unit: "1", en: "ciao", de: "hallo", hint: null, example: "Ciao!", example_de: null, sort: 1 },
      { id: "u2-casa", unit: "2", en: "casa", de: "Haus", sort: 1, past: null, participle: null },
      { id: "u3-x", unit: "3", en: "x", de: "y", sort: 1 },
    ],
    sentences: [{ text: "Ciao a tutti", text_de: "Hallo zusammen", word_ids: ["u1-ciao", "u3-x"] }, { text: "nur fremd", word_ids: ["u3-x"] }],
    stories: [{ id: "s1", unit: "2", title: "Haus", text: "La casa.", text_de: "Das Haus.", status: "approved", questions: [{ q: "?" }] }, { id: "s2", unit: "3", title: "weg", text: "x" }],
    unitMeta: [{ unit: "1", title: "Begrüßen" }, { unit: "3", title: "weg" }],
  } };
  const d = plain(R.pathExportBuild(null, [tpl], decks, "2027-01-02", content));
  const s = d.sets[0];
  assert.deepEqual(s.woerter.map(w => w.id), ["u2-casa", "u1-ciao"]);
  assert.deepEqual(s.saetze, [{ text: "Ciao a tutti", text_de: "Hallo zusammen", word_ids: ["u1-ciao"] }]);
  assert.deepEqual(s.geschichten.map(g => [g.id, g.status, g.questions.length]), [["s1", "approved", 1]]);
  assert.deepEqual(s.unit_namen, [{ unit: "1", name: "Begrüßen" }]);
  const ciao = s.woerter[1];
  assert.equal(ciao.luecken.uebersetzung, true);      // Hauptsatz ohne Übersetzung
  assert.ok(ciao.luecken.saetze > 0);                   // Satz-Vorrat noch nicht voll
  assert.ok(!("past" in s.woerter[0]));
});

test("Lernpaket: ohne Inhalt bleibt das Format wie F182, mit Inhalt wird es weiter eingelesen", () => {
  const tpl = T("a", 1, "A1", "it-a1", { series_id: null, stage_no: null });
  assert.ok(!("woerter" in plain(R.pathExportBuild(null, [tpl], decks, null)).sets[0]));
  const d = plain(R.pathExportBuild(null, [tpl], decks, null, { "it-a1": { words: [{ id: "w", unit: "1", en: "a", de: "b" }], sentences: [], stories: [], unitMeta: [] } }));
  assert.equal(d.sets[0].woerter.length, 1);
  const r = plain(R.pathExportParse(d, ["it-a1"], decks));
  assert.ok(r.ok, r.problem); assert.equal(r.pfade[0].id, "a");
});

test("Lernpaket: Eltern bekommen nur Inhalte eigener Sets, der Betreiber alles", () => {
  const ctx2 = vm.createContext({});
  for (const f of ["js/shared/dates.js", "js/shared/rules.js", "js/shared/pfad-editor.js"]) vm.runInContext(fs.readFileSync(path.join(__dirname, "..", f), "utf8"), ctx2, { filename: f });
  const sel = (o) => plain(vm.runInContext(`peContentDecks`, ctx2)([T("a", 1, "A1", "mein"), T("b", 2, "A2", "fremd"), T("c", 3, "B1", "premium")].map(t => ({ ...t, steps: [{ deck: "mein", unit: "1" }, { deck: "fremd", unit: "1" }, { deck: "premium", unit: "1" }] })).slice(0, 1),
    [{ id: "mein", owner_account: "k1" }, { id: "fremd", owner_account: "k2", visibility: "shared" }, { id: "premium", owner_account: "k2", visibility: "premium" }], o));
  assert.deepEqual(sel({ accountId: "k1" }), ["mein"]);
  assert.deepEqual(sel({ operator: true }), ["mein", "fremd", "premium"]);
  // Betreiber: auch ein Set, das in der Set-Liste der Seite fehlt (privat, nicht geteilt)
  assert.deepEqual(plain(vm.runInContext(`peContentDecks`, ctx2)([{ steps: [{ deck: "privat", unit: "1" }] }], [], { operator: true })), ["privat"]);
  assert.deepEqual(plain(vm.runInContext(`peContentDecks`, ctx2)([{ steps: [{ deck: "privat", unit: "1" }] }], [], { accountId: "k1" })), []);
  const tpl = T("a", 1, "A1", "it-a1", { series_id: null, stage_no: null, steps: [{ deck: "it-a1", unit: "1" }, { deck: "it-a2", unit: "1" }] });
  const d = plain(R.pathExportBuild(null, [tpl], decks, null, { "it-a1": { words: [{ id: "w", unit: "1", en: "a", de: "b" }], sentences: [], stories: [], unitMeta: [] } }));
  assert.equal(d.sets[0].woerter.length, 1); assert.ok(!d.sets[0].ohne_inhalt);
  assert.equal(d.sets[1].ohne_inhalt, true); assert.ok(!("woerter" in d.sets[1])); assert.deepEqual(d.sets[1].units, ["1"]);
});
