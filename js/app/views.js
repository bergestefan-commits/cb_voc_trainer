// Vokabelheft – Bildschirme: Umschalten, Startseite mit Set-Karten, Belohnungsanzeige, Animation,
// Abzeichen, Rangliste, Wortliste, Profil, Erklärung „So funktioniert's“.
// Braucht vorher: js/shared/*, js/app/model.js, js/app/rewards.js.

const FLAME_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12.3 2.2c.9 3.4-1.4 5-1.4 7.4 0 1.1.8 1.9 1.8 1.9 1.5 0 2.2-1.5 1.7-3.4 2.7 1.7 4.4 4.4 4.4 7.4A6.6 6.6 0 0 1 12.2 22 6.6 6.6 0 0 1 5.4 15.5c0-4.6 4.9-7.4 6.9-13.3z"/></svg>';
function starsHtml(n){
  return '<span class="stars" aria-label="' + n + ' von 3 Sternen">' + [0, 1, 2].map(i => '<i class="' + (i < n ? "on" : "") + '">★</i>').join("") + "</span>";
}
const BADGE_ICON = { flame: FLAME_SVG, star: "★", check: "✓", trophy: "🏆", level: "🚀" };
const JOKER_ICON = "🛡️";
const LOOK_ICON = { theme: "🎨", title: "🏷️" };   // Symbole für Farbe und Titel (F31)
function unitLabel(u){ return unitText(u, unitMetaOf(deckId)); }

/* ---------- views ---------- */
const VIEWS = ["login","loading","practice","session","result","list","profile","story","storylist","duel"];
function show(view){
  for (const v of VIEWS) $("view-" + v).hidden = v !== view;
  $("nav").hidden = ["login","loading"].includes(view);
  if (view !== "result" && $("dayFeel")) $("dayFeel").hidden = true;   // F190
  if (view !== "story" && typeof unitStoryId !== "undefined" && unitStoryId) { unitStoryId = null; unitStoryRes = null; }   // F190: wer die Geschichte der Tageseinheit ohne „Fertig“ verlässt, liest sie danach normal (nicht in der Hör-Reihenfolge)
  $("tab-admin").hidden = !(user && isParentRole(user.role));   // Verwaltung nur für Eltern und Einzelkonten
  $("tab-operator").hidden = !(user && isParentRole(user.role) && user.is_operator);   // F152: Betreiber nur mit Betreiber-Rolle
  const tab = (view === "session" || view === "result" || view === "story" || view === "storylist") ? "practice" : view;
  document.querySelectorAll("nav button").forEach(b => b.setAttribute("aria-current", b.dataset.view === tab));
  if (view === "list") renderList();
  if (view === "profile") renderProfile();
  if (view === "practice") renderHome();
  window.scrollTo(0,0);
  // Eine beendete Runde bleibt in S, solange die Ergebnisseite offen ist. Wer sie verlässt („Zurück“), hat keine Runde mehr:
  // S freigeben und prüfen, ob der letzte Pfad-Schritt gerade den Folgepfad startet.
  if (view !== "session" && view !== "result" && S) S = null;
  if (view !== "session" && view !== "result" && typeof pathAdvanceSoon === "function") pathAdvanceSoon();
}
document.querySelectorAll("nav button").forEach(b => b.onclick = () => { S = null; show(b.dataset.view); });

