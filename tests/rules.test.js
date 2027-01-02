// Tests für die Regeln in js/shared/rules.js (Tagesaufgabe, Serie, Joker).
// Laufen ohne Browser:  node --test tests/
// Die App-Dateien sind klassische Skripte; sie werden hier in einen eigenen Kontext geladen,
// in dem ihre Namen auf oberster Ebene liegen (wie im Browser).
const test = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const fs = require("node:fs");
const path = require("node:path");

const ctx = vm.createContext({});
for (const f of ["js/shared/dates.js", "js/shared/rules.js"])
  vm.runInContext(fs.readFileSync(path.join(__dirname, "..", f), "utf8"), ctx, { filename: f });
const R = vm.runInContext(`({ addDays, levelOf, dayTaskByPractice, dayTaskAfterRound, dayTaskHint, nothingLeft,
  streakFrom, bestStreakFrom, jokerStock, jokerGap, jokerPlan, roundSummary,
  dueCardsOf, dueElsewhere, noUnitSelected, situationOf, newLimitOf, newLeftOf, newRoundSize, NEW_ROUND,
  hardWordsOf, hardCardsOf, aheadCardsOf, aheadOffered, AHEAD_ROUND, problemWordsOf, calendarOf, isPractice, HARD_ROUND, puzzleTokens, puzzleOk, puzzleOrder, puzzleJudge, puzzleCardsOf, puzzlePoints, PUZZLE_ROUND, PUZZLE_POINTS_DAY, PUZZLE_MIN_TOKENS, PUZZLE_MAX_TOKENS, dictPoints, dictCardsOf, DICT_ROUND, DICT_POINTS_DAY, DICT_MIN_WORDS,
  intervalOf, isCheck, stepOf, dueDayOf, rowDue, dayNum, CHECK_DAYS, CHECK_FAIL_BOX, INTERVAL_DAYS, LEARNED,
  PRIVACY_VERSION, privacyVersionOk, exportFileName, MAX_KINDER, PASSWORD_MIN, usernameOk, pinOk, pinWeak, pinProblem, PIN_HINT, PIN_WEAK_HINT, passwordOk, passwordChangeCheck, emailOk, isKidAddress, deleteWarning, authLinkState, KID_MAIL_DOMAIN, kidAllowed, normalizeInviteCode, inviteCodeFormat, usernameBase, usernameCandidates, suggestUsernames, inviteStatus, inviteVisible,
  userKeysToPurge, exampleVisible, importText, importSentences, IMPORT_SENTENCES, sentencesOfWord, isParentRole, PARENT_NAV, navItemsFor, OPERATOR_NAV, operatorNavFor, FEATURES, featureLabel, PLANS, planLabel, accountMatches, sortAccounts, agoText, emptyHomeKind, usageText, centsText, avgCents, kidView, priceText, purchaseOptions, billingStatusText, planStatusText, planRows, featureState, PLAN_KEYS, idPrefix, idSlug, newDeckId, vocabIdPrefix, deckVisibleTo, deckBadge, EXAMPLE_MAX, closedUnits, toggleClosed, setAllClosed, learnedCount, GROUP_MAX_MEMBERS, GROUP_NAME_MAX, normGroupCode, groupCodeOk, groupTitle, groupHasRoom, familyGroupName, DAY_MIN_WORDS, DAY_MIN_RECALL, FREE_MIN_WORDS, JOKER_MAX, JOKER_START_DATE, TEMPO_CARDS, TEMPO_MIN_WORDS, TEMPO_FROM, tempoCardsOf, tempoBest, pathSeriesNeeds, pathSeriesRemaining, pathSeriesReach, pathSeriesReachText, pathSeriesMap, pathPerDay, PATH_PER_DAY_MAX, PATH_WORDS_PER_UNIT, weekMondayOf, challengeOf, CHALLENGES, MONTH_BADGE_DAYS, MONTH_SILVER_DAYS, TIER_NAMES, periodKey, periodBadgeInfo, periodBadgesEarned, periodProgress, weekReviewRange, weekReview, MATCH_PAIRS, MATCH_BOARDS, matchBoardsOf, matchResultOf, aheadOffered, BADGES, SET_BADGES, badgeProgress, LEVEL_BADGES, levelStart, POINTS, POINTS_MAX_PER_ANSWER, DAY_ANSWERS_MAX, DAY_WINDOW_PAST, startState, unitMetaMap, unitsOrdered, unitText, unitMove, unitNameProblem, UNIT_MAX })`, ctx);

// Objekte aus dem vm-Kontext haben eigene Prototypen; deshalb als JSON vergleichen.
const same = (actual, expected) => assert.equal(JSON.stringify(actual), JSON.stringify(expected));
const day = (words, recallWords, freeWords = 0) => ({ words, recallWords, freeWords });
const sit = (o = {}) => ({ recallDue: true, anyDue: true, newAvailable: true, dueCount: 5, newCount: 5, ...o });
const NOTHING = sit({ recallDue: false, anyDue: false, newAvailable: false, dueCount: 0, newCount: 0 });
const S0 = R.JOKER_START_DATE;
const D = n => R.addDays(S0, n);              // Tag n nach dem Einführungstag
const states = m => d => m[d] || null;        // { "YYYY-MM-DD": "done" | "joker" }

/* ---------- Tagesaufgabe (a): genug geübt ---------- */
test("(a) 10 Antworten, davon genau 5 beim Schreiben: geschafft", () => {
  assert.equal(R.dayTaskByPractice(day(10, 5), sit()), true);
});
test("(a) 10 Antworten, nur 4 beim Schreiben, Schreiben fällig: nicht geschafft", () => {
  assert.equal(R.dayTaskByPractice(day(10, 4), sit()), false);
});
test("(a) 9 Antworten mit 9 beim Schreiben: nicht geschafft", () => {
  assert.equal(R.dayTaskByPractice(day(9, 9), sit()), false);
});
test("(a) keine Schreiben-Karte fällig: 10 Antworten ohne Schreiben reichen", () => {
  assert.equal(R.dayTaskByPractice(day(10, 0), sit({ recallDue: false })), true);
});
test("(a) gilt auch über dayTaskAfterRound, egal welche Runde", () => {
  assert.equal(R.dayTaskAfterRound("due", 3, day(10, 5), sit()), "a");
  assert.equal(R.dayTaskAfterRound("hard", 0, day(10, 5), sit()), "a");
});

/* ---------- Tagesaufgabe (b): alles erledigt ---------- */
test("(b) gewertete Runde, danach nichts fällig und Neu-Limit erreicht: geschafft", () => {
  assert.equal(R.dayTaskAfterRound("due", 1, day(1, 0), NOTHING), "b");
});
test("(b) nichts fällig, aber neue Wörter übrig: nicht geschafft (ein Wort reicht nicht mehr)", () => {
  const s = sit({ recallDue: false, anyDue: false, dueCount: 0, newAvailable: true, newCount: 9 });
  assert.equal(R.dayTaskAfterRound("new", 1, day(1, 0), s), null);
});
test("(b) noch etwas fällig: nicht geschafft", () => {
  assert.equal(R.dayTaskAfterRound("due", 4, day(4, 2), sit({ newAvailable: false, newCount: 0 })), null);
});
test("(b) Runde ohne Antwort zählt nicht", () => {
  assert.equal(R.dayTaskAfterRound("due", 0, day(0, 0), NOTHING), null);
});
test("(b) Frei-üben-Runde zählt nicht als (b)", () => {
  assert.equal(R.dayTaskAfterRound("hard", 5, day(0, 0, 5), NOTHING), null);
});

/* ---------- Tagesaufgabe (c): nichts zu tun ---------- */
test("(c) nichts zu tun, 10 Antworten beim freien Üben: geschafft", () => {
  assert.equal(R.dayTaskAfterRound("hard", 10, day(0, 0, 10), NOTHING), "c");
});
test("(c) nichts zu tun, erst 9 frei: nicht geschafft", () => {
  assert.equal(R.dayTaskAfterRound("hard", 9, day(0, 0, 9), NOTHING), null);
});
test("(c) freies Üben zählt nicht, solange neue Wörter verfügbar sind", () => {
  const s = sit({ recallDue: false, anyDue: false, dueCount: 0, newAvailable: true, newCount: 2 });
  assert.equal(R.dayTaskAfterRound("hard", 10, day(0, 0, 10), s), null);
});
test("(c) freies Üben zählt nicht, solange etwas fällig ist", () => {
  const s = sit({ newAvailable: false, newCount: 0 });
  assert.equal(R.dayTaskAfterRound("hard", 10, day(0, 0, 10), s), null);
});

/* ---------- Anzeige: nächster Weg ---------- */
test("Anzeige: nichts zu tun → Weg (c) mit Fortschritt", () => {
  same(R.dayTaskHint(day(0, 0, 3), NOTHING), { way: "c", free: 3, freeNeed: 10 });
});
test("Anzeige: viel offen → Weg (a) mit beiden Zählern", () => {
  const h = R.dayTaskHint(day(4, 1), sit({ dueCount: 30, newCount: 10 }));
  assert.equal(h.way, "a"); assert.equal(h.words, 4); assert.equal(h.recall, 1); assert.equal(h.recallNeeded, true);
});
test("Anzeige: nur noch 2 Karten bis alles erledigt → Weg (b)", () => {
  same(R.dayTaskHint(day(2, 0), sit({ dueCount: 1, newCount: 1 })), { way: "b", left: 2 });
});

/* ---------- Serie ---------- */
test("Serie zählt geschaffte Tage bis gestern, wenn heute offen", () => {
  const m = { [D(1)]: "done", [D(2)]: "done", [D(3)]: "done" };
  assert.equal(R.streakFrom(states(m), D(4)), 3);
  assert.equal(R.streakFrom(states({ ...m, [D(4)]: "done" }), D(4)), 4);
});
test("Serie: Joker-Tage überbrücken, zählen aber nicht mit", () => {
  const m = { [D(1)]: "done", [D(2)]: "joker", [D(3)]: "joker", [D(4)]: "done" };
  assert.equal(R.streakFrom(states(m), D(5)), 2);
});
test("Serie: true wird wie geschafft behandelt (Verwaltung)", () => {
  assert.equal(R.streakFrom(d => d === D(1) || d === D(2), D(3)), 2);
});
test("Längste Serie (Abzeichen) zählt Joker-Tage nicht mit", () => {
  const m = {};
  for (let i = 0; i < 6; i++) m[D(i)] = "done";
  m[D(6)] = "joker";
  m[D(7)] = "done";
  assert.equal(R.bestStreakFrom(states(m), Object.keys(m)), 7);   // 6 + 1, der Joker-Tag nicht
  delete m[D(6)];
  assert.equal(R.bestStreakFrom(states(m), Object.keys(m)), 6);   // ohne Joker reißt sie
});

/* ---------- Joker-Bestand ---------- */
const lv = n => 250 * (n - 1) * n / 2;   // Punkte, ab denen Level n beginnt
test("Joker: vor dem Einführungstag 0, am Einführungstag 1", () => {
  assert.equal(R.jokerStock({}, () => false, D(-1)), 0);
  assert.equal(R.jokerStock({}, () => false, S0), 1);
});
test("Joker: Levelaufstiege vor dem Einführungstag geben nichts", () => {
  assert.equal(R.jokerStock({ [D(-10)]: lv(5) }, () => false, D(3)), 1);
});
test("Joker: +1 pro Levelaufstieg, Höchstbestand 3", () => {
  const p = { [D(1)]: lv(2), [D(2)]: lv(3) - lv(2) };
  assert.equal(R.jokerStock(p, () => false, D(1)), 2);   // 1 + Level 2
  assert.equal(R.jokerStock(p, () => false, D(2)), 3);   // + Level 3
  p[D(3)] = lv(4) - lv(3);
  assert.equal(R.jokerStock(p, () => false, D(3)), 3);   // Level 4: Joker verfällt
});
test("Joker: zwei Level an einem Tag geben zwei Joker (bis zum Höchstbestand)", () => {
  assert.equal(R.jokerStock({ [D(1)]: lv(3) }, () => false, D(1)), 3);
});
test("Joker: Joker-Tage ziehen ab, danach wird wieder aufgefüllt", () => {
  const p = { [D(1)]: lv(2) };   // Bestand 2
  const j = new Set([D(3), D(4)]);
  assert.equal(R.jokerStock(p, d => j.has(d), D(4)), 0);
  p[D(5)] = lv(3) - lv(2);
  assert.equal(R.jokerStock(p, d => j.has(d), D(5)), 1);
});

