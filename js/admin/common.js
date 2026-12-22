// Vokabelheft – gemeinsamer Teil der Eltern-Seiten (F69): Lernende (admin.html), Sets, Vokabeln, Ranglisten.
// Wird nach js/shared/parent.js und vor der jeweiligen Seitendatei (lernende.js, sets.js, vokabeln.js, ranglisten.js) geladen.
// Nur für Eltern (Rolle parent); die eigentliche Absicherung macht RLS in der Datenbank.
// Braucht vorher: lib/supabase.js, config.js, js/shared/store.js, dates.js, rules.js, parent.js.
//
// Die Seitendatei überschreibt bei Bedarf die leeren Funktionen unten (Haken). Eine später geladene Funktion
// gleichen Namens ersetzt die frühere, so rufen die gemeinsamen Lader nur das auf, was die Seite wirklich hat.

let me = null, decks = [], access = [], vocab = [], pendingImport = [];
const slug = s => String(s).toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g,"").replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"").slice(0,60) || "wort";
const unitSort = (a,b) => (parseFloat(a)||99) - (parseFloat(b)||99) || String(a).localeCompare(String(b));

/* ---------- Haken (Standard: nichts tun) ---------- */
function decksLoaded(){}            // nach loadDecks()
function deckLoadError(msg){ alertMsg("Konnte nicht geladen werden: " + msg); }
function vocabLoaded(){}            // nach loadVocab()
function vocabLoadError(msg){ alertMsg("Konnte nicht geladen werden: " + msg); }
function renderDecks(){}
function renderDeckSelects(){}
function renderFilter(){}
function renderVocab(){}
function loadKids(){}
// Meldung in dem Meldungsfeld, das die Seite hat (Lernende: kidMsg, Vokabeln: vocabMsg, Sets: deckMsg).
function alertMsg(t){ const el = $("vocabMsg") || $("kidMsg") || $("deckMsg"); if (el) el.textContent = t; }
function flash(inp, cls){ inp.classList.add(cls); setTimeout(() => inp.classList.remove(cls), 1500); }

/* ---------- vocabulary sets ---------- */
// F42: Jedes Set gehört einem Konto. decks = alle für mein Konto sichtbaren Sets (eigene, geteilte, freigeschaltete Premium-Sets),
// shares = Zeilen aus deck_shares. Anträge, Premium und Freischaltungen verwaltet der Betreiber auf betreiber.html.
let hasSharing = true;   // false, solange migration-sets-eigentuemer.sql fehlt (42703): dann verhält sich alles wie vor F42
let shares = [], grants = [], accounts = [], myAccount = null, shareAllParents = false;
const isMine = d => d.owner_account === me.account_id;
const isEditable = d => !!d && isMine(d) && (d.visibility !== "premium" || !!me.is_operator);
const namedCount = d => shares.filter(x => x.deck_id === d.id && x.account_id !== me.account_id).length;
const DECK_COLS = "id,name,lang,lang_name,sort,owner_account,visibility,share_status,source,publisher,starter";
let publisherName = "";   // F70: Anbietername für Starter-Sets (app_settings.publisher_name)
async function loadDecks(){
  let d = await sb.from("decks").select(DECK_COLS).order("sort").order("name");
  // F70: ohne migration-set-werkstatt.sql fehlt nur "starter" (42703): dann mit den Spalten von F42 laden
  if (d.error && d.error.code === "42703") d = await sb.from("decks").select(DECK_COLS.replace(",starter", "")).order("sort").order("name");
  if (d.error && d.error.code === "42703") {
    hasSharing = false;
    d = await sb.from("decks").select("id,name,lang,lang_name,sort").order("sort").order("name");
    if (!d.error) d.data = d.data.map(x => ({ ...x, owner_account: me.account_id, visibility: "private", share_status: "none" }));
  } else hasSharing = true;
  const a = await sb.from("deck_access").select("user_id,deck_id,new_per_day");
  if (d.error || a.error) { deckLoadError((d.error || a.error).message); return; }
  shares = []; grants = []; accounts = []; myAccount = null;
  if (hasSharing) {
    const [sh, gr, ac] = await Promise.all([
      sb.from("deck_shares").select("deck_id,account_id"),
      sb.from("account_decks").select("account_id,deck_id,source,valid_until"),
      sb.from("accounts").select("id,name,share_code").order("name")
    ]);
    shares = sh.data || []; grants = gr.data || []; accounts = ac.data || [];
    myAccount = accounts.find(x => x.id === me.account_id) || null;
    let st = await sb.from("app_settings").select("share_all_parents,publisher_name").eq("id", true).maybeSingle();
    if (st.error) st = await sb.from("app_settings").select("share_all_parents").eq("id", true).maybeSingle();
    shareAllParents = !!(st.data && st.data.share_all_parents); publisherName = (st.data && st.data.publisher_name) || "";
  }
  const ctx = { account: me.account_id, named: new Set(shares.filter(x => x.account_id === me.account_id).map(x => x.deck_id)),
    grants: grants.filter(x => x.account_id === me.account_id), now: new Date() };
  decks = d.data.filter(x => deckVisibleTo(x, ctx));
  access = a.data.filter(x => decks.some(k => k.id === x.deck_id));
  decksLoaded();
}

