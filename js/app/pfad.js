// Vokabelheft – Lernpfad (F87a): Pfad der Person laden, Units freischalten, Tagesportion, Karte auf der Startseite.
// Der Pfad steuert nur vorhandene Bausteine: die Unit-Auswahl (unitsOff) und das Tageslimit für neue Wörter.
// Die Regeln stehen in js/shared/rules.js (path*). Braucht vorher: model.js, rewards.js, sync.js, views.js.

let pathData = null;   // { path: Zeile aus learning_paths | null, tpl: Vorlage | null, limit: Schritte laut Tarif | null, payments: Kauf frei }

// Pfad vom Server holen. Fehler (z. B. Migration fehlt noch) lassen den Zwischenspeicher stehen.
async function loadPath(){
  if (!user) return;
  try {
    const r = await sb.from("learning_paths").select("id,template_id,target_date,tempo,status,started_at").eq("profile_id", user.id).neq("status", "ended").maybeSingle();
    if (r.error) throw r.error;
    let tpl = null;
    if (r.data) {
      const t = await sb.from("path_templates").select("id,title,lang,level,goal,steps").eq("id", r.data.template_id).maybeSingle();
      if (t.error) throw t.error;
      tpl = t.data;
    }
    const lim = await sb.rpc("my_path_units");
    const limit = lim.error ? (pathData ? pathData.limit : null) : (lim.data && lim.data.value != null ? lim.data.value : null);
    let payments = false;
    if (isParentRole(user.role)) { const b = await sb.rpc("my_billing"); payments = !b.error && !!(b.data && b.data.enabled); }
    pathData = { path: r.data || null, tpl, limit, payments };
    LS.set("u." + user.id + ".path", pathData);
  } catch (e) {}
}