/* ---------- Joker-Verbrauch ---------- */
test("Lücke von 1 Tag mit 1 Joker: wird überbrückt", () => {
  const m = { [D(1)]: "done" };
  same(R.jokerPlan(states(m), Object.keys(m), {}, D(3)), [D(2)]);
});
test("Lücke von 2 Tagen mit 2 Jokern: beide überbrückt", () => {
  const m = { [D(1)]: "done" };
  const p = { [D(1)]: lv(2) };   // Bestand 2
  same(R.jokerPlan(states(m), Object.keys(m), p, D(4)), [D(2), D(3)]);
});
test("Lücke größer als der Bestand: kein Joker wird verbraucht", () => {
  const m = { [D(1)]: "done" };
  same(R.jokerPlan(states(m), Object.keys(m), {}, D(4)), []);   // 2 Tage Lücke, 1 Joker
});
test("Keine Lücke, wenn gestern geschafft oder überbrückt", () => {
  same(R.jokerPlan(states({ [D(2)]: "done" }), [D(2)], {}, D(3)), []);
  same(R.jokerPlan(states({ [D(1)]: "done", [D(2)]: "joker" }), [D(1), D(2)], {}, D(3)), []);
});
test("Lücke vor dem Einführungstag wird nicht überbrückt", () => {
  const m = { [D(-3)]: "done" };
  same(R.jokerPlan(states(m), Object.keys(m), {}, D(1)), []);
});
test("Ohne jeden geschafften Tag gibt es keine Lücke", () => {
  same(R.jokerGap(states({}), [], D(5)), []);
});
test("Nach Joker-Verbrauch läuft die Serie weiter, ohne die Joker-Tage zu zählen", () => {
  const m = { [D(0)]: "done", [D(1)]: "done" };
  const plan = R.jokerPlan(states(m), Object.keys(m), {}, D(3));
  for (const d of plan) m[d] = "joker";
  same(plan, [D(2)]);
  assert.equal(R.streakFrom(states(m), D(3)), 2);
});

/* ---------- Punkte einer Runde (Ergebnisseite) ---------- */
const ans = (dir, res) => ({ dir, res });
test("Runde mit Punkten ohne Tagesaufgabe: nur Wortpunkte, kein Bonus", () => {
  const r = [ans("recognize", "ok"), ans("recall", "ok"), ans("recall", "near"), ans("recall", "no"), ans("recognize", "no")];
  same(R.roundSummary("due", r, false), { words: 10 + 15 + 7, bonus: 0, total: 32 });
});
test("Runde mit Punkten und Tagesaufgabe: Wortpunkte und Bonus getrennt", () => {
  const r = [ans("recall", "ok"), ans("recall", "ok")];
  same(R.roundSummary("new", r, true), { words: 30, bonus: 50, total: 80 });
});
test("Frei-üben-Runde mit Weg (c): keine Wortpunkte, nur Bonus", () => {
  const r = Array.from({ length: 10 }, () => ans("recall", "ok"));
  same(R.roundSummary("hard", r, true), { words: 0, bonus: 50, total: 50 });
});
test("Frei-üben-Runde ohne Tagesaufgabe: nichts", () => {
  same(R.roundSummary("hard", [ans("recall", "ok")], false), { words: 0, bonus: 0, total: 0 });
});

/* ---------- Unit-Auswahl (F21) ---------- */
// Wörter: a (Unit 1, Schreiben und Erkennen fällig), b (Unit 1, nur Erkennen), c (Unit 2, nur Schreiben),
// d (Unit 3, nichts fällig)
const E = [
  { w: "a", unit: "1", rc: true,  rg: true },
  { w: "b", unit: "1", rc: false, rg: true },
  { w: "c", unit: "2", rc: true,  rg: false },
  { w: "d", unit: "3", rc: false, rg: false }
];
const ids = cards => cards.map(c => c.w + ":" + c.dir).join();
test("Filter Schreiben: nur gewählte Units", () => {
  assert.equal(ids(R.dueCardsOf(E, "recall", new Set())), "a:recall,c:recall");
  assert.equal(ids(R.dueCardsOf(E, "recall", new Set(["2"]))), "a:recall");
});
test("Filter Erkennen: nur gewählte Units", () => {
  assert.equal(ids(R.dueCardsOf(E, "recognize", new Set())), "a:recognize,b:recognize");
  assert.equal(ids(R.dueCardsOf(E, "recognize", new Set(["1"]))), "");
});
test("Filter Gemischt: ein Karte pro Wort, Schreiben hat Vorrang, nur gewählte Units", () => {
  assert.equal(ids(R.dueCardsOf(E, "mixed", new Set())), "a:recall,b:recognize,c:recall");
  assert.equal(ids(R.dueCardsOf(E, "mixed", new Set(["1"]))), "c:recall");
  assert.equal(ids(R.dueCardsOf(E, "mixed")), "a:recall,b:recognize,c:recall");   // ohne Auswahl = alle Units
});
test("+N fällig in anderen Units zählt Wörter in abgewählten Units", () => {
  assert.equal(R.dueElsewhere(E, new Set()), 0);
  assert.equal(R.dueElsewhere(E, new Set(["1"])), 2);
  assert.equal(R.dueElsewhere(E, new Set(["1", "2", "3"])), 3);   // d ist nicht fällig
});
test("Leere Auswahl", () => {
  assert.equal(R.noUnitSelected(["1", "2"], new Set(["1", "2"])), true);
  assert.equal(R.noUnitSelected(["1", "2"], new Set(["1"])), false);
  assert.equal(R.noUnitSelected(["1", "2", "3"], new Set(["1", "2"])), false);   // neue Unit 3 ist automatisch gewählt
  assert.equal(R.noUnitSelected([], new Set()), false);
});
test("Weg (b): Fälliges nur in abgewählten Units erfüllt (b) NICHT", () => {
  // gewählte Unit 1 ist erledigt, in der abgewählten Unit 2 ist noch etwas fällig, keine neuen Wörter
  const entries = [{ w: "x", unit: "1", rc: false, rg: false }, { w: "y", unit: "2", rc: false, rg: true }];
  const s = R.situationOf([{ entries, off: new Set(["2"]), newCount: 0 }]);
  assert.equal(s.anyDue, true); assert.equal(s.dueOther, 1);
  assert.equal(R.dayTaskAfterRound("due", 3, day(3, 0), s), null);
  assert.equal(R.dayTaskAfterRound("hard", 10, day(0, 0, 10), s), null);   // auch (c) nicht
});
test("Weg (b): alles in allen Units erledigt, nichts Neues: erfüllt", () => {
  const entries = [{ w: "x", unit: "1", rc: false, rg: false }, { w: "y", unit: "2", rc: false, rg: false }];
  const s = R.situationOf([{ entries, off: new Set(["2"]), newCount: 0 }]);
  assert.equal(R.dayTaskAfterRound("due", 1, day(1, 0), s), "b");
});
test("Neue Wörter zählen nur in gewählten Units (newCount pro Set)", () => {
  const s = R.situationOf([{ entries: [], off: new Set(["2"]), newCount: 0 }, { entries: [], off: new Set(), newCount: 3 }]);
  assert.equal(s.newAvailable, true); assert.equal(s.newCount, 3);
});
test("Hinweis: (b) nur durch abgewählte Units blockiert → 'other'", () => {
  // 1 Karte in gewählter Unit, 1 in abgewählter: (b) wäre mit 2 Karten näher als (a), ist aber blockiert
  const entries = [{ w: "x", unit: "1", rc: false, rg: true }, { w: "y", unit: "2", rc: false, rg: true }];
  const s = R.situationOf([{ entries, off: new Set(["2"]), newCount: 0 }]);
  same(R.dayTaskHint(day(0, 0), s), { way: "other", other: 1 });
});
test("Hinweis: in gewählten Units nichts mehr, Fälliges nur anderswo → 'other'", () => {
  const entries = Array.from({ length: 20 }, (_, i) => ({ w: "y" + i, unit: "2", rc: false, rg: true }));
  const s = R.situationOf([{ entries, off: new Set(["2"]), newCount: 0 }]);
  same(R.dayTaskHint(day(0, 0), s), { way: "other", other: 20 });
});
test("Hinweis: genug in gewählten Units → weiter (a), auch wenn anderswo etwas fällig ist", () => {
  const entries = Array.from({ length: 30 }, (_, i) => ({ w: "x" + i, unit: i < 25 ? "1" : "2", rc: false, rg: true }));
  const s = R.situationOf([{ entries, off: new Set(["2"]), newCount: 0 }]);
  assert.equal(R.dayTaskHint(day(0, 0), s).way, "a");
});

/* ---------- Schreib-Bedingung an die Unit-Auswahl gekoppelt (F37) ---------- */
test("(a) Schreiben fällig nur in abgewählten Units: 10 Antworten reichen", () => {
  const entries = [{ w: "x", unit: "1", rc: false, rg: true }, { w: "y", unit: "2", rc: true, rg: false }];
  const s = R.situationOf([{ entries, off: new Set(["2"]), newCount: 0 }]);
  assert.equal(s.recallDue, true); assert.equal(s.recallDueSelected, false);
  assert.equal(R.dayTaskByPractice(day(10, 0), s), true);
  assert.equal(R.dayTaskHint(day(4, 0), sit({ ...s, dueCount: 30 })).recallNeeded, false);   // Hinweis nur "Antworten x/10"
  assert.equal(s.anyDue, true);                                                               // (b) sieht weiter alle Units
});
test("(a) Schreiben fällig in gewählten Units: 5 Schreib-Antworten nötig", () => {
  const entries = [{ w: "x", unit: "1", rc: true, rg: false }, { w: "y", unit: "2", rc: true, rg: false }];
  const s = R.situationOf([{ entries, off: new Set(["2"]), newCount: 0 }]);
  assert.equal(s.recallDueSelected, true);
  assert.equal(R.dayTaskByPractice(day(10, 4), s), false);
  assert.equal(R.dayTaskByPractice(day(10, 5), s), true);
});
test("(a) zwei Sets mit unterschiedlicher Auswahl: jedes Set mit seiner eigenen Auswahl", () => {
  // Set A: Schreiben fällig in Unit 2, die in A abgewählt ist. Set B: Schreiben fällig in Unit 2, in B gewählt.
  const a = { entries: [{ w: "a", unit: "2", rc: true, rg: false }], off: new Set(["2"]), newCount: 0 };
  const b = { entries: [{ w: "b", unit: "2", rc: true, rg: false }], off: new Set(["1"]), newCount: 0 };
  assert.equal(R.situationOf([a]).recallDueSelected, false);
  assert.equal(R.situationOf([a, b]).recallDueSelected, true);
  assert.equal(R.dayTaskByPractice(day(10, 0), R.situationOf([a])), true);
  assert.equal(R.dayTaskByPractice(day(10, 0), R.situationOf([a, b])), false);
});

/* ---------- Neue Wörter pro Tag: leer = kein Limit ---------- */
test("Neue pro Tag: leer oder ungültig = kein Limit", () => {
  for (const n of [null, undefined, -1, 2.5, "10"]) assert.equal(R.newLimitOf(n), Infinity);
  assert.equal(R.newLimitOf(0), 0);
  assert.equal(R.newLimitOf(120), 120);   // keine Obergrenze 50 mehr
});
test("Neue pro Tag: Rest des Tages", () => {
  assert.equal(R.newLeftOf(null, 37), Infinity);
  assert.equal(R.newLeftOf(10, 4), 6);
  assert.equal(R.newLeftOf(10, 12), 0);
  assert.equal(R.newLeftOf(0, 0), 0);
});
test("Runde Neue Wörter: höchstens NEW_ROUND, Limit und Vorrat zählen", () => {
  assert.equal(R.newRoundSize(Infinity, 131), R.NEW_ROUND);
  assert.equal(R.newRoundSize(Infinity, 3), 3);
  assert.equal(R.newRoundSize(4, 131), 4);
  assert.equal(R.newRoundSize(0, 131), 0);
});

