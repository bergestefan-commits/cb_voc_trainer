// Vokabelheft – Lernpfad (F87a): Pfad der Person laden, Units freischalten, Tagesportion, Karte auf der Startseite.
// Der Pfad ist ein eigener Weg durch das Karteikasten-System: er wählt die Units und empfiehlt eine Tagesportion neuer Wörter.
// Beides ist nur für Pfad-Runden gültig; freies Lernen (eigene Unit-Auswahl, eigenes Limit der Eltern) läuft daneben, Stufen und Punkte sind dieselben.
// Die Regeln stehen in js/shared/rules.js (path*). Braucht vorher: model.js, rewards.js, sync.js, views.js.

let pathData = null;   // { path: Zeile aus learning_paths | null, tpl: Vorlage | null, limit: Schritte laut Tarif | null, payments: Kauf frei,
                       //   parts: false ohne migration-pfad-schritte.sql (dann gibt es nur Wörter), done: { "Set|Unit|diktat" -> Zeitpunkt } }
let pathQueue = {};    // F87c: erledigte Übungsschritte, die noch hochgeladen werden müssen: Schlüssel -> { path_id, deck_id, unit, kind, done_at }
const pathPartKey = (deck, unit, kind) => deck + "|" + unit + "|" + kind;
function savePathQueue(){ if (user) LS.set("u." + user.id + ".pathq", pathQueue); }

// Eine Abfrage mit weniger Spalten wiederholen, solange die Datenbank eine Spalte nicht kennt (Fehler 42703, Migration fehlt noch).
async function pathSelectTry(colSets, build){
  let r = null;
  for (const cols of colSets) { r = await build(cols); if (!(r.error && r.error.code === "42703")) break; }
  return r;
}
// Pfad vom Server holen. Fehler (z. B. Migration fehlt noch) lassen den Zwischenspeicher stehen.
async function loadPath(){
  if (!user) return;
  try {
    const lpCols = "id,template_id,target_date,tempo,status,started_at";
    const r = await pathSelectTry([lpCols + ",review_templates,feedback,feedback_at,feedback_handled_at,feedback_source,skipped", lpCols + ",review_templates,feedback,feedback_at,feedback_handled_at", lpCols + ",review_templates", lpCols], c => sb.from("learning_paths").select(c).eq("profile_id", user.id).neq("status", "ended").maybeSingle());
    if (r.error) throw r.error;
    let tpl = null, next = null, review = [];
    if (r.data) {
      const tc = "id,title,lang,level,goal,steps";
      const t = await pathSelectTry([tc + ",focus,next_id,series_id", tc + ",focus,next_id", tc + ",focus", tc], c => sb.from("path_templates").select(c).eq("id", r.data.template_id).maybeSingle());
      if (t.error) throw t.error;
      tpl = t.data;
      // Aufbauende Pfade: Titel des Folgepfads und die schon geschafften Pfade (ihre Units bleiben in der Wiederholung); Fehler stören nichts
      try {
        if (tpl && tpl.next_id) { const n = await sb.from("path_templates").select("id,title").eq("id", tpl.next_id).maybeSingle(); if (!n.error && n.data) next = n.data; }
        const ids = (r.data.review_templates || []).filter(Boolean);
        if (ids.length) { const rv = await sb.from("path_templates").select("id,title,steps").in("id", ids); if (!rv.error) review = rv.data || []; }
      } catch (e) {}
    }
    // F140: großer Pfad (Serie) mit seinen Etappen; Fehler (Migration fehlt) lassen die Karte wie bisher
    let series = null, stages = [];
    if (r.data && tpl && tpl.series_id) {
      try {
        const sr = await sb.from("path_series").select("id,title").eq("id", tpl.series_id).maybeSingle();
        const st = await sb.from("path_templates").select("id,title,level,steps,stage_no").eq("series_id", tpl.series_id).order("stage_no");
        if (!sr.error && sr.data && !st.error && (st.data || []).length) { series = sr.data; stages = st.data; }
      } catch (e) {}
    }
    // F103: Kette ab diesem Pfad (für den Einstufungstest) und der Test dieses Pfads; fehlt die Migration, wird der Test nicht angeboten
    let chain = [], placement = null, placeOk = false;
    if (r.data && tpl && tpl.next_id) {
      try {
        const ct = await sb.from("path_templates").select("id,title,level,lang,steps,next_id").eq("lang", tpl.lang);
        if (!ct.error) chain = pathChain(tpl.id, ct.data || []).map(t => ({ id: t.id, title: t.title, level: t.level, steps: t.steps }));
        const pl = await sb.from("placements").select("id,path_id,status,suggested_template,result").eq("path_id", r.data.id).maybeSingle();
        if (!pl.error) { placeOk = true; placement = pl.data || null; }
      } catch (e) {}
    }
    const lim = await sb.rpc("my_path_units");
    const limit = lim.error ? (pathData ? pathData.limit : null) : (lim.data && lim.data.value != null ? lim.data.value : null);
    let payments = false;
    if (isParentRole(user.role)) { const b = await sb.rpc("my_billing"); payments = !b.error && !!(b.data && b.data.enabled); }
    // F87c: erledigte Übungsschritte des Pfads; fehlt die Tabelle noch, gibt es nur den Wörter-Teil
    let parts = true; const done = {};
    if (r.data) {
      const pd = await sb.from("path_done").select("deck_id,unit,kind,done_at").eq("path_id", r.data.id);
      if (pd.error) parts = false; else for (const x of pd.data) done[pathPartKey(x.deck_id, x.unit, x.kind)] = x.done_at;
      for (const [k, q] of Object.entries(pathQueue)) { if (q.path_id === r.data.id) done[k] = q.done_at; else delete pathQueue[k]; }
      savePathQueue();
    }
    pathData = { path: r.data || null, tpl, next, review, limit, payments, parts, done, chain, placement, placeOk, series, stages };
    LS.set("u." + user.id + ".path", pathData);
  } catch (e) {}
}

// Aufbauende Pfade: Ist der letzte Schritt geschafft und hat der Pfad einen Folgepfad („Danach weiter mit“), beendet die Datenbank den
// alten Pfad und startet den neuen (advance_path, Tempo und noch gültiges Zieldatum gehen mit, die alten Wörter bleiben in der Wiederholung).
// Läuft nur nach dem Laden vom Server (frische Daten), nur einmal je Pfad und Sitzung und nie bei einem pausierten Pfad.
// Ergebnis true = ein neuer Pfad läuft, der Aufrufer lädt alles neu (neue Sets, neue Wörter).
let pathAdvanceTried = {}, pathAdvanceWhy = {};
async function pathAutoAdvance(){
  const i = pathInfo();
  if (!i || !i.ready || !i.finished || i.paused || !pathData.tpl || !pathData.tpl.next_id) return false;
  const id = i.p.id;
  if (pathAdvanceTried[id]) return false;
  pathAdvanceTried[id] = true;
  try {
    const r = await sb.rpc("advance_path", { p_path: id, p_today: isoDay() });
    if (r.error) throw r.error;
    const x = r.data || {};
    if (!x.advanced) { pathAdvanceWhy[id] = x.reason || ""; return false; }
    LS.set("u." + user.id + ".pathnext", { from: pathData.tpl.title, to: x.title, at: isoDay(), shown: false });
    await loadPath();
    return true;
  } catch (e) { delete pathAdvanceTried[id]; return false; }   // offline oder Migration fehlt: beim nächsten Laden noch einmal
}
// Direkt nach dem Speichern des letzten Schritts: Ist alles beim Server angekommen (nichts wartet mehr) und keine Runde läuft, wechselt der Pfad
// sofort, ohne Neuladen. Ein Flag verhindert doppelte Aufrufe; pathAutoAdvance selbst läuft höchstens einmal je Pfad.
let pathAdvanceBusy = false;
async function pathAdvanceSoon(){
  if (!user || S || pathAdvanceBusy || !navigator.onLine || pendingCount()) return false;
  const i = pathInfo();
  if (!i || !i.ready || !i.finished || i.paused || !pathData.tpl || !pathData.tpl.next_id || pathAdvanceTried[i.p.id]) return false;
  pathAdvanceBusy = true;
  try {
    if (!await pathAutoAdvance()) { if (!S && !$("view-practice").hidden) renderHome(); return false; }
    await refreshFromServer(); checkBadges(); afterLoad(); return true;
  } catch (e) { return false; } finally { pathAdvanceBusy = false; }
}
// Glückwunsch zum geschafften Pfad (einmal als Feier, danach als Hinweis auf der Karte, bis ihn jemand wegklickt oder er alt wird)
function pathNextNote(){
  if (!user) return null;
  const n = LS.get("u." + user.id + ".pathnext", null);
  if (!n || !n.at) return null;
  if (Math.round((new Date(isoDay() + "T12:00:00") - new Date(n.at + "T12:00:00")) / 86400000) > PATH_ADVANCED_DAYS) { LS.del("u." + user.id + ".pathnext"); return null; }
  return n;
}

