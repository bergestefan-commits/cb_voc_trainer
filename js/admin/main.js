// Vokabelheft – Verwaltung (admin.html): Sets, Lernende, Ranglisten, Import (JSON und Foto), Wörtertabelle.
// Nur für Eltern (Rolle parent); die eigentliche Absicherung macht RLS in der Datenbank.
// Braucht vorher: lib/supabase.js, config.js, js/shared/store.js, dates.js, rules.js.

let me = null, decks = [], access = [], vocab = [], pendingImport = [];
const slug = s => String(s).toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g,"").replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"").slice(0,60) || "wort";
const unitSort = (a,b) => (parseFloat(a)||99) - (parseFloat(b)||99) || String(a).localeCompare(String(b));

function show(which){
  $("view-login").hidden = which !== "login";
  $("view-forgot").hidden = which !== "forgot";
  $("view-newpw").hidden = which !== "newpw";
  $("view-denied").hidden = which !== "denied";
  $("adminArea").hidden = which !== "admin";
  $("logoutBtn").hidden = which === "login" || which === "forgot";
}

/* ---------- auth ---------- */
$("loginForm").onsubmit = async e => {
  e.preventDefault();
  const u = $("userIn").value.trim().toLowerCase();
  $("loginBtn").disabled = true; $("loginError").hidden = true;
  const { data, error } = await sb.auth.signInWithPassword({ email: u.includes("@") ? u : u + "@" + CFG.emailDomain, password: $("pwIn").value });
  $("loginBtn").disabled = false;
  if (error) { $("loginError").textContent = "Anmeldung fehlgeschlagen. Benutzername oder Passwort prüfen."; $("loginError").hidden = false; return; }
  $("pwIn").value = ""; boot(data.user.id);
};
$("logoutBtn").onclick = async () => { await sb.auth.signOut({ scope: "local" }); me = null; $("who").textContent = "Vokabelheft"; show("login"); };

// Passwort vergessen (F43): Link per E-Mail, der Link öffnet diese Seite im "Neues Passwort"-Zustand.
const resetUrl = () => new URL("admin.html", location.href).href;
$("forgotBtn").onclick = () => { $("forgotMsg").hidden = true; show("forgot"); };
$("forgotBack").onclick = () => show("login");
$("forgotForm").onsubmit = async e => {
  e.preventDefault();
  const mail = $("forgotMail").value.trim().toLowerCase(), msg = $("forgotMsg");
  if (!emailOk(mail)) { msg.className = "feedback no"; msg.textContent = "Bitte gib eine gültige E-Mail-Adresse an."; msg.hidden = false; return; }
  $("forgotGo").disabled = true;
  const { error } = await sb.auth.resetPasswordForEmail(mail, { redirectTo: resetUrl() });
  $("forgotGo").disabled = false;
  msg.hidden = false;
  if (error) { msg.className = "feedback no"; msg.textContent = /rate|seconds|too many/i.test(error.message || "") ? "Bitte warte kurz, bevor du es noch einmal versuchst." : "Das hat nicht geklappt. Versuch es später noch einmal."; return; }
  // Immer dieselbe Antwort, egal ob es das Konto gibt.
  msg.className = "feedback ok"; msg.textContent = "Wenn es zu dieser Adresse ein Konto gibt, ist eine E-Mail unterwegs.";
};
let recovering = /type=recovery/.test(location.hash);
sb.auth.onAuthStateChange(ev => { if (ev === "PASSWORD_RECOVERY") { recovering = true; show("newpw"); } });
$("newpwForm").onsubmit = async e => {
  e.preventDefault();
  const pw = $("newPw").value, msg = $("newpwMsg"); msg.hidden = false;
  if (!passwordOk(pw)) { msg.className = "feedback no"; msg.textContent = "Das Passwort braucht mindestens " + PASSWORD_MIN + " Zeichen."; return; }
  $("newpwGo").disabled = true;
  const { data, error } = await sb.auth.updateUser({ password: pw });
  $("newpwGo").disabled = false;
  if (error) { msg.className = "feedback no"; msg.textContent = "Das Passwort konnte nicht gespeichert werden. Der Link ist vielleicht abgelaufen: Fordere einen neuen an."; return; }
  recovering = false; $("newPw").value = ""; msg.hidden = true;
  history.replaceState(null, "", location.pathname);
  boot(data.user.id);
};

async function boot(uid){
  const { data, error } = await sb.from("profiles").select("id,username,display_name,role,account_id,is_operator").eq("id", uid).single();
  if (error || !data) { show("denied"); return; }
  me = data; $("who").textContent = "Angemeldet als " + me.display_name;
  if (!isParentRole(me.role)) { show("denied"); return; }
  show("admin");
  applyOperator();
  await loadDecks(); renderGroupDeckSelect(); loadVocab(); loadInvites(); applyAccountType(); loadGroups();
}

// F41: Sets, Import und Wörtertabelle sind nur für den Betreiber (is_operator).
// Die Wörter selbst werden trotzdem geladen, weil die Übersicht der Lernenden daraus Wortzahlen und Sterne rechnet.
function applyOperator(){
  for (const el of document.querySelectorAll(".operator-only")) el.hidden = !me.is_operator;
}

