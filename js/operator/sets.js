// Vokabelheft – Betreiber, Seite "Sets" (betreiber-sets.html, F69c): Set-Werkstatt, eigene Sets und Starter-Sets, Anträge auf Freigabe, Premium-Sets.
// Braucht vorher: js/shared/parent.js und js/operator/common.js.

function loadError(msg){ $("requestsMsg").textContent = msg; }
async function pageLoaded(){
  $("shareAllToggle").checked = shareAllParents; $("shareAllToggle").disabled = false;
  renderRequests(); renderPremium(); await renderWsDecks(); await loadPaths();
}

/* ---------- Lernpfade (F87a): Pfad-Datei einlesen, Liste, Löschen ---------- */
let pathTpls = [];
async function loadPaths(){
  const { data, error } = await sb.from("path_templates").select("id,title,lang,level,goal,steps").order("title");
  if (error) { $("pathMsg").textContent = "Pfade konnten nicht geladen werden: " + error.message + (error.code === "42P01" ? " Führe zuerst migration-lernpfad.sql aus." : ""); return; }
  pathTpls = data; renderPaths();
}
function renderPaths(){
  const body = $("pathBody"); body.innerHTML = "";
  if (!pathTpls.length) { body.innerHTML = '<tr><td colspan="5" class="muted">Noch keine Pfade.</td></tr>'; return; }
  for (const t of pathTpls) {
    const tr = document.createElement("tr");
    tr.innerHTML = "<td>" + esc(t.title) + '<br><span class="note">' + esc(t.id) + " · " + esc(t.level) + "</span></td><td>" + esc(t.lang.toUpperCase()) + "</td><td>" + esc(pathGoalName(t.goal)) + '</td><td class="num">' + pathSteps(t).length + "</td>";
    const td = document.createElement("td");
    const load = document.createElement("button"); load.className = "btn ghost small"; load.textContent = "Bearbeiten";
    load.onclick = () => { $("pathJson").value = JSON.stringify({ id: t.id, title: t.title, lang: t.lang, level: t.level, goal: t.goal, steps: t.steps }, null, 2); $("pathJson").scrollIntoView({ block: "center" }); };
    const del = document.createElement("button"); del.className = "btn danger small"; del.id = "pathDel-" + t.id; del.textContent = "Löschen";
    del.onclick = async () => {
      if (del.dataset.sure !== "1") { del.dataset.sure = "1"; del.textContent = "Wirklich? Pfade der Lernenden enden."; return; }
      const { error } = await sb.from("path_templates").delete().eq("id", t.id);
      $("pathMsg").textContent = error ? "Konnte nicht löschen: " + error.message : "„" + t.title + "“ gelöscht.";
      await loadPaths();
    };
    td.append(load, " ", del); tr.append(td); body.append(tr);
  }
}
$("pathSave").onclick = async () => {
  const msg = $("pathMsg");
  let raw = $("pathJson").value.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  let obj; try { obj = JSON.parse(raw); } catch (e) { msg.textContent = "Das ist kein gültiges JSON."; return; }
  // Statt der Set-Id darf der genaue Name des Sets stehen (ohne Groß-/Kleinschreibung), wenn er eindeutig ist.
  if (obj && Array.isArray(obj.steps)) for (const st of obj.steps) {
    if (!st || typeof st.deck !== "string" || decks.some(d => d.id === st.deck)) continue;
    const hit = decks.filter(d => d.name.trim().toLowerCase() === st.deck.trim().toLowerCase());
    if (hit.length === 1) st.deck = hit[0].id;
  }
  const r = pathTemplateCheck(obj, decks.map(d => d.id));
  if (!r.ok) { msg.textContent = r.problem; return; }
  const t = r.value, shared = new Set(decks.filter(d => d.visibility !== "private" || d.starter).map(d => d.id));
  const hidden = [...new Set(t.steps.map(s => s.deck))].filter(id => !shared.has(id));
  $("pathSave").disabled = true;
  const { error } = await sb.from("path_templates").upsert(t, { onConflict: "id" });
  $("pathSave").disabled = false;
  if (error) { msg.textContent = "Konnte nicht speichern: " + error.message + (error.code === "42P01" ? " Führe zuerst migration-lernpfad.sql aus." : ""); return; }
  msg.textContent = "„" + t.title + "“ gespeichert (" + t.steps.length + " Units)." + (hidden.length ? " Achtung: " + hidden.join(", ") + (hidden.length === 1 ? " ist" : " sind") + " nicht für alle Familien sichtbar (kein Starter-Set)." : "");
  await loadPaths();
};

