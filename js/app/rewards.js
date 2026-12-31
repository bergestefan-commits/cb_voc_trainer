// Vokabelheft – Belohnungen auf drei Ebenen: Zustand (Tage, Set-Tage, Abzeichen), Serie, Punkte,
// Sterne, Abzeichen vergeben, Tagesaufgabe, gewertete Antworten zählen.
// Die Regeln selbst stehen in js/shared/rules.js. Braucht vorher: js/shared/*, js/app/model.js.

let days = {};          // "YYYY-MM-DD" -> {words, recall_words, recall_right (richtige Schreib-Antworten, F68b), points (nur Tagesbonus), qualified, joker} → practice_days
let dayQueue = {};
let deckDays = {};      // "YYYY-MM-DD|setId" -> {words, points}                          → deck_days
let deckDayQueue = {};
let badges = {};        // badge_key -> {deck_id, earned_at}                              → badges
let badgeQueue = {};
const splitDay = k => { const i = k.indexOf("|"); return [k.slice(0, i), k.slice(i + 1)]; };
let rewardsFresh = false;   // Tage in dieser Sitzung vom Server geladen? Erst dann werden Joker verbraucht.
// Zustand eines Tages für Serie und Joker: "done", "joker" oder null (Regeln in js/shared/rules.js).
function dayState(d){ const r = days[d]; return r ? (r.qualified ? "done" : r.joker ? "joker" : null) : null; }
function streak(){ return streakFrom(dayState); }
// Längste Serie überhaupt (für die Serien-Abzeichen); Joker-Tage überbrücken, zählen nicht mit.
function bestStreak(){ return bestStreakFrom(dayState, Object.keys(days)); }
// Punkte pro Tag (alle Sets, auch ausgeblendete, plus Tagesbonus) für Level und Joker-Bestand.
function pointsByDay(){
  const m = {};
  for (const [k, r] of Object.entries(deckDays)) { const d = splitDay(k)[0]; m[d] = (m[d] || 0) + (r.points || 0); }
  for (const [d, r] of Object.entries(days)) m[d] = (m[d] || 0) + (r.points || 0);
  return m;
}
// Joker-Bestand am Ende des Tages upto (Standard: heute), berechnet aus den Daten.
function jokers(upto){ return jokerStock(pointsByDay(), d => dayState(d) === "joker", upto || isoDay()); }
// Lücken mit Jokern überbrücken (beim Start und nach einem Tageswechsel, über renderHome).
// Nur nach frischem Laden vom Server, damit kein Tag überschrieben wird, den ein anderes Gerät schon
// geschafft hat. Gibt die Zahl der verbrauchten Joker zurück.
function useJokers(){
  if (!user || !rewardsFresh) return 0;
  const plan = jokerPlan(dayState, Object.keys(days), pointsByDay(), isoDay());
  for (const d of plan) {
    const r = { words: 0, recall_words: 0, ...(days[d] || {}), points: 0, qualified: false, joker: true };
    days[d] = r; dayQueue[d] = r;
  }
  if (plan.length) { saveLocal(); scheduleFlush(); }
  return plan.length;
}
// Antworten in Übungsrunden (schwierige Wörter, Diktat, Puzzle) heute (für Weg c). Nur im Gerät gespeichert, wie das Neu-Limit.
function freeLog(){
  const l = LS.get("u." + user.id + ".freeday", null);
  return l && l.day === isoDay() ? l : { day: isoDay(), n: 0 };
}
function countFree(){ const l = freeLog(); l.n++; LS.set("u." + user.id + ".freeday", l); }
// F51: Antworten im Hör-Diktat heute (für den Punkte-Deckel), nur im Gerät, je Set.
function dictLog(){
  const l = LS.get("u." + user.id + ".dictday", null);
  return l && l.day === isoDay() && l.deck === deckId ? l : { day: isoDay(), deck: deckId, n: 0 };
}
// Zählt eine Diktat-Antwort (erster Versuch): Punkte in deck_days (Wörter des Sets +1, practice_days bleibt unberührt,
// damit Weg (a) nicht beeinflusst wird). Gibt die vergebenen Punkte zurück.
function countDictation(res){
  const l = dictLog(), pts = dictPoints(res, l.n);
  l.n++; LS.set("u." + user.id + ".dictday", l);
  addDeckPoints(pts);
  return pts;
}
// F113: Pause der Hörübungen (Zeitpunkt im Gerät, je Person)
function listenPausedNow(){ return !!user && listenPaused(LS.get("u." + user.id + ".nolisten", null), Date.now()); }
function listenPauseEnds(){ return user ? LS.get("u." + user.id + ".nolisten", null) : null; }
function setListenPause(on){ if (user) { if (on) LS.set("u." + user.id + ".nolisten", listenPauseUntil(Date.now())); else LS.del("u." + user.id + ".nolisten"); } }
function addDeckPoints(pts){
  const k = isoDay() + "|" + deckId;
  const x = { words: 0, points: 0, ...(deckDays[k] || {}) };
  x.words++; x.points += pts;
  deckDays[k] = x; deckDayQueue[k] = x;
}
// F91b: dasselbe für das Satz-Puzzle, eigener Tageszähler (u.<uid>.puzzleday) und eigener Deckel.
function puzzleLog(){
  const l = LS.get("u." + user.id + ".puzzleday", null);
  return l && l.day === isoDay() && l.deck === deckId ? l : { day: isoDay(), deck: deckId, n: 0 };
}
function countPuzzle(res){
  const l = puzzleLog(), pts = puzzlePoints(res, l.n);
  l.n++; LS.set("u." + user.id + ".puzzleday", l);
  addDeckPoints(pts);
  return pts;
}
// F165: Verständnisfragen zu Geschichten. Punkte nur beim ersten Mal je Geschichte (u.<uid>.storyquiz = { id: richtige Antworten }) und für höchstens
// STORY_POINTS_DAY Geschichten je Tag und Set (u.<uid>.storyday), beides nur im Gerät. Gewertet wird beim Start der Fragen, damit Abbrechen und Neustarten nichts bringt.
function storyLog(){
  const l = LS.get("u." + user.id + ".storyday", null);
  return l && l.day === isoDay() && l.deck === deckId ? l : { day: isoDay(), deck: deckId, n: 0 };
}
function storyQuizDone(){ return LS.get("u." + user.id + ".storyquiz", {}); }
// Beginnt die Fragen einer Geschichte; gibt zurück, ob es dafür Punkte gibt.
function startStoryQuiz(id){
  const done = storyQuizDone(), pay = done[id] == null && storyLog().n < STORY_POINTS_DAY;
  if (done[id] == null) { done[id] = -1;   // -1 = begonnen, noch nicht fertig
    LS.set("u." + user.id + ".storyquiz", done); }
  if (pay) { const l = storyLog(); l.n++; LS.set("u." + user.id + ".storyday", l); }
  return pay;
}
function countStoryAnswer(ok, pay){
  const pts = pay && ok ? POINTS.story.ok : 0;
  addDeckPoints(pts);
  return pts;
}
// Tageszähler für die Regeln der Tagesaufgabe.
function dayCounters(){
  const r = days[isoDay()] || {};
  return { words: r.words || 0, recallWords: r.recall_words || 0, freeWords: user ? freeLog().n : 0 };
}
// Punkte eines Sets, optional ab einem Datum. Gesamtpunkte = alle Sets + Tagesboni.
function deckPoints(id, from){
  let sum = 0;
  for (const [k, r] of Object.entries(deckDays)) { const [d, dk] = splitDay(k); if (dk === id && (!from || d >= from)) sum += r.points || 0; }
  return sum;
}
function totalPoints(){
  return Object.values(deckDays).reduce((a, r) => a + (r.points || 0), 0) + Object.values(days).reduce((a, r) => a + (r.points || 0), 0);
}
function starsFor(list){ return starsOf(list, boxOf); }
function unitStars(list){
  const m = {};
  for (const u of unitsIn(list)) m[u] = starsFor(list.filter(v => unitKey(v) === u));
  return m;
}
function starsByUnit(){ return unitStars(words()); }
const secureCount = list => list.filter(w => boxOf(w, "recall") >= LEARNED).length;

