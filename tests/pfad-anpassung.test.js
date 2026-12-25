// Tests für Erkennung „zu leicht / zu schwer“ und Sprungtest (F123). Die Datenbankseite prüft supabase/tests/pfad-anpassung.sql.
const test = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const fs = require("node:fs");
const path = require("node:path");

const ctx = vm.createContext({});
for (const f of ["js/shared/dates.js", "js/shared/rules.js"])
  vm.runInContext(fs.readFileSync(path.join(__dirname, "..", f), "utf8"), ctx, { filename: f });
const R = vm.runInContext(`({ pathUnitStats, pathSignal, pathJumpPlan, pathJumpPassed, pathReportText, pathAdjustOptions, PATH_JUMP_SIZE, PATH_JUMP_MIN, PATH_JUMP_UNITS })`, ctx);
const plain = x => JSON.parse(JSON.stringify(x));

// n Wörter, davon right mit erster Antwort richtig (Erkennen); recall optional
const unit = (key, n, right, o = {}) => ({ key, ...plain(R.pathUnitStats(Array.from({ length: n }, (_, i) => ({
  recognize: { box: o.box == null ? 2 : o.box, right_count: 1, wrong_count: i < right ? 0 : (o.wrong == null ? 1 : o.wrong), first_ok: i < right ? 1 : 0 },
  recall: o.recall ? { box: 1, right_count: 1, wrong_count: 0, first_ok: i < right ? 1 : 0 } : undefined
})))) });

