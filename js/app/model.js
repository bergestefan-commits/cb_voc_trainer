// Vokabelheft – App-Zustand, Lernstand pro Richtung, Fälligkeit, Sets und Units.
// Braucht vorher: js/shared/*.

let user = null;         // {id, username, display_name, role, account_id} (account_id wird nur gespeichert, noch nicht benutzt)
let vocab = [];          // [{id, deck, unit, en, de, hint, example, example_de, past, participle, cloze, sort}] (past/participle nur bei Verben, F06) – alle Sets, die der Nutzer sehen darf
let decks = [];          // [{id, name, lang, lang_name, sort}]
let deckId = null;       // aktuell gewähltes Set
let progress = {};       // "word_id|richtung" -> {box, right_count, wrong_count, last_seen, checks}
let queue = {};          // "word_id|richtung" -> Zeile, die noch hochgeladen werden muss
let unitsOff = new Set();   // abgewählte Units des aktuellen Sets (neue Units sind dadurch automatisch gewählt)
let unitsFor = null;        // für welches Set unitsOff geladen ist
let dueDir = "mixed";       // zuletzt gewählte Variante bei "Heute fällig": "recall" | "recognize" | "mixed"
let sentenceBank = {};     // F139: Satz-Vorrat je Wort-Id: [{text, text_de}]; leer ohne Migration
let stories = [];          // F97: freigegebene Geschichten (id, deck_id, unit, title, text, text_de, status); leer ohne Migration
let unitMeta = [];          // F11: Namen und Reihenfolge der Units (deck_units: deck_id, unit, title, sort); leer ohne Migration
let dailyMinutes = null;    // F187: Zeitbudget der Person (5, 10, 15; null = nicht eingestellt, Verhalten wie früher); leer ohne Migration
let access = {};            // deck_id -> {new_per_day}: eigene Zuweisungen (deck_access); leer = keine Auswahl
const DUE_DIRS = ["recall", "recognize", "mixed"];