// Lage des Pfads aus Lernstand und Datum. null = kein (nutzbarer) Pfad.
function pathInfo(){
  if (!user || !pathData || !pathData.path || !pathData.tpl) return null;
  const p = pathData.path, steps = pathSteps(pathData.tpl), limit = pathData.limit, today = isoDay();
  if (!steps.length) return null;
  const done = pathData.done || {}, parts = pathData.parts !== false, focus = pathFocusOf(pathData.tpl);
  // F123: übersprungene Units (nach bestandenem Sprungtest, von den Eltern bestätigt) gelten als geschafft, ihre Wörter bleiben neu:
  // sie kommen nicht in Pfad-Runden (weder neu noch fällig), sind aber im freien Lernen und in der Wörterliste da
  const skippedKeys = new Set((p.skipped || []).map(x => x.deck + "|" + x.unit));
  // F144: Wer die Wörter-Schwelle einer Unit einmal geschafft hat, behält sie (auch wenn später Wörter zurückfallen); je Pfad auf diesem Gerät gemerkt
  const gateKey = "u." + user.id + ".gate." + p.id, gateMem = LS.get(gateKey, {}) || {};
  let gateNew = false;
  const stats = steps.map((s, si) => {
    const ws = vocab.filter(v => v.deck === s.deck && unitKey(v) === s.unit);
    const seen = ws.filter(w => boxOf(w, "recognize") >= 1);
    // F144: erkannt UND einmal richtig geschrieben (ohne Schreiben im Pfad reicht das Erkennen); recog = nur erkannt (Anzeige)
    const writeOn = focus.schreiben > 0;
    const st = { ...s, ws, total: ws.length, intro: seen.length, ok: ws.filter(w => pathWordSits(boxOf(w, "recognize"), boxOf(w, "recall"), writeOn)).length,
      recog: ws.filter(w => boxOf(w, "recognize") >= PATH_UNLOCK_BOX).length };
    // F87c: Diktat braucht Sprachausgabe und genug eingeführte Wörter, Puzzle genug eingeführte Sätze; sonst entfällt der Teil
    st.dictPool = seen.filter(w => !isCloze(w)); st.puzzlePool = seen.filter(puzzleOk);
    // F106: Hören/Lesen "aus" lässt den Teil weg, "viel" verlangt eine zweite Runde
    st.dictRounds = focus.hoeren; st.puzzleRounds = focus.lesen;
    // F113: Solange "Kann gerade nicht hören" läuft, entfällt der Diktat-Teil; danach kommt er wieder (der Pfad hängt nie fest)
    st.dictWanted = parts && !pathIsGrammar(s) && focus.hoeren > 0 && canSpeak && st.dictPool.length >= DICT_MIN_WORDS;
    st.dictNeeded = st.dictWanted && !listenPausedNow();
    st.puzzleNeeded = parts && !pathIsGrammar(s) && focus.lesen > 0 && st.puzzlePool.length >= PUZZLE_MIN_SENTENCES;
    // F145: Unit-Check (fester Schritt nach dem Puzzle, nur zu Ende spielen) und an der letzten Unit der Etappen-Check. Früher geschaffte Units
    // (eine spätere Unit ist schon begonnen) bekommen keinen Pflicht-Check nachträglich.
    const later0 = steps.slice(si + 1).some(x => vocab.some(v => v.deck === x.deck && unitKey(v) === x.unit && boxOf(v, "recognize") >= 1));
    st.checkWords = seen;
    st.checkNeeded = parts && !pathIsGrammar(s) && !later0 && seen.length >= UNIT_CHECK_MIN;
    st.checkDone = !!done[pathPartKey(s.deck, s.unit, "check")];
    st.stageWords = [];
    if (parts && !pathIsGrammar(s) && !later0 && si === steps.length - 1) {
      const keys = new Set(steps.map(x => x.deck + "|" + x.unit));
      st.stageWords = vocab.filter(v => v.deck === s.deck && keys.has(v.deck + "|" + unitKey(v)) && boxOf(v, "recognize") >= 1);
    }
    st.stageCheckNeeded = st.stageWords.length >= STAGE_CHECK_MIN;
    st.stageCheckDone = !!done[pathPartKey(s.deck, s.unit, "scheck")];
    st.dictDone = !!done[pathPartKey(s.deck, s.unit, "dictate")]; st.puzzleDone = !!done[pathPartKey(s.deck, s.unit, "puzzle")];
    st.dictDone2 = !!done[pathPartKey(s.deck, s.unit, "dictate2")]; st.puzzleDone2 = !!done[pathPartKey(s.deck, s.unit, "puzzle2")];
    // Ein Set, das die Person nicht (mehr) sieht, ist keine "leere Unit": der Pfad wartet dort, statt die Unit still zu überspringen
    st.hidden = !decks.some(d => d.id === s.deck);
    st.skipped = skippedKeys.has(s.deck + "|" + s.unit);
    // Übergang F144: Eine Unit, die nach der alten Regel (80 % erkannt) schon weiterführte (Diktat/Puzzle gemacht oder eine spätere Unit begonnen), bleibt geschafft
    const anyLater = steps.slice(si + 1).some(x => vocab.some(v => v.deck === x.deck && unitKey(v) === x.unit && boxOf(v, "recognize") >= 1));
    const legacy = pathRatio({ ok: st.recog, total: st.total }) >= PATH_UNLOCK && (st.dictDone || st.puzzleDone || st.dictDone2 || st.puzzleDone2 || anyLater);
    const gk = s.deck + "|" + s.unit, pass = pathRatio(st) >= PATH_UNLOCK || legacy;
    if (pass && st.total > 0 && !gateMem[gk]) { gateMem[gk] = 1; gateNew = true; }
    st.gateOk = pass || !!gateMem[gk];
    st.stage = st.skipped ? "done" : st.hidden ? "hidden" : pathStage(st);
    return st;
  });
  if (gateNew) LS.set(gateKey, gateMem);
  const ready = stats.some(s => s.total > 0);   // sonst sind die Sets noch nicht freigeschaltet
  const prog = pathProgress(stats), cap = pathCap(prog.open, limit);
  const blocked = cap < prog.open, usable = limit == null ? steps.length : Math.min(steps.length, Math.max(0, limit));
  const within = stats.slice(0, usable).filter(s => !s.skipped), openSteps = stats.slice(0, cap).filter(s => !s.skipped);
  const curIdx = Math.min(prog.done, Math.max(0, cap - 1)), cur = stats[curIdx];
  // Fehlerquote der aktuellen Unit (alle bisherigen Antworten, beide Richtungen)
  let right = 0, wrong = 0;
  for (const w of cur.ws) for (const dir of ["recognize", "recall"]) { const r = row(w, dir); if (r) { right += r.right_count || 0; wrong += r.wrong_count || 0; } }
  const answers = right + wrong;
  // wie lange nichts mehr geübt wurde
  const last = Object.keys(days).filter(d => (days[d].words || 0) > 0).sort().pop();
  const absentDays = last ? Math.max(0, Math.round((new Date(today + "T12:00:00") - new Date(last + "T12:00:00")) / 86400000)) : 0;
  // Aufbauende Pfade: Units geschaffter Vorgänger-Pfade bleiben in der Wiederholung (nie bei neuen Wörtern)
  const mainKeys = new Set(steps.map(s => s.deck + "|" + s.unit)), seenKeys = new Set();
  const reviewStats = ((pathData.review || []).flatMap(t => pathSteps(t))).filter(s => {
    const k = s.deck + "|" + s.unit; if (mainKeys.has(k) || seenKeys.has(k)) return false; seenKeys.add(k); return true;
  }).map(s => ({ ...s, ws: vocab.filter(v => v.deck === s.deck && unitKey(v) === s.unit) })).filter(s => s.ws.length);
  const openWords = [...openSteps, ...reviewStats].flatMap(s => s.ws);
  const due = dueCardsOf(dueEntries(openWords), focus.schreiben === 0 ? "recognize" : "mixed").length;
  // noch nicht eingeführte Wörter im freigegebenen Teil, die heute schon eingeführten zählen mit (die Portion bleibt über den Tag gleich)
  const seenToday = new Set(newLog().ids), withinIds = new Set(within.flatMap(s => s.ws.map(w => w.id)));
  const introducedToday = [...seenToday].filter(id => withinIds.has(id)).length;
  const remaining = within.reduce((n, s) => n + s.total - s.intro, 0) + introducedToday;
  const daysLeft = pathDaysLeft(p.target_date, today);
  // F142: großer Pfad mit Etappen: das Datum gilt für den ganzen Weg. Die Portion rechnet die Wörter der folgenden Etappen (geschätzt) mit,
  // heute einführen lässt sich aber nur, was in der laufenden Etappe liegt.
  let wholeNeeds = null;
  if (pathData.series && daysLeft != null) {
    const smap = pathSeriesMap(pathData.stages, pathData.tpl.id, p.review_templates || [], prog.done, prog.finished);
    const known = within.filter(s => s.total > 0), perUnit = known.length ? known.reduce((n, s) => n + s.total, 0) / known.length : 0;
    if (smap) wholeNeeds = pathSeriesNeeds(smap, remaining - introducedToday, perUnit);
  }
  const wholeRemaining = wholeNeeds ? pathSeriesRemaining(wholeNeeds) + introducedToday : remaining;
  const perDay0 = pathPerDay({ remaining: wholeRemaining, daysLeft, tempo: p.tempo, errRate: answers ? wrong / answers : 0, answers, paused: p.status === "paused", absentDays, due });
  const perDay1 = wholeNeeds ? Math.min(perDay0, remaining) : perDay0;
  const perDay = timeBudgetPerDay(perDay1, dailyMinutes);   // F187: das Zeitbudget deckelt die Portion (nur wenn eingestellt)
  const reach = pathReach(within, daysLeft, pathGateDays(focus.schreiben > 0), timeBudgetPerDayMax(dailyMinutes));
  const seriesReach = wholeNeeds ? pathSeriesReach(wholeNeeds, daysLeft, pathGateDays(focus.schreiben > 0), timeBudgetPerDayMax(dailyMinutes)) : null;
  const pdecks = [...new Set(steps.map(s => s.deck))];   // (nicht "decks": so heißen die sichtbaren Sets in model.js)
  // Die Tagesportion ist eine Empfehlung: recLeft = was von der Empfehlung heute noch offen ist (0 = geschafft, mehr geht trotzdem).
  const recLeft = Math.max(0, perDay - introducedToday);
  const openOff = {};   // pro Set: Units, die der Pfad (noch) nicht freigegeben hat; nur für Pfad-Runden, die eigene Auswahl bleibt unberührt
  for (const d of new Set([...pdecks, ...reviewStats.map(s => s.deck)])) { const open = new Set([...openSteps, ...reviewStats].filter(s => s.deck === d).map(s => s.unit)); openOff[d] = new Set([...new Set(wordsOf(d).map(unitKey))].filter(u => !open.has(u))); }
  // F123: Erkennung „zu leicht / zu schwer“ aus den ersten Antworten (progress.first_ok) und Stoff für einen Sprungtest in den nächsten Units
  const sigUnits = stats.filter(s => !s.skipped && !s.hidden).map(s => ({ key: s.deck + "|" + s.unit, ...pathUnitStats(s.ws.map(w => ({ recognize: row(w, "recognize"), recall: row(w, "recall") }))) }));
  const signal = pathSignal(sigUnits), later = [];
  for (let k = curIdx + 1; k < stats.length; k++) { const x = stats[k]; if (x.deck !== cur.deck || x.skipped || x.hidden) break; later.push({ deck: x.deck, unit: x.unit, fresh: x.ws.filter(w => boxOf(w, "recognize") === 0) }); }
  const jumpOk = !!pathJumpPlan(later, () => 0) && !prog.finished;
  const skippedCount = stats.filter(x => x.skipped).length;
  return { p, steps, stats, reviewStats, signal, later, jumpOk, skippedCount, focus, ready, prog, cap, blocked, curIdx, cur, perDay, recLeft, introducedToday, openOff, openSteps, daysLeft, reach, seriesReach, decks: pdecks, due, finished: prog.finished, paused: p.status === "paused",
    introduced: within.reduce((n, s) => n + s.intro, 0), total: within.reduce((n, s) => n + s.total, 0) };
}

