// Tests für „Zu leicht / zu schwer“ (F122): Ruhezeit und Vorschläge. Die Datenbankseite prüft supabase/tests/pfad-rueckmeldung.sql.
const test = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const fs = require("node:fs");
const path = require("node:path");

const ctx = vm.createContext({});
for (const f of ["js/shared/dates.js", "js/shared/rules.js"])
  vm.runInContext(fs.readFileSync(path.join(__dirname, "..", f), "utf8"), ctx, { filename: f });
const R = vm.runInContext(`({ pathFeedbackState, pathAdjustOptions, pathLevelStep, pathAddDays, pathDateText, PATH_FEEDBACK_DAYS, PATH_FEEDBACK_NAMES })`, ctx);
const plain = x => JSON.parse(JSON.stringify(x));

const T = (id, level, extra) => ({ id, title: id.toUpperCase(), lang: "it", level, goal: "reise", next_id: null, sort: 0, ...extra });
const tpls = [T("a1", "A1"), T("a2", "A2", { next_id: "b1" }), T("b1", "B1"), T("b1-alltag", "B1", { goal: "alltag" }), T("es-a1", "A1", { lang: "es" }), T("frei", null)];
const today = "2026-12-25";

test("Ruhezeit: offen, wartet, Ruhe nach Entscheidung", () => {
  assert.equal(R.pathFeedbackState(null, today), "open");
  assert.equal(R.pathFeedbackState({ feedback: null, feedback_handled_at: null }, today), "open");
  assert.equal(R.pathFeedbackState({ feedback: "hard", feedback_handled_at: null }, today), "pending");
  assert.equal(R.pathFeedbackState({ feedback: "hard", feedback_handled_at: "2026-01-01T00:00:00Z" }, today), "pending");
  assert.equal(R.pathFeedbackState({ feedback: null, feedback_handled_at: "2026-12-24T10:00:00Z" }, today), "cooldown");
  assert.equal(R.pathFeedbackState({ feedback: null, feedback_handled_at: "2026-12-19T10:00:00Z" }, today), "cooldown");   // 6 Tage
  assert.equal(R.pathFeedbackState({ feedback: null, feedback_handled_at: "2026-12-18T10:00:00Z" }, today), "open");       // 7 Tage
});
test("Datum: Tage addieren und anzeigen", () => {
  assert.equal(R.pathAddDays("2026-12-25", 14), "2027-01-08");
  assert.equal(R.pathAddDays("2026-03-01", -1), "2026-02-28");
  assert.equal(R.pathDateText("2027-01-08"), "08.01.2027");
});
test("Stufe: gleiche Sprache, bevorzugt gleiches Ziel und Folgepfad", () => {
  assert.equal(R.pathLevelStep(tpls[1], tpls, -1).id, "a1");
  assert.equal(R.pathLevelStep(tpls[1], tpls, 1).id, "b1");               // Folgepfad und Ziel passen
  assert.equal(R.pathLevelStep(tpls[0], tpls, -1), null);                 // unter A1 gibt es nichts
  assert.equal(R.pathLevelStep(T("x", "B2"), tpls, 1), null);
  assert.equal(R.pathLevelStep(tpls[5], tpls, 1), null);                  // ohne Niveau
  assert.equal(R.pathLevelStep(tpls[0], tpls, 1).id, "a2");               // nicht der spanische Pfad
  assert.equal(R.pathLevelStep(T("c", "A2", { goal: "alltag" }), tpls, 1).id, "b1-alltag");
});
test("Vorschläge zu schwer: erst Tempo, dann Stufe tiefer", () => {
  const o = x => plain(R.pathAdjustOptions({ feedback: "hard", tempo: "normal", target: null, today, tpl: tpls[1], templates: tpls, ...x }));
  let r = o();
  assert.deepEqual(r.map(x => x.kind), ["tempo", "level"]);
  assert.equal(r[0].tempo, "locker"); assert.equal(r[1].templateId, "a1");
  assert.match(r[0].text, /Weniger neue Wörter/);
  r = o({ tempo: "locker" }); assert.deepEqual(r.map(x => x.kind), ["level"]);               // Tempo geht nicht weiter runter
  r = o({ tempo: "locker", tpl: tpls[0] }); assert.deepEqual(r, []);                          // nichts leichteres
  r = o({ tempo: "intensiv" }); assert.equal(r[0].tempo, "normal");
});
test("Vorschläge zu leicht: erst Tempo, dann Stufe höher", () => {
  const o = x => plain(R.pathAdjustOptions({ feedback: "easy", tempo: "normal", target: null, today, tpl: tpls[0], templates: tpls, ...x }));
  let r = o(); assert.deepEqual(r.map(x => x.kind), ["tempo", "level"]); assert.equal(r[0].tempo, "intensiv"); assert.equal(r[1].templateId, "a2");
  r = o({ tempo: "intensiv" }); assert.deepEqual(r.map(x => x.kind), ["level"]);
  r = o({ tempo: "locker" }); assert.equal(r[0].tempo, "normal");
});
test("Vorschläge mit Zieldatum: das Datum, nicht das Tempo", () => {
  const o = x => plain(R.pathAdjustOptions({ feedback: "hard", tempo: "normal", target: "2027-01-20", today, tpl: tpls[1], templates: tpls, ...x }));
  let r = o(); assert.equal(r[0].kind, "date"); assert.equal(r[0].date, "2027-02-03");
  r = o({ feedback: "easy" }); assert.equal(r[0].kind, "date"); assert.equal(r[0].date, "2027-01-06");
  r = o({ feedback: "easy", target: "2027-01-02" }); assert.notEqual(r[0] && r[0].kind, "date");     // früher als eine Woche ab heute geht nicht
  r = o({ target: "2026-12-01" }); assert.equal(r[0].kind, "tempo");                                   // Datum vorbei: wie ohne Datum
});
test("Migration im Manifest und im Schema", () => {
  const sup = path.join(__dirname, "..", "supabase");
  assert.ok(fs.readFileSync(path.join(sup, "deploy", "manifest.txt"), "utf8").split("\n").includes("migration-pfad-rueckmeldung.sql"));
  const sql = fs.readFileSync(path.join(sup, "schema.sql"), "utf8");
  for (const n of ["function public.set_path_feedback", "feedback_handled_at", "interval '7 days'"]) assert.ok(sql.includes(n), n);
  assert.equal(R.PATH_FEEDBACK_DAYS, 7);
});
