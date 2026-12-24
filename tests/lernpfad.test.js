// Tests für die Lernpfad-Regeln (F87) in js/shared/rules.js.
const test = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const fs = require("node:fs");
const path = require("node:path");

const ctx = vm.createContext({});
for (const f of ["js/shared/dates.js", "js/shared/rules.js"])
  vm.runInContext(fs.readFileSync(path.join(__dirname, "..", f), "utf8"), ctx, { filename: f });
const R = vm.runInContext(`({ pathOwnPrefix, pathOwnId, pathLangOf, pathSummary, PATH_OWN_MAX, pathGoalName, pathTemplateCheck, pathSteps, pathProgress, pathCap, pathDaysLeft, pathPerDay, pathReach, pathBlockedText, pathReachText, pathCardState,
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

/* ---------- Eigene Pfade der Eltern ---------- */
test("eigene Pfade: Id-Präfix aus dem Konto, Sprache aus dem Set des ersten Schritts", () => {
  assert.equal(R.pathOwnPrefix("ABCD1234-0000-0000-0000-000000000000"), "eabcd-");
  assert.match(R.pathOwnId("abcd1234-0000-0000-0000-000000000000"), /^eabcd-[a-z0-9]{1,12}$/);
  assert.equal(R.pathOwnId("abcd1234-0000", "XY z!9"), "eabcd-xyz9");
  const decks = [{ id: "a", lang: "es-ES" }, { id: "b", lang: "en-GB" }, { id: "c", lang: "fr" }];
  assert.equal(R.pathLangOf([{ deck: "b" }, { deck: "a" }], decks), "en");
  assert.equal(R.pathLangOf([{ deck: "c" }], decks), "fr");
  assert.equal(R.pathLangOf([{ deck: "zz" }], decks), null);
  assert.equal(R.pathLangOf([], decks), null);
});
test("eigene Pfade: Niveau und Ziel sind freiwillig, zentrale Pfade brauchen sie", () => {
  const t = { id: "eabcd-x1", title: "Schule", lang: "es", steps: [{ deck: "d1", unit: "1" }] };
  assert.equal(R.pathTemplateCheck(t, ["d1"]).ok, false);                       // zentral: Niveau fehlt
  const own = R.pathTemplateCheck(t, ["d1"], { own: true });
  assert.equal(own.ok, true); assert.equal(own.value.level, null); assert.equal(own.value.goal, null);
  assert.equal(R.pathTemplateCheck({ ...t, level: "C9" }, ["d1"], { own: true }).ok, false);   // wenn angegeben, dann gültig
  assert.equal(R.pathTemplateCheck({ ...t, goal: "quatsch" }, ["d1"], { own: true }).ok, false);
  assert.equal(R.pathTemplateCheck({ ...t, level: "A2", goal: "schule" }, ["d1"], { own: true }).ok, true);
});
test("Kurzbeschreibung eines Pfads mit und ohne Ziel und Niveau", () => {
  assert.equal(R.pathSummary({ goal: "reise", lang: "es", level: "A1", steps: [{ deck: "d", unit: "1" }, { deck: "d", unit: "2" }] }), "Reise und Urlaub · ES A1 · 2 Units");
  assert.equal(R.pathSummary({ goal: null, lang: "es", level: null, steps: [{ deck: "d", unit: "1" }] }), "ES · 1 Unit");
  assert.equal(R.pathGoalName(null), "");
  assert.equal(R.PATH_OWN_MAX, 20);
});
test("die Datenbank erzwingt dieselbe Höchstzahl eigener Pfade wie rules.js", () => {
  const sql = fs.readFileSync(path.join(__dirname, "..", "supabase", "migration-eigene-pfade.sql"), "utf8");
  assert.ok(sql.includes(">= " + R.PATH_OWN_MAX), "20 eigene Pfade je Konto");
});

// F106: Gewichtung von Lesen, Hören und Schreiben
const R3 = vm.runInContext(`({ pathFocusCheck, pathFocusOf, pathFocusDefault, pathFocusText, pathFocusIsNormal, pathDueVariants, PATH_FOCUS_BY_GOAL, PATH_GOALS, pathStage, pathStageKind, PATH_STAGE_NAMES, pathTemplateCheck })`, ctx);
test("F106: Gewichtung prüfen und ohne Wert wie bisher (überall normal)", () => {
  same(R3.pathFocusOf(null), { lesen: 1, hoeren: 1, schreiben: 1 });
  same(R3.pathFocusOf({ focus: null }), { lesen: 1, hoeren: 1, schreiben: 1 });
  same(R3.pathFocusOf({ focus: { lesen: 2, hoeren: 0, schreiben: 1 } }), { lesen: 2, hoeren: 0, schreiben: 1 });
  assert.equal(R3.pathFocusCheck({ lesen: 3, hoeren: 1, schreiben: 1 }), null);
  assert.equal(R3.pathFocusCheck({ lesen: "1", hoeren: 1, schreiben: 1 }), null);
  assert.equal(R3.pathFocusCheck({ lesen: 1, hoeren: 1 }), null);
  assert.equal(R3.pathFocusCheck({ lesen: 1, hoeren: 1, schreiben: 1, x: 1 }), null);
  assert.equal(R3.pathFocusCheck([1, 1, 1]), null);
  same(R3.pathFocusOf({ focus: { lesen: 9, hoeren: 1, schreiben: 1 } }), { lesen: 1, hoeren: 1, schreiben: 1 });
  assert.ok(R3.pathFocusIsNormal(R3.pathFocusOf(null)));
  assert.equal(R3.pathFocusText({ lesen: 1, hoeren: 2, schreiben: 0 }), "Lesen normal · Hören viel · Schreiben aus");
});
test("F106: jedes Ziel hat eine gültige Voreinstellung, unbekannte Ziele bleiben normal", () => {
  for (const g of Object.keys(R3.PATH_GOALS)) assert.ok(R3.pathFocusCheck(R3.pathFocusDefault(g)), g);
  same(R3.pathFocusDefault("gibt-es-nicht"), { lesen: 1, hoeren: 1, schreiben: 1 });
  assert.equal(R3.pathFocusDefault("reise").hoeren, 2);        // Reise: viel Hören
  assert.equal(R3.pathFocusDefault("schule").schreiben, 2);    // Klassenarbeit: viel Schreiben
  const a = R3.pathFocusDefault("reise"); a.hoeren = 0; assert.equal(R3.pathFocusDefault("reise").hoeren, 2, "Kopie, nicht die Tabelle");
});
test("F106: Reihenfolge der Wiederholrunden nach Schreiben", () => {
  same(R3.pathDueVariants({ lesen: 1, hoeren: 1, schreiben: 0 }), ["recognize"]);
  same(R3.pathDueVariants({ lesen: 1, hoeren: 1, schreiben: 1 }), ["mixed"]);
  same(R3.pathDueVariants({ lesen: 1, hoeren: 1, schreiben: 2 }), ["recall", "mixed"]);
});
test("F106: zweite Runde bei viel, ohne Wert genau wie bisher", () => {
  const base = { total: 10, ok: 9, dictNeeded: true, puzzleNeeded: true, dictDone: true, puzzleDone: true };
  assert.equal(R3.pathStage(base), "done");                                   // alte Aufrufer ohne Runden: unverändert
  assert.equal(R3.pathStage({ ...base, dictRounds: 1, puzzleRounds: 1 }), "done");
  assert.equal(R3.pathStage({ ...base, dictRounds: 2 }), "dictate2");
  assert.equal(R3.pathStage({ ...base, dictRounds: 2, dictDone2: true, puzzleRounds: 2 }), "puzzle2");
  assert.equal(R3.pathStage({ ...base, dictRounds: 2, dictDone2: true, puzzleRounds: 2, puzzleDone2: true }), "done");
  assert.equal(R3.pathStage({ ...base, dictNeeded: false, puzzleNeeded: false, dictRounds: 0, puzzleRounds: 0 }), "done");   // aus: Teil entfällt
  assert.equal(R3.pathStage({ total: 10, ok: 5, dictNeeded: true, dictRounds: 2 }), "words");
  assert.equal(R3.pathStageKind("dictate2"), "dictate");
  assert.equal(R3.pathStageKind("puzzle2"), "puzzle");
  assert.equal(R3.pathStageKind("words"), null);
  assert.ok(R3.PATH_STAGE_NAMES.dictate2 && R3.PATH_STAGE_NAMES.puzzle2);
});
test("F106: Pfad-Datei mit Gewichtung", () => {
  const t = { id: "es-a1", title: "T", lang: "es", level: "A1", goal: "reise", steps: [{ deck: "d", unit: "1" }] };
  assert.equal(R3.pathTemplateCheck(t, ["d"]).value.focus, null);
  same(R3.pathTemplateCheck({ ...t, focus: { lesen: 1, hoeren: 2, schreiben: 0 } }, ["d"]).value.focus, { lesen: 1, hoeren: 2, schreiben: 0 });
  assert.equal(R3.pathTemplateCheck({ ...t, focus: { lesen: 7, hoeren: 1, schreiben: 1 } }, ["d"]).ok, false);
});
test("F106: SQL prüft dieselbe Form und beide Runden-Arten", () => {
  const sql = fs.readFileSync(path.join(__dirname, "..", "supabase", "migration-pfad-gewichtung.sql"), "utf8");
  for (const k of ["lesen", "hoeren", "schreiben"]) assert.ok(sql.includes("'" + k + "'"), k);
  assert.ok(sql.includes("'dictate2'") && sql.includes("'puzzle2'"));
  assert.ok(fs.readFileSync(path.join(__dirname, "..", "supabase", "deploy", "manifest.txt"), "utf8").includes("migration-pfad-gewichtung.sql"));
});
