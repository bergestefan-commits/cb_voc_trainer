// Tests für das Konjugieren üben (F162): Regeln in js/shared/rules.js, Prüfung in js/app/check.js
const test = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const fs = require("node:fs");
const path = require("node:path");

const ctx = vm.createContext({}); ctx.window = ctx;
for (const f of ["js/shared/dates.js", "js/shared/rules.js", "js/shared/verben.js", "js/shared/verben-sprachen.js", "js/data/konj-es.js", "js/data/konj-fr.js", "js/data/konj-it.js", "js/app/synonyms.js", "js/app/check.js"])
  vm.runInContext(fs.readFileSync(path.join(__dirname, "..", f), "utf8"), ctx, { filename: f });
const R = vm.runInContext(`({ CONJ_PRACTICE, CONJ_ROUND, CONJ_FROM, CONJ_TYPE_FROM, conjTable, conjTensesOf, conjDue, conjTyped, conjCardsOf, conjChoices, conjDirOf, isConjDir, rowDue, stepOf, POINTS, judge, conjStripInput, conjFor, conjVerbStep, conjExampleText })`, ctx);

const andare = { id: "a", en: "andare", de: "gehen" };
const avere = { id: "b", en: "avere", de: "haben" };
const parlare = { id: "c", en: "fare", de: "machen" };
const rnd0 = (() => { let x = 7; return () => (x = (x * 16807) % 2147483647) / 2147483647; })();

test("conjTable verlangt genau sechs nicht leere Formen", () => {
  assert.equal(R.conjTable(andare, "pres", "it").length, 6);
  assert.equal(R.conjTable(andare, "perf", "it").length, 6);
  assert.equal(R.conjTable(andare, "indef", "it"), null, "Indefinido gibt es nur im Spanischen");
  assert.equal(R.conjTable(andare, "pres", "de"), null, "Sprache ohne Tabellen");
  assert.equal(R.conjTable({ en: "parlare" }, "pres", "it"), null, "Verb ohne Tabelle");
  assert.equal(R.conjTable({ en: "x" }, "pres", "it"), null);
});
test("nur das Präsens ist freigeschaltet; weitere Zeiten sind ohne Umbau zuschaltbar", () => {
  assert.equal(JSON.stringify(R.conjTensesOf(andare, "it").map(t => t.id)), JSON.stringify(["pres"]));
  assert.equal(R.conjDirOf("pres"), "conj_pres");
  assert.ok(R.isConjDir("conj_perf") && !R.isConjDir("forms") && !R.isConjDir("recall"));
  assert.ok(R.CONJ_PRACTICE.every(t => R.isConjDir(t.dir) && t.dir === "conj_" + t.id));
});
test("fällig: erst wenn die Bedeutung sitzt, danach nach Termin; Stufe 6 kommt als Langzeit-Check", () => {
  assert.equal(R.conjDue("conj_pres", null, 1, 100), false);
  assert.equal(R.conjDue("conj_pres", null, R.CONJ_FROM, 100), true);
  const day = 20000, iso = n => new Date(Date.UTC(1970, 0, 1 + n, 12)).toISOString();
  const p = { box: 2, last_seen: iso(day), checks: 0 };
  assert.equal(R.conjDue("conj_pres", p, 5, day), false);
  assert.equal(R.conjDue("conj_pres", p, 5, day + 30), true);
  assert.equal(R.rowDue("conj_pres", { box: 6, last_seen: iso(day), checks: 0 }, day + 100), true);
  assert.equal(R.stepOf("conj_pres", { box: 6, checks: 0 }, "no").box < 6, true);
});
test("tippen ab Stufe 3, davor auswählen", () => {
  assert.equal(R.conjTyped(null), false);
  assert.equal(R.conjTyped({ box: R.CONJ_TYPE_FROM - 1 }), false);
  assert.equal(R.conjTyped({ box: R.CONJ_TYPE_FROM }), true);
});
test("conjCardsOf: nur fällige Verben mit Tabelle, Personen ohne Wiederholung", () => {
  const e = (w, due = true, box = 1) => ({ w, tense: "pres", box, due });
  assert.equal(JSON.stringify(R.conjCardsOf([], rnd0, "it")), JSON.stringify([]));
  assert.equal(JSON.stringify(R.conjCardsOf([e(andare, false)], rnd0, "it")), JSON.stringify([]));
  assert.equal(JSON.stringify(R.conjCardsOf([e({ id: "x", en: "x", de: "y" })], rnd0, "it")), JSON.stringify([]));
  const cards = R.conjCardsOf([e(andare), e(avere), e(parlare)], rnd0, "it");
  assert.equal(cards.length, 3 * 6 > R.CONJ_ROUND ? R.CONJ_ROUND : 18);
  const seen = new Set();
  for (const c of cards) { assert.equal(c.dir, "conj_pres"); assert.ok(c.p >= 0 && c.p < 6); const k = c.w.id + c.p; assert.ok(!seen.has(k)); seen.add(k); }
  const one = R.conjCardsOf([e(andare)], rnd0, "it");
  assert.equal(one.length, 6, "ein Verb: alle sechs Personen, jede einmal");
});
test("conjCardsOf: schwache Stufen kommen eher in die Runde", () => {
  const keys = Object.keys(vm.runInContext("CONJ_DATA.it", ctx)).slice(0, 30);
  const many = Array.from({ length: 30 }, (_, i) => ({ w: { id: "v" + i, en: keys[i], de: "v" }, tense: "pres", box: i < 15 ? 1 : 5, due: true }));
  let weak = 0, total = 0;
  for (let k = 0; k < 40; k++) for (const c of R.conjCardsOf(many, rnd0, "it")) { total++; if (Number(c.w.id.slice(1)) < 15) weak++; }
  assert.ok(weak / total > 0.6, "schwach: " + weak / total);
});
test("conjChoices: richtige Form dabei, keine doppelten Schreibweisen", () => {
  const t = ["parle", "parles", "parle", "parlons", "parlez", "parlent"];
  const c = R.conjChoices(t, 0, 4, rnd0);
  assert.equal(c.right, "parle");
  assert.ok(c.list.includes("parle"));
  assert.equal(new Set(c.list).size, c.list.length);
  assert.equal(c.list.length, 4);
  const alt = R.conjChoices(["a / b", "x", "y", "z", "b", "w"], 0, 4, rnd0);
  assert.ok(!alt.list.includes("b"), "eine Alternative der richtigen Antwort ist nie Ablenker");
});
test("Tippen: Akzente nachsichtig (fast richtig), richtige Form ok, andere Person falsch", () => {
  assert.equal(R.judge("andiamo", "andiamo", false), "ok");
  assert.equal(R.judge("vado", "vado / vo", false), "ok");
  assert.equal(R.judge("canto", "cantó", false), "near");
  assert.equal(R.judge("vai", "vado", false), "no");
});
test("Eingabe mit Pronomen und Reflexivpronomen zählt wie die bloße Form", () => {
  assert.equal(R.conjStripInput("es", 0, "yo voy", false), "voy");
  assert.equal(R.conjStripInput("fr", 0, "j'ai", false), "ai");
  assert.equal(R.conjStripInput("fr", 1, "tu as", false), "as");
  assert.equal(R.conjStripInput("es", 0, "me voy", true), "voy");
  assert.equal(R.conjStripInput("it", 3, "noi andiamo", false), "andiamo");
  assert.equal(R.conjStripInput("it", 3, "andiamo", false), "andiamo");
});
test("Reflexive Verben und Spanisch (mit Indefinido) kommen aus den echten Daten", () => {
  const es = R.conjFor("es", "ir");
  assert.ok(es && es.tenses.some(t => t.id === "indef"));
  assert.equal(R.conjTable({ en: "ir" }, "pres", "es-ES").length, 6);
});
test("Punkte je Zeit sind eingetragen", () => {
  for (const t of R.CONJ_PRACTICE) assert.ok(R.POINTS[t.dir] && R.POINTS[t.dir].ok > 0, t.dir);
});

