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

// F108: Lücken im Lernpfad per KI-Entwurf füllen (Set-Werkstatt, nur Betreiber)
const G = vm.runInContext("({ wsGapPlan, wsPartBrief, wsPlanText, wsCostCents, wsCheck, wsRows, WS_MAX_WORDS, wsGapPrefill, wsGapTopics, wsUnitRows, wsBrief, PATH_TOPICS, featureLabel, AI_OPERATOR_FEATURES, FEATURES })", ctx);
test("F108: Vorbelegung aus fehlenden Themen", () => {
  const f = J(G.wsGapPrefill({ missing: ["hotel", "notfall", "gibt-es-nicht", "hotel"], lang: "es", level: "A1", audience: "kinder" }));
  assert.deepEqual(f.gap_topics, ["hotel", "notfall"]);
  assert.equal(f.lang, "es-ES"); assert.equal(f.level, "A1"); assert.equal(f.audience, "kinder");
  assert.equal(f.units, 2); assert.equal(f.words, 40);   // 20 Wörter je Unit, ein Teil
  assert.match(f.topic, /^Lücken im Pfad: Hotel und Unterkunft, Notfall/);
  assert.ok(f.topic.length <= 60, "wie die Datenbank (decks_topic_len)");
  assert.match(f.notes, /genau eines dieser Themen/);
  assert.equal(G.wsGapPrefill({ missing: [], lang: "es" }), null);
  assert.equal(G.wsGapPrefill({ missing: ["hotel"], lang: "xx" }), null);
  assert.equal(G.wsGapPrefill({ missing: ["hotel"], lang: "fr", level: "C9", audience: "x" }).level, "A1");
  assert.equal(G.wsGapPrefill({ missing: ["hotel"], lang: "fr", audience: "x" }).audience, "erwachsene");
});
test("F108: Grenzen bei vielen Themen", () => {
  const all = Object.keys(G.PATH_TOPICS);
  const f = G.wsGapPrefill({ missing: all, lang: "en", level: "B1" });
  assert.equal(f.gap_topics.length, 8); assert.equal(f.units, 8); assert.equal(f.words, 160);
  assert.deepEqual(J(f.plan.parts).map(p => p.topics.length), [3, 3, 2]);
  assert.ok(f.notes.length <= 400 && f.topic.length <= 60);
});
test("F108: Brief an Claude enthält nur Themen, Sprache, Niveau, Zielgruppe und Mengen", () => {
  const b = J(G.wsBrief({ topic: "Hotel", lang: "es-ES", level: "A1", audience: "kinder", words: 20, units: 2, notes: "x", gap_topics: ["hotel", "boese"], name: "Anna", email: "a@b.de", user: "kid1" }));
  assert.deepEqual(Object.keys(b).sort(), ["audience", "avoid_units", "avoid_words", "gap_topics", "lang", "lang_name", "level", "notes", "topic", "units", "words"]);
  assert.deepEqual(b.gap_topics, ["hotel"]);
  assert.deepEqual(J(G.wsBrief({ topic: "x" }).gap_topics), []);
});
test("F108: Zeilen für deck_units aus dem Entwurf", () => {
  const d = { units: [{ name: "Hotel", topics: ["hotel", "hotel", "xx", "essen"] }, { name: " ", topics: ["essen"] }, { name: "Hotel", topics: ["essen"] }, { name: "Notfall", topics: [] }, { name: "Alt" }] };
  const rows = J(G.wsUnitRows(d, "d1", "A2"));
  assert.deepEqual(rows.map(r => r.unit), ["Hotel", "Notfall", "Alt"]);
  assert.deepEqual(rows[0].topics, ["hotel", "essen"]);
  assert.deepEqual(rows.map(r => r.sort), [1, 4, 5]);
  assert.ok(rows.every(r => r.deck_id === "d1" && r.level === "A2"));
  assert.equal(G.wsUnitRows(d, "d1", "C9")[0].level, null);
  assert.deepEqual(J(G.wsUnitRows(null, "d1", "A1")), []);
});
test("F108: KI-Kosten bekommen lesbare Namen für Werkstatt und Lücken", () => {
  assert.equal(G.featureLabel("path_gaps"), "Lernpfad: Lücken füllen");
  assert.equal(G.featureLabel("set_workshop"), "Set-Werkstatt");
  assert.equal(G.featureLabel("photo_import"), "Foto auslesen");
  for (const f of G.AI_OPERATOR_FEATURES) assert.match(f.id, /^[a-z_]{1,30}$/, "wie die Datenbank (ai_usage.feature)");
});
test("F108: die Function kennt dieselben Themen wie die App", () => {
  const src = fs.readFileSync(path.join(__dirname, "..", "supabase", "functions", "vokabeln-set", "index.ts"), "utf8");
  const block = src.slice(src.indexOf("const TOPICS"), src.indexOf("const TOPIC_IDS"));
  const fn = {}; for (const m of block.matchAll(/(\w+): "([^"]+)"/g)) fn[m[1]] = m[2];
  assert.deepEqual(fn, J(G.PATH_TOPICS));
  assert.ok(src.includes("reserveFeature(sb,") && src.includes('"path_gaps"') && src.includes('"set_workshop"'), "Aufrufe werden protokolliert");
  assert.ok(src.includes("use.record(msg)") && src.includes("use.refund()"), "Tokens werden gemessen, Fehler erstattet");
});

