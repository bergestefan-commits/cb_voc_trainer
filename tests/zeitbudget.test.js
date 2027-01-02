// Tests für das Zeitbudget fürs tägliche Lernen (F187): Aufteilung der Zeit, Vorrang und Deckel in js/shared/rules.js.
// Die Datenbankseite prüft supabase/tests/zeitbudget.sql.
const test = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const fs = require("node:fs");
const path = require("node:path");

const ctx = vm.createContext({});
for (const f of ["js/shared/dates.js", "js/shared/rules.js"])
  vm.runInContext(fs.readFileSync(path.join(__dirname, "..", f), "utf8"), ctx, { filename: f });
const R = vm.runInContext(`({ TIME_BUDGETS, TIME_BUDGET_DEFAULT, PATH_PER_DAY_MAX, DAY_MIN_WORDS, timeBudgetOk, timeBudgetOf, timeBudgetText, timeBudgetNewCap,
  timeBudgetPerDayMax, timeBudgetPerDay, timeBudgetPlan, warmupAllowsNew, pathReach, pathSeriesReach })`, ctx);

test("Werte: 5, 10, 15, sonst Standard 10", () => {
  assert.deepEqual([...R.TIME_BUDGETS], [5, 10, 15]);
  for (const m of [5, 10, 15, "15"]) assert.equal(R.timeBudgetOk(Number(m)), true);
  for (const m of [null, undefined, 0, 7, 20, NaN, "x"]) assert.equal(R.timeBudgetOf(m), R.TIME_BUDGET_DEFAULT);
  assert.equal(R.timeBudgetOf("15"), 15);
  assert.equal(R.timeBudgetText(15), "15 Minuten am Tag");
});

test("Aufteilung bei 10 Minuten: 3 / 5 / 2, Aufwärmen höchstens 12 Karten", () => {
  const p = R.timeBudgetPlan({ minutes: 10, due: 40, newLeft: 10, newAvail: 50 });
  assert.equal(p.warmup.sec, 180); assert.equal(p.main.sec, 300); assert.equal(p.closing.sec, 120);
  assert.equal(p.warmup.cards, 12);
});

test("die drei Blöcke ergeben immer die ganze Zeit", () => {
  for (const m of R.TIME_BUDGETS) { const p = R.timeBudgetPlan({ minutes: m }); assert.equal(p.warmup.sec + p.main.sec + p.closing.sec, m * 60); }
});

test("Vorrang: fällige Wiederholungen vor neuen Wörtern", () => {
  const p = R.timeBudgetPlan({ minutes: 10, due: 20, newLeft: 10, newAvail: 30 });
  assert.equal(p.backlog, true);
  assert.equal(p.warmup.cards, 12);
  assert.equal(p.main.newWords, 0);
  assert.equal(p.main.dueCards, 8);   // der Rest kommt noch in den Hauptteil
  assert.equal(p.cut, false);
});
test("viel Rückstand: auch der Hauptteil füllt sich nur mit Fälligem", () => {
  const p = R.timeBudgetPlan({ minutes: 10, due: 100, newLeft: 10, newAvail: 30 });
  assert.equal(p.main.dueCards, 20); assert.equal(p.main.newWords, 0); assert.equal(p.main.practiceSec, 0);
});
test("passt alles Fällige ins Aufwärmen, gibt es neue Wörter", () => {
  const p = R.timeBudgetPlan({ minutes: 10, due: 12, newLeft: 4, newAvail: 30 });
  assert.equal(p.backlog, false); assert.equal(p.main.newWords, 4); assert.equal(p.main.newSec, 48);
  assert.equal(p.main.practiceSec, 300 - 48); assert.equal(p.main.practiceCards, 16);
});

test("Limit der Eltern und Pause sind harte Obergrenzen, das Budget hebt sie nie an", () => {
  assert.equal(R.timeBudgetPlan({ minutes: 15, due: 0, newLeft: 3, newAvail: 30 }).main.newWords, 3);
  assert.equal(R.timeBudgetPlan({ minutes: 15, due: 0, newLeft: 0, newAvail: 30 }).main.newWords, 0);
  assert.equal(R.timeBudgetPlan({ minutes: 15, due: 0, newLeft: 9, newAvail: 2 }).main.newWords, 2);
  assert.equal(R.timeBudgetPlan({ minutes: 15, due: 0, newLeft: null, newAvail: 4 }).main.newWords, 4);
});