let celebrateTimer = null;
function celebrate(icon, text, sub){
  const c = $("celebrate");
  $("celebrateIcon").innerHTML = icon; $("celebrateText").textContent = text;
  $("celebrateSub").textContent = sub || ""; $("celebrateSub").hidden = !sub;
  c.hidden = false; c.classList.remove("go"); void c.offsetWidth; c.classList.add("go");
  clearTimeout(celebrateTimer); celebrateTimer = setTimeout(() => { c.hidden = true; }, sub ? 4500 : 2800);
}
$("celebrate").onclick = () => { $("celebrate").hidden = true; };
function renderRewards(){
  const st = streak(), today = days[isoDay()];
  $("streakNum").textContent = st;
  $("streakLabel").textContent = st === 1 ? "Tag" : "Tage";
  $("flame").classList.toggle("lit", !!(today && today.qualified));
  $("flame").title = today && today.qualified ? "Heute geschafft!" : "Schaffe heute deine Tagesaufgabe, damit die Serie weitergeht.";
  const pts = totalPoints(), lvl = levelOf(pts), lo = levelStart(lvl), hi = levelStart(lvl + 1);
  $("levelNum").textContent = lvl;
  $("lvlBar").style.width = Math.round((pts - lo) / (hi - lo) * 100) + "%";
  $("lvlText").textContent = pts.toLocaleString("de-DE") + " Punkte · noch " + (hi - pts).toLocaleString("de-DE") + " bis Level " + (lvl + 1);
  $("lvlBarBox").setAttribute("aria-label", "Level " + lvl + ", " + (pts - lo) + " von " + (hi - lo) + " Punkten bis Level " + (lvl + 1));
  const jk = jokers();
  $("jokerNum").textContent = jk;
  $("joker").classList.toggle("empty", !jk);
  $("joker").title = jk ? (jk === 1 ? "1 Joker" : jk + " Joker") + ": rettet deine Serie, wenn du einen Tag verpasst. Für jedes neue Level gibt es einen (höchstens " + JOKER_MAX + ")."
    : "Noch kein Joker. Für jedes neue Level bekommst du einen.";
  applyLook();   // F31: Farbe usw. passend zum aktuellen Level
  $("dayGoal").textContent = today && today.qualified ? "Tagesaufgabe geschafft ✓" : dayGoalText(dayTaskHint(dayCounters(), daySituation()));
}
// Text zur Tagesaufgabe für den Weg, der gerade am nächsten liegt (siehe dayTaskHint in rules.js).
function dayGoalText(h){
  if (h.way === "c") return "Heute ist nichts fällig: übe " + FREE_MIN_WORDS + " Wörter im Hör-Diktat, im Satz-Puzzle, bei „Paare finden“, in der Tempo-Runde, bei deinen schwierigen Wörtern oder bei „Wörter vorziehen“, damit deine Serie weiterläuft (" + Math.min(h.free, h.freeNeed) + "/" + h.freeNeed + ")";
  if (h.way === "other") return "Tagesaufgabe: Noch " + h.other + " fällig in anderen Units. Wähle sie oben an, dann kannst du alles erledigen.";
  if (h.way === "b") return "Tagesaufgabe: noch " + h.left + (h.left === 1 ? " Karte" : " Karten") + ", dann ist für heute alles erledigt";
  const words = "Antworten " + Math.min(h.words, DAY_MIN_WORDS) + "/" + DAY_MIN_WORDS;
  return h.recallNeeded
    ? "Tagesaufgabe: " + DAY_MIN_WORDS + " Antworten bei „Heute fällig“ oder „Neue Wörter“, davon " + DAY_MIN_RECALL + " beim Schreiben (" + words + " · Schreiben " + Math.min(h.recall, DAY_MIN_RECALL) + "/" + DAY_MIN_RECALL + ")"
    : "Tagesaufgabe: " + DAY_MIN_WORDS + " Antworten bei „Heute fällig“ oder „Neue Wörter“ (" + words + ")";
}
// Eine Karte pro Set: fällige Wörter, Fortschritt, Punkte, Sterne. Tippen wählt das Set.
function renderSets(){
  const box = $("setCards"); box.innerHTML = "";
  box.className = "setCards" + (decks.length > 1 ? " multi" : "");   // nur bei mehreren Sets zeigt der Rahmen die Auswahl
  const from = weekStart();
  for (const d of decks) {
    const list = wordsOf(d.id), due = dueFor("mixed", list).length, sec = secureCount(list);
    const st = Object.values(unitStars(list)), stars = st.reduce((a, b) => a + b, 0);
    const b = document.createElement("button"); b.type = "button"; b.className = "setCard"; b.id = "set-" + d.id;
    b.setAttribute("aria-pressed", d.id === deckId);
    b.innerHTML = '<span class="setHead"><b>' + esc(d.name) + '</b><span class="' + (due ? "dueTag" : "muted") + '">' + (due ? due + " fällig im Set" : "nichts fällig") + "</span></span>" +
      '<span class="setBar" role="img" aria-label="' + sec + " von " + list.length + ' Wörtern sicher"><i style="width:' + (list.length ? sec / list.length * 100 : 0) + '%"></i></span>' +
      '<span class="setMeta"><span>' + sec + " von " + list.length + " Wörtern sicher</span>" +
      "<span>" + deckPoints(d.id).toLocaleString("de-DE") + " Punkte · " + deckPoints(d.id, from).toLocaleString("de-DE") + " diese Woche</span>" +
      '<span><span class="stars"><i class="on">★</i></span> ' + stars + " / " + st.length * 3 + "</span></span>";
    b.onclick = () => { selectDeck(d.id); renderHome(); };
    box.append(b);
  }
}
// F119: Wochenrückblick am Sonntag (montags die letzte Woche), pro Woche einmal wegklickbar. Nur Zahlen aus den eigenen Tagen.
function renderWeek(){
  const box = $("weekCard"); if (!box) return;
  const range = user ? weekReviewRange(isoDay()) : null;
  if (!range || LS.get("u." + user.id + ".weekseen", "") === range.start) { box.hidden = true; return; }
  const r = weekReview(range, days, pointsByDay(), badges);
  if (!r.practiced && !r.answers) { box.hidden = true; return; }
  const title = range.kind === "now" ? "Deine Woche" : "Deine letzte Woche";
  const badgeNames = r.newBadges.map(k => { const def = BADGES.find(b => b.key === k) || SET_BADGES.find(b => k.startsWith(b.key + ":")) || periodBadgeInfo(k); return def ? def.name : null; }).filter(Boolean);
  box.innerHTML = '<div class="label">' + esc(title) + "</div>" +
    '<div class="weekStats"><div><b>' + r.practiced + " von 7</b><small>Tage geübt</small></div><div><b>" + r.answers.toLocaleString("de-DE") + "</b><small>Antworten</small></div><div><b>" + r.points.toLocaleString("de-DE") + "</b><small>Punkte</small></div><div><b>" + streak() + "</b><small>Tage Serie</small></div></div>" +
    (badgeNames.length ? '<div class="note">Neue Abzeichen: ' + esc(badgeNames.join(", ")) + "</div>" : "") +
    '<div class="note">' + (r.practiced >= 5 ? "Stark, so macht man Fortschritte!" : r.practiced >= 3 ? "Gut gemacht! Nächste Woche geht noch ein Tag mehr." : "Jeder Tag zählt. Schön, dass du dabei warst!") + "</div>" +
    '<button class="btn ghost small" type="button" id="weekClose">Schließen</button>';
  box.hidden = false;
  $("weekClose").onclick = () => { LS.set("u." + user.id + ".weekseen", range.start); box.hidden = true; };
}
// F68: Wochen-Challenge und Monatsziel als kleine Karte auf „Üben“ (nur mit Übung in den eigenen Tagen, sonst wäre es Rauschen für Neue)
function renderChallenge(){
  const box = $("challengeCard"); if (!box) return;
  if (!user || !Object.keys(days).length) { box.hidden = true; return; }
  const p = periodProgress(days, isoDay()), c = p.week.challenge;
  // F68b: drei Stufen; der Balken läuft zur nächsten Stufe, darunter steht, was schon erreicht ist
  const row = (title, st, noteNext, noteDone) => {
    const done = st.next == null, shown = Math.min(st.cur, st.goal);
    return '<div class="chRow"><div><b>' + esc(title) + (st.tier ? " · " + TIER_NAMES[st.tier - 1] : "") + "</b><small>" + esc(done ? noteDone : noteNext) + "</small></div>" +
      '<span class="bBar" role="img" aria-label="' + shown + " von " + st.goal + '"><i style="width:' + Math.round(shown / st.goal * 100) + '%"></i></span><span class="chNum">' + shown + " / " + st.goal + "</span></div>";
  };
  const left = p.week.left ? " · noch " + p.week.left + (p.week.left === 1 ? " Tag" : " Tage") : " · heute ist der letzte Tag";
  box.innerHTML = '<div class="label">Diese Woche</div>' +
    row("Challenge: " + c.name, p.week, "Nächste Stufe: " + TIER_NAMES[p.week.next] + " – " + c.text(p.week.goal) + left, "Gold geschafft! Die Abzeichen liegen unter „Ich“.") +
    row("Monatsziel " + p.month.label, p.month, "Nächste Stufe: " + TIER_NAMES[p.month.next] + " – an " + p.month.goal + " Tagen üben", "Gold geschafft! Die Abzeichen liegen unter „Ich“.");
  box.hidden = false;
}
function renderBadges(){
  const box = $("badgeList"); box.innerHTML = "";
  const ctx = badgeCtx();   // F118: Fortschrittsbalken bei Abzeichen, die noch fehlen
  const tile = (key, def, deckName, x) => {
    const b = badges[key], pr = b ? null : badgeProgress(def, x || ctx);
    const bar = pr ? '<span class="bBar" role="img" aria-label="' + pr.cur + " von " + pr.goal + '"><i style="width:' + pr.pct + '%"></i></span><small>' + pr.cur.toLocaleString("de-DE") + " von " + pr.goal.toLocaleString("de-DE") + "</small>" : "";
    return '<div class="badge' + (b ? "" : pr && pr.cur > 0 ? " part" : " off") + '"><span class="bIcon" aria-hidden="true">' + BADGE_ICON[def.icon] + "</span><span><b>" + esc(def.name) + "</b><small>" +
      (b ? "seit " + new Date(b.earned_at).toLocaleDateString("de-DE") : esc(def.desc)) + "</small>" + bar + "</span></div>";
  };
  const group = (title, html) => '<div class="badgeGroup"><div class="label">' + esc(title) + '</div><div class="badges">' + html + "</div></div>";
  // F68: Monats- und Wochen-Abzeichen: die verdienten (neueste zuerst) und die laufenden mit Balken
  const pp = periodProgress(days, isoDay());
  const earnedP = Object.keys(badges).filter(k => periodBadgeInfo(k)).sort().reverse();
  const openP = [pp.month, pp.week].filter(x => x.next != null).map(x => ({ key: x.key, ...periodBadgeInfo(x.key), cur: Math.min(x.cur, x.goal), goal: x.goal })).filter(x => !badges[x.key]);
  const ptile = (x, on) => '<div class="badge' + (on ? "" : x.cur ? " part" : " off") + '"><span class="bIcon" aria-hidden="true">' + BADGE_ICON[x.icon] + "</span><span><b>" + esc(x.name) + "</b><small>" +
    (on ? "seit " + new Date(badges[x.key].earned_at).toLocaleDateString("de-DE") : esc(x.desc)) + "</small>" +
    (on ? "" : '<span class="bBar"><i style="width:' + Math.round(x.cur / x.goal * 100) + '%"></i></span><small>' + x.cur + " von " + x.goal + "</small>") + "</span></div>";
  let html = group("Monate und Wochen", openP.map(x => ptile(x, false)).join("") + earnedP.map(k => ptile({ key: k, ...periodBadgeInfo(k) }, true)).join(""));
  html += group("Für alles zusammen", BADGES.map(def => tile(def.key, def)).join(""));
  for (const d of decks) html += group(d.name, SET_BADGES.map(def => tile(def.key + ":" + d.id, def, d.name, ctx.per.find(x => x.d.id === d.id))).join(""));
  box.innerHTML = html;
}
// F30: Die Rangliste gibt es nur in Gruppen. Die Person kann in mehreren sein; bei mehr als einer wählt sie oben per Reiter
// (zuletzt gewählte Gruppe wird gemerkt). Ohne Gruppe bleibt der Block versteckt.
let rankGroups = [], rankGroupId = null;
async function loadRanking(){
  const box = $("rankingBox");
  try {
    const g = await sb.rpc("my_rank_groups");
    if (g.error) {
      // Migration noch nicht ausgeführt (Funktion fehlt): alte Rangliste ohne Gruppen
      if (g.error.code === "42883" || g.error.code === "PGRST202") { rankGroups = []; return await drawRanking(await sb.rpc("ranking", { p_today: isoDay() }), null); }
      box.hidden = true; return;
    }
    rankGroups = g.data || [];
    if (!rankGroups.length) { box.hidden = true; return; }
    const saved = LS.get("u." + user.id + ".rankgroup", null);
    if (!rankGroups.some(x => x.id === rankGroupId)) rankGroupId = rankGroups.some(x => x.id === saved) ? saved : rankGroups[0].id;
    await showRankGroup(rankGroupId);
  } catch (e) { box.hidden = true; }
}
async function showRankGroup(id){
  rankGroupId = id;
  const grp = rankGroups.find(x => x.id === id);
  // lokales Datum mitschicken, damit "letzte 7 Tage" auch um Mitternacht stimmt (Fix 15)
  await drawRanking(await sb.rpc("ranking", { p_group: id, p_today: isoDay() }), grp);
}
function renderRankTabs(){
  const tabs = $("rankTabs");
  tabs.hidden = rankGroups.length < 2;
  tabs.innerHTML = "";
  for (const g of rankGroups) {
    const b = document.createElement("button"); b.type = "button"; b.className = "rankTab" + (g.id === rankGroupId ? " on" : "");
    b.setAttribute("role", "tab"); b.setAttribute("aria-selected", g.id === rankGroupId ? "true" : "false"); b.textContent = g.name;
    b.onclick = async () => { if (g.id === rankGroupId) return; LS.set("u." + user.id + ".rankgroup", g.id); renderRankTabs(); try { await showRankGroup(g.id); } catch (e) { $("rankingBox").hidden = true; } };
    tabs.append(b);
  }
}
async function drawRanking({ data, error }, grp){
  const box = $("rankingBox");
  if (error || !data || !data.length) { box.hidden = true; return; }
  // F31: Avatar und Titel (ids aus UNLOCKS; Unbekanntes wird weggelassen)
  const av = r => { const u = r.avatar && unlockById("avatar", r.avatar); return u ? '<i class="rAv" aria-hidden="true">' + u.icon + "</i>" : ""; };
  const ti = r => { const u = r.title && unlockById("title", r.title); return u ? ' <small class="muted">' + esc(u.name) + "</small>" : ""; };
  // F50: Platz-Spalte (Medaillen für 1–3, gleiche Punkte = gleicher Platz) und eigener Platz groß obendrüber
  const { places, me } = rankingInfo(data);
  const medal = p => p <= 3 ? ["🥇", "🥈", "🥉"][p - 1] : p + ".";
  $("rankingList").innerHTML = data.map((r, i) => '<li class="' + (r.is_me ? "me" : "") + '"><i class="rPlace" aria-label="Platz ' + places[i] + '">' + medal(places[i]) +
    '</i><span class="rName">' + av(r) + esc(r.display_name) + ti(r) + "</span><b>" + fmtNum(r.week_points) + "</b></li>").join("");
  $("rankGroupName").textContent = grp ? groupTitle(grp.name, grp.deck_name) : "";
  $("rankGroupName").hidden = !grp;
  renderRankTabs();
  $("rankMe").hidden = !me;
  if (me) {
    $("rankPlace").textContent = "Platz " + me.place + (me.total > 1 ? " von " + me.total : "");
    const tied = data.filter((r, i) => places[i] === me.place).length > 1;
    $("rankText").textContent = me.total < 2 ? "Noch übt hier nur du." :
      me.place === 1 ? (tied ? "Du teilst dir Platz 1. Ein paar Punkte mehr, und du bist allein vorne!" : "Du bist ganz vorne! Super!") :
      "Noch " + fmtNum(me.gap) + " Punkte bis Platz " + me.target + "!";
  }
  box.hidden = false;
}

