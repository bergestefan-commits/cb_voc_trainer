// Vokabelheft – Übersicht "Alle Sets" auf der Seite Vokabeln (F154, früher sets.html, F69): eigene Sets anlegen, umbenennen, teilen,
// für alle freigeben, löschen; von anderen geteilte Sets. Wird auf vokabeln.html vor vokabeln.js geladen und von dessen decksLoaded() aufgerufen.
// Braucht vorher: js/shared/parent.js und js/admin/common.js.

function deckLoadError(msg){ $("decksBody").innerHTML = '<tr><td colspan="6">Konnte nicht geladen werden: ' + esc(msg) + "</td></tr>"; }
function setsLoaded(){
  loadWaiting();
  renderDecks();
  loadDeckCounts().then(renderDecks);   // Wortzahlen kommen als Zählung, nicht aus der geladenen Wortliste
}
// Set in der Auswahl oben wählen und seine Liste öffnen (Knopf „Öffnen“ in der Übersicht)
function openDeck(id, tab){
  $("deckFilter").value = id; $("deckFilter").onchange(); showTab(tab || "list");
}

let pendingDeckDelete = null, pendingTotal = 0;
// Set samt Wörtern löschen (F151): eine Datenbank-Funktion, ganz oder gar nicht. Gründe für eine Sperre kommen als Fehlertext zurück.
async function deleteDeck(d){
  pendingDeckDelete = null;
  const { data, error } = await sb.rpc("delete_deck_with_words", { p_deck: d.id });
  if (error) {
    const missing = error.code === "42883" || error.code === "PGRST202";
    deckMsg(missing ? "Löschen ist noch nicht eingerichtet (Migration migration-set-loeschen.sql fehlt)." : error.code === "VH006" ? error.message : "Konnte nicht löschen: " + error.message);
    renderDecks(); return;
  }
  decks = decks.filter(x => x.id !== d.id); access = access.filter(a => a.deck_id !== d.id);
  deckMsg("Set „" + d.name + "“ gelöscht" + (data ? " (" + data + (data === 1 ? " Wort)." : " Wörter).") : "."));
  renderDecks(); renderDeckSelects(); renderFilter(); renderVocab(); loadKids();
}
function tagHtml(text){
  const cls = text === "Premium" ? "premium" : text === "Antrag läuft" ? "antrag" : text.startsWith("privat") ? "privat" : text === "für alle" ? "neu" : "geteilt";
  return '<span class="tag ' + cls + '">' + esc(text) + "</span>";
}
function renderDecks(){
  const body = $("decksBody"); body.innerHTML = "";
  const mine = decks.filter(isMine), others = decks.filter(d => !isMine(d));
  if (!mine.length) body.innerHTML = '<tr><td colspan="6" class="muted">Noch kein eigenes Set. Leg hier eins an.</td></tr>';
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
    const count = document.createElement("td"); count.className = "num"; count.textContent = countText(d); tr.append(count);
    const st = document.createElement("td");
    if (hasSharing) {
      const label = deckBadge(d, true, namedCount(d), publisherName);
      if (edit && d.visibility !== "premium" && !d.starter) {
        const sb2 = document.createElement("button"); sb2.type = "button"; sb2.id = "deck-shares-" + d.id; sb2.className = "tagBtn";
        sb2.title = "Anzeigen, mit wem das Set geteilt ist"; sb2.innerHTML = tagHtml(label); sb2.onclick = () => openShareList(d); st.append(sb2);
      } else st.innerHTML = tagHtml(label);
    }
    tr.append(st);
    const td = document.createElement("td"); td.className = "actions";
    const btn = (id, text, cls, fn) => { const b = document.createElement("button"); b.className = "btn small " + cls; b.id = id + "-" + d.id; b.textContent = text; b.onclick = fn; td.append(b, " "); return b; };
    btn("deck-open", "Öffnen", "ghost", () => openDeck(d.id));
    // Starter-Sets gehören dem Betreiber für alle: hier weder teilen noch löschen (Betreiber-Bereich, Seite Sets)
    if (d.starter) { const note = document.createElement("span"); note.className = "muted"; note.textContent = "Starter-Set, vom Betreiber verwaltet"; td.append(note); }
    if (hasSharing && edit && d.visibility !== "premium" && !d.starter) {
      btn("deck-share", "Teilen", "ghost", () => openShare(d));
    }
    if (edit && !d.starter) {
      if (pendingDeckDelete === d.id && pendingTotal > 0) {
        // Set mit Wörtern: Name eintippen, dann geht alles weg (aktive und archivierte Wörter samt Lernstand)
        const box = document.createElement("div"); box.className = "note";
        box.innerHTML = "<b>Set „" + esc(d.name) + "“ samt " + pendingTotal + (pendingTotal === 1 ? " Wort" : " Wörtern") + " löschen?</b> Auch der Lernstand dazu geht verloren. Das geht nicht rückgängig. Tipp zur Bestätigung den Namen des Sets ein:";
        const inp = document.createElement("input"); inp.id = "deck-del-name-" + d.id; inp.setAttribute("aria-label", "Name des Sets zur Bestätigung"); inp.autocomplete = "off";
        const go = btn("deck-del-go", "Endgültig löschen", "danger", () => deleteDeck(d));
        go.disabled = true; inp.oninput = () => { go.disabled = inp.value.trim() !== d.name.trim(); };
        const no = btn("deck-del-no", "Abbrechen", "ghost", () => { pendingDeckDelete = null; renderDecks(); });
        td.prepend(box, inp, " "); td.append(no);
      } else {
        btn("deck-del", pendingDeckDelete === d.id ? "Wirklich?" : "Löschen", "danger", async () => {
          if (pendingDeckDelete !== d.id) {
            // Alle Wörter zählen, auch archivierte (die zählt die Liste oben nicht mit)
            let r = await sb.from("vocab").select("id", { count: "exact", head: true }).eq("deck", d.id);
            if (r.error) { deckMsg("Konnte die Wörter nicht zählen: " + r.error.message); return; }
            pendingDeckDelete = d.id; pendingTotal = r.count || 0; renderDecks();
            if (pendingTotal) deckMsg("Im Set „" + d.name + "“ sind " + pendingTotal + " Wörter. Zum Löschen musst du den Namen des Sets eintippen.");
            return;
          }
          deleteDeck(d);
        });
      }
    }
    tr.append(td); body.append(tr);
  }
  // Von anderen geteilt (nur lesen, ohne Namen der anderen Familie)
  $("othersWrap").hidden = !others.length && !waiting.length;
  const ob = $("othersBody"); ob.innerHTML = "";
  const named = new Set(shares.filter(x => x.account_id === me.account_id).map(x => x.deck_id));
  for (const d of others) {
    const tr = document.createElement("tr");
    tr.innerHTML = "<td>" + esc(d.name) + "</td><td>" + esc(d.lang_name) + '</td><td class="num">' + countText(d) +
      "</td><td>" + tagHtml(deckBadge(d, false, 0, publisherName)) + "</td>";
    const td = document.createElement("td");
    const ob2 = document.createElement("button"); ob2.className = "btn ghost small"; ob2.id = "deck-open-" + d.id; ob2.textContent = "Öffnen"; ob2.onclick = () => openDeck(d.id);
    td.append(ob2, " ");
    if (named.has(d.id)) {
      const b = document.createElement("button"); b.className = "btn ghost small"; b.id = "deck-hide-" + d.id; b.textContent = "Nicht mehr anzeigen";
      b.onclick = () => hideShared(d.id, d.name);
      td.append(b);
    }
    tr.append(td); ob.append(tr);
  }
  // F46a: geteilte Sets, für die im Tarif gerade kein Platz ist (ohne Wörter)
  for (const w of waiting) {
    const tr = document.createElement("tr");
    tr.innerHTML = "<td>" + esc(w.name) + "</td><td>" + esc(w.lang_name) + '</td><td class="num">–</td><td><span class="tag antrag">wartet auf Platz</span></td>';
    const td = document.createElement("td"), b = document.createElement("button");
    b.className = "btn ghost small"; b.id = "deck-hide-" + w.deck_id; b.textContent = "Nicht mehr anzeigen"; b.onclick = () => hideShared(w.deck_id, w.name);
    td.append(b); tr.append(td); ob.append(tr);
  }
  $("waitingNote").hidden = !waiting.length;
}
async function hideShared(id, name){
  const { error } = await sb.from("deck_shares").delete().eq("deck_id", id).eq("account_id", me.account_id);
  if (error) { deckMsg("Konnte nicht ausblenden: " + error.message); return; }
  deckMsg("Set „" + name + "“ ausgeblendet. Die Lernstände bleiben erhalten."); await loadDecks();
}
let waiting = [];
async function loadWaiting(){
  const r = await sb.rpc("waiting_shares");   // fehlt die Funktion (Migration nicht gelaufen), bleibt die Liste leer
  waiting = r.error ? [] : r.data || [];
  renderDecks();
}
function deckMsg(t){
  const el = $("deckMsg"); el.textContent = t; el.setAttribute("role", "alert");
  try { el.scrollIntoView({ block: "nearest", behavior: "smooth" }); } catch (e) { /* ältere Browser */ }
}
$("addDeckForm").onsubmit = async e => {
  e.preventDefault();
  const name = $("deckName").value.trim(), lang_name = $("deckLangName").value.trim(), lang = $("deckLang").value.trim();
  if (!name || !lang_name || !lang) return;
  const taken = new Set(decks.map(d => d.id));
  const id = hasSharing ? newDeckId(me.account_id, name, taken) : (() => { let x = slug(name), i = 2; while (taken.has(x)) x = slug(name) + "-" + i++; return x; })();
  const row = { id, name, lang, lang_name, sort: decks.reduce((m, d) => Math.max(m, d.sort || 0), 0) + 1 };
  if (hasSharing) row.owner_account = me.account_id;
  const { error } = await sb.from("decks").insert(row);
  if (error) { deckMsg(error.code === "23505" ? "Diesen Namen gibt es schon. Nimm einen anderen." : error.code === "VH001" ? error.message + " Möchtest du mehr, schau unter „Mein Konto“." : "Konnte nicht anlegen: " + error.message); return; }
  $("deckName").value = ""; $("deckLangName").value = ""; $("deckLang").value = "";
  deckMsg("Set „" + name + "“ angelegt (privat)."); await loadDecks(); loadKids();
  openDeck(id, "import");   // das neue Set ist gleich gewählt, im Import wartet der nächste Schritt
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
    li.append((r.name ? r.name + " · Code " : "Familie mit Code ") + r.share_code + (r.created_at ? " (seit " + new Date(r.created_at).toLocaleDateString("de-DE") + ")" : "") + " ");
    const b = document.createElement("button"); b.className = "btn danger small"; b.id = "share-del-" + r.share_code;
    b.textContent = pendingShareDel === r.share_code ? "Wirklich?" : "Entfernen";
    b.onclick = async () => {
      if (pendingShareDel !== r.share_code) { pendingShareDel = r.share_code; renderShareList(); return; }
      pendingShareDel = null;
      const { error: e2 } = await sb.from("deck_shares").delete().eq("deck_id", shareDeck.id).eq("account_id", r.account_id);
      if (e2) { $("shareListMsg").textContent = "Konnte nicht entfernen: " + e2.message; return; }
      $("shareListMsg").textContent = "Freigabe für " + (r.name ? r.name : "die Familie mit Code " + r.share_code) + " entfernt."; await refreshShares(); renderShareList();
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