// Unit-Auswahl (abgewählte Units) eines Sets lesen und schreiben; für das aktuelle Set auch im Speicher.
function pathOffOf(id){ return id === deckId ? [...unitsOff] : (LS.get("u." + user.id + ".unitsoff." + id, []) || []); }
function pathSetOff(id, off){
  if (id === deckId) { unitsOff = new Set(off); saveUnits(); }
  else LS.set("u." + user.id + ".unitsoff." + id, off);
}
// Die Auswahl von vor dem Pfad wird pro Gerät gemerkt (unitsoff_pre.<Set>) und zurückgesetzt, sobald der Pfad das Set
// nicht mehr steuert, auch wenn die Eltern ihn auf einem anderen Gerät beendet haben. keep = Sets, die der Pfad noch steuert.
function pathRestoreUnits(keep){
  try {
    const pre = "u." + user.id + ".unitsoff_pre.", ids = [];
    for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k && k.startsWith(LSP + pre)) ids.push(k.slice((LSP + pre).length)); }
    for (const id of ids) {
      if (keep.has(id)) continue;
      const b = LS.get(pre + id, null);
      if (Array.isArray(b)) pathSetOff(id, b);
      LS.del(pre + id);
    }
  } catch (e) {}
}
// Der Pfad ändert die Unit-Auswahl der Person nicht mehr (bis 0.78 schon): Pfad-Runden nehmen die freigegebenen Units
// (pathInfo().openOff), freies Lernen nimmt die eigene Auswahl. Hier wird nur noch eine alte Pfad-Auswahl zurückgesetzt.
function applyPath(){ if (user) pathRestoreUnits(new Set()); }
// Neue Wörter eines Sets, die der Pfad heute anbietet: freigegebene Units in Buchreihenfolge, heute noch nicht eingeführt.
function pathNewPool(id){
  const i = pathInfo(); if (!i || !i.ready || i.paused) return [];
  const seen = new Set(newLog().ids);
  return i.openSteps.filter(s => s.deck === id).flatMap(s => s.ws).filter(w => boxOf(w, "recognize") === 0 && !seen.has(w.id));
}
// Wie viele neue Wörter der Pfad in diesem Set heute noch empfiehlt (für die Tagesaufgabe), mit dem Limit der Eltern als Obergrenze.
function pathNewLeft(id){
  const i = pathInfo(); if (!i || !i.ready) return 0;
  return Math.min(i.recLeft, newLeftOf(newLimit(id), newToday(id)), pathNewPool(id).length);
}
// Gehört dieses Set zum Pfad?
function pathHasDeck(id){ const i = pathInfo(); return !!(i && i.ready && i.decks.includes(id)); }

