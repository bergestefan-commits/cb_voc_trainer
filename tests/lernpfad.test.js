// Tests für die Lernpfad-Regeln (F87) in js/shared/rules.js.
const test = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const fs = require("node:fs");
const path = require("node:path");

const ctx = vm.createContext({});
for (const f of ["js/shared/dates.js", "js/shared/rules.js"])
  vm.runInContext(fs.readFileSync(path.join(__dirname, "..", f), "utf8"), ctx, { filename: f });
const R = vm.runInContext(`({ pathTemplateCheck, pathSteps, pathProgress, pathCap, pathDaysLeft, pathPerDay, pathReach, pathBlockedText, pathReachText, pathCardState,
  PATH_UNLOCK, PATH_ERR, PATH_GOALS, PATH_TEMPO, PATH_PER_DAY_MIN, PATH_PER_DAY_MAX, PATH_BACKLOG })`, ctx);
const same = (a, b) => assert.equal(JSON.stringify(a), JSON.stringify(b));
const good = () => ({ id: "es-a1-reise", title: "Spanisch für die Reise", lang: "es", level: "A1", goal: "reise", steps: [{ deck: "d1", unit: "1" }, { deck: "d1", unit: "2" }] });

test("Pfad-Datei: gültig, mit Standard-Typ", () => {
  const r = R.pathTemplateCheck(good(), ["d1"]);
  assert.equal(r.ok, true);
  same(r.value.steps, [{ deck: "d1", unit: "1", typ: "vokabeln" }, { deck: "d1", unit: "2", typ: "vokabeln" }]);
});
test("Pfad-Datei: Fehler werden benannt", () => {
  const bad = (f, decks = ["d1"]) => { const t = good(); f(t); return R.pathTemplateCheck(t, decks); };
  assert.match(bad(t => t.id = "Spanisch A1").problem, /Id/);
  assert.match(bad(t => t.title = "").problem, /Titel/);
  assert.match(bad(t => t.lang = "spanisch").problem, /Sprache/);
  assert.match(bad(t => t.level = "C2").problem, /Niveau/);
  assert.match(bad(t => t.goal = "party").problem, /Ziel/);
  assert.match(bad(t => t.steps = []).problem, /Schritt/);
  assert.match(bad(t => t.steps[1].deck = "x").problem, /Schritt 2.*gibt es nicht/);
  assert.match(bad(t => t.steps[1].unit = "1").problem, /schon im Pfad/);
  assert.match(bad(t => t.steps[0].typ = "grammatik").problem, /noch nicht/);
  assert.equal(R.pathTemplateCheck(null).ok, false);
  assert.equal(R.pathTemplateCheck(good()).ok, true);   // ohne Set-Liste nur die Form
});
test("Freischalten: nächste Unit ab 80 Prozent", () => {
  same(R.pathProgress([{ total: 10, ok: 7 }, { total: 10, ok: 0 }, { total: 5, ok: 0 }]), { done: 0, open: 1, finished: false });
  same(R.pathProgress([{ total: 10, ok: 8 }, { total: 10, ok: 0 }, { total: 5, ok: 0 }]), { done: 1, open: 2, finished: false });
  same(R.pathProgress([{ total: 10, ok: 10 }, { total: 10, ok: 9 }]), { done: 2, open: 2, finished: true });
  same(R.pathProgress([{ total: 0, ok: 0 }, { total: 4, ok: 0 }]), { done: 1, open: 2, finished: false });   // leere Unit blockiert nicht
  same(R.pathProgress([]), { done: 0, open: 0, finished: false });
});
test("Tarif-Grenze: Schnuppern", () => {
  assert.equal(R.pathCap(5, 2), 2);
  assert.equal(R.pathCap(1, 2), 1);
  assert.equal(R.pathCap(5, null), 5);
  assert.equal(R.pathCap(5, 0), 0);
});
test("Tage bis zum Datum", () => {
  assert.equal(R.pathDaysLeft("2027-01-10", "2027-01-01"), 10);
  assert.equal(R.pathDaysLeft("2027-01-01", "2027-01-01"), 1);
  assert.equal(R.pathDaysLeft("2026-12-31", "2027-01-01"), null);
  assert.equal(R.pathDaysLeft(null, "2027-01-01"), null);
});
test("Tagesportion: Tempo, Datum, Fehler, Pause, lange Abwesenheit", () => {
  assert.equal(R.pathPerDay({ remaining: 100, tempo: "locker" }), 5);
  assert.equal(R.pathPerDay({ remaining: 100, tempo: "intensiv" }), 15);
  assert.equal(R.pathPerDay({ remaining: 100 }), 10);
  assert.equal(R.pathPerDay({ remaining: 4, tempo: "normal" }), 4);      // nie mehr als noch da ist
  assert.equal(R.pathPerDay({ remaining: 0 }), 0);
  assert.equal(R.pathPerDay({ remaining: 60, daysLeft: 10 }), 6);       // Datum bestimmt die Portion
  assert.equal(R.pathPerDay({ remaining: 10, daysLeft: 30 }), 3);       // Untergrenze
  assert.equal(R.pathPerDay({ remaining: 500, daysLeft: 5 }), 15);      // Obergrenze
  assert.equal(R.pathPerDay({ remaining: 100, tempo: "normal", answers: 20, errRate: 0.5 }), 5);   // viele Fehler: halbiert
  assert.equal(R.pathPerDay({ remaining: 100, tempo: "normal", answers: 5, errRate: 0.9 }), 10);   // zu wenige Antworten
  assert.equal(R.pathPerDay({ remaining: 100, tempo: "normal", answers: 20, errRate: 0.35 }), 10); // genau an der Grenze: nicht halbiert
  assert.equal(R.pathPerDay({ remaining: 100, paused: true }), 0);
  assert.equal(R.pathPerDay({ remaining: 100, absentDays: 8, due: 15 }), 0);   // erst wiederholen
  assert.equal(R.pathPerDay({ remaining: 100, absentDays: 8, due: 14 }), 10);
  assert.equal(R.pathPerDay({ remaining: 100, absentDays: 3, due: 40 }), 10);  // kurze Pause: normal weiter
});
test("Reicht die Zeit bis zum Datum?", () => {
  const st = [{ total: 20, intro: 0 }, { total: 20, intro: 0 }, { total: 20, intro: 0 }];
  same(R.pathReach(st, null), { steps: 3, of: 3, all: true });
  same(R.pathReach(st, 4), { steps: 3, of: 3, all: true });   // 4 * 15 = 60
  same(R.pathReach(st, 3), { steps: 2, of: 3, all: false });  // 45
  same(R.pathReach(st, 1), { steps: 0, of: 3, all: false });
  same(R.pathReach([{ total: 20, intro: 20 }, { total: 20, intro: 5 }], 1), { steps: 2, of: 2, all: true });
  assert.match(R.pathReachText({ steps: 2, of: 3, all: false }, 3), /Unit 1 bis 2 von 3/);
  assert.match(R.pathReachText({ steps: 1, of: 3, all: false }, 2), /nur Unit 1 von 3/);
  assert.match(R.pathReachText({ steps: 0, of: 3, all: false }, 1), /nicht/);
  assert.equal(R.pathReachText({ steps: 3, of: 3, all: true }, 4), "");
});
test("Kaufhinweis: Kinder sehen keinen Tarif", () => {
  assert.doesNotMatch(R.pathBlockedText("kid", true), /Tarif|kauf/i);
  assert.match(R.pathBlockedText("kid", false), /Elternteil/);
  assert.match(R.pathBlockedText("parent", true), /Tarif/);
  assert.doesNotMatch(R.pathBlockedText("parent", false), /Tarif/);
  assert.equal(R.pathCardState({ finished: true }), "fertig");
  assert.equal(R.pathCardState({ paused: true, blocked: true }), "pause");
  assert.equal(R.pathCardState({ blocked: true }), "tarif");
  assert.equal(R.pathCardState({}), "lern");
});

