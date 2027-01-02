// Tests für die Tageseinheit (F188): Reihenfolge der Schritte und Zusammenfassung in js/shared/rules.js.
const test = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const fs = require("node:fs");
const path = require("node:path");

const ctx = vm.createContext({});
for (const f of ["js/shared/dates.js", "js/shared/rules.js"])
  vm.runInContext(fs.readFileSync(path.join(__dirname, "..", f), "utf8"), ctx, { filename: f });
const R = vm.runInContext(`({ dayUnitPlanOf, dayUnitNext, dayUnitResult, dayUnitSummary, textStageStart, textStageNext, textStageShowsText, textStageGloss, drillCardsOf, dayUnitSeconds })`, ctx);
const plan = o => R.dayUnitPlanOf({ minutes: 10, due: 0, newLeft: 5, newAvail: 5, ...o });
const next = (o, done = {}) => { const r = R.dayUnitNext({ done, plan: o.plan, dueNow: 0, warm: { asked: 0, wrong: 0 }, newAllowed: 0, storyOk: false, partOk: false, ...o }); return { ...r }; };

test("Plan: wenig Fälliges wird ganz im Aufwärmen gemacht, viel Fälliges läuft im Hauptteil weiter und stoppt neue Wörter", () => {
  const a = plan({ due: 5 });
  assert.equal(a.warmCap, 5); assert.equal(a.dueCap, 0); assert.equal(a.newWords, 5);
  const b = plan({ due: 40 });
  assert.equal(b.warmCap, 12); assert.ok(b.dueCap > 0); assert.equal(b.newWords, 0);
});

test("Ablauf: Aufwärmen, Wiederholen, neue Wörter, Geschichte, Üben, Abschluss", () => {
  const p = plan({ due: 20 });
  assert.deepEqual(next({ plan: p, dueNow: 20 }), { step: "warm", n: 12 });
  assert.equal(next({ plan: p, dueNow: 8 }, { warm: true }).step, "backlog");
  assert.equal(next({ plan: p, dueNow: 0, newAllowed: 5, storyOk: true, partOk: true }, { warm: true, backlog: true }).step, "story");
});

test("Neue Wörter nur ohne Fälliges, mit gutem Aufwärmen und höchstens so viele wie Plan und Limit erlauben", () => {
  const p = plan({ due: 5 });
  const r = next({ plan: p, newAllowed: 2, warm: { asked: 5, wrong: 1 } }, { warm: true });
  assert.deepEqual(r, { step: "new", n: 2 });
  assert.equal(next({ plan: p, newAllowed: 5, warm: { asked: 5, wrong: 3 } }, { warm: true }).step, "closing");   // zu viele Fehler
  assert.equal(next({ plan: p, newAllowed: 5, dueNow: 2 }, { warm: true, backlog: true }).step, "closing");   // noch Fälliges
});

test("Was fehlt, wird übersprungen; ohne alles kommt gleich der Abschluss", () => {
  const p = plan({});
  assert.equal(next({ plan: p }).step, "closing");
  assert.equal(next({ plan: p, partOk: true }).step, "part");
  assert.equal(next({ plan: p, partOk: true }, { part: true }).step, "closing");
  assert.equal(next({ plan: p, storyOk: true }, { story: true }).step, "closing");
});

test("Weitermachen: erledigte Schritte kommen nicht noch einmal", () => {
  const p = plan({ due: 5 });
  const done = { warm: true };
  assert.notEqual(next({ plan: p, dueNow: 3, newAllowed: 5 }, done).step, "warm");
});

test("Ergebnis eines Schritts: erste Versuche, höchstens 6 Wörter", () => {
  const res = Array.from({ length: 9 }, (_, k) => ({ res: k < 2 ? "ok" : "no", w: { en: "w" + k, de: "d" + k } }));
  const r = R.dayUnitResult(res);
  assert.equal(r.n, 9); assert.equal(r.ok, 2); assert.equal(r.miss.length, 6);
});

test("Zusammenfassung: gut und wackelig getrennt, Wörter ohne Doppelte, kein „Das kannst du jetzt“", () => {
  const s = R.dayUnitSummary({
    warm: { n: 10, ok: 9, miss: [{ en: "casa", de: "Haus" }] },
    backlog: { n: 5, ok: 2, miss: [{ en: "Casa", de: "Haus" }, { en: "pane", de: "Brot" }] },
    new: { n: 5, ok: 5, miss: [] },
    story: { n: 3, ok: 3, miss: [] },
    part: { n: 6, ok: 5, miss: [], label: "Hör-Diktat" },
  }, 5);
  assert.equal(s.any, true);
  assert.deepEqual([...s.good], ["Aufwärmen: 9 von 10 richtig", "5 neue Wörter kennengelernt", "Geschichte lesen: 3 von 3 richtig", "Hör-Diktat: 5 von 6 richtig"]);
  assert.deepEqual([...s.shaky], ["Wiederholen: 2 von 5 richtig"]);
  assert.deepEqual([...s.words.map(w => w.en)], ["casa", "pane"]);
  assert.ok(![...s.good, ...s.shaky].some(t => /kannst du jetzt/i.test(t)));
  assert.equal(R.dayUnitSummary({}, 0).any, false);
  assert.equal(R.dayUnitSummary({ story: { n: 0, ok: 0, miss: [], read: true } }, 0).good[0], "Geschichte gelesen");
});