// F140: Wegleiste (Etappen mit Stand) und Gesamtfortschritt des großen Pfads
function pathSeriesHtml(m){
  const lis = m.stages.map(x => '<li class="stage ' + x.state + '"' + (x.state === "cur" ? ' aria-current="step"' : "") + "><b>" + esc(x.label) + "</b><span>" +
    esc(x.state === "cur" ? "Unit " + Math.min(x.units, x.done + 1) + " von " + x.units : PATH_STAGE_STATE_NAMES[x.state]) + "</span></li>").join("");
  return '<div class="pathSeries" id="pathSeries"><p class="note">' + esc(pathSeriesText(m)) + '</p><ol class="pathStages" aria-label="Etappen">' + lis + "</ol>" +
    '<p class="note" id="pathSeriesTotal">' + esc(pathSeriesTotalText(m)) + "</p></div>";
}
function renderPath(){
  const box = $("pathCard"), i = pathInfo();
  box.hidden = !i;
  if (!i) return;
  const parent = isParentRole(user.role);
  const map = pathData.series ? pathSeriesMap(pathData.stages, pathData.tpl.id, (pathData.path && pathData.path.review_templates) || [], i.prog.done, i.finished) : null;
  const title = map ? pathData.series.title : pathData.tpl.title;
  let h = '<div class="pathHead"><b>Dein Pfad: ' + esc(title) + "</b>" + (i.paused ? '<span class="dueTag">Pause</span>' : "") + "</div>";
  if (map) h += pathSeriesHtml(map);
  if (!i.ready) {
    h += '<p class="note">Die Sets für diesen Pfad sind noch nicht für dich freigeschaltet.' + (parent ? "" : " Frag deine Eltern.") + "</p>";
    box.innerHTML = h; return;
  }
  const state = pathCardState({ finished: i.finished, paused: i.paused, blocked: i.blocked });
  const pct = i.total ? Math.round(i.introduced / i.total * 100) : 0;
  h += '<span class="setBar" role="img" aria-label="' + pct + ' Prozent eingeführt"><i style="width:' + pct + '%"></i></span>';
  const nn = pathNextNote();
  if (nn) h += '<p class="feedback ok" id="pathAdvanced">' + esc(pathAdvancedText(nn.from, nn.to)) + ' <button type="button" class="btn ghost small" id="pathAdvancedOk">Okay</button></p>';
  if (state === "fertig") {
    h += '<p class="note">Geschafft! Du hast alle ' + i.steps.length + " Units dieses Pfads gelernt.</p>";
    const why = pathAdvanceText(pathAdvanceWhy[i.p.id], parent ? "parent" : "kid");
    if (why) h += '<p class="feedback info">' + esc(why) + "</p>";
    else if (pathData.next) h += '<p class="note">Danach geht es mit „' + esc(pathData.next.title) + '“ weiter' + (pathNextHint(navigator.onLine, pendingCount()) === "wait" ? ", sobald du online bist." : ". Der nächste Pfad startet gleich …") + "</p>";
  } else {
    const c = i.cur, label = unitText(c.unit, unitMetaOf(c.deck));
    h += i.blocked ? '<p class="pathNow">Geschafft: Unit 1 bis ' + i.cap + " von " + i.steps.length + "</p>"
      : '<p class="pathNow">Jetzt: ' + esc(label) + " · " + (c.hidden ? "Set nicht freigeschaltet" : PATH_STAGE_NAMES[c.stage === "done" ? "words" : c.stage]) + " (Schritt " + (i.curIdx + 1) + " von " + i.steps.length + ")</p>";
    // F102: Grammatik-Schritt: kurze Erklärung der Eltern bzw. des Betreibers, dazu der Hinweis, dass hier Formen geübt werden
    // F186: Situation und Kann-Sätze der Unit als Ziel („Darum geht es“), nicht als Erreichtes; ohne Angaben bleibt die Karte wie bisher
    if (!i.blocked && !c.hidden && (c.titel || c.situation || (c.kann && c.kann.length))) h += pathGoalHtml(c);
    if (!i.blocked && !c.hidden && c.stage === "words" && c.total) h += pathMissingHtml(c, i.focus.schreiben > 0);
    if (!i.blocked && pathIsGrammar(c)) h += '<div class="pathExplain"><b>Grammatik</b>' + (c.erklaerung ? "<p>" + esc(c.erklaerung).replace(/\n/g, "<br>") + "</p>" : "") + "</div>";
    if (!pathFocusIsNormal(i.focus)) h += '<p class="note">Schwerpunkte: ' + esc(pathFocusText(i.focus)) + "</p>";
    if (!i.blocked && c.hidden) h += '<p class="feedback no">Das Set für diese Unit ist für ' + (parent ? "diese Person" : "dich") + " nicht freigeschaltet. " + (parent ? "Prüfe die Sets in der Verwaltung." : "Frag deine Eltern.") + "</p>";
    const part = !i.blocked && !i.paused && pathStageKind(c.stage) ? c.stage : null;
    if (listenPausedNow() && c.dictWanted && !c.dictDone) h += '<p class="note">Hör-Diktat pausiert bis ' + listenPauseClock(listenPauseEnds()) + " Uhr. Danach kommt es wieder dran.</p>";
    if (part) h += '<p class="note">' + pathPartNote(part) + " Danach geht es mit der nächsten Unit weiter.</p>";
    // Die Tagesportion ist eine Empfehlung: ist sie geschafft, geht "Noch mehr lernen" trotzdem (Obergrenze: Limit der Eltern und freigegebene Units)
    const pool = pathNewPool(c.deck).length, parentLeft = newLeftOf(newLimit(c.deck), newToday(c.deck));
    const left = Math.min(i.recLeft, parentLeft, pool), more = state !== "pause" && i.perDay > 0 && !left ? Math.min(parentLeft, pool) : 0;
    h += '<p class="note">Heute: ' + (i.due ? i.due + (i.due === 1 ? " Wort wiederholen" : " Wörter wiederholen") : "nichts zu wiederholen") +
      (state === "pause" ? ", Pause: keine neuen Wörter" : ", " + (left ? left + (left === 1 ? " neues Wort" : " neue Wörter") + " empfohlen" : "empfohlene neue Wörter geschafft")) + ".</p>";
    if (!i.due && !left && !part && !c.hidden && state !== "pause") h += '<p class="note">Du hast dein Ziel für heute erreicht. ' + (more ? "Wenn du magst, lernst du einfach weiter." : "Morgen geht es weiter!") + "</p>";
    if (i.daysLeft != null) {
      h += '<p class="note">Noch ' + i.daysLeft + (i.daysLeft === 1 ? " Tag" : " Tage") + " bis " + new Date(i.p.target_date + "T12:00:00").toLocaleDateString("de-DE") + (i.seriesReach ? " für den ganzen Weg" : "") + ".</p>";
      const warn = i.seriesReach ? pathSeriesReachText(i.seriesReach, i.daysLeft) : pathReachText(i.reach, i.daysLeft);
      if (warn) h += '<p class="feedback no">' + esc(warn) + (parent ? "" : " Sprich mit deinen Eltern.") + "</p>";
    } else if (i.p.target_date) {
      h += '<p class="note">Das Zieldatum ist vorbei. Der Pfad läuft im gewählten Tempo weiter.</p>';
    }
    if (state === "tarif") {
      h += '<p class="feedback info">' + esc(pathBlockedText(parent ? "parent" : "kid", pathData.payments)) + "</p>";
      if (parent && pathData.payments) h += '<a class="btn ghost" href="konto.html" style="text-decoration:none">Tarif ansehen</a>';
    }
    // F188: Tageseinheit (nur mit eingestelltem Zeitbudget): fester Ablauf Aufwärmen, Hauptteil, Abschluss
    const uMode = unitMode(i), uRun = uMode ? unitRun(i) : null, uNext = uMode ? dayUnitNext(unitCtx(i, uRun || unitFreshRun(i))) : null, uDone = unitRun(i) && unitRun(i).closed;
    if (uMode) h += '<p class="note">Tageseinheit · ' + timeBudgetText(dailyMinutes) + ": erst wiederholen, dann Neues und Üben. Am Ende siehst du, was gut lief." +
      (uRun && Object.keys(uRun.done).length ? " Schon geschafft: " + DAY_UNIT_STEPS.filter(k => uRun.done[k] && uRun.res[k]).map(k => DAY_UNIT_NAMES[k]).join(", ") + "." : "") + "</p>";
    else if (uDone) h += '<p class="note">Die Tageseinheit ist für heute geschafft.</p>';
    if (uMode) { const fr = uRun || unitFreshRun(i); if (fr.feel) h += '<p class="note">' + esc(dayFeelNote(fr.feel)) + "</p>"; }   // F190
    const canStart = uMode ? uNext.step !== "closing" : i.due > 0 || left > 0 || more > 0 || !!part;
    h += '<button type="button" class="btn green" id="pathStart"' + (canStart ? "" : " disabled") + ">" +
      (uMode ? (uRun ? "Tageseinheit fortsetzen" : "Tageseinheit starten")
        : !i.due && part ? pathPartButton(part) : !i.due && !left && more ? "Noch mehr lernen" : "Heute lernen") + "</button>";
  }
  // F122: „Zu leicht oder zu schwer?“ (nicht bei geschafftem oder pausiertem Pfad; nach einer Entscheidung der Eltern erst nach 7 Tagen wieder)
  if (state === "lern" && !i.blocked) {
    h += placementCardHtml(i, parent);
    const fs = pathFeedbackState(i.p, isoDay());
    if (fs === "pending") h += '<p class="note" id="pathFeelNote">' + (i.p.feedback_source === "auto" || i.p.feedback_source === "test" ? (parent ? "Die App schlägt dir vor, den Pfad anzupassen. Das siehst du bei „Lernende“." : "Deine Eltern schauen, ob der Pfad gut zu dir passt.")
      : "Du hast gemeldet: „" + esc(PATH_FEEDBACK_NAMES[i.p.feedback] || "") + "“. " + (parent ? "Vorschläge dazu findest du bei „Lernende“." : "Deine Eltern schauen sich das an.")) + "</p>";
    else if (fs === "open" && i.p.feedback !== undefined) {
      // F123: läuft es sehr gut, wird erst ein Sprungtest angeboten (nie eine Änderung ohne Test), außer er wurde gerade abgelehnt oder gemacht
      const offer = i.signal && i.signal.kind === "easy" && i.jumpOk && pathData.limit == null && !i.paused && !pathJumpSnoozed();
      if (offer) h += '<div class="feedback info" id="pathJumpBox">Du kommst richtig gut voran! Willst du testen, ob du ein Stück überspringen kannst? Der Test hat bis zu ' + PATH_JUMP_SIZE + " Wörter aus den nächsten Units, gibt keine Punkte und ändert nichts an deinen Stufen." +
        ' <div class="row"><button type="button" class="btn small" id="pathJump">Sprungtest starten</button><button type="button" class="btn ghost small" id="pathJumpLater">Später</button></div></div>';
      h += '<div class="row" id="pathFeelRow"><button type="button" class="btn ghost small" id="pathFeel">Zu leicht oder zu schwer?</button></div><p class="note" id="pathFeelMsg" role="status"></p>';
    }
  }
  if (i.skippedCount && state !== "fertig") h += '<p class="note" id="pathSkippedNote">Übersprungen: ' + i.skippedCount + (i.skippedCount === 1 ? " Unit" : " Units") + ". Die Wörter darin bleiben neu und sind im freien Lernen da.</p>";
  if (parent) h += '<a class="note" href="admin.html">Pfad einstellen</a>';
  box.innerHTML = h;
  const fb = $("pathFeel"); if (fb) fb.onclick = pathFeelAsk;
  const jb = $("pathJump"); if (jb) jb.onclick = startJump;
  const pb = $("placeStart"); if (pb) pb.onclick = startPlacement;
  const pt = $("placeTake"); if (pt) pt.onclick = () => placementDecide(true);
  const pk = $("placeKeep"); if (pk) pk.onclick = () => placementDecide(false);
  const jl = $("pathJumpLater"); if (jl) jl.onclick = () => { pathJumpSnooze(); renderPath(); };
  pathReportAuto(i);
  const b = $("pathStart"); if (b) b.onclick = startPathToday;
  const ok = $("pathAdvancedOk"); if (ok) ok.onclick = () => { LS.del("u." + user.id + ".pathnext"); renderPath(); };
  // Feier beim ersten Zeigen
  if (nn && !nn.shown) { LS.set("u." + user.id + ".pathnext", { ...nn, shown: true }); setTimeout(() => celebrate(starsHtml(3), "Pfad geschafft!", "Weiter mit „" + nn.to + "“"), 300); }
}

