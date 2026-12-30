// Tests für den Bedeutungsvergleich der Multiple-Choice-Ablenker (js/app/check.js, F22 Synonyme).
// Laufen ohne Browser:  node --test "tests/*.test.js"
const test = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const fs = require("node:fs");
const path = require("node:path");

const ctx = vm.createContext({});
for (const f of ["js/app/synonyms.js", "js/app/check.js"])
  vm.runInContext(fs.readFileSync(path.join(__dirname, "..", f), "utf8"), ctx, { filename: f });
const C = vm.runInContext(`({ SYNONYMS, meanings, senses, pickDistractors, judge, answerParts, foreignAlts, diffMark, isVerb, verbPair, verbRegular, verbJudge, verbChoices })`, ctx);

const overlap = (a, b) => { const s = new Set(C.senses(a)); return C.senses(b).some(m => s.has(m)); };
const W = (id, en, de) => ({ id, en, de });
const ids = list => Array.from(list, v => v.id).join(",");

/* ---------- senses: Synonyme gelten als gleiche Bedeutung ---------- */
test("groß / riesig gelten als gleich", () => {
  assert.equal(overlap("groß", "riesig"), true);
  assert.equal(overlap("riesig, gewaltig", "groß"), true);
});
test("Papa / Vater und Mama / die Mutter gelten als gleich (echte Wörter aus Unit 5)", () => {
  assert.equal(overlap("Papa", "Vater"), true);
  assert.equal(overlap("Mama", "die Mutter"), true);
  assert.equal(overlap("Opa", "der Großvater"), true);
});
test("Großschreibung, Artikel und Klammerzusatz stören nicht", () => {
  assert.equal(overlap("Bild (Zeichnung)", "das Foto"), true);
  assert.equal(overlap("Danke!", "vielen Dank"), true);
  assert.equal(overlap("Tschüss", "auf Wiedersehen"), true);
});
test("Synonyme innerhalb eines Satzes", () => {
  assert.equal(overlap("Inlineskaten ist toll.", "Inlineskaten ist super."), true);
  assert.equal(overlap("Der Park ist groß.", "Der Park ist riesig."), true);
});
test("einfache Endungen: große / riesige, Zahlen / Nummer", () => {
  assert.equal(overlap("ein großer Hund", "ein riesiger Hund"), true);
  assert.equal(overlap("Zahlen", "Nummer"), true);
  assert.equal(overlap("kleine", "winzig"), true);
});
test("Verschiedenes bleibt verschieden", () => {
  assert.equal(overlap("groß", "klein"), false);
  assert.equal(overlap("Vater", "Mutter"), false);
  assert.equal(overlap("Inlineskaten ist toll.", "Volleyball ist toll."), false);
  assert.equal(overlap("Hund", "Katze"), false);
  assert.equal(overlap("Super", "Supermarkt"), false);
});
test("bisherige Regel gilt weiter: gleiche Bedeutung mit anderem Zusatz", () => {
  assert.equal(overlap("die Küche", "Küche (Raum)"), true);
  assert.equal(overlap("Schrank, Küchenschrank", "Küchenschrank"), true);
});

/* ---------- Synonymliste ---------- */
test("kein Wort steht in zwei Synonymgruppen", () => {
  const seen = new Map();
  C.SYNONYMS.forEach((g, i) => g.forEach(x => C.meanings(x).forEach(m => {
    assert.ok(!seen.has(m) || seen.get(m) === i, `"${m}" steht in Gruppe ${seen.get(m)} und ${i}`);
    seen.set(m, i);
  })));
});
test("jede Synonymgruppe hat mindestens zwei Wörter und nur Kleinbuchstaben", () => {
  for (const g of C.SYNONYMS) {
    assert.ok(g.length >= 2, g.join(", "));
    for (const x of g) assert.equal(x, x.toLowerCase());
  }
});

