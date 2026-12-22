// Vokabelheft – Betreiber-Seite (betreiber.html): Anträge auf Freigabe für alle, Premium-Sets, Freischaltungen pro Konto.
// Nur für den Betreiber (profiles.is_operator); die eigentliche Absicherung macht RLS in der Datenbank.
// Braucht vorher: lib/supabase.js, config.js, js/shared/store.js, dates.js, rules.js.

let publisherName = "Vokabelheft", me = null, decks = [], vocab = [], requests = [], grants = [], accounts = [], kids = [], invites = [], shareAllParents = false;
const isMine = d => d.owner_account === me.account_id;

function show(which){
  $("view-login").hidden = which !== "login";
  $("view-denied").hidden = which !== "denied";
  $("opArea").hidden = which !== "admin";
  $("logoutBtn").hidden = which === "login";
  const nav = document.getElementById("mainNav"); if (nav) nav.hidden = which !== "admin";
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

async function boot(uid){
  const { data, error } = await sb.from("profiles").select("id,username,display_name,role,account_id,is_operator").eq("id", uid).single();
  if (error || !data) { show("denied"); return; }
  me = data; $("who").textContent = "Angemeldet als " + me.display_name;
  if (!me.is_operator) { show("denied"); return; }
  show("admin");
  renderParentNav(me, "");   // F69: Navigation der Eltern-Seiten (Betreiber ist auch Elternteil)
  await load();
}

/* ---------- laden ---------- */
const DECK_COLS = "id,name,lang,lang_name,sort,owner_account,visibility,share_status,source,publisher,starter,level,topic,audience";
async function load(){
  const [d, gr, ac, st, kd] = await Promise.all([
    sb.from("decks").select(DECK_COLS).order("sort").order("name"),
    sb.from("account_decks").select("account_id,deck_id,source,valid_until"),
    sb.from("accounts").select("id,name,share_code,type").order("name"),
    sb.from("app_settings").select("share_all_parents,publisher_name").eq("id", true).maybeSingle(),
    sb.from("profiles").select("id,display_name,account_id").eq("role", "kid").order("display_name")
  ]);
  if (d.error || gr.error || ac.error) {
    const e = d.error || gr.error || ac.error;
    $("requestsBody").innerHTML = '<tr><td colspan="5">Konnte nicht geladen werden: ' + esc(e.message) + (e.code === "42703" || e.code === "42P01" ? " Führe zuerst migration-sets-eigentuemer.sql und migration-set-werkstatt.sql aus." : "") + "</td></tr>";
    return;
  }
  decks = d.data; grants = gr.data; accounts = ac.data;
  shareAllParents = !!(st.data && st.data.share_all_parents); publisherName = (st.data && st.data.publisher_name) || "Vokabelheft";
  $("shareAllToggle").checked = shareAllParents; $("shareAllToggle").disabled = false;
  requests = decks.filter(x => x.share_status === "requested");
  // Wörter nur für die Sets mit Antrag (Wortzahl und Beispiele)
  vocab = [];
  if (requests.length) {
    const ids = requests.map(x => x.id);
    const r = await fetchAll(() => sb.from("vocab").select("id,deck,en,de").in("deck", ids).order("sort").order("id"));
    vocab = r.data || [];
  }
  kids = kd.data || [];
  renderRequests(); renderPremium(); renderMove(); await renderWsDecks();
  await loadInvites();
}

$("shareAllToggle").onchange = async () => {
  const tg = $("shareAllToggle"), v = tg.checked; tg.disabled = true;
  const { error } = await sb.from("app_settings").update({ share_all_parents: v }).eq("id", true);
  tg.disabled = false;
  if (error) { tg.checked = !v; $("requestsMsg").textContent = "Konnte nicht speichern: " + error.message; return; }
  shareAllParents = v; $("requestsMsg").textContent = v ? "Eltern dürfen jetzt „Für alle freigeben“ beantragen." : "Nur du kannst Sets für alle freigeben.";
};

/* ---------- Betreiber: Anträge, Premium, Freischaltungen (F42) ---------- */
const accName = id => (accounts.find(a => a.id === id) || {}).name || "?";
function renderRequests(){
  const body = $("requestsBody"); if (!body) return; body.innerHTML = "";
  if (!requests.length) { body.innerHTML = '<tr><td colspan="5" class="muted">Keine offenen Anträge.</td></tr>'; return; }
  for (const d of requests) {
    const words = vocab.filter(v => v.deck === d.id);
    const tr = document.createElement("tr");
    tr.innerHTML = "<td>" + esc(d.name) + "<br><span class=\"note\">" + esc(d.lang_name) + "</span></td><td>" + esc(accName(d.owner_account)) + '</td><td class="num">' + words.length +
      "</td><td>" + esc(words.slice(0, 5).map(v => v.en + " – " + v.de).join("; ")) + "</td>";
    const td = document.createElement("td");
    for (const [status, text, cls] of [["approved", "Annehmen", "green"], ["rejected", "Ablehnen", "danger"]]) {
      const b = document.createElement("button"); b.className = "btn small " + cls; b.id = "req-" + status + "-" + d.id; b.textContent = text;
      b.onclick = async () => {
        const { error } = await sb.from("decks").update({ share_status: status }).eq("id", d.id);
        if (error) { $("requestsMsg").textContent = "Konnte nicht speichern: " + error.message; return; }
        $("requestsMsg").textContent = "„" + d.name + "“ " + (status === "approved" ? "ist jetzt für alle sichtbar." : "wurde abgelehnt.");
        await load();
      };
      td.append(b, " ");
    }
    tr.append(td); body.append(tr);
  }
}
function renderPremium(){
  if (!me.is_operator) return;
  const mine = decks.filter(isMine), prem = mine.filter(d => d.visibility === "premium");
  const sel = $("premiumDeck"), cur = sel.value;
  sel.innerHTML = mine.map(d => '<option value="' + esc(d.id) + '">' + esc(d.name) + "</option>").join("");
  sel.value = mine.some(d => d.id === cur) ? cur : (mine[0] ? mine[0].id : "");
  const syncForm = () => { const d = mine.find(x => x.id === sel.value); $("premiumKind").value = d && d.visibility === "premium" ? d.source : ""; $("premiumPublisher").value = d && d.publisher || ""; };
  sel.onchange = syncForm; syncForm();
  $("grantAccount").innerHTML = accounts.map(a => '<option value="' + esc(a.id) + '">' + esc(a.name) + "</option>").join("");
  $("grantDeck").innerHTML = prem.map(d => '<option value="' + esc(d.id) + '">' + esc(d.name) + "</option>").join("");
  const body = $("grantsBody"); body.innerHTML = "";
  if (!grants.length) body.innerHTML = '<tr><td colspan="5" class="muted">Noch keine Freischaltungen.</td></tr>';
  for (const g of grants) {
    const d = decks.find(x => x.id === g.deck_id);
    const tr = document.createElement("tr");
    tr.innerHTML = "<td>" + esc(accName(g.account_id)) + "</td><td>" + esc(d ? d.name : g.deck_id) + "</td><td>" + esc(g.source) + "</td><td>" +
      esc(g.valid_until ? new Date(g.valid_until).toLocaleDateString("de-DE") : "unbefristet") + "</td>";
    const td = document.createElement("td"), b = document.createElement("button");
    b.className = "btn danger small"; b.textContent = "Entfernen";
    b.onclick = async () => {
      const { error } = await sb.from("account_decks").delete().eq("account_id", g.account_id).eq("deck_id", g.deck_id);
      if (error) { $("grantMsg").textContent = "Konnte nicht entfernen: " + error.message; return; }
      $("grantMsg").textContent = "Freischaltung entfernt."; await load();
    };
    td.append(b); tr.append(td); body.append(tr);
  }
}
$("premiumForm").onsubmit = async e => {
  e.preventDefault();
  const id = $("premiumDeck").value, kind = $("premiumKind").value;
  if (!id) return;
  const patch = kind ? { visibility: "premium", source: kind, publisher: kind === "licensed" ? ($("premiumPublisher").value.trim() || null) : null }
                     : { visibility: "private" };
  const { error } = await sb.from("decks").update(patch).eq("id", id);
  $("grantMsg").textContent = error ? "Konnte nicht speichern: " + error.message : "Gespeichert.";
  if (!error) await load();
};
$("grantForm").onsubmit = async e => {
  e.preventDefault();
  const row = { account_id: $("grantAccount").value, deck_id: $("grantDeck").value, source: $("grantSource").value };
  if (!row.account_id || !row.deck_id) { $("grantMsg").textContent = "Wähle erst ein Premium-Set aus (oben als Premium speichern)."; return; }
  const until = $("grantUntil").value;
  row.valid_until = until ? new Date(until + "T23:59:59").toISOString() : null;
  const { error } = await sb.from("account_decks").upsert(row, { onConflict: "account_id,deck_id" });
  $("grantMsg").textContent = error ? "Konnte nicht freischalten: " + error.message : "Freigeschaltet.";
  if (!error) await load();
};


/* ---------- Kind in andere Familie verschieben (F72) ---------- */
function renderMove(){
  const kidSel = $("moveKid"), curKid = kidSel.value;
  kidSel.innerHTML = kids.map(k => '<option value="' + esc(k.id) + '">' + esc(k.display_name) + " (" + esc(accName(k.account_id)) + ")</option>").join("");
  if (kids.some(k => k.id === curKid)) kidSel.value = curKid;
  fillTargets();
  kidSel.onchange = () => { fillTargets(); resetMoveBtn(); };
  $("moveTarget").onchange = resetMoveBtn;
}
function fillTargets(){
  const kid = kids.find(k => k.id === $("moveKid").value), sel = $("moveTarget"), cur = sel.value;
  const fams = accounts.filter(a => a.type === "family" && (!kid || a.id !== kid.account_id));
  sel.innerHTML = fams.map(a => '<option value="' + esc(a.id) + '">' + esc(a.name) + "</option>").join("");
  if (fams.some(a => a.id === cur)) sel.value = cur;
  $("moveBtn").disabled = !kid || !fams.length;
}
let moveArmed = false;
function resetMoveBtn(){ moveArmed = false; $("moveBtn").textContent = "Verschieben"; }
$("moveForm").onsubmit = async e => {
  e.preventDefault();
  const kid = kids.find(k => k.id === $("moveKid").value), target = accounts.find(a => a.id === $("moveTarget").value);
  if (!kid || !target) return;
  if (!moveArmed) { moveArmed = true; $("moveBtn").textContent = "Wirklich?"; $("moveMsg").textContent = kid.display_name + " wechselt von „" + accName(kid.account_id) + "“ zu „" + target.name + "“. Zum Bestätigen noch einmal drücken."; return; }
  resetMoveBtn(); $("moveBtn").disabled = true;
  const { data, error } = await sb.rpc("move_person", { p_person: kid.id, p_target: target.id });
  $("moveBtn").disabled = false;
  if (error) { $("moveMsg").textContent = "Konnte nicht verschieben: " + error.message + (error.code === "PGRST202" || error.code === "42883" ? " Führe zuerst migration-person-verschieben.sql aus." : ""); return; }
  const gone = (data && data.removed) || [];
  $("moveMsg").textContent = kid.display_name + " ist jetzt in „" + target.name + "“." + (gone.length ? " Zuweisung entfernt: " + gone.join(", ") + "." : " Alle Zuweisungen bleiben.") +
    (data && data.groups ? " Ranglisten verlassen: " + data.groups + "." : "");
  await load();
};

/* ---------- boot ---------- */
(async () => {
  if (!CFG.supabaseUrl || CFG.supabaseUrl.includes("DEIN-PROJEKT")) { show("denied"); $("view-denied").innerHTML = "<h2>Noch nicht eingerichtet</h2><p class='muted'>In config.js fehlen die Supabase-Daten.</p>"; return; }
  const { data } = await sb.auth.getSession();
  if (data && data.session) boot(data.session.user.id); else show("login");
})();

/* ---------- Einladungscodes (F43) ---------- */
// Braucht migration-registrierung.sql. Der Betreiber sieht alle Codes (RLS), auch die Eltern-Codes der Familien.
async function loadInvites(){
  const r = await sb.from("invites").select("code,kind,account_id,max_uses,uses,expires_at,note,revoked,created_at").order("created_at", { ascending: false });
  const body = $("invitesBody"); if (!body) return;
  if (r.error) { $("inviteMsg").textContent = "Einladungscodes nicht verfügbar: " + r.error.message + (r.error.code === "42P01" ? " Führe zuerst migration-registrierung.sql aus." : ""); $("inviteGo").disabled = true; invites = []; body.innerHTML = ""; return; }
  invites = r.data; $("inviteGo").disabled = false;
  const ac = await sb.from("accounts").select("id,invite_code");   // mit welchem Code ein Konto entstand
  for (const a of ac.data || []) { const x = accounts.find(y => y.id === a.id); if (x) x.invite_code = a.invite_code; }
  renderInvites();
}
const inviteLink = code => new URL("registrieren.html?code=" + encodeURIComponent(code), location.href).href;
function renderInvites(){
  const body = $("invitesBody"); body.innerHTML = "";
  if (!invites.length) { body.innerHTML = '<tr><td colspan="8" class="muted">Noch keine Codes.</td></tr>'; return; }
  for (const i of invites) {
    const st = inviteStatus(i);
    const who = accounts.filter(a => a.invite_code === i.code).map(a => a.name);
    const art = i.account_id ? "Eltern-Code für " + accName(i.account_id) : i.kind === "single" ? "Einzelperson" : "Familie";
    const tr = document.createElement("tr");
    tr.innerHTML = "<td style=\"white-space:nowrap\"><b>" + esc(i.code) + "</b></td><td>" + esc(art) + '</td><td class="num">' + i.uses + " / " + i.max_uses + "</td><td>" +
      esc(i.expires_at ? new Date(i.expires_at).toLocaleDateString("de-DE") : "unbefristet") + "</td><td>" + esc(i.note || "") + "</td><td>" + esc(st) +
      "</td><td>" + esc(who.join(", ")) + '</td><td class="actions"></td>';
    const td = tr.querySelector(".actions");
    if (st === "offen") {
      const cp = document.createElement("button"); cp.type = "button"; cp.className = "btn ghost small"; cp.textContent = "Link kopieren";
      cp.onclick = async () => { try { await navigator.clipboard.writeText(inviteLink(i.code)); cp.textContent = "Kopiert"; } catch (e) { $("inviteMsg").textContent = inviteLink(i.code); } };
      const rv = document.createElement("button"); rv.type = "button"; rv.className = "btn ghost small"; rv.textContent = "Widerrufen";
      rv.onclick = async () => { rv.disabled = true; const x = await sb.rpc("revoke_invite", { p_code: i.code }); if (x.error) $("inviteMsg").textContent = "Konnte nicht widerrufen werden."; loadInvites(); };
      td.append(cp, " ", rv);
    }
    body.append(tr);
  }
}
$("inviteForm").onsubmit = async e => {
  e.preventDefault();
  const uses = Number($("inviteUses").value), days = Number($("inviteDays").value), msg = $("inviteMsg");
  if (!Number.isInteger(uses) || uses < 1 || uses > 1000) { msg.textContent = "Nutzungen: eine ganze Zahl von 1 bis 1000."; return; }
  if (!Number.isInteger(days) || days < 0 || days > 365) { msg.textContent = "Gültigkeit: 0 bis 365 Tage."; return; }
  $("inviteGo").disabled = true;
  const { data, error } = await sb.rpc("create_invite", { p_kind: $("inviteKind").value, p_max_uses: uses, p_days: days, p_note: $("inviteNote").value.trim() || null });
  $("inviteGo").disabled = false;
  if (error) { msg.textContent = "Der Code konnte nicht erzeugt werden: " + error.message; return; }
  $("inviteNote").value = "";
  msg.textContent = "Neuer Code: " + data + ". Link: " + inviteLink(data);
  loadInvites();
};

/* ---------- Set-Werkstatt (F70) ---------- */
let wsDraft = null, wsBriefData = null, wsRounds = 0, wsBusy = false;
$("wsLang").innerHTML = WS_LANGS.map(l => '<option value="' + esc(l.lang) + '">' + esc(l.lang_name) + "</option>").join("");
const wsMsg = t => { $("wsMsg").textContent = t || ""; };
async function wsCall(body){
  const { data, error } = await sb.functions.invoke("vokabeln-set", { body });
  if (error) {
    let m = "";
    try { m = (await error.context.json()).error; } catch (e) {}
    throw new Error(m || "Die Werkstatt ist nicht erreichbar. Ist die Funktion vokabeln-set in Supabase eingerichtet?");
  }
  return data;
}
function wsBusySet(on){
  wsBusy = on;
  for (const id of ["wsGo", "wsSend", "wsCheckBtn", "wsSave"]) $(id).classList.toggle("busy", on);
}
// Fremdwörter aus den eigenen Sets (für den Hinweis "steht schon im Set"), nur gleiche Sprache.
async function wsExisting(lang){
  const ids = decks.filter(d => isMine(d) && d.lang === lang).map(d => d.id), map = new Map();
  if (!ids.length) return map;
  const r = await fetchAll(() => sb.from("vocab").select("id,deck,en").in("deck", ids).order("id"));
  for (const v of r.data || []) { const k = String(v.en).split(" / ")[0].trim().toLowerCase().replace(/\s+/g, " "); if (!map.has(k)) map.set(k, (decks.find(d => d.id === v.deck) || {}).name || v.deck); }
  return map;
}
function wsRender(){
  $("wsDraft").hidden = !wsDraft;
  if (!wsDraft) return;
  $("wsName").value = wsDraft.name;
  $("wsCount").textContent = wsWordCount(wsDraft) + " Wörter in " + wsDraft.units.length + " Units";
  $("wsRounds").textContent = "Runde " + wsRounds + " von " + WS_CHAT_MAX;
  const body = $("wsBody"); body.innerHTML = "";
  wsDraft.units.forEach((u, ui) => {
    const h = document.createElement("tr");
    h.innerHTML = '<th colspan="4" style="text-align:left"></th><th></th>';
    const inp = document.createElement("input"); inp.className = "textIn"; inp.style.fontSize = "1rem"; inp.value = u.name; inp.maxLength = 100; inp.setAttribute("aria-label", "Name der Unit");
    inp.onchange = () => { u.name = inp.value.trim(); };
    h.firstChild.append(inp); body.append(h);
    u.words.forEach((w, wi) => {
      const tr = document.createElement("tr");
      for (const [f, max] of [["en", 100], ["de", 100], ["hint", 200], ["example", 200]]) {
        const td = document.createElement("td"), i = document.createElement("input");
        i.className = "textIn"; i.style.fontSize = "1rem"; i.value = w[f] || ""; i.maxLength = max; i.setAttribute("aria-label", f);
        i.onchange = () => { w[f] = i.value.trim(); };
        td.append(i); tr.append(td);
      }
      const td = document.createElement("td"), b = document.createElement("button");
      b.type = "button"; b.className = "btn ghost small"; b.textContent = "Weg"; b.setAttribute("aria-label", "Wort entfernen");
      b.onclick = () => { u.words.splice(wi, 1); if (!u.words.length) wsDraft.units.splice(ui, 1); wsRender(); };
      td.append(b); tr.append(td); body.append(tr);
    });
  });
}
function wsFindings(errors, warns, extra){
  const ul = $("wsFindings"); ul.innerHTML = "";
  const add = (cls, label, x) => { const li = document.createElement("li"); li.className = cls; li.textContent = label + (x.en ? x.en + ": " : "") + x.text; ul.append(li); };
  errors.forEach(x => add("err", "Fehler: ", x)); warns.forEach(x => add("warn", "Hinweis: ", x)); (extra || []).forEach(x => add("ai", "Claude: ", x));
  if (!errors.length && !warns.length && !(extra || []).length) { const li = document.createElement("li"); li.textContent = "Keine Auffälligkeiten."; ul.append(li); }
}
$("wsForm").onsubmit = async e => {
  e.preventDefault(); if (wsBusy) return;
  wsBriefData = wsBrief({ topic: $("wsTopic").value, lang: $("wsLang").value, level: $("wsLevel").value, audience: $("wsAudience").value, words: $("wsWords").value, units: $("wsUnits").value, notes: $("wsNotes").value });
  if (!wsBriefData.topic) return;
  wsMsg("Claude schreibt den Entwurf … das dauert etwa eine halbe Minute."); wsBusySet(true);
  try {
    const r = await wsCall({ mode: "entwurf", brief: wsBriefData });
    wsDraft = r.draft; wsRounds = 0; $("wsFindings").innerHTML = ""; wsMsg(""); wsRender();
  } catch (err) { wsMsg(err.message); }
  wsBusySet(false);
};
$("wsName").onchange = () => { if (wsDraft) wsDraft.name = $("wsName").value.trim(); };
$("wsChat").onsubmit = async e => {
  e.preventDefault(); if (wsBusy || !wsDraft) return;
  const instruction = $("wsInstr").value.trim(); if (!instruction) return;
  if (wsRounds >= WS_CHAT_MAX) { wsMsg("Mehr als " + WS_CHAT_MAX + " Runden pro Entwurf gibt es nicht. Bearbeite die Tabelle direkt oder starte einen neuen Entwurf."); return; }
  wsMsg("Claude überarbeitet den Entwurf …"); wsBusySet(true);
  try {
    const r = await wsCall({ mode: "aendern", brief: wsBriefData, draft: wsDraft, instruction });
    wsDraft = r.draft; wsRounds++; $("wsInstr").value = ""; $("wsFindings").innerHTML = ""; wsMsg(""); wsRender();
  } catch (err) { wsMsg(err.message); }
  wsBusySet(false);
};
async function wsRunCheck(withClaude){
  if (!wsDraft) return null;
  wsDraft.name = $("wsName").value.trim();
  const local = wsCheck({ ...wsDraft, lang: wsBriefData.lang }, await wsExisting(wsBriefData.lang));
  let extra = [];
  if (withClaude) {
    try {
      const r = await wsCall({ mode: "pruefen", brief: wsBriefData, draft: wsDraft });
      extra = r.findings.map(f => ({ en: f.en, text: f.problem + (f.suggestion ? " Vorschlag: " + f.suggestion : "") }));
    } catch (err) { wsMsg("Die Prüfung durch Claude ging nicht: " + err.message); }
  }
  wsFindings(local.errors, local.warns, extra);
  return local;
}
$("wsCheckBtn").onclick = async () => {
  if (wsBusy || !wsDraft) return;
  wsMsg("Prüfe …"); wsBusySet(true);
  const r = await wsRunCheck(true); if (r) wsMsg(r.errors.length ? "Es gibt Fehler, die vor dem Speichern behoben werden müssen." : "");
  wsBusySet(false);
};
$("wsSave").onclick = async () => {
  if (wsBusy || !wsDraft) return;
  wsBusySet(true); wsMsg("");
  try {
    const r = await wsRunCheck(false);
    if (r.errors.length) { wsMsg("Speichern geht erst, wenn die Fehler behoben sind."); return; }
    const taken = new Set(decks.map(d => d.id));
    const id = newDeckId(me.account_id, wsDraft.name, taken);
    const lang = WS_LANGS.find(l => l.lang === wsBriefData.lang);
    const ins = await sb.from("decks").insert({ id, name: wsDraft.name, lang: lang.lang, lang_name: lang.lang_name,
      sort: decks.reduce((m, d) => Math.max(m, d.sort || 0), 0) + 1, level: wsBriefData.level, topic: wsBriefData.topic || null, audience: wsBriefData.audience });
    if (ins.error) { wsMsg("Konnte das Set nicht anlegen: " + ins.error.message + (ins.error.code === "42703" ? " Führe zuerst migration-set-werkstatt.sql aus." : "")); return; }
    const rows = wsRows(wsDraft, id, []);
    for (let i = 0; i < rows.length; i += 100) {
      const v = await sb.from("vocab").insert(rows.slice(i, i + 100));
      if (v.error) {
        await sb.from("decks").delete().eq("id", id);
        wsMsg("Konnte die Wörter nicht speichern, das Set wurde wieder entfernt: " + v.error.message + (v.error.code === "42703" ? " Führe zuerst migration-beispielsatz.sql aus." : ""));
        return;
      }
    }
    wsMsg("Gespeichert als privater Entwurf „" + wsDraft.name + "“ mit " + rows.length + " Wörtern. Probier ihn in der Kinder-App aus und gib ihn unten für alle frei.");
    wsDraft = null; wsRender(); $("wsFindings").innerHTML = "";
    await load();
  } catch (err) { wsMsg("Fehler: " + err.message); }
  finally { wsBusySet(false); }
};

/* Eigene Sets: freigeben, Starter-Set, zurückziehen */
async function renderWsDecks(){
  const body = $("wsDecksBody"); if (!body) return; body.innerHTML = "";
  $("pubName").value = publisherName;
  renderModels();
  const mine = decks.filter(d => isMine(d) && d.visibility !== "premium");
  if (!mine.length) { body.innerHTML = '<tr><td colspan="6" class="muted">Noch keine eigenen Sets.</td></tr>'; return; }
  const r = await fetchAll(() => sb.from("vocab").select("id,deck").in("deck", mine.map(d => d.id)).order("id"));
  const count = {}; for (const v of r.data || []) count[v.deck] = (count[v.deck] || 0) + 1;
  for (const d of mine) {
    const tr = document.createElement("tr"), shared = d.visibility === "shared";
    tr.innerHTML = "<td>" + esc(d.name) + (d.topic ? '<br><span class="note">' + esc(d.topic) + "</span>" : "") + "</td><td>" + esc(d.lang_name || "") + "</td><td>" + esc(d.level || "") +
      '</td><td class="num">' + (count[d.id] || 0) + "</td><td>" + esc(shared ? (d.starter ? "Starter-Set, für alle" : "für alle") : "privat") + '</td><td class="actions"></td>';
    const td = tr.querySelector(".actions");
    const mk = (text, cls, fn) => { const b = document.createElement("button"); b.type = "button"; b.className = "btn small " + cls; b.textContent = text; b.onclick = () => fn(b); td.append(b, " "); };
    const patch = async (p, okText) => {
      const { error } = await sb.from("decks").update(p).eq("id", d.id);
      if (error) { $("wsDecksMsg").textContent = "Konnte nicht speichern: " + error.message; return; }
      $("wsDecksMsg").textContent = okText; await load();
    };
    if (!shared) {
      mk("Für alle freigeben", "green", () => patch({ share_status: "approved", reviewed_at: new Date().toISOString() }, "„" + d.name + "“ ist jetzt für alle sichtbar."));
      mk("Als Starter-Set freigeben", "green", () => patch({ share_status: "approved", starter: true, reviewed_at: new Date().toISOString() }, "„" + d.name + "“ ist jetzt ein Starter-Set."));
    } else {
      mk(d.starter ? "Kein Starter-Set mehr" : "Zum Starter-Set machen", "ghost", () => patch({ starter: !d.starter }, d.starter ? "Kein Starter-Set mehr." : "Jetzt Starter-Set."));
      mk("Zurückziehen", "danger", b => {
        if (b.dataset.sure !== "1") { b.dataset.sure = "1"; b.textContent = "Wirklich?"; return; }
        patch({ share_status: "none" }, "„" + d.name + "“ ist wieder privat. Familien sehen es nicht mehr.");
      });
    }
    body.append(tr);
  }
}
/* Claude-Modell je Edge Function (app_settings.model_*) */
const MODEL_FUNCS = [["model_foto", "Foto auslesen (vokabeln-foto)"], ["model_saetze", "Beispielsätze (vokabeln-saetze)"], ["model_set", "Set-Werkstatt (vokabeln-set)"]];
const MODEL_PRESETS = [["", "Standard"], ["claude-sonnet-5-6", "Sonnet 5.6 (empfohlen)"], ["claude-haiku-5-5", "Haiku 5.5 (günstig)"], ["claude-opus-5-6", "Opus 5.6 (stark, teuer)"]];
const MODEL_RE = /^claude-[a-z0-9.-]{1,60}$/;
async function renderModels(){
  const body = $("modelBody"); if (!body) return;
  const r = await sb.from("app_settings").select(MODEL_FUNCS.map(f => f[0]).join(",")).eq("id", true).maybeSingle();
  if (r.error) { body.innerHTML = '<tr><td colspan="3">Konnte nicht geladen werden: ' + esc(r.error.message) + (r.error.code === "42703" ? " Führe zuerst migration-modell-einstellung.sql aus." : "") + "</td></tr>"; $("modelForm").querySelector("button").disabled = true; return; }
  body.innerHTML = "";
  for (const [col, label] of MODEL_FUNCS) {
    const cur = (r.data && r.data[col]) || "";
    const preset = MODEL_PRESETS.some(p => p[0] === cur);
    const tr = document.createElement("tr");
    tr.innerHTML = "<td>" + esc(label) + '</td><td><select class="textIn" data-col="' + col + '">' +
      MODEL_PRESETS.map(p => '<option value="' + esc(p[0]) + '"' + (preset && p[0] === cur ? " selected" : "") + ">" + esc(p[1]) + "</option>").join("") +
      '<option value="__own"' + (!preset ? " selected" : "") + '>Eigener Name …</option></select></td>' +
      '<td><input class="textIn" data-own="' + col + '" maxlength="64" placeholder="claude-…" value="' + esc(preset ? "" : cur) + '"' + (preset ? " disabled" : "") + "></td>";
    tr.querySelector("select").onchange = e => { const inp = tr.querySelector("input"); inp.disabled = e.target.value !== "__own"; if (!inp.disabled) inp.focus(); };
    body.append(tr);
  }
}
$("modelForm").onsubmit = async e => {
  e.preventDefault();
  const patch = {};
  for (const [col] of MODEL_FUNCS) {
    const sel = document.querySelector('select[data-col="' + col + '"]');
    let v = sel.value === "__own" ? document.querySelector('input[data-own="' + col + '"]').value.trim() : sel.value;
    if (v && !MODEL_RE.test(v)) { $("modelMsg").textContent = "Modellname ungültig (z. B. claude-sonnet-5-6)."; return; }
    patch[col] = v || null;
  }
  const { error } = await sb.from("app_settings").update(patch).eq("id", true);
  $("modelMsg").textContent = error ? "Konnte nicht speichern: " + error.message + (error.code === "42703" ? " Führe zuerst migration-modell-einstellung.sql aus." : "") : "Gespeichert.";
};
$("pubForm").onsubmit = async e => {
  e.preventDefault();
  const v = $("pubName").value.trim();
  if (!v || v.length > 40) { $("pubMsg").textContent = "Name: 1 bis 40 Zeichen."; return; }
  const { error } = await sb.from("app_settings").update({ publisher_name: v }).eq("id", true);
  if (error) { $("pubMsg").textContent = "Konnte nicht speichern: " + error.message + (error.code === "42703" ? " Führe zuerst migration-set-werkstatt.sql aus." : ""); return; }
  publisherName = v; $("pubMsg").textContent = "Gespeichert.";
};
