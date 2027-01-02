// Vokabelheft – Laden vom Server, lokales Speichern, Warteschlangen und Hochladen,
// Umrechnung alter Stände (Phase 2, alte Offline-Version).
// Braucht vorher: js/shared/*, js/app/model.js, js/app/rewards.js.

// Bis Phase 2 enthielt practice_days.points alle Punkte des Tages. Jetzt steht dort nur der Tagesbonus,
// die Wortpunkte stehen pro Set in deck_days. Lokal gespeicherte Tage (auch noch nicht hochgeladene)
// werden einmalig genauso umgerechnet wie in migration-ebenen.sql (Wortpunkte → Set "englisch").
function upgradeRewards(k){
  if (LS.get(k + "rewardsv", 1) >= 2) return;
  const target = decks.some(d => d.id === "englisch") ? "englisch" : (decks[0] ? decks[0].id : deckId);
  const split = (src, deckTarget) => {
    for (const [d, r] of Object.entries(src)) {
      const bonus = r.qualified && r.points >= DAY_BONUS ? DAY_BONUS : 0, rest = (r.points || 0) - bonus;
      src[d] = { words: r.words || 0, points: bonus, qualified: !!r.qualified };
      const key = d + "|" + target;
      if (target && (rest > 0 || r.words) && !deckTarget[key]) deckTarget[key] = { words: r.words || 0, points: rest };
    }
  };
  split(days, deckDays);
  split(dayQueue, deckDayQueue);
  LS.set(k + "rewardsv", 2);
  LS.set(k + "days", days); LS.set(k + "dayqueue", dayQueue); LS.set(k + "deckdays", deckDays); LS.set(k + "deckdayqueue", deckDayQueue);
}
// F05: progress.checks (bestandene Langzeit-Checks) kommt mit migration-langzeit-check.sql. Fehlt die Spalte noch,
// lädt die App ohne sie und lädt sie auch nicht hoch (dann zählt jeder Check wie der erste: 90 Tage).
let hasChecks = true, hasFirstOk = true;
// F68b: practice_days.recall_right (richtige Schreib-Antworten, migration-challenge-stufen.sql); fehlt die Spalte (42703), geht es ohne sie weiter
let hasRecallRight = true;
async function fetchPracticeDays(){
  const q = cols => fetchAll(() => sb.from("practice_days").select(cols).eq("profile_id", user.id).order("datum"));
  const base = "datum,words,recall_words,points,qualified,joker";
  if (!hasRecallRight) return q(base);
  const r = await q(base + ",recall_right");
  if (!r.error || r.error.code !== "42703") return r;
  hasRecallRight = false;
  return q(base);
}
async function fetchProgress(){
  const q = cols => fetchAll(() => sb.from("progress").select(cols).eq("user_id", user.id).order("word_id").order("direction"));
  const base = "word_id,direction,box,right_count,wrong_count,last_seen";
  // F123: progress.first_ok kommt mit migration-pfad-anpassung.sql; fehlt die Spalte, wird sie weder geladen noch hochgeladen
  let r = await q(base + ",checks,first_ok");
  if (!r.error) { hasChecks = true; hasFirstOk = true; return r; }
  if (r.error.code !== "42703") return r;   // anderer Fehler (z. B. offline): nichts umstellen
  hasFirstOk = false;
  r = await q(base + ",checks");
  if (!r.error) { hasChecks = true; return r; }
  if (r.error.code !== "42703") return r;
  hasChecks = false;                        // 42703 = Spalte gibt es nicht
  return q(base);
}
// F57: vocab.example kommt mit migration-beispielsatz.sql. Fehlt die Spalte noch (42703), lädt die App ohne Beispielsätze.
// F91a: dasselbe für vocab.example_de (deutsche Übersetzung des Satzes, migration-satz-uebersetzung.sql).
let hasExample = true, hasExampleDe = true;
async function fetchVocab(){
  const q = cols => fetchAll(() => sb.from("vocab").select(cols).order("sort").order("id"));
  const base = "id,deck,unit,en,de,hint,sort";
  // F133: archivierte Wörter sehen nur Bearbeitende (RLS); die Lern-App zeigt sie nie. Ohne die Spalte (42703) wie vorher laden.
  // F06: past/participle (unregelmäßige Verben, migration-verben.sql); fehlen sie (42703), geht es ohne Formen weiter wie bisher
  // F18: dazu cloze (Lückensätze, migration-luecken.sql); ohne die Spalte geht es mit den Formen weiter
  let r = await q(base + ",example,example_de,past,participle,cloze,archived_at");
  if (!r.error) { hasExample = true; hasExampleDe = true; r.data = (r.data || []).filter(v => !v.archived_at); return r; }
  if (r.error.code !== "42703") return r;
  r = await q(base + ",example,example_de,past,participle,archived_at");
  if (!r.error) { hasExample = true; hasExampleDe = true; r.data = (r.data || []).filter(v => !v.archived_at); return r; }
  if (r.error.code !== "42703") return r;
  r = await q(base + ",example,example_de,archived_at");
  if (!r.error) { hasExample = true; hasExampleDe = true; r.data = (r.data || []).filter(v => !v.archived_at); return r; }
  if (r.error.code !== "42703") return r;
  r = await q(base + ",example,example_de");
  if (!r.error) { hasExample = true; hasExampleDe = true; return r; }
  if (r.error.code !== "42703") return r;   // anderer Fehler (z. B. offline): nichts umstellen
  hasExampleDe = false;
  r = await q(base + ",example");
  if (!r.error) { hasExample = true; return r; }
  if (r.error.code !== "42703") return r;
  hasExample = false;
  return q(base);
}
// F42: Sets laden. Der Betreiber darf Sets anderer Konten mit offenem Antrag prüfen; die gehören nicht in seine Lern-App.
// Ohne migration-sets-eigentuemer.sql (Fehler 42703) gibt es die Spalten noch nicht, dann wie vorher laden.
async function fetchDecks(){
  // F166: story_series (Kapitel-Geschichten); fehlt die Spalte (42703), ohne sie laden
  let r = await sb.from("decks").select("id,name,lang,lang_name,sort,owner_account,share_status,story_series").order("sort").order("name");
  if (r.error && r.error.code === "42703") r = await sb.from("decks").select("id,name,lang,lang_name,sort,owner_account,share_status").order("sort").order("name");
  if (r.error && r.error.code === "42703") return sb.from("decks").select("id,name,lang,lang_name,sort").order("sort").order("name");
  if (r.error) return r;
  const mine = user && user.account_id;
  return { data: r.data.filter(d => !mine || d.share_status !== "requested" || d.owner_account === mine).map(({ id, name, lang, lang_name, sort, story_series }) => ({ id, name, lang, lang_name, sort, story_series: story_series || null })), error: null };
}
async function refreshFromServer(){
  if (!user) return false;
  try {
    const [p, d, v, pr, a] = await Promise.all([
      sb.from("profiles").select("id,username,display_name,role,account_id,is_operator").eq("id", user.id).single(),
      fetchDecks(),
      fetchVocab(),
      fetchProgress(),
      sb.from("deck_access").select("deck_id,new_per_day").eq("user_id", user.id)
    ]);
    if (p.error || d.error || v.error || pr.error || a.error) throw (p.error || d.error || v.error || pr.error || a.error);
    user = p.data; decks = d.data; vocab = v.data.filter(w => decks.some(k => k.id === w.deck));
    access = {}; for (const r of a.data) access[r.deck_id] = { new_per_day: r.new_per_day };
    keepVisibleDecks();
    const fresh = {};
    for (const r of pr.data) fresh[pkey(r.word_id, r.direction)] = { box: r.box, right_count: r.right_count, wrong_count: r.wrong_count, last_seen: r.last_seen, checks: r.checks || 0, first_ok: r.first_ok == null ? null : r.first_ok };
    for (const [k, r] of Object.entries(queue)) fresh[k] = r;   // unsaved local results win
    progress = fresh;
    const k = "u." + user.id + ".";
    LS.set(k + "profile", user); LS.set(k + "decks", decks); LS.set(k + "vocab", vocab); LS.set(k + "progress", progress); LS.set(k + "access", access);
    // F11: Namen und Reihenfolge der Units; Fehler (z. B. Tabelle fehlt noch) stören nichts
    try {
      const um = await fetchAll(() => sb.from("deck_units").select("deck_id,unit,title,sort").order("deck_id").order("unit"));
      if (!um.error) { unitMeta = um.data.filter(r => decks.some(d => d.id === r.deck_id)); LS.set(k + "unitmeta", unitMeta); }
    } catch (e) {}
    // F139: Satz-Vorrat; Fehler (Tabellen fehlen noch) stören nichts
    try {
      const [ss, sw] = await Promise.all([
        fetchAll(() => sb.from("vocab_sentences").select("id,text,text_de,sort").order("id")),
        fetchAll(() => sb.from("sentence_words").select("sentence_id,word_id").order("sentence_id").order("word_id"))]);
      if (!ss.error && !sw.error) {
        const byId = {}; for (const r of ss.data) byId[r.id] = r;
        const bank = {};
        for (const l of sw.data) { const s = byId[l.sentence_id]; if (s) (bank[l.word_id] = bank[l.word_id] || []).push({ text: s.text, text_de: s.text_de || "", sort: s.sort || 0 }); }
        for (const id in bank) bank[id].sort((a, b) => a.sort - b.sort);
        sentenceBank = bank; LS.set(k + "sentences", bank);
      }
    } catch (e) {}
    // F97: Geschichten; Fehler (Tabelle fehlt noch) stören nichts
    try {
      // F165: mit den Fragen (questions); fehlt die Spalte noch (42703), ohne sie nachladen
      let st = await fetchAll(() => sb.from("stories").select("id,deck_id,unit,title,text,text_de,status,questions").eq("status", "approved").order("id"));
      if (st.error && st.error.code === "42703") st = await fetchAll(() => sb.from("stories").select("id,deck_id,unit,title,text,text_de,status").eq("status", "approved").order("id"));
      if (!st.error) { stories = st.data.filter(r => decks.some(d => d.id === r.deck_id)); LS.set(k + "stories", stories); }
    } catch (e) {}
    await syncStoryReads();   // F166: Gelesenes zwischen Geräten abgleichen; Fehler (Tabelle fehlt noch) stören nichts
    await refreshGloss();   // F165: Wörterbuch für „Wort antippen“; Fehler (Migration fehlt) stören nichts
    await loadPath();   // F87: Lernpfad; Fehler (Migration fehlt) stören nichts
    // Aufbauende Pfade: ist der Pfad geschafft, startet der Folgepfad; dann alles neu laden (neue Sets, neue Wörter)
    if (await pathAutoAdvance()) return refreshFromServer();
    await refreshRewards();
    await refreshLogOn();
    return true;
  } catch (e) { return false; }
}

