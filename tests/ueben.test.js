// Tests für die Übungs-Rückmeldungen (F108): wechselnde Texte und „x in Folge“.
const test = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const fs = require("node:fs");
const path = require("node:path");
const ctx = vm.createContext({});
for (const f of ["js/shared/dates.js", "js/shared/rules.js"])
  vm.runInContext(fs.readFileSync(path.join(__dirname, "..", f), "utf8"), ctx, { filename: f });
const R = vm.runInContext("({ PRAISE, praiseIndex, praiseText, comboLevel, comboLabel, comboNote, COMBO_SHOW, sentenceParts, LISTEN_PAUSE_MIN, listenPauseUntil, listenPaused, listenPauseClock, pathStage })", ctx);

test("praiseIndex wiederholt nie direkt denselben Text", () => {
  for (const res of ["ok", "near", "no"]) for (let last = 0; last < R.PRAISE[res].length; last++)
    for (const r of [0, .3, .99]) assert.notEqual(R.praiseIndex(res, last, () => r), last);
});
test("praiseText bleibt im Bereich, unbekanntes Ergebnis wie „nicht ganz“", () => {
  assert.equal(R.praiseText("ok", 0), "Richtig!");
  assert.ok(R.PRAISE.ok.includes(R.praiseText("ok", 99)));
  assert.ok(R.PRAISE.no.includes(R.praiseText("zzz", 1)));
});
test("keine Rückmeldung enthält ein Antwortwort-Platzhalter und Fast/Nicht ganz bleiben unterscheidbar", () => {
  for (const t of R.PRAISE.near) assert.ok(!R.PRAISE.no.includes(t) && !R.PRAISE.ok.includes(t));
});
test("Zähler erst ab 3, Farbstufen 0–3", () => {
  assert.equal(R.comboLabel(2), ""); assert.equal(R.comboLabel(3), "3 in Folge");
  assert.deepEqual([0, 2, 3, 4, 5, 9, 10, 20].map(R.comboLevel), [0, 0, 1, 1, 2, 2, 3, 3]);
});
test("Zwischenmeldung bei 5, 10, 15", () => {
  assert.equal(R.comboNote(4), ""); assert.ok(R.comboNote(5).startsWith("5 in Folge")); assert.equal(R.comboNote(7), ""); assert.ok(R.comboNote(15));
});

test("sentenceParts: Wörter ohne Satzzeichen, Leerraum bleibt, Satz bleibt zusammen", () => {
  const t = "Where's the cat, Mr. Smith? «Là-bas!»  Ça va.";
  const parts = R.sentenceParts(t);
  assert.equal(parts.map(p => p.t).join(""), t);
  assert.deepEqual([...parts.filter(p => p.say).map(p => p.say)], ["Where's", "the", "cat", "Mr", "Smith", "Là-bas", "Ça", "va"]);
  assert.ok(parts.filter(p => !p.say).every(p => /^\s+$/.test(p.t)));
});
test("sentenceParts: leer und nur Satzzeichen", () => {
  assert.equal(R.sentenceParts("").length, 0); assert.equal(R.sentenceParts(null).length, 0);
  assert.equal(R.sentenceParts("...")[0].say, null);
});

test("Hör-Pause: 15 Minuten, danach wieder frei", () => {
  const now = Date.UTC(2026, 11, 25, 10, 0, 0), until = R.listenPauseUntil(now);
  assert.equal(R.LISTEN_PAUSE_MIN, 15);
  assert.equal(Date.parse(until) - now, 15 * 60000);
  assert.equal(R.listenPaused(until, now + 14 * 60000), true);
  assert.equal(R.listenPaused(until, now + 15 * 60000), false);
  assert.equal(R.listenPaused(null, now), false); assert.equal(R.listenPaused("quatsch", now), false);
  assert.match(R.listenPauseClock(until), /^\d\d:\d\d$/); assert.equal(R.listenPauseClock("x"), "");
});
test("Pfad: Diktat-Teil entfällt, wenn er nicht gebraucht wird (Pause), und blockiert nie", () => {
  const base = { total: 5, ok: 5, dictDone: false, dictRounds: 1, dictDone2: false, puzzleNeeded: true, puzzleDone: false, puzzleRounds: 1, puzzleDone2: false };
  assert.equal(R.pathStage({ ...base, dictNeeded: true }), "dictate");
  assert.equal(R.pathStage({ ...base, dictNeeded: false }), "puzzle");
  assert.equal(R.pathStage({ ...base, dictNeeded: false, puzzleNeeded: false }), "done");
});