/* ---------- Anträge auf Freigabe für alle (F42) ---------- */
$("shareAllToggle").onchange = async () => {
  const tg = $("shareAllToggle"), v = tg.checked; tg.disabled = true;
  const { error } = await sb.from("app_settings").update({ share_all_parents: v }).eq("id", true);
  tg.disabled = false;
  if (error) { tg.checked = !v; $("requestsMsg").textContent = "Konnte nicht speichern: " + error.message; return; }
  shareAllParents = v; $("requestsMsg").textContent = v ? "Eltern dürfen jetzt „Für alle freigeben“ beantragen." : "Nur du kannst Sets für alle freigeben.";
};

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
/* ---------- Premium-Sets (F42) ---------- */
function renderPremium(){
  if (!me.is_operator) return;
  const mine = decks.filter(isMine), prem = mine.filter(d => d.visibility === "premium");
  const sel = $("premiumDeck"), cur = sel.value;
  sel.innerHTML = mine.map(d => '<option value="' + esc(d.id) + '">' + esc(d.name) + "</option>").join("");
  sel.value = mine.some(d => d.id === cur) ? cur : (mine[0] ? mine[0].id : "");
  const syncForm = () => { const d = mine.find(x => x.id === sel.value); $("premiumKind").value = d && d.visibility === "premium" ? d.source : ""; $("premiumPublisher").value = d && d.publisher || ""; };
  sel.onchange = syncForm; syncForm();
}
$("premiumForm").onsubmit = async e => {
  e.preventDefault();
  const id = $("premiumDeck").value, kind = $("premiumKind").value;
  if (!id) return;
  const patch = kind ? { visibility: "premium", source: kind, publisher: kind === "licensed" ? ($("premiumPublisher").value.trim() || null) : null }
                     : { visibility: "private" };
  const { error } = await sb.from("decks").update(patch).eq("id", id);
  $("premiumMsg").textContent = error ? "Konnte nicht speichern: " + error.message : "Gespeichert.";
  if (!error) await load();
};