/* ---------- So funktioniert's (F38) ---------- */
// Kindgerechte Erklärung der Belohnungen. Alle Zahlen kommen aus den Konstanten in rules.js.
// Wird im Overlay (Antippen von Flamme, Schild oder Level; einmalig nach dem Update) und im Reiter „Ich“ gezeigt.
const fmtNum = n => Number(n).toLocaleString("de-DE");
const andList = a => a.length > 1 ? a.slice(0, -1).join(", ") + " und " + a[a.length - 1] : a.join("");
function helpHtml(inOverlay){
  const sec = (key, icon, title, body) => '<section class="helpSec" data-sec="' + key + '"><span class="hIcon" aria-hidden="true">' + icon +
    '</span><div><h3>' + title + "</h3>" + body + "</div></section>";
  const P = POINTS, lv = [2, 3, 4, 5, 6];
  const gaps = Object.keys(INTERVAL_DAYS).sort((a, b) => a - b).map(k => INTERVAL_DAYS[k]);
  return [
    sec("due", "📅", "Was heißt „fällig“?",
      "<p>„Fällig“ heißt: Dieses Wort ist heute wieder dran.</p>" +
      "<p>Jedes Wort wandert durch einen Karteikasten. Weißt du es, kommt es erst nach einer längeren Pause wieder: nach " + andList(gaps) + " Tagen. " +
      "Weißt du es nicht, kommt es schon morgen wieder.</p>" +
      "<p>Erkennen und Schreiben zählen getrennt. Hast du ein Wort oft genug richtig geschrieben, ist es gelernt.</p>" +
      "<p>Gelernte Wörter kommen nach " + CHECK_DAYS[0] + " Tagen einmal zum <b>Langzeit-Check</b> zurück. Weißt du es noch, bleibt es gelernt " +
      "und kommt erst nach " + CHECK_DAYS[1] + " Tagen wieder. Weißt du es nicht mehr, übst du es wieder öfter, bis es richtig sitzt.</p>" +
      "<p>Gibt es für ein Wort mehrere Übersetzungen, reicht beim Schreiben eine davon.</p>" +
      "<p>Übst du ein paar Tage nicht, sammeln sich fällige Wörter an. Das ist nicht schlimm, du holst sie einfach nach.</p>"),
    sec("hard", "💪", "Meine schwierigen Wörter",
      "<p>Hier übst du die Wörter, bei denen du dich am häufigsten vertan hast. Es kommen höchstens " + HARD_ROUND + " auf einmal.</p>" +
      "<p>Kannst du ein Wort schon schreiben, schreibst du es. Sonst wählst du die richtige Antwort aus.</p>" +
      "<p>Das ist nur zum Üben: Deine Stufen ändern sich nicht und es gibt keine Punkte. Hast du ein Wort gelernt, ist es nicht mehr schwierig.</p>"),
    sec("verbs", "🔤", "Unregelmäßige Verben",
      "<p>Bei manchen englischen Verben ändern sich die Formen unregelmäßig: go – went – gone. Zuerst lernst du das Verb wie jedes andere Wort. Sitzt es, kommen die Formen als eigene Übung dran.</p>" +
      "<p>Erst wählst du das richtige Paar aus, später schreibst du beide Formen. Ein Hinweis zeigt dir das Muster, zum Beispiel „i – a – u, wie sing – sang – sung“. Nach jeder Antwort hörst du alle drei Formen.</p>" +
      "<p>In der <b>Muster-Runde</b> übst du alle Verben, die du schon übst, bunt gemischt. Das ist nur zum Üben: Deine Stufen ändern sich nicht und es gibt keine Punkte. Zählt aber für die Tagesaufgabe, wenn sonst nichts zu tun ist.</p>"),
    sec("ahead", "⏩", "Wörter vorziehen",
      "<p>Ist heute nichts fällig und kannst du weder schwierige Wörter noch Hör-Diktat oder Satz-Puzzle üben, erscheint „Wörter vorziehen“. Du übst Wörter, die bald wieder dran wären.</p>" +
      "<p>Das ist nur zum Üben: Deine Stufen und Termine ändern sich nicht und es gibt keine Punkte. Hast du " + FREE_MIN_WORDS + " Wörter geübt, ist die Tagesaufgabe geschafft. Mehr als ein Mal am Tag bringt das nichts extra.</p>"),
    sec("tempo", "⏱️", "Tempo-Runde",
      "<p>Du hast " + TEMPO_SECONDS + " Sekunden Zeit und erkennst so viele Wörter wie möglich. Es kommen nur Wörter dran, die du schon sicher kannst: Ziel ist, sie schneller und ohne Nachdenken zu wissen.</p>" +
      "<p>Nach deiner Antwort geht es sofort weiter, eine falsche Antwort zeigt kurz die richtige. Dein Rekord pro Set wird auf diesem Gerät gemerkt.</p>" +
      "<p>Das ist nur zum Üben: Deine Stufen ändern sich nicht und es gibt keine Punkte. Zählt aber für die Tagesaufgabe, wenn sonst nichts zu tun ist.</p>"),
    sec("match", "🔗", "Paare finden",
      "<p>Links stehen Wörter auf " + (typeof curDeck === "function" && curDeck() ? curDeck().lang_name : "der Fremdsprache") + ", rechts die deutschen Bedeutungen. Tippe erst ein Wort und dann die Bedeutung dazu. Mit den Tasten 1 bis " + MATCH_PAIRS + " (links) und " + (MATCH_PAIRS + 1) + " bis " + (MATCH_PAIRS * 2) + " (rechts) geht es auch.</p>" +
      "<p>Eine Runde hat " + MATCH_BOARDS + " Bretter mit je " + MATCH_PAIRS + " Paaren, mit Wörtern, die du schon kennst. Das ist nur zum Üben: Deine Stufen ändern sich nicht und es gibt keine Punkte. Zählt aber für die Tagesaufgabe, wenn sonst nichts zu tun ist.</p>"),
    sec("story", "📖", "Geschichte lesen",
      "<p>Wenn deine Eltern eine Geschichte freigegeben haben, erscheint „Geschichte lesen“. Tippe auf ein Wort, dann hörst du es und siehst gleich, was es auf Deutsch heißt (kennt die App ein Wort nicht, hörst du es nur). Du kannst dir auch alles vorlesen lassen. Wenn du fertig gelesen hast, zeigt dir die App die deutsche Übersetzung. Das ist nur zum Üben: keine Stufen und keine Punkte, es zählt aber für die Tagesaufgabe, wenn sonst nichts zu tun ist.</p>" +
      "<p>Manche Geschichten haben " + STORY_Q_COUNT + " Fragen zum Text. Du liest zuerst, dann wählst du bei jeder Frage eine von drei Antworten. Der Text bleibt dabei sichtbar, und nach jeder Antwort zeigt dir die App die Stelle im Text. Die deutsche Übersetzung kommt erst nach den Fragen.</p>" +
      "<p>Deine Stufen ändern sich nicht. Für jede richtige Antwort gibt es " + POINTS.story.ok + " Punkte, aber nur beim ersten Mal je Geschichte und für höchstens " + STORY_POINTS_DAY + " Geschichten am Tag. Lesen zählt außerdem für die Tagesaufgabe, wenn sonst nichts zu tun ist.</p>"),
    sec("dict", "🔊", "Hör-Diktat",
      "<p>Du hörst ein Wort und schreibst es auf. Das trainiert Zuhören und Rechtschreibung. Eine Runde hat höchstens " + DICT_ROUND + " Wörter, die du schon kennst.</p>" +
      "<p>Mit „Langsam anhören“ sprechen wir das Wort langsamer. Das Deutsche siehst du erst nach deiner Antwort.</p>" +
      "<p>Deine Stufen ändern sich nicht. Für die ersten " + DICT_POINTS_DAY + " Antworten am Tag gibt es Punkte: " + POINTS.dictate.ok + " für richtig, " + POINTS.dictate.near + " für fast richtig.</p>"),
    sec("puzzle", "🧩", "Satz-Puzzle",
      "<p>Du liest einen Satz auf Deutsch und legst den Satz in der Fremdsprache aus Wortkarten zusammen. Tippe die Karten in der richtigen Reihenfolge an. Tippst du eine gelegte Karte an, geht sie zurück. Eine Runde hat höchstens " + PUZZLE_ROUND + " Sätze.</p>" +
      "<p>Liegt nur eine Karte falsch, heißt das „Fast“. Danach siehst du den Satz und kannst ihn dir anhören.</p>" +
      "<p>Deine Stufen ändern sich nicht. Für die ersten " + PUZZLE_POINTS_DAY + " Sätze am Tag gibt es Punkte: " + POINTS.puzzle.ok + " für richtig, " + POINTS.puzzle.near + " für fast richtig.</p>"),
    sec("path", "🧭", "Dein Lernpfad",
      "<p>Ein Lernpfad führt dich Unit für Unit durch ein Thema. Du musst nichts auswählen: Tippe auf „Heute lernen“.</p>" +
      "<p>Erst wiederholst du, was fällig ist, dann kommen die neuen Wörter für heute. Ein Wort <b>sitzt</b>, wenn du es wiedererkennst und einmal richtig geschrieben hast. Sitzen etwa " + Math.round(PATH_UNLOCK * 100) + " von 100 Wörtern der aktuellen Unit, folgen noch zwei Übungen zu dieser Unit: ein <b>Hör-Diktat</b> und ein <b>Satz-Puzzle</b>. Danach geht die nächste Unit auf. Ist Schreiben im Pfad ausgeschaltet, reicht das Wiedererkennen.</p>" +
      "<p>Die übrigen Wörter sichern die Wiederholungen, während du schon in der nächsten Unit bist.</p>" +
      "<p>Nach dem Satz-Puzzle kommt ein kurzer <b>Unit-Check</b> mit Wörtern dieser und älterer Units, am Ende des Pfads ein <b>Etappen-Check</b>. Du musst sie zu Ende spielen, das Ergebnis sperrt nichts. Was du im Check nicht weißt, kommt morgen wieder dran.</p>" +
      "<p>Hör-Diktat und Satz-Puzzle brauchen mindestens 60 von 100 richtig. Sonst kommt die Runde einmal wieder, danach geht es trotzdem weiter.</p>" +
      "<p>Die Übungen sind zu Ende, wenn du die Runde gespielt hast, auch wenn du dich vertan hast. Geht ein Teil auf deinem Gerät nicht (zum Beispiel ohne Sprachausgabe), überspringt ihn der Pfad.</p>" +
      "<p>Manche Pfade setzen Schwerpunkte. Steht auf der Pfad-Karte zum Beispiel „Hören viel“, gibt es das Hör-Diktat zweimal je Unit, bei „aus“ entfällt es. Das Gleiche gilt für das Satz-Puzzle („Lesen“). „Schreiben“ bestimmt, ob beim Wiederholen mehr getippt oder nur ausgewählt wird.</p>" +
      "<p>Die neuen Wörter pro Tag sind eine Empfehlung. Hast du sie geschafft und magst weiterlernen, tippe auf „Noch mehr lernen“. Das, was du mehr lernst, musst du an den nächsten Tagen nicht mehr lernen.</p>" +
      "<p><b>Tageseinheit:</b> Haben deine Eltern eine Zeit pro Tag eingestellt (5, 10 oder 15 Minuten), heißt der Knopf „Tageseinheit starten“. Dann läuft alles der Reihe nach: zuerst Aufwärmen mit fälligen Wörtern, dann weiteres Wiederholen, neue Wörter, die Geschichte zur Unit (erst schaust du auf den Titel und überlegst, worum es geht, dann hörst du sie, dann liest du sie, und erst nach den Fragen zeigt ein Tipp auf ein Wort, was es heißt; brauchst du die Bedeutungen schon vorher, tippst du auf „Wörter nachschlagen“; alles lässt sich überspringen), die Übung (Diktat, Puzzle oder Check) und zum Schluss „Festigen“: heutige und letzte Wörter noch einmal, ohne dass sich deine Stufen ändern. Was es für deine Unit nicht gibt, überspringt die App. Am Ende siehst du, was gut lief und was noch wackelt. Danach kannst du sagen, ob es zu leicht, passend oder zu schwer war (freiwillig): Bei „zu schwer“ gibt es in der nächsten Einheit zwei neue Wörter weniger, bei „zu leicht“ wird kürzer wiederholt und mehr geübt (aber nur, wenn deine Antworten dazu passen). Das gilt nur für die nächste Einheit. Sagst du dreimal an verschiedenen Tagen dasselbe, kannst du es deinen Eltern melden (Erwachsene bekommen einen Hinweis auf „Lernende“). Du kannst jederzeit aufhören und mit „Tageseinheit fortsetzen“ weitermachen. Nichts geht verloren und nichts zählt doppelt. Punkte, Stufen und die Tagesaufgabe zählen wie bei den einzelnen Runden.</p>" +
      "<p>Daneben kannst du jedes Set ganz normal lernen („Wiederholen“ und „Neue Wörter“ weiter unten). Das zählt für Stufen und Punkte, auch für Wörter aus dem Pfad.</p>" +
      "<p>Gibt es ein Zieldatum, rechnet die App die neuen Wörter pro Tag aus. Übst du mal ein paar Tage nicht, rechnet sie neu und du musst nichts nachholen. " +
      "Machst du viele Fehler, gibt es weniger neue Wörter, bis es besser klappt.</p>"),
    sec("streak", FLAME_SVG, "Flamme und Serie",
      "<p>Die Zahl neben der Flamme zeigt, wie viele Tage hintereinander du deine Tagesaufgabe geschafft hast.</p>" +
      "<p>Hast du sie heute geschafft, leuchtet die Flamme. Bis Mitternacht hast du Zeit.</p>" +
      "<p>Bei " + andList(MILESTONES) + " Tagen am Stück bekommst du ein Abzeichen.</p>"),
    sec("day", "✅", "Tagesaufgabe",
      "<p>Du schaffst sie auf einem von drei Wegen:</p><ul>" +
      "<li>Beantworte " + DAY_MIN_WORDS + " Wörter bei „Heute fällig“ oder „Neue Wörter“. Ist Schreiben fällig, schreibst du " + DAY_MIN_RECALL + " davon.</li>" +
      "<li>Oder erledige alles, was heute fällig ist, und lerne die neuen Wörter für heute.</li>" +
      "<li>Ist gar nichts zu tun: Übe " + FREE_MIN_WORDS + " Wörter bei „Meine schwierigen Wörter“, im „Hör-Diktat“, im „Satz-Puzzle“, bei „Paare finden“, in der „Tempo-Runde“ oder bei „Wörter vorziehen“.</li></ul>" +
      "<p>Dafür gibt es <b>+" + DAY_BONUS + " Bonus</b>. Oben auf der Startseite steht immer, was dir noch fehlt.</p>"),
    sec("joker", JOKER_ICON, "Schilde (Joker)",
      "<p>Ein Schild rettet deine Serie, wenn du mal einen Tag nicht übst. Er wird automatisch eingesetzt.</p>" +
      "<p>Bei jedem neuen Level bekommst du einen Schild, höchstens " + JOKER_MAX + ".</p>" +
      "<p>Ein Joker-Tag hält deine Serie, zählt aber nicht als zusätzlicher Tag. Fehlen mehr Tage, als du Schilde hast, fängt die Serie neu an.</p>"),
    sec("level", "🚀", "Level und Punkte",
      "<p>Für richtige Antworten bei „Heute fällig“ und „Neue Wörter“ bekommst du Punkte (nur beim ersten Versuch):</p><ul>" +
      "<li>Erkennen richtig: <b>" + P.recognize.ok + "</b></li>" +
      "<li>Schreiben richtig: <b>" + P.recall.ok + "</b>, fast richtig: <b>" + P.recall.near + "</b></li></ul>" +
      "<p>Dein Level zählt alle Sprachen zusammen plus deine Tagesboni. Bei jedem neuen Level gibt es einen Schild.</p>" +
      "<p>Bei Level " + andList(LEVEL_BADGES) + " bekommst du ein Abzeichen.</p>" +
      "<p>Außerdem schaltest du mit jedem Level etwas frei: neue Avatare, Farben " + LOOK_ICON.theme + " für die App und Titel " + LOOK_ICON.title +
      ". Aussuchen kannst du sie im Reiter „Ich“ unter „Mein Look“.</p>" +
      '<table class="helpLv"><tr><th>Level</th><th>ab Punkten</th><th>neu</th></tr>' +
      lv.map(n => "<tr><td>" + n + '</td><td class="num">' + fmtNum(levelStart(n)) + "</td><td>" +
        newUnlocks(n - 1, n).map(u => u.kind === "avatar" ? u.icon : LOOK_ICON[u.kind]).join("") + "</td></tr>").join("") + "</table>" +
      '<p class="note">Auf den Set-Karten stehen nur die Wortpunkte, ohne Bonus.</p>'),
    sec("stars", '<span class="stars"><i class="on">★</i></span>', "Sterne pro Unit",
      "<p>Jede Unit kann bis zu 3 Sterne bekommen:</p><ul class=\"helpStars\">" +
      "<li>" + starsHtml(1) + " Du erkennst alle Wörter.</li>" +
      "<li>" + starsHtml(2) + " Du hast alle Wörter ein paar Mal richtig geschrieben.</li>" +
      "<li>" + starsHtml(3) + " Du schreibst alle Wörter sicher: gelernt!</li></ul>" +
      "<p>Kommen neue Wörter dazu oder vergisst du eins, kann ein Stern auch wieder weggehen.</p>"),
    sec("badges", "🏅", "Abzeichen",
      "<p>Abzeichen gibt es für besondere Erfolge, zum Beispiel eine lange Serie, ein hohes Level oder eine Unit mit 3 Sternen. Dazu kommen jede Woche eine neue Challenge und ein Monatsziel. Beide haben drei Stufen: Bronze, Silber und Gold. Je mehr du übst, desto höher kommst du (beim Monatsziel: an 20, 25 oder an jedem Tag des Monats).</p>" +
      "<p>Alle findest du im Reiter „Ich“ unter „Abzeichen“. Graue hast du noch nicht; darunter steht, was du dafür tun musst, und ein Balken zeigt, wie weit du schon bist.</p>" +
      (inOverlay ? '<button class="linkBtn" type="button" id="helpToBadges">Zu meinen Abzeichen</button>' : ""))
  ].join("");
}
let helpOpener = null;
function openHelp(key){
  const o = $("help");
  helpOpener = document.activeElement;
  $("helpBody").innerHTML = helpHtml(true);
  $("helpToBadges").onclick = () => { closeHelp(); S = null; show("profile"); $("badgeBox").scrollIntoView(); };
  o.hidden = false; $("helpBody").scrollTop = 0;
  document.body.classList.add("noScroll");
  const target = key && $("helpBody").querySelector('[data-sec="' + key + '"]');
  if (target) {
    target.classList.add("hl");
    try { target.scrollIntoView({ block: "start" }); } catch (e) { target.scrollIntoView(); }
  }
  $("helpClose").focus({ preventScroll: true });
}
function closeHelp(){
  $("help").hidden = true;
  document.body.classList.remove("noScroll");
  if (helpOpener && helpOpener.focus && document.contains(helpOpener)) helpOpener.focus({ preventScroll: true });
  helpOpener = null;
}
$("helpClose").onclick = closeHelp;
$("helpDone").onclick = closeHelp;
$("help").onclick = e => { if (e.target === $("help")) closeHelp(); };   // Tipp neben das Fenster schließt
document.addEventListener("keydown", e => { if (e.key === "Escape" && !$("help").hidden) closeHelp(); });
for (const id of ["flame", "joker", "levelBox"]) $(id).onclick = () => openHelp($(id).dataset.help);
// Einmalig nach dem Update (bzw. beim allerersten Start) automatisch zeigen, pro Person im Gerät gemerkt.
function maybeShowHelp(){
  const k = "u." + user.id + ".helpseen";
  if (LS.get(k, false) || $("view-practice").hidden) return;
  LS.set(k, true);
  openHelp(null);
}

