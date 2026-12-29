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
  assert.match(bad(t => t.steps[0].typ = "video").problem, /nicht unterstützt/);   // F102: "grammatik" ist seit 0.112.0 erlaubt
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

// F107: Pfad-Vorschlag ohne KI
const R4 = vm.runInContext(`({ PATH_TOPICS, PATH_GOAL_TOPICS, PATH_GOALS, UNIT_TOPICS_MAX, unitTagMap, unitTagged, topicsFromTitle, pathSuggest, pathSuggestText, TOPIC_WORDS })`, ctx);
const U = (unit, topics, level = "A1", extra = {}) => ({ deck: "d", unit, lang: "es", level, topics, words: 24, rank: Number(unit), ...extra });
test("F107: jedes Ziel hat Themen, alle Themen-Ids gibt es", () => {
  for (const g of Object.keys(R4.PATH_GOALS)) assert.ok((R4.PATH_GOAL_TOPICS[g] || []).length >= 4, g);
  for (const [g, list] of Object.entries(R4.PATH_GOAL_TOPICS)) { assert.ok(R4.PATH_GOALS[g], g); for (const t of list) assert.ok(R4.PATH_TOPICS[t], g + ":" + t); assert.equal(new Set(list).size, list.length, g); }
  for (const t of Object.keys(R4.TOPIC_WORDS)) assert.ok(R4.PATH_TOPICS[t], t);
  for (const t of Object.keys(R4.PATH_TOPICS)) assert.match(t, /^[a-z0-9_]{1,24}$/);
});
test("F107: Themen und Niveau aus deck_units lesen, Ungültiges fällt weg", () => {
  const m = R4.unitTagMap([{ unit: "1", topics: ["essen", "essen", "Gro ß", "hotel"], level: "A1" }, { unit: "2", level: "C2" }, { unit: "3", topics: ["a", "b", "c", "d", "e"] }, { unit: "4" }, null]);
  same(m["1"], { topics: ["essen", "hotel"], level: "A1" });
  same(m["2"], { topics: [], level: null });
  assert.equal(m["3"].topics.length, 4);
  assert.ok(R4.unitTagged(m["1"])); assert.ok(!R4.unitTagged(m["2"])); assert.ok(!R4.unitTagged(m["3"])); assert.ok(!R4.unitTagged(undefined));
});
test("F107: Themen aus dem Unit-Namen raten", () => {
  same(R4.topicsFromTitle("Essen und Trinken"), ["essen"]);
  same(R4.topicsFromTitle("Hotel und Unterkunft"), ["hotel"]);
  assert.ok(R4.topicsFromTitle("Orientierung und Notfall").includes("orientierung") && R4.topicsFromTitle("Orientierung und Notfall").includes("notfall"));
  same(R4.topicsFromTitle("Unit 7"), []);
  same(R4.topicsFromTitle(null), []);
});
test("F107: Vorschlag deckt die Ziel-Themen in ihrer Reihenfolge ab", () => {
  const units = [U("1", ["begruessung"]), U("2", ["vorstellen"]), U("3", ["zahlen"]), U("4", ["essen", "restaurant"]), U("5", ["unterwegs"]), U("6", ["hotel"]), U("7", ["einkaufen", "zeit"]), U("8", ["orientierung", "notfall"])];
  const r = R4.pathSuggest({ goal: "reise", level: "A1", size: 8, lang: "es", units });
  same(r.steps.map(s => s.unit), ["1", "2", "3", "4", "5", "6", "7", "8"]);   // alle aus einem Set: dessen Reihenfolge bleibt (die Units bauen aufeinander auf)
  same(r.missing, []);
  assert.equal(r.untagged, 0);
  assert.ok(r.steps.every(s => s.typ === "vokabeln" && s.deck === "d"));
});
test("F107: fehlende Themen werden gemeldet, Umfang begrenzt", () => {
  const units = [U("1", ["begruessung"]), U("4", ["essen"])];
  const r = R4.pathSuggest({ goal: "reise", level: "A1", size: 4, lang: "es", units });
  same(r.wanted, ["begruessung", "vorstellen", "essen", "unterwegs"]);
  same(r.missing, ["vorstellen", "unterwegs"]);
  assert.match(R4.pathSuggestText(r), /Es fehlen noch: Sich vorstellen, Unterwegs und Verkehr\./);
  const big = Array.from({ length: 10 }, (_, i) => U(String(i + 1), ["essen"]));
  assert.equal(R4.pathSuggest({ goal: "reise", level: "A1", size: 4, lang: "es", units: big }).steps.length, 4);
  assert.equal(R4.pathSuggest({ goal: "reise", level: "A1", size: 4, lang: "es", units: big.slice(0, 2) }).steps.length, 2);
});
test("F107: Niveau, Sprache und Angaben müssen passen", () => {
  const units = [U("1", ["essen"], "A2"), U("2", ["essen"], "A1", { lang: "fr" }), U("3", [], "A1"), U("4", ["essen"], null), U("5", ["essen"], "A1", { words: 0 }), U("6", ["essen"])];
  const r = R4.pathSuggest({ goal: "reise", level: "A1", size: 8, lang: "es", units });
  same(r.steps.map(s => s.unit), ["6"]);
  assert.equal(r.untagged, 2);                    // 3 (ohne Themen) und 4 (ohne Niveau); die leere Unit 5 und die französische zählen nicht
  assert.match(R4.pathSuggestText(r), /2 Units ohne Themen oder Niveau wurden nicht berücksichtigt/);
  assert.equal(R4.pathSuggest({ goal: "reise", level: "A2", size: 8, lang: "es", units }).steps[0].unit, "1");
  assert.equal(R4.pathSuggest({ goal: "reise", level: "A1", size: 8, lang: "de", units }).steps.length, 0);
});
test("F107: ohne Ziel kein Vorschlag, Units ohne Ziel-Thema kommen nicht hinein", () => {
  const r0 = R4.pathSuggest({ goal: null, level: "A1", size: 8, lang: "es", units: [U("1", ["essen"])] });
  same(r0.steps, []); assert.equal(R4.pathSuggestText(r0), "Wähle zuerst ein Ziel.");
  const r = R4.pathSuggest({ goal: "reise", level: "A1", size: 8, lang: "es", units: [U("1", ["essen"]), U("2", ["technik"])] });
  same(r.steps.map(s => s.unit), ["1"]);
  assert.equal(R4.pathSuggest({ goal: "reise", level: "A1", size: 99, lang: "es", units: [] }).steps.length, 0);
});
test("F107: zwei Sets, gleiche Unit-Nummer, Reihenfolge nach Rang", () => {
  const units = [{ ...U("1", ["essen", "restaurant"]), deck: "b", rank: 2 }, { ...U("1", ["essen"]), deck: "a", rank: 1 }];
  const r = R4.pathSuggest({ goal: "reise", level: "A1", size: 8, lang: "es", units });
  assert.equal(r.steps.length, 2);
  assert.ok(r.steps.some(s => s.deck === "a") && r.steps.some(s => s.deck === "b"));
});
test("F107: SQL und Rules nennen dieselben Grenzen", () => {
  const sql = fs.readFileSync(path.join(__dirname, "..", "supabase", "migration-unit-themen.sql"), "utf8");
  assert.ok(sql.includes("<= " + R4.UNIT_TOPICS_MAX));
  for (const l of ["A1", "A2", "B1", "B2"]) assert.ok(sql.includes("'" + l + "'"));
  assert.ok(fs.readFileSync(path.join(__dirname, "..", "supabase", "deploy", "manifest.txt"), "utf8").trim().split("\n").includes("migration-unit-themen.sql"));
});