/* ---------- pickDistractors ---------- */
test("Ablenker: kein Synonym des gesuchten Worts", () => {
  const w = W("big", "big", "groß");
  const list = [W("huge", "huge", "riesig"), W("dog", "dog", "Hund"), W("cat", "cat", "Katze"), W("small", "small", "klein")];
  assert.equal(ids(C.pickDistractors(w, [list], 3, true)), "dog,cat,small");
});
test("Ablenker: keine zwei Ablenker mit gleicher Bedeutung", () => {
  const w = W("dog", "dog", "Hund");
  const list = [W("dad", "dad", "Papa"), W("father", "father", "Vater"), W("cat", "cat", "Katze"), W("mum", "mum", "Mama")];
  assert.equal(ids(C.pickDistractors(w, [list], 3, true)), "dad,cat,mum");
});
test("Ablenker: bevorzugte Liste zuerst, höchstens n, nie das Wort selbst oder gleiches Fremdwort", () => {
  const w = W("a", "big / large", "groß");
  const unit = [w, W("b", "large", "weit"), W("c", "dog", "Hund")];
  const other = [W("d", "cat", "Katze"), W("e", "mouse", "Maus"), W("f", "rat", "Ratte")];
  assert.equal(ids(C.pickDistractors(w, [unit, other], 3, true)), "c,d,e");
});

/* ---------- F65: eine von mehreren Lösungen reicht (Abrufen) ---------- */
const J = (input, en, english = true) => C.judge(input, en, english);
test("Komma, Semikolon und Schrägstrich trennen Lösungen", () => {
  assert.deepEqual(Array.from(C.answerParts("big, large")), ["big", "large"]);
  assert.deepEqual(Array.from(C.answerParts("big; large / huge")), ["big", "large", "huge"]);
  assert.deepEqual(Array.from(C.answerParts("a / an")), ["a", "an"]);
});
test("eine Bedeutung reicht, egal welche", () => {
  for (const en of ["big, large", "big; large", "big / large", "big,large"]) {
    assert.equal(J("big", en), "ok", en);
    assert.equal(J("Large", en), "ok", en);
  }
  assert.equal(J("grand", "big, large"), "no");
});
test("der ganze Text bleibt richtig", () => {
  assert.equal(J("big, large", "big, large"), "ok");
  assert.equal(J("big; large", "big; large"), "ok");
  assert.equal(J("mouse, mice", "mouse, mice"), "ok");
  assert.equal(J("mice", "mouse, mice"), "ok");
});
test("Sätze mit Komma werden nicht zerlegt (echtes Wort aus Unit 1)", () => {
  const en = "Dogs are my friends, but not cats.";
  assert.deepEqual(Array.from(C.answerParts(en)), [en]);
  assert.equal(J("Dogs are my friends, but not cats", en), "ok");
  assert.equal(J("dogs are my friends", en), "no");
  assert.equal(J("Yes, please!", "Yes, please! / Yes please!"), "ok");
  assert.equal(J("yes", "Yes, please!"), "no");
});
test("fast richtig misst an der einzelnen Lösung", () => {
  assert.equal(J("lage", "big, large"), "near");    // 1 Tippfehler, „large“ hat 5 Zeichen
  assert.equal(J("bg", "big, large"), "no");        // „big“ ist zu kurz für Tippfehler
});
test("Klammerzusätze sind freiwillig, Kommas in Klammern trennen nicht", () => {
  assert.equal(J("live", "(to) live"), "ok");
  assert.equal(J("to live", "(to) live"), "ok");
  assert.equal(J("(to) live", "(to) live"), "ok");
  assert.equal(J("big", "big (adj.), large"), "ok");
  assert.equal(J("large", "big (adj.), large"), "ok");
  assert.deepEqual(Array.from(C.answerParts("mouse (pl. mice, rats)")), ["mouse (pl. mice, rats)", "mouse pl. mice, rats", "mouse"]);
  assert.equal(J("rats", "mouse (pl. mice, rats)"), "no");
});
test("nicht-englische Sets: Komma trennt genauso", () => {
  assert.equal(J("grand", "grand, gros", false), "ok");
  assert.equal(J("gros", "grand; gros", false), "ok");
});
test("Ablenker: gleiches Fremdwort zählt auch über Komma", () => {
  const w = W("a", "big, large", "groß");
  const pick = C.pickDistractors(w, [[W("b", "large", "breit"), W("c", "small", "klein")]], 3, true);
  assert.equal(ids(pick), "c");
});