/* ---------- saving progress (with offline queue) ---------- */
// F146a: Antwortverlauf. Zeilen warten hier, bis sie hochgeladen sind; sie zählen nicht als „wartet auf Internet“ (Verlust wäre verschmerzbar).
let answerLog = [], logOn = false, logFlushing = false;
function saveAnswerLog(){ if (user) LS.set("u." + user.id + ".anslog", answerLog); }
function newLogId(){
  try { if (window.crypto && crypto.randomUUID) return crypto.randomUUID(); } catch (e) {}
  const h = n => Array.from({ length: n }, () => Math.floor(Math.random() * 16).toString(16)).join("");
  return h(8) + "-" + h(4) + "-4" + h(3) + "-a" + h(3) + "-" + h(12);
}
// Darf dieses Gerät mitschreiben? Die Datenbank sagt es (Schalter der Eltern und bestätigte Datenschutz-Version); ohne Antwort gilt der letzte Stand.
async function refreshLogOn(){
  if (!user) return;
  try {
    const r = await sb.rpc("my_answer_log");
    if (r.error) { if (["42883", "PGRST202"].includes(r.error.code)) logOn = false; else return; }
    else logOn = r.data === true;
    LS.set("u." + user.id + ".logon", logOn);
    if (!logOn) { answerLog = []; saveAnswerLog(); }
  } catch (e) {}
}
async function pushAnswerLog(){
  if (!user || logFlushing || !answerLog.length) return;
  if (!logOn) { answerLog = []; saveAnswerLog(); return; }
  logFlushing = true;
  const uid = user.id;
  try {
    while (answerLog.length && user && user.id === uid) {
      const batch = answerLog.slice(0, ANSWER_LOG_BATCH);
      const { error } = await sb.from("answer_log").upsert(batch.map(r => ({ ...r, user_id: uid })), { onConflict: "id", ignoreDuplicates: true });
      if (error) {
        if (["42P01", "PGRST205"].includes(error.code)) { answerLog = []; saveAnswerLog(); }
        else if (error.code === "23514" && answerLog.some(r => r.dir === "forms")) { answerLog = answerLog.filter(r => r.dir !== "forms"); saveAnswerLog(); }   // F158: Datenbank kennt die Richtung forms noch nicht (migration-verben-formen.sql): Formen nicht protokollieren, der Rest geht weiter
        break;
      }   // Tabelle fehlt (Migration noch nicht gelaufen): nichts sammeln
      const sent = new Set(batch.map(r => r.id));
      answerLog = answerLog.filter(r => !sent.has(r.id)); saveAnswerLog();
    }
  } catch (e) {} finally { logFlushing = false; }
}
let flushing = false, flushTimer = null;
function saveLocal(){
  if (!user) return;
  const k = "u." + user.id + ".";
  LS.set(k + "progress", progress); LS.set(k + "queue", queue);
  LS.set(k + "days", days); LS.set(k + "dayqueue", dayQueue);
  LS.set(k + "deckdays", deckDays); LS.set(k + "deckdayqueue", deckDayQueue);
  LS.set(k + "badges", badges); LS.set(k + "badgequeue", badgeQueue);
}
// Alles, was noch hochgeladen werden muss (Lernstand, Tage, Set-Tage, Abzeichen). Fix 16.
function pendingCount(){ return Object.keys(queue).filter(k => !(noFormsDir && isFormsKey(k))).length + Object.keys(dayQueue).length + Object.keys(deckDayQueue).length + Object.keys(badgeQueue).length + Object.keys(pathQueue).length; }
// Belohnungen vom Server holen. Fehler (z. B. Tabelle noch nicht angelegt) stören den Rest nicht.
// Noch nicht hochgeladene Einträge gewinnen; bei Abzeichen gilt das Datum vom Server.
async function refreshRewards(){
  const uid = user.id;
  const [pd, dd, bg, lk, dm] = await Promise.all([
    fetchPracticeDays().catch(e => ({ error: e })),
    fetchAll(() => sb.from("deck_days").select("datum,deck_id,words,points").eq("profile_id", uid).order("datum").order("deck_id")).catch(e => ({ error: e })),
    fetchAll(() => sb.from("badges").select("badge_key,deck_id,earned_at").eq("profile_id", uid).order("badge_key")).catch(e => ({ error: e })),
    // F31: eigene Auswahl (Avatar, Farbe, Titel). Fehlt die Migration, bleibt die Auswahl nur im Gerät.
    sb.from("profiles").select("avatar,theme,title").eq("id", uid).maybeSingle().then(r => r, e => ({ error: e })),
    // F187: Zeitbudget; fehlt die Migration, bleibt der Wert im Gerät oder leer
    sb.from("profiles").select("daily_minutes").eq("id", uid).maybeSingle().then(r => r, e => ({ error: e }))
  ]);
  if (!pd.error) {
    const fresh = {};
    for (const x of pd.data) fresh[x.datum] = { words: x.words, recall_words: x.recall_words, recall_right: x.recall_right, points: x.points, qualified: x.qualified, joker: x.joker };
    for (const [d, x] of Object.entries(dayQueue)) fresh[d] = x;
    days = fresh;
  }
  rewardsFresh = !pd.error;   // Joker nur mit frischen Tagen vom Server verbrauchen
  if (!dd.error) {
    const fresh = {};
    for (const x of dd.data) fresh[x.datum + "|" + x.deck_id] = { words: x.words, points: x.points };
    for (const [k, x] of Object.entries(deckDayQueue)) fresh[k] = x;
    deckDays = fresh;
  }
  if (!bg.error) {
    const fresh = {};
    for (const x of bg.data) fresh[x.badge_key] = { deck_id: x.deck_id, earned_at: x.earned_at };
    for (const [k, x] of Object.entries(badgeQueue)) { if (fresh[k]) delete badgeQueue[k]; else fresh[k] = x; }
    badges = fresh;
  }
  if (!dm.error && dm.data) { dailyMinutes = timeBudgetOk(dm.data.daily_minutes) ? dm.data.daily_minutes : null; LS.set("u." + uid + ".minutes", dailyMinutes); }
  if (!lk.error && lk.data && !lookDirty) { look = { avatar: lk.data.avatar, theme: lk.data.theme, title: lk.data.title }; saveLook(); }
  saveLocal();
}
// Eine Warteschlange hochladen. Nur Einträge, die sich währenddessen nicht geändert haben, werden entfernt.
async function push(table, q, toRow, opts, pick){
  const keys = Object.keys(q).filter(k => !pick || pick(k)); if (!keys.length) return null;
  const sent = { ...q }, now = new Date().toISOString();
  try {
    const { error } = await sb.from(table).upsert(keys.map(k => toRow(k, sent[k], now)), opts);
    if (!error) { for (const k of keys) if (q[k] === sent[k]) delete q[k]; saveLocal(); }
    return error || null;
  } catch (e) { return e; }
}
// F158: Formen-Lernstand (Richtung "forms") braucht migration-verben-formen.sql. Fehlt sie (Fehler 23514 = Prüfregel), bleibt er auf dem Gerät
// und wird beim nächsten Start noch einmal versucht; er zählt bis dahin nicht als wartend.
let noFormsDir = false;
const isFormsKey = k => k.endsWith("|forms") || /\|conj_[a-z]+$/.test(k);   // F162: Konjugation (conj_pres …) hängt an derselben Prüfregel, migration-konjugation.sql
// F31: Auswahl von Avatar, Farbe und Titel hochladen. Zählt nicht als wartendes Ergebnis.
async function pushLook(){
  if (!lookDirty) return;
  const sent = look;
  try {
    const { error } = await sb.rpc("set_look", { p_avatar: sent.avatar, p_theme: sent.theme, p_title: sent.title });
    if (!error && look === sent) { lookDirty = false; saveLook(); }
  } catch (e) {}
}
// F166: Gelesene Geschichten (u.<uid>.storyseen = { id: Zeit }) liegen auch auf dem Server (story_reads), damit Handy und iPad gleich weit sind.
// Warteschlange u.<uid>.storyq = [ids]. Zählt nicht als wartendes Ergebnis; ohne die Migration bleibt alles im Gerät.
function queueStoryRead(id){
  if (!user) return;
  const k = "u." + user.id + ".storyq", q = LS.get(k, []);
  if (!q.includes(id)) { q.push(id); LS.set(k, q); }
  scheduleFlush();
}
async function syncStoryReads(){
  try {
    const uid = user.id, kseen = "u." + uid + ".storyseen", kq = "u." + uid + ".storyq";
    const r = await fetchAll(() => sb.from("story_reads").select("story_id,read_at").eq("profile_id", uid).order("story_id"));
    if (r.error) return;
    const seen = LS.get(kseen, {}), onServer = new Set(r.data.map(x => x.story_id)), known = new Set(stories.map(s => s.id));
    for (const x of r.data) if (!seen[x.story_id]) seen[x.story_id] = Date.parse(x.read_at) || Date.now();
    LS.set(kseen, seen);
    const q = new Set(LS.get(kq, []));
    for (const id of Object.keys(seen)) if (!onServer.has(id) && known.has(id)) q.add(id);   // schon im Gerät gelesen, aber noch nicht gemeldet
    LS.set(kq, [...q].filter(id => !onServer.has(id)));
  } catch (e) {}
}
async function pushStoryReads(){
  if (!user) return;
  try {
    const kq = "u." + user.id + ".storyq", q = LS.get(kq, []).filter(id => stories.some(s => s.id === id));
    if (!q.length) { if (LS.get(kq, []).length) LS.set(kq, []); return; }
    const seen = LS.get("u." + user.id + ".storyseen", {});
    const { error } = await sb.from("story_reads").upsert(q.map(id => ({ profile_id: user.id, story_id: id, read_at: new Date(seen[id] || Date.now()).toISOString() })), { onConflict: "profile_id,story_id", ignoreDuplicates: true });
    if (!error) LS.set(kq, LS.get(kq, []).filter(id => !q.includes(id)));
  } catch (e) {}
}
let flushAgain = false;
async function flush(){
  if (!user) return;
  if (flushing) { flushAgain = true; return; }   // läuft schon ein Speichern, danach noch einmal (sonst bliebe Neues ungespeichert und der Pfadwechsel aus)
  pushLook(); pushAnswerLog(); pushStoryReads();
  if (!pendingCount()) { updateSync(); pathAdvanceSoon(); return; }
  flushing = true;
  const uid = user.id;
  // first_ok geht immer mit (auch leer), damit alle Zeilen eines Stapels dieselben Spalten haben
  await push("progress", queue, (k, r, now) => { const [word_id, direction] = splitKey(k); return { user_id: uid, word_id, direction,
      box: r.box, right_count: r.right_count || 0, wrong_count: r.wrong_count || 0, last_seen: r.last_seen,
      ...(hasChecks ? { checks: r.checks || 0 } : {}), ...(hasFirstOk ? { first_ok: r.first_ok == null ? null : r.first_ok } : {}), updated_at: now }; },
    { onConflict: "user_id,word_id,direction" }, k => !isFormsKey(k));
  if (!noFormsDir && Object.keys(queue).some(isFormsKey)) {
    const fe = await push("progress", queue, (k, r, now) => { const [word_id, direction] = splitKey(k); return { user_id: uid, word_id, direction,
        box: r.box, right_count: r.right_count || 0, wrong_count: r.wrong_count || 0, last_seen: r.last_seen,
        ...(hasChecks ? { checks: r.checks || 0 } : {}), ...(hasFirstOk ? { first_ok: r.first_ok == null ? null : r.first_ok } : {}), updated_at: now }; },
      { onConflict: "user_id,word_id,direction" }, isFormsKey);
    if (fe && fe.code === "23514") noFormsDir = true;
  }
  await push("practice_days", dayQueue, (d, r, now) => ({ profile_id: uid, datum: d, words: r.words, recall_words: r.recall_words || 0, ...(hasRecallRight && r.recall_right != null ? { recall_right: r.recall_right } : {}), points: r.points, qualified: r.qualified, joker: !!r.joker, updated_at: now }),
    { onConflict: "profile_id,datum" });
  await push("deck_days", deckDayQueue, (k, r, now) => { const [datum, deck_id] = splitDay(k); return { profile_id: uid, datum, deck_id, words: r.words, points: r.points, updated_at: now }; },
    { onConflict: "profile_id,datum,deck_id" });
  await push("badges", badgeQueue, (k, r) => ({ profile_id: uid, badge_key: k, deck_id: r.deck_id, earned_at: r.earned_at }),
    { onConflict: "profile_id,badge_key", ignoreDuplicates: true });
  await pushPathDone();   // F87c: erledigte Übungsschritte des Lernpfads
  flushing = false; updateSync();
  if (flushAgain) { flushAgain = false; return flush(); }
  pathAdvanceSoon();   // letzter Pfad-Schritt gespeichert? Dann startet der Folgepfad gleich
}
function scheduleFlush(){ clearTimeout(flushTimer); flushTimer = setTimeout(flush, 1500); }
// Wieder Internet: erst Wartendes hochladen, dann (nicht mitten in einer Runde) neue Vokabeln holen. Ersetzt den früheren Knopf "Neue Vokabeln laden".
window.addEventListener("online", async () => {
  await flush();
  if (user && !S && await refreshFromServer()) { checkBadges(); afterLoad(); }
});
document.addEventListener("visibilitychange", async () => {
  if (document.visibilityState === "hidden") return flush();
  // App wieder geöffnet: neue Vokabeln holen, aber nicht mitten in einer Runde
  if (user && navigator.onLine && !S && await refreshFromServer()) { checkBadges(); afterLoad(); }
});
function updateSync(){
  const n = pendingCount();
  $("sync").hidden = !user;
  $("sync").classList.toggle("pending", n > 0);
  $("syncText").textContent = n ? n + " wartet auf Internet" : "gespeichert";
}