/* ---------- Freischaltungen pro Level (F31) ---------- */
const U = vm.runInContext(`({ UNLOCKS, LOOK_KINDS, LOOK_DEFAULT, unlockById, unlockedFor, newUnlocks, nextUnlock, lookOf, unlockText })`, ctx);
test("F31: ids sind eindeutig pro Art und passen zum Datenbank-Format", () => {
  const seen = new Set();
  for (const u of U.UNLOCKS) {
    assert.ok(U.LOOK_KINDS.includes(u.kind), u.id);
    assert.match(u.id, /^[a-z0-9_]{1,24}$/);
    assert.ok(!seen.has(u.kind + ":" + u.id), "doppelt: " + u.id);
    seen.add(u.kind + ":" + u.id);
    if (u.kind === "avatar") assert.ok(u.icon, u.id);
  }
});
test("F31: jedes Level von 2 bis 10 schaltet etwas frei", () => {
  for (let l = 2; l <= 10; l++) assert.ok(U.newUnlocks(l - 1, l).length > 0, "Level " + l);
});
test("F68: jedes Level bis 30 schaltet etwas frei, die Kurve selbst bleibt unverändert", () => {
  for (let l = 2; l <= 30; l++) assert.ok(U.newUnlocks(l - 1, l).length > 0, "Level " + l);
  assert.equal(R.levelOf(0), 1); assert.equal(R.levelOf(250), 2); assert.equal(R.levelOf(2500), 5);   // niemand verliert ein Level
  assert.equal(R.levelStart(11), 13750);
});
test("F31: Standardfarbe gibt es ab Level 1, auf Level 1 gibt es Avatare", () => {
  assert.equal(U.unlockById("theme", U.LOOK_DEFAULT.theme).level, 1);
  assert.ok(U.unlockedFor(1, "avatar").length >= 2);
  assert.equal(U.unlockedFor(1, "title").length, 0);
});
test("F31: newUnlocks zählt nur die neuen Level, auch bei Sprüngen", () => {
  same(U.newUnlocks(1, 2).map(u => u.id), ["ozean", "delfin"]);
  same(U.newUnlocks(2, 4).map(u => u.id), ["woerterfan", "panda", "beere", "einhorn"]);
  same(U.newUnlocks(3, 3), []);
});
test("F31: nextUnlock nennt die nächste Stufe mit etwas Neuem", () => {
  const n = U.nextUnlock(10);
  assert.equal(n.level, 11);
  same(n.items.map(u => u.id), ["pinguin"]);
  assert.equal(U.nextUnlock(11).level, 12); same(U.nextUnlock(11).items.map(u => u.id), ["krone"]);
  assert.equal(U.nextUnlock(30), null);
});
test("F31: lookOf lässt nur Freigeschaltetes zu, sonst Standard", () => {
  same(U.lookOf({ avatar: "panda", theme: "ozean", title: "woerterfan" }, 3), { avatar: "panda", theme: "ozean", title: "woerterfan" });
  same(U.lookOf({ avatar: "panda", theme: "gold", title: "legende" }, 2), { avatar: null, theme: "heft", title: null });
  same(U.lookOf({ avatar: "gibtsnicht", theme: null }, 50), { avatar: null, theme: "heft", title: null });
  same(U.lookOf(null, 1), { avatar: null, theme: "heft", title: null });
  // Ein Titel-id ist kein Avatar
  same(U.lookOf({ avatar: "woerterfan" }, 20).avatar, null);
});
test("F31: unlockText", () => {
  assert.equal(U.unlockText(U.newUnlocks(1, 2)), "Farbe „Ozean“ und Avatar 🐬");
  assert.equal(U.unlockText(U.newUnlocks(2, 3)), "Titel „Wörterfan“ und Avatar 🐼");
  assert.equal(U.unlockText(U.newUnlocks(8, 9)), "Avatare 🦁 🚀");
  assert.equal(U.unlockText(U.newUnlocks(9, 10)), "Farbe „Gold“ und Titel „Vokabelprofi“");
  assert.equal(U.unlockText(U.newUnlocks(1, 4)), "Farbe „Ozean“, Farbe „Beere“, Titel „Wörterfan“ und Avatare 🐬 🐼 🦄");
  assert.equal(U.unlockText([]), "");
});

/* ---------- Level-Abzeichen (F33) ---------- */
test("Level-Abzeichen für Level 5, 10 und 20 in „Für alles zusammen“", () => {
  const keys = R.BADGES.filter(b => b.key.startsWith("level_")).map(b => b.key);
  same(keys, ["level_5", "level_10", "level_20"]);
  same(R.LEVEL_BADGES, [5, 10, 20]);
});
test("Level-Abzeichen: verdient ab dem Level, nicht davor (Level aus Punkten)", () => {
  const earned = pts => R.BADGES.filter(b => b.key.startsWith("level_") && b.test({ level: R.levelOf(pts) })).map(b => b.key);
  same(earned(0), []);
  same(earned(R.levelStart(5) - 1), []);
  same(earned(R.levelStart(5)), ["level_5"]);
  same(earned(R.levelStart(10) - 1), ["level_5"]);
  same(earned(R.levelStart(10)), ["level_5", "level_10"]);
  same(earned(R.levelStart(20)), ["level_5", "level_10", "level_20"]);
  same(earned(R.levelStart(25)), ["level_5", "level_10", "level_20"]);
});

/* ---------- Meine schwierigen Wörter (F08) ---------- */
const hw = (id, o = {}) => ({ w: { id }, unit: "1", rg: 3, rc: 2, wrong: 1, right: 0, ...o });
const hardIds = list => list.map(e => e.w.id);

test("F08: nur Wörter mit Fehlern, eingeführt und noch nicht gelernt", () => {
  const list = [hw("a"), hw("ohneFehler", { wrong: 0 }), hw("neu", { rg: 0, rc: 0 }), hw("gelernt", { rc: 6, wrong: 9 })];
  same(hardIds(R.hardWordsOf(list)), ["a"]);
});
test("F08: meiste Fehler zuerst, dann höhere Fehlerquote, dann niedrigere Schreib-Stufe", () => {
  const list = [hw("zwei", { wrong: 2, right: 0 }), hw("fuenf", { wrong: 5, right: 20 }),
    hw("quoteGut", { wrong: 3, right: 9 }), hw("quoteSchlecht", { wrong: 3, right: 1 }),
    hw("stufe3", { wrong: 1, rc: 3 }), hw("stufe1", { wrong: 1, rc: 1 })];
  same(hardIds(R.hardWordsOf(list)), ["fuenf", "quoteSchlecht", "quoteGut", "zwei", "stufe1", "stufe3"]);
});
test("F08: abgewählte Units zählen nicht", () => {
  const list = [hw("a", { unit: "1" }), hw("b", { unit: "2", wrong: 9 })];
  same(hardIds(R.hardWordsOf(list, new Set(["2"]))), ["a"]);
});
test("F08: höchstens HARD_ROUND Karten, Schreiben erst ab Erkennen-Stufe 2", () => {
  const many = Array.from({ length: R.HARD_ROUND + 5 }, (_, i) => hw("w" + i, { wrong: i + 1 }));
  assert.equal(R.hardCardsOf(many).length, R.HARD_ROUND);
  same(R.hardCardsOf([hw("a", { rg: 1, rc: 0 }), hw("b", { rg: 2, rc: 1 })]).map(c => c.dir), ["recognize", "recall"]);
});
test("F08: schwierige Wörter sind eine Übungsrunde: keine Punkte, zählen für Weg (c)", () => {
  assert.equal(R.isPractice("hard"), true);
  assert.equal(R.isPractice("due"), false);
  same(R.roundSummary("hard", [{ dir: "recall", res: "ok" }], false), { words: 0, bonus: 0, total: 0 });
  assert.equal(R.dayTaskAfterRound("hard", 10, day(0, 0, 10), NOTHING), "c");
  assert.equal(R.dayTaskAfterRound("hard", 10, day(0, 0, 10), sit()), null);
});

/* ---------- Rangliste (F50) ---------- */
{
  const rankingInfo = vm.runInContext("rankingInfo", ctx);
  const row = (week_points, is_me = false) => ({ week_points, is_me });
  test("Rangliste: gleiche Punkte teilen sich einen Platz", () => {
    same(rankingInfo([row(90), row(50), row(50), row(10)]).places, [1, 2, 2, 4]);
  });
  test("Rangliste: eigener Platz und Abstand zum nächstbesseren Platz", () => {
    same(rankingInfo([row(90), row(50), row(40, true), row(10)]).me, { place: 3, total: 4, gap: 11, target: 2 });
  });
  test("Rangliste: hinter zwei Gleichplatzierten zählt deren Platz", () => {
    same(rankingInfo([row(90), row(50), row(50), row(10, true)]).me, { place: 4, total: 4, gap: 41, target: 2 });
  });
  test("Rangliste: auf Platz 1 kein Abstand, auch bei Gleichstand", () => {
    same(rankingInfo([row(30), row(30, true)]).me, { place: 1, total: 2, gap: 0, target: null });
  });
  test("Rangliste: ohne eigene Zeile (z. B. Admin) kein eigener Platz", () => {
    same(rankingInfo([row(30), row(20)]).me, null);
    same(rankingInfo([]), { places: [], me: null });
  });
}

/* ---------- Langzeit-Check gelernter Wörter (F05) ---------- */
// Zeile mit letzter Übung n Tage vor "heute" (lokaler Kalendertag, mittags wegen Zeitumstellung).
const T = R.dayNum(new Date(2026, 11, 14, 12));
const ago = n => new Date(2026, 11, 14 - n, 12).toISOString();
const rowOf = (box, n, checks = 0) => ({ box, right_count: 5, wrong_count: 0, last_seen: ago(n), checks });

test("F05: Abstände: Stufen 1–5 wie bisher, gelernt 90 Tage, nach bestandenem Check 180", () => {
  for (const b of [1, 2, 3, 4, 5]) assert.equal(R.intervalOf(b, 0), R.INTERVAL_DAYS[b]);
  assert.equal(R.intervalOf(6, 0), 90);
  assert.equal(R.intervalOf(6, undefined), 90);
  assert.equal(R.intervalOf(6, 1), 180);
  assert.equal(R.intervalOf(6, 5), 180);
});
test("F05: gelerntes Wort beim Schreiben erst nach 90 Tagen fällig", () => {
  assert.equal(R.rowDue("recall", rowOf(6, 89), T), false);
  assert.equal(R.rowDue("recall", rowOf(6, 90), T), true);
  assert.equal(R.rowDue("recall", rowOf(6, 400), T), true);
});
test("F05: nach bestandenem Check erst nach 180 Tagen wieder fällig", () => {
  assert.equal(R.rowDue("recall", rowOf(6, 179, 1), T), false);
  assert.equal(R.rowDue("recall", rowOf(6, 180, 1), T), true);
});
test("F05: Erkennen auf Stufe 6 kommt nie zurück, Stufe 0 nie fällig", () => {
  assert.equal(R.rowDue("recognize", rowOf(6, 1000), T), false);
  assert.equal(R.rowDue("recall", rowOf(0, 1000), T), false);
  assert.equal(R.rowDue("recall", null, T), false);
});
test("F05: Stufen 1–5 unverändert fällig", () => {
  assert.equal(R.rowDue("recall", rowOf(5, 29), T), false);
  assert.equal(R.rowDue("recall", rowOf(5, 30), T), true);
  assert.equal(R.rowDue("recognize", rowOf(1, 1), T), true);
  assert.equal(R.rowDue("recognize", rowOf(1, 0), T), false);
});
test("F05: Fälligkeitstag ohne letzte Übung = sofort", () => {
  assert.equal(R.dueDayOf({ box: 6, last_seen: null }), -Infinity);
  assert.equal(R.dueDayOf(rowOf(6, 10)), T - 10 + 90);
});
test("F05: Check richtig: bleibt gelernt, Check-Zähler +1", () => {
  same(R.stepOf("recall", rowOf(6, 90), "ok"), { box: 6, checks: 1 });
  same(R.stepOf("recall", rowOf(6, 180, 1), "ok"), { box: 6, checks: 2 });
});
test("F05: Check fast richtig: bleibt gelernt, Abstand wie zuletzt", () => {
  same(R.stepOf("recall", rowOf(6, 90), "near"), { box: 6, checks: 0 });
  same(R.stepOf("recall", rowOf(6, 180, 1), "near"), { box: 6, checks: 1 });
});
test("F05: Check falsch: zurück auf Stufe 4, Zähler auf 0", () => {
  same(R.stepOf("recall", rowOf(6, 180, 2), "no"), { box: R.CHECK_FAIL_BOX, checks: 0 });
  assert.equal(R.CHECK_FAIL_BOX, 4);
});
test("F05: normale Stufen wie bisher; Stufe 6 neu erreicht startet mit 0 Checks", () => {
  same(R.stepOf("recall", rowOf(5, 30), "ok"), { box: 6, checks: 0 });
  same(R.stepOf("recall", rowOf(3, 7), "near"), { box: 3, checks: 0 });
  same(R.stepOf("recall", rowOf(4, 14), "no"), { box: 1, checks: 0 });
  same(R.stepOf("recognize", null, "ok"), { box: 1, checks: 0 });
  same(R.stepOf("recognize", null, "no"), { box: 1, checks: 0 });
  // Erkennen auf Stufe 6 ist kein Check
  assert.equal(R.isCheck("recognize", rowOf(6, 100)), false);
  assert.equal(R.isCheck("recall", rowOf(6, 100)), true);
  assert.equal(R.isCheck("recall", rowOf(5, 100)), false);
});