/* ---------- vocabulary sets ---------- */
// F42: Jedes Set gehört einem Konto. decks = alle für mein Konto sichtbaren Sets (eigene, geteilte, freigeschaltete Premium-Sets),
// shares = Zeilen aus deck_shares. Anträge, Premium und Freischaltungen verwaltet der Betreiber auf betreiber.html.
let hasSharing = true;   // false, solange migration-sets-eigentuemer.sql fehlt (42703): dann verhält sich alles wie vor F42
let shares = [], grants = [], accounts = [], myAccount = null, shareAllParents = false;
const isMine = d => d.owner_account === me.account_id;
const isEditable = d => !!d && isMine(d) && (d.visibility !== "premium" || !!me.is_operator);
const namedCount = d => shares.filter(x => x.deck_id === d.id && x.account_id !== me.account_id).length;
const curDeck = () => decks.find(d => d.id === $("deckFilter").value) || null;
const DECK_COLS = "id,name,lang,lang_name,sort,owner_account,visibility,share_status,source,publisher";
async function loadDecks(){
  let d = await sb.from("decks").select(DECK_COLS).order("sort").order("name");
  if (d.error && d.error.code === "42703") {
    hasSharing = false;
    d = await sb.from("decks").select("id,name,lang,lang_name,sort").order("sort").order("name");
    if (!d.error) d.data = d.data.map(x => ({ ...x, owner_account: me.account_id, visibility: "private", share_status: "none" }));
  } else hasSharing = true;
  const a = await sb.from("deck_access").select("user_id,deck_id,new_per_day");
  if (d.error || a.error) { $("decksBody").innerHTML = '<tr><td colspan="6">Konnte nicht geladen werden: ' + esc((d.error || a.error).message) + "</td></tr>"; return; }
  shares = []; grants = []; accounts = []; myAccount = null;
  if (hasSharing) {
    const [sh, gr, ac] = await Promise.all([
      sb.from("deck_shares").select("deck_id,account_id"),
      sb.from("account_decks").select("account_id,deck_id,source,valid_until"),
      sb.from("accounts").select("id,name,share_code").order("name")
    ]);
    shares = sh.data || []; grants = gr.data || []; accounts = ac.data || [];
    myAccount = accounts.find(x => x.id === me.account_id) || null;
    const st = await sb.from("app_settings").select("share_all_parents").eq("id", true).maybeSingle();
    shareAllParents = !!(st.data && st.data.share_all_parents);
  }
  const ctx = { account: me.account_id, named: new Set(shares.filter(x => x.account_id === me.account_id).map(x => x.deck_id)),
    grants: grants.filter(x => x.account_id === me.account_id), now: new Date() };
  decks = d.data.filter(x => deckVisibleTo(x, ctx));
  access = a.data.filter(x => decks.some(k => k.id === x.deck_id));
  $("accountCodeLine").hidden = !myAccount; if (myAccount) $("accountCode").textContent = myAccount.share_code;
  renderDecks(); renderDeckSelects();
}
function renderDeckSelects(){
  const fill = (id, list) => {
    const sel = $(id), cur = sel.value;
    sel.innerHTML = list.map(d => '<option value="' + esc(d.id) + '">' + esc(d.name) + "</option>").join("");
    sel.value = list.some(d => d.id === cur) ? cur : (list[0] ? list[0].id : "");
  };
  fill("deckFilter", decks);
  fill("importDeck", decks.filter(isEditable));
}
let pendingDeckDelete = null;
function tagHtml(text){
  const cls = text === "Premium" ? "premium" : text === "Antrag läuft" ? "antrag" : text.startsWith("privat") ? "privat" : text === "für alle" ? "neu" : "geteilt";
  return '<span class="tag ' + cls + '">' + esc(text) + "</span>";
}
function renderDecks(){
  const body = $("decksBody"); body.innerHTML = "";
  const mine = decks.filter(isMine), others = decks.filter(d => !isMine(d));
  if (!mine.length) body.innerHTML = '<tr><td colspan="6" class="muted">Noch kein eigenes Set. Leg unten eins an.</td></tr>';
  for (const d of mine) {
    const tr = document.createElement("tr");
    const edit = isEditable(d);
    for (const field of ["name", "lang_name", "lang"]) {
      const td = document.createElement("td");
      if (!edit) { td.textContent = d[field]; tr.append(td); continue; }
      const inp = document.createElement("input");
      inp.value = d[field]; inp.id = "deck-" + field + "-" + d.id; inp.setAttribute("aria-label", field);
      inp.onchange = async () => {
        const v = inp.value.trim(); if (!v) { inp.value = d[field]; return; }
        const { error } = await sb.from("decks").update({ [field]: v }).eq("id", d.id);
        if (error) { inp.value = d[field]; deckMsg("Konnte nicht speichern: " + error.message); }
        else { d[field] = v; deckMsg("Set „" + d.name + "“ gespeichert."); renderDeckSelects(); renderVocab(); loadKids(); }
      };
      td.append(inp); tr.append(td);
    }
    const n = vocab.filter(v => v.deck === d.id).length;
    const count = document.createElement("td"); count.className = "num"; count.textContent = n; tr.append(count);
    const st = document.createElement("td");
    if (hasSharing) {
      const label = deckBadge(d, true, namedCount(d));
      if (edit && d.visibility !== "premium") {
        const sb2 = document.createElement("button"); sb2.type = "button"; sb2.id = "deck-shares-" + d.id; sb2.className = "tagBtn";
        sb2.title = "Anzeigen, mit wem das Set geteilt ist"; sb2.innerHTML = tagHtml(label); sb2.onclick = () => openShareList(d); st.append(sb2);
      } else st.innerHTML = tagHtml(label);
    }
    tr.append(st);
    const td = document.createElement("td"); td.className = "actions";
    const btn = (id, text, cls, fn) => { const b = document.createElement("button"); b.className = "btn small " + cls; b.id = id + "-" + d.id; b.textContent = text; b.onclick = fn; td.append(b, " "); return b; };
    if (hasSharing && edit && d.visibility !== "premium") {
      btn("deck-share", "Teilen", "ghost", () => openShare(d));
    }
    if (edit) {
      const del = btn("deck-del", pendingDeckDelete === d.id ? "Wirklich?" : "Löschen", "danger", async () => {
        if (n) { deckMsg("Im Set „" + d.name + "“ sind noch " + n + " Wörter. Lösch zuerst die Wörter."); return; }
        if (pendingDeckDelete !== d.id) { pendingDeckDelete = d.id; renderDecks(); return; }
        pendingDeckDelete = null;
        const { error } = await sb.from("decks").delete().eq("id", d.id);
        if (error) { deckMsg(error.code === "23503" ? "Das Set wird noch von einer anderen Familie benutzt. Nimm zuerst die Freigabe zurück." : "Konnte nicht löschen: " + error.message); renderDecks(); return; }
        decks = decks.filter(x => x.id !== d.id); access = access.filter(a => a.deck_id !== d.id);
        deckMsg("Set „" + d.name + "“ gelöscht."); renderDecks(); renderDeckSelects(); renderFilter(); renderVocab(); loadKids();
      });
      del.id = "deck-del-" + d.id;
    }
    tr.append(td); body.append(tr);
  }
  // Von anderen geteilt (nur lesen, ohne Namen der anderen Familie)
  $("othersWrap").hidden = !others.length;
  const ob = $("othersBody"); ob.innerHTML = "";
  const named = new Set(shares.filter(x => x.account_id === me.account_id).map(x => x.deck_id));
  for (const d of others) {
    const tr = document.createElement("tr");
    tr.innerHTML = "<td>" + esc(d.name) + "</td><td>" + esc(d.lang_name) + '</td><td class="num">' + vocab.filter(v => v.deck === d.id).length +
      "</td><td>" + tagHtml(deckBadge(d, false, 0)) + "</td>";
    const td = document.createElement("td");
    if (named.has(d.id)) {
      const b = document.createElement("button"); b.className = "btn ghost small"; b.id = "deck-hide-" + d.id; b.textContent = "Nicht mehr anzeigen";
      b.onclick = async () => {
        const { error } = await sb.from("deck_shares").delete().eq("deck_id", d.id).eq("account_id", me.account_id);
        if (error) { deckMsg("Konnte nicht ausblenden: " + error.message); return; }
        deckMsg("Set „" + d.name + "“ ausgeblendet. Die Lernstände bleiben erhalten."); await loadDecks(); loadVocab();
      };
      td.append(b);
    }
    tr.append(td); ob.append(tr);
  }
}
function deckMsg(t){ $("deckMsg").textContent = t; }
$("addDeckForm").onsubmit = async e => {
  e.preventDefault();
  const name = $("deckName").value.trim(), lang_name = $("deckLangName").value.trim(), lang = $("deckLang").value.trim();
  if (!name || !lang_name || !lang) return;
  const taken = new Set(decks.map(d => d.id));
  const id = hasSharing ? newDeckId(me.account_id, name, taken) : (() => { let x = slug(name), i = 2; while (taken.has(x)) x = slug(name) + "-" + i++; return x; })();
  const row = { id, name, lang, lang_name, sort: decks.reduce((m, d) => Math.max(m, d.sort || 0), 0) + 1 };
  if (hasSharing) row.owner_account = me.account_id;
  const { error } = await sb.from("decks").insert(row);
  if (error) { deckMsg(error.code === "23505" ? "Diesen Namen gibt es schon. Nimm einen anderen." : "Konnte nicht anlegen: " + error.message); return; }
  $("deckName").value = ""; $("deckLangName").value = ""; $("deckLang").value = "";
  deckMsg("Set „" + name + "“ angelegt (privat)."); await loadDecks(); loadKids();
};

