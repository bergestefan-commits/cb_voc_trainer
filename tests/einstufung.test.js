// Tests für den Einstufungstest (F103). Die Datenbankseite prüft supabase/tests/einstufung.sql.
const test = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const fs = require("node:fs");
const path = require("node:path");

const ctx = vm.createContext({});
for (const f of ["js/shared/dates.js", "js/shared/rules.js"])
  vm.runInContext(fs.readFileSync(path.join(__dirname, "..", f), "utf8"), ctx, { filename: f });
const R = vm.runInContext(`({ placementPassed, placementNextIdx, placementPlan, placementOutcome, placementText, isPractice, PLACEMENT_NOTE })`, ctx);
const plain = x => JSON.parse(JSON.stringify(x));

// Spielt den Test durch: can = höchstes Niveau, das die Person kann (-1 = keins)
function run(n, can, testable) {
  const L = testable || Array.from({ length: n }, (_, i) => i), blocks = [];
  for (;;) {
    const idx = R.placementNextIdx(n, L, blocks);
    if (idx == null) break;
    blocks.push({ idx, ok: idx <= can ? 8 : 2, total: 8 });
  }
  return { blocks, out: plain(R.placementOutcome(n, blocks)) };
}

test("Bestehen: ab 6 von 8, mindestens 6 Wörter", () => {
  assert.equal(R.placementPassed(6, 8), true);
  assert.equal(R.placementPassed(5, 8), false);
  assert.equal(R.placementPassed(5, 5), false);   // zu wenige Wörter
  assert.equal(R.placementPassed(6, 6), true);
});

test("Zweiteilung: richtiger Einstieg für 2 bis 5 Niveaus und höchstens 3 Blöcke", () => {
  for (let n = 2; n <= 5; n++) for (let can = -1; can < n; can++) {
    const { blocks, out } = run(n, can);
    assert.ok(blocks.length <= 3, `n=${n} can=${can}: ${blocks.length} Blöcke`);
    assert.equal(out.top, can, `n=${n} can=${can}`);
    assert.equal(out.suggested, can < 0 ? 0 : Math.min(can + 1, n - 1));
    assert.equal(new Set(blocks.map(b => b.idx)).size, blocks.length, "kein Niveau doppelt");
  }
});

test("Vier Niveaus: Start bei A2, dann höher oder tiefer", () => {
  assert.equal(R.placementNextIdx(4, [0, 1, 2, 3], []), 1);
  assert.equal(R.placementNextIdx(4, [0, 1, 2, 3], [{ idx: 1, ok: 8, total: 8 }]), 2);
  assert.equal(R.placementNextIdx(4, [0, 1, 2, 3], [{ idx: 1, ok: 2, total: 8 }]), 0);
});

test("Alles bestanden / nichts bestanden", () => {
  assert.equal(run(4, 3).out.all, true);
  assert.equal(run(4, 3).out.suggested, 3);
  assert.equal(run(4, -1).out.none, true);
  assert.equal(run(4, -1).out.suggested, 0);
});

test("Niveau ohne genug neue Wörter wird übersprungen", () => {
  const { blocks, out } = run(4, 3, [0, 2, 3]);
  assert.ok(!blocks.some(b => b.idx === 1));
  assert.equal(out.top, 3);
  const r = run(4, 0, [0, 2, 3]);
  assert.equal(r.out.top, 0); assert.equal(r.out.suggested, 1);
});

test("Plan: gleichmäßig aus allen Units, genau PLACEMENT_BLOCK Wörter, zu wenig = null", () => {
  const unit = (u, n) => ({ deck: "d", unit: u, fresh: Array.from({ length: n }, (_, i) => ({ id: u + "-" + i })) });
  const w = R.placementPlan([unit("1", 5), unit("2", 5), unit("3", 5), unit("4", 5)], () => 0.3);
  assert.equal(w.length, 8);
  assert.equal(new Set(w.map(x => x.id)).size, 8);
  assert.deepEqual([...new Set(w.map(x => x.id.split("-")[0]))].sort(), ["1", "2", "3", "4"]);
  assert.equal(R.placementPlan([unit("1", 3), unit("2", 2)], () => 0.5), null);
  assert.equal(R.placementPlan([unit("1", 6)], () => 0.5).length, 6);
});

test("Texte nennen nur den Wortschatz und kein Sprachniveau", () => {
  const titles = ["A1", "A2", "B1", "B2"];
  assert.match(R.placementText(4, { top: 1, suggested: 2, all: false, none: false }, titles), /Wortschatz passt schon zu A2.*B1/);
  assert.match(R.placementText(4, { top: 1, suggested: 2, all: false, none: false }, titles, true), /^Der Wortschatz passt schon zu A2/);
  assert.match(R.placementText(4, { top: -1, suggested: 0, all: false, none: true }, titles), /Wortschatz/);
  assert.match(R.PLACEMENT_NOTE, /nur deinen Wortschatz/);
});

test("Einstufung ist eine Übungsart ohne Fortschritt", () => assert.equal(R.isPractice("placement"), true));