/* ---------- migration from the old offline version ---------- */
function checkMigration(){
  const box = $("migrateBox");
  if (!user || LS.get("u." + user.id + ".migrated", false)) { box.hidden = true; return; }
  const old = (LS.get("profiles", []) || []).filter(p => {
    const d = LS.get("p." + p.id, null); return d && d.progress && Object.keys(d.progress).length;
  });
  if (!old.length) { box.hidden = true; return; }
  const wrap = $("migrateChoices"); wrap.innerHTML = "";
  for (const p of old) {
    const b = document.createElement("button"); b.className = "btn small green"; b.id = "migrate-" + p.id;
    b.textContent = p.name + " übernehmen";
    b.onclick = () => migrateFrom(p.id);
    wrap.append(b);
  }
  const no = document.createElement("button"); no.className = "btn small ghost"; no.id = "migrate-none";
  no.textContent = "Keiner davon";
  no.onclick = () => { LS.set("u." + user.id + ".migrated", true); box.hidden = true; };
  wrap.append(no);
  box.hidden = false;
}
function migrateFrom(localId){
  const d = LS.get("p." + localId, { progress: {} });
  const known = new Map(vocab.map(w => [w.id, w]));
  for (const [id, o] of Object.entries(d.progress || {})) {
    const w = known.get(id); if (!w) continue;
    const box = Math.max(1, Math.min(5, o.box || 1));
    const last_seen = o.lastSeen ? new Date(o.lastSeen).toISOString() : null;
    // wie in migration-richtungen.sql: Stufe gilt für beide Richtungen, Zähler nur beim Abrufen
    if (boxOf(w, "recall") < box) setRow(w, "recall", { box, right_count: o.right || 0, wrong_count: o.wrong || 0, last_seen });
    if (boxOf(w, "recognize") < box) setRow(w, "recognize", { box, right_count: 0, wrong_count: 0, last_seen });
  }
  LS.set("u." + user.id + ".migrated", true);
  saveLocal(); $("migrateBox").hidden = true; renderHome(); flush();
}