/* ---------- F57: Beispielsatz ---------- */
test("exampleVisible: nach der Antwort immer", () => {
  for (const kind of ["new", "due", "hard"]) for (const dir of ["recognize", "recall"])
    assert.equal(R.exampleVisible(kind, dir, true), true);
});
test("exampleVisible: vor der Antwort nur Erkennen in Neue Wörter", () => {
  assert.equal(R.exampleVisible("new", "recognize", false), true);
  assert.equal(R.exampleVisible("new", "recall", false), false);
  for (const kind of ["due", "hard"]) for (const dir of ["recognize", "recall"])
    assert.equal(R.exampleVisible(kind, dir, false), false);
});
test("importText: fehlt das Feld, bleibt der alte Wert", () => {
  assert.equal(R.importText(undefined, "alt", 200), "alt");
  assert.equal(R.importText(null, "alt", 200), "alt");
  assert.equal(R.importText(undefined, undefined, 200), null);
});
test("importText: leer löscht, Text wird getrimmt und gekürzt", () => {
  assert.equal(R.importText("", "alt", 200), null);
  assert.equal(R.importText("   ", "alt", 200), null);
  assert.equal(R.importText("  Hi there.  ", null, 200), "Hi there.");
  assert.equal(R.importText("x".repeat(250), null, R.EXAMPLE_MAX).length, 200);
});

test("isParentRole: parent und altes admin sind Eltern", () => {
  assert.equal(R.isParentRole("parent"), true);
  assert.equal(R.isParentRole("admin"), true);
  for (const r of ["kid", "", null, undefined]) assert.equal(R.isParentRole(r), false);
});

/* ---------- F42: Sets mit Eigentümer und Freigabe ---------- */
test("F42: Id-Präfix aus der Konto-Id, Set-Id mit Kollisionsschutz", () => {
  assert.equal(R.idPrefix("A7F3c2d1-0000-0000-0000-000000000000"), "a7f3");
  assert.equal(R.newDeckId("a7f3c2d1-0000", "Französisch Papa", new Set()), "a7f3-franzosisch-papa");
  assert.equal(R.newDeckId("a7f3c2d1-0000", "Spanisch", new Set(["a7f3-spanisch"])), "a7f3-spanisch-2");
  assert.equal(R.vocabIdPrefix("a7f3-spanisch"), "a7f3-");
  assert.equal(R.vocabIdPrefix("englisch"), "");
});
test("F42: deckVisibleTo spiegelt die Datenbankregeln", () => {
  const ctx = { account: "A", named: new Set(["d-named"]), grants: [{ deck_id: "p-ok", valid_until: null }, { deck_id: "p-old", valid_until: "2020-01-01T00:00:00Z" }], now: new Date("2026-12-18") };
  const v = (d) => R.deckVisibleTo(d, ctx);
  assert.equal(v({ id: "x", owner_account: "A", visibility: "private" }), true);
  assert.equal(v({ id: "x", owner_account: "B", visibility: "private" }), false);
  assert.equal(v({ id: "x", owner_account: "B", visibility: "shared" }), true);
  assert.equal(v({ id: "d-named", owner_account: "B", visibility: "private" }), true);
  assert.equal(v({ id: "p-ok", owner_account: "O", visibility: "premium" }), true);
  assert.equal(v({ id: "p-old", owner_account: "O", visibility: "premium" }), false);
  assert.equal(v({ id: "p-none", owner_account: "O", visibility: "premium" }), false);
  assert.equal(v({ id: "x", owner_account: "B", visibility: "private", share_status: "requested" }), false);
  assert.equal(v(null), false);
});
test("F42: Abzeichen am Set", () => {
  assert.equal(R.deckBadge({ visibility: "private", share_status: "none" }, true, 0), "privat");
  assert.equal(R.deckBadge({ visibility: "private", share_status: "none" }, true, 1), "mit 1 Familie geteilt");
  assert.equal(R.deckBadge({ visibility: "private", share_status: "none" }, true, 2), "mit 2 Familien geteilt");
  assert.equal(R.deckBadge({ visibility: "private", share_status: "requested" }, true, 0), "Antrag läuft");
  assert.equal(R.deckBadge({ visibility: "shared", share_status: "approved" }, true, 0), "für alle");
  assert.equal(R.deckBadge({ visibility: "premium" }, true, 0), "Premium");
  assert.equal(R.deckBadge({ visibility: "private", share_status: "none" }, false, 0), "geteilt");
  assert.equal(R.deckBadge({ visibility: "private", share_status: "rejected" }, true, 0), "privat (Antrag abgelehnt)");
});

/* ---------- F43: Registrierung und Personen ---------- */
test("F43: Benutzername, PIN, Passwort, E-Mail", () => {
  for (const ok of ["abc", "clara_2", "a".repeat(20), "x1y2z3"]) assert.equal(R.usernameOk(ok), true, ok);
  for (const bad of ["ab", "a".repeat(21), "Clara", "cla ra", "clärä", "a-b", ""]) assert.equal(R.usernameOk(bad), false, bad);
  assert.equal(R.pinOk("123456"), true);
  for (const ok of ["483915", "4839152", "48391527"]) assert.equal(R.pinOk(ok), true, ok);
  for (const bad of ["12345", "483915271", "12345a", "", "12 456"]) assert.equal(R.pinOk(bad), false, bad);
  for (const weak of ["000000", "111111", "123456", "654321", "234567", "121212", "696969", "123123", "112233", "1234567", "12345678", "98765432", "11111111"]) assert.equal(R.pinWeak(weak), true, weak);
  for (const fine of ["483915", "135790", "246810", "4839152", "19910507"]) assert.equal(R.pinWeak(fine), false, fine);
  assert.equal(R.pinProblem("483915"), null);
  assert.equal(R.pinProblem("123"), R.PIN_HINT);
  assert.equal(R.pinProblem("123456"), R.PIN_WEAK_HINT);
  assert.equal(R.passwordOk("12345678"), true);
  assert.equal(R.passwordOk("1234567"), false);
  assert.equal(R.emailOk("mama@example.org"), true);
  for (const bad of ["mama", "mama@", "@x.de", "ma ma@x.de", "mama@x"]) assert.equal(R.emailOk(bad), false, bad);
});
test("F43: höchstens MAX_KINDER Kinder", () => {
  assert.equal(R.MAX_KINDER, 6);
  assert.equal(R.kidAllowed(5), true);
  assert.equal(R.kidAllowed(6), false);
  assert.equal(R.kidAllowed(100, null), true);
});
test("F43: Einladungscode vereinheitlichen und prüfen", () => {
  assert.equal(R.normalizeInviteCode(" voka-ab23-cd45 "), "VOKA-AB23-CD45");
  assert.equal(R.normalizeInviteCode("vokaab23cd45"), "VOKA-AB23-CD45");
  assert.equal(R.normalizeInviteCode("ab23 cd45"), "VOKA-AB23-CD45");
  assert.equal(R.inviteCodeFormat("voka-ab23-cd45"), true);
  for (const bad of ["", "VOKA-AB23", "VOKA-AB23-CD4O", "VOKA-AB23-CD41", "VOKA-AB2L-CD45", "XYZ-AB23-CD45"]) assert.equal(R.inviteCodeFormat(bad), false, bad);
});
test("F43: Benutzernamen-Vorschläge", () => {
  assert.equal(R.usernameBase("Clara"), "clara");
  assert.equal(R.usernameBase("Jörg Müller"), "joergmueller");
  assert.equal(R.usernameBase("Al"), "al0");
  assert.equal(R.usernameBase("A".repeat(30)).length, 18);
  assert.equal(R.usernameOk(R.usernameBase("Zoë!")), true);
  assert.equal(R.usernameCandidates("clara")[1], "clara2");
  same(R.suggestUsernames("clara", ["clara", "clara2"]), ["clara3", "clara4", "clara5"]);
  same(R.suggestUsernames("Clara", [], 2), ["clara2", "clara3"]);
  assert.ok(R.suggestUsernames("x".repeat(30), []).every(R.usernameOk));
});
test("F43: Zustand eines Einladungscodes", () => {
  const now = new Date("2026-12-19T10:00:00Z");
  const inv = (o = {}) => ({ uses: 0, max_uses: 1, revoked: false, expires_at: "2027-01-01T00:00:00Z", ...o });
  assert.equal(R.inviteStatus(inv(), now), "offen");
  assert.equal(R.inviteStatus(inv({ expires_at: null }), now), "offen");
  assert.equal(R.inviteStatus(inv({ uses: 1 }), now), "aufgebraucht");
  assert.equal(R.inviteStatus(inv({ expires_at: "2026-12-19T09:00:00Z" }), now), "abgelaufen");
  assert.equal(R.inviteStatus(inv({ revoked: true, uses: 1 }), now), "widerrufen");
});
test("F81: Standardliste zeigt nur offene Codes", () => {
  const now = new Date("2026-12-19T10:00:00Z");
  const inv = (o = {}) => ({ uses: 0, max_uses: 1, revoked: false, expires_at: null, ...o });
  assert.equal(R.inviteVisible(inv(), false, now), true);
  assert.equal(R.inviteVisible(inv({ uses: 1 }), false, now), false);
  assert.equal(R.inviteVisible(inv({ revoked: true }), false, now), false);
  assert.equal(R.inviteVisible(inv({ expires_at: "2026-12-01T00:00:00Z" }), false, now), false);
  assert.equal(R.inviteVisible(inv({ uses: 1 }), true, now), true);
});

test("F118: Abzeichen zeigen Fortschritt zum Ziel", () => {
  const c = { best: 2, points: 4000, level: 7, secure: 120, langs3: 0 };
  const d = k => R.BADGES.find(x => x.key === k);
  same(R.badgeProgress(d("streak_3"), c), { cur: 2, goal: 3, pct: 67 });
  same(R.badgeProgress(d("points_1000"), c), { cur: 1000, goal: 1000, pct: 100 });   // nie über dem Ziel
  same(R.badgeProgress(d("level_10"), c), { cur: 7, goal: 10, pct: 70 });
  const x = { stars: [3, 1, 0, 2], secure: 60 };
  const sd = k => R.SET_BADGES.find(y => y.key === k);
  same(R.badgeProgress(sd("set_all_units_1star"), x), { cur: 3, goal: 4, pct: 75 });
  same(R.badgeProgress(sd("set_complete"), x), { cur: 1, goal: 4, pct: 25 });
  assert.equal(R.badgeProgress(sd("set_first_unit_3stars"), x), null);   // ohne Balken
  assert.equal(R.badgeProgress(sd("set_complete"), { stars: [], secure: 0 }), null);   // kein Ziel, kein Balken
});
test("F52: Paare finden bildet volle Bretter ohne doppelte Wörter oder Bedeutungen", () => {
  const ws = Array.from({ length: 14 }, (_, i) => ({ id: "w" + i, en: "e" + i, de: "d" + (i % 12) }));   // w12 hat dieselbe Bedeutung wie w0, w13 wie w1
  const boards = R.matchBoardsOf(ws, () => 3, () => .5, w => w.de);
  assert.equal(boards.length, R.MATCH_BOARDS);
  const seen = new Set();
  for (const b of boards) {
    assert.equal(b.dir, "match"); assert.equal(b.words.length, R.MATCH_PAIRS); assert.equal(b.w, b.words[0]);
    assert.equal(new Set(b.words.map(w => w.de)).size, R.MATCH_PAIRS);   // nie zwei gleiche Bedeutungen in einem Brett
    for (const w of b.words) { assert.ok(!seen.has(w.id)); seen.add(w.id); }
  }
});
test("F52: zu wenige Wörter geben keine Runde, nur volle Bretter zählen", () => {
  const mk = n => Array.from({ length: n }, (_, i) => ({ id: "w" + i, en: "e" + i, de: "d" + i }));
  assert.equal(R.matchBoardsOf(mk(3), () => 1, () => .5).length, 0);
  assert.equal(R.matchBoardsOf(mk(9), () => 1, () => .5).length, 2);   // 9 Wörter = 2 volle Bretter
});
test("F52: Ergebnis je Wort und Wirkung auf die Ersatzrunde", () => {
  const ws = [{ id: "a" }, { id: "b" }];
  same(R.matchResultOf(ws, new Set(["b"])).map(x => x.res), ["ok", "no"]);
  assert.equal(R.isPractice("match"), true);
  assert.equal(R.aheadOffered({ pool: 5, matchOk: true }), false);
  assert.equal(R.aheadOffered({ pool: 5 }), true);
});