// F87c: Diktat und Puzzle als Schritte
const R2 = vm.runInContext(`({ pathStage, PATH_STAGE_NAMES, pathProgress })`, ctx);
test("Unit-Teile: Wörter, dann Diktat, dann Puzzle", () => {
  const s = (o = {}) => ({ total: 10, ok: 10, dictNeeded: true, dictDone: false, puzzleNeeded: true, puzzleDone: false, ...o });
  assert.equal(R2.pathStage(s({ ok: 7 })), "words");
  assert.equal(R2.pathStage(s({ ok: 8 })), "dictate");
  assert.equal(R2.pathStage(s({ dictDone: true })), "puzzle");
  assert.equal(R2.pathStage(s({ dictDone: true, puzzleDone: true })), "done");
  // Puzzle ohne Diktat gibt es nicht: erst das Diktat
  assert.equal(R2.pathStage(s({ puzzleDone: true })), "dictate");
});
test("Unit-Teile: nicht mögliche Teile entfallen, nichts bleibt hängen", () => {
  const base = { total: 10, ok: 10, dictDone: false, puzzleDone: false };
  assert.equal(R2.pathStage({ ...base, dictNeeded: false, puzzleNeeded: false }), "done");   // keine Sprachausgabe, keine Sätze
  assert.equal(R2.pathStage({ ...base, dictNeeded: false, puzzleNeeded: true }), "puzzle");
  assert.equal(R2.pathStage({ ...base, dictNeeded: true, dictDone: true, puzzleNeeded: false }), "done");
  assert.equal(R2.pathStage({ total: 0, ok: 0, dictNeeded: true, puzzleNeeded: true }), "dictate");   // leere Unit zählt als Wörter geschafft, die Teile prüft pfad.js über dictNeeded
});
test("Fortschritt nutzt die Teile, sonst wie vorher", () => {
  same(R2.pathProgress([{ total: 10, ok: 10, stage: "dictate" }, { total: 10, ok: 0, stage: "words" }]), { done: 0, open: 1, finished: false });
  same(R2.pathProgress([{ total: 10, ok: 10, stage: "done" }, { total: 10, ok: 0, stage: "words" }]), { done: 1, open: 2, finished: false });
  same(R2.pathProgress([{ total: 10, ok: 10, stage: "done" }, { total: 10, ok: 10, stage: "done" }]), { done: 2, open: 2, finished: true });
});
