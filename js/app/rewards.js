// Vokabelheft – Belohnungen auf drei Ebenen: Zustand (Tage, Set-Tage, Abzeichen), Serie, Punkte,
// Sterne, Abzeichen vergeben, Tagesaufgabe, gewertete Antworten zählen.
// Die Regeln selbst stehen in js/shared/rules.js. Braucht vorher: js/shared/*, js/app/model.js.

let days = {};          // "YYYY-MM-DD" -> {words, points (nur Tagesbonus), qualified}   → practice_days
let dayQueue = {};
let deckDays = {};      // "YYYY-MM-DD|setId" -> {words, points}                          → deck_days
let deckDayQueue = {};
let badges = {};        // badge_key -> {deck_id, earned_at}                              → badges
let badgeQueue = {};
const splitDay = k => { const i = k.indexOf("|"); return [k.slice(0, i), k.slice(i + 1)]; };
function streak(){ return streakFrom(d => !!(days[d] && days[d].qualified)); }
// Längste Serie überhaupt (für die Serien-Abzeichen).
function bestStreak(){
  let best = 0, run = 0, prev = null;
  for (const d of Object.keys(days).filter(d => days[d].qualified).sort()) {
    const n = dayNum(d + "T12:00:00");
    run = prev !== null && n === prev + 1 ? run + 1 : 1; prev = n; best = Math.max(best, run);
  }
  return best;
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
  return { per, best: bestStreak(), secure: per.reduce((a, x) => a + x.secure, 0), langs3: langs.size };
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
  if (got.length) { saveLocal(); scheduleFlush(); }
  return got;
}
const badgeTitle = b => b.def.name + (b.deckName ? " · " + b.deckName : "");

// Tagesaufgabe: mindestens DAY_MIN_WORDS gewertete Antworten an einem Tag, oder eine gewertete Runde
// endet und danach ist in keinem Set mehr etwas fällig. Freies Üben zählt nicht.
function qualifyToday(){
  const d = isoDay(), r = days[d];
  if (!r || r.qualified) return;
  r.qualified = true; r.points = DAY_BONUS; dayQueue[d] = r;
  if (S) { S.points += DAY_BONUS; S.dayDone = true; const st = streak(); if (MILESTONES.includes(st)) S.milestone = st; }
}
// Eine gewertete Antwort (erster Versuch) zählen: Tag gesamt + Set, Punkte nach Richtung.
function countAnswer(dir, res){
  const d = isoDay(), pts = POINTS[dir][res] || 0;
  const r = { words: 0, points: 0, qualified: false, ...(days[d] || {}) };
  r.words++;
  days[d] = r; dayQueue[d] = r;
  const k = d + "|" + deckId;
  const x = { words: 0, points: 0, ...(deckDays[k] || {}) };
  x.words++; x.points += pts;
  deckDays[k] = x; deckDayQueue[k] = x;
  if (S) S.points += pts;
  if (r.words >= DAY_MIN_WORDS) qualifyToday();
}