/* ---------- practice home ---------- */
const conjLoaded = {};   // F162: Sprache -> "loading" | true | "failed"
function renderHome(){
  if (!user) return;
  // F75: Ohne sichtbare Sets (z. B. neues Elternkonto) gibt es nichts zu üben: Weg zur Verwaltung zeigen.
  const empty = emptyHomeKind(user.role, decks.length, vocab.length);
  $("homeMain").hidden = !!empty; $("emptyHome").hidden = !empty;
  if (empty) {
    const parent = empty !== "kid";
    $("emptyTitle").textContent = parent ? "Willkommen im Vokabelheft!" : "Noch kein Set da";
    $("emptyText").textContent = parent ? (empty === "parentNoWords" ? "Dein Set hat noch keine Wörter. Füge sie in der Verwaltung hinzu." : "Hier ist noch nichts zum Üben. Lege zuerst ein Set und Kinder an.") : "Deine Eltern haben dir noch kein Set freigeschaltet.";
    $("emptyAdmin").hidden = !parent;
    return;
  }
  // Beim Start und nach einem Tageswechsel: Lücken in der Serie mit Jokern überbrücken.
  const used = useJokers();
  if (used) setTimeout(() => celebrate(JOKER_ICON, used === 1 ? "Ein Joker hat deine Serie gerettet!" : used + " Joker haben deine Serie gerettet!"), 300);
  applyPath();    // F87: räumt nur eine alte Unit-Auswahl des Pfads weg (bis 0.78)
  renderSets();   // Set-Karten: Überblick über ALLE Units
  renderPath();   // F87: Karte „Dein Pfad“
  renderUnits();  // Unit-Auswahl; alles darunter gilt nur für die gewählten Units
  const all = words(), units = unitsOf(), none = noUnitSelected(units, unitsOff);
  const chosenWords = all.filter(v => unitOn(unitKey(v)));
  // Zahlen der Auswahl. Sind alle Units gewählt, stimmen sie mit der Set-Karte überein: dann ohne Präfix.
  $("statsHead").hidden = units.every(unitOn);
  $("st-due").textContent = dueFor("mixed", null, unitsOff).length;   // Wörter mit mindestens einer fälligen Richtung
  $("st-learning").textContent = chosenWords.filter(w => boxOf(w, "recognize") >= 1 && boxOf(w, "recall") < LEARNED).length;
  $("st-learned").textContent = chosenWords.filter(w => boxOf(w, "recall") >= LEARNED).length;
  $("st-new").textContent = chosenWords.filter(w => boxOf(w, "recognize") === 0).length;
  const L = curDeck().lang_name, NAMES = { recall: "Schreiben", recognize: "Erkennen", mixed: "Gemischt" };
  const SUBS = { recall: "Deutsch → " + L, recognize: L + " → Deutsch", mixed: "beide Richtungen" };
  let anyN = 0; const dueN = {};
  for (const v of DUE_DIRS) {
    const n = dueFor(v, null, unitsOff).length; anyN += n;
    const b = $("due-" + v);
    b.disabled = !n;   // bei leerer Auswahl ist n = 0
    // die zuletzt gewählte Variante ist hervorgehoben
    dueN[v] = n;
    b.title = SUBS[v];
    $("dueN-" + v).textContent = NAMES[v] + " " + n;
    $("dueS-" + v).textContent = SUBS[v];
  }
  // Hauptknopf: die zuletzt gewählte Variante; ist dort nichts fällig, die erste mit Fälligem
  const goDir = dueN[dueDir] ? dueDir : (DUE_DIRS.find(v => dueN[v]) || dueDir);
  for (const v of DUE_DIRS) { const b = $("due-" + v); b.className = "seg" + (v === goDir ? " on" : ""); b.setAttribute("aria-pressed", v === goDir); }
  $("dueGo").dataset.dir = goDir; $("dueGo").disabled = !dueN[goDir];
  $("heroLabel").textContent = "Heute dran · " + curDeck().name;
  $("heroN").textContent = dueN[goDir];
  $("heroUnit").textContent = dueN[goDir] === 1 ? "Wort" : "Wörter";
  // Fälliges in abgewählten Units nicht unbemerkt liegen lassen; Antippen wählt alle Units an.
  const other = dueElsewhere(dueEntries(), unitsOff);
  $("dueOther").hidden = !other;
  $("dueOther").textContent = "+ " + other + " fällig in anderen Units";
  $("dueNote").textContent = none ? "Wähle mindestens eine Unit."
    : !anyN ? (other ? "In den gewählten Units ist alles wiederholt." : "Super, alles wiederholt!")
    : "Höchstens " + DUE_ROUND + " Wörter pro Runde. Wer ein Wort richtig schreibt, hat es auch beim Erkennen geschafft.";
  renderRewards();
  renderWeek();
  renderChallenge();
  const free = wordPool().length;
  // Hör-Diktat (F51): braucht Sprachausgabe und ein paar eingeführte Wörter
  const listenOff = listenPausedNow();
  const dictOk = canSpeak && free >= DICT_MIN_WORDS && !listenOff;
  $("startDict").disabled = !dictOk;
  $("dictNote").textContent = listenOff ? "Hör-Diktat pausiert bis " + listenPauseClock(listenPauseEnds()) + " Uhr. Danach geht es wieder." : !canSpeak ? "Auf diesem Gerät gibt es keine Sprachausgabe."
    : none ? "Wähle mindestens eine Unit."
    : free < DICT_MIN_WORDS ? "Lerne erst " + DICT_MIN_WORDS + " Wörter kennen, dann kannst du hier Wörter hören und aufschreiben."
    : "Hören und aufschreiben · Punkte für die ersten " + DICT_POINTS_DAY + " am Tag";
  // Satz-Puzzle (F91b): nur sichtbar, wenn genug Sätze mit deutscher Übersetzung zu eingeführten Wörtern da sind
  const puzzleN = freePool().filter(puzzleOk).length;
  $("puzzleFree").hidden = none || puzzleN < PUZZLE_MIN_SENTENCES;
  $("startPuzzle").disabled = puzzleN < PUZZLE_MIN_SENTENCES;
  $("puzzleNote").textContent = "Sätze auf " + curDeck().lang_name + " zusammensetzen · Punkte für die ersten " + PUZZLE_POINTS_DAY + " am Tag";
  // Paare finden (F52): braucht ein paar eingeführte Wörter, geht auch ohne Sprachausgabe
  const matchOk = !none && matchBoardsOf(wordPool(), v => boxOf(v, "recall"), () => .5, w => senses(w.de)).length > 0 && free >= MATCH_MIN_WORDS;
  $("matchFree").hidden = !matchOk;
  const nextStory = pickStory(stories, deckId, LS.get("u." + user.id + ".storyseen", {}));   // F97
  $("duelFree").hidden = !(user && user.role === "kid");   // F64: nur Kinder
  $("storyFree").hidden = none || !nextStory;
  const storyItems = storyList(stories, deckId, LS.get("u." + user.id + ".storyseen", {}), LS.get("u." + user.id + ".storyquiz", {}));
  const nQ = storyItems.filter(i => i.hasQ && !i.quizDone).length;
  const chs = storyChaptersNow();   // F166
  if (chs && chs.length) {
    const nx = storyNextChapter(chs), lk = chs.find(i => i.state === "locked" && i.why === "unit");
    $("storyFree").hidden = none;
    const lead = lk ? "Lerne Wörter aus " + unitLabel(String(lk.story.unit)) + " für das nächste Kapitel" : "Alles gelesen · Fortsetzung folgt";
    $("storyNote").textContent = storySeries() + " · " + (nx ? "Kapitel " + nx.n + " wartet" : lead);
  } else
  $("storyNote").textContent = !nextStory ? "" : nQ ? (nQ === 1 ? "Mit 3 Fragen zum Text" : nQ + " Geschichten mit Fragen") + " · Punkte beim ersten Mal" : storyItems.length > 1 ? storyItems.length + " Geschichten · ändert deine Stufen nicht" : "Eine kurze Geschichte aus „" + nextStory.title + "“ · ändert deine Stufen nicht";
  $("matchNote").textContent = "Fremdwörter und Bedeutungen zuordnen · ändert deine Stufen nicht";
  // Tempo-Runde (F96): nur mit Wörtern, die schon sicher sitzen
  const tempoOk = !none && tempoCardsOf(wordPool(), v => boxOf(v, "recognize"), () => .5).length > 0;
  $("tempoFree").hidden = !tempoOk;
  const tbest = user ? LS.get("u." + user.id + ".tempobest." + deckId, 0) : 0;
  $("tempoNote").textContent = TEMPO_SECONDS + " Sekunden: so viele Wörter wie möglich erkennen" + (tbest ? " · Rekord " + tbest : "");
  // Konjugieren (F162): Verben mit Tabelle, deren Grundform schon sitzt; die Tabellen kommen als Datei je Sprache und werden einmal nachgeladen
  const lang = curDeck() && curDeck().lang, haveConj = typeof conjFor === "function" && typeof loadConj === "function" && !!lang;
  if (haveConj && !conjLoaded[lang]) { conjLoaded[lang] = "loading"; Promise.resolve(loadConj(lang)).then(ok => { conjLoaded[lang] = ok ? true : "failed"; if (ok && user) renderHome(); }, () => { conjLoaded[lang] = "failed"; }); }
  const conjDue_ = haveConj && conjLoaded[lang] === true && !none ? conjCardsOf(conjEntries(), () => .5, lang).length : 0;
  const conjAny = haveConj && conjLoaded[lang] === true && !none && words().some(w => conjTensesOf(w, lang).length);
  $("conjFree").hidden = !(conjDue_ || conjAny);
  $("startConj").disabled = !conjDue_;
  $("conjNote").textContent = conjDue_ ? "Verbformen üben" + (conjExampleText(lang) ? ", z. B. " + conjExampleText(lang) : "") : "Heute ist nichts dran. Verben kommen, sobald du die Bedeutung sicher kannst.";
  // Muster-Runde (F158): Verben aus den gewählten Units, deren Formen schon geübt werden
  const patternOk = !none && patternCardsOf(patternEntries(), () => .5).length > 0;
  const patternReady = patternEntries().length, hasVerbs = isEnglish() && vocab.some(isVerb);   // Hinweis nur, wenn es in den Sets Verben mit Formen gibt
  $("patternFree").hidden = none || !(patternOk || hasVerbs);
  $("startPattern").disabled = !patternOk;
  $("patternNote").textContent = patternOk ? "Verben nach Familien gemischt, z. B. sing – sang – sung · ändert deine Stufen nicht"
    : "Die Runde startet, sobald du " + PATTERN_MIN + " Verben mit ihren Formen übst" + (patternReady ? " (schon " + patternReady + ")" : "") + ".";
  // Meine schwierigen Wörter (F08): Wörter mit den meisten Fehlern aus den gewählten Units.
  const hard = hardCount();
  $("startHard").disabled = !hard;
  $("hardNote").textContent = none ? "Wähle mindestens eine Unit."
    : !hard ? "Noch keine. Hier landen Wörter, bei denen du dich vertan hast."
    : (hard === 1 ? "1 Wort mit Fehlern" : hard + " Wörter mit Fehlern") +
      (hard > HARD_ROUND ? ", die " + HARD_ROUND + " schwierigsten" : "") + " · ändert deine Stufen nicht";
  const left = newLeft(), fresh = newPool().length;
  // Ersatzrunde für die Flamme: nur, wenn sonst nichts fällig, nichts Neues da und weder Schwierige Wörter noch Diktat noch Puzzle gehen
  const ahead = aheadCards().length;
  const offer = aheadOffered({ noUnits: none, dueAny: anyN > 0 || (other || 0) > 0, fresh: left > 0 && fresh > 0, hard, dictOk, puzzleOk: puzzleN >= PUZZLE_MIN_SENTENCES, matchOk, tempoOk, pool: ahead });
  $("aheadFree").hidden = !offer;
  $("aheadNote").textContent = "Heute ist nichts fällig. Übe Wörter, die bald dran wären (" + Math.min(ahead, AHEAD_ROUND) + " pro Runde): keine Punkte, aber die Flamme bleibt.";
  $("newSub").textContent = none ? "Wähle mindestens eine Unit" : !fresh ? (all.some(w => boxOf(w, "recognize") === 0) ? "Keine neuen Wörter in den gewählten Units" : "Du kennst schon alle Wörter")
    : !left ? "Für heute geschafft, morgen geht's weiter"
    : left === Infinity ? "Noch " + fresh + (fresh === 1 ? " neues Wort" : " neue Wörter") + " · " + Math.min(fresh, NEW_ROUND) + " pro Runde"
    : "Heute noch " + Math.min(left, fresh) + " von " + newLimit();
  $("startNew").disabled = !left || !fresh;
}
// Unit-Auswahl des aktuellen Sets (gilt für alle Übungen). Gespeichert werden die abgewählten Units.
// Auf- oder zugeklappt: pro Person im Gerät gemerkt (unitsopen); ohne gespeicherten Wert ab 600 px offen.
let unitPickFor = null;
function renderUnits(){
  const all = words(), units = unitsOf();
  if (unitPickFor !== user.id) {
    unitPickFor = user.id;
    const saved = LS.get("u." + user.id + ".unitsopen", null);
    let open = saved;
    if (typeof open !== "boolean") { try { open = window.matchMedia("(min-width: 600px)").matches; } catch (e) { open = false; } }
    $("unitPick").open = open;
  }
  const box = $("unitChips"); box.innerHTML = "";
  const changed = () => { saveUnits(); renderHome(); };
  const allOn = units.every(unitOn);
  const allBox = document.createElement("label"); allBox.className = "check all";
  const allCb = document.createElement("input"); allCb.type = "checkbox"; allCb.id = "unit-alle"; allCb.checked = allOn;
  allCb.onchange = () => { unitsOff = new Set(allCb.checked ? [] : units); changed(); };
  allBox.append(allCb, " Alle Units"); box.append(allBox);
  for (const u of units){
    const inUnit = all.filter(v => unitKey(v) === u);
    const lab = document.createElement("label"); lab.className = "check";
    const cb = document.createElement("input"); cb.type = "checkbox"; cb.id = "unit-" + u; cb.checked = unitOn(u);
    cb.onchange = () => { cb.checked ? unitsOff.delete(u) : unitsOff.add(u); changed(); };
    lab.append(cb, " " + unitLabel(u) + " · " + inUnit.length + " ");
    lab.insertAdjacentHTML("beforeend", starsHtml(starsFor(inUnit)));
    box.append(lab);
  }
  const chosen = units.filter(unitOn), pool = all.filter(v => unitOn(unitKey(v)));
  const names = chosen.map(u => u === "?" ? "Sonstige" : u);   // Zusammenfassung bleibt kurz: nur die Nummern
  $("unitSummary").textContent = !chosen.length ? "Keine Unit gewählt"
    : (allOn ? "Alle Units" : chosen.length > 5 ? chosen.length + " Units" : (chosen.length === 1 ? "Unit " : "Units ") + names.join(", ")) + " · " + pool.length + " Wörter";
  $("unitWarn").hidden = !noUnitSelected(units, unitsOff);
}
// Nur echtes Auf-/Zuklappen durch das Kind speichern (nicht das Setzen beim Start).
$("unitSummary").addEventListener("click", () => setTimeout(() => { if (user) LS.set("u." + user.id + ".unitsopen", $("unitPick").open); }, 0));
$("dueOther").onclick = () => { unitsOff = new Set(); saveUnits(); renderHome(); };