/* ---------- Lernstand pro Richtung ---------- */
const pkey = (id, dir) => id + "|" + dir;
const splitKey = k => { const i = k.lastIndexOf("|"); return [k.slice(0, i), k.slice(i + 1)]; };
function row(w, dir){ return progress[pkey(w.id, dir)] || null; }
function boxOf(w, dir){ const p = row(w, dir); return p ? p.box : 0; }
function setRow(w, dir, r){ const k = pkey(w.id, dir); progress[k] = r; queue[k] = r; }
// Lernstand aus der Zeit vor den zwei Richtungen (Schlüssel = word_id) umbauen:
// Er gilt für beide Richtungen, beim Erkennen mit Zählern 0 (wie migration-richtungen.sql).
function upgradeMap(m){
  let changed = false;
  for (const k of Object.keys(m)) {
    if (k.includes("|")) continue;
    const r = m[k]; delete m[k]; changed = true;
    if (!m[pkey(k, "recall")]) m[pkey(k, "recall")] = r;
    if (!m[pkey(k, "recognize")]) m[pkey(k, "recognize")] = { ...r, right_count: 0, wrong_count: 0 };
  }
  return changed;
}
function recallOpen(w){ return boxOf(w, "recognize") >= RECALL_FROM; }
// Fällig nach Stufe und letzter Übung; gelernte Wörter beim Schreiben zum Langzeit-Check (rowDue in rules.js, F05).
function isDue(w, dir, today){
  if (dir === "forms") return formsDueNow(w, today);   // F158
  const p = row(w, dir);
  if (dir === "recall" && !recallOpen(w)) return false;
  return rowDue(dir, p, today == null ? dayNum(Date.now()) : today);
}
// Ist diese Karte gerade ein Langzeit-Check (Schreiben eines gelernten Worts, F05)?
function checkCard(w, dir){ return isCheck(dir, row(w, dir)); }
// Pro Wort: Unit und ob Schreiben (rc) bzw. Erkennen (rg) heute fällig ist (Eingabe für die Regeln in rules.js).
function dueEntries(list){
  const t = dayNum(Date.now());
  return (list || words()).map(w => {
    // F158: Formen eines Verbs zählen mit: getippt (Stufe ≥ FORMS_TYPE_FROM) beim Schreiben, davor beim Erkennen
    const rf = formsDueNow(w, t), typed = formsTyped(row(w, "forms"));
    return { w, unit: unitKey(w), rc: isDue(w, "recall", t) || (rf && typed), rg: isDue(w, "recognize", t) || (rf && !typed) };
  });
}
// F162: Konjugier-Karten: Verben mit Tabelle aus den gewählten Units, je offene Zeit mit Stufe und Fälligkeit (Eingabe für conjCardsOf in rules.js)
function conjEntries(){
  const t = dayNum(Date.now()), out = [], lang = curDeck().lang;
  for (const w of words()) {
    if (!unitOn(unitKey(w))) continue;
    for (const ten of conjTensesOf(w, lang)) { const p = row(w, ten.dir); out.push({ w, tense: ten.id, box: p ? p.box : 0, due: conjDue(ten.dir, p, boxOf(w, "recognize"), t) }); }
  }
  return out;
}
// F158: Ist die Formen-Übung dieses Verbs heute dran? (nur Wörter mit Formen, siehe formsDue in rules.js)
function formsDueNow(w, t){ return isVerb(w) && formsDue(row(w, "forms"), boxOf(w, "recognize"), t == null ? dayNum(Date.now()) : t); }
// F158: Richtung einer fälligen Karte: statt Erkennen/Schreiben der Grundform kommt die Formen-Karte, wenn die Grundform nicht selbst dran ist.
function cardDirFor(w, dir){
  if (dir !== "recall" && dir !== "recognize") return dir;
  return formsCardDir(dir, isDue(w, dir), isVerb(w), formsDueNow(w), formsTyped(row(w, "forms")));
}
// Fällige Karten einer Variante ("recall", "recognize", "mixed"), siehe dueCardsOf in rules.js.
// off = abgewählte Units; ohne off zählen alle Units (Set-Karten, Überblick).
function dueFor(variant, list, off){ return dueCardsOf(dueEntries(list), variant, off); }
// Neue Wörter pro Tag: lokal mitgezählt (offline-fähig), pro Kind und Tag.
function newLog(){
  const l = LS.get("u." + user.id + ".newday", null);
  return l && l.day === todayKey() ? l : { day: todayKey(), ids: [] };
}
function markIntroduced(id){
  const l = newLog(); if (!l.ids.includes(id)) l.ids.push(id);
  LS.set("u." + user.id + ".newday", l);
}
// Sichtbare Sets: Wer Zuweisungen hat, übt nur diese Sets. Kinder bekommen über RLS ohnehin nur zugewiesene
// Sets; Eltern bekommen alle (die Verwaltung braucht das) und sehen ohne eigene Zuweisung weiter alle.
// Lernstand, Punkte und Abzeichen ausgeblendeter Sets bleiben erhalten (Gesamtpunkte und Level zählen sie mit).
function keepVisibleDecks(){
  if (!Object.keys(access).length) return;
  decks = decks.filter(d => access[d.id]);
  vocab = vocab.filter(v => access[v.deck]);
}
// Limit pro Person und Set (deck_access.new_per_day); leer = kein Limit (Infinity, newLimitOf in rules.js).
// Gezählt werden die heute eingeführten Wörter dieses Sets.
// F87: Die Tagesportion eines Lernpfads ist nur eine Empfehlung und begrenzt hier nichts (pathInfo().recLeft in pfad.js).
function newLimit(id){ const a = access[id || deckId]; return newLimitOf(a && a.new_per_day); }
function newToday(id){ const ids = new Set(wordsOf(id || deckId).map(w => w.id)); return newLog().ids.filter(x => ids.has(x)).length; }
function newLeft(){ return newLeftOf(newLimit(), newToday()); }
// F158: Verben des Sets, deren Formen schon geübt werden (Stufe ≥ 1), aus den gewählten Units, für die Muster-Runde
function patternEntries(){ if (!isEnglish()) return []; return words().filter(w => isVerb(w) && unitOn(unitKey(w)) && boxOf(w, "forms") >= 1).map(w => ({ w, box: boxOf(w, "forms") })); }
// Schon eingeführte Wörter (Erkennen ab Stufe 1) aus den gewählten Units: Grundlage für Hör-Diktat und Satz-Puzzle.
function freePool(){ return words().filter(v => unitOn(unitKey(v)) && boxOf(v, "recognize") >= 1); }
// Wörter für Hör-Diktat, Paare finden und Tempo (F51, F52, F96): Lückensätze (F18) haben als Lösung ein einzelnes Wort ohne Bedeutung dazu (de ist der Satz) und bleiben draußen.
function wordPool(){ return freePool().filter(v => !isCloze(v)); }
// Meine schwierigen Wörter (F08): Wörter der gewählten Units mit den meisten Fehlern (hardCardsOf in rules.js).
function hardEntries(list){
  return (list || words()).map(w => {
    const g = row(w, "recognize") || {}, c = row(w, "recall") || {};
    return { w, unit: unitKey(w), rg: g.box || 0, rc: c.box || 0,
      wrong: (g.wrong_count || 0) + (c.wrong_count || 0), right: (g.right_count || 0) + (c.right_count || 0) };
  });
}
// Ersatzrunde (aheadCardsOf in rules.js): Wörter der gewählten Units mit Terminen für die Sortierung.
function aheadEntries(){
  return words().map(w => ({ w, unit: unitKey(w), rgBox: boxOf(w, "recognize"), rcBox: boxOf(w, "recall"), rcOpen: recallOpen(w),
    rgDay: dueDayOf(row(w, "recognize")), rcDay: dueDayOf(row(w, "recall")) }));
}
function aheadCards(){ return aheadCardsOf(aheadEntries(), unitsOff, dayNum(Date.now())); }
function hardCount(){ return hardWordsOf(hardEntries(), unitsOff).length; }
// Neue Wörter beginnen immer mit Erkennen.
function newPool(){
  const seenToday = new Set(newLog().ids);
  return words().filter(w => boxOf(w, "recognize") === 0 && !seenToday.has(w.id) && unitOn(unitKey(w)));
}
// Abgewählte Units eines Sets (für das aktuelle Set im Speicher, für andere aus dem Gerätespeicher).
function unitsOffFor(id){
  if (id === deckId) return unitsOff;
  const off = user ? LS.get("u." + user.id + ".unitsoff." + id, null) : null;
  return new Set(Array.isArray(off) ? off : []);
}
// Wie viele neue Wörter in einem Set heute noch drankommen können (Tageslimit und gewählte Units).
function newCountFor(id){
  const left = newLeftOf(newLimit(id), newToday(id));
  if (!left) return 0;
  const off = unitsOffFor(id), seen = new Set(newLog().ids);
  const pool = wordsOf(id).filter(w => boxOf(w, "recognize") === 0 && !seen.has(w.id) && !off.has(unitKey(w))).length;
  return Math.min(left, pool);
}
// Lage in den sichtbaren Sets für die Tagesaufgabe (siehe dayTaskAfterRound in js/shared/rules.js).
// Fälliges zählt in allen Units der sichtbaren Sets, neue Wörter nur in den gewählten (situationOf in rules.js).
function daySituation(){
  return situationOf(decks.map(d => ({ entries: dueEntries(wordsOf(d.id)), off: unitsOffFor(d.id), newCount: pathHasDeck(d.id) ? pathNewLeft(d.id) : newCountFor(d.id) })));
}
const isEnglish = () => /^en\b/i.test(curDeck().lang);
// F161: Beschriftungen der Formen-Karten je Sprache des aktuellen Sets (Englisch, wenn die Sprache keine eigenen hat)
const verbLabels = () => verbInfoFor(curDeck().lang) || VERB_FORMS_INFO.en;
const unitKey = v => String(v.unit || "?");
const unitMetaOf = id => unitMeta.filter(r => r.deck_id === id);
function unitsIn(list){ return unitsOrdered(list.map(unitKey), unitMetaOf(deckId)); }
function unitsOf(){ return unitsIn(words()); }

