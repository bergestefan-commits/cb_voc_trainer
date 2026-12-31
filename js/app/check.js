// Vokabelheft – Antwortprüfung (Abrufen) und Bedeutungsvergleich (Multiple-Choice-Ablenker).
// Kein DOM und kein App-Zustand; die Sprache kommt als Parameter (english = Set mit Sprachcode en…).
// Braucht vorher: js/app/synonyms.js (SYNONYMS). isEnglish() (js/app/model.js) wird nur als Standardwert beim Aufruf gebraucht.

/* ---------- answer checking ---------- */
const CONTR = [["i'm","i am"],["you're","you are"],["we're","we are"],["they're","they are"],["it's","it is"],
  ["what's","what is"],["here's","here is"],["that's","that is"],["she's","she is"],["he's","he is"],
  ["don't","do not"],["isn't","is not"],["aren't","are not"],["can't","cannot"],["let's","let us"]];
function norm(s, english){
  let t = String(s||"").toLowerCase().replace(/[’‘`´]/g,"'").replace(/[.!?;:"…]/g," ").replace(/\s*,\s*/g,", ").replace(/\s+/g," ").trim();
  if (english) {
    t = t.replace(/\bcolor/g,"colour").replace(/\bfavorite/g,"favourite").replace(/\bmom\b/g,"mum");
    for (const [a,b] of CONTR) t = t.replace(new RegExp("\\b" + a + "(?=\\s|$|,)","g"), b);
  }
  return t.replace(/,$/,"").trim();
}
function lev(a,b){const m=a.length,n=b.length;if(Math.abs(m-n)>2)return 3;const d=Array.from({length:m+1},(_,i)=>[i]);
  for(let j=1;j<=n;j++)d[0][j]=j;for(let i=1;i<=m;i++)for(let j=1;j<=n;j++)d[i][j]=Math.min(d[i-1][j]+1,d[i][j-1]+1,d[i-1][j-1]+(a[i-1]===b[j-1]?0:1));return d[m][n];}
// Einzelne Lösungen eines Fremdworts (F65): getrennt an „ / “ und „;“, außerdem an Kommas,
// außer der Teil ist ein Satz (endet mit . ! ?), z. B. „Dogs are my friends, but not cats.“.
// So reicht bei „big, large“ auch „big“ allein. Klammerzusätze sind freiwillig: Bei „(to) live“
// zählen „to live“ und „live“. Kommas in Klammern trennen nicht. Leere Teile fallen weg.
function answerParts(en){
  const out = [];
  for (const x of String(en || "").split(/\s*[\/;]\s*(?![^()]*\))/))
    for (const y of /[.!?…]["“”']?\s*$/.test(x) ? [x] : x.split(/\s*,\s*(?![^()]*\))/)) {
      const t = y.trim(); if (!t) continue;
      out.push(t);
      if (/[()]/.test(t)) {
        out.push(t.replace(/[()]/g, "").replace(/\s+/g, " ").trim());         // mit Zusatz
        out.push(t.replace(/\([^)]*\)/g, " ").replace(/\s+/g, " ").trim()); // ohne Zusatz
      }
    }
  return [...new Set(out)].filter(Boolean);
}
// F16: Akzente und Sonderzeichen weglassen (é → e, ñ → n, ç → c, ü → u), um fehlende oder falsche Akzente zu erkennen.
function foldAccents(s){ return String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").normalize("NFC"); }
function judge(input, en, english = isEnglish()){
  const a = norm(input, english); if (!a) return "no";
  // Der ganze Text zählt auch (wer alles schreibt, hat recht), dazu jede einzelne Lösung.
  const alts = [en, ...answerParts(en)].map(x => norm(x, english));
  if (alts.includes(a)) return "ok";
  // F16: Stimmt die Antwort bis auf fehlende oder falsche Akzente, zählt sie als „fast richtig“ (auch bei kurzen Wörtern wie „sì“ oder mehreren Akzenten).
  const fa = foldAccents(a);
  if (alts.some(x => foldAccents(x) === fa)) return "near";
  // "Fast richtig" misst die Länge an der Alternative, die am nächsten liegt, nicht am ganzen Text.
  for (const x of alts) {
    const d = lev(a, x);
    if ((d === 1 && x.length >= 4) || (d === 2 && x.length >= 12)) return "near";
  }
  return "no";
}

// F146a: Hilfen für den Antwortverlauf. Kein DOM, der getippte Text wird nur verglichen, nie gespeichert.
// Ist „fast richtig“ nur ein fehlender oder falscher Akzent (Schreibweise), nicht ein Tippfehler?
function nearIsAccent(input, en, english = isEnglish()){
  const a = norm(input, english); if (!a) return false;
  const fa = foldAccents(a);
  return [en, ...answerParts(en)].map(x => norm(x, english)).some(x => foldAccents(x) === fa);
}
// Entspricht die Eingabe genau einem anderen Wort der Sammlung (eine der Lösungen)? Dann dessen Id, sonst null (auch bei mehreren Treffern).
function confusedWith(input, w, list, english = isEnglish()){
  const a = norm(input, english); if (!a) return null;
  const hits = list.filter(v => v.id !== w.id && !isCloze(v) && [v.en, ...answerParts(v.en)].map(x => norm(x, english)).includes(a));
  return hits.length === 1 ? hits[0].id : null;
}

// F56: Zeigt bei „fast richtig“, welche Buchstaben abweichen. Vergleicht die Eingabe zeichenweise
// (Groß-/Kleinschreibung egal) mit der ähnlichsten Lösung. Ergebnis: { typed, solution }, je eine Liste
// von Stücken { t: Text, bad: Bool }; bad = falscher oder überzähliger Buchstabe (typed) bzw. fehlender oder
// falscher Buchstabe (solution). Fehlt ein Buchstabe ganz, steht in typed ein Platzhalter-Stück { t: "", gap: true }.
// Kein DOM; null, wenn nichts zu vergleichen ist.
function diffMark(input, en, english = isEnglish()){
  const a = String(input || "").replace(/\s+/g, " ").trim(); if (!a) return null;
  const na = norm(a, english);
  let best = null, bd = 99;
  for (const x of [en, ...answerParts(en)]) {
    const raw = String(x || "").replace(/\s+/g, " ").trim(); if (!raw) continue;
    const d = Math.abs(norm(raw, english).length - na.length) > 3 ? 99 : lev(na, norm(raw, english));
    if (d < bd) { bd = d; best = raw; }
  }
  if (!best) return null;
  const A = a.toLowerCase(), B = best.toLowerCase(), m = A.length, n = B.length;
  const d = Array.from({ length: m + 1 }, (_, i) => [i]);
  for (let j = 1; j <= n; j++) d[0][j] = j;
  for (let i = 1; i <= m; i++) for (let j = 1; j <= n; j++)
    d[i][j] = Math.min(d[i-1][j] + 1, d[i][j-1] + 1, d[i-1][j-1] + (A[i-1] === B[j-1] ? 0 : 1));
  const T = [], S = [];
  let i = m, j = n;
  while (i > 0 || j > 0) {
    if (i > 0 && j > 0 && d[i][j] === d[i-1][j-1] + (A[i-1] === B[j-1] ? 0 : 1)) {
      const bad = A[i-1] !== B[j-1];
      T.push({ t: a[i-1], bad }); S.push({ t: best[j-1], bad }); i--; j--;
    } else if (i > 0 && d[i][j] === d[i-1][j] + 1) { T.push({ t: a[i-1], bad: true }); i--; }
    else { T.push({ t: "", bad: true, gap: true }); S.push({ t: best[j-1], bad: true }); j--; }
  }
  const merge = list => list.reverse().reduce((out, p) => {
    const l = out[out.length - 1];
    if (l && l.bad === p.bad && !l.gap && !p.gap) l.t += p.t; else out.push({ ...p });
    return out;
  }, []);
  return { typed: merge(T), solution: merge(S) };
}

/* ---------- Multiple Choice (Erkennen) ---------- */
// Deutsche Bedeutungen eines Eintrags: getrennt an , ; /, ohne Klammern, Satzzeichen und Artikel.
const ARTICLE = /^(der|die|das|den|dem|des|ein|eine|einen|einem|einer|eines) /;
function meanings(de){
  return String(de || "").toLowerCase().replace(/\([^)]*\)/g, " ").split(/[,;/]/)
    .map(s => s.replace(/[.!?"„“…:]/g, " ").replace(/\s+/g, " ").trim().replace(ARTICLE, ""))
    .filter(Boolean);
}
const foreignAlts = (en, english) => answerParts(en).map(x => norm(x, english)).filter(Boolean);

// Synonyme (F22): Jede Bedeutung wird auf einen Vergleichsschlüssel gebracht, in dem Wörter
// aus derselben Synonymgruppe (js/app/synonyms.js) gleich aussehen. „groß“ und „riesig“ ergeben
// denselben Schlüssel, ebenso „Inlineskaten ist toll“ und „Inlineskaten ist super“.
const SYN = (() => {
  const map = new Map();
  SYNONYMS.forEach((g, i) => g.forEach(x => meanings(x).forEach(m => map.set(m, "~" + i))));
  return map;
})();
// Einfache Endungen (große, kleiner, Zahlen, Autos), nur wenn die Grundform in einer Gruppe steht.
const SYN_ENDINGS = ["e", "er", "en", "es", "em", "n", "s"];
function synOf(t){
  if (SYN.has(t)) return SYN.get(t);
  for (const e of SYN_ENDINGS)
    if (t.length > e.length + 2 && t.endsWith(e) && SYN.has(t.slice(0, -e.length))) return SYN.get(t.slice(0, -e.length));
  return null;
}
function senses(de){
  return meanings(de).map(m => synOf(m) || m.split(" ").map(t => synOf(t) || t).join(" "));
}

// Ablenker für die Multiple-Choice-Karte von w: geht die Listen (schon gemischt, bevorzugte zuerst)
// der Reihe nach durch und nimmt höchstens n Wörter. Nie das Wort selbst, nie eine Bedeutung,
// die sich (auch über Synonyme) mit dem Wort oder einem schon gewählten Ablenker überschneidet,
// nie dasselbe Fremdwort (sonst wären zwei Antworten richtig).
function pickDistractors(w, lists, n, english){
  const used = new Set(senses(w.de)), myEn = new Set(foreignAlts(w.en, english)), pick = [];
  for (const list of lists) for (const v of list) {
    if (pick.length >= n) return pick;
    const ms = senses(v.de);
    if (v.id === w.id || !ms.length || ms.some(m => used.has(m))) continue;
    if (foreignAlts(v.en, english).some(x => myEn.has(x))) continue;
    ms.forEach(m => used.add(m)); pick.push(v);
  }
  return pick;
}

/* ---------- F06: unregelmäßige Verben ---------- */
// Ein Verb ist ein Wort mit past (Simple Past) und participle (Past Participle); en ist die Grundform.
// Beide Formen dürfen Alternativen mit " / " haben (got / gotten), geprüft wird wie bei judge().
const isVerb = w => !!(w && String(w.past || "").trim() && String(w.participle || "").trim());
const verbPair = w => String(w.past).trim() + " – " + String(w.participle).trim();
// Aus der Grundform die „regelmäßige“ Form bilden, die Kinder gern fälschlich nehmen (go → goed, try → tried).
function verbRegular(en){
  const base = answerParts(en)[0] || String(en || ""), b = base.replace(/\([^)]*\)/g, " ").replace(/^to\s+/i, "").replace(/\s+/g, " ").trim().toLowerCase();
  if (!b) return "";
  const parts = b.split(" "), last = parts.pop();
  const ed = /e$/.test(last) ? last + "d" : /[^aeiou]y$/.test(last) ? last.slice(0, -1) + "ied" : last + "ed";
  return parts.concat(ed).join(" ");
}
// Beide Formen getippt: richtig nur, wenn beide stimmen; „fast richtig“, wenn nichts falsch und mindestens eine Form fast stimmt.
function verbJudge(pastIn, partIn, w, english = isEnglish()){
  const a = judge(pastIn, w.past, english), b = judge(partIn, w.participle, english);
  if (a === "no" || b === "no") return "no";
  return a === "ok" && b === "ok" ? "ok" : "near";
}
// Antworten für die Erkennen-Karte (Paare „went – gone“): die richtige plus bis zu n-1 falsche, gemischt per rnd.
// Falsch sind: regelmäßig gebildet, vertauscht, nur eine Form falsch, Formen eines anderen Verbs. Nie dasselbe wie die richtige.
function verbChoices(w, others, n, rnd = Math.random, english = typeof isEnglish === "function" ? isEnglish() : true){
  // F161: die „regelmäßig gebildete“ Falschform gibt es nur im Englischen (go → goed); in den anderen Sprachen kommen vertauschte Formen und Formen anderer Verben
  const right = verbPair(w), reg = english ? verbRegular(w.en) : "", p = answerParts(w.past)[0] || w.past, pp = answerParts(w.participle)[0] || w.participle;
  const bad = [];
  const add = s => { if (s && s !== right && !bad.includes(s) && !(isVerbPairEqual(s, w, english))) bad.push(s); };
  if (reg) add(reg + " – " + reg);
  add(pp + " – " + p);
  if (reg) { add(p + " – " + reg); add(reg + " – " + pp); }
  const pool = others.filter(v => v.id !== w.id && isVerb(v));
  for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [pool[i], pool[j]] = [pool[j], pool[i]]; }
  const fixed = bad.slice(0, 2), spare = bad.slice(2);
  const extra = pool.map(v => verbPair(v)).concat(pool.map(v => p + " – " + (answerParts(v.participle)[0] || v.participle)));
  const take = [];
  for (const s of fixed.concat(extra, spare)) { if (take.length >= n - 1) break; if (s !== right && !take.includes(s)) take.push(s); }
  const all = [right, ...take];
  for (let i = all.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [all[i], all[j]] = [all[j], all[i]]; }
  return { right, list: all };
}
// Falsche Auswahl, die zufällig gleich der richtigen Lösung ist (Alternativen): nicht anbieten.
function isVerbPairEqual(s, w, english = true){
  const [a, b] = s.split(" – ");
  return verbJudge(a, b, w, english) === "ok";
}

/* ---------- F18: Lückentexte (und unregelmäßige Plurale) ---------- */
// Ein Lückensatz ist ein Wort mit cloze (Satz mit Lücke "___"); en ist die Lösung, de die deutsche Übersetzung, hint der Hinweis nach einem Fehler.
const GAP = "___";
const isCloze = w => !!(w && String(w.cloze || "").includes(GAP) && String(w.en || "").trim());
const clozeAnswer = w => answerParts(w.en)[0] || String(w.en).trim();   // die Lösung, die angezeigt wird (bei Alternativen die erste)
// Satz mit der Lösung statt der Lücke (nur die erste Lücke wird gefüllt);
// ein Klammerhinweis direkt hinter der Lücke, z. B. „(go)“, fällt dabei weg
const clozeFill = w => String(w.cloze).replace(/___(\s*\([^)]*\))?/, () => clozeAnswer(w));
// Auswahl-Antworten für die Erkennen-Karte: die richtige Lösung plus bis zu n-1 Lösungen anderer Lückensätze,
// bevorzugt aus derselben Unit (Thema); nie eine, die auch als richtig gilt (judge) oder doppelt ist.
function clozeChoices(w, others, n, rnd = Math.random, english = true){
  const right = clozeAnswer(w), u = String(w.unit);
  const shuffled = list => { const a = list.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const pool = others.filter(v => v.id !== w.id && isCloze(v));
  const take = [];
  for (const v of shuffled(pool.filter(x => String(x.unit) === u)).concat(shuffled(pool.filter(x => String(x.unit) !== u)))) {
    if (take.length >= n - 1) break;
    const t = clozeAnswer(v);
    if (t === right || take.includes(t) || judge(t, w.en, english) === "ok") continue;
    take.push(t);
  }
  return { right, list: shuffled([right, ...take]) };
}