// F143: Wie viele Wörter der aktuellen Unit sitzen, wie viele fehlen, und welche (aufklappbar, mit Tag der nächsten Wiederholung)
function pathMissingHtml(c, writeOn){
  const today = dayNum(Date.now()), m = pathMissing(c.ws.map(w => ({ label: w.en, rec: row(w, "recognize"), recall: row(w, "recall") })), writeOn, today);
  const next = c.dictNeeded ? { bis: "zum Hör-Diktat", mit: "dem Hör-Diktat" } : c.puzzleNeeded ? { bis: "zum Satz-Puzzle", mit: "dem Satz-Puzzle" } : { bis: "zur nächsten Unit", mit: "der nächsten Unit" };
  let h = '<p class="note" id="pathSit">' + esc(pathSitText(m, next)) + ".</p>";
  if (m.missing.length) {
    h += '<details class="pathMissing"><summary>Welche fehlen noch? (' + m.missing.length + ")</summary><ul>" +
      m.missing.map(x => "<li><b>" + esc(x.label) + "</b> · " + PATH_NEED_TEXT[x.need] + (x.day != null ? ", wieder dran " + pathDayText(x.day, today) : "") + "</li>").join("") + "</ul>" +
      '<p class="note">„Sitzt“ heißt: ' + (writeOn ? "du erkennst das Wort und hast es einmal richtig geschrieben." : "du erkennst das Wort sicher wieder.") + "</p></details>";
  }
  return h;
}
// F123: „zu schwer“ aus den ersten Antworten: die App meldet es den Eltern (nur ein Vorschlag), höchstens einmal am Tag und Pfad versucht,
// und nie während eine Meldung wartet oder die Ruhezeit läuft (das prüft auch die Datenbank).
async function pathReportAuto(i){
  if (!user || !i || !i.ready || i.paused || !i.signal || i.signal.kind !== "hard" || i.p.feedback === undefined) return;
  if (pathFeedbackState(i.p, isoDay()) !== "open") return;
  const k = "u." + user.id + ".sigtry", mark = isoDay() + "|" + i.p.id;
  if (LS.get(k, "") === mark) return;
  LS.set(k, mark);
  try {
    const r = await sb.rpc("report_path_signal", { p_path: i.p.id, p_feedback: "hard", p_source: "auto", p_info: { rate: i.signal.rate, weight: i.signal.weight, units: i.signal.units } });
    if (r.error) throw r.error;
    if (r.data && r.data.ok) { pathData.path = { ...pathData.path, feedback: "hard", feedback_at: new Date().toISOString(), feedback_source: "auto" }; LS.set("u." + user.id + ".path", pathData); renderPath(); }
  } catch (e) { LS.del(k); }   // offline oder Migration fehlt: beim nächsten Mal noch einmal
}
// Sprungtest abgelehnt oder gemacht: PATH_JUMP_PAUSE_DAYS Tage nicht wieder anbieten (nur auf diesem Gerät gemerkt)
const pathJumpSnoozed = () => !!user && LS.get("u." + user.id + ".jumpsnooze", "") > isoDay();
function pathJumpSnooze(){ if (user) LS.set("u." + user.id + ".jumpsnooze", pathAddDays(isoDay(), PATH_JUMP_PAUSE_DAYS)); }
function startJump(){
  const i = pathInfo(); if (!i || !i.jumpOk) return;
  const plan = pathJumpPlan(i.later, Math.random); if (!plan) return;
  if (deckId !== plan.units[0].deck) selectDeck(plan.units[0].deck);
  start("jump", null, { deck: plan.units[0].deck, words: plan.words, units: plan.units, jump: true });
}
// Ergebnis des Sprungtests: bestanden wird den Eltern gemeldet (Vorschlag: Units überspringen), sonst passiert nichts. Danach Ruhe.
async function finishJump(){
  const ok = S.results.filter(r => r.res === "ok").length, n = S.results.length, passed = pathJumpPassed(ok, n), units = S.path.units;
  $("score").textContent = ok + " / " + n;
  $("resultTitle").textContent = passed ? "Sprungtest geschafft!" : "Das war noch zu viel auf einmal";
  $("resultRewards").innerHTML = ""; $("again").hidden = true;
  const set = t => { $("resultList").textContent = t; };
  set(passed ? "Du kennst schon viel aus den nächsten Units. Wir schicken deinen Eltern den Vorschlag, sie zu überspringen." : "Kein Problem, bleib bei deinem Pfad. Die Wörter lernst du Schritt für Schritt.");
  S = null; show("result");
  const i = pathInfo();
  if (!passed) { pathJumpSnooze(); return; }
  try {
    const r = await sb.rpc("report_path_signal", { p_path: i.p.id, p_feedback: "easy", p_source: "test", p_info: { ok, total: n, units } });
    if (r.error) throw r.error;
    pathJumpSnooze();
    if (r.data && r.data.ok) { pathData.path = { ...pathData.path, feedback: "easy", feedback_at: new Date().toISOString(), feedback_source: "test" }; LS.set("u." + user.id + ".path", pathData); }
    else set("Du hast den Test geschafft! Deine Eltern haben aber gerade schon etwas zum Pfad vor sich. Frag sie, ob du ein Stück überspringen darfst.");
  } catch (e) { set("Du hast den Test geschafft, aber das Ergebnis konnte nicht gesendet werden. Versuch den Test später noch einmal mit Internet."); }
}

// F122: Die Person meldet „zu leicht“ oder „zu schwer“. Es ändert sich nichts am Pfad; die Eltern entscheiden (Seite „Lernende“).
function pathFeelAsk(){
  const row = $("pathFeelRow"); if (!row) return;
  row.innerHTML = "";
  const add = (label, fn, cls) => { const b = document.createElement("button"); b.type = "button"; b.className = "btn " + (cls || "ghost") + " small"; b.textContent = label; b.onclick = fn; row.append(b); };
  add("Zu leicht", () => pathSendFeedback("easy")); add("Zu schwer", () => pathSendFeedback("hard")); add("Abbrechen", () => renderPath());
}
async function pathSendFeedback(v){
  const i = pathInfo(), msg = $("pathFeelMsg"); if (!i) return;
  const say = t => { if (msg) msg.textContent = t; };
  try {
    const r = await sb.rpc("set_path_feedback", { p_path: i.p.id, p_feedback: v });
    if (r.error) throw r.error;
    const x = r.data || {};
    if (x.ok) { pathData.path = { ...pathData.path, feedback: v, feedback_at: new Date().toISOString() }; LS.set("u." + user.id + ".path", pathData); renderPath(); return; }
    if (x.reason === "pending") { await loadPath(); renderPath(); return; }
    say(x.reason === "cooldown" ? "Danke, das habt ihr gerade erst besprochen. Melde dich in ein paar Tagen noch einmal." : "Das geht bei diesem Pfad nicht.");
  } catch (e) { say("Das geht nur mit Internet. Versuch es gleich noch einmal."); }
}

// "Heute lernen": erst wiederholen, was fällig ist, danach die neuen Wörter der Tagesportion.
function startPathToday(){
  const i = pathInfo(); if (!i || !i.ready) return;
  if (unitMode(i)) return unitContinue();   // F188: mit Zeitbudget läuft die Tageseinheit
  applyPath();
  // Set mit Fälligem zuerst, sonst das Set der aktuellen Unit
  const variants = pathDueVariants(i.focus);   // F106: Schreiben aus/normal/viel
  const withDue = [...i.stats.slice(0, i.cap), ...i.reviewStats].find(s => variants.some(v => dueCardsOf(dueEntries(s.ws), v).length));
  const target = withDue ? withDue.deck : i.cur.deck;
  if (deckId !== target) selectDeck(target);
  // Pfad-Runden nehmen die freigegebenen Units des Pfads, nicht die eigene Auswahl
  const pr = { deck: target, off: i.openOff[target], newPath: true };
  for (const v of variants) if (dueFor(v, null, pr.off).length) return start("due", v, pr);
  return startPathRest(i, target, pr);
}
// Nach dem Fälligen: Übungsteil der Unit, danach neue Wörter (gemeinsam für „Heute lernen“ und die Tageseinheit)
function startPathRest(i, target, pr){
  // F87c: erst der Übungsteil der aktuellen Unit (Hör-Diktat, dann Satz-Puzzle), danach neue Wörter
  const cur = i.stats[i.curIdx];
  if (!i.paused && !i.blocked && pathStageKind(cur.stage) === "check") return startPathCheck(i, cur);
  if (!i.paused && !i.blocked && pathStageKind(cur.stage)) {
    const kind = pathStageKind(cur.stage), pool = kind === "dictate" ? cur.dictPool : cur.puzzlePool;
    return start(kind, null, { deck: cur.deck, unit: cur.unit, kind, part: cur.stage, pool, pathId: i.p.id });
  }
  // erst die Empfehlung, danach auf Wunsch beliebig viel mehr (Obergrenze: Limit der Eltern, freigegebene Units)
  if (!i.paused && i.perDay && newLeft() && pathNewPool(target).length) return start("new", null, { ...pr, max: i.recLeft > 0 ? i.recLeft : Infinity });
  renderHome();
}

// Übungsschritt (Diktat oder Puzzle) einer Unit ist zu Ende gespielt: merken und hochladen (offline-fähig wie die Abzeichen).
function pathMarkDone(ctx){
  if (!user || !pathData || !pathData.path || pathData.path.id !== ctx.pathId) return;
  const part = ctx.part || ctx.kind, k = pathPartKey(ctx.deck, ctx.unit, part), now = new Date().toISOString();
  pathData.done = { ...(pathData.done || {}), [k]: now };
  pathQueue[k] = { path_id: ctx.pathId, deck_id: ctx.deck, unit: ctx.unit, kind: part, done_at: now };
  LS.set("u." + user.id + ".path", pathData); savePathQueue();
  updateSync(); scheduleFlush();
}
// F145: Diktat/Puzzle zählt nur bei genug richtigen Antworten; sonst kommt die Runde einmal wieder, danach geht es trotzdem weiter
function pathPartFinished(ctx, results){
  if (!user || !pathData || !pathData.path || pathData.path.id !== ctx.pathId) return;
  const ok = results.filter(r => r.res === "ok").length, near = results.filter(r => r.res === "near").length;
  const fk = "u." + user.id + ".partfail." + ctx.pathId + "|" + pathPartKey(ctx.deck, ctx.unit, ctx.part || ctx.kind), tries = LS.get(fk, 0) || 0;
  if (!pathPartPassed(ok, near, results.length) && tries < PATH_PART_RETRIES) {
    LS.set(fk, tries + 1);
    $("resultList").innerHTML += "<br><b>Das war noch wackelig.</b> Die Runde kommt noch einmal dran.";
    return;
  }
  LS.del(fk);
  pathMarkDone(ctx);
}
async function pushPathDone(){
  const keys = Object.keys(pathQueue); if (!keys.length || !user) return;
  const sent = { ...pathQueue };
  try {
    const { error } = await sb.from("path_done").upsert(keys.map(k => sent[k]), { onConflict: "path_id,deck_id,unit,kind", ignoreDuplicates: true });
    if (!error) { for (const k of keys) if (pathQueue[k] === sent[k]) delete pathQueue[k]; savePathQueue(); }
  } catch (e) {}
}