function badgeCtx(){
  const per = decks.map(d => { const list = wordsOf(d.id); return { d, stars: Object.values(unitStars(list)), secure: secureCount(list) }; });
  const langs = new Set(per.filter(x => x.stars.some(n => n === 3)).map(x => String(x.d.lang || "").slice(0, 2).toLowerCase()));
  return { per, best: bestStreak(), points: totalPoints(), level: levelOf(totalPoints()), secure: per.reduce((a, x) => a + x.secure, 0), langs3: langs.size };
}
// Prüft alle Abzeichen und vergibt neue. Gibt die neuen zurück (für Anzeige und Animation).
function checkBadges(){
  if (!user) return [];
  const c = badgeCtx(), got = [];
  const earn = (key, deck_id, def, deckName) => {
    if (badges[key]) return;
    const b = { deck_id, earned_at: new Date().toISOString() };
    badges[key] = b; badgeQueue[key] = b; got.push({ def, deckName });
  };
  for (const def of BADGES) if (def.test(c)) earn(def.key, null, def);
  for (const x of c.per) for (const def of SET_BADGES) if (def.test(x)) earn(def.key + ":" + x.d.id, x.d.id, def, x.d.name);
  for (const b of periodBadgesEarned(days, isoDay())) earn(b.key, null, { key: b.key, icon: b.icon, name: b.name, desc: b.desc });   // F68: Monat und Wochen-Challenge
  if (got.length) { saveLocal(); scheduleFlush(); }
  return got;
}
const badgeTitle = b => b.def.name + (b.deckName ? " · " + b.deckName : "");

