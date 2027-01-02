// Vokabelheft – Seite "Lernende" (admin.html, F69): Personen des Kontos als Karten, Kind anlegen, PIN, Sets zuweisen.
// Braucht vorher: js/shared/parent.js und js/admin/common.js.

function deckLoadError(msg){ kidMsg("Sets konnten nicht geladen werden: " + msg); }
const STAGE_NAMES = ["neu", "Stufe 1", "Stufe 2", "Stufe 3", "Stufe 4", "Stufe 5", "gelernt"];
// Ein Balken mit Legende pro Richtung (Erkennen, Schreiben).
function stageBar(title, counts){
  const total = counts.reduce((a, b) => a + b, 0);
  const label = title + ": " + counts.map((n, i) => STAGE_NAMES[i] + ": " + n).join(", ");
  return '<div class="note">' + esc(title) + '</div><div class="stages" role="img" aria-label="' + esc(label) + '">' +
    counts.map((n, i) => n ? '<i class="s' + i + '" style="width:' + (n / total * 100) + '%" title="' + esc(STAGE_NAMES[i] + ": " + n) + '"></i>' : "").join("") + "</div>" +
    '<div class="legend">' + counts.map((n, i) => '<span><i class="s' + i + '"></i>' + (i === 0 ? "neu" : i === 6 ? "gelernt" : i) + " <b>" + n + "</b></span>").join("") + "</div>";
}
function stageBlock(byDir){
  const div = document.createElement("div"); div.className = "personStages";
  if (!byDir.recognize.reduce((a, b) => a + b, 0)) { div.innerHTML = '<span class="muted">kein Set</span>'; return div; }
  div.innerHTML = stageBar("Erkennen", byDir.recognize) + stageBar("Schreiben", byDir.recall);
  return div;
}
// Pro Person in der Liste: "In Ranglisten: …" (nur Gruppen, in denen die Person selbst Mitglied ist).
function paintPersonGroups(){
  for (const el of document.querySelectorAll("[data-grp-for]")) {
    const id = el.dataset.grpFor;
    const names = groups.filter(g => (members.get(g.id) || []).some(m => m.profile_id === id)).map(g => g.name);
    el.textContent = ""; if (!hasGroups) continue;
    const a = document.createElement("a"); a.href = "ranglisten.html"; a.textContent = names.length ? "In Ranglisten: " + names.join(", ") : "In keiner Rangliste"; el.append(a);
  }
}
// F187: Zeitbudget je Person (5, 10, 15 Minuten; leer = nicht eingestellt, die App verhält sich wie früher). Gespeichert über set_daily_minutes().
let dailyMap = null;   // Person -> Minuten oder null; null insgesamt = Migration fehlt
function dailyMinutesSel(uid, say){
  const s = document.createElement("select"); s.id = "dailyMin-" + uid;
  s.add(new Option("nicht festgelegt", ""));
  for (const m of TIME_BUDGETS) s.add(new Option(timeBudgetText(m), String(m)));
  s.value = timeBudgetOk(dailyMap.get(uid)) ? String(dailyMap.get(uid)) : "";
  s.onchange = async () => {
    const v = s.value ? Number(s.value) : null;
    const { error } = await sb.rpc("set_daily_minutes", { p_profile: uid, p_minutes: v });
    if (error) { say("Konnte nicht speichern: " + error.message); s.value = timeBudgetOk(dailyMap.get(uid)) ? String(dailyMap.get(uid)) : ""; return; }
    dailyMap.set(uid, v); say(v ? "Zeit pro Tag gespeichert. Die neuen Wörter pro Tag richten sich danach." : "Zeit pro Tag nicht mehr festgelegt.");
  };
  return s;
}
// Übersicht aller Lernenden: zuerst die Kinder, darunter abgesetzt die Erwachsenen (Eltern).
// Alle Karten werden mit derselben Funktion gebaut (personCard), also mit denselben Regeln.
// Quelle ist profiles (Eltern lesen die Personen des eigenen Kontos).
async function loadKids(){
  const body = $("kidsList");
  // F146a: Schalter für den Antwortverlauf; fehlt die Migration (Fehler 42703), entfällt der Block
  let logCols = true, res = await sb.from("profiles").select("id,username,display_name,role,log_answers").eq("account_id", me.account_id).order("display_name");
  if (res.error && res.error.code === "42703") { logCols = false; res = await sb.from("profiles").select("id,username,display_name,role").eq("account_id", me.account_id).order("display_name"); }
  const { data: people, error } = res;
  // F187: Zeitbudget je Person; fehlt die Migration (Fehler 42703), entfällt die Zeile
  dailyMap = null;
  if (!error) { try { const r = await sb.from("profiles").select("id,daily_minutes").eq("account_id", me.account_id); if (!r.error) dailyMap = new Map(r.data.map(x => [x.id, x.daily_minutes])); } catch (e) {} }
  let logConfirmed = false;
  if (logCols && !error) {
    try { const r = await sb.from("profiles").select("consent_version").eq("id", me.id).maybeSingle(); logConfirmed = !!(r.data && r.data.consent_version && r.data.consent_version >= ANSWER_LOG_FROM); } catch (e) {}
    paintLogConsent(logConfirmed);
  } else paintLogConsent(true);
  if (error) { body.innerHTML = '<p class="muted">Konnte nicht geladen werden: ' + esc(error.message) + "</p>"; return; }
  let rows = [];
  try { rows = await loadAllProgress(); } catch (e) { alertMsg("Lernstand konnte nicht geladen werden: " + (e.message || e)); }
  const boxes = new Map();   // user_id -> Map("word_id|richtung" -> box)
  const progOf = new Map();     // F10: user_id -> progress-Zeilen
  const lastSeen = new Map();   // user_id -> letzter Zeitpunkt einer gewerteten Übung
  for (const r of rows) {
    if (!boxes.has(r.user_id)) boxes.set(r.user_id, new Map());
    if (!progOf.has(r.user_id)) progOf.set(r.user_id, []);
    progOf.get(r.user_id).push(r);
    boxes.get(r.user_id).set(r.word_id + "|" + r.direction, r.box);
    if (r.last_seen && (!lastSeen.has(r.user_id) || r.last_seen > lastSeen.get(r.user_id))) lastSeen.set(r.user_id, r.last_seen);
  }
  // Belohnungen: Tagesbonus/Serie (practice_days), Punkte pro Set (deck_days), Abzeichen.
  // Fehlen die Tabellen noch (migration-ebenen.sql nicht ausgeführt), bleibt die Zeile leer.
  let dayRows = null, deckRows = null, badgeRows = null;
  try {
    [dayRows, deckRows, badgeRows] = await Promise.all([
      loadAll("practice_days", "profile_id,datum,points,qualified,joker", ["profile_id", "datum"]),
      loadAll("deck_days", "profile_id,datum,deck_id,points", ["profile_id", "datum", "deck_id"]),
      loadAll("badges", "profile_id,badge_key", ["profile_id", "badge_key"])
    ]);
  } catch (e) { dayRows = deckRows = badgeRows = null; }
  const week = (() => { const d = new Date(); d.setDate(d.getDate() - 6); return isoDay(d); })();
  // profile_id -> {done:Set, jokerDays:Set, bonus, perDay: {datum -> Punkte}, deck: Map(deck_id -> {all, week}), badges}
  const by = new Map();
  const empty = () => ({ done: new Set(), jokerDays: new Set(), bonus: 0, perDay: {}, deck: new Map(), badges: 0 });
  const get = id => { if (!by.has(id)) by.set(id, empty()); return by.get(id); };
  for (const r of dayRows || []) {
    const x = get(r.profile_id); x.bonus += r.points; x.perDay[r.datum] = (x.perDay[r.datum] || 0) + r.points;
    if (r.qualified) x.done.add(r.datum); if (r.joker) x.jokerDays.add(r.datum);
  }
  for (const r of deckRows || []) {
    const x = get(r.profile_id); if (!x.deck.has(r.deck_id)) x.deck.set(r.deck_id, { all: 0, week: 0 });
    const d = x.deck.get(r.deck_id); d.all += r.points; if (r.datum >= week) d.week += r.points;
    x.perDay[r.datum] = (x.perDay[r.datum] || 0) + r.points;
  }
  for (const r of badgeRows || []) get(r.profile_id).badges++;
  // F87: Lernpfade der Personen und die Vorlagen; fehlt die Migration, entfällt der Block
  let paths = new Map(), tpls = [], pathLimit = null, hasPaths = true, series = [];
  try {
    const lpBase = "id,profile_id,template_id,target_date,tempo,status";
    const [a, b, c] = await Promise.all([
      // ohne migration-pfad-ketten.sql / migration-pfad-rueckmeldung.sql fehlen die neuen Spalten (Fehler 42703)
      (async () => { let r; for (const cols of [lpBase + ",review_templates,feedback,feedback_at,feedback_handled_at,feedback_source,feedback_info,skipped", lpBase + ",review_templates,feedback,feedback_at,feedback_handled_at", lpBase + ",review_templates", lpBase]) { r = await sb.from("learning_paths").select(cols).neq("status", "ended"); if (!(r.error && r.error.code === "42703")) break; } return r; })(),
      selectTemplates(cols => sb.from("path_templates").select(cols).order("sort").order("title")),
      sb.rpc("my_path_units")
    ]);
    if (a.error || b.error) throw (a.error || b.error);
    for (const r of a.data) paths.set(r.profile_id, r);
    tpls = b.data.slice().sort((x, y) => (x.owner_account ? 1 : 0) - (y.owner_account ? 1 : 0) || (x.sort || 0) - (y.sort || 0) || x.title.localeCompare(y.title));
    pathLimit = c.error || !c.data ? null : c.data.value;
  } catch (e) { hasPaths = false; }
  // F140: große Pfade (Serien); fehlt die Migration, bleibt die Auswahl eine flache Liste
  if (hasPaths) { try { const r = await sb.from("path_series").select("id,title,lang,goal,description,sort").order("sort").order("title"); if (!r.error) series = r.data || []; } catch (e) {} }
  // F103: offene Einstiegsvorschläge aus dem Einstufungstest; fehlt die Migration, entfällt der Block
  const places = new Map();
  if (hasPaths) { try { const r = await sb.from("placements").select("id,profile_id,path_id,base_template,suggested_template,result,created_at").eq("status", "open"); if (!r.error) for (const x of r.data) places.set(x.profile_id, x); } catch (e) {} }
  const ctx = { boxes, progOf, lastSeen, by, hasRewards: !!deckRows, paths, tpls, pathLimit, hasPaths, places, series, logCols, logConfirmed };
  const kids = people.filter(p => !isParentRole(p.role)), adults = people.filter(p => isParentRole(p.role));
  body.innerHTML = "";
  const group = (title, note) => {
    const h = document.createElement("h3"); h.className = "groupHead";
    h.innerHTML = esc(title) + (note ? ' <span class="note">' + esc(note) + "</span>" : "");
    body.append(h);
  };
  const grid = () => { const g = document.createElement("div"); g.className = "personGrid"; body.append(g); return g; };
  if (!kids.length) body.insertAdjacentHTML("beforeend", '<p class="muted">Noch keine Kinder angelegt.</p>');
  else { const g = grid(); for (const k of kids) g.append(personCard(k, ctx)); }
  if (adults.length) {
    group("Erwachsene", "Ohne Häkchen siehst du in der Lern-App alle Sets, mit Häkchen nur die angehakten.");
    const g = grid(); for (const k of adults) g.append(personCard(k, ctx));
  }
  paintPersonGroups();
}
/* ---------- Kinder anlegen, PIN ändern, entfernen (F43, über die Edge Function "personen") ---------- */
// Antwort der Function als { ok, error, code }: bei Statusfehlern steckt der Text im Body der Antwort.
async function callPersonen(body){
  const { data, error } = await sb.functions.invoke("personen", { body });
  if (!error) return { ok: true, data };
  let info = {};
  try { info = await error.context.json(); } catch (e) {}
  return { ok: false, error: info.error || (navigator.onLine ? "Das hat nicht geklappt. Versuch es später noch einmal." : "Dafür brauchst du Internet."), code: info.code || "" };
}
function kidMsg(t){ $("kidMsg").textContent = t; }
// Freie Alternativen zu einem vergebenen Namen: Namen 2 bis 12 bei der Datenbank prüfen
async function showNameSuggestions(base){
  const { data } = await sb.rpc("usernames_taken", { p_names: usernameCandidates(base) });
  const free = suggestUsernames(base, data || []);
  const box = $("kidMsg");
  box.textContent = "Der Benutzername „" + usernameBase(base) + "“ ist schon vergeben." + (free.length ? " Wie wäre es mit: " : "");
  for (const n of free) {
    const b = document.createElement("button"); b.type = "button"; b.className = "linkBtn"; b.textContent = n; b.style.marginRight = "10px";
    b.onclick = () => { $("kidUser").value = n; kidMsg(""); $("kidPin").focus(); };
    box.append(b);
  }
}
$("kidName").onchange = () => { if (!$("kidUser").value.trim()) $("kidUser").value = usernameBase($("kidName").value); };
$("addKidForm").onsubmit = async e => {
  e.preventDefault();
  const name = $("kidName").value.trim(), user = $("kidUser").value.trim().toLowerCase(), pin = $("kidPin").value.trim();
  if (!name) return kidMsg("Bitte gib den Namen des Kindes an.");
  if (!usernameOk(user)) return kidMsg("Der Benutzername darf 3 bis 20 Zeichen haben: Kleinbuchstaben, Ziffern und _ (keine Umlaute, keine Leerzeichen).");
  const pinErr = pinProblem(pin); if (pinErr) return kidMsg(pinErr);
  const kids = await sb.from("profiles").select("id", { count: "exact", head: true }).eq("account_id", me.account_id).eq("role", "kid");
  // F46a: Grenze des Tarifs vorab anzeigen; verbindlich prüft die Edge Function
  const plan = await sb.rpc("my_plan"), lim = !plan.error && plan.data ? (plan.data.limits.kids || { value: 0 }).value : MAX_KINDER;
  if (kids.count != null && !kidAllowed(kids.count, lim)) return kidMsg("In deinem Tarif " + (lim === 1 ? "ist 1 Kind" : "sind " + lim + " Kinder") + " enthalten.");
  $("kidAdd").disabled = true;
  const r = await callPersonen({ action: "kind_anlegen", display_name: name, username: user, pin });
  $("kidAdd").disabled = false;
  if (!r.ok) { if (r.code === "vergeben") return showNameSuggestions(user); return kidMsg(r.error); }
  $("addKidForm").reset();
  kidMsg(name + " ist angelegt. Benutzername: " + user + ". Weise jetzt unten ein Set zu, damit " + name + " üben kann.");
  loadKids();
};
// Knöpfe in der Zeile eines Kindes: PIN ändern (Eingabefeld erscheint) und Entfernen (zweistufig)
function kidTools(k){
  const box = document.createElement("div"); box.className = "kidTools";
  const note = document.createElement("div"); note.className = "note"; note.setAttribute("aria-live", "polite");
  const pinBtn = document.createElement("button"); pinBtn.type = "button"; pinBtn.className = "btn ghost small"; pinBtn.textContent = "PIN ändern";
  const delBtn = document.createElement("button"); delBtn.type = "button"; delBtn.className = "btn ghost small"; delBtn.textContent = "Entfernen";
  const pinIn = document.createElement("input"); pinIn.hidden = true; pinIn.maxLength = 8; pinIn.inputMode = "numeric"; pinIn.placeholder = "neue PIN"; pinIn.style.maxWidth = "110px";
  pinIn.setAttribute("aria-label", "Neue PIN für " + k.display_name);
  const pinGo = document.createElement("button"); pinGo.type = "button"; pinGo.className = "btn small"; pinGo.textContent = "Speichern"; pinGo.hidden = true;
  let sure = false;
  pinBtn.onclick = () => { pinIn.hidden = pinGo.hidden = false; pinIn.focus(); sure = false; delBtn.textContent = "Entfernen"; };
  pinGo.onclick = async () => {
    const pin = pinIn.value.trim();
    const pinErr = pinProblem(pin); if (pinErr) { note.textContent = pinErr; return; }
    pinGo.disabled = true;
    const r = await callPersonen({ action: "pin_setzen", user_id: k.user_id, pin });
    pinGo.disabled = false;
    if (!r.ok) { note.textContent = r.error; return; }
    pinIn.value = ""; pinIn.hidden = pinGo.hidden = true; note.textContent = "Neue PIN gespeichert.";
  };
  delBtn.onclick = async () => {
    if (!sure) { sure = true; delBtn.textContent = "Wirklich?"; note.textContent = "Der Lernstand von " + k.display_name + " wird gelöscht. Das geht nicht rückgängig."; return; }
    delBtn.disabled = true;
    const r = await callPersonen({ action: "kind_entfernen", user_id: k.user_id });
    delBtn.disabled = false;
    if (!r.ok) { note.textContent = r.error; return; }
    kidMsg(k.display_name + " wurde entfernt.");
    access = access.filter(a => a.user_id !== k.user_id);
    loadKids();
  };
  box.append(pinBtn, pinIn, pinGo, delBtn, note);
  return box;
}

