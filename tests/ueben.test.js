// Tests für die Übungs-Rückmeldungen (F108): wechselnde Texte und „x in Folge“.
const test = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const fs = require("node:fs");
const path = require("node:path");
const ctx = vm.createContext({});
for (const f of ["js/shared/dates.js", "js/shared/rules.js"])
  vm.runInContext(fs.readFileSync(path.join(__dirname, "..", f), "utf8"), ctx, { filename: f });
const R = vm.runInContext("({ duelWordsOf, duelResultText, DUEL_EMOJIS, DUEL_CARDS, pickStory, pickSentence, sentencesOfWord, PRAISE, praiseIndex, praiseText, comboLevel, comboLabel, comboNote, COMBO_SHOW, sentenceParts, LISTEN_PAUSE_MIN, listenPauseUntil, listenPaused, listenPauseClock, pathStage, puzzleOrder, puzzleDecoys, puzzleDecoyCount, puzzleJudge, puzzleTokens, PUZZLE_DECOY_MAX })", ctx);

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

test("F114: Ablenker sind nie wie ein Wort des Satzes und nie doppelt", () => {
  const tokens = ["The", "cat", "sleeps"], cand = ["the", "cat,", "Dog", "dog", "runs", "sleeps.", "", "big"];
  for (let seed = 0; seed < 20; seed++) {
    const d = [...R.puzzleDecoys(tokens, cand, 5, () => (seed * 0.137) % 1)];
    const keys = d.map(x => x.toLowerCase());
    assert.equal(new Set(keys).size, keys.length);
    for (const k of keys) assert.ok(!["the", "cat", "sleeps"].includes(k));
    assert.deepEqual([...keys].sort(), ["big", "dog", "runs"]);
  }
  assert.equal(R.puzzleDecoys(tokens, cand, 1, Math.random).length, 1);
  assert.equal(R.puzzleDecoys(tokens, [], 2, Math.random).length, 0);
  assert.equal(R.puzzleDecoys(tokens, null, 2, Math.random).length, 0);
});
test("F114: Anzahl der Ablenker", () => {
  assert.equal(R.puzzleDecoyCount(3), 1); assert.equal(R.puzzleDecoyCount(4), 1);
  assert.equal(R.puzzleDecoyCount(5), R.PUZZLE_DECOY_MAX); assert.equal(R.puzzleDecoyCount(9), R.PUZZLE_DECOY_MAX);
});
test("F114: Reihenfolge mit falschen Karten enthält alle Indizes, nie schon die Lösung vorn", () => {
  const t = ["a", "b", "c", "d"];
  for (let i = 0; i < 50; i++) {
    const o = [...R.puzzleOrder(t, Math.random, 2)];
    assert.deepEqual([...o].sort(), [0, 1, 2, 3, 4, 5]);
    assert.ok(!o.slice(0, 4).every((k, j) => k === j));
  }
  assert.equal(R.puzzleOrder(t, Math.random).length, 4);   // ohne falsche Karten wie bisher
});
test("F114: andere richtige Reihenfolgen bei gleichen Wörtern gelten weiter, Ablenker nie", () => {
  const t = ["the", "red", "red", "cat"];
  assert.equal(R.puzzleJudge(["the", "red", "red", "cat"], t).res, "ok");      // zwei gleiche Karten austauschbar
  assert.equal(R.puzzleJudge(["the", "red", "dog", "cat"], t).res, "near");    // Ablenker statt eines Worts: nie ok
  assert.equal(R.puzzleJudge(["dog", "red", "red", "cat"], t).res, "near");
});

test("F66: „Weiß ich nicht“ hat eigene Meldungen, getrennt von falsch, fast und richtig", () => {
  assert.ok(R.PRAISE.skip.length >= 2);
  for (const t of R.PRAISE.skip) assert.ok(!R.PRAISE.no.includes(t) && !R.PRAISE.near.includes(t) && !R.PRAISE.ok.includes(t));
  assert.equal(R.praiseText("skip", 0), R.PRAISE.skip[0]);
});

test("F139: pickSentence wechselt der Reihe nach und beachtet needDe", () => {
  const list = [{ text: "A", text_de: "a" }, { text: "B", text_de: "" }, { text: "C", text_de: "c" }];
  assert.equal(R.pickSentence(list, 0).text, "A");
  assert.equal(R.pickSentence(list, 1).text, "B");
  assert.equal(R.pickSentence(list, 3).text, "A");
  assert.equal(R.pickSentence(list, 1, true).text, "C");
  assert.equal(R.pickSentence([], 5), null);
  assert.equal(R.pickSentence(null, 5), null);
});
test("F139: sentencesOfWord stellt example vor den Vorrat, ohne Doppelte", () => {
  const w = { id: "x", example: "Hi", example_de: "Hallo" };
  assert.equal(R.sentencesOfWord(w, { x: [{ text: "Yo", text_de: "Jo" }] }).length, 2);
  assert.equal(R.sentencesOfWord(w, { x: [{ text: "Hi", text_de: "Hallo" }] }).length, 1);
  assert.equal(R.sentencesOfWord({ id: "y" }, {}).length, 0);
});

test("F97: pickStory nimmt nur freigegebene, erst ungelesene, dann die am längsten nicht gelesene", () => {
  const l = [{ id: "a", deck_id: "d", status: "approved" }, { id: "b", deck_id: "d", status: "draft" }, { id: "c", deck_id: "d", status: "approved" }, { id: "x", deck_id: "e", status: "approved" }];
  assert.equal(R.pickStory(l, "d", {}).id, "a");
  assert.equal(R.pickStory(l, "d", { a: 5 }).id, "c");
  assert.equal(R.pickStory(l, "d", { a: 9, c: 5 }).id, "c");
  assert.equal(R.pickStory(l, "z", {}), null);
  assert.equal(R.pickStory([{ id: "b", deck_id: "d", status: "draft" }], "d", {}), null);
});

test("F64: duelWordsOf nimmt 10 verschiedene Wörter, zu wenige geben null", () => {
  const pool = Array.from({ length: 12 }, (_, i) => ({ id: "w" + i, en: "e" + i, de: "d" + i }));
  const w = R.duelWordsOf(pool, () => 0.5);
  assert.equal(w.length, 10);
  assert.equal(new Set(w.map(x => x.id)).size, 10);
  assert.equal(R.duelWordsOf(pool.slice(0, 9), Math.random), null);
  assert.equal(R.duelWordsOf(pool.map(x => ({ ...x, de: "" })), Math.random), null);
});
test("F64: duelResultText und feste Emojis", () => {
  assert.match(R.duelResultText({ status: "done", my_score: 7, other_score: 5 }), /Gewonnen \(7 zu 5\)/);
  assert.match(R.duelResultText({ status: "done", my_score: 4, other_score: 5 }), /Verloren/);
  assert.match(R.duelResultText({ status: "done", my_score: 5, other_score: 5 }), /Unentschieden/);
  assert.match(R.duelResultText({ status: "open", i_challenged: false }), /wartet auf dich/);
  assert.equal(R.DUEL_EMOJIS.length, 6);
  assert.equal(R.DUEL_CARDS, 10);
});