// Läuft die Schleife von unitContinue() nach: jeder Schritt verbraucht Karten, danach wird neu entschieden.
function simulate(o) {
  const plan = R.dayUnitPlanOf({ minutes: o.minutes, due: o.due, newLeft: 5, newAvail: 5 });
  let due = o.due; const done = {}, warm = { asked: 0, wrong: 0 }, steps = [];
  for (let g = 0; g < 8; g++) {
    const nx = R.dayUnitNext({ done, plan, dueNow: due, warm, newAllowed: 5, storyOk: false, partOk: false });
    steps.push(nx.step);
    if (nx.step === "closing") break;
    if (nx.step === "warm") { due -= nx.n; warm.asked = nx.n; warm.wrong = o.wrong || 0; }
    if (nx.step === "backlog") due -= nx.n;
    done[nx.step] = true;
  }
  return { steps, due };
}
test("Neue Wörter erst, wenn die alten sitzen: bleibt nach Aufwärmen und Wiederholen Fälliges, gibt es keine neuen Wörter", () => {
  const big = simulate({ minutes: 5, due: 40 });
  assert.deepEqual([...big.steps], ["warm", "backlog", "closing"]);
  assert.ok(big.due > 0);
  const mid = simulate({ minutes: 10, due: 20 });   // Aufwärmen 12 + Wiederholen 8: alles weg, plan.newWords = 0 wegen Rückstand
  assert.ok(!mid.steps.includes("new"));
  const small = simulate({ minutes: 10, due: 5 });
  assert.deepEqual([...small.steps], ["warm", "new", "closing"]);
  const shaky = simulate({ minutes: 10, due: 5, wrong: 3 });   // Aufwärmen zu fehlerhaft
  assert.ok(!shaky.steps.includes("new"));
});

test("F189: in der Tageseinheit erst raten, hören, lesen; Bedeutung erst danach", () => {
  assert.equal(R.textStageStart(true, true), "guess");
  assert.equal(R.textStageStart(true, false), "read");   // ohne Stimme beginnt es beim Lesen
  assert.equal(R.textStageStart(false, true), "read");   // außerhalb der Tageseinheit wie bisher
  let st = "guess";
  assert.equal(R.textStageShowsText(true, st), false);
  st = R.textStageNext(st, "hear"); assert.equal(st, "hear");
  st = R.textStageNext(st, "hear"); assert.equal(st, "hear");   // Wiederholen geht beliebig oft
  assert.equal(R.textStageShowsText(true, st), false);
  st = R.textStageNext(st, "read"); assert.equal(st, "read");
  assert.equal(R.textStageShowsText(true, st), true); assert.equal(R.textStageGloss(true, st), false);
  st = R.textStageNext(st, "done"); assert.equal(st, "after"); assert.equal(R.textStageGloss(true, st), true);
});

test("F189: überspringen geht von jeder Stufe, nie zurück", () => {
  assert.equal(R.textStageNext("guess", "read"), "read");
  assert.equal(R.textStageNext("guess", "done"), "guess");   // Fragen gibt es erst beim Lesen
  assert.equal(R.textStageNext("read", "hear"), "read");
  assert.equal(R.textStageNext("after", "read"), "after");
  assert.equal(R.textStageGloss(false, "read"), true); assert.equal(R.textStageShowsText(false, "guess"), true);
});
test("Festigen: freie Zeit wird mit heutigen und letzten Wörtern gefüllt, nur ab 4 Karten, ohne Stufen", () => {
  const es = Array.from({ length: 7 }, (_, k) => ({ w: { id: "w" + k }, today: k < 3, last: k, recall: k !== 6 }));
  const c = R.drillCardsOf(es, 30, () => 0.5);
  assert.equal(c.length, 21);
  assert.equal(c.filter(x => x.dir === "recall").length, 12);
  assert.deepEqual([...c.slice(0, 7).map(x => x.dir)].every(d => d === "recognize"), true);
  const few = R.drillCardsOf(es, 5, () => 0.5);
  assert.equal(few.length, 5);
  assert.ok(few.every(x => ["w0", "w1", "w2", "w6", "w5"].includes(x.w.id)));   // heutige zuerst, dann die zuletzt gelernten
  assert.deepEqual([...R.drillCardsOf(es.slice(0, 1), 30, () => 0.5)], []);   // nichts Sinnvolles übrig
  assert.equal(next({ plan: plan({}), drillN: 12 }).step, "drill");
  assert.equal(next({ plan: plan({}), drillN: 3 }).step, "closing");
  assert.equal(next({ plan: plan({}), drillN: 12, dueNow: 2 }, { warm: true, backlog: true }).step, "closing");
  assert.equal(next({ plan: plan({}), drillN: 12 }, { drill: true }).step, "closing");
});

test("Plan gibt die Übungskarten mit; Dauer-Schätzung aus den Ergebnissen", () => {
  const p = plan({ minutes: 15, due: 12, newLeft: 7, newAvail: 7 });
  assert.ok(p.practiceCards > 10);
  const sec = R.dayUnitSeconds({ warm: { n: 12 }, new: { n: 7 }, story: { n: 3 }, drill: { n: 21 } });
  assert.equal(sec, 12 * 15 + 7 * 12 + 60 + 21 * 12);
});