/* ---------- Daten laden ---------- */
// Alle Zeilen einer Tabelle holen (seitenweise über fetchAll aus js/shared/store.js). Wirft bei Fehlern.
async function loadAll(table, cols, order){
  const r = await fetchAll(() => { let q = sb.from(table).select(cols); for (const o of order) q = q.order(o); return q; });
  if (r.error) throw r.error;
  return r.data;
}
const loadAllProgress = () => loadAll("progress", "user_id,word_id,direction,box,last_seen", ["user_id", "word_id", "direction"]);
// Serie, Level, Sterne und Joker kommen aus js/shared/rules.js (dieselben Regeln wie in der App).
const dayStateIn = x => d => x.done.has(d) ? "done" : x.jokerDays.has(d) ? "joker" : null;
// Für eine Person und ein Set: Wörter, sicher (Schreiben = 6), Sterne x / y.
function deckStats(deckId, box){
  const list = vocab.filter(v => v.deck === deckId);
  const units = [...new Set(list.map(v => String(v.unit)))];
  const stars = units.reduce((a, u) => a + starsOf(list.filter(v => String(v.unit) === u), box), 0);
  return { words: list.length, secure: list.filter(w => box(w, "recall") >= 6).length, stars, starsMax: units.length * 3 };
}
let hasExample = true;   // F57: false, solange migration-beispielsatz.sql fehlt
async function loadVocab(){
  let data;
  try {
    // F57: ohne migration-beispielsatz.sql gibt es die Spalte example noch nicht (42703): dann ohne sie laden
    try { data = await loadAll("vocab", "id,deck,unit,en,de,hint,example,sort", ["sort", "id"]); hasExample = true; }
    catch (error) { if (error.code !== "42703") throw error; hasExample = false; data = await loadAll("vocab", "id,deck,unit,en,de,hint,sort", ["sort", "id"]); }
  }
  catch (error) { vocabLoadError(error.message); return; }
  vocab = data; vocabLoaded();
}
// Ranglisten-Daten (F30): groups = Gruppen des Kontos (eigene und fremde mit eigenen Mitgliedern), members = Mitglieder pro Gruppe
// (fremde Familien sehen nur die eigenen Personen), ownPeople = Personen des eigenen Kontos.
let groups = [], members = new Map(), ownPeople = [], hasGroups = true;
const GROUP_ERR = e => e && (e.code === "42883" || e.code === "PGRST202") ? "Führe zuerst supabase/migration-ranglisten-gruppen.sql im SQL Editor aus." : "Das hat nicht geklappt: " + (e && e.message || "Fehler");
// Liefert null bei Erfolg, sonst den Fehler (dann ist hasGroups false).
async function fetchGroups(){
  const g = await sb.rpc("rank_groups_of_account");
  if (g.error) { hasGroups = false; groups = []; return g.error; }
  hasGroups = true; groups = g.data || [];
  const p = await sb.from("profiles").select("id,display_name,role").eq("account_id", me.account_id).order("display_name");
  ownPeople = p.data || [];
  members = new Map();
  await Promise.all(groups.map(async x => { const r = await sb.rpc("rank_group_members_of", { p_group: x.id }); members.set(x.id, r.data || []); }));
  return null;
}

/* ---------- Tabellen als Karten am Handy (F69b) ---------- */
// Tabellen mit class="rt" werden unter 720 px zu Karten (style.css). Jede Zelle trägt dafür ihre Spaltenüberschrift als data-label.
// Die Beschriftung läuft von selbst bei jeder Änderung des tbody, die Render-Funktionen müssen nichts davon wissen.
function labelCells(table){
  const heads = [...table.querySelectorAll("thead th")].map(th => th.textContent.trim());
  for (const tr of table.querySelectorAll("tbody tr")) {
    let col = 0;
    for (const td of tr.children) {
      const span = td.colSpan || 1;
      if (span === 1 && td.dataset.label !== (heads[col] || "")) td.dataset.label = heads[col] || "";
      col += span;
    }
  }
}
document.addEventListener("DOMContentLoaded", () => {
  for (const table of document.querySelectorAll("table.rt")) {
    const body = table.tBodies[0]; if (!body) continue;
    const run = () => labelCells(table);
    new MutationObserver(run).observe(body, { childList: true });
    new MutationObserver(run).observe(table.tHead, { childList: true, subtree: true, characterData: true });
    run();
  }
});
