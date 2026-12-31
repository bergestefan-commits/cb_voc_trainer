// F161: Verblisten und Konjugationstabellen für Spanisch, Französisch und Italienisch (js/shared/verben-sprachen.js, js/data/konj-*.js, rules.js).
const test = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const fs = require("node:fs");
const path = require("node:path");

const ctx = vm.createContext({}); ctx.window = ctx;
for (const f of ["js/shared/dates.js", "js/shared/rules.js", "js/shared/verben.js", "js/shared/verben-sprachen.js", "js/data/konj-es.js", "js/data/konj-fr.js", "js/data/konj-it.js", "js/app/synonyms.js", "js/app/check.js"])
  vm.runInContext(fs.readFileSync(path.join(__dirname, "..", f), "utf8"), ctx, { filename: f });
const R = vm.runInContext(`({ IRREGULAR_VERBS_BY_LANG, IRREGULAR_VERBS, verbListFor, verbInfoFor, verbMatches, verbSentencesFor, conjFor, conjShow, conjKey, CONJ_TENSES, CONJ_PERSONS, CONJ_DATA: window.CONJ_DATA, verbChoices, isVerb })`, ctx);
const LANGS = ["es", "fr", "it"];
const same = (a, b) => assert.equal(JSON.stringify(a), JSON.stringify(b));
const words = s => s.toLowerCase().normalize("NFC").replace(/[^\p{L}'’ ]/gu, " ").replace(/’/g, "'").split(/[ ']+/).filter(Boolean);

test("Listen: je Sprache 50 Verben, eindeutig, vollständig", () => {
  for (const l of LANGS) {
    const list = R.IRREGULAR_VERBS_BY_LANG[l];
    assert.equal(list.length, 50, l);
    assert.equal(new Set(list.map(e => e[0])).size, 50, l);
    for (const e of list) {
      assert.equal(e.length, 8, l + " " + e[0]);
      assert.ok(e.every(x => typeof x === "string" && x.trim()), l + " " + e[0]);
      assert.ok(e[3].length <= 200 && e[5].length <= 200, e[0]);
      assert.ok(!/^(je|j'|yo|io|tu)\s/i.test(e[1]), "ohne Pronomen: " + e[1]);
    }
  }
});
test("Sätze enthalten die Form, zu der sie gehören (Ich-Form bzw. Partizip, auch in Geschlecht und Zahl)", () => {
  for (const l of LANGS) for (const e of R.IRREGULAR_VERBS_BY_LANG[l]) {
    assert.ok(words(e[3]).includes(e[1].toLowerCase()), `${l} ${e[0]}: „${e[3]}“ ohne ${e[1]}`);
    const stem = e[2].toLowerCase().slice(0, -1);
    assert.ok(words(e[5]).some(t => t.startsWith(stem) && t.length <= e[2].length + 1), `${l} ${e[0]}: „${e[5]}“ ohne ${e[2]}`);
  }
});
test("Tabellen: jedes Verb der Liste hat alle Zeiten mit sechs Formen, passend zur Liste", () => {
  for (const l of LANGS) {
    const tenses = Array.from(R.CONJ_TENSES[l], t => t.id);
    for (const e of R.IRREGULAR_VERBS_BY_LANG[l]) {
      const d = R.CONJ_DATA[l][e[0]]; assert.ok(d, l + " " + e[0]);
      same(Object.keys(d).sort(), tenses.slice().sort());
      for (const t of tenses) { assert.equal(d[t].length, 6, e[0] + " " + t); assert.ok(d[t].every(f => typeof f === "string" && f.trim() && !/\s{2}/.test(f)), e[0] + " " + t); }
      assert.equal(d.pres[0], e[1], l + " " + e[0] + ": Ich-Form der Tabelle = Liste");
      assert.ok(d.perf.every(f => f.split(" / ").every(a => /\s/.test(a))), e[0] + ": Perfekt mit Hilfsverb");
      assert.ok(d.perf[0].split(" / ").some(a => a.endsWith(e[2]) || a.endsWith(e[2].slice(0, -1) + "a")), l + " " + e[0] + ": Perfekt mit Partizip");
    }
    assert.equal(Object.keys(R.CONJ_DATA[l]).length, 50);
  }
  assert.ok(R.CONJ_DATA.es.ir.indef && !R.CONJ_DATA.fr.aller.indef);   // Indefinido nur Spanisch
});
test("Tabellen: bekannte Formen", () => {
  same(R.CONJ_DATA.es.ir.pres, ["voy", "vas", "va", "vamos", "vais", "van"]);
  assert.equal(R.CONJ_DATA.es.ir.indef[0], "fui"); assert.equal(R.CONJ_DATA.es.tener.fut[0], "tendré"); assert.equal(R.CONJ_DATA.es.ir.impf[3], "íbamos");
  same(R.CONJ_DATA.fr.aller.fut.slice(0, 2), ["irai", "iras"]); assert.equal(R.CONJ_DATA.fr.avoir.impf[0], "avais");
  assert.equal(R.CONJ_DATA.fr.aller.perf[2], "est allé / est allée"); assert.equal(R.CONJ_DATA.fr.faire.perf[4], "avez fait");
  same(R.CONJ_DATA.it.andare.pres, ["vado", "vai", "va", "andiamo", "andate", "vanno"]);
  assert.equal(R.CONJ_DATA.it.andare.perf[0], "sono andato / sono andata"); assert.equal(R.CONJ_DATA.it.fare.fut[2], "farà"); assert.equal(R.CONJ_DATA.it.fare.impf[0], "facevo");
});
test("verbListFor und verbInfoFor kennen die vier Sprachen", () => {
  for (const l of ["es-ES", "fr-FR", "it-IT", "en-GB"]) { assert.ok(R.verbListFor(l).length >= 50, l); assert.ok(R.verbInfoFor(l).q, l); }
  assert.equal(R.verbListFor("nl-NL"), null);
  assert.equal(R.verbInfoFor("en-GB").patterns, true); assert.equal(R.verbInfoFor("it-IT").patterns, false);
});
test("verbMatches: Grundform findet das Verb, reflexive Verben bekommen me/mi", () => {
  const ws = [{ id: "1", en: "ir", de: "gehen" }, { id: "2", en: "irse", de: "weggehen" }, { id: "3", en: "ponerse", de: "anziehen" }, { id: "4", en: "casa", de: "Haus" }];
  const r = R.verbMatches(ws, R.verbListFor("es-ES"));
  same(r.matches.map(m => [m.w.id, m.past, m.participle]), [["1", "voy", "ido"], ["2", "me voy", "ido"], ["3", "me pongo", "puesto"]]);
  assert.ok(r.matches[0].example.includes("Voy") && r.matches[1].example === "");
  const fr = R.verbMatches([{ id: "a", en: "se mettre", de: "sich setzen" }, { id: "b", en: "s'ouvrir", de: "sich öffnen" }, { id: "c", en: "être", de: "sein" }], R.verbListFor("fr-FR")).matches;
  same(fr.map(m => [m.past, m.participle]), [["me mets", "mis"], ["m'ouvre", "ouvert"], ["suis", "été"]]);
  const it = R.verbMatches([{ id: "a", en: "mettersi", de: "sich setzen" }, { id: "b", en: "andare", de: "gehen" }], R.verbListFor("it-IT")).matches;
  same(it.map(m => [m.past, m.participle]), [["mi metto", "messo"], ["vado", "andato"]]);
  assert.equal(R.verbMatches([{ id: "x", en: "ir", de: "gehen", past: "voy", participle: "ido" }], R.verbListFor("es-ES")).haveForms, 1);
});
test("verbSentencesFor erkennt Formen mit Akzent und Apostroph", () => {
  const w = { en: "avoir", past: "ai", participle: "eu" };
  assert.equal(R.verbSentencesFor(w, [{ text: "Je mange." }, { text: "J'ai un chat." }]).length, 1);
  assert.equal(R.verbSentencesFor({ en: "aller", past: "vais", participle: "allé" }, [{ text: "Il est allé au parc." }, { text: "Il dort." }]).length, 1);
});
test("conjFor findet auch reflexive Verben, conjShow setzt Pronomen und Elision", () => {
  assert.equal(R.conjFor("es-ES", "tener").key, "tener"); assert.equal(R.conjFor("es-ES", "tener").tenses.length, 5); assert.equal(R.conjFor("fr-FR", "être").tenses.length, 4);
  const r = R.conjFor("es-ES", "irse"); assert.equal(r.key, "ir"); assert.equal(r.refl, true);
  assert.equal(R.conjFor("it-IT", "tavolo"), null); assert.equal(R.conjFor("en-GB", "go"), null);
  assert.equal(R.conjShow("fr", 0, "ai"), "j'ai"); assert.equal(R.conjShow("fr", 0, "vais"), "je vais"); assert.equal(R.conjShow("fr", 1, "as"), "tu as");
  assert.equal(R.conjShow("es", 0, "voy", true), "yo me voy"); assert.equal(R.conjShow("fr", 0, "habille", true), "je m'habille"); assert.equal(R.conjShow("it", 3, "mettiamo", true), "noi ci mettiamo");
  assert.equal(R.conjShow("fr", 2, "est allé / est allée"), "il est allé / il est allée"); assert.equal(R.conjShow("es", 2, "va", false, false), "va");
});
test("Formen-Karte in anderen Sprachen: keine englisch gebildete Falschform, richtige Antwort dabei", () => {
  const list = R.IRREGULAR_VERBS_BY_LANG.it.slice(0, 6).map((e, i) => ({ id: "w" + i, en: e[0], de: e[7], past: e[1], participle: e[2] }));
  const c = R.verbChoices(list[2], list, 4, () => .3, false);
  assert.equal(c.right, "vado – andato"); assert.ok(c.list.includes(c.right)); assert.equal(new Set(c.list).size, c.list.length);
  assert.ok(!c.list.some(s => /andareed|andareed – /.test(s)));
});
test("Dateien stehen in sw.js und werden von den Seiten geladen", () => {
  const sw = fs.readFileSync(path.join(__dirname, "..", "sw.js"), "utf8");
  for (const f of ["js/shared/verben-sprachen.js", "js/shared/konj.js", "js/data/konj-es.js", "js/data/konj-fr.js", "js/data/konj-it.js"]) assert.ok(sw.includes('"' + f + '"'), f);
  for (const h of ["index.html", "vokabeln.html"]) assert.ok(fs.readFileSync(path.join(__dirname, "..", h), "utf8").includes('src="js/shared/konj.js"'), h);
});