test("Verb steigt pro Runde höchstens eine Stufe, nur wenn alle Personen im ersten Versuch richtig waren", () => {
  const p = { box: 3, right_count: 5, wrong_count: 0, checks: 0 };
  let r = R.conjVerbStep("conj_pres", p, ["ok", "ok", "ok", "ok"]);
  assert.equal(r.box, 4); assert.equal(r.right, 4); assert.equal(r.wrong, 0);
  r = R.conjVerbStep("conj_pres", p, ["ok", "no", "ok"]);
  assert.equal(r.box, 1, "ein Fehler: übliche Rückstufung, einmal"); assert.equal(r.wrong, 1);
  r = R.conjVerbStep("conj_pres", p, ["no", "no", "no"]);
  assert.equal(r.box, 1, "mehrere Fehler stufen nicht doppelt zurück");
  r = R.conjVerbStep("conj_pres", p, ["ok", "near", "ok"]);
  assert.equal(r.box, 3, "fast richtig: Stufe bleibt");
  r = R.conjVerbStep("conj_pres", null, ["ok", "ok"]);
  assert.equal(r.box, 1, "neues Verb: Stufe 1, nicht höher");
});
test("Langzeit-Check der Konjugation: richtig bleibt gelernt, Fehler wirft auf Stufe 4 zurück", () => {
  const p = { box: 6, checks: 0 };
  assert.equal(R.conjVerbStep("conj_pres", p, ["ok", "ok"]).box, 6);
  assert.equal(R.conjVerbStep("conj_pres", p, ["ok", "no"]).box, 4);
});
test("Zweite Runde am selben Tag: das Verb ist nach der ersten nicht wieder fällig", () => {
  const day = 20000, iso = new Date(Date.UTC(1970, 0, 1 + day, 12)).toISOString();
  const after = R.conjVerbStep("conj_pres", { box: 3, checks: 0 }, ["ok", "ok", "ok"]);
  assert.equal(R.conjDue("conj_pres", { box: after.box, last_seen: iso, checks: after.checks }, 5, day), false);
  const afterNew = R.conjVerbStep("conj_pres", null, ["ok", "ok"]);
  assert.equal(R.conjDue("conj_pres", { box: afterNew.box, last_seen: iso, checks: 0 }, 5, day), false);
});
test("Beispiel am Knopf passt zur Sprache", () => {
  assert.equal(R.conjExampleText("it-IT"), "andare – wir → andiamo");
  assert.equal(R.conjExampleText("es-ES"), "ir – wir → vamos");
  assert.equal(R.conjExampleText("fr-FR"), "aller – wir → allons");
  assert.equal(R.conjExampleText("en-GB"), "");
});
