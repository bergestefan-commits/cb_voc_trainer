// F70: Tests für die Regeln der Set-Werkstatt (wsCheck, wsRows, wsBrief) und das Abzeichen für Starter-Sets.
// Aufruf: node --test "tests/*.test.js"
const test = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const fs = require("node:fs");
const path = require("node:path");

const ctx = vm.createContext({});
for (const f of ["js/shared/dates.js", "js/shared/rules.js"])
  vm.runInContext(fs.readFileSync(path.join(__dirname, "..", f), "utf8"), ctx, { filename: f });
const R = vm.runInContext("({ wsCheck, wsRows, wsBrief, wsWordCount, wsGroup, WS_MAX_WORDS, WS_LANGS, deckBadge })", ctx);
const J = x => JSON.parse(JSON.stringify(x));

const word = (en, de, example, exampleDe) => ({ en, de, hint: "", example: example === undefined ? "I like the " + en + "." : example,
  example_de: exampleDe === undefined ? (example === "" ? "" : "Ich mag " + de + ".") : exampleDe });
const draft = (units, over = {}) => ({ name: "Essen", lang: "en-GB", lang_name: "Englisch", level: "A1", audience: "kinder", topic: "Essen", units, ...over });
const five = names => names.map(n => word(n, n + " de"));
const good = () => draft([{ name: "Obst", words: five(["apple", "pear", "plum", "grape", "lemon"]) }]);

test("ein sauberer Entwurf hat keine Fehler und keine Hinweise", () => {
  const r = J(R.wsCheck(good()));
  assert.deepEqual(r, { errors: [], warns: [] });
});

test("Pflichtangaben: Name, Sprache, Wörter", () => {
  assert.ok(R.wsCheck(draft([{ name: "A", words: five(["a1", "a2", "a3", "a4", "a5"]) }], { name: " " })).errors.length);
  assert.ok(R.wsCheck(draft([{ name: "A", words: five(["a1", "a2", "a3", "a4", "a5"]) }], { lang: "de-DE" })).errors.length);
  assert.ok(R.wsCheck(draft([])).errors.some(e => /Keine Wörter/.test(e.text)));
  assert.ok(R.wsCheck(null).errors.length);
});

test("leere Felder, Dubletten und zu lange Sätze sind Fehler", () => {
  const d = draft([{ name: "A", words: [word("cat", ""), word("dog", "Hund"), word("Dog", "Hund 2"), word("sun", "Sonne", "x".repeat(201))] }]);
  const t = R.wsCheck(d).errors.map(e => e.text).join("|");
  assert.match(t, /fehlt/); assert.match(t, /Doppelt im Set/); assert.match(t, /Beispielsatz zu lang/);
});

test("doppelte Unit-Namen und zu viele Wörter sind Fehler", () => {
  const w = n => Array.from({ length: n }, (_, i) => word("w" + i, "d" + i));
  assert.ok(R.wsCheck(draft([{ name: "A", words: w(5) }, { name: "a", words: w(5) }])).errors.some(e => /doppelt/.test(e.text)));
  assert.ok(R.wsCheck(draft([{ name: "A", words: w(R.WS_MAX_WORDS + 1) }])).errors.some(e => /Zu viele Wörter/.test(e.text)));
});

test("Hinweise: ohne Beispielsatz, Wort fehlt im Satz, langer Satz, kleine Unit, schon in anderem Set", () => {
  const long = "I have an apple and I like to eat it every day in the morning";
  const d = draft([{ name: "A", words: [word("apple", "Apfel", long), word("pear", "Birne", "Nothing here."), word("plum", "Pflaume", ""), word("fig", "Feige"), word("kiwi", "Kiwi")] },
                   { name: "B", words: [word("nut", "Nuss")] }]);
  const ex = new Map([["fig", "Obst B"]]);
  const w = R.wsCheck(d, ex);
  assert.equal(w.errors.length, 0);
  const t = w.warns.map(x => x.text).join("|");
  assert.match(t, /länger als 12/); assert.match(t, /nicht im Beispielsatz/); assert.match(t, /Ohne Beispielsatz/);
  assert.match(t, /Steht schon im Set „Obst B“/); assert.match(t, /Unit hat 1 Wörter/);
});

test("Alternativen mit / : das erste Wort zählt für Dubletten und Beispielsatz", () => {
  const d = draft([{ name: "A", words: [word("hello / hi", "Hallo", "Hello, Mia!"), word("Hello", "Hallo 2")] }]);
  assert.ok(R.wsCheck(d).errors.some(e => /Doppelt/.test(e.text)));
});

test("wsRows: stabile Ids mit Set-Präfix, Kollisionen, Sortierung, leere Felder werden null", () => {
  const d = draft([{ name: "Obst & Gemüse", words: [word("apple", "Apfel"), word("Apple", "Apfel 2")] }, { name: "Tiere", words: [{ en: "cat", de: "Katze", hint: "", example: "" }] }]);
  const rows = J(R.wsRows(d, "a7f3-essen", ["a7f3-uobst-gemuse-apple"]));
  assert.deepEqual(rows.map(r => r.id), ["a7f3-uobst-gemuse-apple-2", "a7f3-uobst-gemuse-apple-3", "a7f3-utiere-cat"]);
  assert.deepEqual(rows.map(r => r.sort), [1, 2, 3]);
  assert.equal(rows[2].hint, null); assert.equal(rows[2].example, null);
  assert.equal(rows[0].deck, "a7f3-essen"); assert.equal(rows[0].unit, "Obst & Gemüse");
});