/* ---------- Teilen (F42) ---------- */
let shareDeck = null, pendingShareDel = null;
function openShare(d){
  shareDeck = d; $("shareOwnCode").textContent = myAccount ? myAccount.share_code : ""; $("shareTitle").textContent = "„" + d.name + "“ mit Familien teilen"; $("shareMsg").textContent = ""; $("shareCode").value = "";
  $("shareDialog").showModal();
}
// Übersicht: mit wem ist das Set geteilt (F79)
function openShareList(d){
  shareDeck = d; pendingShareDel = null; $("shareListTitle").textContent = "„" + d.name + "“ ist geteilt mit"; $("shareListMsg").textContent = "";
  renderShareList(); renderShareAll(); $("shareListDialog").showModal();
}
function renderShareAll(){
  const d = shareDeck, box = $("shareAllActions"); box.innerHTML = "";
  const add = (id, text, fn) => { const b = document.createElement("button"); b.className = "btn ghost small"; b.id = id + "-" + d.id; b.textContent = text; b.onclick = fn; box.append(b, " "); };
  const done = async st => { await setShareStatus(d, st); $("shareListMsg").textContent = $("deckMsg").textContent; renderShareAll(); };
  let text = "Das Set ist privat. Nur Familien, mit denen du es teilst, sehen es.";
  if (d.visibility === "shared") { text = "Das Set ist für alle sichtbar (nur lesen)."; add("deck-pull", "Nicht mehr für alle", () => done("none")); }
  else if (d.share_status === "requested") { text = "Dein Antrag läuft. Der Betreiber prüft das Set."; add("deck-pull", "Antrag zurückziehen", () => done("none")); }
  else {
    if (d.share_status === "rejected") text = "Der Antrag wurde abgelehnt. Das Set ist privat.";
    if (me.is_operator) add("deck-request", "Für alle freigeben", () => done("approved"));
    else if (shareAllParents) add("deck-request", "Für alle freigeben", () => { $("shareListDialog").close(); openRequest(d); });
  }
  $("shareAllText").textContent = text;
}
async function renderShareList(){
  const ul = $("shareList"); ul.innerHTML = "";
  const { data, error } = await sb.rpc("deck_shares_of", { p_deck: shareDeck.id });
  if (error) { $("shareListMsg").textContent = "Konnte die Liste nicht laden: " + error.message; return; }
  if (!data.length) ul.innerHTML = '<li class="muted">Noch mit keiner Familie geteilt.</li>';
  for (const r of data) {
    const li = document.createElement("li");
    li.append("Familie mit Code " + r.share_code + (r.created_at ? " (seit " + new Date(r.created_at).toLocaleDateString("de-DE") + ")" : "") + " ");
    const b = document.createElement("button"); b.className = "btn danger small"; b.id = "share-del-" + r.share_code;
    b.textContent = pendingShareDel === r.share_code ? "Wirklich?" : "Entfernen";
    b.onclick = async () => {
      if (pendingShareDel !== r.share_code) { pendingShareDel = r.share_code; renderShareList(); return; }
      pendingShareDel = null;
      const { error: e2 } = await sb.from("deck_shares").delete().eq("deck_id", shareDeck.id).eq("account_id", r.account_id);
      if (e2) { $("shareListMsg").textContent = "Konnte nicht entfernen: " + e2.message; return; }
      $("shareListMsg").textContent = "Freigabe für die Familie mit Code " + r.share_code + " entfernt."; await refreshShares(); renderShareList();
    };
    li.append(b); ul.append(li);
  }
}
async function refreshShares(){
  const sh = await sb.from("deck_shares").select("deck_id,account_id"); shares = sh.data || []; renderDecks();
}
$("shareForm").onsubmit = async e => {
  e.preventDefault();
  const code = $("shareCode").value.trim().toUpperCase(), msg = $("shareMsg");
  if (!code) return;
  if (!shareNamedAllowed(namedCount(shareDeck))) { msg.textContent = "Mit mehr Familien kannst du dieses Set in deinem Tarif nicht teilen."; return; }
  const { data, error } = await sb.rpc("share_deck_with_code", { p_deck: shareDeck.id, p_code: code });
  if (error) { msg.textContent = "Konnte nicht teilen: " + error.message; return; }
  msg.textContent = { ok: "Geteilt mit der Familie mit Code " + code + ". Sie sieht das Set jetzt unter „Von anderen geteilt“.",
    unbekannt: "Diesen Code gibt es nicht. Bitte prüfe ihn noch einmal.", selbst: "Das ist dein eigener Code.",
    gesperrt: "Zu viele falsche Codes. Versuch es in einer Stunde nochmal." }[data] || "Unbekannte Antwort: " + data;
  if (data === "ok") { $("shareCode").value = ""; await refreshShares(); }
};
$("shareListClose").onclick = () => $("shareListDialog").close();
$("shareListShare").onclick = () => { $("shareListDialog").close(); openShare(shareDeck); };
$("shareClose").onclick = () => $("shareDialog").close();

/* ---------- Für alle freigeben (F42) ---------- */
let requestDeck = null;
function openRequest(d){ requestDeck = d; $("requestOk").checked = false; $("requestGo").disabled = true; $("requestTitle").textContent = "„" + d.name + "“ für alle freigeben"; $("requestDialog").showModal(); }
$("requestOk").onchange = () => { $("requestGo").disabled = !$("requestOk").checked; };
$("requestClose").onclick = () => $("requestDialog").close();
$("requestGo").onclick = async () => { $("requestDialog").close(); await setShareStatus(requestDeck, "requested"); };
async function setShareStatus(d, status){
  const { error } = await sb.from("decks").update({ share_status: status }).eq("id", d.id);
  if (error) { deckMsg("Konnte nicht speichern: " + error.message); return; }
  deckMsg(status === "requested" ? "Antrag gesendet. Der Betreiber prüft das Set." : status === "approved" ? "Das Set ist jetzt für alle sichtbar." : "Das Set ist wieder privat.");
  await loadDecks(); loadKids();
}