// Tagesaufgabe geschafft (Weg a, b oder c, Regeln in js/shared/rules.js): Bonus und Serientag.
function qualifyToday(){
  const d = isoDay();
  if (days[d] && days[d].qualified) return;
  const r = { words: 0, recall_words: 0, points: 0, qualified: false, ...(days[d] || {}) };
  r.qualified = true; r.points = DAY_BONUS; r.joker = false; days[d] = r; dayQueue[d] = r;
  if (S) { S.dayDone = true; const st = streak(); if (MILESTONES.includes(st)) S.milestone = st; }
}
// Eine gewertete Antwort (erster Versuch) zählen: Tag gesamt + Set, Punkte nach Richtung.
function countAnswer(dir, res, asRecall){   // asRecall (F158): getippte Verbformen zählen wie Schreiben
  const d = isoDay(), pts = POINTS[dir][res] || 0;
  const r = { words: 0, recall_words: 0, points: 0, qualified: false, ...(days[d] || {}) };
  r.words++;
  if (dir === "recall" || asRecall) {
    r.recall_words = (r.recall_words || 0) + 1;
    // F68b: richtige Schreib-Antworten für die Schreib-Woche; ein Tag ohne den Wert (älter) startet bei allen bisherigen Schreib-Antworten
    r.recall_right = (r.recall_right == null ? r.recall_words - 1 : r.recall_right) + (res === "ok" ? 1 : 0);
  }
  days[d] = r; dayQueue[d] = r;
  const k = d + "|" + deckId;
  const x = { words: 0, points: 0, ...(deckDays[k] || {}) };
  x.words++; x.points += pts;
  deckDays[k] = x; deckDayQueue[k] = x;
  if (dayTaskByPractice(dayCounters(), daySituation())) qualifyToday();   // Weg (a)
}
// Am Ende einer Runde Weg (a), (b) oder (c) prüfen.
function checkDayAfterRound(kind, answered){
  const way = dayTaskAfterRound(kind, answered, dayCounters(), daySituation());
  if (way) { qualifyToday(); saveLocal(); }
  return way;
}

/* ---------- Freischaltungen: Avatar, Farbe, Titel (F31) ---------- */
// Gespeicherte Auswahl (ids aus UNLOCKS in rules.js). Lokal in u.<uid>.look, hochgeladen über set_look().
// lookDirty = lokal geändert und noch nicht hochgeladen; dann gewinnt die lokale Auswahl beim Laden.
let look = { ...LOOK_DEFAULT };
let lookDirty = false;
function curLevel(){ return levelOf(totalPoints()); }
// Was gerade gilt: nur Freigeschaltetes, sonst Standard (siehe lookOf in rules.js).
function myLook(){ return lookOf(look, curLevel()); }
function saveLook(){ if (user) { LS.set("u." + user.id + ".look", look); LS.set("u." + user.id + ".lookdirty", lookDirty); } }
function chooseLook(kind, id){
  look = { ...look, [kind]: id };
  lookDirty = true; saveLook(); applyLook(); scheduleFlush();
}
// Farbe und Avatar/Titel im Kopf anzeigen. Ohne Anmeldung: Standard.
function applyLook(){
  const l = user ? myLook() : LOOK_DEFAULT;
  try { document.documentElement.dataset.theme = l.theme; } catch (e) {}
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) { try { meta.content = getComputedStyle(document.documentElement).getPropertyValue("--cover").trim() || "#5b4bd6"; } catch (e) {} }
  if (!user) return;
  const av = l.avatar ? unlockById("avatar", l.avatar) : null, ti = l.title ? unlockById("title", l.title) : null;
  $("hello").textContent = (av ? av.icon + " " : "") + (user.display_name ? "Hallo " + user.display_name + "!" : "Vokabelheft");
  $("subline").textContent = ti ? ti.name : "Vokabeln üben, Wort für Wort";
}