/* ---------- Set-Werkstatt (F70) ---------- */
let wsDraft = null, wsBriefData = null, wsRounds = 0, wsBusy = false;
$("wsLang").innerHTML = WS_LANGS.map(l => '<option value="' + esc(l.lang) + '">' + esc(l.lang_name) + "</option>").join("");
// Meldung oben (beim Formular) und unten (bei den Knöpfen), damit sie nach dem Scrollen nicht übersehen wird
const wsMsg = t => { $("wsMsg").textContent = t || ""; $("wsMsg2").textContent = t || ""; };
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
    h.innerHTML = '<th colspan="5" style="text-align:left"></th><th></th>';
    const inp = document.createElement("input"); inp.className = "textIn"; inp.style.fontSize = "1rem"; inp.value = u.name; inp.maxLength = 100; inp.setAttribute("aria-label", "Name der Unit");
    inp.onchange = () => { u.name = inp.value.trim(); };
    h.firstChild.append(inp); body.append(h);
    u.words.forEach((w, wi) => {
      const tr = document.createElement("tr");
      for (const [f, max] of [["en", 100], ["de", 100], ["hint", 200], ["example", 200], ["example_de", 200]]) {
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
  const add = (cls, label, g) => {
    const li = document.createElement("li"); li.className = cls;
    // gleichartige Befunde sind zusammengefasst: "12 Wörter: Steht schon im Set …: a, b, c …"
    li.textContent = g.n > 1 ? label + g.n + " Wörter: " + g.text + " (" + g.shown.join(", ") + (g.words.length > g.shown.length ? ", …" : "") + ")"
                             : label + (g.words[0] ? g.words[0] + ": " : "") + g.text;
    ul.append(li);
  };
  wsGroup(errors).forEach(g => add("err", "Fehler: ", g)); wsGroup(warns).forEach(g => add("warn", "Hinweis: ", g)); wsGroup(extra).forEach(g => add("ai", "Claude: ", g));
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
    if (ins.error) { wsMsg("Das Set wurde nicht gespeichert. Konnte das Set nicht anlegen: " + ins.error.message + (ins.error.code === "42703" ? " Führe zuerst migration-set-werkstatt.sql aus." : "")); return; }
    // Vokabel-Ids tragen das Präfix des Kontos und gelten für alle Sets des Kontos: bestehende Ids dürfen nicht doppelt vergeben werden
    const pre = vocabIdPrefix(id), taken2 = [];
    if (pre) { const old = await fetchAll(() => sb.from("vocab").select("id").like("id", pre + "%").order("id")); if (old.error) throw new Error(old.error.message); (old.data || []).forEach(v => taken2.push(v.id)); }
    const rows = wsRows(wsDraft, id, taken2);
    for (let i = 0; i < rows.length; i += 100) {
      const v = await sb.from("vocab").insert(rows.slice(i, i + 100));
      if (v.error) {
        await sb.from("decks").delete().eq("id", id);
        wsMsg("Das Set wurde nicht gespeichert. Konnte die Wörter nicht speichern, das Set wurde wieder entfernt: " + v.error.message + (v.error.code === "42703" ? " Führe zuerst migration-beispielsatz.sql und migration-satz-uebersetzung.sql aus." : ""));
        return;
      }
    }
    wsMsg("Gespeichert als privater Entwurf „" + wsDraft.name + "“ mit " + rows.length + " Wörtern. Probier ihn in der Kinder-App aus und gib ihn unten für alle frei.");
    wsDraft = null; wsRender(); $("wsFindings").innerHTML = "";
    await load();
  } catch (err) { wsMsg("Das Set wurde nicht gespeichert. Fehler: " + err.message); }
  finally { wsBusySet(false); }
};

/* Eigene Sets: freigeben, Starter-Set, zurückziehen */
async function renderWsDecks(){
  const body = $("wsDecksBody"); if (!body) return; body.innerHTML = "";
  $("pubName").value = publisherName;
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
      if (d.starter) mk("Löschen", "danger", async b => {
        if (count[d.id]) { $("wsDecksMsg").textContent = "Im Set „" + d.name + "“ sind noch " + count[d.id] + " Wörter. Lösch zuerst die Wörter (Seite „Vokabeln“ der Verwaltung)."; return; }
        if (b.dataset.sure !== "1") { b.dataset.sure = "1"; b.textContent = "Wirklich?"; return; }
        const { error } = await sb.from("decks").delete().eq("id", d.id);
        $("wsDecksMsg").textContent = error ? (error.code === "23503" ? "Das Set wird noch von einer anderen Familie benutzt. Nimm zuerst „Kein Starter-Set mehr“ und „Zurückziehen“." : "Konnte nicht löschen: " + error.message) : "Set „" + d.name + "“ gelöscht.";
        if (!error) await load();
      });
      mk("Zurückziehen", "danger", b => {
        if (b.dataset.sure !== "1") { b.dataset.sure = "1"; b.textContent = "Wirklich?"; return; }
        patch({ share_status: "none" }, "„" + d.name + "“ ist wieder privat. Familien sehen es nicht mehr.");
      });
    }
    body.append(tr);
  }
}
$("pubForm").onsubmit = async e => {
  e.preventDefault();
  const v = $("pubName").value.trim();
  if (!v || v.length > 40) { $("pubMsg").textContent = "Name: 1 bis 40 Zeichen."; return; }
  const { error } = await sb.from("app_settings").update({ publisher_name: v }).eq("id", true);
  if (error) { $("pubMsg").textContent = "Konnte nicht speichern: " + error.message + (error.code === "42703" ? " Führe zuerst migration-set-werkstatt.sql aus." : ""); return; }
  publisherName = v; $("pubMsg").textContent = "Gespeichert.";
};


/* ---------- boot ---------- */
parentBoot({ page: "", operatorPage: "sets", operatorOnly: true, onReady: async profile => { me = profile; await load(); } });