// ---------- F103: Einstufungstest ----------
// Vor dem ersten Üben: je Niveau der Pfadkette ein Block mit neuen Wörtern (Erkennen), Zweiteilung (placementNextIdx in rules.js).
// Ergebnis = Vorschlag für den Einstiegspfad. Es wird nichts gespeichert außer dem Ergebnis (report_placement); Erwachsene entscheiden selbst,
// bei Kindern die Eltern auf „Lernende“. Der Test prüft nur den Wortschatz.
// Niveaus der Kette mit den noch neuen Wörtern (nur aus dem Set der ersten Unit, damit die Auswahlantworten aus demselben Set kommen)
function placementLevels(){
  const chain = pathData && pathData.chain || [];
  const deck = chain.length && pathSteps(chain[0]).length ? pathSteps(chain[0])[0].deck : null;
  const levels = chain.map((t, idx) => ({
    idx, id: t.id, name: t.level || t.title,
    units: pathSteps(t).filter(s => s.deck === deck).map(s => ({ deck: s.deck, unit: s.unit, fresh: vocab.filter(v => v.deck === s.deck && unitKey(v) === s.unit && boxOf(v, "recognize") === 0 && !row(v, "recall")) }))
  }));
  const testable = levels.filter(l => placementPlan(l.units, () => 0)).map(l => l.idx);
  return { deck, levels, testable };
}
// Nur bei einem frischen Pfad (noch kein Wort geübt), ohne Tarifgrenze, einmal je Pfadstart, mit mindestens zwei testbaren Niveaus
function placementCanOffer(i){
  if (!i || !pathData || !pathData.placeOk || pathData.placement || (pathData.chain || []).length < 2 || pathData.limit != null || i.paused || i.finished || i.blocked) return false;
  if (!i.stats.every(s => s.intro === 0 && s.ok === 0)) return false;
  return placementLevels().testable.length >= 2;
}
function placementCardHtml(i, parent){
  const pl = pathData && pathData.placement;
  if (pl && pl.status === "open") {
    const t = ((pathData.chain || []).find(c => c.id === pl.suggested_template) || {}).title || "";
    if (!parent) return '<p class="note" id="placeNote">Dein Einstufungstest ist angekommen. Deine Eltern entscheiden, ob du bei „' + esc(t) + '“ startest.</p>';
    return '<div class="feedback info" id="placeBox">' + esc(placementOpenText()) + ' <div class="row"><button type="button" class="btn small" id="placeTake">Bei „' + esc(t) + '“ starten</button><button type="button" class="btn ghost small" id="placeKeep">Beim Anfang bleiben</button></div><p class="note" id="placeMsg" role="status"></p></div>';
  }
  if (!placementCanOffer(i)) return "";
  return '<div class="feedback info" id="placeOffer">Wo steigst du ein? Mit dem Einstufungstest (etwa 4 Minuten) finden wir heraus, welcher Pfad zu deinem Wortschatz passt. Er gibt keine Punkte und ändert nichts an deinen Stufen. ' + esc(PLACEMENT_NOTE) + ' <div class="row"><button type="button" class="btn small" id="placeStart">Einstufungstest starten</button></div></div>';
}
// Text zum gespeicherten Ergebnis (offener Vorschlag)
function placementOpenText(){
  const pl = pathData.placement, chain = pathData.chain || [], blocks = (((pl || {}).result || {}).blocks || []).map(b => ({ idx: chain.findIndex(c => c.id === b.template), ok: b.ok, total: b.total })).filter(b => b.idx >= 0);
  return placementText(chain.length, placementOutcome(chain.length, blocks), chain.map(c => c.level || c.title)) + " " + PLACEMENT_NOTE;
}
function startPlacement(){
  const i = pathInfo(); if (!i || !placementCanOffer(i)) return;
  const pl = placementLevels(), idx = placementNextIdx(pl.levels.length, pl.testable, []); if (idx == null) return;
  const words = placementPlan(pl.levels[idx].units, Math.random); if (!words) return;
  if (deckId !== pl.deck) selectDeck(pl.deck);
  start("placement", null, { deck: pl.deck, words, placement: { levels: pl.levels, testable: pl.testable, blocks: [], idx, pathId: i.p.id } });
}
// Ein Block ist zu Ende: nächstes Niveau testen oder das Ergebnis zeigen
function placementBlockDone(){
  const P = S.path.placement, ok = S.results.filter(r => r.res === "ok").length, n = S.results.length;
  P.blocks.push({ idx: P.idx, ok, total: n });
  const next = placementNextIdx(P.levels.length, P.testable, P.blocks);
  const words = next != null ? placementPlan(P.levels[next].units, Math.random) : null;
  if (words) {
    P.idx = next; S.path.words = words;
    S.round = pickRound("placement", null, S.path); S.i = 0; S.results = []; S.answered = false;
    return renderCard();
  }
  return finishPlacement();
}
async function finishPlacement(){
  const P = S.path.placement, n = P.levels.length, out = placementOutcome(n, P.blocks), names = P.levels.map(l => l.name);
  const ok = P.blocks.reduce((a, b) => a + b.ok, 0), tot = P.blocks.reduce((a, b) => a + b.total, 0), parent = isParentRole(user.role);
  $("score").textContent = ok + " / " + tot;
  $("resultTitle").textContent = "Einstufungstest fertig"; $("resultRewards").innerHTML = ""; $("again").hidden = true;
  const set = t => { $("resultList").textContent = t; };
  const text = placementText(n, out, names) + " " + PLACEMENT_NOTE;
  set(text);
  S = null; show("result");
  try {
    const r = await sb.rpc("report_placement", { p_path: P.pathId, p_result: { blocks: P.blocks.map(b => ({ template: P.levels[b.idx].id, ok: b.ok, total: b.total })) } });
    if (r.error) throw r.error;
    const d = r.data || {};
    if (!d.ok) { set(d.reason === "already" ? "Für diesen Pfad gab es schon einen Einstufungstest." : text); return; }
    pathData.placement = { id: d.id, path_id: P.pathId, status: d.status, suggested_template: d.suggested, result: { blocks: P.blocks.map(b => ({ template: P.levels[b.idx].id, ok: b.ok, total: b.total })) } };
    LS.set("u." + user.id + ".path", pathData);
    if (d.status === "same") set(text + " Du bleibst bei deinem Pfad.");
    else if (!parent) set(text + " Wir schicken deinen Eltern den Vorschlag. Bis sie entscheiden, kannst du ganz normal weiterlernen.");
    else { set(text); $("resultRewards").innerHTML = '<div class="row"><button type="button" class="btn small" id="placeTakeR">Bei „' + esc((pathData.chain.find(c => c.id === d.suggested) || {}).title || "") + '“ starten</button><button type="button" class="btn ghost small" id="placeKeepR">Beim Anfang bleiben</button></div>'; $("placeTakeR").onclick = () => placementDecide(true); $("placeKeepR").onclick = () => placementDecide(false); }
  } catch (e) { set(text + " Das Ergebnis konnte nicht gesendet werden. Mach den Test später noch einmal mit Internet."); }
}
// Erwachsene übernehmen den Vorschlag oder lassen den Pfad so
async function placementDecide(take){
  const pl = pathData && pathData.placement, msg = $("placeMsg"), say = t => { if (msg) msg.textContent = t; };
  if (!pl) return;
  try {
    const r = await sb.rpc("decide_placement", { p_id: pl.id, p_take: take, p_today: isoDay() });
    if (r.error) throw r.error;
    const d = r.data || {};
    if (!d.ok) { say(d.reason === "plan_limit" ? "Der Tarif schaltet diesen Pfad nicht ganz frei." : "Das hat nicht geklappt."); if (d.reason === "stale" || d.reason === "not_open") { await loadPath(); show("practice"); renderHome(); } return; }
    if (take) { await loadPath(); await refreshFromServer(); checkBadges(); afterLoad(); }
    else { pathData.placement = { ...pl, status: "declined" }; LS.set("u." + user.id + ".path", pathData); }
    show("practice"); renderHome();
  } catch (e) { say("Das ging gerade nicht. Versuch es mit Internet noch einmal."); }
}

// ---------- F145: Unit-Check und Etappen-Check ----------
// Feste Schritte im Pfad: nach dem Puzzle der Unit der Unit-Check, an der letzten Unit des Pfads danach der Etappen-Check. Es genügt, den Check zu Ende zu spielen,
// das Ergebnis sperrt nichts. Richtige Antworten ändern nichts, falsche werfen das Wort auf Stufe 1 zurück (kommt morgen wieder dran).
const pathPartNote = part => part === "dictate" || part === "dictate2" ? "Du hörst Wörter dieser Unit und schreibst sie auf."
  : part === "scheck" ? "Du zeigst, was aus der ganzen Etappe sitzt. Das Ergebnis sperrt nichts."
  : part === "check" ? "Kurzer Check mit Wörtern dieser und früherer Units (etwa 2 Minuten). Das Ergebnis sperrt nichts."
  : "Du legst Sätze dieser Unit aus Wortkarten zusammen.";