test("wsBrief begrenzt und ergänzt Vorgaben", () => {
  const b = J(R.wsBrief({ topic: "x".repeat(100), lang: "it-IT", level: "C9", audience: "alle", words: "999", units: "0", notes: "n" }));
  assert.equal(b.topic.length, 60); assert.equal(b.lang_name, "Italienisch"); assert.equal(b.level, "A1");
  assert.equal(b.audience, "kinder"); assert.equal(b.words, R.WS_MAX_WORDS); assert.equal(b.units, 4);
  assert.equal(J(R.wsBrief({})).lang, "en-GB");
  assert.equal(R.WS_LANGS.length, 4);
});

test("Abzeichen: Starter-Set mit Anbietername, sonst wie bisher", () => {
  assert.equal(R.deckBadge({ visibility: "shared", starter: true }, true, 0, "Vokabelheft"), "Starter-Set von Vokabelheft");
  assert.equal(R.deckBadge({ visibility: "shared", starter: true }, false, 0), "Starter-Set");
  assert.equal(R.deckBadge({ visibility: "shared" }, false, 0), "für alle");
  assert.equal(R.deckBadge({ visibility: "private", share_status: "none" }, true, 0), "privat");
});

test("Nomen mit Artikel: im Beispielsatz reicht das Nomen", () => {
  const ok = draft([{ name: "A", words: [word("el gato", "Katze", "El gato duerme."), word("l'eau", "Wasser", "Je bois de l'eau."), word("la casa", "Haus", "Mi casa es grande."), word("il cane", "Hund", "Il cane corre."), word("lo zaino", "Rucksack", "Ho uno zaino.")] }]);
  assert.deepEqual(J(R.wsCheck(ok).warns), []);
  const bad = draft([{ name: "A", words: [word("el gato", "Katze", "Veo un perro."), ...five(["b1", "b2", "b3", "b4"])] }]);
  assert.ok(R.wsCheck(bad).warns.some(w => /nicht im Beispielsatz/.test(w.text)));
});

test("wsGroup: gleichartige Befunde zusammenfassen, Reihenfolge bleibt, Liste gekürzt", () => {
  const list = [];
  for (let i = 0; i < 10; i++) list.push({ unit: "A", en: "w" + i, text: "Steht schon im Set „X“." });
  list.push({ unit: "A", en: "x", text: "Ohne Beispielsatz." }, { unit: "A", en: "y", text: "Ohne Beispielsatz." }, { unit: "", en: "", text: "Unit hat 1 Wörter" });
  const g = J(R.wsGroup(list, 3));
  assert.equal(g.length, 3);
  assert.equal(g[0].n, 10); assert.deepEqual(g[0].shown, ["w0", "w1", "w2"]); assert.equal(g[0].words.length, 10);
  assert.equal(g[1].n, 2); assert.equal(g[2].n, 1); assert.deepEqual(g[2].words, []);
  assert.deepEqual(J(R.wsGroup(null)), []);
});

test("wsRows: bestehende Ids anderer Sets desselben Kontos werden nicht doppelt vergeben", () => {
  const d = draft([{ name: "Basics", words: [word("ciao", "Hallo"), word("grazie", "Danke")] }]);
  const rows = J(R.wsRows(d, "a7f3-neu", ["a7f3-ubasics-ciao", "a7f3-ubasics-grazie", "a7f3-ubasics-grazie-2"]));
  assert.deepEqual(rows.map(r => r.id), ["a7f3-ubasics-ciao-2", "a7f3-ubasics-grazie-3"]);
});

test("F91a: Übersetzung des Satzes: Warnung ohne, Fehler bei zu lang, wsRows nimmt sie nur mit Satz mit", () => {
  const d = draft([{ name: "A", words: [word("apple", "Apfel", "I like the apple.", ""), ...five(["b1", "b2", "b3", "b4"])] }]);
  const w = R.wsCheck(d).warns.filter(x => /ohne deutsche Übersetzung/.test(x.text));
  assert.equal(w.length, 1); assert.equal(w[0].en, "apple");
  const long = draft([{ name: "A", words: [word("apple", "Apfel", "I like the apple.", "x".repeat(201)), ...five(["b1", "b2", "b3", "b4"])] }]);
  assert.ok(R.wsCheck(long).errors.some(x => /Übersetzung.*zu lang/.test(x.text)));
  const rows = J(R.wsRows(draft([{ name: "A", words: [word("apple", "Apfel"), word("pear", "Birne", "", "Orphan"), word("plum", "Pflaume", "I like the plum.", "")] }]), "d1", []));
  assert.equal(rows[0].example_de, "Ich mag Apfel.");
  assert.ok(!("example_de" in rows[1]), "ohne Satz keine Übersetzung");
  assert.ok(!("example_de" in rows[2]), "leere Übersetzung wird nicht mitgeschickt (geht auch vor der Migration)");
});