/* ---------- diffMark (F56): Fehler im getippten Wort markieren ---------- */
const flat = list => list.map(p => (p.gap ? "_" : p.bad ? "[" + p.t + "]" : p.t)).join("");
test("diffMark: falscher Buchstabe wird in Eingabe und Lösung markiert", () => {
  const d = C.diffMark("Mondey", "Monday", true);
  assert.equal(flat(d.typed), "Mond[e]y")
  assert.equal(flat(d.solution), "Mond[a]y");
});
test("diffMark: fehlender Buchstabe zeigt Lücke und markiert die Lösung", () => {
  const d = C.diffMark("freind", "friend", true);
  assert.ok(d.typed.some(p => p.bad) && d.solution.some(p => p.bad));
  const e = C.diffMark("bautiful", "beautiful", true);
  assert.equal(flat(e.typed), "b_autiful");
  assert.equal(flat(e.solution), "b[e]autiful");
});
test("diffMark: überzähliger Buchstabe, Großschreibung egal, wählt ähnlichste Alternative", () => {
  assert.equal(flat(C.diffMark("hause", "house", true).typed), "h[a]use");
  assert.equal(flat(C.diffMark("House", "house", true).typed), "House");
  assert.equal(flat(C.diffMark("larg", "big / large", true).solution), "larg[e]");
});
test("diffMark: leere Eingabe gibt null", () => { assert.equal(C.diffMark("  ", "house", true), null); });

/* ---------- F16: Akzent-Toleranz ---------- */
test("F16: fehlender oder falscher Akzent zählt als fast richtig", () => {
  assert.equal(C.judge("cafe", "café", false), "near");
  assert.equal(C.judge("più", "più", false), "ok");
  assert.equal(C.judge("piu", "più", false), "near");
  assert.equal(C.judge("si", "sì", false), "near");        // kurzes Wort, sonst „falsch“
  assert.equal(C.judge("a", "à", false), "near");
  assert.equal(C.judge("manana", "mañana", false), "near");
  assert.equal(C.judge("ècole", "école", false), "near");  // falscher Akzent
  assert.equal(C.judge("universita", "università", false), "near");
  assert.equal(C.judge("casa", "café", false), "no");
});

/* ---------- F06: unregelmäßige Verben ---------- */
const V = (id, en, past, participle) => ({ id, en, de: "x", past, participle });
const GO = V("go", "go", "went", "gone"), GET = V("get", "get", "got", "got / gotten");
test("isVerb: nur mit beiden Formen", () => {
  assert.equal(C.isVerb(GO), true);
  assert.equal(C.isVerb({ id: "a", en: "dog", de: "Hund" }), false);
  assert.equal(C.isVerb({ id: "a", en: "go", past: "went", participle: " " }), false);
});
test("verbRegular bildet die falsche regelmäßige Form", () => {
  assert.equal(C.verbRegular("go"), "goed");
  assert.equal(C.verbRegular("(to) like"), "liked");
  assert.equal(C.verbRegular("try"), "tried");
  assert.equal(C.verbRegular("play"), "played");
  assert.equal(C.verbRegular("get up"), "get uped");
});
test("verbJudge: beide Formen müssen stimmen, Alternativen zählen", () => {
  assert.equal(C.verbJudge("went", "gone", GO, true), "ok");
  assert.equal(C.verbJudge("Went", " gone ", GO, true), "ok");
  assert.equal(C.verbJudge("went", "went", GO, true), "no");
  assert.equal(C.verbJudge("", "gone", GO, true), "no");
  assert.equal(C.verbJudge("got", "gotten", GET, true), "ok");
  assert.equal(C.verbJudge("got", "got", GET, true), "ok");
  assert.equal(C.verbJudge("wennt", "gone", GO, true), "near");   // ein Tippfehler in einer Form: fast richtig
  assert.equal(C.verbJudge("wennt", "gonne", GO, true), "near");
  assert.equal(C.verbJudge("wennt", "xyz", GO, true), "no");      // eine Form ganz falsch: falsch
});
test("verbChoices: richtige Antwort dabei, keine Dopplung, nie eine zweite richtige", () => {
  const others = [GO, GET, V("see", "see", "saw", "seen"), V("take", "take", "took", "taken")];
  for (let k = 0; k < 20; k++) {
    const r = C.verbChoices(GO, others, 4, Math.random);
    assert.equal(r.right, "went – gone");
    assert.equal(r.list.length, 4);
    assert.equal(new Set(r.list).size, 4);
    assert.ok(r.list.includes(r.right));
    const ok = r.list.filter(s => { const [a, b] = s.split(" – "); return C.verbJudge(a, b, GO, true) === "ok"; });
    assert.equal(ok.length, 1);
  }
});
test("verbChoices: ohne andere Verben reichen die selbst gebildeten falschen Antworten", () => {
  const r = C.verbChoices(GO, [], 4, () => 0.3);
  assert.ok(r.list.length >= 3);
  assert.ok(r.list.includes("goed – goed"));
  assert.ok(r.list.includes("gone – went"));
});