/* ---------- Einzelkonto (F43): keine Kinder ---------- */
// Ein Einzelkonto hat nur eine erwachsene Person, die selbst lernt. Das Formular "Kind anlegen" gibt es dort nicht
// (die Edge Function und die Datenbank lehnen es ebenfalls ab).
async function applyAccountType(){
  const r = await sb.from("accounts").select("type").eq("id", me.account_id).maybeSingle();
  const single = !!(r.data && r.data.type === "single");
  $("inviteArea").hidden = single;   // Einzelkonten haben keine weiteren Eltern (F43)
  if (!single) loadInvites(me);
  $("addKidForm").hidden = single; $("kidsHead").hidden = single;
  if (single) kidMsg("Dies ist ein Einzelkonto: Du lernst selbst und legst keine Kinder an.");
}

/* ---------- Elternteil einladen (früher auf konto.html) ---------- */
const inviteMsg = t => { $("inviteMsg").textContent = t; };
async function loadInvites(p){
  const r = await sb.from("invites").select("code,uses,max_uses,expires_at,revoked,account_id,note").eq("account_id", p.account_id).order("created_at", { ascending: false });
  const list = r.error ? [] : r.data;   // ohne migration-registrierung.sql (42P01) bleibt die Liste leer
  $("inviteParent").hidden = !!r.error;
  const ul = $("inviteList"); ul.innerHTML = "";
  for (const i of list.filter(x => inviteStatus(x) === "offen")) {
    const li = document.createElement("li");
    const span = document.createElement("span");
    span.textContent = i.code + " (gilt bis " + (i.expires_at ? new Date(i.expires_at).toLocaleDateString("de-DE") : "unbefristet") + ")";
    const b = document.createElement("button"); b.type = "button"; b.className = "btn ghost small"; b.textContent = "Widerrufen";
    b.onclick = async () => { b.disabled = true; await sb.rpc("revoke_invite", { p_code: i.code }); $("inviteBox").hidden = true; loadInvites(p); };
    li.append(span, b); ul.append(li);
  }
}
const inviteUrl = code => new URL("registrieren.html?code=" + encodeURIComponent(code), location.href).href;
$("inviteParent").onclick = async () => {
  $("inviteParent").disabled = true;
  const { data, error } = await sb.rpc("create_invite", { p_kind: "parent", p_max_uses: 1, p_days: 14, p_note: null });
  $("inviteParent").disabled = false;
  if (error) { inviteMsg(/10 offene/.test(error.message || "") ? "Du hast schon 10 offene Codes. Widerrufe zuerst einen." : "Der Code konnte nicht erzeugt werden."); return; }
  inviteMsg(""); $("inviteLink").textContent = inviteUrl(data); $("inviteBox").hidden = false;
  loadInvites({ account_id: me.account_id });
};
$("inviteCopy").onclick = async () => {
  try { await navigator.clipboard.writeText($("inviteLink").textContent); $("inviteCopy").textContent = "Kopiert"; }
  catch (e) { const r = document.createRange(); r.selectNodeContents($("inviteLink")); const sel = getSelection(); sel.removeAllRanges(); sel.addRange(r); }
  setTimeout(() => { $("inviteCopy").textContent = "Kopieren"; }, 1500);
};


