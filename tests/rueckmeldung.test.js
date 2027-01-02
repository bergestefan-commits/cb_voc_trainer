// Tests für die Rückmeldung „zu leicht / passt / zu schwer“ am Ende der Tageseinheit (F190): Regeln in js/shared/rules.js.
const test = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const fs = require("node:fs");
const path = require("node:path");

const ctx = vm.createContext({});
for (const f of ["js/shared/dates.js", "js/shared/rules.js"])
  vm.runInContext(fs.readFileSync(path.join(__dirname, "..", f), "utf8"), ctx, { filename: f });
const R = vm.runInContext(`({ DAY_FEELS, dayFeelEffect, dayFeelPlan, dayFeelNote, dayFeelPending, dayFeelAdd, dayFeelRepeat, DAY_FEEL_KEEP_DAYS })`, ctx);
const plan = { minutes: 10, warmCap: 2, dueCap: 6, newWords: 5 };

test("zu schwer: zwei neue Wörter weniger, mindestens eins", () => {
  assert.equal(R.dayFeelPlan(plan, "hard").newWords, 3);
  assert.equal(R.dayFeelPlan({ ...plan, newWords: 2 }, "hard").newWords, 1);
  assert.equal(R.dayFeelPlan({ ...plan, newWords: 0 }, "hard").newWords, 0);
  assert.equal(R.dayFeelPlan(plan, "hard").warmCap, 2);
});
test("zu leicht: kürzer aufwärmen, mindestens eine Karte, nie mehr neue Wörter", () => {
  assert.equal(R.dayFeelPlan({ ...plan, warmCap: 5 }, "easy").warmCap, 3);
  assert.equal(R.dayFeelPlan(plan, "easy").warmCap, 1);
  assert.equal(R.dayFeelPlan({ ...plan, warmCap: 0 }, "easy").warmCap, 0);
  assert.equal(R.dayFeelPlan(plan, "easy").newWords, 5);
});
test("passt oder nichts: Plan bleibt", () => {
  assert.deepEqual({ ...R.dayFeelPlan(plan, "fit") }, plan);
  assert.deepEqual({ ...R.dayFeelPlan(plan, null) }, plan);
});
test("zu leicht zählt nur, wenn die Antworten passen", () => {
  assert.equal(R.dayFeelEffect("easy", { n: 10, ok: 9 }).applies, true);
  assert.equal(R.dayFeelEffect("easy", { n: 10, ok: 5 }).applies, false);
  assert.equal(R.dayFeelEffect("easy", { n: 3, ok: 1 }).applies, true);   // zu wenig Antworten: die Auswahl zählt
  assert.equal(R.dayFeelEffect("hard", { n: 10, ok: 10 }).applies, true);
  assert.equal(R.dayFeelEffect("fit", { n: 10, ok: 10 }).applies, false);
});
test("Gemerktes wirkt nur für einen späteren Tag, nur für denselben Pfad, höchstens 7 Tage", () => {
  const p = { day: "2027-01-02", feel: "hard", path: "a" };
  assert.equal(R.dayFeelPending(p, "a", "2027-01-02"), null);
  assert.equal(R.dayFeelPending(p, "a", "2027-01-03"), "hard");
  assert.equal(R.dayFeelPending(p, "b", "2027-01-03"), null);
  assert.equal(R.dayFeelPending(p, "a", "2027-01-09"), "hard");
  assert.equal(R.dayFeelPending(p, "a", "2027-01-10"), null);
  assert.equal(R.dayFeelPending({ ...p, feel: null }, "a", "2027-01-03"), null);
  assert.equal(R.dayFeelPending(null, "a", "2027-01-03"), null);
});
test("Verlauf: je Tag eine Antwort, Meldung erst beim dritten Mal an drei Tagen", () => {
  let h = [];
  h = R.dayFeelAdd(h, "2027-01-02", "hard"); h = R.dayFeelAdd(h, "2027-01-03", "hard");
  assert.equal(R.dayFeelRepeat(h), null);
  h = R.dayFeelAdd(h, "2027-01-03", "hard");   // derselbe Tag zählt nicht doppelt
  assert.equal(h.length, 2);
  h = R.dayFeelAdd(h, "2027-01-04", "hard");
  assert.equal(R.dayFeelRepeat(h), "hard");
  h = R.dayFeelAdd(h, "2027-01-05", "fit");
  assert.equal(R.dayFeelRepeat(h), null);
  const e = ["2027-01-02", "2027-01-03", "2027-01-04"].reduce((l, d) => R.dayFeelAdd(l, d, "easy"), []);
  assert.equal(R.dayFeelRepeat(e), "easy");
  const m = R.dayFeelAdd(R.dayFeelAdd(R.dayFeelAdd([], "2027-01-02", "easy"), "2027-01-03", "hard"), "2027-01-04", "easy");
  assert.equal(R.dayFeelRepeat(m), null);
});
test("Hinweis für die Pfad-Karte", () => {
  assert.match(R.dayFeelNote("hard"), /zwei neue Wörter weniger/);
  assert.match(R.dayFeelNote("easy"), /kürzer/);
  assert.equal(R.dayFeelNote("fit"), "");
});