/* ---------- list ---------- */
let listUnit = "";
function dotsHtml(w, dir){
  const lvl = boxOf(w, dir), name = dir === "recall" ? "schreiben" : dir === "forms" ? "Formen" : "erkennen";
  const state = lvl === 0 ? "neu" : lvl >= LEARNED ? "gelernt" + (isDue(w, dir) ? ", Langzeit-Check heute" : "") : "Stufe " + lvl + (isDue(w, dir) ? ", heute fällig" : "");
  return '<span class="dots" title="' + name + ": " + state + '" aria-label="' + name + " Stufe " + lvl + " von " + LEARNED + '">' +
    Array.from({length: LEARNED}, (_,i) => '<i class="' + (i < lvl ? "on" : "") + '"></i>').join("") + "</span>";
}
function renderList(){
  const body = $("listBody"); body.innerHTML = "";
  $("listTitle").textContent = decks.length > 1 ? "Alle Wörter · " + curDeck().name : "Alle Wörter";
  const units = unitsOf();
  if (!units.includes(listUnit)) listUnit = "";
  const sel = $("listUnitSel");
  sel.hidden = units.length < 2;
  sel.innerHTML = '<option value="">Alle Units</option>' + units.map(u => '<option value="' + esc(u) + '">' + esc(unitLabel(u)) + "</option>").join("");
  sel.value = listUnit;
  const closed = new Set(listClosed());
  const shown = units.filter(u => !listUnit || u === listUnit);
  $("listCloseAll").hidden = $("listOpenAll").hidden = !shown.length;
  for (const u of shown){
    const unitWords = words().filter(v => unitKey(v) === u);
    const isClosed = closed.has(u), n = learnedCount(unitWords, boxOf);
    const sec = document.createElement("div"); sec.className = "unit";
    const h = document.createElement("h3");
    const btn = document.createElement("button"); btn.type = "button"; btn.className = "unitToggle";
    const ul = document.createElement("ul"); ul.className = "words"; ul.id = "list-" + u;
    btn.setAttribute("aria-controls", ul.id);
    const paint = c => { btn.setAttribute("aria-expanded", !c); ul.hidden = c; sec.classList.toggle("closed", c); };
    btn.innerHTML = '<span><span class="arrow" aria-hidden="true">▾</span> ' + esc(unitLabel(u)) + " " + starsHtml(starsFor(unitWords)) +
      '</span><span class="muted">' + unitWords.length + (n ? " · " + n + " gelernt" : "") + "</span>";
    btn.onclick = () => { const c = !closed.has(u); c ? closed.add(u) : closed.delete(u); saveListClosed([...closed]); paint(c); };
    h.append(btn); sec.append(h);
    for (const w of unitWords){
      const li = document.createElement("li");
      li.innerHTML = '<span class="en">' + esc(w.en) + "</span><span>" + esc(w.de) +
        (isVerb(w) ? ' <span class="note">· ' + esc(verbPair(w)) + "</span>" : "") +
        (isCloze(w) ? '<div class="note">' + esc(w.cloze) + "</div>" : "") +   // F18: der Satz mit Lücke (die Lösung steht vorn)   // F06: Formen unregelmäßiger Verben
        (w.hint ? ' <span class="note">(' + esc(w.hint) + ")</span>" : "") +
        (w.example ? '<div class="note example">' + esc(w.example) + (w.example_de ? "<br>" + esc(w.example_de) : "") + "</div>" : "") + "</span>" +
        '<span class="levels">' + dotsHtml(w, "recognize") + dotsHtml(w, "recall") + (isVerb(w) && (row(w, "forms") || boxOf(w, "recognize") >= FORMS_FROM) ? dotsHtml(w, "forms") : "") + "</span>";
      if (isVerb(w)) conjAttach(li, curDeck().lang, w.en);   // F161b: Konjugationstabelle aufklappbar
      // F112: in der Wörterliste (alles steht ohnehin da) Wort und Satzwörter antippen zum Anhören
      if (canSpeak) {
        const en = li.querySelector(".en"); en.classList.add("tappable"); en.setAttribute("role", "button"); en.tabIndex = 0;
        en.onclick = () => speak(w.en); en.onkeydown = e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); speak(w.en); } };
        const ex = li.querySelector(".example");
        if (ex) { const first = ex.firstChild; if (first && first.nodeType === 3) { const sp = document.createElement("span"); ex.replaceChild(sp, first); fillExample(sp, w.example, true); } }
      }
      ul.append(li);
    }
    paint(isClosed);
    sec.append(ul); body.append(sec);
  }
}
// F73: zugeklappte Units, pro Person und Set im Gerät gemerkt (Standard: alles offen; weg beim Abmelden, F24).
function listClosed(){
  return user && deckId ? closedUnits(LS.get("u." + user.id + ".listclosed." + deckId, null), unitsOf()) : [];
}
function saveListClosed(a){ if (user && deckId) LS.set("u." + user.id + ".listclosed." + deckId, a); }
function setAllListClosed(c){
  const shown = unitsOf().filter(u => !listUnit || u === listUnit);
  saveListClosed(setAllClosed(listClosed(), shown, c)); renderList();
}
$("listCloseAll").onclick = () => setAllListClosed(true);
$("listOpenAll").onclick = () => setAllListClosed(false);