test("F96: Tempo-Runde nimmt nur sichere Wörter, ab genug Wörtern, nie dasselbe Wort direkt hintereinander", () => {
  const ws = Array.from({ length: 12 }, (_, i) => ({ id: "w" + i, box: i < 10 ? 5 : 2 }));
  const box = w => w.box;
  assert.equal(R.tempoCardsOf(ws.slice(0, 9), box, Math.random).length, 0);   // nur 9 sichere Wörter
  const cards = R.tempoCardsOf(ws, box, Math.random);
  assert.equal(cards.length, R.TEMPO_CARDS);
  assert.ok(cards.every(c => c.dir === "recognize" && c.rep === 0 && c.w.box >= R.TEMPO_FROM));
  for (let i = 1; i < cards.length; i++) assert.notEqual(cards[i].w.id, cards[i - 1].w.id);
  assert.equal(R.isPractice("tempo"), true);
});
test("F96: Rekord erst ab der zweiten Runde, erster Wert zählt nicht als Rekord", () => {
  same(R.tempoBest(0, 12), { best: 12, record: false, first: true });
  same(R.tempoBest(12, 15), { best: 15, record: true, first: false });
  same(R.tempoBest(15, 9), { best: 15, record: false, first: false });
  same(R.tempoBest(undefined, 0), { best: 0, record: false, first: false });
});

test("F119: Wochenrückblick nur sonntags (diese Woche) und montags (letzte Woche)", () => {
  same(R.weekReviewRange("2026-12-27"), { start: "2026-12-21", end: "2026-12-27", kind: "now" });   // Sonntag
  same(R.weekReviewRange("2026-12-28"), { start: "2026-12-21", end: "2026-12-27", kind: "last" });  // Montag
  for (const d of ["2026-12-29", "2026-12-30", "2026-12-31", "2027-01-01", "2027-01-02"]) assert.equal(R.weekReviewRange(d), null);
  same(R.weekReviewRange("2027-01-03"), { start: "2026-12-28", end: "2027-01-03", kind: "now" });   // über den Jahreswechsel
});
test("F119: Wochenzahlen zählen nur die Tage der Woche", () => {
  const range = { start: "2026-12-21", end: "2026-12-27" };
  const days = { "2026-12-20": { words: 50 }, "2026-12-21": { words: 12, qualified: true }, "2026-12-23": { words: 4 }, "2026-12-27": { words: 0, qualified: true }, "2026-12-28": { words: 9 } };
  const pts = { "2026-12-20": 99, "2026-12-21": 120, "2026-12-27": 50 };
  const badges = { streak_3: { earned_at: "2026-12-23T10:00:00Z" }, level_5: { earned_at: "2026-12-10T10:00:00Z" } };
  same(R.weekReview(range, days, pts, badges), { practiced: 3, done: 2, answers: 16, points: 170, newBadges: ["streak_3"] });
  same(R.weekReview(range, {}, {}, {}), { practiced: 0, done: 0, answers: 0, points: 0, newBadges: [] });
});

test("F142: Zieldatum gilt für den ganzen Weg: Wörter der folgenden Etappen zählen geschätzt mit", () => {
  const stage = (id, level, n, no) => ({ id, level, title: id, stage_no: no, steps: Array.from({ length: n }, (_, i) => ({ deck: "d", unit: id + i })) });
  const stages = [stage("a1", "A1", 3, 1), stage("a2", "A2", 4, 2), stage("b1", "B1", 5, 3)];
  const m = R.pathSeriesMap(stages, "a1", [], 1, false);
  const needs = R.pathSeriesNeeds(m, 20, 10);
  same(needs, [{ label: "A1", words: 20, est: false, units: 2 }, { label: "A2", words: 40, est: true, units: 4 }, { label: "B1", words: 50, est: true, units: 5 }]);
  assert.equal(R.pathSeriesRemaining(needs), 110);
  assert.equal(R.pathSeriesNeeds(m, 0, 0)[1].words, 4 * R.PATH_WORDS_PER_UNIT);   // ohne Mittelwert: Annahme
  same(R.pathSeriesNeeds(null, 5, 10), []);
  // übersprungene und geschaffte Etappen zählen nicht
  const m2 = R.pathSeriesMap(stages, "a2", ["a1"], 0, false);
  same(R.pathSeriesNeeds(m2, 8, 10).map(x => x.label), ["A2", "B1"]);
  // mit Zieldatum steigt die Tagesportion gegenüber „nur die laufende Etappe“
  const own = R.pathPerDay({ remaining: 20, daysLeft: 20, tempo: "normal" }), whole = R.pathPerDay({ remaining: 110, daysLeft: 20, tempo: "normal" });
  assert.ok(whole > own); assert.equal(whole, 6);
});
test("F142: Reicht die Zeit? Ehrlicher Hinweis, wie weit es bis zum Datum reicht", () => {
  const needs = [{ label: "A1", words: 100 }, { label: "A2", words: 100 }, { label: "B1", words: 100 }];
  const r = R.pathSeriesReach(needs, 14);   // 14 Tage × 15 = 210 Wörter
  same(r, { all: false, done: 2, of: 3, label: "A2" });
  assert.match(R.pathSeriesReachText(r, 14), /bis A2 \(2 von 3 Etappen\)/);
  assert.match(R.pathSeriesReachText(R.pathSeriesReach(needs, 2), 2), /nicht einmal die laufende Etappe/);
  assert.equal(R.pathSeriesReachText(R.pathSeriesReach(needs, 30), 30), "");   // 450 ≥ 300
  assert.equal(R.pathSeriesReachText(R.pathSeriesReach(needs, null), null), "");   // ohne Datum keine Warnung
});

test("F68: Montag der Woche und reihum wechselnde Challenge", () => {
  assert.equal(R.weekMondayOf("2026-12-27"), "2026-12-21");   // Sonntag
  assert.equal(R.weekMondayOf("2026-12-21"), "2026-12-21");   // Montag
  assert.equal(R.weekMondayOf("2027-01-01"), "2026-12-28");   // über den Jahreswechsel
  const ids = [0, 1, 2, 3].map(i => R.challengeOf(["2026-12-21", "2026-12-28", "2027-01-04", "2027-01-11"][i]).id);
  assert.equal(new Set(ids.slice(0, 3)).size, 3); assert.equal(ids[3], ids[0]);   // drei verschiedene, dann wieder von vorn
});
test("F68b: Monatsziel mit drei Stufen (20, 25, jeder Tag), nur laufender und letzter Monat", () => {
  const mk = (ym, n) => Object.fromEntries(Array.from({ length: n }, (_, i) => [ym + "-" + String(i + 1).padStart(2, "0"), { words: 3 }]));
  const keys = d => R.periodBadgesEarned(d, "2026-12-29").filter(b => b.key.startsWith("month_")).map(b => b.key);
  same(keys(mk("2026-12", 19)), []);
  same(keys(mk("2026-12", 20)), ["month_2026-12"]);                                  // Bronze behält den alten Schlüssel
  same(keys(mk("2026-12", 25)), ["month_2026-12", "month_2026-12:s"]);
  same(keys(mk("2026-12", 31)), ["month_2026-12", "month_2026-12:s", "month_2026-12:g"]);
  same(keys(mk("2026-11", 30)), ["month_2026-11", "month_2026-11:s", "month_2026-11:g"]);   // November hat 30 Tage
  same(keys({ ...mk("2026-11", 22), ...mk("2026-10", 25) }), ["month_2026-11"]);   // Oktober ist zu alt
  assert.equal(R.periodBadgeInfo("month_2026-12").name, "Monatsziel Dezember 2026 · Bronze");
  assert.equal(R.periodBadgeInfo("month_2026-02:g").desc, "An jedem Tag im Monat geübt (28 Tage)");
  assert.equal(R.periodBadgeInfo("streak_7"), null);
  assert.equal(R.periodKey("month_2026-12", 2), "month_2026-12:g");
});
test("F68b: Wochen-Challenge mit Stufen, Schreib-Woche zählt nur richtige Antworten", () => {
  same(JSON.parse(JSON.stringify(R.CHALLENGES.map(c => c.goals))), [[50, 100, 150], [5, 6, 7], [150, 250, 400]]);
  const keysOf = (days, today, mon) => R.periodBadgesEarned(days, today).filter(b => b.key.startsWith("challenge_" + mon)).map(b => b.key);
  // Tage-Woche (Montag 4.1.)
  const week = ["2027-01-04", "2027-01-05", "2027-01-06", "2027-01-07", "2027-01-08", "2027-01-09", "2027-01-10"];
  const mk = n => Object.fromEntries(week.slice(0, n).map(d => [d, { words: 3 }]));
  assert.equal(R.challengeOf("2027-01-04").id, "tage");
  same(keysOf(mk(4), "2027-01-10", "2027-01-04"), []);
  same(keysOf(mk(5), "2027-01-10", "2027-01-04"), ["challenge_2027-01-04"]);
  same(keysOf(mk(6), "2027-01-10", "2027-01-04"), ["challenge_2027-01-04", "challenge_2027-01-04:s"]);
  same(keysOf(mk(7), "2027-01-10", "2027-01-04"), ["challenge_2027-01-04", "challenge_2027-01-04:s", "challenge_2027-01-04:g"]);
  // Schreib-Woche (Montag 28.12.): 60 Schreib-Antworten, davon nur 40 richtig = noch keine Bronze
  assert.equal(R.challengeOf("2026-12-28").id, "schreiben");
  const sw = { "2026-12-28": { words: 60, recall_words: 60, recall_right: 40 } };
  same(keysOf(sw, "2026-12-29", "2026-12-28"), []);
  sw["2026-12-29"] = { words: 20, recall_words: 20, recall_right: 20 };
  same(keysOf(sw, "2026-12-29", "2026-12-28"), ["challenge_2026-12-28"]);
  // Alte Tage ohne recall_right zählen alle Schreib-Antworten (laufende Woche fällt nicht zurück)
  assert.equal(R.periodProgress({ "2026-12-28": { words: 55, recall_words: 55 } }, "2026-12-29").week.cur, 55);
});
test("F68b: Stand für die Anzeige: nächste Stufe, Gold = nichts mehr offen", () => {
  const d3 = { "2027-01-04": { words: 5 }, "2027-01-05": { words: 5 }, "2027-01-06": { words: 5 } };
  const p = R.periodProgress(d3, "2027-01-06");
  assert.equal(p.week.key, "challenge_2027-01-04");   // Bronze noch offen
  assert.equal(p.week.next, 0); assert.equal(p.week.goal, 5); assert.equal(p.week.tier, 0); assert.equal(p.week.left, 4);   // Mittwoch: noch Do–So
  assert.equal(p.month.goal, R.MONTH_BADGE_DAYS); assert.equal(p.month.key, "month_2027-01");
  const full = {}; for (let d = 1; d <= 31; d++) full["2026-12-" + String(d).padStart(2, "0")] = { words: 1 };
  const g = R.periodProgress(full, "2026-12-31").month;
  assert.equal(g.tier, 3); assert.equal(g.next, null); assert.equal(g.key, "month_2026-12:g");
  const six = { ...d3, "2027-01-07": { words: 1 }, "2027-01-08": { words: 1 }, "2027-01-09": { words: 1 } };
  const s = R.periodProgress(six, "2027-01-09");
  assert.equal(s.week.tier, 2); assert.equal(s.week.next, 2); assert.equal(s.week.key, "challenge_2027-01-04:g");   // Silber da, Gold fehlt
  assert.equal(R.periodProgress({}, "2027-01-10").week.left, 0);   // Sonntag
});