// F109: Lücken in Teilen füllen (realistische Wortzahl, mehrere Aufrufe)
test("F109: Plan teilt die Units so, dass jeder Teil in einen Aufruf passt", () => {
  const ids = Object.keys(G.PATH_TOPICS);
  for (const n of [1, 2, 3, 4, 5, 6, 7, 8]) {
    const p = J(G.wsGapPlan(ids.slice(0, n)));
    assert.equal(p.units, n); assert.equal(p.perUnit, 20); assert.equal(p.words, n * 20);
    assert.equal(p.parts.reduce((a, x) => a + x.topics.length, 0), n);
    for (const part of p.parts) assert.ok(part.topics.length * p.perUnit <= G.WS_MAX_WORDS, "Teil ≤ Obergrenze je Aufruf");
    assert.deepEqual(p.parts.flatMap(x => x.topics), ids.slice(0, n), "Reihenfolge bleibt, nichts doppelt");
    assert.equal(p.parts.length, Math.ceil(n / 3));
  }
  assert.deepEqual(J(G.wsGapPlan(ids.slice(0, 8))).parts.map(x => x.topics.length), [3, 3, 2]);
  assert.equal(J(G.wsGapPlan([])).parts.length, 0);
  // gewünschte Gesamtzahl: je Unit zwischen 10 und 20
  assert.equal(J(G.wsGapPlan(ids.slice(0, 4), 100)).perUnit, 20);
  assert.equal(J(G.wsGapPlan(ids.slice(0, 4), 20)).perUnit, 10);
  assert.equal(J(G.wsGapPlan(ids.slice(0, 4), 40)).perUnit, 10);
  assert.equal(J(G.wsGapPlan(ids.slice(0, 4), 60)).perUnit, 15);
  assert.deepEqual(J(G.wsGapPlan(ids.slice(0, 4), 60)).parts.map(x => x.topics.length), [4]);
});
test("F109: Brief je Teil enthält nur dessen Themen und die Liste des Vorhandenen", () => {
  const job = { topic: "Lücken im Pfad: x", lang: "en-GB", level: "A2", audience: "erwachsene", perUnit: 20, parts: [{ topics: ["hotel", "essen", "zahlen"] }, { topics: ["notfall"] }] };
  const b1 = J(G.wsPartBrief(job, 0, [], [])); assert.equal(b1.units, 3); assert.equal(b1.words, 60); assert.deepEqual(b1.gap_topics, ["hotel", "essen", "zahlen"]);
  const b2 = J(G.wsPartBrief(job, 1, ["hotel", "bed", "bed", 7, ""], ["Hotel"]));
  assert.equal(b2.units, 1); assert.equal(b2.words, 20); assert.deepEqual(b2.gap_topics, ["notfall"]);
  assert.deepEqual(b2.avoid_words, ["hotel", "bed"]); assert.deepEqual(b2.avoid_units, ["Hotel"]);
  assert.match(b2.notes, /Notfall/); assert.ok(!/Hotel/.test(b2.notes), "Hinweise nennen nur die Themen dieses Teils");
  assert.equal(J(G.wsBrief({ topic: "x", avoid_words: Array.from({ length: 500 }, (_, i) => "w" + i) })).avoid_words.length, 200);
});
test("F109: Prüfung erkennt Wörter und Units, die ein früherer Teil schon gespeichert hat", () => {
  const w = (en) => ({ en, de: "x", hint: "", example: "I see " + en + ".", example_de: "Ich sehe." });
  const draft = { name: "S", lang: "en-GB", units: [{ name: "Hotel", words: ["a1", "a2", "a3", "a4", "Bed"].map(w) }, { name: "Neu", words: ["b1", "b2", "b3", "b4", "b5"].map(w) }] };
  const same = { words: new Set(["bed"]), units: new Set(["hotel"]) };
  const r = J(G.wsCheck(draft, new Map(), same));
  assert.ok(r.errors.some(e => e.en === "Bed" && /früherer Teil/.test(e.text)));
  assert.ok(r.errors.some(e => e.unit === "Hotel" && /Unit gibt es im Set schon/.test(e.text)));
  assert.ok(!r.errors.some(e => e.unit === "Neu"));
  assert.equal(J(G.wsCheck(draft, new Map())).errors.length, 0, "ohne früheren Teil keine Fehler");
});
test("F109: Zeilen eines späteren Teils schließen an Sortierung und Units an", () => {
  const d = { units: [{ name: "Notfall", topics: ["notfall"], words: [{ en: "help", de: "Hilfe" }, { en: "police", de: "Polizei" }] }] };
  const rows = J(G.wsRows(d, "e1a2-set", [], 7)); assert.deepEqual(rows.map(r => r.sort), [8, 9]);
  assert.equal(J(G.wsRows(d, "e1a2-set", [])).at(0).sort, 1);
  assert.equal(J(G.wsUnitRows(d, "e1a2-set", "A2", 5))[0].sort, 6);
  assert.equal(J(G.wsUnitRows(d, "e1a2-set", "A2"))[0].sort, 1);
});
test("F109: Kostenschätzung vor dem Start", () => {
  const p = J(G.wsGapPlan(Object.keys(G.PATH_TOPICS).slice(0, 8)));
  const c = G.wsCostCents(p.words, p.parts.length, 0);
  assert.ok(c > 5 && c < 9, "8 Units, 160 Wörter, 3 Teile: rund 7 Cent mit Sonnet, war " + c);
  const t = G.wsPlanText(p, 0); assert.match(t, /8 Units, rund 160 Wörter, in 3 Teilen \(3 \+ 3 \+ 2 Units/); assert.match(t, /etwa 7 Cent/);
  assert.ok(G.wsCostCents(120, 2, 40) < G.wsCostCents(160, 3, 0));
});

// F110: Niveau und Themen bestehender Units per KI vorschlagen
const U = vm.runInContext("({ unitTagCandidates, unitTagBatches, unitTagBrief, unitTagClean, unitTagCostCents, UNIT_TAG_BATCH, UNIT_TAG_WORDS, UNIT_TOPICS_MAX, PATH_TOPICS, featureLabel })", ctx);
const uw = n => Array.from({ length: n }, (_, i) => ({ en: "w" + i, de: "d" + i }));
test("F110: Kandidaten: ohne Haken nur Units ohne Niveau oder Themen", () => {
  const units = [{ unit: "1", title: "a", words: uw(3) }, { unit: "2", title: "b", words: uw(3) }, { unit: "3", title: "c", words: uw(3) }, { unit: "4", title: "leer", words: [] }];
  const tags = { 1: { level: "A1", topics: ["essen"] }, 2: { level: "A1", topics: [] }, 3: { level: null, topics: ["essen"] } };
  assert.deepEqual(J(U.unitTagCandidates(units, tags, false)).map(u => u.unit), ["2", "3"]);
  assert.deepEqual(J(U.unitTagCandidates(units, tags, true)).map(u => u.unit), ["1", "2", "3"], "Units ohne Wörter nie");
  assert.deepEqual(J(U.unitTagCandidates(units, {}, false)).map(u => u.unit), ["1", "2", "3"]);
});
test("F110: Aufrufe haben höchstens 12 Units, der Brief begrenzt Wörter und enthält nur Inhalte des Sets", () => {
  const list = Array.from({ length: 25 }, (_, i) => ({ unit: String(i + 1), title: "U" + i, words: uw(80) }));
  assert.deepEqual(J(U.unitTagBatches(list)).map(b => b.length), [12, 12, 1]);
  const b = J(U.unitTagBrief({ name: "Reise", lang_name: "Spanisch", level: "A1", owner_account: "geheim", visibility: "private" }, list.slice(0, 20)));
  assert.deepEqual(Object.keys(b).sort(), ["deck_level", "deck_name", "lang_name", "units"]);
  assert.equal(b.units.length, 12); assert.equal(b.units[0].words.length, 60); assert.deepEqual(Object.keys(b.units[0]).sort(), ["key", "name", "words"]);
  assert.deepEqual(Object.keys(b.units[0].words[0]).sort(), ["de", "en"]);
  assert.equal(J(U.unitTagBrief({ name: "x", level: "C2" }, list.slice(0, 1))).deck_level, "");
  assert.equal(J(U.unitTagBrief({}, [{ unit: "1", words: [{ en: "", de: "x" }] }])).units.length, 0, "Wörter ohne Fremdwort zählen nicht");
});
test("F110: Antwort wird geprüft: bekannte Schlüssel, Niveau, Themen", () => {
  const r = J(U.unitTagClean({ units: [
    { key: "1", level: "A2", topics: ["essen", "essen", "unsinn", "hotel", "zahlen", "zeit", "wetter"] }, { key: "2", level: "C2", topics: "essen" },
    { key: "9", level: "A1", topics: [] }, { key: "1", level: "B1", topics: [] }, null, { level: "A1" }] }, ["1", "2"]));
  assert.equal(r.length, 2); assert.equal(r[0].level, "A2"); assert.deepEqual(r[0].topics, ["essen", "hotel", "zahlen", "zeit"]);
  assert.equal(r[1].level, null); assert.deepEqual(r[1].topics, []);
  assert.deepEqual(J(U.unitTagClean(null, ["1"])), []);
});
test("F110: Kosten und Anzeigename im Protokoll", () => {
  const c = U.unitTagCostCents(uw(8).map(() => ({ words: uw(20) })));
  assert.ok(c > 0.7 && c < 1.2, "8 Units mit je 20 Wörtern kosten rund 1 Cent, war " + c);
  const big = U.unitTagCostCents(uw(12).map(() => ({ words: uw(80) })));
  assert.ok(big > 1.5 && big < 3, "12 sehr große Units (60 Wörter gelesen) kosten gut 2 Cent, war " + big);
  assert.equal(U.featureLabel("unit_tags"), "Units einordnen (Themen, Niveau)");
});
test("F110: Function-Quelltext: Modus themen, eigene Protokollkennung, Erstattung", () => {
  const src = fs.readFileSync(path.join(__dirname, "..", "supabase", "functions", "vokabeln-set", "index.ts"), "utf8");
  assert.ok(src.includes('"themen"') && src.includes('"unit_tags"') && src.includes("use.refund()"));
  assert.match(src, /TAG_MAX_UNITS = 12, TAG_MAX_WORDS = 60/);
  const fnU = /UNIT_TAG_BATCH = (\d+), UNIT_TAG_WORDS = (\d+)/.exec(fs.readFileSync(path.join(__dirname, "..", "js", "shared", "rules.js"), "utf8"));
  assert.equal(`${fnU[1]},${fnU[2]}`, "12,60", "dieselben Grenzen wie in der Function");
});
