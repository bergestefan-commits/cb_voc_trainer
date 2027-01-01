// Tests für F165 (Wort antippen und Bedeutung sehen): glossLookup/glossMissing/glossClean in js/shared/rules.js, Wörterbuch in der Antwortdatei, Migration, Function
const test = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const fs = require("node:fs");
const path = require("node:path");
const read = f => fs.readFileSync(path.join(__dirname, "..", f), "utf8");

const ctx = vm.createContext({});
for (const f of ["js/shared/dates.js", "js/shared/verben.js", "js/shared/rules.js"]) vm.runInContext(read(f), ctx, { filename: f });
const R = vm.runInContext(`({ sentenceParts, glossBuild, glossLookup, glossMissing, glossClean, glossNorm, glossDe, glossLang, glossPlanText, datenPlan, datenPlanText, satzpaketExport, satzpaketImport, satzpaketSummary, SATZPAKET_FORMAT, GLOSS_DE_MAX })`, ctx);

const en = [
  { id: "a", en: "cat", de: "Katze" }, { id: "b", en: "next to", de: "neben" },
  { id: "c", en: "go", de: "gehen", past: "went", participle: "gone" }, { id: "d", en: "colour / color", de: "Farbe" },
  { id: "e", en: "mouse", cloze: "one mouse, two ___", de: "eine Maus" },
];
const src = (dict) => ({ lang: "en", set: R.glossBuild(en, "en-GB"), conj: new Map(), dict });
const hit = (text, word, s) => { const p = R.sentenceParts(text); return R.glossLookup(p, p.findIndex(x => x.say === word), s); };

test("Wörter aus dem Set, Alternativen und Verbformen", () => {
  const s = src(null);
  assert.equal(hit("The cat sleeps.", "cat", s).de, "Katze");
  assert.equal(hit("Pick a color.", "color", s).de, "Farbe");
  assert.equal(hit("She went home.", "went", s).de, "gehen");
  assert.equal(hit("She went home.", "went", s).note, "Form von „go“");
  assert.equal(hit("Sleep.", "Sleep", s), null);
});
test("Lückensätze liefern keine Bedeutung (en = Lösung, de = Satz)", () => {
  assert.equal(hit("A mouse.", "mouse", src(null)), null);
});
test("Mehrzahl und -s-Form finden das Grundwort, mit Hinweis", () => {
  const h = hit("Two cats.", "cats", src(null));
  assert.equal(h.de, "Katze"); assert.equal(h.note, "Form von „cat“");
});
test("Mehrteilige Einträge gewinnen und gelten für beide Wörter; Satzzeichen trennen sie", () => {
  const s = src(null);
  const a = hit("It is next to the house.", "to", s);
  assert.equal(a.de, "neben"); assert.equal(a.label, "next to");
  assert.equal(hit("It is next to the house.", "next", s).label, "next to");
  assert.equal(hit("Next, to the house.", "to", s), null);
});
test("Wörterbuch (Objekt oder Map) wird nach Set und Konjugation gefragt; Map und Objekt gehen", () => {
  assert.equal(hit("Because.", "Because", src({ because: "weil" })).de, "weil");
  assert.equal(hit("Because.", "Because", src(new Map([["because", "weil"]]))).de, "weil");
  assert.equal(hit("The cat.", "cat", src({ cat: "Stubentiger" })).de, "Katze");
  assert.equal(hit("Constructor.", "Constructor", src({ })), null);   // kein Treffer über Object.prototype
});
test("Artikel-Apostroph bei Französisch/Italienisch", () => {
  const s = { lang: "it", set: R.glossBuild([], "it-IT"), conj: new Map(), dict: { amico: "Freund" } };
  const h = hit("Ecco l’amico.", "l’amico", s);
  assert.equal(h.de, "Freund");
  const e = { lang: "en", set: new Map(), dict: { amico: "Freund" } };
  assert.equal(hit("Ecco l'amico.", "l'amico", e), null);   // Englisch kennt das nicht
});
test("Fehlende Wörter: häufigste zuerst, ohne Zahlen, mit Beispielsatz, nichts doppelt", () => {
  const list = R.glossMissing(["The cat sleeps because it is tired.", "Because 12 cats."], src({ is: "ist" }));
  const forms = list.map(x => x.form);
  assert.ok(forms.includes("because") && forms.includes("sleeps") && !forms.includes("cat") && !forms.includes("cats") && !forms.includes("is") && !forms.includes("12"));
  assert.equal(list[0].form, "because"); assert.equal(list[0].n, 2);
  assert.equal(list[0].ctx, "The cat sleeps because it is tired.");
});
test("glossClean: klein schreiben, Doppelte und Bekanntes überspringen, Längen prüfen", () => {
  const r = R.glossClean([{ form: "Because", de: "weil" }, { form: "because", de: "da" }, { form: "known", de: "x" }, { form: "", de: "x" }, { form: "ok", de: "" }, { form: "long", de: "x".repeat(R.GLOSS_DE_MAX + 1) }, { form: "12", de: "zwölf" }], new Set(["known"]));
  assert.equal(JSON.stringify(r.rows), JSON.stringify([{ form: "because", de: "weil" }]));
  assert.equal(r.skipped, 6);
});
test("Bedeutung aus dem Wortschatz: höchstens zwei Alternativen", () => {
  assert.equal(R.glossDe("Katze / Kater / Tiger"), "Katze; Kater");
  assert.equal(R.glossLang("it-IT"), "it");
});