/* ---------- Ranglisten-Gruppen (F30) ---------- */
test("F30: Grenzen der Beta", () => {
  assert.equal(R.GROUP_MAX_MEMBERS, 30);
  assert.equal(R.GROUP_NAME_MAX, 30);
  assert.equal(R.groupHasRoom(28, 2), true);
  assert.equal(R.groupHasRoom(29, 2), false);
});
test("F30: Gruppen-Code (8 Zeichen, ohne I L O 0 1)", () => {
  assert.equal(R.normGroupCode(" k7m2-q9xa "), "K7M2Q9XA");
  assert.equal(R.normGroupCode(null), "");
  assert.equal(R.groupCodeOk("k7m2q9xa"), true);
  assert.equal(R.groupCodeOk("K7M2 Q9XA"), true);
  for (const bad of ["", "K7M2Q9X", "K7M2Q9XAB", "K7M2Q9X0", "K7M2Q9XI", "K7M2Q9XL", "K7M2Q9XO", "K7M2Q9X1", "K7M2Q9X!"]) assert.equal(R.groupCodeOk(bad), false, bad);
});
test("F30: Überschrift und Familien-Name", () => {
  assert.equal(R.groupTitle("Freundinnen", null), "Freundinnen");
  assert.equal(R.groupTitle("Klasse", "Französisch"), "Klasse · nur Französisch");
  assert.equal(R.familyGroupName("Familie Berge"), "Familie Berge");
  assert.equal(R.familyGroupName("Berge"), "Familie Berge");
  assert.equal(R.familyGroupName("x".repeat(60)).length, 30);
});

test("emptyHomeKind: leere Startseite für Eltern und Kinder (F75)", () => {
  assert.equal(R.emptyHomeKind("parent", 0, 0), "parent");
  assert.equal(R.emptyHomeKind("admin", 0, 0), "parent");
  assert.equal(R.emptyHomeKind("parent", 1, 0), "parentNoWords");
  assert.equal(R.emptyHomeKind("kid", 0, 0), "kid");
  assert.equal(R.emptyHomeKind("kid", 1, 0), "kid");
  assert.equal(R.emptyHomeKind("parent", 1, 5), null);
  assert.equal(R.emptyHomeKind("kid", 3, 5), null);
});

test("F78: Kinder-Adressen erkennen", () => {
  assert.equal(R.isKidAddress("clara@vokabelheft.local"), true);
  assert.equal(R.isKidAddress("  Clara@Vokabelheft.LOCAL "), true);
  assert.equal(R.isKidAddress("mama@example.de"), false);
  assert.equal(R.isKidAddress("x@vokabelheft.local.de"), false);
  assert.equal(R.isKidAddress("a@b.de", "b.de"), true);
  assert.equal(R.isKidAddress(""), false);
});

test("F78: Link aus der Mail im Adressteil lesen", () => {
  same(R.authLinkState("#access_token=abc&refresh_token=x&type=recovery"), { kind: "recovery" });
  same(R.authLinkState("#access_token=abc&type=magiclink"), { kind: "magiclink" });
  same(R.authLinkState("#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired"), { kind: "error", expired: true });
  same(R.authLinkState("#error=server_error&error_code=unexpected_failure&error_description=boom"), { kind: "error", expired: false });
  same(R.authLinkState(""), { kind: "none" });
  same(R.authLinkState("#type=recovery"), { kind: "none" });
  same(R.authLinkState("#abschnitt"), { kind: "none" });
});

test("F83: Warntext beim Konto löschen", () => {
  assert.match(R.deleteWarning({ kinder: 2, eltern: 1, letzter: true }), /alle 2 Kinder/);
  assert.match(R.deleteWarning({ kinder: 1, eltern: 1, letzter: true }), /das Kind/);
  assert.doesNotMatch(R.deleteWarning({ kinder: 0, eltern: 1, letzter: true }), /Kind/);
  assert.match(R.deleteWarning({ kinder: 3, eltern: 2, letzter: false }), /nur deine eigene Person/);
});

test("passwordChangeCheck: altes Passwort, Länge, Wiederholung (F82)", () => {
  assert.equal(R.passwordChangeCheck("alt12345", "neu12345", "neu12345", true), null);
  assert.equal(R.passwordChangeCheck("", "neu12345", "neu12345", true), "old_missing");
  assert.equal(R.passwordChangeCheck("alt12345", "kurz", "kurz", true), "short");
  assert.equal(R.passwordChangeCheck("alt12345", "neu12345", "neu12346", true), "mismatch");
  assert.equal(R.passwordChangeCheck("alt12345", "alt12345", "alt12345", true), "same");
  assert.equal(R.passwordChangeCheck("", "neu12345", "neu12345", false), null);
  assert.equal(R.passwordChangeCheck("", "neu12345", "x", false), "mismatch");
});

// ---------- F44: Datenschutz ----------
test("F44: Version des Datenschutztextes passt zur Seite und hat das erwartete Format", () => {
  assert.equal(R.privacyVersionOk(R.PRIVACY_VERSION), true);
  for (const bad of ["", "2026-12", "2026-12-22x", "bösartig", "2026-12-22'; drop", null, undefined]) assert.equal(R.privacyVersionOk(bad), false, String(bad));
  const html = fs.readFileSync(path.join(__dirname, "..", "datenschutz.html"), "utf8");
  assert.ok(html.includes('id="privacyVersion">' + R.PRIVACY_VERSION + "<"), "datenschutz.html nennt eine andere Version als rules.js");
});
test("F44: Dateiname des Exports", () => {
  assert.equal(R.exportFileName("2026-12-22"), "vokabelheft-daten-2026-12-22.json");
});
test("F44: Rechtsseiten sind im Service Worker und im Footer verlinkt", () => {
  const sw = fs.readFileSync(path.join(__dirname, "..", "sw.js"), "utf8");
  assert.ok(sw.includes('"impressum.html"') && sw.includes('"datenschutz.html"'));
  const v = fs.readFileSync(path.join(__dirname, "..", "js/shared/version.js"), "utf8");
  assert.ok(v.includes("impressum.html") && v.includes("datenschutz.html"));
});

test("F24: userKeysToPurge wählt nur personenbezogene Schlüssel der eigenen Umgebung", () => {
  const keys = ["vh.auth", "vh.env", "vh.u.a1.progress", "vh.u.a1.queue", "vh.u.b2.profile", "vh.u.b2.unitsoff.englisch",
    "vh.u.a1.migrated", "vh.profiles", "vh.p.x", "vh.test.u.a1.progress", "other", null];
  same(R.userKeysToPurge(keys, "vh.", null), ["u.a1.progress", "u.a1.queue", "u.b2.profile", "u.b2.unitsoff.englisch"]);
  same(R.userKeysToPurge(keys, "vh.", "a1"), ["u.b2.profile", "u.b2.unitsoff.englisch"]);
  same(R.userKeysToPurge(keys, "vh.test.", null), ["u.a1.progress"]);
  same(R.userKeysToPurge(undefined, "vh.", null), []);
});

test("F69: Navigation der Eltern-Seiten", () => {
  same(R.navItemsFor({ role: "parent" }).map(x => x.id), ["lernende", "vokabeln", "pfade", "ranglisten", "konto"]);
  same(R.navItemsFor({ role: "admin", is_operator: true }).length, 5);
  same(R.navItemsFor({ role: "kid" }), []);
  same(R.navItemsFor(null), []);
  assert.ok(R.PARENT_NAV.every(x => x.href.endsWith(".html") && x.label && x.icon));
  assert.equal(new Set(R.PARENT_NAV.map(x => x.id)).size, R.PARENT_NAV.length);
});

test("F69c: Navigation der Betreiber-Seiten nur für den Betreiber", () => {
  same(R.operatorNavFor({ role: "parent", is_operator: true }).map(x => x.id), ["konten", "einladungen", "sets", "pfade", "system"]);
  same(R.operatorNavFor({ role: "parent", is_operator: false }), []);
  same(R.operatorNavFor({ role: "kid", is_operator: true }), []);
  same(R.operatorNavFor(null), []);
  assert.equal(new Set(R.OPERATOR_NAV.map(x => x.id)).size, R.OPERATOR_NAV.length);
});

test("F47: Funktionen, Tarife, Suche und Sortierung der Konten-Liste", () => {
  same(R.FEATURES.map(f => f.id), ["photo_import", "example_sentences"]);
  assert.ok(R.FEATURES.every(f => /^[a-z_]{1,30}$/.test(f.id) && f.label && f.hint));
  assert.equal(R.featureLabel("photo_import"), "Foto auslesen");
  assert.equal(R.featureLabel("unbekannt"), "unbekannt");
  assert.equal(R.planLabel("family"), "Familie");
  assert.equal(R.planLabel("xyz"), "xyz");
  assert.ok(R.PLANS.every(p => /^[a-z0-9_]{1,24}$/.test(p[0])));
  const a = [
    { name: "Berge", type: "family", plan: "beta", last_active: "2026-12-20T10:00:00Z", created_at: "2026-01-01T00:00:00Z" },
    { name: "Albers", type: "single", plan: "free", last_active: null, created_at: "2026-06-01T00:00:00Z" },
    { name: "Müller", type: "family", plan: "family", last_active: "2026-12-21T10:00:00Z", created_at: "2026-03-01T00:00:00Z" }
  ];
  same(R.sortAccounts(a, "name").map(x => x.name), ["Albers", "Berge", "Müller"]);
  same(R.sortAccounts(a, "active").map(x => x.name), ["Müller", "Berge", "Albers"]);
  same(R.sortAccounts(a, "created").map(x => x.name), ["Albers", "Müller", "Berge"]);
  assert.equal(a[0].name, "Berge"); // Eingabe bleibt unverändert
  same(a.filter(x => R.accountMatches(x, "BERG")).map(x => x.name), ["Berge"]);
  same(a.filter(x => R.accountMatches(x, "einzel")).map(x => x.name), ["Albers"]);
  same(a.filter(x => R.accountMatches(x, "gratis")).map(x => x.name), ["Albers"]);
  assert.equal(a.filter(x => R.accountMatches(x, "  ")).length, 3);
});

test("F47: agoText", () => {
  const now = new Date("2026-12-22T12:00:00Z");
  assert.equal(R.agoText(null, now), "noch nie");
  assert.equal(R.agoText("2026-12-22T01:00:00Z", now), "heute");
  assert.equal(R.agoText("2026-12-21T01:00:00Z", now), "gestern");
  assert.equal(R.agoText("2026-12-12T12:00:00Z", now), "vor 10 Tagen");
  assert.equal(R.agoText("2026-06-22T12:00:00Z", now), "vor 6 Monaten");
  assert.equal(R.agoText("2024-12-20T12:00:00Z", now), "vor 2 Jahren");
});

test("F69d: Betreiber-Navigation hat Symbole", () => {
  assert.ok(R.OPERATOR_NAV.every(x => x.icon && x.label && x.href));
});

test("F73: Units einklappen", () => {
  same(R.closedUnits(null, ["a"]), []);
  same(R.closedUnits("x", ["a"]), []);
  same(R.closedUnits(["a", "weg", "a", 3], ["a", "b"]), ["a"]);
  const c = ["a"];
  same(R.toggleClosed(c, "b"), ["a", "b"]);
  same(R.toggleClosed(c, "a"), []);
  same(c, ["a"]); // Eingabe bleibt unverändert
  same(R.setAllClosed(["x"], ["a", "b"], true), ["x", "a", "b"]);
  same(R.setAllClosed(["x", "a"], ["a", "b"], false), ["x"]);
  const box = (w, dir) => w.box;
  assert.equal(R.learnedCount([{ box: 6 }, { box: 5 }, { box: 6 }], box), 2);
  assert.equal(R.learnedCount(null, box), 0);
});

/* ---------- Tarife (F46a) ---------- */
const PLAN_FREE = { effective_plan: "free", granted: [], used: { kids: 1, decks: 2, photo_import: 3 },
  limits: { kids: { value: 1 }, decks: { value: 3 }, shared_in: { value: 3 }, rank_groups: { value: 1 },
    photo_import: { value: 3, period: "total" }, example_sentences: { value: 0, period: "month" } } };
const PLAN_BETA = { effective_plan: "beta", granted: [], used: {},
  limits: { kids: { value: 6 }, decks: { value: null }, shared_in: { value: null }, rank_groups: { value: 5 },
    photo_import: { value: 0, period: "month" }, example_sentences: { value: 0, period: "month" } } };