const pathPartButton = part => part === "dictate" || part === "dictate2" ? "Hör-Diktat starten" : part === "scheck" ? "Etappen-Check starten" : part === "check" ? "Unit-Check starten" : "Satz-Puzzle starten";
// Karten: beim Schreiben (im Pfad nicht aus) wechseln Erkennen und Schreiben ab, Schreiben nur bei freigeschaltetem Abrufen
function checkCards(words, writeOn){
  return words.map((w, k) => ({ w, dir: writeOn && recallOpen(w) && k % 2 === 1 ? "recall" : "recognize" }));
}
function startPathCheck(i, cur){
  const writeOn = i.focus.schreiben > 0, stage = cur.stage === "scheck";
  let words;
  if (stage) words = stageCheckPick(cur.stageWords, Math.random);
  else {
    const idx = i.stats.indexOf(cur);
    const older = [...i.stats.slice(0, idx).filter(s => !s.skipped && !s.hidden && s.deck === cur.deck), ...i.reviewStats.filter(s => s.deck === cur.deck)].flatMap(s => s.ws.filter(w => boxOf(w, "recognize") >= 1));
    words = unitCheckPick(cur.checkWords, older, Math.random);
  }
  if (!words) return renderHome();
  if (deckId !== cur.deck) selectDeck(cur.deck);
  start("check", null, { deck: cur.deck, unit: cur.unit, kind: "check", part: cur.stage, pathId: i.p.id, cards: checkCards(words, writeOn), check: stage ? "stage" : "unit" });
}
// Ergebnis eines Checks. Unter der Schwelle (Etappe) gibt es eine Auffrischrunde mit den verfehlten Wörtern.
function finishCheck(){
  const P = S.path, ok = S.results.filter(r => r.res === "ok").length, n = S.results.length, miss = S.results.filter(r => r.res !== "ok");
  const stage = P.check === "stage", refresh = P.check === "refresh", pass = stage ? stageCheckPassed(ok, n) : true;
  if (P.pathId) pathMarkDone(P);   // F145: Check ist zu Ende gespielt (gespeichert wie Diktat und Puzzle)
  if (S.dayStep) unitStepDone(S.dayStep, S.results, P);   // F188
  $("score").textContent = ok + " / " + n;
  $("resultTitle").textContent = refresh ? "Gut gemacht!" : !miss.length ? "Alles sitzt!" : stage ? (pass ? "Die Etappe sitzt gut!" : "Ein paar Wörter wackeln noch") : "Fast alles sitzt";
  $("resultRewards").innerHTML = "";
  const list = miss.map(r => "<b>" + esc(r.w.en) + "</b> (" + esc(r.w.de) + ")").join(", ");
  $("resultList").innerHTML = refresh ? "Jetzt hast du diese Wörter noch einmal geübt. Sie kommen trotzdem morgen wieder dran, damit sie wirklich bleiben."
    : miss.length ? "Diese Wörter kommen ab morgen wieder dran: " + list + "." + (stage && !pass ? "<br>Du kannst sie gleich noch einmal üben." : "")
    : "Keine Fehler. Der Check hat nichts verändert.";
  const again = stage && !pass && miss.length;
  const deck = P.deck, cards = miss.map(r => ({ w: r.w, dir: r.dir })), dayStep = S.dayStep;
  S = null;
  $("again").hidden = !again; $("again").textContent = "Auffrischrunde";
  resultAgain = again ? () => start("check", null, { deck, cards, check: "refresh", refresh: true }) : null;
  if (dayStep && !again) { $("again").hidden = false; $("again").textContent = unitNextLabel(); resultAgain = unitContinue; }   // F188
  flush(); show("result");
}

// F186: Kasten „Darum geht es“ für die aktuelle Unit: Titel, Situation und Kann-Sätze des Pfad-Schritts (alle freiwillig).
function pathGoalHtml(c){
  let h = '<div class="pathGoal"><b>Darum geht es' + (c.titel ? ": " + esc(c.titel) : "") + "</b>";
  if (c.situation) h += "<p>" + esc(c.situation) + "</p>";
  if (c.kann && c.kann.length) h += '<p class="note">Am Ende willst du das können:</p><ul>' + c.kann.map(k => "<li>" + esc(k) + "</li>").join("") + "</ul>";
  return h + "</div>";
}

