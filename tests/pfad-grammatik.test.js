// Tests für Grammatik-Schritte im Lernpfad (F102): Prüfung der Pfad-Datei und pathSteps in js/shared/rules.js.
// Die Datenbankseite prüft supabase/tests/pfad-grammatik.sql.
const test = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const fs = require("node:fs");
const path = require("node:path");

const ctx = vm.createContext({});
for (const f of ["js/shared/dates.js", "js/shared/rules.js"])
  vm.runInContext(fs.readFileSync(path.join(__dirname, "..", f), "utf8"), ctx, { filename: f });
const R = vm.runInContext(`({ pathTemplateCheck, pathSteps, pathIsGrammar, PATH_STEP_TYPES, PATH_EXPLAIN_MAX })`, ctx);
const same = (a, b) => assert.equal(JSON.stringify(a), JSON.stringify(b));
const tpl = steps => ({ id: "en-gram", title: "Grammatik", lang: "en", level: "A1", goal: "schule", steps });

test("Grammatik-Schritt mit Erklärung wird angenommen und getrimmt", () => {
  const r = R.pathTemplateCheck(tpl([{ deck: "d1", unit: "1" }, { deck: "d1", unit: "2", typ: "grammatik", erklaerung: "  he/she/it bekommt ein -s.  " }]), ["d1"]);
  assert.equal(r.ok, true, r.problem);
  same(r.value.steps, [{ deck: "d1", unit: "1", typ: "vokabeln" }, { deck: "d1", unit: "2", typ: "grammatik", erklaerung: "he/she/it bekommt ein -s." }]);
});
test("leere Erklärung entfällt, bei Vokabel-Schritten wird sie ignoriert", () => {
  const r = R.pathTemplateCheck(tpl([{ deck: "d1", unit: "1", typ: "grammatik", erklaerung: "  " }, { deck: "d1", unit: "2", erklaerung: "x" }]), ["d1"]);
  assert.equal(r.ok, true);
  same(r.value.steps, [{ deck: "d1", unit: "1", typ: "grammatik" }, { deck: "d1", unit: "2", typ: "vokabeln" }]);
});
test("unbekannter Typ, zu lange oder falsche Erklärung werden abgelehnt", () => {
  assert.equal(R.pathTemplateCheck(tpl([{ deck: "d1", unit: "1", typ: "video" }]), ["d1"]).ok, false);
  const long = R.pathTemplateCheck(tpl([{ deck: "d1", unit: "1", typ: "grammatik", erklaerung: "a".repeat(R.PATH_EXPLAIN_MAX + 1) }]), ["d1"]);
  assert.equal(long.ok, false); assert.match(long.problem, /zu lang/);
  assert.equal(R.pathTemplateCheck(tpl([{ deck: "d1", unit: "1", typ: "grammatik", erklaerung: 5 }]), ["d1"]).ok, false);
});
test("pathSteps behält Vokabel- und Grammatik-Schritte, ältere Pfade ohne typ gelten als Vokabeln", () => {
  const steps = R.pathSteps({ steps: [{ deck: "d", unit: "1" }, { deck: "d", unit: "2", typ: "grammatik" }, { deck: "d", unit: "3", typ: "video" }] });
  assert.equal(steps.length, 2);
  assert.equal(R.pathIsGrammar(steps[0]), false);
  assert.equal(R.pathIsGrammar(steps[1]), true);
});