test("F46a: Verbrauch als Text", () => {
  assert.equal(R.usageText(2, { value: 3 }), "2 von 3");
  assert.equal(R.usageText(9, { value: 3, period: "total" }), "3 von 3 (einmalig)");
  assert.equal(R.usageText(1, { value: 30, period: "month" }), "1 von 30 in diesem Monat");
  assert.equal(R.usageText(7, { value: null }), "unbegrenzt");
  assert.equal(R.usageText(0, { value: 0 }), "nicht enthalten");
});
test("F49a: Jahres- und Monatskontingent als Text und als Sperre", () => {
  assert.equal(R.usageText(5, { value: 120, period: "year" }), "5 von 120 in den letzten 12 Monaten");
  assert.equal(R.usageText(130, { value: 120, period: "year" }), "120 von 120 in den letzten 12 Monaten");
  const full = R.featureState({ ...PLAN_FREE, effective_plan: "family", used: { photo_import: 120 }, limits: { photo_import: { value: 120, period: "year" } } }, "photo_import", false);
  same([full.show, full.ok], [true, false]);
  assert.ok(full.note.startsWith("Du hast in den letzten 12 Monaten alle 120 Versuche genutzt."));
  const part = R.featureState({ ...PLAN_FREE, effective_plan: "family_month", used: { photo_import: 4 }, limits: { photo_import: { value: 10, period: "month" } } }, "photo_import", false);
  same([part.ok, part.note], [true, "In deinem Tarif: 4 von 10 in diesem Monat genutzt."]);
  assert.equal(R.planLabel("family_month"), "Familie (monatlich)");
  assert.equal(R.planLabel("single_month"), "Einzel (monatlich)");
});
test("F49a: Kosten in Cent als Euro-Text", () => {
  assert.equal(R.centsText(0), "0,00 €");
  assert.equal(R.centsText(null), "0,00 €");
  assert.equal(R.centsText(0.2), "<0,01 €");
  assert.equal(R.centsText(3.15), "0,03 €");
  assert.equal(R.centsText(189.45), "1,89 €");
  assert.equal(R.centsText(1240), "12,40 €");
  assert.equal(R.centsText("6.3"), "0,06 €");
  assert.equal(R.avgCents(630, 2), 315);
  assert.equal(R.avgCents(5, 0), null);
});
test("F46a: Zeilen für Mein Tarif", () => {
  const rows = R.planRows(PLAN_FREE, "family");
  same(rows.map(r => r.label), R.PLAN_KEYS.map(k => k[1]));
  assert.equal(rows[0].text, "1 von 1");
  assert.equal(rows[5].text, "nicht enthalten");
  assert.equal(R.planRows(PLAN_FREE, "single")[0].label, "Eigene Sets");
  same(R.planRows(PLAN_BETA, "family").map(r => r.label), ["Kinder", "Eigene Sets", "Geteilte Sets von anderen", "Eigene Ranglisten"]);
  assert.equal(R.planRows({ ...PLAN_BETA, granted: ["photo_import"] }, "family")[4].text, "für dich freigeschaltet");
});
test("F46a: Funktionen zeigen oder sperren", () => {
  same(R.featureState(PLAN_BETA, "photo_import", false).show, false);
  same(R.featureState(PLAN_BETA, "photo_import", true).ok, true);
  same(R.featureState({ ...PLAN_BETA, granted: ["photo_import"] }, "photo_import", false).ok, true);
  const used = R.featureState(PLAN_FREE, "photo_import", false);
  same([used.show, used.ok], [true, false]);
  const no = R.featureState(PLAN_FREE, "example_sentences", false);
  same([no.show, no.ok, no.note], [true, false, "Das ist in deinem Tarif nicht enthalten."]);
  assert.equal(R.featureState({ ...PLAN_FREE, used: { photo_import: 1 } }, "photo_import", false).note, "In deinem Tarif: 1 von 3 (einmalig) genutzt.");
});
test("F46a: Ablauf in der Konten-Liste", () => {
  const now = new Date("2026-12-23T10:00:00Z");
  assert.equal(R.planStatusText({ plan_until: null }, now), "");
  assert.equal(R.planStatusText({ plan_until: "2026-12-22T00:00:00Z" }, now), "abgelaufen, gilt als Gratis");
  assert.equal(R.planStatusText({ plan_until: "2027-01-02T10:00:00Z" }, now), "läuft in 10 Tagen aus");
  assert.equal(R.planStatusText({ plan_until: "2027-06-01T00:00:00Z" }, now), "");
});

test("F28: Grenzen in rules.js und in der Migration sind dieselben Zahlen", () => {
  const maxPoints = Math.max(...Object.values(R.POINTS).flatMap(o => Object.values(o)));
  assert.equal(R.POINTS_MAX_PER_ANSWER, maxPoints, "mehr Punkte je Antwort als die Grenze erlaubt");
  const sql = fs.readFileSync(path.join(__dirname, "..", "supabase", "migration-ranglisten-grenzen.sql"), "utf8");
  const num = name => Number(new RegExp(":= (\\d+);\\s+-- " + name).exec(sql)[1]);
  assert.equal(num("DAY_ANSWERS_MAX"), R.DAY_ANSWERS_MAX);
  assert.equal(num("POINTS_MAX_PER_ANSWER"), R.POINTS_MAX_PER_ANSWER);
  assert.equal(num("DAY_WINDOW_PAST"), R.DAY_WINDOW_PAST);
  const schema = fs.readFileSync(path.join(__dirname, "..", "supabase", "schema.sql"), "utf8");
  assert.ok(schema.includes("deck_days_plausibel_trg") && schema.includes("practice_days_plausibel_trg"));
  assert.ok(schema.includes("max_words  constant int := 2000;") && schema.includes("past_days  constant int := 60;"));
});

// F48: Texte der Startseite je nach Registrierung
test("F48: startState: Beta nur mit Einladung, offen = kostenlos starten", () => {
  const zu = R.startState(false), auf = R.startState(true);
  assert.equal(zu.open, false); assert.equal(zu.mail, true);
  assert.match(zu.cta, /Einladungscode/); assert.match(zu.hint, /Einladung/);
  assert.equal(auf.open, true); assert.equal(auf.mail, false); assert.match(auf.cta, /Kostenlos/);
  assert.equal(zu.ctaHref, "registrieren.html"); assert.equal(auf.ctaHref, "registrieren.html");
  for (const v of [undefined, null, 0, ""]) assert.equal(R.startState(v).open, false);
});

test("F49b: Kaufoptionen, Preistext und Abo-Stand", () => {
  const prices = [
    { plan: "family_month", interval: "month", amount_cents: 400, currency: "eur", label: "m" },
    { plan: "family", interval: "year", amount_cents: 3900, currency: "eur", label: "j" }];
  const o = R.purchaseOptions(prices);
  assert.deepEqual(Array.from(o, x => x.plan), ["family", "family_month"]);   // Jahresplan zuerst
  assert.equal(o[0].text, "39 € pro Jahr");
  assert.equal(o[1].text, "4 € pro Monat");
  assert.equal(o[0].saving, 900);   // 12 × 4 € − 39 €
  assert.equal(o[1].saving, 0);
  assert.equal(R.priceText({ amount_cents: 450, interval: "month" }), "4,50 € pro Monat");
  assert.equal(R.purchaseOptions(null).length, 0);
  assert.equal(R.purchaseOptions([prices[1]])[0].saving, 0);   // ohne Monatsplan nichts zu vergleichen
  assert.equal(R.billingStatusText(null), null);
  assert.match(R.billingStatusText({ status: "active", current_period_end: "2027-12-23T00:00:00Z" }), /^Dein Abo ist aktiv und verlängert sich am \d+\.\d+\.2027\.$/);
  assert.match(R.billingStatusText({ status: "active", cancel_at_period_end: true, current_period_end: "2027-12-23T00:00:00Z" }), /gekündigt/);
  assert.match(R.billingStatusText({ status: "past_due" }), /Zahlung hat nicht geklappt/);
  assert.match(R.billingStatusText({ status: "trialing" }), /kostenlos/);
  assert.equal(R.billingStatusText({ status: "canceled" }), "Dein Abo ist beendet.");
});

test("F49b: Kinder-Ansicht nach Rolle, nicht nach Mail-Endung", () => {
  assert.equal(R.kidView("stefan@vokabelheft.local", { role: "parent" }, "vokabelheft.local"), false);   // Betreiber mit technischer Adresse
  assert.equal(R.kidView("mia@vokabelheft.local", { role: "kid" }, "vokabelheft.local"), true);
  assert.equal(R.kidView("mama@example.de", { role: "kid" }, "vokabelheft.local"), true);
  assert.equal(R.kidView("mia@vokabelheft.local", null, "vokabelheft.local"), true);    // Profil nicht geladen: sicher bleiben
  assert.equal(R.kidView("mama@example.de", null, "vokabelheft.local"), false);
});

test("F49b: Kündigung per cancel_at zeigt das Enddatum", () => {
  assert.match(R.billingStatusText({ status: "active", cancel_at_period_end: false, cancel_at: "2027-12-23T00:00:00Z", current_period_end: "2027-11-23T00:00:00Z" }), /gekündigt und läuft bis 2\d\.12\.2027/);
  assert.match(R.billingStatusText({ status: "active", cancel_at_period_end: true, cancel_at: null, current_period_end: "2027-12-23T00:00:00Z" }), /gekündigt und läuft bis \d+\.12\.2027/);
  assert.match(R.billingStatusText({ status: "active", cancel_at_period_end: false, cancel_at: null, current_period_end: "2027-12-23T00:00:00Z" }), /verlängert sich/);   // zurückgenommen
});

test("F51: Hör-Diktat gibt 8/4/0 Punkte, nur für die ersten DICT_POINTS_DAY Antworten am Tag", () => {
  assert.equal(R.dictPoints("ok", 0), 8);
  assert.equal(R.dictPoints("near", 0), 4);
  assert.equal(R.dictPoints("no", 0), 0);
  assert.equal(R.dictPoints("ok", R.DICT_POINTS_DAY - 1), 8);
  assert.equal(R.dictPoints("ok", R.DICT_POINTS_DAY), 0);
  // nie mehr als 15 je Antwort (F28)
  assert.ok(R.dictPoints("ok", 0) <= R.POINTS_MAX_PER_ANSWER);
});
test("F51: Hör-Diktat ist Übung (keine Stufen, Weg b nie), Rundenpunkte kommen aus den vergebenen Punkten", () => {
  assert.equal(R.isPractice("dictate"), true);
  same(R.roundSummary("dictate", [{ dir: "dictate", res: "ok", pts: 8 }, { dir: "dictate", res: "ok", pts: 0 }, { dir: "dictate", res: "near", pts: 4 }], false),
    { words: 12, bonus: 0, total: 12 });
  assert.equal(R.dayTaskAfterRound("dictate", 10, day(0, 0, 0), NOTHING), null);
});
test("F51: Diktat-Runde hat höchstens DICT_ROUND Karten, bevorzugt niedrige Stufen, Richtung dictate", () => {
  const pool = Array.from({ length: 30 }, (_, i) => ({ id: "w" + i }));
  const box = w => Number(w.id.slice(1)) < 15 ? 1 : 6;
  const cards = R.dictCardsOf(pool, box, () => 0.5);
  assert.equal(cards.length, R.DICT_ROUND);
  assert.ok(cards.every(c => c.dir === "dictate" && c.rep === 0));
  assert.ok(cards.every(c => box(c.w) === 1));
  assert.equal(R.dictCardsOf(pool.slice(0, 3), box, Math.random).length, 3);
});

