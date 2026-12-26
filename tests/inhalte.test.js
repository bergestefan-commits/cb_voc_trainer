// Tests für die Regeln zu Archiv, Verlauf und Sperre (F133) in js/shared/rules.js.
const test = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const fs = require("node:fs");
const path = require("node:path");

const ctx = vm.createContext({});
for (const f of ["js/shared/dates.js", "js/shared/rules.js"])
  vm.runInContext(fs.readFileSync(path.join(__dirname, "..", f), "utf8"), ctx, { filename: f });
const R = vm.runInContext(`({ contentLogLine, contentLogGroups, lockLeftMin, lockText, impactText, contentErrorText, LOCK_MINUTES })`, ctx);
const w = (o, n) => ({ tbl: "vocab", op: "update", old: { id: "w", en: "cat", de: "Katze", deck: "d", unit: "1", archived_at: null, ...o }, new: { id: "w", en: "cat", de: "Katze", deck: "d", unit: "1", archived_at: null, ...n } });

test("Protokollzeile: Wort geändert, archiviert, zurückgeholt, verschoben", () => {
  assert.equal(R.contentLogLine(w({}, { de: "Kater" })), "Wort „cat“: Deutsch „Katze“ → „Kater“");
  assert.equal(R.contentLogLine(w({}, { archived_at: "2026-12-25" })), "Wort „cat“ archiviert");
  assert.equal(R.contentLogLine(w({ archived_at: "2026-12-25" }, {})), "Wort „cat“ aus dem Archiv geholt");
  assert.match(R.contentLogLine(w({}, { unit: "2" })), /verschoben nach Unit 2/);
  assert.equal(R.contentLogLine({ tbl: "vocab", op: "delete", old: { en: "cat" }, new: null }), "Wort „cat“ endgültig gelöscht");
});

test("Protokollzeile: Unit, Pfad, Set", () => {
  assert.equal(R.contentLogLine({ tbl: "deck_units", op: "update", old: { unit: "3", title: null, topics: [] }, new: { unit: "3", title: "Tiere", topics: [] } }), "Unit 3: Name „“ → „Tiere“");
  assert.match(R.contentLogLine({ tbl: "path_templates", op: "update", old: { title: "A", steps: [1, 2] }, new: { title: "A", steps: [1] } }), /Schritte 2 → 1/);
  assert.equal(R.contentLogLine({ tbl: "decks", op: "insert", old: null, new: { name: "Set A" } }), "Set „Set A“ angelegt");
});

test("Gruppen: eine Transaktion = eine Änderung, Umbenennen ist nicht rückgängig zu machen", () => {
  const rename = [1, 2, 3, 4].map(i => ({ ...w({ unit: "3" }, { unit: "4" }), tx: 7, id: i, note: "Unit umbenannt", at: "t" }));
  const g = R.contentLogGroups(rename);
  assert.equal(g.length, 1);
  assert.equal(g[0].summary, "Unit 3 → 4 umbenannt (4 Wörter)");
  assert.equal(g[0].undoable, false);
  const edit = R.contentLogGroups([{ ...w({}, { de: "x" }), tx: 8, id: 9, at: "t" }, { ...w({}, { de: "y" }), tx: 9, id: 8, at: "t" }]);
  assert.equal(edit.length, 2);
  assert.equal(edit[0].undoable, true);
  const done = R.contentLogGroups([{ ...w({}, { de: "x" }), tx: 8, id: 9, at: "t", undone_at: "t" }]);
  assert.equal(done[0].undoable, false);
  assert.equal(done[0].undone, true);
  const moved = R.contentLogGroups([1, 2].map(i => ({ ...w({ unit: "1" }, { unit: "9" }), tx: 3, id: i, note: "Wörter verschoben", at: "t" })));
  assert.equal(moved[0].summary, "2 Wörter verschoben nach Unit 9");
  assert.equal(moved[0].undoable, true);
});

test("Sperre: Restzeit und Texte", () => {
  const now = Date.parse("2026-12-25T12:00:00Z");
  assert.equal(R.lockLeftMin("2026-12-25T12:12:30Z", now), 13);
  assert.equal(R.lockLeftMin("2026-12-25T11:59:00Z", now), null);
  assert.equal(R.lockLeftMin(null, now), null);
  assert.match(R.lockText(true, null, now), /gesperrt/);
  assert.equal(R.lockText(false, "2026-12-25T12:01:00Z", now), "Entsperrt, noch 1 Minute.");
  assert.equal(R.lockText(false, null, now), "");
  assert.equal(R.LOCK_MINUTES, 30);
});

test("Betroffene und Fehlertexte", () => {
  assert.equal(R.impactText({ persons: 0, families: 0 }, "diesem Wort"), "");
  assert.equal(R.impactText({ persons: 1, families: 1 }, "diesem Wort"), "1 Person hat Lernstand auf diesem Wort.");
  assert.equal(R.impactText({ persons: 5, families: 2 }, "diesen Wörtern"), "5 Personen haben Lernstand auf diesen Wörtern (2 Familien).");
  assert.match(R.contentErrorText({ code: "VH003", message: "x" }), /gesperrt/);
  assert.match(R.contentErrorText({ code: "VH004", message: "x" }), /Archiviere/);
});

test("Die Sperrzeit in der Migration passt zu LOCK_MINUTES", () => {
  const sql = fs.readFileSync(path.join(__dirname, "..", "supabase/migration-inhalte-schutz.sql"), "utf8");
  assert.ok(sql.includes("interval '" + R.LOCK_MINUTES + " minutes'"));
  assert.ok(sql.includes("p_minutes, " + R.LOCK_MINUTES + ")"));
});

test("Protokollzeile: Name geändert und leere Gewichtung zu Standardwerten ist keine Gewichtungsänderung", () => {
  const n = { lesen: 1, hoeren: 1, schreiben: 1 };
  const line = R.contentLogLine({ tbl: "path_templates", op: "update", old: { title: "A", steps: [1], focus: null }, new: { title: "B", steps: [1], focus: n } });
  assert.match(line, /Name/); assert.doesNotMatch(line, /Gewichtung/);
  assert.match(R.contentLogLine({ tbl: "path_templates", op: "update", old: { title: "A", steps: [1], focus: null }, new: { title: "A", steps: [1], focus: { ...n, schreiben: 2 } } }), /Gewichtung/);
});
