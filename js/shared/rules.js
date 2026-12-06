// Vokabelheft – Regeln für Karteikasten und Belohnungen.
// Eine Quelle für App und Verwaltung: Intervalle, Punkte, Level, Sterne, Serie, Abzeichen-Bedingungen.
// Kein DOM und kein App-Zustand; Funktionen bekommen, was sie brauchen, als Parameter.
// Braucht vorher: js/shared/dates.js (isoDay).

/* ---------- Karteikasten ---------- */
// Jedes Wort hat zwei Richtungen mit eigener Stufe:
//   recognize = Erkennen (Fremdsprache → Deutsch, Multiple Choice)
//   recall    = Abrufen  (Deutsch → Fremdsprache, Tippen). Ziel des Ganzen.
// Stufe 0 = neu, 1–5 = im Kasten, 6 = gelernt.
// Abstand in Tagen je Stufe: Eine Karte ist fällig, wenn letzte Übung + Abstand erreicht ist.
const DIRS = ["recognize", "recall"];
const INTERVAL_DAYS = { 1: 1, 2: 3, 3: 7, 4: 14, 5: 30 };
const LEARNED = 6;
const RECALL_FROM = 2;            // Abrufen wird freigeschaltet, sobald Erkennen diese Stufe erreicht
const NEW_PER_DAY_DEFAULT = 10;   // Admin kann es pro Kind und Set ändern (deck_access.new_per_day)
const DUE_ROUND = 20;             // höchstens so viele fällige Karten pro Runde
const FREE_ROUND = 10;
const MAX_REPEAT = 2;             // so oft kommt ein falsches Wort am Rundenende höchstens noch einmal
const MC_OPTIONS = 4;             // Antworten beim Erkennen

/* ---------- Belohnungen (drei Ebenen) ---------- */
// Unit: Sterne. Set: Punkte, Fortschritt, Set-Abzeichen. Gesamt: Serie, Level, Abzeichen, Rangliste.
// Punkte gibt es nur in gewerteten Runden ("Heute fällig", "Neue Wörter"), nur beim ersten Versuch.
const POINTS = { recognize: { ok: 10, near: 0, no: 0 }, recall: { ok: 15, near: 7, no: 0 } };
const DAY_BONUS = 50;                        // Tagesaufgabe geschafft (steht in practice_days.points)
const DAY_MIN_WORDS = 10;                    // oder so viele gewertete Antworten an einem Tag
const MILESTONES = [7, 30, 100];             // Serien-Meilensteine mit Animation (und Abzeichen)
const LEVEL_STEP = 250;                      // Level 2 ab 250, 3 ab 750, 4 ab 1500, 5 ab 2500 …
const levelStart = n => LEVEL_STEP * (n - 1) * n / 2;
function levelOf(p){ let n = 1; while (p >= levelStart(n + 1)) n++; return n; }
// Sterne nach der niedrigsten Stufe aller Wörter der Unit; es zählt die höchste erfüllte Bedingung:
// ★ Erkennen überall ≥ 2, ★★ Schreiben überall ≥ 3, ★★★ Schreiben überall = 6 (gelernt).
// box(wort, richtung) liefert die Stufe; so funktioniert die Regel in App und Verwaltung gleich.
function starsOf(list, box){
  if (!list.length) return 0;
  const rc = Math.min(...list.map(w => box(w, "recall"))), rg = Math.min(...list.map(w => box(w, "recognize")));
  return rc >= LEARNED ? 3 : rc >= 3 ? 2 : rg >= 2 ? 1 : 0;
}
// Serie: aufeinanderfolgende Tage mit erfüllter Tagesaufgabe, rückwärts ab heute;
// ist heute noch offen, ab gestern. done("YYYY-MM-DD") sagt, ob ein Tag geschafft ist.
function streakFrom(done){
  const t = new Date(); t.setHours(12, 0, 0, 0);
  if (!done(isoDay(t))) t.setDate(t.getDate() - 1);   // heute noch offen: Serie von gestern zählt weiter
  let n = 0;
  while (done(isoDay(t))) { n++; t.setDate(t.getDate() - 1); }
  return n;
}

/* ---------- Abzeichen ---------- */
// Einmal verdient, bleibt ein Abzeichen (auch wenn die Bedingung später nicht mehr gilt).
const BADGES = [
  { key: "streak_7",   icon: "flame", name: "Eine Woche dabei", desc: "7 Tage am Stück die Tagesaufgabe geschafft", test: c => c.best >= 7 },
  { key: "streak_30",  icon: "flame", name: "Ein Monat dabei",  desc: "30 Tage am Stück", test: c => c.best >= 30 },
  { key: "streak_100", icon: "flame", name: "100 Tage!",        desc: "100 Tage am Stück", test: c => c.best >= 100 },
  { key: "two_languages_3stars", icon: "star", name: "Zwei Sprachen", desc: "In zwei Sprachen je eine Unit mit 3 Sternen", test: c => c.langs3 >= 2 },
  { key: "words_500",  icon: "check", name: "500 Wörter sicher", desc: "500 Wörter in allen Sets zusammen gelernt", test: c => c.secure >= 500 }
];
const SET_BADGES = [
  { key: "set_first_unit_3stars", icon: "star",  name: "Erste Unit geschafft", desc: "Eine Unit mit 3 Sternen", test: x => x.stars.some(n => n === 3) },
  { key: "set_all_units_1star",   icon: "star",  name: "Überall angefangen",  desc: "Alle Units mit mindestens 1 Stern", test: x => x.stars.length > 0 && x.stars.every(n => n >= 1) },
  { key: "set_words_50",  icon: "check", name: "50 Wörter sicher",  desc: "50 Wörter gelernt", test: x => x.secure >= 50 },
  { key: "set_words_100", icon: "check", name: "100 Wörter sicher", desc: "100 Wörter gelernt", test: x => x.secure >= 100 },
  { key: "set_words_250", icon: "check", name: "250 Wörter sicher", desc: "250 Wörter gelernt", test: x => x.secure >= 250 },
  { key: "set_complete",  icon: "trophy", name: "Set komplett", desc: "Alle Units mit 3 Sternen", test: x => x.stars.length > 0 && x.stars.every(n => n === 3) }
];