test("F91b: puzzleTokens zerlegt einen Satz, Satzzeichen am Ende bleibt fest, zu kurz oder zu lang gibt null", () => {
  same(R.puzzleTokens("I'm from Greenwich."), { tokens: ["I'm", "from", "Greenwich"], end: "." });
  same(R.puzzleTokens("  Where   are you, Tom?  "), { tokens: ["Where", "are", "you,", "Tom"], end: "?" });
  same(R.puzzleTokens("Wow it is cold!!"), { tokens: ["Wow", "it", "is", "cold"], end: "!!" });
  same(R.puzzleTokens("We like cats"), { tokens: ["We", "like", "cats"], end: "" });
  assert.equal(R.puzzleTokens("Hello there."), null);
  assert.equal(R.puzzleTokens(""), null);
  assert.equal(R.puzzleTokens(null), null);
  assert.equal(R.puzzleTokens("one two three four five six seven eight nine ten."), null);
  assert.ok(R.puzzleTokens("one two three four five six seven eight nine."));
});
test("F91b: puzzleOk braucht Satz im passenden Umfang und eine Übersetzung", () => {
  assert.equal(R.puzzleOk({ example: "I like cats.", example_de: "Ich mag Katzen." }), true);
  assert.equal(R.puzzleOk({ example: "I like cats.", example_de: " " }), false);
  assert.equal(R.puzzleOk({ example: "I like cats." }), false);
  assert.equal(R.puzzleOk({ example_de: "Ich mag Katzen." }), false);
  assert.equal(R.puzzleOk({ example: "Hi there.", example_de: "Hallo." }), false);
});
test("F91b: puzzleOrder mischt, nie schon die richtige Reihenfolge, auch bei festem Zufall", () => {
  const t = ["I", "like", "cats"];
  for (const r of [() => 0, () => 0.999, () => 0.5, Math.random]) {
    const o = R.puzzleOrder(t, r);
    assert.deepEqual([...o].sort(), [0, 1, 2]);
    assert.notDeepEqual(Array.from(o), [0, 1, 2]);
  }
  // lauter gleiche Wörter: es gibt keine andere Reihenfolge, die Funktion liefert trotzdem eine Permutation
  assert.equal(R.puzzleOrder(["a", "a", "a"], Math.random).length, 3);
});
test("F91b: puzzleJudge: richtig, fast (eine Karte am falschen Platz), falsch", () => {
  const t = ["I'm", "from", "Greenwich"];
  assert.equal(R.puzzleJudge(["I'm", "from", "Greenwich"], t).res, "ok");
  const near = R.puzzleJudge(["I'm", "Greenwich", "from"], t);
  assert.equal(near.res, "near"); same(near.wrong, [1, 2]);
  assert.equal(R.puzzleJudge(["from", "I'm", "Greenwich"], t).res, "near");
  assert.equal(R.puzzleJudge(["Greenwich", "from", "I'm"], t).res, "no");
  // eine Karte weit verschoben ist noch "fast"
  assert.equal(R.puzzleJudge(["b", "c", "d", "a"], ["a", "b", "c", "d"]).res, "near");
  assert.equal(R.puzzleJudge(["c", "d", "a", "b"], ["a", "b", "c", "d"]).res, "no");
  // gleiche Wörter sind austauschbar
  assert.equal(R.puzzleJudge(["a", "b", "a"], ["a", "b", "a"]).res, "ok");
});
test("F91b: Puzzle gibt 8/4/0 Punkte nur für die ersten PUZZLE_POINTS_DAY Sätze, ist Übung, Rundenpunkte aus pts", () => {
  assert.equal(R.puzzlePoints("ok", 0), 8); assert.equal(R.puzzlePoints("near", 0), 4); assert.equal(R.puzzlePoints("no", 0), 0);
  assert.equal(R.puzzlePoints("ok", R.PUZZLE_POINTS_DAY - 1), 8); assert.equal(R.puzzlePoints("ok", R.PUZZLE_POINTS_DAY), 0);
  assert.ok(R.puzzlePoints("ok", 0) <= R.POINTS_MAX_PER_ANSWER);
  assert.equal(R.isPractice("puzzle"), true);
  same(R.roundSummary("puzzle", [{ dir: "puzzle", res: "ok", pts: 8 }, { dir: "puzzle", res: "near", pts: 4 }], false), { words: 12, bonus: 0, total: 12 });
  assert.equal(R.dayTaskAfterRound("puzzle", 6, day(0, 0, 0), NOTHING), null);
});
test("F91b: Puzzle-Runde nimmt nur passende Wörter, höchstens PUZZLE_ROUND, bevorzugt niedrige Stufen, Richtung puzzle", () => {
  const pool = Array.from({ length: 20 }, (_, i) => ({ id: "w" + i, example: "I like cats " + i + ".", example_de: i === 3 ? "" : "Ich mag Katzen." }));
  pool.push({ id: "short", example: "Hi.", example_de: "Hallo." });
  const box = w => Number(w.id.slice(1)) < 10 ? 1 : 6;
  const cards = R.puzzleCardsOf(pool, box, () => 0.5);
  assert.equal(cards.length, R.PUZZLE_ROUND);
  assert.ok(cards.every(c => c.dir === "puzzle" && c.rep === 0 && c.w.id !== "w3" && c.w.id !== "short" && box(c.w) === 1));
  assert.equal(R.puzzleCardsOf(pool.slice(0, 2), box, Math.random).length, 2);
});

test("F10 problemWordsOf: meiste Fehler zuerst, beide Richtungen summiert, nur ab 1 Fehler", () => {
  const words = { a: { en: "apple" }, b: { en: "bear" }, c: { en: "cat" }, d: { en: "dog" } };
  const rows = [
    { word_id: "a", wrong_count: 1, right_count: 1 }, { word_id: "a", wrong_count: 2, right_count: 0 },
    { word_id: "b", wrong_count: 3, right_count: 9 }, { word_id: "c", wrong_count: 0, right_count: 5 },
    { word_id: "d", wrong_count: 5, right_count: 5 }, { word_id: "x", wrong_count: 9, right_count: 0 }];
  const r = R.problemWordsOf(rows, id => words[id] || null, 3);
  assert.equal(r.map(e => e.w.en).join(","), "dog,apple,bear");
  assert.equal(R.problemWordsOf(rows, id => words[id] || null, 10).length, 3);   // cat ohne Fehler, x unbekannt
});
test("F10 calendarOf: volle Wochen Mo–So, Zustände, Zukunft leer", () => {
  // 2026-12-23 ist ein Mittwoch
  const c = R.calendarOf("2026-12-23", 2, d => d === "2026-12-22" ? "done" : d === "2026-12-21" ? "joker" : null, d => d === "2026-12-20");
  assert.equal(c.length, 14);
  assert.equal(c[0].day, "2026-12-14");   // Montag der Vorwoche
  assert.equal(c[7].day, "2026-12-21");
  assert.equal(c[7].state, "joker"); assert.equal(c[8].state, "done");
  assert.equal(c[6].state, "practiced");
  assert.equal(c[10].future, true); assert.equal(c[10].state, null);   // Do 24.12.
  assert.equal(c[9].future, false);                                    // Mi 23.12.
});

test("F11 unitsOrdered: gespeicherte Reihenfolge zuerst, Rest nach Zahl", () => {
  assert.equal(R.unitsOrdered(["10", "2", "1", "a"], []).join(), "1,2,10,a");
  assert.equal(R.unitsOrdered(["1", "2", "3"], [{ unit: "3", sort: 1 }, { unit: "1", sort: 2 }]).join(), "3,1,2");
  assert.equal(R.unitsOrdered(["2", "2", "1"], null).join(), "1,2");
});
test("F11 unitText: Name, ohne Name, Sonstige", () => {
  const meta = [{ unit: "3", title: " Greenwich ", sort: null }, { unit: "4", title: "" }];
  assert.equal(R.unitText("3", meta), "Unit 3 · Greenwich");
  assert.equal(R.unitText("4", meta), "Unit 4");
  assert.equal(R.unitText("5", undefined), "Unit 5");
  assert.equal(R.unitText("?", meta), "Sonstige");
});
test("F11 unitMove: tauscht Nachbarn, Ränder bleiben, nummeriert alle", () => {
  same(R.unitMove(["1", "2", "3"], "2", -1), [{ unit: "2", sort: 1 }, { unit: "1", sort: 2 }, { unit: "3", sort: 3 }]);
  same(R.unitMove(["1", "2", "3"], "1", -1), [{ unit: "1", sort: 1 }, { unit: "2", sort: 2 }, { unit: "3", sort: 3 }]);
  same(R.unitMove(["1", "2", "3"], "3", 1).map(x => x.unit), ["1", "2", "3"]);
});
test("F11 unitNameProblem", () => {
  assert.equal(R.unitNameProblem("  "), "Das Feld ist leer.");
  assert.equal(R.unitNameProblem("x".repeat(41)).startsWith("Höchstens"), true);
  assert.equal(R.unitNameProblem("Greenwich"), null);
});

/* ---------- Ersatzrunde: Wörter vorziehen ---------- */
const AH = (id, o = {}) => ({ w: { id }, unit: o.unit || "1", rgBox: 3, rcBox: 0, rgDay: 100, rcDay: -Infinity, rcOpen: false, ...o });
test("vorziehen: nur Karten, die noch nicht fällig sind, früheste zuerst, höchstens AHEAD_ROUND", () => {
  const e = [AH("a", { rgDay: 105 }), AH("b", { rgDay: 101 }), AH("c", { rgDay: 99 }), AH("d", { rgDay: 103 })];
  same(R.aheadCardsOf(e, null, 100).map(c => c.w.id), ["b", "d", "a"]);   // c ist schon fällig
  const many = Array.from({ length: 30 }, (_, i) => AH("w" + i, { rgDay: 101 + i }));
  assert.equal(R.aheadCardsOf(many, null, 100).length, R.AHEAD_ROUND);
});
test("vorziehen: Schreiben, sobald freigeschaltet; Stufe 6 beim Erkennen und neue Wörter nie; abgewählte Units nicht", () => {
  const e = [AH("r", { rcOpen: true, rcBox: 2, rcDay: 110 }), AH("l", { rgBox: 6, rgDay: 500 }), AH("n", { rgBox: 0 }), AH("x", { unit: "2", rgDay: 102 })];
  const out = R.aheadCardsOf(e, new Set(["2"]), 100);
  same(out.map(c => c.w.id + ":" + c.dir), ["r:recall"]);
});
test("vorziehen: angeboten nur, wenn sonst nichts zum Halten der Flamme bleibt", () => {
  const base = { dueAny: false, fresh: false, hard: 0, dictOk: false, puzzleOk: false, pool: 3 };
  assert.equal(R.aheadOffered(base), true);
  for (const k of ["dueAny", "fresh", "dictOk", "puzzleOk"]) assert.equal(R.aheadOffered({ ...base, [k]: true }), false);
  assert.equal(R.aheadOffered({ ...base, hard: 2 }), false);
  assert.equal(R.aheadOffered({ ...base, pool: 0 }), false);
  assert.equal(R.aheadOffered({ ...base, noUnits: true }), false);
});
test("vorziehen ist eine Übungsrunde: zählt für Weg (c), nie für (b), keine Punkte", () => {
  assert.equal(R.isPractice("ahead"), true);
  assert.equal(R.dayTaskAfterRound("ahead", 10, { words: 0, recallWords: 0, freeWords: 10 }, { anyDue: false, newAvailable: false }), "c");
  assert.equal(R.dayTaskAfterRound("ahead", 9, { words: 0, recallWords: 0, freeWords: 9 }, { anyDue: false, newAvailable: false }), null);
  assert.equal(R.roundSummary("ahead", [{ dir: "recall", res: "ok" }], true).words, 0);
});

test("importSentences (F173): Beispielsatz zählt als einer der drei, ohne Doppelte, höchstens 3", () => {
  assert.equal(R.IMPORT_SENTENCES, 3);
  assert.equal(R.importSentences({}).length, 0);
  assert.equal(JSON.stringify(R.importSentences({ example: " I go. ", example_de: "Ich gehe." })), JSON.stringify([{ text: "I go.", text_de: "Ich gehe." }]));
  const l = R.importSentences({ example: "A.", example_de: "a", sentences: [{ text: "a.", text_de: "x" }, "B.", { text: "C.", text_de: "c" }, { text: "D." }] });
  assert.equal(l.map(s => s.text).join("|"), "A.|B.|C.");
  assert.equal(l[0].text_de, "a");
  assert.equal(R.importSentences({ sentences: [{ text: "x".repeat(300) }] })[0].text.length, R.EXAMPLE_MAX);
  assert.equal(R.importSentences({ sentences: [null, 5, {}, ""] }).length, 0);
});

test("sentencesOfWord (F173): Hauptsatz, der schon im Vorrat steht, kommt nicht doppelt (Groß-/Kleinschreibung, Leerzeichen egal)", () => {
  const l = R.sentencesOfWord({ id: "w", example: " the cat sleeps. ", example_de: "x" }, { w: [{ text: "The cat sleeps.", text_de: "y" }, { text: "B.", text_de: "" }] });
  assert.equal(l.length, 2);
  assert.equal(R.sentencesOfWord({ id: "w", example: "Neu.", example_de: "n" }, { w: [{ text: "B.", text_de: "" }] })[0].text, "Neu.");
});