test("Antwortdatei: Export nennt fehlende Wörter nur auf Wunsch, Import liest das Wörterbuch (alte Dateien gehen weiter)", () => {
  const deck = { id: "en", name: "E", lang: "en-GB", lang_name: "Englisch" };
  assert.equal(R.satzpaketExport(deck, en, {}).woerterbuch_fehlt, undefined);
  const e = R.satzpaketExport(deck, en, {}, [{ form: "because", ctx: "Because it rains." }]);
  assert.equal(JSON.stringify(e.woerterbuch_fehlt), JSON.stringify([{ form: "because", beispiel: "Because it rains." }]));
  assert.ok(e.anweisung.some(x => /Aufgabe 4/.test(x)));
  assert.ok(!R.satzpaketExport(deck, en, {}).anweisung.some(x => /Aufgabe 4/.test(x)));
  const base = { deckId: "en", wordIds: new Set(en.map(w => w.id)), units: new Set(), sentenceTexts: new Set(), stories: [] };
  const raw = JSON.stringify({ format: R.SATZPAKET_FORMAT, version: 1, set: { id: "en" }, woerterbuch: [{ form: "Because", de: "weil" }, { form: "cat", de: "x" }] });
  const r = R.satzpaketImport(raw, Object.assign({ glossOk: true, glossKnown: new Set(["cat"]) }, base));
  assert.equal(r.errors.length, 0);
  assert.equal(JSON.stringify(r.gloss), JSON.stringify([{ form: "because", de: "weil" }]));
  assert.ok(/1 Wörterbuch-Einträge/.test(R.satzpaketSummary(r)));
  const no = R.satzpaketImport(raw, base);   // kein Betreiber: nichts übernommen
  assert.equal(no.gloss.length, 0); assert.equal(no.skipped.gloss, 2);
  const old = R.satzpaketImport(JSON.stringify({ format: R.SATZPAKET_FORMAT, version: 1, set: { id: "en" }, sentences: [{ text: "A cat.", text_de: "Eine Katze.", word_ids: ["a"] }] }), base);
  assert.equal(old.errors.length, 0); assert.equal(old.sentences.length, 1);
});
test("Daten ergänzen: Wörterbuch zählt nur für den Betreiber mit KI", () => {
  const w = [{ id: "a", unit: "1", en: "cat", de: "Katze", example: "A cat.", example_de: "Eine Katze." }];
  const o = { hasExample: true, hasExampleDe: true, glossMissing: [{ form: "because", ctx: "x", n: 1 }] };
  assert.equal(R.datenPlan(w, {}, Object.assign({ ai: true, glossOk: true }, o), null).gloss.length, 1);
  assert.equal(R.datenPlan(w, {}, Object.assign({ ai: true }, o), null).gloss.length, 0);
  assert.equal(R.datenPlan(w, {}, Object.assign({ ai: false, glossOk: true }, o), null).gloss.length, 0);
  const p = R.datenPlan(w, {}, Object.assign({ ai: true, glossOk: true }, o), null);
  assert.ok(/1 Wort für das Wörterbuch/.test(R.datenPlanText(p, Object.assign({ ai: true, glossOk: true }, o))));
});

test("Migration: Leserecht für Angemeldete, Schreibrecht nur Betreiber, in schema.sql und manifest", () => {
  const m = read("supabase/migration-woerterbuch.sql");
  assert.ok(/create table if not exists public\.word_gloss/.test(m));
  assert.ok(/for select to authenticated using \(true\)/.test(m) && /using \(public\.is_operator\(\)\) with check \(public\.is_operator\(\)\)/.test(m));
  assert.ok(!/to anon/.test(m));
  assert.ok(read("supabase/schema.sql").includes("F165: Wörterbuch je Sprache"));
  assert.ok(read("supabase/deploy/manifest.txt").split("\n").includes("migration-woerterbuch.sql"));
});
test("Function: Modus woerterbuch nur für den Betreiber, Form muss zur Eingabe gehören", () => {
  const f = read("supabase/functions/vokabeln-saetze/index.ts");
  assert.ok(/body\.mode === "woerterbuch"/.test(f) && /if \((more \|\| )?story \|\| quiz \|\| gloss( \|\| concept)?\)/.test(f) && /forms\.has\(x\.form\)/.test(f));
});
test("Kinder-App: Blase erst nach der Antwort, Datei ist im Service Worker und in index.html", () => {
  const s = read("js/app/session.js");
  assert.ok(/fillExample\(\$\("example"\), c\.s\.text, !!answered\)/.test(s));
  assert.ok(read("sw.js").includes('"js/app/gloss.js"') && read("index.html").includes('js/app/gloss.js'));
});