test("F107: Units eines Sets behalten die Reihenfolge des Sets, Sets stehen nach ihrer wichtigsten Unit", () => {
  const units = [
    { ...U("1", ["hotel"]), deck: "a", rank: 1 }, { ...U("2", ["begruessung"]), deck: "a", rank: 2 }, { ...U("3", ["essen"]), deck: "a", rank: 3 },
    { ...U("1", ["unterwegs"]), deck: "b", rank: 11 }, { ...U("2", ["zahlen"]), deck: "b", rank: 12 }
  ];
  const r = R4.pathSuggest({ goal: "reise", level: "A1", size: 8, lang: "es", units });
  // a enthält "begruessung" (wichtigstes Thema der Reise) und steht deshalb vor b; innerhalb jedes Sets gilt die Set-Reihenfolge
  assert.equal(JSON.stringify(r.steps.map(s => s.deck + s.unit)), JSON.stringify(["a1", "a2", "a3", "b1", "b2"]));
});

// F144: Wort sitzt = erkannt und einmal richtig geschrieben
test("pathWordSits: erkannt und geschrieben, ohne Schreiben nur erkannt", () => {
  const R = vm.runInContext(`({ pathWordSits, pathStage })`, ctx);
  assert.equal(R.pathWordSits(2, 1, true), false);
  assert.equal(R.pathWordSits(2, 2, true), true);
  assert.equal(R.pathWordSits(1, 2, true), false);
  assert.equal(R.pathWordSits(2, 0, false), true);
  assert.equal(R.pathWordSits(1, 0, false), false);
  const base = { total: 10, ok: 5, dictNeeded: true };
  assert.equal(R.pathStage({ ...base, gateOk: true }), "dictate");   // früher geschaffte Unit bleibt geschafft
  assert.equal(R.pathStage({ ...base, ok: 9, gateOk: false }), "words");
});