/* ---------- Personenkarte ---------- */
// Aufgeklappt-Zustand der Details pro Person; ohne eigene Wahl sind alle zu und bleiben nach dem Neuzeichnen so, wie sie gerade sind.
const openPersons = new Map();

// Eine Karte für eine Person (Kind oder Elternteil).
// F10: Problemwörter (meiste Fehler) und Übungskalender der letzten Wochen, aufklappbar.
function insightBlock(uid, ctx, x, counted){
  const det = document.createElement("details"); det.className = "personInsight";
  det.open = openPersons.has("ins-" + uid) ? openPersons.get("ins-" + uid) : false;
  det.addEventListener("toggle", () => openPersons.set("ins-" + uid, det.open));
  const sum = document.createElement("summary"); sum.textContent = "Problemwörter und Übungstage"; det.append(sum);
  const wordById = new Map(vocab.map(v => [v.id, v]));
  const probs = problemWordsOf(ctx.progOf.get(uid) || [], id => { const w = wordById.get(id); return w && counted(w.deck) ? w : null; });
  const pw = document.createElement("div");
  if (!probs.length) pw.innerHTML = '<div class="note">Noch keine Fehler. Prima!</div>';
  else pw.innerHTML = '<div class="note">Wörter mit den meisten Fehlern</div><ol class="problemList">' + probs.map(e =>
    "<li><b>" + esc(e.w.en) + "</b> – " + esc(e.w.de) + ' <span class="note">' + e.wrong + (e.wrong === 1 ? " Fehler" : " Fehler") +
    " · " + e.right + " richtig</span></li>").join("") + "</ol>";
  det.append(pw);
  const cal = document.createElement("div");
  if (!ctx.hasRewards) cal.innerHTML = '<div class="note">Übungstage: erst migration-ebenen.sql ausführen.</div>';
  else {
    const cells = calendarOf(isoDay(), CAL_WEEKS, dayStateIn(x), d => (x.perDay[d] || 0) > 0);
    const names = { done: "Tagesaufgabe geschafft", joker: "Joker", practiced: "geübt" };
    const n = cells.filter(c => c.state && c.state !== "joker").length;
    cal.innerHTML = '<div class="note">Übungstage der letzten ' + CAL_WEEKS + ' Wochen: ' + n + '</div><div class="cal" role="img" aria-label="Übungskalender">' +
      ["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"].map(t => '<span class="calHead">' + t + "</span>").join("") +
      cells.map(c => '<i class="' + (c.state ? "c-" + c.state : "") + (c.future ? " future" : "") + '" title="' +
        esc(new Date(c.day + "T12:00:00").toLocaleDateString("de-DE") + (c.state ? ": " + names[c.state] : "")) + '"></i>').join("") +
      '</div><div class="legend"><span><i class="c-done"></i>Tagesaufgabe</span><span><i class="c-practiced"></i>geübt</span><span><i class="c-joker"></i>Joker</span></div>';
  }
  det.append(cal);
  return det;
}
// F87: Lernpfad einer Person einstellen, pausieren oder beenden. Starten weist die Sets des Pfads zu (bei Eltern ohne Auswahl nicht,
// sonst würden sie plötzlich nur noch diese Sets sehen).
// F122: Meldung der Person und Vorschläge (Tempo, Zieldatum, Pfad eine Stufe tiefer oder höher). Jede Entscheidung, auch „So lassen“,
// löscht die Meldung und merkt den Zeitpunkt (dann 7 Tage Ruhe).
function pathFeedbackBox(body, k, isAdult, cur, tpl, ctx, say, reload){
  const box = document.createElement("div"); box.className = "feedback info"; box.id = "pathFeedback-" + k.user_id;
  const days = cur.feedback_at ? Math.max(0, Math.round((Date.now() - Date.parse(cur.feedback_at)) / 86400000)) : 0;
  // F123: nach einem bestandenen Sprungtest zuerst „Units überspringen“; nur Units, die zu diesem Pfad gehören und noch nicht übersprungen sind
  const info = cur.feedback_info || {}, stepKeys = new Set(pathSteps(tpl).map(x => x.deck + "|" + x.unit)), had = new Set((cur.skipped || []).map(x => x.deck + "|" + x.unit));
  const skipUnits = cur.feedback_source === "test" && Array.isArray(info.units) ? info.units.filter(u => u && stepKeys.has(u.deck + "|" + u.unit) && !had.has(u.deck + "|" + u.unit)) : [];
  const opts = pathAdjustOptions({ feedback: cur.feedback, tempo: cur.tempo, target: cur.target_date, today: isoDay(), tpl, templates: ctx.tpls, skip: skipUnits.length ? { units: skipUnits } : null });
  box.innerHTML = esc(pathReportText(cur, k.display_name)) + (days ? " (seit " + days + (days === 1 ? " Tag" : " Tagen") + ")" : "") + " " +
    (opts.length ? "Das könntest du tun:" : "Dafür gibt es gerade keinen passenden Vorschlag. Du kannst den Pfad unten ändern oder pausieren.");
  const bar = document.createElement("div"); bar.className = "row";
  const handled = () => ({ feedback: null, feedback_handled_at: new Date().toISOString() });
  const run = async (btn, fn) => { btn.disabled = true; const e = await fn(); if (e) { btn.disabled = false; say("Konnte nicht speichern: " + e.message); } else reload(); };
  for (const o of opts) {
    const b = document.createElement("button"); b.type = "button"; b.className = "btn small"; b.textContent = o.text; b.id = "pathAdjust-" + o.kind + "-" + k.user_id;
    b.onclick = () => run(b, async () => {
      if (o.kind === "tempo") return (await sb.from("learning_paths").update({ tempo: o.tempo, ...handled() }).eq("id", cur.id)).error;
      if (o.kind === "date") return (await sb.from("learning_paths").update({ target_date: o.date, ...handled() }).eq("id", cur.id)).error;
      if (o.kind === "skip") return (await sb.from("learning_paths").update({ skipped: [...(cur.skipped || []), ...o.units], ...handled() }).eq("id", cur.id)).error;
      const nt = ctx.tpls.find(t => t.id === o.templateId); if (!nt) return { message: "Den Pfad gibt es nicht mehr." };
      return pathSwitchTo(cur, nt, k, isAdult);
    });
    bar.append(b);
  }
  const no = document.createElement("button"); no.type = "button"; no.className = "btn ghost small"; no.id = "pathFeedbackNo-" + k.user_id; no.textContent = "So lassen";
  no.onclick = () => run(no, async () => (await sb.from("learning_paths").update(handled()).eq("id", cur.id)).error);
  bar.append(no); box.append(bar); body.append(box);
}
// F103: Ergebnis des Einstufungstests. Der Test prüft nur den Wortschatz. Übernehmen beendet den bisherigen Pfad und startet den vorgeschlagenen
// (decide_placement in der Datenbank), Ablehnen ändert nichts.
function placementBox(body, k, pl, ctx, say, reload){
  const box = document.createElement("div"); box.className = "feedback info"; box.id = "placement-" + k.user_id;
  const chain = pathChain(pl.base_template, ctx.tpls), titleOf = id => { const t = ctx.tpls.find(x => x.id === id); return t ? (t.level || t.title) : "?"; };
  const blocks = ((pl.result || {}).blocks || []).map(b => ({ idx: chain.findIndex(t => t.id === b.template), ok: b.ok, total: b.total })).filter(b => b.idx >= 0);
  const out = placementOutcome(chain.length || 1, blocks), sug = ctx.tpls.find(t => t.id === pl.suggested_template);
  box.append(document.createTextNode(k.display_name + " hat den Einstufungstest gemacht. " + (chain.length ? placementText(chain.length, out, chain.map(t => t.level || t.title), true) : "") + " " + PLACEMENT_NOTE + " "));
  const bar = document.createElement("div"); bar.className = "row";
  const run = async (btn, take) => {
    btn.disabled = true;
    const r = await sb.rpc("decide_placement", { p_id: pl.id, p_take: take, p_today: isoDay() });
    if (r.error || !(r.data && r.data.ok)) { btn.disabled = false; say(r.error ? "Konnte nicht speichern: " + r.error.message : placementReasonText(r.data && r.data.reason)); if (!r.error && r.data && (r.data.reason === "stale" || r.data.reason === "not_open")) reload(); } else reload();
  };
  const yes = document.createElement("button"); yes.type = "button"; yes.className = "btn small"; yes.id = "placementTake-" + k.user_id;
  yes.textContent = "Bei „" + (sug ? sug.title : titleOf(pl.suggested_template)) + "“ starten"; yes.onclick = () => run(yes, true);
  const no = document.createElement("button"); no.type = "button"; no.className = "btn ghost small"; no.id = "placementNo-" + k.user_id;
  no.textContent = "Pfad so lassen"; no.onclick = () => run(no, false);
  bar.append(yes, no); box.append(bar); body.append(box);
}
const placementReasonText = r => r === "plan_limit" ? "Der Tarif schaltet diesen Pfad nicht ganz frei." : r === "stale" ? "Der Pfad läuft nicht mehr, der Vorschlag ist veraltet." : r === "not_open" ? "Darüber wurde schon entschieden." : "Das hat nicht geklappt.";
// Den Pfad wechseln (nur auf Vorschlag): Sets zuweisen, alten Pfad beenden, neuen mit Tempo und noch gültigem Zieldatum starten. Der Lernstand
// bleibt; die Units des alten Pfads kommen als Wiederholung weiter dran (review_templates, wenn die Spalte schon da ist).
async function pathSwitchTo(cur, nt, k, isAdult){
  const now = new Date().toISOString();
  const aerr = await assignPathDecks([{ id: k.user_id, isAdult }], [...new Set(pathSteps(nt).map(s => s.deck))]);
  if (aerr) return aerr;
  const e1 = (await sb.from("learning_paths").update({ status: "ended", feedback: null, feedback_handled_at: now }).eq("id", cur.id)).error;
  if (e1) return e1;
  const row = { profile_id: k.user_id, template_id: nt.id, target_date: pathDaysLeft(cur.target_date, isoDay()) != null ? cur.target_date : null, tempo: cur.tempo, feedback_handled_at: now };
  if ("review_templates" in cur) row.review_templates = [...new Set([...(cur.review_templates || []), cur.template_id])];
  const e2 = (await sb.from("learning_paths").insert(row)).error;
  if (e2) { await sb.from("learning_paths").update({ status: cur.status, feedback: cur.feedback, feedback_handled_at: cur.feedback_handled_at || null }).eq("id", cur.id); return e2; }
  return null;
}
function pathBlock(k, isAdult, ctx){
  const det = document.createElement("details"); det.className = "personSets pathBlock"; det.id = "path-" + k.user_id;
  const cur = ctx.paths.get(k.user_id), tpl = cur && ctx.tpls.find(t => t.id === cur.template_id);
  // Standard zu; nur wenn eine Entscheidung der Eltern wartet (Rückmeldung, Einstufungsvorschlag), bleibt der Block offen
  const plw = ctx.places && ctx.places.get(k.user_id), waiting = !!(cur && (cur.feedback || (plw && plw.path_id === cur.id)));
  det.open = openPersons.has("path-" + k.user_id) ? openPersons.get("path-" + k.user_id) : waiting;
  det.addEventListener("toggle", () => openPersons.set("path-" + k.user_id, det.open));
  const sum = document.createElement("summary");
  const ser = tpl && tpl.series_id ? (ctx.series || []).find(x => x.id === tpl.series_id) : null;
  sum.textContent = "Lernpfad" + (cur ? ": " + (ser ? ser.title : tpl ? tpl.title : "?") + (cur.status === "paused" ? " (Pause)" : "") : "");
  det.append(sum);
  const body = document.createElement("div"); body.className = "personSetList"; det.append(body);
  const msg = document.createElement("div"); msg.className = "note"; msg.setAttribute("role", "status");
  const say = t => { msg.textContent = t; };
  const reload = () => { openPersons.set("path-" + k.user_id, true); loadKids(); };
  const dateIn = (v) => { const d = document.createElement("input"); d.type = "date"; d.value = v || ""; d.min = isoDay(); return d; };
  const tempoSel = (v) => { const s = document.createElement("select"); for (const [id, name] of Object.entries(PATH_TEMPO_NAMES)) s.add(new Option(name, id)); s.value = v || "normal"; return s; };
  const row = (label, el) => { const l = document.createElement("label"); l.className = "note perDay"; l.append(label + " ", el); body.append(l); };
  if (ctx.pathLimit != null) body.insertAdjacentHTML("beforeend", '<div class="note">Dein Tarif schaltet die ersten ' + ctx.pathLimit + " Units jedes Pfads frei.</div>");
  if (cur) {
    const steps = pathSteps(tpl);
    body.insertAdjacentHTML("beforeend", '<div class="note">' + esc(tpl ? pathSummary(tpl) + (tpl.owner_account ? " · eigener Pfad" : "") + (pathFocusIsNormal(pathFocusOf(tpl)) ? "" : " · " + pathFocusText(pathFocusOf(tpl))) : "Vorlage nicht gefunden") + "</div>");
    // F140: große Pfade zeigen die Etappe und den Gesamtweg
    if (ser) {
      const stg = pathStagesOf(ser.id, ctx.tpls), pm = pathSeriesMap(stg, tpl.id, cur.review_templates || [], 0, false);
      if (pm) body.insertAdjacentHTML("beforeend", '<div class="note" id="pathStage-' + k.user_id + '">' + esc(pathSeriesText(pm) + " · " + stg.map(t => t.level || t.title).join(" → ")) + "</div>");
    }
    // F123: übersprungene Units (nach einem bestandenen Sprungtest); die Wörter bleiben neu, das Überspringen lässt sich zurücknehmen
    if (cur.skipped && cur.skipped.length) {
      const sk = document.createElement("div"); sk.className = "note"; sk.id = "pathSkipped-" + k.user_id;
      sk.textContent = "Übersprungen: " + cur.skipped.map(x => unitText(x.unit, [])).join(", ") + ". Die Wörter darin bleiben neu und sind im freien Lernen da. ";
      const undo = document.createElement("button"); undo.type = "button"; undo.className = "btn ghost small"; undo.id = "pathUnskip-" + k.user_id; undo.textContent = "Überspringen zurücknehmen";
      undo.onclick = async () => { const { error } = await sb.from("learning_paths").update({ skipped: [] }).eq("id", cur.id); if (error) say("Konnte nicht speichern: " + error.message); else reload(); };
      sk.append(undo); body.append(sk);
    }
    // F122: Meldung „zu leicht / zu schwer“ mit Vorschlägen; die Eltern entscheiden
    if (cur.feedback) pathFeedbackBox(body, k, isAdult, cur, tpl, ctx, say, reload);
    // F103: Vorschlag aus dem Einstufungstest (nur solange er zum laufenden Pfad passt)
    const pl = ctx.places && ctx.places.get(k.user_id);
    if (pl && pl.path_id === cur.id) placementBox(body, k, pl, ctx, say, reload);
    // Aufbauende Pfade: was nach diesem Pfad von selbst kommt
    const chain = tpl && tpl.next_id ? pathChain(tpl.id, ctx.tpls).slice(1) : [];
    if (chain.length) body.insertAdjacentHTML("beforeend", '<div class="note" id="pathNext-' + k.user_id + '">Danach geht es von selbst weiter mit: ' + esc(chain.map(t => t.title).join(" → ")) + ".</div>");
    else if (tpl && tpl.next_id) body.insertAdjacentHTML("beforeend", '<div class="note" id="pathNext-' + k.user_id + '">Ein Folgepfad ist eingetragen, ist für euch aber nicht sichtbar. Danach musst du einen neuen Pfad wählen.</div>');
    const d = dateIn(cur.target_date), t = tempoSel(cur.tempo);
    d.onchange = async () => {
      const { error } = await sb.from("learning_paths").update({ target_date: d.value || null }).eq("id", cur.id);
      if (error) { say("Konnte nicht speichern: " + error.message); return; } cur.target_date = d.value || null; say("Zieldatum gespeichert.");
    };
    t.onchange = async () => {
      const { error } = await sb.from("learning_paths").update({ tempo: t.value }).eq("id", cur.id);
      if (error) { say("Konnte nicht speichern: " + error.message); return; } cur.tempo = t.value; say("Tempo gespeichert.");
    };
    row(tpl && tpl.series_id ? "Zieldatum (ganzer Weg, alle Etappen)" : "Zieldatum", d); row("Tempo", t);
    if (dailyMap) row("Zeit pro Tag", dailyMinutesSel(k.user_id, say));
    const pause = document.createElement("button"); pause.type = "button"; pause.className = "btn ghost small"; pause.id = "pathPause-" + k.user_id;
    pause.textContent = cur.status === "paused" ? "Pause beenden" : "Pause (keine neuen Wörter)";
    pause.onclick = async () => {
      const { error } = await sb.from("learning_paths").update({ status: cur.status === "paused" ? "active" : "paused" }).eq("id", cur.id);
      if (error) say("Konnte nicht speichern: " + error.message); else reload();
    };
    const end = document.createElement("button"); end.type = "button"; end.className = "btn ghost small"; end.id = "pathEnd-" + k.user_id; end.textContent = "Pfad beenden";
    let armed = false;
    end.onclick = async () => {
      if (!armed) { armed = true; end.textContent = "Wirklich beenden?"; setTimeout(() => { armed = false; end.textContent = "Pfad beenden"; }, 4000); return; }
      const { error } = await sb.from("learning_paths").update({ status: "ended" }).eq("id", cur.id);
      if (error) say("Konnte nicht speichern: " + error.message); else reload();
    };
    const bar = document.createElement("div"); bar.className = "row"; bar.append(pause, end); body.append(bar);
    // Sets des Pfads prüfen: nicht zugewiesen (kann das Elternteil beheben) oder gar nicht mehr sichtbar (der Pfad wartet dort)
    const deckIds = [...new Set(steps.map(s => s.deck))], mineNow = access.filter(a => a.user_id === k.user_id);
    const gone = deckIds.filter(id => !decks.some(d => d.id === id));
    const unassigned = deckIds.filter(id => decks.some(d => d.id === id) && !mineNow.some(a => a.deck_id === id));
    if (gone.length) body.insertAdjacentHTML("beforeend", '<div class="feedback no" id="pathGone-' + k.user_id + '">Ein Set dieses Pfads ist nicht mehr sichtbar (zum Beispiel nicht mehr geteilt). Der Pfad wartet bei dieser Unit, bis das Set wieder da ist oder du den Pfad änderst.</div>');
    if (unassigned.length && (!isAdult || mineNow.length)) {
      const fix = document.createElement("button"); fix.type = "button"; fix.className = "btn small"; fix.id = "pathAssign-" + k.user_id; fix.textContent = "Sets des Pfads zuweisen";
      fix.onclick = async () => {
        const e = await assignPathDecks([{ id: k.user_id, isAdult }], unassigned);
        if (e) say("Konnte nicht zuweisen: " + e.message); else reload();
      };
      body.insertAdjacentHTML("beforeend", '<div class="feedback no">Nicht alle Sets des Pfads sind zugewiesen. ' + unassigned.length + (unassigned.length === 1 ? " Set fehlt." : " Sets fehlen.") + "</div>");
      body.append(fix);
    }
  } else if (!ctx.tpls.length) {
    body.insertAdjacentHTML("beforeend", '<div class="note">Noch keine Pfade vorhanden.</div>');
  } else {
    // F140: große Pfade stehen als ein Eintrag in der Liste, die Etappen wählt man darunter ("Starten bei")
    const choices = pathChoices(ctx.tpls, ctx.series || []);
    const sel = document.createElement("select"); sel.id = "pathTpl-" + k.user_id;
    for (const c of choices) {
      sel.add(new Option(c.series ? c.series.title + " (" + c.stages.length + " Etappen)" : c.title + " · " + pathSummary(c.template) + (c.template.owner_account ? " · eigener Pfad" : ""), c.key));
    }
    const at = document.createElement("select"); at.id = "pathAt-" + k.user_id;
    const atRow = document.createElement("label"); atRow.className = "note perDay"; atRow.append("Starten bei ", at);
    const atNote = document.createElement("div"); atNote.className = "note";
    const paintAt = () => {
      const c = choices.find(x => x.key === sel.value); at.innerHTML = "";
      const on = !!(c && c.series); atRow.hidden = atNote.hidden = !on;
      if (on) { c.stages.forEach((t, n) => at.add(new Option("Etappe " + (n + 1) + (t.level ? " (" + t.level + ")" : "") + " · " + pathSteps(t).length + " Units", t.id)));
        atNote.textContent = "Nicht sicher? Starte bei Etappe 1: dann bietet die App einen Einstufungstest an, der die passende Etappe vorschlägt."; }
    };
    sel.onchange = paintAt; paintAt();
    const d = dateIn(""), tp = tempoSel("normal");
    row("Pfad", sel); body.append(atRow, atNote); row("Zieldatum (leer = ohne)", d); row("Tempo", tp);
    const go = document.createElement("button"); go.type = "button"; go.className = "btn green small"; go.id = "pathStart-" + k.user_id; go.textContent = "Pfad starten";
    go.onclick = async () => {
      const c = choices.find(x => x.key === sel.value); if (!c) return;
      const t = c.series ? c.stages.find(x => x.id === at.value) || c.stages[0] : c.template; if (!t) return;
      go.disabled = true;
      // Die Sets des Pfads werden automatisch zugewiesen: Kinder immer; Erwachsene nur, wenn sie schon eine Auswahl haben
      const aerr = await assignPathDecks([{ id: k.user_id, isAdult }], [...new Set(pathSteps(t).map(s => s.deck))]);
      if (aerr) { go.disabled = false; say("Die Sets konnten nicht zugewiesen werden: " + aerr.message); return; }
      const { error } = await sb.from("learning_paths").insert({ profile_id: k.user_id, template_id: t.id, target_date: d.value || null, tempo: tp.value });
      if (error) { go.disabled = false; say("Konnte den Pfad nicht starten: " + error.message); return; }
      reload();
    };
    body.append(go);
  }
  body.append(msg);
  return det;
}
// F146a: Antwortverlauf. Erst wenn ein Elternteil die Datenschutz-Version bestätigt hat, wird mitgeschrieben (prüft die Datenbank);
// danach je Person ein Schalter und ein Knopf zum Löschen. Gespeichert werden nur Kennzahlen, kein getippter Text (datenschutz.html).
function paintLogConsent(confirmed){
  const el = $("logConsent"); if (!el) return;
  el.innerHTML = "";
  if (confirmed) return;
  const box = document.createElement("div"); box.className = "card logConsent";
  box.innerHTML = '<h3>Neu: Antwortverlauf</h3><p class="note">Damit die App lernen kann, was deinem Kind (und dir) wirklich hilft, kann sie für jede Antwort Zahlen speichern: Wort, Übungsart, richtig oder falsch, Abstand zur letzten Übung und Antwortzeit. <b>Getippter Text wird nicht gespeichert.</b> Nur du und die Person selbst sehen das, die Einträge werden nach 12 Monaten gelöscht. Du kannst es für jede Person ausschalten. Mehr in der <a href="datenschutz.html" target="_blank" rel="noopener">Datenschutzerklärung</a> (Version ' + esc(PRIVACY_VERSION) + '). Ohne deine Bestätigung wird nichts gespeichert.</p>';
  const b = document.createElement("button"); b.type = "button"; b.className = "btn"; b.textContent = "Gelesen und einverstanden";
  b.onclick = async () => {
    b.disabled = true;
    const { error } = await sb.rpc("confirm_privacy", { p_version: PRIVACY_VERSION });
    if (error) { b.disabled = false; alertMsg("Das hat nicht geklappt. Bitte versuch es noch einmal."); return; }
    alertMsg("Danke, der Antwortverlauf ist jetzt möglich."); loadKids();
  };
  box.append(b); el.append(box);
}
function logBlock(k, p, ctx){
  const d = document.createElement("div"); d.className = "logBlock";
  const on = p.log_answers !== false;
  const lab = document.createElement("label"); lab.className = "check";
  const cb = document.createElement("input"); cb.type = "checkbox"; cb.checked = on;
  lab.append(cb, document.createTextNode(" Antwortverlauf speichern"));
  const note = document.createElement("span"); note.className = "note";
  note.textContent = ctx.logConfirmed ? " Nur Kennzahlen, kein getippter Text." : " Wird erst gespeichert, wenn du oben die Datenschutzerklärung bestätigt hast.";
  const del = document.createElement("button"); del.type = "button"; del.className = "btn ghost small"; del.textContent = "Gespeicherten Verlauf löschen";
  let armed = false;
  cb.onchange = async () => {
    const { error } = await sb.rpc("set_log_answers", { p_person: k.user_id, p_on: cb.checked });
    if (error) { cb.checked = !cb.checked; alertMsg("Das hat nicht geklappt."); } else { p.log_answers = cb.checked; alertMsg(cb.checked ? "Der Antwortverlauf wird gespeichert." : "Der Antwortverlauf ist aus. Schon Gespeichertes kannst du löschen."); }
  };
  del.onclick = async () => {
    if (!armed) { armed = true; del.textContent = "Wirklich löschen?"; setTimeout(() => { armed = false; del.textContent = "Gespeicherten Verlauf löschen"; }, 4000); return; }
    armed = false; del.disabled = true;
    const { data, error } = await sb.rpc("delete_answer_log", { p_person: k.user_id });
    del.disabled = false; del.textContent = "Gespeicherten Verlauf löschen";
    alertMsg(error ? "Das Löschen hat nicht geklappt." : (data || 0) + " Einträge gelöscht.");
  };
  d.append(lab, note, document.createTextNode(" "), del);
  return d;
}
function personCard(p, ctx){
  const k = { user_id: p.id, display_name: p.display_name, username: p.username, role: p.role, last_practice: ctx.lastSeen.get(p.id) || null };
  const isAdult = isParentRole(k.role);
  const card = document.createElement("article");
  card.className = "personCard" + (isAdult ? " adult" : ""); card.id = "person-" + k.user_id;
  const accOf = id => access.find(a => a.user_id === k.user_id && a.deck_id === id);
  // Eltern ohne eigene Zuweisung üben alle Sets; dann zählt der Stufenbalken auch über alle Sets.
  const noneChosen = isAdult && !access.some(a => a.user_id === k.user_id);
  const counted = id => noneChosen || !!accOf(id);
  const mine = ctx.boxes.get(k.user_id) || new Map();
  const box = (w, dir) => mine.get(w.id + "|" + dir) || 0;
  const counts = { recognize: [0, 0, 0, 0, 0, 0, 0], recall: [0, 0, 0, 0, 0, 0, 0] };
  for (const v of vocab) if (counted(v.deck)) for (const dir of ["recognize", "recall"])
    counts[dir][Math.max(0, Math.min(6, box(v, dir)))]++;
  const last = k.last_practice ? new Date(k.last_practice).toLocaleString("de-DE", { dateStyle: "short", timeStyle: "short" }) : "noch nie";

  // Kopf: Name (änderbar), Benutzername, Knöpfe
  const head = document.createElement("div"); head.className = "personHead";
  head.innerHTML = '<input id="name-' + esc(k.user_id) + '" value="' + esc(k.display_name) + '" aria-label="Anzeigename"><div class="note">' +
    (isAdult ? "Elternteil · " : "") + "Benutzername: <b>" + esc(k.username) + "</b></div>";
  if (!isAdult) head.append(kidTools(k));
  const grp = document.createElement("div"); grp.className = "note"; grp.dataset.grpFor = k.user_id; head.append(grp);   // F30: "In Ranglisten: …"
  card.append(head);
  const inp = head.querySelector("input");
  inp.onchange = async () => {
    const v = inp.value.trim(); if (!v) { inp.value = k.display_name; return; }
    const { error } = await sb.from("profiles").update({ display_name: v }).eq("id", k.user_id);
    if (error) { inp.value = k.display_name; alertMsg("Name konnte nicht gespeichert werden."); } else { k.display_name = v; p.display_name = v; alertMsg("Name gespeichert."); }
  };

  // Gesamt: Serie, Level, Punkte, Abzeichen, Joker, zuletzt geübt
  const x = ctx.by.get(k.user_id) || { done: new Set(), jokerDays: new Set(), bonus: 0, perDay: {}, deck: new Map(), badges: 0 };
  const meta = document.createElement("div"); meta.className = "personMeta";
  const chip = (txt, title) => { const s = document.createElement("span"); s.textContent = txt; if (title) s.title = title; meta.append(s); };
  if (!ctx.hasRewards) chip("Punkte: –", "Erst migration-ebenen.sql ausführen");
  else {
    const pts = x.bonus + [...x.deck.values()].reduce((a, d) => a + d.all, 0), st = streakFrom(dayStateIn(x));
    const jk = jokerStock(x.perDay, d => x.jokerDays.has(d), isoDay());
    chip("🔥 " + st + (st === 1 ? " Tag" : " Tage") + " Serie"); chip("Level " + levelOf(pts)); chip(pts.toLocaleString("de-DE") + " Punkte");
    chip(x.badges + (x.badges === 1 ? " Abzeichen" : " Abzeichen")); chip(jk + (jk === 1 ? " Joker" : " Joker"));
  }
  chip("Zuletzt geübt: " + last);
  card.append(meta, stageBlock(counts));
  card.append(insightBlock(k.user_id, ctx, x, counted));
  if (ctx.hasPaths) card.append(pathBlock(k, isAdult, ctx));
  if (ctx.logCols) card.append(logBlock(k, p, ctx));

  // Pro Set: Zuweisung, Fortschritt, Sterne, Punkte und "Neue pro Tag" (aufklappbar)
  const det = document.createElement("details"); det.className = "personSets"; det.id = "sets-" + k.user_id;
  det.open = openPersons.has(k.user_id) ? openPersons.get(k.user_id) : false;
  det.addEventListener("toggle", () => openPersons.set(k.user_id, det.open));
  const nAssigned = decks.filter(d => accOf(d.id)).length;
  const sum = document.createElement("summary"); sum.textContent = "Sets" + (noneChosen ? " (alle)" : " (" + nAssigned + " von " + decks.length + ")");
  det.append(sum);
  const sets = document.createElement("div"); sets.className = "personSetList"; det.append(sets);
  if (noneChosen) sets.insertAdjacentHTML("beforeend", '<div class="note">Keine Auswahl: übt in der App alle Sets (Neue pro Tag: ohne Limit).</div>');
  if (!decks.length) sets.insertAdjacentHTML("beforeend", '<div class="note">Noch keine Sets. Leg welche auf der Seite „Vokabeln“ unter „Alle Sets“ an.</div>');
  for (const d of decks) {
    const acc = accOf(d.id);
    const wrap = document.createElement("div"); wrap.className = "kidSet";
    const lab = document.createElement("label"); lab.className = "check";
    const cb = document.createElement("input"); cb.type = "checkbox"; cb.id = "access-" + k.user_id + "-" + d.id;
    cb.checked = !!acc;
    cb.onchange = async () => {
      const { error } = cb.checked
        ? await sb.from("deck_access").insert({ user_id: k.user_id, deck_id: d.id })
        : await sb.from("deck_access").delete().eq("user_id", k.user_id).eq("deck_id", d.id);
      if (error) { cb.checked = !cb.checked; alertMsg("Konnte nicht speichern: " + error.message); return; }
      access = access.filter(a => !(a.user_id === k.user_id && a.deck_id === d.id));
      if (cb.checked) access.push({ user_id: k.user_id, deck_id: d.id, new_per_day: null });
      alertMsg(k.display_name + (cb.checked ? " sieht jetzt „" : " sieht nicht mehr „") + d.name + "“." +
        (isAdult && !access.some(a => a.user_id === k.user_id) ? " Ohne Häkchen gelten wieder alle Sets." : ""));
      openPersons.set(k.user_id, true);
      loadKids();
    };
    lab.append(cb, " ");
    const b = document.createElement("b"); b.textContent = d.name; lab.append(b);
    wrap.append(lab);
    if (acc) {
      const st = deckStats(d.id, box), pd = x.deck.get(d.id) || { all: 0, week: 0 };
      const info = document.createElement("div"); info.className = "note";
      info.innerHTML = esc(st.secure + " / " + st.words + " sicher · ★ " + st.stars + " / " + st.starsMax) +
        (ctx.hasRewards ? "<br>" + esc(pd.all.toLocaleString("de-DE") + " Punkte · " + pd.week.toLocaleString("de-DE") + " in 7 Tagen") : "");
      wrap.append(info);
      if ("new_per_day" in acc) {
        // Leer = kein Limit (null). Eine Zahl ab 0 begrenzt die neuen Wörter pro Tag in diesem Set.
        const nl = document.createElement("label"); nl.className = "note perDay";
        const n = document.createElement("input"); n.type = "number"; n.min = 0; n.step = 1; n.inputMode = "numeric"; n.placeholder = "∞";
        n.title = "Leer lassen = ohne Limit";
        const shown = () => { n.value = acc.new_per_day == null ? "" : acc.new_per_day; };
        n.id = "newperday-" + k.user_id + "-" + d.id; shown();
        n.setAttribute("aria-label", "Neue Wörter pro Tag für " + k.display_name + " in " + d.name + " (leer = ohne Limit)");
        n.onchange = async () => {
          const raw = n.value.trim(), v = raw === "" ? null : Number(raw);
          if (v !== null && (!Number.isInteger(v) || v < 0 || v > 32767)) { shown(); flash(n, "failed"); return; }
          const { error } = await sb.from("deck_access").update({ new_per_day: v }).eq("user_id", k.user_id).eq("deck_id", d.id);
          if (error) { shown(); flash(n, "failed"); alertMsg("Konnte nicht speichern: " + error.message); return; }
          acc.new_per_day = v; shown(); flash(n, "saved");
        };
        nl.append("Neue pro Tag ", n); wrap.append(nl);
      } else wrap.insertAdjacentHTML("beforeend", '<div class="note" title="Erst migration-ebenen.sql ausführen">Neue pro Tag: –</div>');
    }
    sets.append(wrap);
  }
  card.append(det);
  return card;
}
$("reloadKids").onclick = async () => { await loadDecks(); loadKids(); };

/* ---------- boot ---------- */
parentBoot({ page: "lernende", onReady: async profile => {
  me = profile;
  await loadDecks(); await loadVocab(); applyAccountType(); await fetchGroups(); await loadKids();
} });