/* ---------- vocabulary sets ---------- */
function curDeck(){ return decks.find(d => d.id === deckId) || { id: deckId, name: "", lang: "en-GB", lang_name: "Englisch" }; }
function words(){ return vocab.filter(v => v.deck === deckId); }
function wordsOf(id){ return vocab.filter(v => v.deck === id); }
function unitOn(u){ return !unitsOff.has(u); }
function saveUnits(){ if (user && deckId) LS.set("u." + user.id + ".unitsoff." + deckId, [...unitsOff]); }
function selectDeck(id){
  deckId = id; unitsOff = new Set(); unitsFor = id;
  if (!user || !deckId) return;
  const k = "u." + user.id + ".";
  let off = LS.get(k + "unitsoff." + deckId, null);
  // Bis Dezember 2026 wurden die GEWÄHLTEN Units gespeichert. Einmalig in abgewählte umrechnen.
  const old = LS.get(k + "units." + deckId, null);
  if (!off && Array.isArray(old) && words().length) {
    const keep = new Set(old);
    off = unitsOf().filter(u => !keep.has(u));
    LS.set(k + "unitsoff." + deckId, off); LS.del(k + "units." + deckId);
  }
  unitsOff = new Set(Array.isArray(off) ? off : []);
  LS.set(k + "deck", deckId);
}
function ensureDeck(){
  if (!decks.some(d => d.id === deckId)) selectDeck(decks.length ? decks[0].id : null);
  else if (unitsFor !== deckId) selectDeck(deckId);
}

// F139: wie oft das Wort schon beantwortet wurde (beide Richtungen), steuert den Wechsel der Sätze
function rowCount(w){ return ["recognize","recall","forms"].reduce((n, d) => { const r = progress[pkey(w.id, d)]; return n + (r ? (r.right_count || 0) + (r.wrong_count || 0) : 0); }, 0); }