// F143: fehlende Wörter
test("pathMissing: Zähler, Reihenfolge, Texte", () => {
  const R = vm.runInContext(`({ pathMissing, pathDayText, pathSitText, dayNum })`, ctx);
  const t = R.dayNum("2026-12-29T12:00:00");
  const iso = n => new Date(n * 86400000).toISOString();
  const row = (box, ago) => ({ box, last_seen: iso(t - ago), checks: 0 });
  const words = [
    { label: "a", rec: row(2, 1), recall: row(2, 0) },   // sitzt
    { label: "b", rec: row(2, 1), recall: row(1, 0) },   // schreiben, Box 1 -> morgen
    { label: "c", rec: row(1, 0), recall: null },         // erkennen, morgen
    { label: "d", rec: null, recall: null },              // neu
    { label: "e", rec: row(3, 1), recall: null }          // schreiben, heute
  ];
  const m = R.pathMissing(words, true, t);
  assert.equal(m.sit, 1); assert.equal(m.total, 5); assert.equal(m.need, 3);   // 80 % von 5 = 4
  assert.equal(m.missing.map(x => x.label).join(""), "ebcd");
  assert.equal(m.missing[0].need, "write"); assert.equal(m.missing[3].need, "new");
  assert.equal(R.pathMissing(words, false, t).sit, 3);   // ohne Schreiben zählen b und e mit
  assert.equal(R.pathDayText(t, t), "heute"); assert.equal(R.pathDayText(t + 1, t), "morgen"); assert.equal(R.pathDayText(t + 3, t), "in 3 Tagen");
  assert.equal(R.pathSitText({ sit: 13, total: 20, need: 3 }, { bis: "zum Hör-Diktat", mit: "dem Hör-Diktat" }), "13 von 20 Wörtern sitzen, noch 3 bis zum Hör-Diktat");
});

// F145: Lernerfolg sichern
test("F145: Diktat/Puzzle nach Leistung, Unit-/Etappen-Check, Zeitbedarf", () => {
  const R = vm.runInContext(`({ pathPartPassed, unitCheckPick, stageCheckPick, stageCheckPassed, pathReach, pathGateDays, pathSeriesReach, PATH_PART_RETRIES })`, ctx);
  assert.equal(R.pathPartPassed(6, 0, 10), true); assert.equal(R.pathPartPassed(5, 0, 10), false);
  assert.equal(R.pathPartPassed(4, 4, 10), true);   // fast richtig zählt halb: 6 von 10
  assert.equal(R.pathPartPassed(0, 0, 0), true); assert.equal(R.PATH_PART_RETRIES, 1);
  const mk = (p, n) => Array.from({ length: n }, (_, k) => p + k);
  assert.equal(R.unitCheckPick(mk("a", 10), mk("o", 6), () => 0.3).length, 8);
  assert.equal(R.unitCheckPick(mk("a", 10), mk("o", 6), () => 0.3).filter(x => x[0] === "o").length, 3);
  assert.equal(R.unitCheckPick(mk("a", 10), [], () => 0.3).length, 8);   // ohne ältere füllt die Unit auf
  assert.equal(R.unitCheckPick(mk("a", 3), mk("o", 6), () => 0.3), null);   // zu wenig aus der Unit
  assert.equal(R.stageCheckPick(mk("w", 9), () => 0.5), null);
  assert.equal(R.stageCheckPick(mk("w", 40), () => 0.5).length, 20);
  assert.equal(R.stageCheckPassed(15, 20), true); assert.equal(R.stageCheckPassed(14, 20), false);
  // Zeitbedarf: jede Unit mit neuen Wörtern kostet zusätzlich Wiedersehen-Tage
  const st = [{ total: 20, intro: 0 }, { total: 20, intro: 0 }];
  assert.equal(R.pathReach(st, 3).all, true);                                   // 40 Wörter ≤ 45
  assert.equal(R.pathReach(st, 3, R.pathGateDays(true)).all, false);            // + 2 × 2 Tage
  assert.equal(R.pathReach(st, 7, R.pathGateDays(true)).all, true);             // 40 + 60 = 100 ≤ 105
  assert.equal(R.pathGateDays(false), 1);
  assert.equal(R.pathSeriesReach([{ label: "A1", words: 30, units: 2 }], 3, 2).all, false);   // 30 + 60 > 45
});

test("F145: Check als fester Schritt nach dem Puzzle", () => {
  const R = vm.runInContext(`({ pathStage, pathStageKind, PATH_STAGE_NAMES })`, ctx);
  const base = { total: 10, ok: 9, dictNeeded: true, dictDone: true, puzzleNeeded: true, puzzleDone: true };
  assert.equal(R.pathStage(base), "done");
  assert.equal(R.pathStage({ ...base, checkNeeded: true }), "check");
  assert.equal(R.pathStage({ ...base, checkNeeded: true, checkDone: true }), "done");
  assert.equal(R.pathStage({ ...base, checkNeeded: true, checkDone: true, stageCheckNeeded: true }), "scheck");
  assert.equal(R.pathStage({ ...base, stageCheckNeeded: true, stageCheckDone: true }), "done");
  assert.equal(R.pathStage({ ...base, puzzleDone: false, checkNeeded: true }), "puzzle");   // erst Puzzle, dann Check
  assert.equal(R.pathStageKind("check"), "check"); assert.equal(R.pathStageKind("scheck"), "check");
  assert.equal(R.PATH_STAGE_NAMES.check, "Unit-Check");
});