$("copyCode").onclick = async () => {
  try { await navigator.clipboard.writeText($("accountCode").textContent); $("copyCode").textContent = "Kopiert"; }
  catch (e) { $("copyCode").textContent = "Markiere den Code und kopiere ihn"; }
  setTimeout(() => { $("copyCode").textContent = "Kopieren"; }, 2000);
};
/* ---------- kids ---------- */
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
/* ---------- Ranglisten (F30) ---------- */
// groups = Gruppen des Kontos (eigene und fremde mit eigenen Mitgliedern), members = Mitglieder pro Gruppe (fremde Familien sehen nur die eigenen Personen).
let groups = [], members = new Map(), ownPeople = [], hasGroups = true, joinPreview = null;
const gmsg = t => { $("groupMsg").textContent = t; };
const GROUP_ERR = e => e && (e.code === "42883" || e.code === "PGRST202") ? "Führe zuerst supabase/migration-ranglisten-gruppen.sql im SQL Editor aus." : "Das hat nicht geklappt: " + (e && e.message || "Fehler");
async function loadGroups(){
  const list = $("groupList");
  const g = await sb.rpc("rank_groups_of_account");
  if (g.error) { hasGroups = false; list.innerHTML = ""; gmsg(GROUP_ERR(g.error)); $("familyGroupBtn").hidden = true; return; }
  hasGroups = true; gmsg("");
  groups = g.data || [];
  const p = await sb.from("profiles").select("id,display_name,role").eq("account_id", me.account_id).order("display_name");
  ownPeople = p.data || [];
  members = new Map();
  await Promise.all(groups.map(async x => { const r = await sb.rpc("rank_group_members_of", { p_group: x.id }); members.set(x.id, r.data || []); }));
  renderGroups(); paintPersonGroups();
}
function groupDeckSelect(cur, onchange){
  const sel = document.createElement("select"); sel.className = "textIn"; sel.setAttribute("aria-label", "Zählt nur dieses Set");
  const opts = [{ id: "", name: "Alle Punkte (alle Sets)" }, ...decks.map(d => ({ id: d.id, name: "Nur " + d.name }))];
  if (cur && !opts.some(o => o.id === cur)) opts.push({ id: cur, name: "Nur ein anderes Set" });
  sel.innerHTML = opts.map(o => '<option value="' + esc(o.id) + '">' + esc(o.name) + "</option>").join("");
  sel.value = cur || ""; if (onchange) sel.onchange = onchange;
  return sel;
}
function renderGroupDeckSelect(){
  const sel = $("groupDeck"); sel.replaceChildren(...groupDeckSelect("").children);
}
function renderGroups(){
  const list = $("groupList"); list.innerHTML = "";
  $("familyGroupBtn").hidden = groups.length > 0 || !ownPeople.some(x => !isParentRole(x.role));
  for (const g of groups) {
    const box = document.createElement("div"); box.className = "sheet groupBox"; box.id = "group-" + g.id;
    const mem = members.get(g.id) || [];
    const head = document.createElement("div"); head.className = "row"; head.style.alignItems = "center";
    if (g.is_owner) {
      const nameIn = document.createElement("input"); nameIn.className = "textIn"; nameIn.maxLength = GROUP_NAME_MAX; nameIn.value = g.name; nameIn.setAttribute("aria-label", "Name der Rangliste"); nameIn.style.flex = "1";
      const deckSel = groupDeckSelect(g.deck_id);
      const en = document.createElement("label"); en.className = "check"; en.innerHTML = '<input type="checkbox"> <span>an</span>'; const enCb = en.querySelector("input"); enCb.checked = g.enabled;
      const save = async () => {
        const nm = nameIn.value.trim();
        if (!nm) { nameIn.value = g.name; return; }
        const { error } = await sb.rpc("update_rank_group", { p_group: g.id, p_name: nm, p_deck: deckSel.value || null, p_enabled: enCb.checked });
        if (error) { gmsg(GROUP_ERR(error)); return loadGroups(); }
        g.name = nm; g.deck_id = deckSel.value || null; g.enabled = enCb.checked; gmsg("„" + nm + "“ gespeichert.");
      };
      nameIn.onchange = save; deckSel.onchange = save; enCb.onchange = save;
      head.append(nameIn, deckSel, en);
    } else {
      const t = document.createElement("b"); t.textContent = g.name; head.append(t);
      const n = document.createElement("span"); n.className = "note"; n.textContent = g.enabled ? "Rangliste einer anderen Familie" : "Rangliste einer anderen Familie (ausgeschaltet)"; head.append(n);
    }
    box.append(head);
    if (g.is_owner) {
      const row = document.createElement("div"); row.className = "row"; row.style.alignItems = "center";
      const lab = document.createElement("span"); lab.className = "note"; lab.textContent = "Gruppen-Code:";
      const code = document.createElement("b"); code.className = "bigCode"; code.style.fontSize = "1.2rem"; code.textContent = g.join_code; code.id = "gcode-" + g.id;
      const copy = document.createElement("button"); copy.type = "button"; copy.className = "btn ghost small"; copy.textContent = "Kopieren";
      copy.onclick = async () => { try { await navigator.clipboard.writeText(g.join_code); copy.textContent = "Kopiert"; } catch (e) { copy.textContent = "Markiere den Code und kopiere ihn"; } setTimeout(() => { copy.textContent = "Kopieren"; }, 2000); };
      const fresh = document.createElement("button"); fresh.type = "button"; fresh.className = "btn ghost small"; fresh.textContent = "Neuer Code";
      fresh.onclick = async () => { const { data, error } = await sb.rpc("regenerate_group_code", { p_group: g.id }); if (error) { gmsg(GROUP_ERR(error)); return; } g.join_code = data; code.textContent = data; gmsg("Neuer Code. Mit dem alten Code kann niemand mehr beitreten, wer schon drin ist, bleibt."); };
      row.append(lab, code, copy, fresh); box.append(row);
    }
    // Mitglieder: eigene Personen mit Haken, fremde (nur für den Eigentümer sichtbar) mit "Entfernen"
    const ul = document.createElement("div"); ul.className = "plainList";
    const mine = new Set(mem.filter(x => x.is_mine).map(x => x.profile_id));
    for (const p of ownPeople) {
      const lab = document.createElement("label"); lab.className = "check";
      const cb = document.createElement("input"); cb.type = "checkbox"; cb.checked = mine.has(p.id); cb.id = "gm-" + g.id + "-" + p.id;
      const sp = document.createElement("span"); sp.textContent = p.display_name + (isParentRole(p.role) ? " (Elternteil)" : "");
      cb.onchange = async () => {
        const { error } = await sb.rpc("set_group_member", { p_group: g.id, p_profile: p.id, p_in: cb.checked });
        if (error) { cb.checked = !cb.checked; gmsg(/voll|54000/.test((error.message || "") + error.code) ? "Die Rangliste ist voll (höchstens " + GROUP_MAX_MEMBERS + " Mitglieder)." : GROUP_ERR(error)); return; }
        await loadGroups();
      };
      lab.append(cb, sp); ul.append(lab);
    }
    for (const x of mem.filter(x => !x.is_mine)) {
      const row = document.createElement("div"); row.className = "row"; row.style.alignItems = "center";
      const sp = document.createElement("span"); sp.textContent = x.display_name + " (andere Familie)";
      const rm = document.createElement("button"); rm.type = "button"; rm.className = "btn ghost small"; rm.textContent = "Entfernen"; rm.id = "gm-rm-" + g.id + "-" + x.profile_id;
      rm.onclick = async () => { const { error } = await sb.rpc("set_group_member", { p_group: g.id, p_profile: x.profile_id, p_in: false }); if (error) { gmsg(GROUP_ERR(error)); return; } await loadGroups(); };
      row.append(sp, rm); ul.append(row);
    }
    box.append(ul);
    const foot = document.createElement("div"); foot.className = "row"; foot.style.alignItems = "center";
    const cnt = document.createElement("span"); cnt.className = "note"; cnt.textContent = g.member_count + " von " + GROUP_MAX_MEMBERS + " Mitgliedern"; foot.append(cnt);
    const del = document.createElement("button"); del.type = "button"; del.className = "btn danger small"; del.id = "group-del-" + g.id;
    if (g.is_owner) {
      del.textContent = "Rangliste löschen";
      let armed = false;
      del.onclick = async () => {
        if (!armed) { armed = true; del.textContent = "Wirklich?"; setTimeout(() => { armed = false; del.textContent = "Rangliste löschen"; }, 4000); return; }
        const { error } = await sb.rpc("delete_rank_group", { p_group: g.id }); if (error) { gmsg(GROUP_ERR(error)); return; }
        gmsg("„" + g.name + "“ gelöscht."); await loadGroups();
      };
    } else {
      del.className = "btn ghost small"; del.textContent = "Mit meinen Personen verlassen";
      del.onclick = async () => {
        for (const id of mine) { const { error } = await sb.rpc("set_group_member", { p_group: g.id, p_profile: id, p_in: false }); if (error) { gmsg(GROUP_ERR(error)); break; } }
        await loadGroups();
      };
    }
    foot.append(del); box.append(foot);
    list.append(box);
  }
}
// Pro Person in der Lernenden-Liste: "In Ranglisten: …" (nur Gruppen, in denen die Person selbst Mitglied ist).
function paintPersonGroups(){
  for (const el of document.querySelectorAll("[data-grp-for]")) {
    const id = el.dataset.grpFor;
    const names = groups.filter(g => (members.get(g.id) || []).some(m => m.profile_id === id)).map(g => g.name);
    el.textContent = ""; if (!hasGroups) continue;
    const a = document.createElement("a"); a.href = "#rankSection"; a.textContent = names.length ? "In Ranglisten: " + names.join(", ") : "In keiner Rangliste"; el.append(a);
  }
}
$("reloadGroups").onclick = async () => { await loadDecks(); loadGroups(); };
$("addGroupForm").onsubmit = async e => {
  e.preventDefault();
  if (groups.filter(g => g.is_owner).length >= GROUP_MAX_PER_ACCOUNT) { gmsg("Ein Konto kann höchstens " + GROUP_MAX_PER_ACCOUNT + " Ranglisten haben."); return; }
  const { error } = await sb.rpc("create_rank_group", { p_name: $("groupName").value.trim(), p_deck: $("groupDeck").value || null, p_profiles: [] });
  if (error) { gmsg(GROUP_ERR(error)); return; }
  $("groupName").value = ""; gmsg("Rangliste angelegt. Hake unten die Personen an, die mitmachen sollen."); await loadGroups();
};
$("familyGroupBtn").onclick = async () => {
  const kids = ownPeople.filter(x => !isParentRole(x.role)).map(x => x.id);
  const name = familyGroupName(myAccount ? myAccount.name : me.display_name);
  const { error } = await sb.rpc("create_rank_group", { p_name: name, p_deck: null, p_profiles: kids });
  if (error) { gmsg(GROUP_ERR(error)); return; }
  gmsg("„" + name + "“ angelegt, alle Kinder machen mit."); await loadGroups();
};
// Beitritt in zwei Schritten: Code prüfen (zeigt den Namen), dann Personen wählen und bestätigen (= Zustimmung der Eltern).
function resetJoin(){ joinPreview = null; $("joinStep2").hidden = true; $("joinOk").checked = false; $("joinGo").disabled = true; }
$("joinGroupForm").onsubmit = async e => {
  e.preventDefault(); resetJoin();
  const code = normGroupCode($("joinCode").value);
  if (!groupCodeOk(code)) { gmsg("Der Code hat 8 Zeichen, zum Beispiel K7M2Q9XA."); return; }
  const { data, error } = await sb.rpc("rank_group_preview", { p_code: code });
  if (error) { gmsg(GROUP_ERR(error)); return; }
  if (data.status === "gesperrt") { gmsg("Zu viele falsche Codes. Bitte versuche es in einer Stunde noch einmal."); return; }
  if (data.status !== "ok") { gmsg("Diesen Code kenne ich nicht."); return; }
  joinPreview = { code, name: data.name };
  $("joinName").textContent = "„" + data.name + "“";
  $("joinInfo").textContent = (data.deck ? "zählt nur " + data.deck + " · " : "") + data.members + (data.members === 1 ? " Mitglied" : " Mitglieder");
  const box = $("joinPeople"); box.innerHTML = "";
  for (const p of ownPeople) {
    const lab = document.createElement("label"); lab.className = "check";
    const cb = document.createElement("input"); cb.type = "checkbox"; cb.value = p.id; cb.className = "joinPick";
    const sp = document.createElement("span"); sp.textContent = p.display_name + (isParentRole(p.role) ? " (Elternteil)" : "");
    lab.append(cb, sp); box.append(lab);
  }
  $("joinStep2").hidden = false; gmsg("");
};
const joinReady = () => { $("joinGo").disabled = !$("joinOk").checked || !document.querySelector(".joinPick:checked"); };
$("joinOk").onchange = joinReady;
$("joinPeople").addEventListener("change", joinReady);
$("joinCancel").onclick = () => { resetJoin(); $("joinCode").value = ""; };
$("joinGo").onclick = async () => {
  if (!joinPreview) return;
  const ids = [...document.querySelectorAll(".joinPick:checked")].map(x => x.value);
  $("joinGo").disabled = true;
  const { data, error } = await sb.rpc("join_group_by_code", { p_code: joinPreview.code, p_profiles: ids });
  if (error) { gmsg(GROUP_ERR(error)); joinReady(); return; }
  if (data === "voll") { gmsg("Die Rangliste ist voll (höchstens " + GROUP_MAX_MEMBERS + " Mitglieder)."); joinReady(); return; }
  if (data !== "ok") { gmsg(data === "gesperrt" ? "Zu viele falsche Codes. Bitte versuche es in einer Stunde noch einmal." : "Diesen Code kenne ich nicht."); joinReady(); return; }
  const nm = joinPreview.name; resetJoin(); $("joinCode").value = ""; gmsg("Beigetreten: „" + nm + "“."); await loadGroups();
};
const STAGE_NAMES = ["neu", "Stufe 1", "Stufe 2", "Stufe 3", "Stufe 4", "Stufe 5", "gelernt"];
// Ein Balken mit Legende pro Richtung (Erkennen, Schreiben).
function stageBar(title, counts){
  const total = counts.reduce((a, b) => a + b, 0);
  const label = title + ": " + counts.map((n, i) => STAGE_NAMES[i] + ": " + n).join(", ");
  return '<div class="note">' + esc(title) + '</div><div class="stages" role="img" aria-label="' + esc(label) + '">' +
    counts.map((n, i) => n ? '<i class="s' + i + '" style="width:' + (n / total * 100) + '%" title="' + esc(STAGE_NAMES[i] + ": " + n) + '"></i>' : "").join("") + "</div>" +
    '<div class="legend">' + counts.map((n, i) => '<span><i class="s' + i + '"></i>' + (i === 0 ? "neu" : i === 6 ? "gelernt" : i) + " <b>" + n + "</b></span>").join("") + "</div>";
}
function stageCell(byDir){
  const td = document.createElement("td");
  if (!byDir.recognize.reduce((a, b) => a + b, 0)) { td.innerHTML = '<span class="muted">kein Set</span>'; return td; }
  td.innerHTML = stageBar("Erkennen", byDir.recognize) + stageBar("Schreiben", byDir.recall);
  return td;
}
// Übersicht aller Lernenden: zuerst die Kinder, darunter abgesetzt die Erwachsenen (Eltern).
// Alle Zeilen werden mit derselben Funktion gebaut (personRow), also mit denselben Regeln.
// Quelle ist profiles (Eltern lesen die Personen des eigenen Kontos).
async function loadKids(){
  const body = $("kidsBody");
  const { data: people, error } = await sb.from("profiles").select("id,username,display_name,role").eq("account_id", me.account_id).order("display_name");
  if (error) { body.innerHTML = '<tr><td colspan="6">Konnte nicht geladen werden: ' + esc(error.message) + "</td></tr>"; return; }
  let rows = [];
  try { rows = await loadAllProgress(); } catch (e) { alertMsg("Lernstand konnte nicht geladen werden: " + (e.message || e)); }
  const boxes = new Map();   // user_id -> Map("word_id|richtung" -> box)
  const lastSeen = new Map();   // user_id -> letzter Zeitpunkt einer gewerteten Übung
  for (const r of rows) {
    if (!boxes.has(r.user_id)) boxes.set(r.user_id, new Map());
    boxes.get(r.user_id).set(r.word_id + "|" + r.direction, r.box);
    if (r.last_seen && (!lastSeen.has(r.user_id) || r.last_seen > lastSeen.get(r.user_id))) lastSeen.set(r.user_id, r.last_seen);
  }
  // Belohnungen: Tagesbonus/Serie (practice_days), Punkte pro Set (deck_days), Abzeichen.
  // Fehlen die Tabellen noch (migration-ebenen.sql nicht ausgeführt), bleibt die Spalte leer.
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
  const ctx = { boxes, lastSeen, by, hasRewards: !!deckRows };
  const kids = people.filter(p => !isParentRole(p.role)), adults = people.filter(p => isParentRole(p.role));
  body.innerHTML = "";
  const group = (title, note) => {
    const tr = document.createElement("tr"); tr.className = "groupRow";
    tr.innerHTML = '<th colspan="6">' + esc(title) + (note ? ' <span class="note">' + esc(note) + "</span>" : "") + "</th>";
    body.append(tr);
  };
  if (adults.length) group("Kinder");
  if (!kids.length) body.insertAdjacentHTML("beforeend", '<tr><td colspan="6" class="muted">Noch keine Kinder angelegt.</td></tr>');
  for (const k of kids) body.append(personRow(k, ctx));
  if (adults.length) {
    group("Erwachsene", "Ohne Häkchen siehst du in der Lern-App alle Sets, mit Häkchen nur die angehakten.");
    for (const k of adults) body.append(personRow(k, ctx));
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
  if (!pinOk(pin)) return kidMsg("Die PIN muss aus genau 6 Ziffern bestehen.");
  const kids = await sb.from("profiles").select("id", { count: "exact", head: true }).eq("account_id", me.account_id).eq("role", "kid");
  if (kids.count != null && !kidAllowed(kids.count)) return kidMsg("Du kannst höchstens " + MAX_KINDER + " Kinder anlegen.");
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
  const pinIn = document.createElement("input"); pinIn.hidden = true; pinIn.maxLength = 6; pinIn.inputMode = "numeric"; pinIn.placeholder = "neue PIN"; pinIn.style.maxWidth = "110px";
  pinIn.setAttribute("aria-label", "Neue PIN für " + k.display_name);
  const pinGo = document.createElement("button"); pinGo.type = "button"; pinGo.className = "btn small"; pinGo.textContent = "Speichern"; pinGo.hidden = true;
  let sure = false;
  pinBtn.onclick = () => { pinIn.hidden = pinGo.hidden = false; pinIn.focus(); sure = false; delBtn.textContent = "Entfernen"; };
  pinGo.onclick = async () => {
    const pin = pinIn.value.trim();
    if (!pinOk(pin)) { note.textContent = "Die PIN muss aus genau 6 Ziffern bestehen."; return; }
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
  $("addKidForm").hidden = single;
  if (single) kidMsg("Dies ist ein Einzelkonto: Du lernst selbst und legst keine Kinder an.");
}

/* ---------- Eltern einladen (F43) ---------- */
let invites = [];
async function loadInvites(){
  const r = await sb.from("invites").select("code,uses,max_uses,expires_at,revoked,account_id,note").eq("account_id", me.account_id).order("created_at", { ascending: false });
  invites = r.error ? [] : r.data;   // ohne migration-registrierung.sql (42P01) bleibt die Liste leer
  $("inviteParent").hidden = !!r.error;
  const open = invites.filter(i => inviteStatus(i) === "offen");
  const ul = $("inviteList"); ul.innerHTML = "";
  for (const i of open) {
    const li = document.createElement("li");
    const span = document.createElement("span");
    span.textContent = i.code + " (gilt bis " + (i.expires_at ? new Date(i.expires_at).toLocaleDateString("de-DE") : "unbefristet") + ")";
    const b = document.createElement("button"); b.type = "button"; b.className = "btn ghost small"; b.textContent = "Widerrufen";
    b.onclick = async () => { b.disabled = true; await sb.rpc("revoke_invite", { p_code: i.code }); $("inviteBox").hidden = true; loadInvites(); };
    li.append(span, b); ul.append(li);
  }
}
const inviteUrl = code => new URL("registrieren.html?code=" + encodeURIComponent(code), location.href).href;
$("inviteParent").onclick = async () => {
  $("inviteParent").disabled = true;
  const { data, error } = await sb.rpc("create_invite", { p_kind: "parent", p_max_uses: 1, p_days: 14, p_note: null });
  $("inviteParent").disabled = false;
  if (error) { kidMsg(/10 offene/.test(error.message || "") ? "Du hast schon 10 offene Codes. Widerrufe zuerst einen." : "Der Code konnte nicht erzeugt werden."); return; }
  $("inviteLink").textContent = inviteUrl(data); $("inviteBox").hidden = false;
  loadInvites();
};
$("inviteCopy").onclick = async () => {
  try { await navigator.clipboard.writeText($("inviteLink").textContent); $("inviteCopy").textContent = "Kopiert"; }
  catch (e) { const r = document.createRange(); r.selectNodeContents($("inviteLink")); const sel = getSelection(); sel.removeAllRanges(); sel.addRange(r); }
  setTimeout(() => { $("inviteCopy").textContent = "Kopieren"; }, 1500);
};

// Eine Zeile für eine Person (Kind oder Elternteil).
function personRow(p, ctx){
  const k = { user_id: p.id, display_name: p.display_name, username: p.username, role: p.role, last_practice: ctx.lastSeen.get(p.id) || null };
  const isAdult = isParentRole(k.role);
  const tr = document.createElement("tr");
  if (isAdult) tr.className = "adultRow";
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
  tr.innerHTML = '<td><input id="name-' + esc(k.user_id) + '" value="' + esc(k.display_name) + '" aria-label="Anzeigename"></td><td>' + esc(k.username) + "</td>";
  if (!isAdult) tr.children[1].append(kidTools(k));
  const grp = document.createElement("div"); grp.className = "note"; grp.dataset.grpFor = k.user_id; tr.children[0].append(grp);   // F30: "In Ranglisten: …"
  tr.append(stageCell(counts));
  const x = ctx.by.get(k.user_id) || { done: new Set(), jokerDays: new Set(), bonus: 0, perDay: {}, deck: new Map(), badges: 0 };
  const rw = document.createElement("td"); rw.className = "num";
  if (!ctx.hasRewards) rw.innerHTML = '<span class="muted" title="Erst migration-ebenen.sql ausführen">–</span>';
  else {
    const pts = x.bonus + [...x.deck.values()].reduce((a, d) => a + d.all, 0), st = streakFrom(dayStateIn(x));
    const jk = jokerStock(x.perDay, d => x.jokerDays.has(d), isoDay());
    rw.innerHTML = esc(st + (st === 1 ? " Tag" : " Tage")) + " Serie<br>Level " + levelOf(pts) + " · " + pts.toLocaleString("de-DE") + " Punkte<br>" +
      x.badges + " Abzeichen · " + jk + " Joker";
  }
  tr.append(rw);
  const lastTd = document.createElement("td"); lastTd.textContent = last; tr.append(lastTd);
  const inp = tr.querySelector("input");
  inp.onchange = async () => {
    const v = inp.value.trim(); if (!v) { inp.value = k.display_name; return; }
    const { error } = await sb.from("profiles").update({ display_name: v }).eq("id", k.user_id);
    if (error) { inp.value = k.display_name; alertMsg("Name konnte nicht gespeichert werden."); } else { k.display_name = v; p.display_name = v; alertMsg("Name gespeichert."); }
  };
  // Pro Set: Zuweisung, Fortschritt, Sterne, Punkte und "Neue pro Tag".
  const sets = document.createElement("td");
  if (noneChosen) sets.insertAdjacentHTML("beforeend", '<div class="note">Keine Auswahl: übt in der App alle Sets (Neue pro Tag: ohne Limit).</div>');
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
  tr.append(sets);
  return tr;
}
$("reloadKids").onclick = async () => { await loadDecks(); loadKids(); };

/* ---------- vocab table ---------- */
let hasExample = true;   // F57: false, solange migration-beispielsatz.sql fehlt
async function loadVocab(){
  let data;
  try {
    // F57: ohne migration-beispielsatz.sql gibt es die Spalte example noch nicht (42703): dann ohne sie laden
    try { data = await loadAll("vocab", "id,deck,unit,en,de,hint,example,sort", ["sort", "id"]); hasExample = true; }
    catch (error) { if (error.code !== "42703") throw error; hasExample = false; data = await loadAll("vocab", "id,deck,unit,en,de,hint,sort", ["sort", "id"]); }
  }
  catch (error) { $("vocabBody").innerHTML = '<tr><td colspan="6">Konnte nicht geladen werden: ' + esc(error.message) + "</td></tr>"; return; }
  vocab = data; $("exampleHead").hidden = !hasExample; $("addExample").hidden = !hasExample; renderFilter(); renderVocab(); renderDecks(); loadKids();
}
function renderFilter(){
  const sel = $("unitFilter"), cur = sel.value;
  const deck = $("deckFilter").value;
  const units = [...new Set(vocab.filter(v => v.deck === deck).map(v => String(v.unit)))].sort(unitSort);
  sel.innerHTML = '<option value="">Alle</option>' + units.map(u => '<option value="' + esc(u) + '">Unit ' + esc(u) + "</option>").join("");
  sel.value = units.includes(cur) ? cur : "";
}
$("unitFilter").onchange = renderVocab;
$("deckFilter").onchange = () => { renderFilter(); renderVocab(); };
let pendingDelete = null;
function renderVocab(){
  const f = $("unitFilter").value, deck = $("deckFilter").value;
  const inDeck = vocab.filter(v => v.deck === deck);
  const list = inDeck.filter(v => !f || String(v.unit) === f);
  const L = (curDeck() || {}).lang_name || "Fremdsprache";
  const canEdit = isEditable(curDeck());
  $("addForm").hidden = !canEdit;
  $("enHead").textContent = L; $("addEn").placeholder = L; $("addEn").setAttribute("aria-label", L);
  $("vocabCount").textContent = "(" + inDeck.length + ")";
  const body = $("vocabBody"); body.innerHTML = "";
  for (const w of list) {
    const tr = document.createElement("tr");
    for (const field of hasExample ? ["unit","en","de","hint","example"] : ["unit","en","de","hint"]) {
      const td = document.createElement("td"); const inp = document.createElement("input");
      inp.value = w[field] || ""; inp.id = field + "-" + w.id; inp.setAttribute("aria-label", field);
      if (!canEdit) { inp.disabled = true; td.append(inp); tr.append(td); continue; }   // geteilte Sets: nur lesen
      if (field === "hint" || field === "example") inp.placeholder = "–";
      if (field === "example") inp.maxLength = EXAMPLE_MAX;
      inp.onchange = async () => {
        // Nur Hinweis und Beispielsatz dürfen leer sein (werden dann entfernt).
        const v = inp.value.trim() || (field === "hint" || field === "example" ? null : ""); if (v === "") { inp.value = w[field]; return; }
        const { error } = await sb.from("vocab").update({ [field]: v }).eq("id", w.id);
        if (error) { inp.value = w[field] || ""; flash(inp, "failed"); alertMsg("Konnte nicht speichern: " + error.message); }
        else { w[field] = v; inp.value = v || ""; flash(inp, "saved"); alertMsg("„" + w.en + "“ gespeichert."); if (field === "unit") renderFilter(); }
      };
      td.append(inp); tr.append(td);
    }
    const td = document.createElement("td"); const del = document.createElement("button");
    if (!canEdit) { tr.append(td); body.append(tr); continue; }
    del.className = "btn danger small"; del.id = "del-" + w.id;
    del.textContent = pendingDelete === w.id ? "Wirklich?" : "Löschen";
    del.onclick = async () => {
      if (pendingDelete !== w.id) { pendingDelete = w.id; renderVocab(); return; }
      pendingDelete = null;
      const { error } = await sb.from("vocab").delete().eq("id", w.id);
      if (error) alertMsg("Konnte nicht löschen: " + error.message);
      else { vocab = vocab.filter(x => x.id !== w.id); alertMsg("„" + w.en + "“ gelöscht. Der Lernstand dazu ist ebenfalls weg."); renderFilter(); renderVocab(); }
    };
    td.append(del); tr.append(td); body.append(tr);
  }
}
function alertMsg(t){ $("vocabMsg").textContent = t; }
function flash(inp, cls){ inp.classList.add(cls); setTimeout(() => inp.classList.remove(cls), 1500); }
// Vokabel-Id: "u<unit>-<wort>", bei Sets mit Kontopräfix (F42) mit dem Präfix davor, z. B. "a7f3-u3-chat"
function newId(unit, en, taken, deck){
  let base = vocabIdPrefix(deck) + "u" + slug(unit) + "-" + slug(en), id = base, i = 2;
  while (taken.has(id)) id = base + "-" + i++;
  taken.add(id); return id;
}
$("addForm").onsubmit = async e => {
  e.preventDefault();
  const unit = $("addUnit").value.trim(), en = $("addEn").value.trim(), de = $("addDe").value.trim(), hint = $("addHint").value.trim() || null, example = $("addExample").value.trim() || null;
  const deck = $("deckFilter").value;
  if (!deck) { alertMsg("Leg zuerst oben ein Vokabelset an."); return; }
  if (!unit || !en || !de) return;
  const taken = new Set(vocab.map(v => v.id));
  const row = { id: newId(unit, en, taken, deck), deck, unit, en, de, hint, sort: nextSort() };
  if (hasExample) row.example = example;
  const { error } = await sb.from("vocab").insert(row);
  if (error) { alertMsg("Konnte nicht hinzufügen: " + error.message); return; }
  vocab.push(row); $("addEn").value = ""; $("addDe").value = ""; $("addHint").value = ""; $("addExample").value = ""; $("addEn").focus();
  alertMsg("„" + en + "“ hinzugefügt."); renderFilter(); renderVocab(); renderDecks();
};
function nextSort(){ return vocab.reduce((m, v) => Math.max(m, v.sort || 0), 0) + 1; }

/* ---------- import ---------- */
function parseImport(){
  let raw = $("importText").value.trim();
  raw = raw.replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/, "");
  const data = JSON.parse(raw);
  let unit = $("importUnit").value.trim();
  let words;
  if (Array.isArray(data)) words = data;
  else if (data && Array.isArray(data.words)) { words = data.words; if (!unit && data.unit != null) unit = String(data.unit); }
  else throw new Error("Unbekanntes Format");
  const deck = $("importDeck").value;
  if (!deck) throw new Error("Es gibt noch kein Vokabelset");
  const inDeck = vocab.filter(v => v.deck === deck);
  const byId = new Map(inDeck.map(v => [v.id, v]));
  const byKey = new Map(inDeck.map(v => [String(v.unit) + "|" + v.en.toLowerCase(), v]));
  const byEn = new Map();
  for (const v of inDeck) { const k = v.en.toLowerCase(); if (!byEn.has(k)) byEn.set(k, v); }
  const taken = new Set(vocab.map(v => v.id));
  const seen = new Set();
  let sort = nextSort();
  const out = [];
  for (const w of words) {
    if (!w || !w.en || !w.de) continue;
    const u = String(w.unit != null && String(w.unit).trim() ? w.unit : unit).trim();
    if (!u) throw new Error("Für „" + w.en + "“ fehlt die Unit. Trag oben eine Unit ein.");
    const en = String(w.en).trim(), de = String(w.de).trim();
    // Hinweis optional. Fehlt das Feld, bleibt ein vorhandener Hinweis erhalten; "" löscht ihn.
    const hasHint = w.hint !== undefined && w.hint !== null;
    const newHint = hasHint ? (String(w.hint).trim() || null) : undefined;
    // Beispielsatz (F57) genauso: fehlt das Feld, bleibt der vorhandene Satz; "" löscht ihn.
    const newExample = hasExample ? importText(w.example, undefined, EXAMPLE_MAX) : null;
    const key = u + "|" + en.toLowerCase();
    if (seen.has(key)) continue; // doppelt in der Liste (z. B. zwei Fotos überlappen)
    seen.add(key);
    const existing = (w.id && byId.get(w.id)) || byKey.get(key);
    if (existing) {
      const hint = hasHint ? newHint : (existing.hint || null);
      const example = hasExample ? importText(w.example, existing.example || null, EXAMPLE_MAX) : null;
      const same = existing.en === en && existing.de === de && String(existing.unit) === u && (existing.hint || null) === hint &&
        (!hasExample || (existing.example || null) === example);
      const row = { id: existing.id, deck, unit: u, en, de, hint, sort: existing.sort };
      if (hasExample) row.example = example;
      out.push({ status: same ? "gleich" : "ändern", use: !same, old: same ? null : existing, row });
      continue;
    }
    const elsewhere = byEn.get(en.toLowerCase());
    const row = { id: w.id && !taken.has(w.id) ? (taken.add(w.id), w.id) : newId(u, en, taken, deck), deck, unit: u, en, de, hint: newHint || null, sort: sort++ };
    if (hasExample) row.example = newExample;
    out.push({ status: elsewhere ? "anderswo" : "neu", use: !elsewhere, old: elsewhere || null, row });
  }
  return out;
}
const STATUS = { neu: "neu", "ändern": "ändern", gleich: "gleich", anderswo: "schon da" };
function renderPreview(){
  const body = $("previewBody"); body.innerHTML = "";
  for (const p of pendingImport) {
    const tr = document.createElement("tr");
    const was = p.old && p.status === "ändern"
      ? '<div class="note">vorher: ' + esc(p.old.en) + " – " + esc(p.old.de) + (p.old.hint ? " (" + esc(p.old.hint) + ")" : "") +
        (p.old.example ? "<br>Satz vorher: " + esc(p.old.example) : "") + "</div>"
      : p.old ? '<div class="note">steht schon in Unit ' + esc(p.old.unit) + ": " + esc(p.old.en) + " – " + esc(p.old.de) + "</div>" : "";
    tr.innerHTML = '<td></td><td><span class="tag ' + esc(p.status) + '">' + esc(STATUS[p.status]) + "</span></td><td>" + esc(p.row.unit) +
      "</td><td>" + esc(p.row.en) + was + "</td><td>" + esc(p.row.de) + "</td><td>" + esc(p.row.hint || "") + "</td><td>" + esc(p.row.example || "") + "</td>";
    if (p.status !== "gleich") {
      const cb = document.createElement("input"); cb.type = "checkbox"; cb.checked = p.use;
      cb.setAttribute("aria-label", "„" + p.row.en + "“ übernehmen");
      cb.onchange = () => { p.use = cb.checked; updateImportBtn(); };
      tr.firstChild.append(cb);
    }
    body.append(tr);
  }
}
function updateImportBtn(){
  const n = pendingImport.filter(p => p.use).length;
  $("importBtn").disabled = !n;
  $("importBtn").textContent = n ? n + " importieren" : "Importieren";
}
$("previewBtn").onclick = () => {
  const msg = $("importMsg");
  try {
    pendingImport = parseImport();
    renderPreview();
    const n = s => pendingImport.filter(p => p.status === s).length;
    msg.className = "feedback info"; msg.hidden = false;
    msg.textContent = n("neu") + " neu, " + n("ändern") + " geändert, " + n("gleich") + " unverändert" +
      (n("anderswo") ? ", " + n("anderswo") + " stehen schon in einer anderen Unit (nicht angehakt)" : "") + ".";
    $("previewWrap").hidden = !pendingImport.length;
    updateImportBtn();
  } catch (e) {
    pendingImport = []; $("importBtn").disabled = true; $("previewWrap").hidden = true;
    msg.className = "feedback no"; msg.hidden = false;
    msg.textContent = "Das konnte ich nicht lesen: " + (e.message || e) + ". Erwartet wird eine JSON-Liste mit en (Fremdsprache) und de, optional unit, hint und example (Beispielsatz).";
  }
};
$("importText").oninput = $("importDeck").onchange = $("importUnit").oninput = () => { $("importBtn").disabled = true; };
$("importBtn").onclick = async () => {
  const rows = pendingImport.filter(p => p.use).map(p => p.row);
  if (!rows.length) return;
  $("importBtn").disabled = true;
  const { error } = await sb.from("vocab").upsert(rows, { onConflict: "id" });
  const msg = $("importMsg"); msg.hidden = false;
  if (error) { msg.className = "feedback no"; msg.textContent = "Import fehlgeschlagen: " + error.message; $("importBtn").disabled = false; return; }
  msg.className = "feedback ok"; msg.textContent = rows.length + " Vokabeln gespeichert. Die Kinder sehen sie beim nächsten Öffnen der App.";
  $("importText").value = ""; $("previewWrap").hidden = true; pendingImport = []; updateImportBtn();
  loadVocab();
};

/* ---------- photo import ---------- */
// Verkleinert das Foto im Browser (spart Upload und Kosten) und gibt JPEG als Base64 zurück.
async function shrink(file){
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((ok, fail) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => fail(new Error("Das Bild konnte nicht geöffnet werden")); i.src = url; });
    const k = Math.min(1, 2000 / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement("canvas");
    c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
    c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
    return c.toDataURL("image/jpeg", 0.85).split(",")[1];
  } finally { URL.revokeObjectURL(url); }
}
async function readPhoto(file, langName){
  const image = await shrink(file);
  const { data, error } = await sb.functions.invoke("vokabeln-foto", { body: { image, media_type: "image/jpeg", lang_name: langName } });
  if (error) {
    let m = "";
    try { m = (await error.context.json()).error; } catch (e) {}
    throw new Error(m || "Die Auswertung ist nicht erreichbar. Ist die Funktion in Supabase eingerichtet?");
  }
  return data;
}
$("photoIn").onchange = async () => {
  const files = [...$("photoIn").files]; $("photoIn").value = "";
  if (!files.length) return;
  const deck = decks.find(d => d.id === $("importDeck").value);
  const msg = $("importMsg"); msg.hidden = false; msg.className = "feedback info";
  if (!deck) { msg.className = "feedback no"; msg.textContent = "Leg zuerst oben ein Vokabelset an."; return; }
  $("photoBtn").classList.add("busy"); $("previewBtn").disabled = true; $("importBtn").disabled = true;
  const words = []; const problems = [];
  for (let i = 0; i < files.length; i++) {
    msg.textContent = "Lese Foto " + (i + 1) + " von " + files.length + " …";
    try {
      const r = await readPhoto(files[i], deck.lang_name);
      for (const w of r.words || []) {
        const o = r.unit ? { unit: r.unit, en: w.en, de: w.de } : { en: w.en, de: w.de };
        if (w.example) o.example = w.example;   // leere Sätze weglassen, damit sie vorhandene nicht löschen (F57)
        words.push(o);
      }
    } catch (e) { problems.push("Foto " + (i + 1) + ": " + (e.message || e)); }
  }
  $("photoBtn").classList.remove("busy"); $("previewBtn").disabled = false;
  if (!words.length) { msg.className = "feedback no"; msg.textContent = problems.join(" ") || "Auf dem Foto habe ich keine Vokabeln gefunden."; return; }
  $("importText").value = JSON.stringify(words, null, 1);
  $("previewBtn").click();
  if (problems.length) msg.textContent += " Achtung: " + problems.join(" ");
  if (words.some(w => !w.unit) && !$("importUnit").value.trim()) {
    msg.className = "feedback no";
    msg.textContent = "Ich konnte auf dem Foto keine Unit erkennen. Trag oben die Unit ein und tipp auf „Vorschau“.";
  }
};