test("das Budget deckelt die Tagesportion und meldet es (cut)", () => {
  assert.equal(R.timeBudgetNewCap(5), 3); assert.equal(R.timeBudgetNewCap(10), 5); assert.equal(R.timeBudgetNewCap(15), 7); assert.equal(R.timeBudgetNewCap(null), 5);
  const p5 = R.timeBudgetPlan({ minutes: 5, due: 0, newLeft: 10, newAvail: 30 });
  assert.equal(p5.main.newWords, 3); assert.equal(p5.cut, true);
  const p10 = R.timeBudgetPlan({ minutes: 10, due: 0, newLeft: 10, newAvail: 30 });
  assert.equal(p10.main.newWords, 5); assert.equal(p10.cut, true);
  assert.equal(R.timeBudgetPlan({ minutes: 15, due: 0, newLeft: 10, newAvail: 30 }).main.newWords, 7);
  assert.equal(R.timeBudgetPlan({ minutes: 10, due: 0, newLeft: 5, newAvail: 30 }).cut, false);
  assert.equal(R.timeBudgetPlan({ minutes: 5, due: 0, newLeft: 3, newAvail: 30 }).cut, false);
  assert.equal(R.timeBudgetPlan({ minutes: 5, due: 0, newLeft: 30, newAvail: 3 }).cut, false);   // es gibt nur 4
});

test("Deckel der Portion nur bei eingestelltem Budget, sonst wie früher", () => {
  assert.equal(R.timeBudgetPerDay(12, null), 12);
  assert.equal(R.timeBudgetPerDay(12, undefined), 12);
  assert.equal(R.timeBudgetPerDay(12, 5), 3);
  assert.equal(R.timeBudgetPerDay(12, 10), 5);
  assert.equal(R.timeBudgetPerDay(12, 15), 7);
  assert.equal(R.timeBudgetPerDay(2, 5), 2);
  assert.equal(R.timeBudgetPerDayMax(null), R.PATH_PER_DAY_MAX);
  assert.equal(R.timeBudgetPerDayMax(5), 3); assert.equal(R.timeBudgetPerDayMax(15), 7);
});

test("pathReach rechnet mit dem Budget, ohne den Wert wie früher", () => {
  const stats = [{ total: 30, intro: 0 }, { total: 30, intro: 0 }, { total: 30, intro: 0 }];
  assert.equal(R.pathReach(stats, 6, 0).steps, 3);                      // 6 Tage × 15 = 90
  assert.equal(R.pathReach(stats, 9, 0, R.timeBudgetPerDayMax(5)).steps, 0); // 9 × 3 = 27 < 30
  assert.equal(R.pathReach(stats, 10, 0, R.timeBudgetPerDayMax(5)).steps, 1); // 30
  assert.equal(R.pathReach(stats, null, 0, 4).all, true);
  const needs = [{ words: 30, label: "A" }, { words: 30, label: "B" }];
  assert.equal(R.pathSeriesReach(needs, 6, 0).done, 2);
  assert.equal(R.pathSeriesReach(needs, 9, 0, 3).done, 0);
});

test("Tagesaufgabe: schon das kleinste Budget liefert genug gewertete Antworten", () => {
  for (const m of R.TIME_BUDGETS) {
    const p = R.timeBudgetPlan({ minutes: m, due: 6, newLeft: 10, newAvail: 30 });
    assert.ok(p.scored >= R.DAY_MIN_WORDS, m + " Min: " + p.scored);
  }
  // 5 Minuten mit reichlich Fälligem und neuen Wörtern: Aufwärmen 6 + Hauptteil
  assert.ok(R.timeBudgetPlan({ minutes: 5, due: 40, newLeft: 10, newAvail: 30 }).scored >= R.DAY_MIN_WORDS);
  assert.ok(R.timeBudgetPlan({ minutes: 5, due: 6, newLeft: 10, newAvail: 30 }).scored >= R.DAY_MIN_WORDS);
});

test("ohne Angaben und ohne Fälliges: nur Zeit, keine Karten", () => {
  const p = R.timeBudgetPlan({});
  assert.equal(p.minutes, 10); assert.equal(p.warmup.cards, 0); assert.equal(p.main.newWords, 0); assert.equal(p.backlog, false); assert.equal(p.scored, p.main.practiceCards);
  assert.equal(R.timeBudgetPlan({ minutes: 7 }).minutes, 10);
});

test("nach dem Aufwärmen: neue Wörter nur bei Ruhe", () => {
  assert.equal(R.warmupAllowsNew({ asked: 10, wrong: 2, left: 0 }), true);    // genau jede fünfte
  assert.equal(R.warmupAllowsNew({ asked: 10, wrong: 3, left: 0 }), false);
  assert.equal(R.warmupAllowsNew({ asked: 10, wrong: 0, left: 1 }), false);   // noch Fälliges übrig
  assert.equal(R.warmupAllowsNew({ asked: 0, wrong: 0, left: 0 }), true);
  assert.equal(R.warmupAllowsNew(), true);
});