$("listUnitSel").onchange = e => { listUnit = e.target.value; renderList(); };

/* ---------- profile ---------- */
function renderProfile(){
  $("profileName").textContent = user.display_name || "Mein Profil";
  $("profileUser").textContent = "Benutzername: " + (user.username || "");
  const n = pendingCount();
  $("profileSync").textContent = n ? n + " Ergebnisse werden gespeichert, sobald Internet da ist." : "Dein Lernstand ist gespeichert.";
  $("kontoLink").hidden = !isParentRole(user.role);   // F78: Eltern und Einzelkonten haben ein Passwort, Kinder nur eine PIN
  $("extrasToggle").checked = extrasOn();   // F163
  renderLook();
  renderBadges();
  loadRanking();
  $("helpInline").innerHTML = helpHtml(false);
}

/* ---------- Mein Look (F31) ---------- */
// Avatar, Farbe und Titel aussuchen. Gesperrtes ist grau und sagt, ab welchem Level es kommt.
function renderLook(){
  const lvl = curLevel(), cur = myLook();
  const next = nextUnlock(lvl);
  $("lookNext").textContent = "Mit jedem Level schaltest du etwas frei." + (next ? " Bei Level " + next.level + ": " + unlockText(next.items) + "." : "");
  const fill = (kind, boxId, label) => {
    const box = $(boxId); box.innerHTML = "";
    const items = UNLOCKS.filter(u => u.kind === kind);
    if (kind !== "theme") items.unshift({ kind, id: null, level: 1, name: kind === "avatar" ? "Ohne Avatar" : "Ohne Titel" });
    for (const u of items) {
      const b = document.createElement("button"); b.type = "button";
      const locked = u.level > lvl, on = cur[kind] === u.id;
      b.className = "lookItem " + kind + (locked ? " locked" : "");
      b.id = "look-" + kind + "-" + (u.id || "none");
      b.setAttribute("aria-pressed", on);
      b.disabled = locked;
      if (kind === "theme") b.dataset.theme = u.id;
      const main = kind === "avatar" ? (u.icon ? '<span class="lookIcon" aria-hidden="true">' + u.icon + "</span>" : '<span class="lookIcon none" aria-hidden="true">–</span>')
        : kind === "theme" ? '<span class="swatch" aria-hidden="true"><i></i><i></i><i></i></span>' + esc(u.name) : esc(u.name);
      b.innerHTML = main + (locked ? '<small>🔒 Level ' + u.level + "</small>" : "");
      b.setAttribute("aria-label", u.name + (locked ? ", ab Level " + u.level : ""));
      b.title = u.name + (locked ? " (ab Level " + u.level + ")" : "");
      b.onclick = () => { chooseLook(kind, u.id); renderLook(); };
      box.append(b);
    }
  };
  fill("avatar", "lookAvatar");
  fill("theme", "lookTheme");
  fill("title", "lookTitle");
}