/* ---------- Beispielsätze ergänzen (F57) ---------- */
const EXAMPLE_BATCH = 40;   // so viele Wörter pro Aufruf der Funktion vokabeln-saetze
async function askExamples(langName, words){
  const { data, error } = await sb.functions.invoke("vokabeln-saetze", { body: { lang_name: langName, words } });
  if (error) {
    let m = "";
    try { m = (await error.context.json()).error; } catch (e) {}
    throw new Error(m || "Die Auswertung ist nicht erreichbar. Ist die Funktion vokabeln-saetze in Supabase eingerichtet?");
  }
  return data.words || [];
}
$("exampleBtn").onclick = async () => {
  const msg = $("importMsg"); msg.hidden = false; msg.className = "feedback info";
  if (!hasExample) { msg.className = "feedback no"; msg.textContent = "Führe zuerst migration-beispielsatz.sql in Supabase aus."; return; }
  const deckId = $("deckFilter").value, f = $("unitFilter").value;
  const deck = decks.find(d => d.id === deckId);
  const todo = vocab.filter(v => v.deck === deckId && (!f || String(v.unit) === f) && !(v.example || "").trim());
  if (!deck || !todo.length) { msg.textContent = "Alle Wörter in dieser Auswahl haben schon einen Beispielsatz."; return; }
  $("exampleBtn").disabled = true; $("previewBtn").disabled = true; $("importBtn").disabled = true;
  const done = [], batches = Math.ceil(todo.length / EXAMPLE_BATCH); let problem = "";
  for (let i = 0; i < batches; i++) {
    msg.className = "feedback info"; msg.textContent = "Beispielsätze: Paket " + (i + 1) + " von " + batches + " …";
    const part = todo.slice(i * EXAMPLE_BATCH, (i + 1) * EXAMPLE_BATCH);
    try {
      const res = await askExamples(deck.lang_name, part.map(v => ({ id: v.id, en: v.en, de: v.de, hint: v.hint || "" })));
      const byId = new Map(part.map(v => [v.id, v]));
      for (const r of res) { const v = byId.get(r.id); if (v && r.example) done.push({ id: v.id, unit: String(v.unit), en: v.en, de: v.de, example: r.example }); }
    } catch (e) { problem = e.message || String(e); break; }   // fertige Pakete bleiben erhalten
  }
  $("exampleBtn").disabled = false; $("previewBtn").disabled = false;
  if (!done.length) { msg.className = "feedback no"; msg.textContent = problem || "Claude hat keine Sätze geliefert."; return; }
  $("importDeck").value = deckId;
  $("importText").value = JSON.stringify(done, null, 1);
  $("previewBtn").click();
  const missing = todo.length - done.length;
  if (problem) msg.textContent += " Achtung: " + problem + " Es fehlen noch " + missing + " Wörter, starte „Beispielsätze ergänzen“ später nochmal.";
  else if (missing) msg.textContent += " Für " + missing + " Wörter gab es keinen Satz.";
  msg.scrollIntoView({ block: "nearest" });
};

/* ---------- boot ---------- */
(async () => {
  if (!CFG.supabaseUrl || CFG.supabaseUrl.includes("DEIN-PROJEKT")) { show("denied"); $("view-denied").innerHTML = "<h2>Noch nicht eingerichtet</h2><p class='muted'>In config.js fehlen die Supabase-Daten.</p>"; return; }
  const { data } = await sb.auth.getSession();
  if (recovering) show("newpw");
  else if (data && data.session) boot(data.session.user.id); else show("login");
})();