test("Kennzahlen: Gewicht, Quote, zurückgefallen", () => {
  const u = plain(R.pathUnitStats([
    { recognize: { box: 2, right_count: 1, wrong_count: 0, first_ok: 1 }, recall: { box: 1, right_count: 0, wrong_count: 1, first_ok: 0 } },
    { recognize: { box: 1, right_count: 0, wrong_count: 2, first_ok: 0 } },
    { recognize: { box: 1, right_count: 1, wrong_count: 0, first_ok: null } },      // alte Zeile: zählt nicht für die Quote
    { recognize: undefined }                                                        // noch nicht begonnen
  ]));
  assert.equal(u.started, 3); assert.equal(u.weight, 4); assert.equal(u.right, 1); assert.equal(u.rate, 0.25);
  assert.ok(Math.abs(u.stuckShare - 1 / 3) < 1e-9);
});
test("Zu leicht: zwei Units hintereinander mit über 90 %", () => {
  assert.equal(R.pathSignal([unit("1", 10, 10), unit("2", 10, 9)]).kind, "easy");   // 90 % genau reicht
  assert.equal(R.pathSignal([unit("1", 10, 10), unit("2", 10, 8)]), null);
  assert.equal(R.pathSignal([unit("1", 10, 10)]), null);                           // nur eine Unit
  assert.equal(R.pathSignal([unit("1", 10, 7), unit("2", 10, 10), unit("3", 10, 10)]).kind, "easy");   // zählt die letzten zwei
  assert.equal(R.pathSignal([unit("1", 6, 6), unit("2", 6, 6)]), null);             // zu wenig Antworten je Unit (Gewicht 6 < 8)
  const s = plain(R.pathSignal([unit("1", 10, 10), unit("2", 10, 10)])); assert.equal(s.rate, 100); assert.deepEqual(s.units, ["1", "2"]);
});
test("Zu leicht: Tippen zählt doppelt", () => {
  // 10 Wörter, alle Erkennen richtig, beim Tippen 6 von 10 -> Gewicht 10 + 20, richtig 10 + 12
  const u = x => ({ key: x, ...plain(R.pathUnitStats(Array.from({ length: 10 }, (_, i) => ({ recognize: { box: 2, right_count: 1, wrong_count: 0, first_ok: 1 }, recall: { box: 1, right_count: 1, wrong_count: 0, first_ok: i < 6 ? 1 : 0 } })))) });
  assert.equal(R.pathSignal([u("1"), u("2")]), null);                              // 22/30 = 73 % -> nicht zu leicht
});
test("Zu schwer: unter 60 % und viele Wörter zurückgefallen", () => {
  const hard = R.pathSignal([unit("1", 10, 4, { box: 1, wrong: 2 }), unit("2", 10, 3, { box: 1, wrong: 2 })]);
  assert.equal(hard.kind, "hard"); assert.equal(hard.rate, 35);
  assert.equal(R.pathSignal([unit("1", 14, 5, { box: 1, wrong: 2 })]).kind, "hard");   // eine große Unit reicht
  assert.equal(R.pathSignal([unit("1", 10, 5, { box: 3, wrong: 1 }), unit("2", 10, 5, { box: 3, wrong: 1 })]), null);   // wenig sofort richtig, aber nichts fällt zurück
  assert.equal(R.pathSignal([unit("1", 6, 2, { box: 1, wrong: 2 })]), null);            // zu wenig Antworten (6 < 12)
  assert.equal(R.pathSignal([unit("1", 10, 7, { box: 1, wrong: 2 }), unit("2", 10, 7, { box: 1, wrong: 2 })]), null); // 70 %: noch in Ordnung
});
test("Ohne Daten kein Signal", () => {
  assert.equal(R.pathSignal([]), null);
  assert.equal(R.pathSignal(undefined), null);
  assert.equal(R.pathSignal([{ key: "1", started: 10, weight: 0, right: 0, rate: null, stuckShare: 0 }, { key: "2", started: 10, weight: 0, right: 0, rate: null, stuckShare: 0 }]), null);
});
const fresh = (n, p) => Array.from({ length: n }, (_, i) => ({ id: p + i }));
test("Sprungtest: Wörter aus den nächsten Units im Wechsel, nur zusammenhängend", () => {
  const rnd = () => 0.3;
  const later = [{ deck: "d", unit: "4", fresh: fresh(8, "a") }, { deck: "d", unit: "5", fresh: fresh(8, "b") }, { deck: "d", unit: "6", fresh: fresh(8, "c") }, { deck: "d", unit: "7", fresh: fresh(8, "e") }];
  const p = plain(R.pathJumpPlan(later, rnd));
  assert.equal(p.words.length, 15); assert.deepEqual(p.units.map(u => u.unit), ["4", "5", "6"]);       // höchstens 3 Units
  assert.equal(new Set(p.words.map(w => w.id)).size, 15);
  for (const pre of ["a", "b", "c"]) assert.ok(p.words.filter(w => w.id.startsWith(pre)).length >= 3);
  // eine Unit mit zu wenigen neuen Wörtern beendet die Reihe
  const q = plain(R.pathJumpPlan([later[0], { deck: "d", unit: "5", fresh: fresh(2, "b") }, later[2]], rnd));
  assert.deepEqual(q.units.map(u => u.unit), ["4"]); assert.equal(q.words.length, 8);
  // zu wenig Stoff
  assert.equal(R.pathJumpPlan([{ deck: "d", unit: "4", fresh: fresh(5, "a") }], rnd), null);
  assert.equal(R.pathJumpPlan([], rnd), null);
  assert.equal(R.pathJumpPlan([{ deck: "d", unit: "4", fresh: fresh(2, "a") }], rnd), null);
});
test("Sprungtest bestanden ab 80 %", () => {
  assert.equal(R.pathJumpPassed(12, 15), true);
  assert.equal(R.pathJumpPassed(11, 15), false);
  assert.equal(R.pathJumpPassed(8, 8), true);
  assert.equal(R.pathJumpPassed(4, 5), false);     // zu kleiner Test
});
test("Texte für die Eltern", () => {
  assert.match(R.pathReportText({ feedback: "hard", feedback_source: "auto", feedback_info: { rate: 48 } }, "Anna"), /Anna.*48 %/);
  assert.match(R.pathReportText({ feedback: "easy", feedback_source: "test", feedback_info: { ok: 13, total: 15 } }, "Anna"), /Sprungtest bestanden \(13 von 15/);
  assert.match(R.pathReportText({ feedback: "hard", feedback_source: "person" }, "Anna"), /Anna findet den Pfad zu schwer/);
  assert.match(R.pathReportText({ feedback: "easy" }, "Anna"), /zu leicht/);
});
test("Vorschläge nach bestandenem Test: erst Units überspringen", () => {
  const T = (id, level) => ({ id, title: id, lang: "it", level, goal: "reise", next_id: null, sort: 0 });
  const tpls = [T("a1", "A1"), T("a2", "A2")];
  const r = plain(R.pathAdjustOptions({ feedback: "easy", tempo: "normal", target: null, today: "2026-12-25", tpl: tpls[0], templates: tpls, skip: { units: [{ deck: "d", unit: "4" }, { deck: "d", unit: "5" }] } }));
  assert.deepEqual(r.map(x => x.kind), ["skip", "tempo", "level"]);
  assert.match(r[0].text, /überspringen: Unit 4, Unit 5/); assert.equal(r[0].units.length, 2);
  const h = plain(R.pathAdjustOptions({ feedback: "hard", tempo: "normal", target: null, today: "2026-12-25", tpl: tpls[1], templates: tpls, skip: { units: [{ deck: "d", unit: "4" }] } }));
  assert.ok(!h.some(x => x.kind === "skip"));
  const none = plain(R.pathAdjustOptions({ feedback: "easy", tempo: "intensiv", target: null, today: "2026-12-25", tpl: tpls[1], templates: tpls }));
  assert.deepEqual(none, []);
});
test("Migration im Manifest und im Schema", () => {
  const sup = path.join(__dirname, "..", "supabase");
  assert.ok(fs.readFileSync(path.join(sup, "deploy", "manifest.txt"), "utf8").split("\n").includes("migration-pfad-anpassung.sql"));
  const sql = fs.readFileSync(path.join(sup, "schema.sql"), "utf8");
  for (const n of ["first_ok", "function public.report_path_signal", "path_skipped_ok", "feedback_source"]) assert.ok(sql.includes(n), n);
  assert.ok(fs.readFileSync(path.join(sup, "deploy", "probes.sql"), "utf8").includes("migration-pfad-anpassung.sql"));
});