// Lage des Pfads aus Lernstand und Datum. null = kein (nutzbarer) Pfad.
function pathInfo(){
  if (!user || !pathData || !pathData.path || !pathData.tpl) return null;
  const p = pathData.path, steps = pathSteps(pathData.tpl), limit = pathData.limit, today = isoDay();
  if (!steps.length) return null;
  const stats = steps.map(s => {
    const ws = vocab.filter(v => v.deck === s.deck && unitKey(v) === s.unit);
    return { ...s, ws, total: ws.length, intro: ws.filter(w => boxOf(w, "recognize") >= 1).length, ok: ws.filter(w => boxOf(w, "recognize") >= PATH_UNLOCK_BOX).length };
  });
  const ready = stats.some(s => s.total > 0);   // sonst sind die Sets noch nicht freigeschaltet
  const prog = pathProgress(stats), cap = pathCap(prog.open, limit);
  const blocked = cap < prog.open, usable = limit == null ? steps.length : Math.min(steps.length, Math.max(0, limit));
  const within = stats.slice(0, usable), openSteps = stats.slice(0, cap);
  const curIdx = Math.min(prog.done, Math.max(0, cap - 1)), cur = stats[curIdx];
  // Fehlerquote der aktuellen Unit (alle bisherigen Antworten, beide Richtungen)
  let right = 0, wrong = 0;
  for (const w of cur.ws) for (const dir of ["recognize", "recall"]) { const r = row(w, dir); if (r) { right += r.right_count || 0; wrong += r.wrong_count || 0; } }
  const answers = right + wrong;
  // wie lange nichts mehr geübt wurde
  const last = Object.keys(days).filter(d => (days[d].words || 0) > 0).sort().pop();
  const absentDays = last ? Math.max(0, Math.round((new Date(today + "T12:00:00") - new Date(last + "T12:00:00")) / 86400000)) : 0;
  const openWords = openSteps.flatMap(s => s.ws);
  const due = dueCardsOf(dueEntries(openWords), "mixed").length;
  // noch nicht eingeführte Wörter im freigegebenen Teil, die heute schon eingeführten zählen mit (die Portion bleibt über den Tag gleich)
  const seenToday = new Set(newLog().ids), withinIds = new Set(within.flatMap(s => s.ws.map(w => w.id)));
  const introducedToday = [...seenToday].filter(id => withinIds.has(id)).length;
  const remaining = within.reduce((n, s) => n + s.total - s.intro, 0) + introducedToday;
  const daysLeft = pathDaysLeft(p.target_date, today);
  const perDay = pathPerDay({ remaining, daysLeft, tempo: p.tempo, errRate: answers ? wrong / answers : 0, answers, paused: p.status === "paused", absentDays, due });
  const reach = pathReach(within, daysLeft);
  const decks = [...new Set(steps.map(s => s.deck))];
  return { p, steps, stats, ready, prog, cap, blocked, curIdx, cur, perDay, daysLeft, reach, decks, due, finished: prog.finished, paused: p.status === "paused",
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
// Der Pfad wählt die Units: in jedem Set des Pfads sind nur die freigegebenen Units an.
function applyPath(){
  if (!user) return;
  const info = pathInfo(), ctl = new Set(info && info.ready ? info.decks : []);
  pathRestoreUnits(ctl);
  if (!ctl.size) return;
  const openUnits = new Set(info.stats.slice(0, info.cap).map(s => s.deck + "|" + s.unit));
  for (const d of info.decks) {
    const units = [...new Set(wordsOf(d).map(unitKey))];
    if (!units.length) continue;
    const off = units.filter(u => !openUnits.has(d + "|" + u)), preKey = "u." + user.id + ".unitsoff_pre." + d;
    if (LS.get(preKey, null) == null) LS.set(preKey, pathOffOf(d));   // Auswahl von vor dem Pfad merken (nur einmal)
    if (JSON.stringify(pathOffOf(d).slice().sort()) !== JSON.stringify(off.slice().sort())) pathSetOff(d, off);
  }
}
// Gehört dieses Set zum Pfad (dann bestimmt der Pfad die Units)?
function pathControls(id){ const i = pathInfo(); return !!(i && i.ready && i.decks.includes(id)); }
// Tageslimit für neue Wörter durch den Pfad (Infinity = kein Pfad in diesem Set). Wird in newLimit() mit dem Limit der Eltern verrechnet.
function pathNewLimit(id){
  const i = pathInfo();
  if (!i || !i.ready || !i.decks.includes(id)) return Infinity;
  return i.perDay;
}

function renderPath(){
  const box = $("pathCard"), i = pathInfo();
  box.hidden = !i;
  if (!i) return;
  const parent = isParentRole(user.role);
  const title = pathData.tpl.title;
  let h = '<div class="pathHead"><b>Dein Pfad: ' + esc(title) + "</b>" + (i.paused ? '<span class="dueTag">Pause</span>' : "") + "</div>";
  if (!i.ready) {
    h += '<p class="note">Die Sets für diesen Pfad sind noch nicht für dich freigeschaltet.' + (parent ? "" : " Frag deine Eltern.") + "</p>";
    box.innerHTML = h; return;
  }
  const state = pathCardState({ finished: i.finished, paused: i.paused, blocked: i.blocked });
  const pct = i.total ? Math.round(i.introduced / i.total * 100) : 0;
  h += '<span class="setBar" role="img" aria-label="' + pct + ' Prozent eingeführt"><i style="width:' + pct + '%"></i></span>';
  if (state === "fertig") {
    h += '<p class="note">Geschafft! Du hast alle ' + i.steps.length + " Units dieses Pfads gelernt.</p>";
  } else {
    const c = i.cur, label = unitText(c.unit, unitMetaOf(c.deck));
    h += i.blocked ? '<p class="pathNow">Geschafft: Unit 1 bis ' + i.cap + " von " + i.steps.length + "</p>"
      : '<p class="pathNow">Jetzt: ' + esc(label) + " (Schritt " + (i.curIdx + 1) + " von " + i.steps.length + ")</p>";
    const left = Math.min(newCountFor(c.deck), i.perDay);
    h += '<p class="note">Heute: ' + (i.due ? i.due + (i.due === 1 ? " Wort wiederholen" : " Wörter wiederholen") : "nichts zu wiederholen") +
      (state === "pause" ? ", Pause: keine neuen Wörter" : ", " + (left ? left + (left === 1 ? " neues Wort" : " neue Wörter") : "keine neuen Wörter mehr")) + ".</p>";
    if (!i.due && !left && state !== "pause") h += '<p class="note">Für heute bist du fertig. Morgen geht es weiter!</p>';
    if (i.daysLeft != null) {
      h += '<p class="note">Noch ' + i.daysLeft + (i.daysLeft === 1 ? " Tag" : " Tage") + " bis " + new Date(i.p.target_date + "T12:00:00").toLocaleDateString("de-DE") + ".</p>";
      const warn = pathReachText(i.reach, i.daysLeft);
      if (warn) h += '<p class="feedback no">' + esc(warn) + (parent ? "" : " Sprich mit deinen Eltern.") + "</p>";
    } else if (i.p.target_date) {
      h += '<p class="note">Das Zieldatum ist vorbei. Der Pfad läuft im gewählten Tempo weiter.</p>';
    }
    if (state === "tarif") {
      h += '<p class="feedback info">' + esc(pathBlockedText(parent ? "parent" : "kid", pathData.payments)) + "</p>";
      if (parent && pathData.payments) h += '<a class="btn ghost" href="konto.html" style="text-decoration:none">Tarif ansehen</a>';
    }
    const canStart = i.due > 0 || left > 0;
    h += '<button type="button" class="btn green" id="pathStart"' + (canStart ? "" : " disabled") + ">Heute lernen</button>";
  }
  if (parent) h += '<a class="note" href="admin.html">Pfad einstellen</a>';
  box.innerHTML = h;
  const b = $("pathStart"); if (b) b.onclick = startPathToday;
}

// "Heute lernen": erst wiederholen, was fällig ist, danach die neuen Wörter der Tagesportion.
function startPathToday(){
  const i = pathInfo(); if (!i || !i.ready) return;
  applyPath();
  // Set mit Fälligem zuerst, sonst das Set der aktuellen Unit
  const withDue = i.stats.slice(0, i.cap).find(s => dueCardsOf(dueEntries(s.ws), "mixed").length);
  const target = withDue ? withDue.deck : i.cur.deck;
  if (deckId !== target) selectDeck(target);
  const due = dueFor("mixed", null, unitsOff).length;
  if (due) return start("due", "mixed");
  if (i.perDay && newLeft() && newPool().length) return start("new");
  renderHome();
}
