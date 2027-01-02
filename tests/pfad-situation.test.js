// Tests für Titel, Situation und Kann-Sätze je Pfad-Schritt (F186): Prüfung, Export, Zusammenführen und Vergleich in js/shared/rules.js.
// Die Datenbankseite prüft supabase/tests/pfad-situation.sql.
const test = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const fs = require("node:fs");
const path = require("node:path");

const ctx = vm.createContext({});
for (const f of ["js/shared/dates.js", "js/shared/rules.js"])
  vm.runInContext(fs.readFileSync(path.join(__dirname, "..", f), "utf8"), ctx, { filename: f });
const R = vm.runInContext(`({ pathTemplateCheck, pathExportBuild, pathExportParse, pathMergeSteps, pathExtrasChanged, pathEditorSteps, PATH_KANN_MAX })`, ctx);
const same = (a, b) => assert.equal(JSON.stringify(a), JSON.stringify(b));
const tpl = steps => ({ id: "it-x", title: "X", lang: "it", level: "A1", goal: "reise", steps });

test("Titel, Situation und Kann-Sätze werden angenommen und getrimmt", () => {
  const r = R.pathTemplateCheck(tpl([{ deck: "d", unit: "1", titel: " Zimmer ", situation: " Du kommst an. ", kann: [" Ich kann buchen. ", ""] }, { deck: "d", unit: "2" }]), ["d"]);
  assert.equal(r.ok, true, r.problem);
  same(r.value.steps, [{ deck: "d", unit: "1", typ: "vokabeln", titel: "Zimmer", situation: "Du kommst an.", kann: ["Ich kann buchen."] }, { deck: "d", unit: "2", typ: "vokabeln" }]);
});
test("leere Angaben entfallen, ohne Angaben bleibt der Schritt wie bisher", () => {
  const r = R.pathTemplateCheck(tpl([{ deck: "d", unit: "1", titel: " ", situation: "", kann: [] }]), ["d"]);
  assert.equal(r.ok, true);
  same(r.value.steps, [{ deck: "d", unit: "1", typ: "vokabeln" }]);
});
test("zu lange oder falsche Angaben werden abgelehnt", () => {
  const bad = s => R.pathTemplateCheck(tpl([{ deck: "d", unit: "1", ...s }]), ["d"]).ok;
  assert.equal(bad({ titel: "a".repeat(61) }), false);
  assert.equal(bad({ situation: "a".repeat(241) }), false);
  assert.equal(bad({ kann: ["1", "2", "3", "4", "5", "6"] }), false);
  assert.equal(bad({ kann: ["a".repeat(101)] }), false);
  assert.equal(bad({ kann: "Ich kann" }), false);
  assert.equal(bad({ kann: [5] }), false);
  assert.equal(bad({ titel: 5 }), false);
  assert.equal(bad({ titel: "a".repeat(60), situation: "a".repeat(240), kann: ["a".repeat(100), "b", "c", "d", "e"] }), true);
});
test("Export nimmt die Angaben mit und die Datei lässt sich wieder einlesen", () => {
  const t = { ...tpl([{ deck: "d", unit: "1", titel: "Zimmer", situation: "S", kann: ["A", "B"] }, { deck: "d", unit: "2" }]), steps: [{ deck: "d", unit: "1", titel: "Zimmer", situation: "S", kann: ["A", "B"] }, { deck: "d", unit: "2" }] };
  const file = R.pathExportBuild(null, [t], [{ id: "d", name: "D", lang: "it-IT", lang_name: "Italienisch" }], "2027-01-02");
  same(file.pfade[0].steps, [{ deck: "d", unit: "1", titel: "Zimmer", situation: "S", kann: ["A", "B"] }, { deck: "d", unit: "2" }]);
  const back = R.pathExportParse(JSON.parse(JSON.stringify(file)), ["d"]);
  assert.equal(back.ok, true, back.problem);
  same(back.pfade[0].steps[0].kann, ["A", "B"]);
});
test("ältere Dateien ohne die Felder löschen vorhandene Angaben nicht", () => {
  const old = [{ deck: "d", unit: "1", titel: "Zimmer", situation: "S", kann: ["A"] }, { deck: "d", unit: "2" }];
  const fresh = [{ deck: "d", unit: "2", typ: "vokabeln" }, { deck: "d", unit: "1", typ: "vokabeln" }];
  const m = R.pathMergeSteps(old, fresh);
  same(m[1], { deck: "d", unit: "1", typ: "vokabeln", titel: "Zimmer", situation: "S", kann: ["A"] });
  assert.equal(R.pathExtrasChanged(old, fresh), false);
  // eine neue Angabe ist eine Änderung, ein anderer Wert auch
  assert.equal(R.pathExtrasChanged(old, [{ deck: "d", unit: "2", situation: "neu" }]), true);
  assert.equal(R.pathExtrasChanged(old, [{ deck: "d", unit: "1", titel: "Anders" }]), true);
  assert.equal(R.pathExtrasChanged(old, [{ deck: "d", unit: "1", titel: "Zimmer", situation: "S", kann: ["A"] }]), false);
});
test("die Radreise-Datei im Projektordner bleibt gültig (wenn vorhanden)", () => {
  const p = "/mnt/project-files/italienisch/radreise/radreise-lernpaket-situationen.json";
  if (!fs.existsSync(p)) return;
  const r = R.pathExportParse(JSON.parse(fs.readFileSync(p, "utf8")));
  assert.equal(r.ok, true, r.problem);
  assert.equal(r.pfade[0].steps.length, 21);
  assert.ok(r.pfade[0].steps.every(s => s.titel && s.situation && s.kann.length >= 3));
});
test("Editor: laden, eine Situation ändern, speichern – alle übrigen Angaben bleiben (auch bei Grammatik und Kopie)", () => {
  const stored = tpl([
    { deck: "d", unit: "1", titel: "Eins", situation: "S1", kann: ["A1", "B1"] },
    { deck: "d", unit: "2", typ: "grammatik", erklaerung: "Regel", titel: "Zwei", kann: ["A2"] },
    { deck: "d", unit: "3", situation: "S3" },
    { deck: "d", unit: "4" }]);
  const steps = R.pathEditorSteps(stored);          // so öffnet peOpen den Pfad (auch als Kopie)
  same(steps[0].kann, ["A1", "B1"]); assert.equal(steps[1].erklaerung, "Regel");
  steps[2].situation = "S3 neu";                     // eine Angabe im Editor ändern
  const r = R.pathTemplateCheck({ ...stored, steps }, ["d"]);
  assert.equal(r.ok, true, r.problem);
  same(r.value.steps, [
    { deck: "d", unit: "1", typ: "vokabeln", titel: "Eins", situation: "S1", kann: ["A1", "B1"] },
    { deck: "d", unit: "2", typ: "grammatik", erklaerung: "Regel", titel: "Zwei", kann: ["A2"] },
    { deck: "d", unit: "3", typ: "vokabeln", situation: "S3 neu" },
    { deck: "d", unit: "4", typ: "vokabeln" }]);
  // Vorschlag „Units ersetzen“: Units, die bleiben, behalten ihre Angaben
  const merged = R.pathMergeSteps(steps, [{ deck: "d", unit: "3", typ: "vokabeln" }, { deck: "d", unit: "9", typ: "vokabeln" }]);
  assert.equal(merged[0].situation, "S3 neu"); assert.equal(merged[1].situation, undefined);
});