// ---------- F188: Tageseinheit ----------
// Mit eingestelltem Zeitbudget (F187) ersetzt die Tageseinheit „Heute lernen“: Aufwärmen (fällige Wörter), Hauptteil (mehr Fälliges, neue Wörter,
// Geschichte mit Fragen, Diktat/Puzzle/Check der Unit) und Abschluss mit Zusammenfassung. Jede Runde ist eine der bekannten Runden und zählt wie
// sonst (Punkte, Stufen, Tagesaufgabe, Antwortverlauf). Gemerkt wird je Tag nur, welche Schritte fertig sind (u.<uid>.dayunit); wer abbricht,
// macht mit „Tageseinheit fortsetzen“ weiter, beantwortete Karten sind nicht mehr fällig und zählen so nicht doppelt.
let unitStoryId = null, unitStoryRes = null;   // Geschichte, die gerade als Schritt der Tageseinheit läuft
const unitLSKey = () => "u." + user.id + ".dayunit";
const feelLSKey = () => "u." + user.id + ".dayfeel", feelHistKey = () => "u." + user.id + ".dayfeelhist";   // F190: nur auf dem Gerät
function unitRun(i){ const r = user ? LS.get(unitLSKey(), null) : null; return r && r.day === isoDay() && r.pathId === i.p.id ? r : null; }
function unitSave(r){
  if (!user) return;
  LS.set(unitLSKey(), r);
  if (r.feel) { const p = LS.get(feelLSKey(), null); if (p && p.day !== r.day) LS.set(feelLSKey(), { ...p, feel: null }); }   // F190: gebraucht, wirkt nicht noch einmal
}
function unitMode(i){
  if (!user || !timeBudgetOk(Number(dailyMinutes)) || !i || !i.ready || i.finished || i.paused || i.blocked || i.cur.hidden) return false;
  const r = unitRun(i); return !(r && r.closed);
}
// Wie viele neue Wörter Pfad und Limit der Eltern heute noch erlauben (wie „left“ auf der Pfad-Karte)
function unitNewLeft(i){ const c = i.cur; return i.paused ? 0 : Math.min(i.recLeft, newLeftOf(newLimit(c.deck), newToday(c.deck)), pathNewPool(c.deck).length); }
function unitFreshRun(i){
  const left = unitNewLeft(i);
  let plan = dayUnitPlanOf({ minutes: dailyMinutes, due: i.due, newLeft: left, newAvail: left });
  const feel = dayFeelPending(LS.get(feelLSKey(), null), i.p.id, isoDay());   // F190: gestrige Rückmeldung wirkt genau einmal
  if (feel && feel !== "fit") plan = dayFeelPlan(plan, feel);
  return { day: isoDay(), pathId: i.p.id, plan, feel: feel && feel !== "fit" ? feel : null, done: {}, res: {}, warm: { asked: 0, wrong: 0 }, closed: false };
}
// Geschichte zur aktuellen Unit, die noch nicht gelesen ist (bei Kapitel-Reihen nur ein offenes Kapitel)
function unitStoryFor(i){
  const c = i.cur, seen = LS.get("u." + user.id + ".storyseen", {}), quiz = storyQuizDone(), d = decks.find(x => x.id === c.deck);
  if (!d) return null;
  if (storySeriesClean(d.story_series)) {
    const chs = storyChapters(stories, c.deck, seen, quiz, { meta: unitMetaOf(c.deck), off: new Set(i.openOff[c.deck] || []), begun: u => { const ws = wordsOf(c.deck).filter(w => unitKey(w) === u); return !ws.length || ws.some(w => boxOf(w, "recognize") >= 1); } });
    const it = (chs || []).find(x => x.state === "open" && String(x.story.unit) === c.unit);
    return it ? it.story : null;
  }
  const it = storyList(stories, c.deck, seen, quiz).find(x => String(x.story.unit) === c.unit && !x.read && !x.quizDone);
  return it ? it.story : null;
}
function unitCtx(i, run){
  const c = i.cur;
  return { done: run.done, plan: run.plan, dueNow: i.due, warm: run.warm, newAllowed: unitNewLeft(i),
    storyOk: !c.hidden && !!unitStoryFor(i), partOk: !i.paused && !i.blocked && !!pathStageKind(c.stage), drillN: unitDrillCards(i, run).length };
}
// Festigen: so viele Karten, wie die geplante Übungszeit noch hergibt (ohne Übungsteil der Unit), aus heute eingeführten und letzten Wörtern
function unitDrillCards(i, run){
  const c = i.cur, left = (run.plan.practiceCards || 0) - ((run.res.part && run.res.part.n) || 0);
  if (left < DAY_UNIT_DRILL_MIN || i.paused || c.hidden) return [];
  const today = new Set(newLog().ids), ws = i.stats.slice(0, i.cap).filter(s => s.deck === c.deck && !s.skipped && !s.hidden).flatMap(s => s.ws);
  const entries = ws.filter(w => boxOf(w, "recognize") >= 1).map(w => { const r = row(w, "recognize"); return { w, today: today.has(w.id), last: r && r.last_seen ? new Date(r.last_seen).getTime() : 0, recall: i.focus.schreiben > 0 && recallOpen(w) }; });
  return drillCardsOf(entries, left, Math.random);
}
// Startet den nächsten Schritt; false, wenn er keine Karten hat (dann wird er übersprungen)
function unitRunStep(i, nx, run){
  const c = i.cur;
  if (nx.step === "story") {
    const st = unitStoryFor(i); if (!st) return false;
    if (deckId !== c.deck) selectDeck(c.deck);
    unitStoryId = st.id; unitStoryRes = null; openStory(st); return true;
  }
  applyPath();
  const before = S;
  if (nx.step === "warm" || nx.step === "backlog") {
    const variants = pathDueVariants(i.focus);
    const withDue = [...i.stats.slice(0, i.cap), ...i.reviewStats].find(s => variants.some(v => dueCardsOf(dueEntries(s.ws), v).length));
    const target = withDue ? withDue.deck : c.deck;
    if (deckId !== target) selectDeck(target);
    const pr = { deck: target, off: i.openOff[target], newPath: true, limit: nx.n };
    for (const v of variants) if (dueFor(v, null, pr.off).length) { start("due", v, pr); break; }
  } else if (nx.step === "new") {
    if (deckId !== c.deck) selectDeck(c.deck);
    start("new", null, { deck: c.deck, off: i.openOff[c.deck], newPath: true, max: nx.n });
  } else if (nx.step === "drill") {
    const cards = unitDrillCards(i, run);
    if (deckId !== c.deck) selectDeck(c.deck);
    start("check", null, { deck: c.deck, cards, check: "refresh", refresh: true });
  } else if (nx.step === "part") {
    const k = pathStageKind(c.stage);
    if (k === "check") startPathCheck(i, c);
    else start(k, null, { deck: c.deck, unit: c.unit, kind: k, part: c.stage, pool: k === "dictate" ? c.dictPool : c.puzzlePool, pathId: i.p.id });
  }
  if (S && S !== before) { S.dayStep = nx.step; return true; }
  return false;
}
// Weiter mit dem nächsten Schritt (Knopf auf der Pfad-Karte und auf jeder Ergebnisseite der Tageseinheit)
function unitContinue(){
  const i = pathInfo(); if (!i || !i.ready) return show("practice");
  const run = unitRun(i) || unitFreshRun(i);
  for (let g = 0; g < 8; g++) {
    const nx = dayUnitNext(unitCtx(i, run));
    if (nx.step === "closing") return unitClose(i, run);
    if (unitRunStep(i, nx, run)) { unitSave(run); return; }
    run.done[nx.step] = true;   // nichts zu tun: Schritt überspringen
  }
  unitClose(i, run);
}
// Ergebnis eines Schritts merken (S = die beendete Runde)
function unitStepDone(step, results, path){
  const r = user ? LS.get(unitLSKey(), null) : null; if (!r || r.day !== isoDay()) return;
  r.done[step] = true; r.res[step] = dayUnitResult(results);
  if (step === "part" && path) r.res[step].label = path.kind === "dictate" ? "Hör-Diktat" : path.kind === "puzzle" ? "Satz-Puzzle" : "Check";
  if (step === "warm") r.warm = { asked: r.res.warm.n, wrong: r.res.warm.n - r.res.warm.ok };
  unitSave(r);
}
function unitStoryDone(res){
  const r = user ? LS.get(unitLSKey(), null) : null;
  if (r && r.day === isoDay()) { r.done.story = true; r.res.story = res; unitSave(r); }
  unitContinue();
}
// Text für den Weiter-Knopf auf der Ergebnisseite
function unitNextLabel(){
  const i = pathInfo(); if (!i || !i.ready) return "Weiter";
  const nx = dayUnitNext(unitCtx(i, unitRun(i) || unitFreshRun(i)));
  return nx.step === "closing" ? "Zum Abschluss" : "Weiter: " + DAY_UNIT_NAMES[nx.step];
}
function unitClose(i, run){
  run.closed = true; unitSave(run);
  const sm = dayUnitSummary(run.res, i.introducedToday);
  let ok = 0, n = 0;
  for (const k of Object.keys(run.res)) if (k !== "new" && run.res[k].n) { ok += run.res[k].ok; n += run.res[k].n; }
  $("score").textContent = n ? ok + " / " + n : "–";
  $("resultTitle").textContent = sm.any ? "Tageseinheit geschafft!" : "Heute war nichts mehr zu tun.";
  let h = sm.good.map(t => "✓ " + esc(t)).join("<br>");
  if (sm.shaky.length) h += (h ? "<br>" : "") + "Das wackelt noch: " + sm.shaky.map(esc).join(", ");
  if (sm.words.length) h += "<br>Diese Wörter kommen bald wieder dran: " + sm.words.map(w => "<b>" + esc(w.en) + "</b> (" + esc(w.de) + ")").join(", ") + ".";
  const dueLeft = (pathInfo() || {}).due || 0;   // neue Wörter erst, wenn die alten sitzen: bleibt Fälliges, sagt der Abschluss das
  $("resultList").innerHTML = (h || "Du hast alles erledigt.") + (dueLeft ? "<br>Es sind noch " + dueLeft + (dueLeft === 1 ? " Wort" : " Wörter") + " fällig. Neue Wörter gibt es erst, wenn die alten sitzen." : "") + "<br>Morgen geht es weiter.";
  const st = streak();
  $("resultRewards").innerHTML = st ? '<span class="pill flamePill">' + FLAME_SVG + st + (st === 1 ? " Tag" : " Tage") + " Serie</span>" : "";
  $("again").hidden = true; resultAgain = null;
  let q = { n: 0, ok: 0 }; for (const k of Object.keys(run.res)) if (k !== "new" && run.res[k].n) { q.n += run.res[k].n; q.ok += run.res[k].ok; }
  run.quote = q; unitSave(run);
  paintDayFeel(i, run);
  flush(); show("result");
}

// ---------- F190: „Zu leicht / passt / zu schwer“ am Ende der Tageseinheit ----------
// Freiwillig. Die Antworten der Einheit bleiben die eigentliche Rückmeldung (Abschluss oben); die Auswahl ändert nur die nächste Einheit ein wenig
// (Regeln: dayFeelEffect/dayFeelPlan in rules.js). Gespeichert wird nur auf dem Gerät. Dreimal dasselbe bietet die Meldung an den Pfad an (F122).
function paintDayFeel(i, run){
  const box = $("dayFeel"); if (!box) return;
  box.hidden = false; box.innerHTML = "";
  const say = (t, cls) => { const p = document.createElement("p"); p.className = cls || "note"; p.textContent = t; box.append(p); return p; };
  const offer = () => {
    const rep = dayFeelRepeat(LS.get(feelHistKey(), []));
    if (!rep) return;
    if (user && isParentRole(user.role)) {   // Erwachsene entscheiden selbst: kein Melden, stattdessen der Weg zu Zeit und Tempo
      say("Das sagst du jetzt schon zum dritten Mal: " + PATH_FEEDBACK_NAMES[rep] + ". " + (rep === "hard" ? "Stell auf der Seite „Lernende“ eine kürzere Zeit pro Tag oder ein ruhigeres Tempo ein." : "Stell auf der Seite „Lernende“ eine längere Zeit pro Tag oder ein schnelleres Tempo ein."));
      const a = document.createElement("a"); a.className = "btn ghost small"; a.href = "admin.html"; a.textContent = "Zu „Lernende“"; a.style.textDecoration = "none"; box.append(a);
      return;
    }
    say("Das sagst du jetzt schon zum dritten Mal: " + PATH_FEEDBACK_NAMES[rep] + ". Soll dein Pfad angepasst werden?");
    const b = document.createElement("button"); b.type = "button"; b.className = "btn ghost small"; b.textContent = "Meinen Eltern melden";
    const out = document.createElement("p"); out.className = "note";
    b.onclick = async () => {
      b.disabled = true;
      try {
        const r = await sb.rpc("set_path_feedback", { p_path: i.p.id, p_feedback: rep });
        if (r.error) throw r.error;
        const x = r.data || {};
        out.textContent = x.ok || x.reason === "pending" ? "Gemeldet. Dort wird entschieden, ob der Pfad angepasst wird." : x.reason === "cooldown" ? "Das habt ihr gerade erst besprochen. Versuch es in ein paar Tagen noch einmal." : "Das geht bei diesem Pfad nicht.";
        if (x.ok) { LS.set(feelHistKey(), []); if (pathData && pathData.path) { pathData.path = { ...pathData.path, feedback: rep, feedback_at: new Date().toISOString() }; LS.set("u." + user.id + ".path", pathData); } }
      } catch (e) { b.disabled = false; out.textContent = "Das geht nur mit Internet. Versuch es gleich noch einmal."; }
    };
    box.append(b, out);
  };
  if (run.feelGiven) { say(dayFeelEffect(run.feelGiven, run.quote).text); offer(); return; }
  say("Wie war die Tageseinheit für dich? (freiwillig)");
  const row = document.createElement("div"); row.className = "row";
  for (const f of DAY_FEELS) {
    const b = document.createElement("button"); b.type = "button"; b.className = "btn ghost small"; b.textContent = DAY_FEEL_NAMES[f];
    b.onclick = () => {
      const ef = dayFeelEffect(f, run.quote);
      run.feelGiven = f; unitSave(run);
      LS.set(feelHistKey(), dayFeelAdd(LS.get(feelHistKey(), []), run.day, f));
      LS.set(feelLSKey(), { day: run.day, feel: ef.applies ? f : null, path: run.pathId });
      paintDayFeel(i, run);
    };
    row.append(b);
  }
  box.append(row);
}
