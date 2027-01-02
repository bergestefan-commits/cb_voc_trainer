// Vokabelheft – Seite "Vokabeln" (vokabeln.html, F69): Wortliste (Reiter "Liste") und Import mit Foto, JSON und Beispielsätzen (Reiter "Import").
// Braucht vorher: js/shared/parent.js und js/admin/common.js.

const curDeck = () => decks.find(d => d.id === $("deckFilter").value) || null;
function renderDeckSelects(){
  const fill = (id, list) => {
    const sel = $(id), cur = sel.value;
    sel.innerHTML = list.map(d => '<option value="' + esc(d.id) + '">' + esc(d.name) + "</option>").join("");
    sel.value = list.some(d => d.id === cur) ? cur : (list[0] ? list[0].id : "");
  };
  fill("deckFilter", decks);
  paintImportDeck();
}
// Import geht in das oben gewählte Set (nur eigene, bearbeitbare Sets).
const importDeckId = () => { const d = curDeck(); return isEditable(d) ? d.id : ""; };
function paintImportDeck(){
  const d = curDeck(), ok = isEditable(d);
  $("importDeckNote").textContent = !d ? "Leg zuerst über „+ Neues Set“ ein Vokabelset an." : ok ? "Import in das Set „" + d.name + "“ (oben wählbar)." : "Das Set „" + d.name + "“ kannst du nicht bearbeiten. Wähle oben ein eigenes Set.";
}
function decksLoaded(){
  setsLoaded(); renderDeckSelects(); renderFilter(); renderVocab();
  // ohne eigenes Set gibt es nichts zu zeigen außer dem Anlegen
  if (!decks.some(isMine) && $("tabSets").hidden) showTab("sets", true);
}
function vocabLoaded(){ paintFormsLabels(); ciLoadLocks().then(paintLock); renderArchiveCount(); $("addForms").hidden = !hasForms; $("addCloze").hidden = !hasCloze; renderFilter(); renderVocab(); }
function vocabLoadError(msg){ $("vocabBody").innerHTML = '<tr><td colspan="6">Konnte nicht geladen werden: ' + esc(msg) + "</td></tr>"; }

/* ---------- Reiter: Liste und Import ---------- */
const TABS = { sets: "tabSets", list: "tabList", stories: "tabStories", import: "tabImport", archive: "tabArchive", log: "tabLog" };
const TAB_BTN = { sets: "allSetsBtn", list: "tabBtnList", stories: "tabBtnStories", import: "tabBtnImport", archive: "tabBtnArchive", log: "tabBtnLog" };
function showTab(which, newDeck){
  for (const k of Object.keys(TABS)) { $(TABS[k]).hidden = k !== which; $(TAB_BTN[k]).setAttribute("aria-pressed", k === which); }
  $("viewTabs").hidden = which === "sets";   // die Reiter gelten für das gewählte Set, die Übersicht zeigt alle
  if (which === "sets") {
    const noOwn = !decks.some(isMine);
    $("newDeckBox").hidden = !(newDeck || noOwn);
    if (newDeck && !noOwn) { try { $("deckName").focus(); } catch (e) {} }
  }
  try { history.replaceState(null, "", which === "list" ? location.pathname : "#" + which); } catch (e) {}
  if (which === "archive") renderArchive();
  if (which === "log") paintLog();
}
$("allSetsBtn").onclick = () => showTab("sets");
$("newSetBtn").onclick = () => showTab("sets", true);
$("tabBtnList").onclick = () => showTab("list");
$("tabBtnStories").onclick = () => showTab("stories");
$("tabBtnImport").onclick = () => showTab("import");
$("tabBtnArchive").onclick = () => showTab("archive");
$("tabBtnLog").onclick = () => showTab("log");

/* ---------- vocab table ---------- */
function renderFilter(){
  const sel = $("unitFilter"), cur = sel.value;
  const deck = $("deckFilter").value;
  const meta = unitMetaOf(deck);
  const units = unitsOrdered(vocab.filter(v => v.deck === deck).map(v => String(v.unit)), meta);
  sel.innerHTML = '<option value="">Alle</option>' + units.map(u => '<option value="' + esc(u) + '">' + esc(unitText(u, meta)) + "</option>").join("");
  sel.value = units.includes(cur) ? cur : "";
  // Vorschläge für die Unit-Felder: vorhandene Units, damit ein Tippfehler keine neue Unit anlegt
  $("unitList").innerHTML = units.map(u => '<option value="' + esc(u) + '"></option>').join("");
  renderUnits(deck, units, meta);
}

/* ---------- Units verwalten (F11): Name, Reihenfolge, Umbenennen ---------- */
let pendingMerge = null;   // { deck, old, neu }: Zusammenlegen wartet auf Bestätigung
function renderUnits(deck, units, meta){
  const d = decks.find(x => x.id === deck), canEdit = isEditable(d), box = $("unitRows");
  $("unitsBox").hidden = !units.length;
  $("unitsHint").textContent = !hasUnitMeta ? "Führe zuerst supabase/migration-unit-namen.sql im SQL Editor aus, dann kannst du Units benennen und sortieren."
    : canEdit ? "Die Nummer ist der Schlüssel der Unit. Änderst du sie, ziehen alle Wörter der Unit mit; gibt es die neue Nummer schon, werden beide zusammengelegt (so behebst du Tippfehler). Name und Reihenfolge sieht auch das Kind."
    : "Dieses Set gehört dir nicht, die Units kannst du nur ansehen.";
  if (hasUnitMeta && canEdit) $("unitsHint").textContent += hasUnitTags ? " Niveau und Themen helfen auf der Seite „Lernpfade“, einen Pfad zum Ziel vorzuschlagen." : " Für Niveau und Themen führe supabase/migration-unit-themen.sql im SQL Editor aus.";
  box.innerHTML = "";
  tagAiPaint(deck, canEdit && hasUnitMeta && hasUnitTags);
  if (!hasUnitMeta) return;
  const m = unitMetaMap(meta), tags = unitTagMap(meta);
  units.forEach((u, i) => {
    const n = vocab.filter(v => v.deck === deck && String(v.unit) === u).length;
    const row = document.createElement("div"); row.className = "row"; row.style.alignItems = "center";
    const mk = (txt, label, fn, dis) => { const b = document.createElement("button"); b.type = "button"; b.className = "btn ghost small"; b.textContent = txt; b.setAttribute("aria-label", label); b.disabled = dis; b.onclick = fn; return b; };
    const num = document.createElement("input"); num.className = "textIn"; num.style.maxWidth = "90px"; num.value = u; num.maxLength = UNIT_MAX; num.setAttribute("aria-label", "Nummer der Unit " + u); num.id = "unitNum-" + u;
    const name = document.createElement("input"); name.className = "textIn"; name.style.flex = "1"; name.style.minWidth = "140px"; name.maxLength = UNIT_MAX;
    name.placeholder = "Name (optional)"; name.value = (m[u] || {}).title || ""; name.setAttribute("aria-label", "Name der Unit " + u); name.id = "unitName-" + u;
    const cnt = document.createElement("span"); cnt.className = "note"; cnt.textContent = n + (n === 1 ? " Wort" : " Wörter");
    if (!canEdit) { num.disabled = name.disabled = true; row.append(num, name, cnt); box.append(row); box.append(tagRow(deck, u, tags[u], false)); return; }
    num.onchange = () => renameUnit(deck, u, num);
    name.onchange = () => saveUnitName(deck, u, name);
    row.append(mk("↑", "Unit " + u + " nach oben", () => moveUnit(deck, units, u, -1), i === 0), mk("↓", "Unit " + u + " nach unten", () => moveUnit(deck, units, u, 1), i === units.length - 1), num, name, cnt);
    if (pendingMerge && pendingMerge.deck === deck && pendingMerge.old === u) {
      const q = document.createElement("span"); q.className = "note"; q.textContent = "Unit " + pendingMerge.neu + " gibt es schon. Zusammenlegen?";
      row.append(q, mk("Ja, zusammenlegen", "Zusammenlegen bestätigen", () => { const p = pendingMerge; pendingMerge = null; doRename(p.deck, p.old, p.neu); }), mk("Nein", "Abbrechen", () => { pendingMerge = null; renderFilter(); }));
    }
    box.append(row);
    box.append(tagRow(deck, u, tags[u], true));
  });
}
// F107: Niveau und Themen einer Unit (Grundlage für den Pfad-Vorschlag auf der Seite Lernpfade)
function tagRow(deck, u, tag, canEdit){
  const wrap = document.createElement("div"); wrap.className = "unitTags"; wrap.id = "unitTags-" + u;
  if (!hasUnitTags) { wrap.hidden = true; return wrap; }
  tag = tag || { topics: [], level: null };
  const level = document.createElement("select"); level.id = "unitLevel-" + u; level.setAttribute("aria-label", "Niveau der Unit " + u); level.disabled = !canEdit;
  level.add(new Option("Niveau", "")); for (const l of WS_LEVELS) level.add(new Option(l, l)); level.value = tag.level || "";
  const det = document.createElement("details"); det.className = "pick";
  const sum = document.createElement("summary"); sum.className = "textIn"; sum.id = "unitTopicsSum-" + u;
  const paint = () => { sum.textContent = tag.topics.length ? "Themen: " + tag.topics.map(topicName).join(", ") : "Themen wählen (für den Pfad-Vorschlag)"; };
  paint();
  det.append(sum);
  const chips = document.createElement("div"); chips.className = "row"; chips.style.flexWrap = "wrap";
  const boxes = {};
  for (const [id, name] of Object.entries(PATH_TOPICS)) {
    const l = document.createElement("label"); l.className = "note"; l.style.whiteSpace = "nowrap";
    const c = document.createElement("input"); c.type = "checkbox"; c.id = "unitTopic-" + u + "-" + id; c.checked = tag.topics.includes(id); c.disabled = !canEdit; boxes[id] = c;
    l.append(c, " " + name); chips.append(l);
  }
  const msg = document.createElement("span"); msg.className = "note"; msg.setAttribute("role", "status");
  const save = async () => {
    const topics = Object.keys(boxes).filter(id => boxes[id].checked);
    if (topics.length > UNIT_TOPICS_MAX) { msg.textContent = "Höchstens " + UNIT_TOPICS_MAX + " Themen je Unit."; return false; }
    const row = { deck_id: deck, unit: u, topics, level: level.value || null };
    const { error } = await upsertUnits([row]);
    if (error) { msg.textContent = "Konnte nicht speichern: " + error.message; return false; }
    tag = { topics, level: row.level }; setUnitMeta([row]); paint(); msg.textContent = "Gespeichert."; return true;
  };
  level.onchange = save;
  for (const c of Object.values(boxes)) c.onchange = async () => { if (!(await save())) c.checked = !c.checked; };
  chips.append(msg);
  const guess = document.createElement("button"); guess.type = "button"; guess.className = "btn ghost small"; guess.id = "unitGuess-" + u; guess.textContent = "Themen aus dem Namen ableiten"; guess.hidden = !canEdit;
  guess.onclick = async () => {
    const t = (unitMetaMap(unitMetaOf(deck))[u] || {}).title, g = topicsFromTitle(t);
    if (!g.length) { msg.textContent = t ? "Aus dem Namen lässt sich nichts ableiten." : "Die Unit hat noch keinen Namen."; return; }
    for (const id of Object.keys(boxes)) boxes[id].checked = g.includes(id);
    await save();
  };
  det.append(chips, guess);
  const row = document.createElement("div"); row.className = "row"; row.style.alignItems = "center"; row.style.marginLeft = "12px";
  row.append(level, det); wrap.append(row);
  return wrap;
}
function upsertUnits(rows){ return sb.from("deck_units").upsert(rows, { onConflict: "deck_id,unit" }); }
function setUnitMeta(rows){ for (const r of rows) { const i = unitMeta.findIndex(x => x.deck_id === r.deck_id && x.unit === r.unit); if (i >= 0) unitMeta[i] = { ...unitMeta[i], ...r }; else unitMeta.push({ title: null, sort: null, ...r }); } }
// Import-Vorschau: Unit, die es im Set noch nicht gibt (Hinweis gegen Tippfehler, F11)
const isNewUnit = r => vocab.some(v => v.deck === r.deck) && !vocab.some(v => v.deck === r.deck && String(v.unit) === String(r.unit));
async function saveUnitName(deck, u, inp){
  const bad = inp.value.trim() ? unitNameProblem(inp.value) : null;
  if (bad) { inp.value = ((unitMetaMap(unitMetaOf(deck))[u] || {}).title) || ""; alertMsg(bad); return; }
  const old = unitMetaOf(deck).find(r => r.unit === u);
  const row = { deck_id: deck, unit: u, title: inp.value.trim() || null, sort: old ? old.sort : null };
  const { error } = await upsertUnits([row]);
  if (error) { flash(inp, "failed"); alertMsg("Konnte nicht speichern: " + error.message); return; }
  setUnitMeta([row]); flash(inp, "saved"); alertMsg("Unit " + u + " gespeichert."); renderFilter(); renderVocab();
}
async function moveUnit(deck, units, u, dir){
  const order = unitMove(units, u, dir), meta = unitMetaOf(deck);
  const rows = order.map(o => { const old = meta.find(r => r.unit === o.unit); return { deck_id: deck, unit: o.unit, title: old ? old.title : null, sort: o.sort }; });
  const { error } = await upsertUnits(rows);
  if (error) { alertMsg("Konnte die Reihenfolge nicht speichern: " + error.message); return; }
  setUnitMeta(rows); alertMsg("Reihenfolge gespeichert."); renderFilter(); renderVocab();
}
function renameUnit(deck, old, inp){
  const neu = inp.value.trim(), bad = unitNameProblem(neu);
  if (bad) { inp.value = old; alertMsg(bad); return; }
  if (neu === old) return;
  const exists = vocab.some(v => v.deck === deck && String(v.unit) === neu) || unitMetaOf(deck).some(r => r.unit === neu);
  if (exists) { pendingMerge = { deck, old, neu }; renderFilter(); return; }
  doRename(deck, old, neu);
}
async function doRename(deck, old, neu){
  const { data, error } = await sb.rpc("rename_unit", { p_deck: deck, p_old: old, p_new: neu });
  if (error) { alertMsg("Konnte nicht umbenennen: " + contentErrorText(error)); renderFilter(); return; }
  for (const v of vocab) if (v.deck === deck && String(v.unit) === old) v.unit = neu;
  await loadUnitMeta();
  if ($("unitFilter").value === old) $("unitFilter").value = neu;
  alertMsg("Unit " + old + " heißt jetzt " + neu + " (" + data + (data === 1 ? " Wort" : " Wörter") + ").");
  renderFilter(); renderVocab();
}
const VOCAB_PAGE = 50;
let vocabPage = 0;
$("unitFilter").onchange = () => { vocabPage = 0; renderVocab(); };
$("deckFilter").onchange = () => { paintFormsLabels(); genNote = ""; genPaint(); if (!$("tabSets").hidden) showTab("list"); paintImportDeck(); $("importBtn").disabled = true; vocabPage = 0; selWords.clear(); renderFilter(); renderVocab(); paintLock(); if (!$("tabArchive").hidden) renderArchive(); if (!$("tabLog").hidden) paintLog(); };
$("vocabSearch").oninput = () => { vocabPage = 0; renderVocab(); };
$("pagePrev").onclick = () => { vocabPage--; renderVocab(); $("vocabSearch").scrollIntoView({ block: "start" }); };
$("pageNext").onclick = () => { vocabPage++; renderVocab(); $("vocabSearch").scrollIntoView({ block: "start" }); };
let pendingDelete = null;
function renderVocab(){
  genRefresh();
  const f = $("unitFilter").value, deck = $("deckFilter").value;
  const inDeck = vocab.filter(v => v.deck === deck);
  const q = ($("vocabSearch").value || "").trim().toLowerCase();
  const matches = inDeck.filter(v => (!f || String(v.unit) === f) && (!q || [v.en, v.de, v.hint, v.example, v.example_de, formsText(v), v.cloze].some(x => (x || "").toLowerCase().includes(q))) && missOk(v, $("missFilter").value));
  matchIds = matches.map(v => v.id);
  // F69b: höchstens VOCAB_PAGE Wörter pro Seite (die Karten am Handy werden sonst sehr lang)
  const pages = Math.max(1, Math.ceil(matches.length / VOCAB_PAGE));
  vocabPage = Math.min(vocabPage, pages - 1);
  const list = matches.slice(vocabPage * VOCAB_PAGE, (vocabPage + 1) * VOCAB_PAGE);
  $("vocabPager").hidden = pages <= 1;
  $("pageInfo").textContent = "Seite " + (vocabPage + 1) + " von " + pages + " (" + matches.length + " Wörter)";
  $("pagePrev").disabled = vocabPage === 0; $("pageNext").disabled = vocabPage >= pages - 1;
  const L = (curDeck() || {}).lang_name || "Fremdsprache";
  const canEdit = isEditable(curDeck());
  $("addForm").hidden = !canEdit;
  $("enHead").textContent = L; $("addEn").placeholder = L; $("addEn").setAttribute("aria-label", L);
  $("vocabCount").textContent = "(" + inDeck.length + ")";
  const body = $("vocabBody"); body.innerHTML = "";
  pageIds = canEdit ? list.map(w => w.id) : [];
  for (const w of list) {
    const tr = document.createElement("tr");
    const tdSel = document.createElement("td");
    if (canEdit) {
      const sel = document.createElement("input"); sel.type = "checkbox"; sel.id = "sel-" + w.id; sel.checked = selWords.has(w.id); sel.setAttribute("aria-label", "„" + w.en + "“ auswählen");
      sel.onchange = () => { if (sel.checked) selWords.add(w.id); else selWords.delete(w.id); paintMoveBar(); };
      tdSel.append(sel);
    }
    tr.append(tdSel);
    for (const field of ["unit", "en", "de"]) { const td = document.createElement("td"); td.append(wordInput(w, field, canEdit)); tr.append(td); }
    const tdMarks = document.createElement("td"); tdMarks.id = "marks-" + w.id; tdMarks.className = "marks"; tdMarks.innerHTML = marksHtml(w); tr.append(tdMarks);
    const tdAct = document.createElement("td"); tdAct.className = "actions";
    const det = document.createElement("button"); det.type = "button"; det.className = "btn ghost small"; det.id = "det-" + w.id;
    const drow = document.createElement("tr"); drow.className = "detailRow"; drow.id = "detrow-" + w.id;
    const paintDet = () => { const o = openDetails.has(w.id); drow.hidden = !o; det.textContent = o ? "Details ▴" : "Details ▾"; det.setAttribute("aria-expanded", o ? "true" : "false"); };
    det.setAttribute("aria-controls", drow.id);
    det.onclick = () => { if (openDetails.has(w.id)) openDetails.delete(w.id); else openDetails.add(w.id); paintDet(); paintDetailsAll(); };
    tdAct.append(det);
    const tdD = document.createElement("td"); tdD.colSpan = 6;
    const grid = document.createElement("div"); grid.className = "detailGrid";
    for (const field of detailFields()) {
      const lab = document.createElement("label"); lab.className = "detailField" + (field === "example" || field === "example_de" || field === "cloze" ? " wide" : "");
      const cap = document.createElement("span"); cap.className = "note"; cap.textContent = DETAIL_LABEL[field];
      lab.append(cap, wordInput(w, field, canEdit)); grid.append(lab);
    }
    tdD.append(grid); tdD.append(sentBox(w, canEdit)); drow.append(tdD); paintDet();
    if (formsText(w)) conjAttach(tdD, (curDeck() || {}).lang, w.en);   // F161b: Konjugationstabelle in den Details (Spanisch, Französisch, Italienisch)
    if (canEdit) {
      const del = document.createElement("button"); del.type = "button"; del.className = "btn ghost small"; del.id = "del-" + w.id;
      del.textContent = hasArchive ? "Archivieren" : (pendingDelete === w.id ? "Wirklich?" : "Löschen");
      del.onclick = async () => {
        if (hasArchive) {   // F133: archivieren statt löschen, der Lernstand bleibt
          const { error } = await sb.from("vocab").update({ archived_at: new Date().toISOString() }).eq("id", w.id);
          if (error) { alertMsg("Konnte nicht archivieren: " + contentErrorText(error)); return; }
          vocab = vocab.filter(x => x.id !== w.id); vocabArchived.push({ ...w, archived_at: new Date().toISOString() }); selWords.delete(w.id);
          alertMsg("„" + w.en + "“ archiviert. Der Lernstand bleibt, du findest das Wort im Archiv."); renderArchiveCount(); renderFilter(); renderVocab(); return;
        }
        if (pendingDelete !== w.id) { pendingDelete = w.id; renderVocab(); return; }
        pendingDelete = null;
        const { error } = await sb.from("vocab").delete().eq("id", w.id);
        if (error) alertMsg("Konnte nicht löschen: " + contentErrorText(error));
        else { vocab = vocab.filter(x => x.id !== w.id); alertMsg("„" + w.en + "“ gelöscht. Der Lernstand dazu ist ebenfalls weg."); renderFilter(); renderVocab(); }
      };
      tdAct.append(" ", del);
    }
    tr.append(tdAct); body.append(tr, drow);
  }
  paintDetailsAll(); paintMoveBar();
}
// F172: Alle Sätze eines Worts aus dem Satz-Vorrat (vocab_sentences) in den Details. Lesen darf, wer das Set sieht; ändern/löschen nur, wer es bearbeiten darf (RLS, wie der Import).
// Ein Satz kann mehrere Wörter abdecken: Änderungen und Löschen wirken dann für alle diese Wörter (steht dabei). F173: Der Hauptsatz (example) ist der erste Satz dieser Liste, kein eigenes Feld mehr.
let sentByDeck = {};   // deckId -> { byWord: { wordId: [satz] }, missing: bool } oder Promise
const sentBoxes = {};  // wordId -> Container (zum Neuzeichnen, wenn ein geteilter Satz geändert wurde)
function sentLoad(deckId){
  if (!sentByDeck[deckId]) sentByDeck[deckId] = (async () => {
    const out = { byWord: {}, missing: false };
    try {
      const r = await fetchAll(() => sb.from("vocab_sentences").select("id,text,text_de,sort,sentence_words(word_id)").eq("deck_id", deckId).order("sort").order("id"));
      if (r.error) { out.missing = r.error.code === "42P01"; out.failed = !out.missing; return out; }
      for (const row of r.data) {
        const st = { id: row.id, text: row.text, text_de: row.text_de || "", words: (row.sentence_words || []).map(l => l.word_id) };
        for (const id of st.words) (out.byWord[id] = out.byWord[id] || []).push(st);
      }
    } catch (e) { out.failed = true; }
    return out;
  })();
  return sentByDeck[deckId];
}
function sentBox(w, canEdit){
  const box = document.createElement("div"); box.className = "sentBox"; box.hidden = true;
  sentBoxes[w.id] = box;
  const deckId = w.deck;
  sentLoad(deckId).then(d => { if (d.failed) { sentByDeck[deckId] = null; return; } sentPaint(w, box, d, canEdit); });
  return box;
}
// F173: Der Hauptsatz (vocab.example) ist der erste Satz der Liste. Steht er nicht im Satz-Vorrat (altes Wort, Tabelle fehlt), zeigt die Liste ihn trotzdem ({ main: true }).
// Ändern und Löschen gelten am Wort und im Vorrat zugleich, damit nichts auseinanderläuft.
function sentList(w, d){
  const list = ((d && !d.missing && d.byWord[w.id]) || []).slice();
  const ex = String(w.example || "").trim();
  if (ex && !list.some(x => String(x.text).trim().toLowerCase() === ex.toLowerCase())) list.unshift({ id: null, text: ex, text_de: w.example_de || "", words: [w.id], main: true });
  return list;
}
async function sentSaveMain(ids, oldText, upd){   // Hauptsatz an allen genannten Wörtern ändern, die genau diesen Satz als Hauptsatz haben
  if (!hasExample) return null;
  for (const id of ids) {
    const v = vocab.find(x => x.id === id);
    if (!v || String(v.example || "").trim() !== oldText) continue;
    const { error } = await sb.from("vocab").update(upd).eq("id", id);
    if (error) return error;
    Object.assign(v, upd); refreshMarks(v);
  }
  return null;
}
function sentPaint(w, box, d, canEdit){
  const list = sentList(w, d);
  box.innerHTML = ""; box.hidden = !list.length;
  if (box.hidden) return;
  const head = document.createElement("div"); head.className = "note"; head.textContent = "Sätze zu diesem Wort (" + list.length + "), der erste ist der Hauptsatz" + (canEdit ? " – ändern speichert beim Verlassen des Felds" : "");
  box.append(head);
  const byId = id => vocab.find(x => x.id === id);
  for (const st of list) {
    const row = document.createElement("div"); row.className = "sentRow";
    const mk = (key, label) => {
      const inp = document.createElement("input"); inp.value = st[key] || ""; inp.maxLength = EXAMPLE_MAX; inp.setAttribute("aria-label", label); inp.placeholder = key === "text_de" ? "Übersetzung fehlt" : "";
      if (!canEdit) { inp.disabled = true; return inp; }
      inp.onchange = async () => {
        const v = inp.value.trim();
        if (key === "text" && !v) { inp.value = st.text; flash(inp, "failed"); alertMsg("Der Satz darf nicht leer sein. Zum Entfernen nimm „Satz löschen“."); return; }
        const oldText = st.text;
        if (st.id) {
          const { error } = await sb.from("vocab_sentences").update({ [key]: v || null }).eq("id", st.id);
          if (error) { inp.value = st[key] || ""; flash(inp, "failed"); alertMsg("Konnte nicht speichern: " + contentErrorText(error)); return; }
        }
        const mainUpd = key === "text" ? { example: v } : hasExampleDe ? { example_de: v || null } : null;
        if (mainUpd && st.words.some(id => { const x = vocab.find(y => y.id === id); return x && String(x.example || "").trim() === oldText; })) {
          const e2 = await sentSaveMain(st.words, oldText, mainUpd);
          if (e2) { st[key] = v; inp.value = v; flash(inp, "failed"); alertMsg("Der Satz steht im Vorrat, aber der Hauptsatz am Wort ließ sich nicht ändern: " + contentErrorText(e2)); return; }
        }
        st[key] = v; inp.value = v; flash(inp, "saved"); alertMsg("Satz gespeichert.");
        if (st.words.length > 1 || st.main) sentRepaint(st.words, d);
      };
      return inp;
    };
    row.append(mk("text", "Satz"), mk("text_de", "Übersetzung"));
    if (canEdit) {
      const del = document.createElement("button"); del.type = "button"; del.className = "btn ghost small"; del.textContent = "Satz löschen";
      let ask = false;
      del.onclick = async () => {
        if (!ask) { ask = true; del.textContent = "Wirklich?"; setTimeout(() => { ask = false; del.textContent = "Satz löschen"; }, 4000); return; }
        if (st.id) {
          const { error } = await sb.from("vocab_sentences").delete().eq("id", st.id);
          if (error) { alertMsg("Konnte nicht löschen: " + contentErrorText(error)); return; }
        }
        const e2 = await sentSaveMain(st.words, st.text, hasExampleDe ? { example: null, example_de: null } : { example: null });
        if (e2) { alertMsg("Der Satz ist gelöscht, aber der Hauptsatz am Wort ließ sich nicht entfernen: " + contentErrorText(e2)); }
        for (const id of st.words) if (d.byWord[id]) d.byWord[id] = d.byWord[id].filter(x => x !== st);
        alertMsg("Satz gelöscht."); sentRepaint(st.words.concat(w.id), d);
      };
      row.append(del);
    }
    box.append(row);
    if (st.words.length > 1) {
      const n = document.createElement("div"); n.className = "note";
      const others = st.words.filter(id => id !== w.id).map(id => (byId(id) || {}).en).filter(Boolean);
      n.textContent = "Dieser Satz gehört auch zu: " + others.join(", ") + (canEdit ? " – Änderung und Löschen gelten für alle." : ".");
      box.append(n);
    }
  }
}
function sentRepaint(ids, d){
  for (const id of new Set(ids)) { const b = sentBoxes[id], w = vocab.find(x => x.id === id); if (b && w && b.isConnected) sentPaint(w, b, d, isEditable(curDeck())); }
}
// F159: ein Eingabefeld eines Worts; speichert beim Verlassen. Wird in der Zeile (Unit, Fremdwort, Deutsch) und in den Details benutzt.
const DETAIL_LABEL = { hint: "Hinweis", example: "Beispielsatz", example_de: "Satz auf Deutsch", forms: "Verb: Past – Participle", cloze: "Lückensatz" };
// F161: Beschriftung und Beispiel der Formen richten sich nach der Sprache des gewählten Sets (Englisch: went – gone, sonst Ich-Form und Partizip)
const formsInfo = () => verbInfoFor((curDeck() || {}).lang) || VERB_FORMS_INFO.en;
function paintFormsLabels(){
  const vi = formsInfo();
  DETAIL_LABEL.forms = "Verb: " + vi.short;
  $("addForms").placeholder = "Verb: " + vi.example + " (optional)";
  $("fhLabel").textContent = "Verb: " + vi.short; $("fhBase").textContent = vi.base; $("fhEx").textContent = vi.example;
}
// F173: Beispielsatz und Satz auf Deutsch sind keine eigenen Felder mehr; die Sätze stehen in der Liste darunter (der erste ist der Hauptsatz)
function detailFields(){ return ["hint"].concat(hasForms ? ["forms"] : [], hasCloze ? ["cloze"] : []); }
function marksHtml(w){
  const m = [];
  if (w.hint) m.push('<span class="mark">Hinweis</span>');
  if (w.example) m.push(hasExampleDe && !w.example_de ? '<span class="mark warn" title="Der Satz hat noch keine deutsche Übersetzung">Satz · DE fehlt</span>' : '<span class="mark">Satz</span>');
  if (formsText(w)) m.push('<span class="mark">Verb</span>');
  if (w.cloze) m.push('<span class="mark">Lücke</span>');
  return m.join(" ");
}
function refreshMarks(w){ const c = $("marks-" + w.id); if (c) c.innerHTML = marksHtml(w); }
function wordInput(w, field, canEdit){
  const inp = document.createElement("input");
  inp.value = field === "forms" ? formsText(w) : (w[field] || ""); inp.id = field + "-" + w.id; inp.setAttribute("aria-label", field === "forms" ? "Verb-Formen" : field);
  if (field === "unit") inp.setAttribute("list", "unitList");
  if (!canEdit) { inp.disabled = true; return inp; }   // geteilte Sets: nur lesen
  if (field === "hint" || field === "example" || field === "example_de" || field === "forms" || field === "cloze") inp.placeholder = "–";
  if (field === "cloze" || field === "example" || field === "example_de") inp.maxLength = EXAMPLE_MAX;
  if (field === "forms") {   // F06: „went – gone“; leer macht aus dem Verb wieder ein normales Wort
    inp.onchange = async () => {
      const f = parseForms(inp.value);
      if (f === undefined) { inp.value = formsText(w); alertMsg("Schreib die beiden Formen so: " + formsInfo().example + " (mit Bindestrich dazwischen)."); flash(inp, "failed"); return; }
      const upd = { past: f ? f.past : null, participle: f ? f.participle : null };
      const { error } = await sb.from("vocab").update(upd).eq("id", w.id);
      if (error) { inp.value = formsText(w); flash(inp, "failed"); alertMsg("Konnte nicht speichern: " + contentErrorText(error)); }
      else { Object.assign(w, upd); inp.value = formsText(w); flash(inp, "saved"); alertMsg("„" + w.en + "“ gespeichert."); refreshMarks(w); }
    };
    return inp;
  }
  inp.onchange = async () => {
    // Nur Hinweis und Beispielsatz dürfen leer sein (werden dann entfernt).
    const v = inp.value.trim() || (field === "hint" || field === "example" || field === "example_de" || field === "cloze" ? null : "");
    if (field === "cloze" && clozeProblem(v)) { inp.value = w.cloze || ""; flash(inp, "failed"); alertMsg(clozeProblem(v)); return; }   // F18: Lücke ___ nötig
    if (v === "") { inp.value = w[field]; return; }
    const upd = { [field]: v };
    if (field === "example" && v === null && hasExampleDe) upd.example_de = null;   // ohne Satz keine Übersetzung (F91a)
    const { error } = await sb.from("vocab").update(upd).eq("id", w.id);
    if (error) { inp.value = w[field] || ""; flash(inp, "failed"); alertMsg("Konnte nicht speichern: " + contentErrorText(error)); }
    else { Object.assign(w, upd); inp.value = v || ""; if (upd.example_de === null && $("example_de-" + w.id)) $("example_de-" + w.id).value = ""; flash(inp, "saved"); alertMsg("„" + w.en + "“ gespeichert."); refreshMarks(w); if (field === "unit") renderFilter(); if (field === "en" || field === "de") impactNote(w); }
  };
  return inp;
}
// F159: Filter „Was fehlt?“ und „Alle Details öffnen“
const MISSING = {
  "": "Alle Wörter",
  satz: "Ohne Satz",
  uebersetzung: "Satz ohne Übersetzung",
  hinweis: "Ohne Hinweis"
};
function missOk(v, m){
  if (!m) return true;
  if (m === "satz") return !v.example;
  if (m === "uebersetzung") return !!v.example && !v.example_de;
  if (m === "hinweis") return !v.hint;
  return true;
}
const openDetails = new Set();   // Wörter mit aufgeklappten Details (bleiben beim Neuzeichnen offen)
let pageIds = [];
let matchIds = [];
function paintDetailsAll(){
  const all = matchIds.length > 0 && matchIds.every(id => openDetails.has(id));
  $("detailsAll").textContent = all ? "Alle Details schließen" : "Alle Details öffnen";
  $("detailsAll").hidden = matchIds.length === 0;
}
$("detailsAll").onclick = () => {
  const all = matchIds.every(id => openDetails.has(id));
  for (const id of matchIds) { if (all) openDetails.delete(id); else openDetails.add(id); }
  for (const id of pageIds.concat(matchIds)) { const r = $("detrow-" + id), b = $("det-" + id); if (r && b) { const o = openDetails.has(id); r.hidden = !o; b.textContent = o ? "Details ▴" : "Details ▾"; b.setAttribute("aria-expanded", o ? "true" : "false"); } }
  paintDetailsAll();
};
$("missFilter").innerHTML = Object.entries(MISSING).map(([k, t]) => '<option value="' + k + '">' + esc(t) + "</option>").join("");
$("missFilter").onchange = () => { vocabPage = 0; renderVocab(); };
$("selAll").onchange = () => { for (const id of pageIds) { if ($("selAll").checked) selWords.add(id); else selWords.delete(id); const c = $("sel-" + id); if (c) c.checked = $("selAll").checked; } paintMoveBar(); };
// Vokabel-Id: "u<unit>-<wort>", bei Sets mit Kontopräfix (F42) mit dem Präfix davor, z. B. "a7f3-u3-chat"
function newId(unit, en, taken, deck){
  let base = vocabIdPrefix(deck) + "u" + slug(unit) + "-" + slug(en), id = base, i = 2;
  while (taken.has(id)) id = base + "-" + i++;
  taken.add(id); return id;
}
$("addForm").onsubmit = async e => {
  e.preventDefault();
  const forms = hasForms ? parseForms($("addForms").value) : null;
  if (forms === undefined) { alertMsg("Schreib die beiden Formen so: " + formsInfo().example + " (mit Bindestrich dazwischen)."); return; }
  const cloze = hasCloze ? $("addCloze").value.trim() || null : null;
  if (cloze && clozeProblem(cloze)) { alertMsg(clozeProblem(cloze)); return; }
  const unit = $("addUnit").value.trim(), en = $("addEn").value.trim(), de = $("addDe").value.trim(), hint = $("addHint").value.trim() || null;
  const deck = $("deckFilter").value;
  if (!deck) { alertMsg("Leg zuerst über „+ Neues Set“ ein Vokabelset an."); return; }
  if (!unit || !en || !de) return;
  const taken = new Set(vocab.concat(vocabArchived).map(v => v.id));
  const row = { id: newId(unit, en, taken, deck), deck, unit, en, de, hint, sort: nextSort() };
  if (hasForms) { row.past = forms ? forms.past : null; row.participle = forms ? forms.participle : null; }
  if (hasCloze) row.cloze = cloze;
  const { error } = await sb.from("vocab").insert(row);
  if (error) { alertMsg("Konnte nicht hinzufügen: " + contentErrorText(error)); return; }
  vocab.push(row); $("addEn").value = ""; $("addDe").value = ""; $("addHint").value = ""; $("addForms").value = ""; $("addCloze").value = ""; $("addEn").focus();
  alertMsg("„" + en + "“ hinzugefügt."); renderFilter(); renderVocab();
};
function nextSort(){ return vocab.reduce((m, v) => Math.max(m, v.sort || 0), 0) + 1; }

/* ---------- F133: Auswahl verschieben, Archiv, Verlauf, Sperre ---------- */
const selWords = new Set();   // ausgewählte Wort-Ids (bleiben über Seiten hinweg ausgewählt)
function paintMoveBar(){
  const d = curDeck(), can = isEditable(d) && selWords.size > 0;
  $("moveBar").hidden = !can;
  if (!can) return;
  $("moveArchive").hidden = !hasArchive;
  $("moveCount").textContent = selWords.size + (selWords.size === 1 ? " Wort" : " Wörter") + " ausgewählt";
  const cur = $("moveDeck").value, list = decks.filter(isEditable);
  $("moveDeck").innerHTML = list.map(x => '<option value="' + esc(x.id) + '">' + esc(x.name) + "</option>").join("");
  $("moveDeck").value = list.some(x => x.id === cur) ? cur : (d ? d.id : "");
}
$("moveArchive").onclick = async () => {
  const ids = [...selWords]; if (!ids.length) return;
  $("moveArchive").disabled = true;
  const at = new Date().toISOString(); let done = 0, err = null;
  for (let i = 0; i < ids.length && !err; i += 50) {
    const part = ids.slice(i, i + 50);
    const { error } = await sb.from("vocab").update({ archived_at: at }).in("id", part);
    if (error) err = error; else done += part.length;
  }
  $("moveArchive").disabled = false;
  const gone = new Set(ids.slice(0, done));
  for (const w of vocab.filter(x => gone.has(x.id))) vocabArchived.push({ ...w, archived_at: at });
  vocab = vocab.filter(x => !gone.has(x.id)); for (const id of gone) selWords.delete(id);
  alertMsg(done + (done === 1 ? " Wort" : " Wörter") + " archiviert. Der Lernstand bleibt, du findest sie im Archiv." + (err ? " Danach ging es nicht weiter: " + contentErrorText(err) : ""));
  renderArchiveCount(); renderFilter(); renderVocab();
};
$("moveClear").onclick = () => { selWords.clear(); renderVocab(); };
$("moveGo").onclick = async () => {
  const ids = [...selWords], deck = $("moveDeck").value, unit = $("moveUnit").value.trim();
  const bad = unitNameProblem(unit);
  if (bad) { alertMsg(bad); return; }
  $("moveGo").disabled = true;
  const { data, error } = await sb.rpc("move_words", { p_ids: ids, p_deck: deck, p_unit: unit });
  $("moveGo").disabled = false;
  if (error) { alertMsg("Konnte nicht verschieben: " + (error.code === "42883" || error.code === "PGRST202" ? "Führe zuerst supabase/migration-inhalte-schutz.sql im SQL Editor aus." : contentErrorText(error))); return; }
  selWords.clear();
  let m = data.moved + (data.moved === 1 ? " Wort" : " Wörter") + " verschoben. Der Lernstand bleibt.";
  if (data.hidden) m += " " + data.hidden + (data.hidden === 1 ? " Kind sieht" : " Kinder sehen") + " das Set nicht (kein Zugriff zugewiesen), die Wörter fehlen dort, bis du es auf der Seite „Lernende“ zuweist.";
  if (data.paths && data.paths.length) m += " Prüfe die Pfade: " + data.paths.join(", ") + " nutzen die alte Unit.";
  await loadVocab(); alertMsg(m);
};
// Wie viele Personen Lernstand auf einem Wort haben (nur Zahl, nach dem Ändern von Fremdwort oder Deutsch)
async function impactNote(w){
  const r = await sb.rpc("content_impact", { p_deck: w.deck, p_ids: [w.id] });
  if (r.error || !r.data || !r.data[0]) return;
  const t = impactText(r.data[0], "diesem Wort");
  if (t) alertMsg("„" + w.en + "“ gespeichert. " + t + " Prüfe, ob die Bedeutung noch passt. Eine Änderung findest du unter Verlauf.");
}
function renderArchiveCount(){
  const n = vocabArchived.length;
  $("tabBtnArchive").hidden = !hasArchive; $("tabBtnLog").hidden = !hasArchive;
  $("archiveCount").textContent = n ? "(" + n + ")" : "";
}
let pendingPurge = null;
const selArch = new Set(), archPurgeAsk = { n: 0 };
// Änderung der Auswahl nimmt die Rückfrage zurück: Knopf und Hinweistext
function archResetAsk(){ if (archPurgeAsk.n) { archPurgeAsk.n = 0; $("archiveMsg").textContent = ""; } }
function archIdsOf(deck){ return vocabArchived.filter(v => v.deck === deck).map(v => v.id); }
function paintArchBar(){
  const deck = $("deckFilter").value, canEdit = isEditable(curDeck()), all = archIdsOf(deck);
  for (const id of [...selArch]) if (!all.includes(id)) selArch.delete(id);
  $("archBar").hidden = !canEdit || all.length === 0;
  $("archCount").textContent = selArch.size ? selArch.size + (selArch.size === 1 ? " Wort" : " Wörter") + " ausgewählt" : "";
  $("archBack").disabled = $("archPurge").disabled = selArch.size === 0;
  $("archAll").checked = all.length > 0 && selArch.size === all.length;
  $("archPurge").textContent = archPurgeAsk.n && archPurgeAsk.n === selArch.size ? "Wirklich " + selArch.size + (selArch.size === 1 ? " Wort" : " Wörter") + " endgültig löschen?" : "Endgültig löschen";
}
$("archAll").onchange = () => { const all = archIdsOf($("deckFilter").value); selArch.clear(); if ($("archAll").checked) all.forEach(id => selArch.add(id)); archResetAsk(); renderArchive(); };
$("archBack").onclick = async () => {
  const ids = [...selArch]; if (!ids.length) return;
  let done = 0, err = null;
  for (let i = 0; i < ids.length && !err; i += 50) { const part = ids.slice(i, i + 50); const { error } = await sb.from("vocab").update({ archived_at: null }).in("id", part); if (error) err = error; else done += part.length; }
  const back = new Set(ids.slice(0, done));
  for (const w of vocabArchived.filter(x => back.has(x.id))) vocab.push({ ...w, archived_at: null });
  vocabArchived = vocabArchived.filter(x => !back.has(x.id)); for (const id of back) selArch.delete(id); archPurgeAsk.n = 0;
  $("archiveMsg").textContent = done + (done === 1 ? " Wort ist" : " Wörter sind") + " wieder da, mit dem Lernstand." + (err ? " Danach ging es nicht weiter: " + contentErrorText(err) : "");
  renderArchiveCount(); renderFilter(); renderVocab(); renderArchive();
};
$("archPurge").onclick = async () => {
  const ids = [...selArch]; if (!ids.length) return;
  if (archPurgeAsk.n !== ids.length) {   // erster Klick: Rückfrage mit Anzahl
    archPurgeAsk.n = ids.length;
    const r = await sb.rpc("content_impact", { p_deck: $("deckFilter").value, p_ids: ids });
    const t = r.data && r.data[0] ? impactText(r.data[0], "diesen Wörtern") : "";
    $("archiveMsg").textContent = (t ? t + " " : "") + "Endgültig löschen entfernt " + ids.length + (ids.length === 1 ? " Wort" : " Wörter") + " und den Lernstand dazu. Das geht nicht zurück. Klick noch einmal auf den Knopf, wenn du sicher bist.";
    paintArchBar(); return;
  }
  archPurgeAsk.n = 0;
  let done = 0, err = null;
  for (let i = 0; i < ids.length && !err; i += 50) { const part = ids.slice(i, i + 50); const { error } = await sb.from("vocab").delete().in("id", part); if (error) err = error; else done += part.length; }
  const gone = new Set(ids.slice(0, done));
  vocabArchived = vocabArchived.filter(x => !gone.has(x.id)); for (const id of gone) selArch.delete(id);
  $("archiveMsg").textContent = done + (done === 1 ? " Wort" : " Wörter") + " endgültig gelöscht." + (err ? " Danach ging es nicht weiter: " + contentErrorText(err) : "");
  renderArchiveCount(); renderArchive();
};
function renderArchive(){
  const deck = $("deckFilter").value, d = curDeck(), canEdit = isEditable(d), box = $("archiveBody");
  $("archiveSet").textContent = d ? "(" + d.name + ")" : "";
  const list = vocabArchived.filter(v => v.deck === deck);
  box.innerHTML = list.length ? "" : '<p class="note">Im Archiv dieses Sets liegt nichts.</p>';
  for (const w of list) {
    const row = document.createElement("div"); row.className = "row"; row.style.alignItems = "center"; row.style.justifyContent = "space-between";
    const t = document.createElement("div"); t.style.flex = "1";
    if (canEdit) { const c = document.createElement("input"); c.type = "checkbox"; c.id = "archsel-" + w.id; c.checked = selArch.has(w.id); c.setAttribute("aria-label", "„" + w.en + "“ auswählen"); c.onchange = () => { if (c.checked) selArch.add(w.id); else selArch.delete(w.id); archResetAsk(); paintArchBar(); }; row.append(c); }
    t.innerHTML = "<b>" + esc(w.en) + "</b> · " + esc(w.de) + ' <span class="note">Unit ' + esc(w.unit) + ", archiviert am " + esc(new Date(w.archived_at).toLocaleDateString("de-DE")) + "</span>";
    row.append(t);
    if (canEdit) {
      const back = document.createElement("button"); back.type = "button"; back.className = "btn ghost small"; back.id = "restore-" + w.id; back.textContent = "Zurückholen";
      back.onclick = async () => {
        const { error } = await sb.from("vocab").update({ archived_at: null }).eq("id", w.id);
        if (error) { $("archiveMsg").textContent = "Konnte nicht zurückholen: " + contentErrorText(error); return; }
        vocabArchived = vocabArchived.filter(x => x.id !== w.id); vocab.push({ ...w, archived_at: null });
        $("archiveMsg").textContent = "„" + w.en + "“ ist wieder da, mit dem Lernstand."; renderArchiveCount(); renderFilter(); renderVocab(); renderArchive();
      };
      const del = document.createElement("button"); del.type = "button"; del.className = "btn danger small"; del.id = "purge-" + w.id;
      del.textContent = pendingPurge && pendingPurge.id === w.id ? "Wirklich endgültig?" : "Endgültig löschen";
      del.onclick = async () => {
        if (!pendingPurge || pendingPurge.id !== w.id) {
          const r = await sb.rpc("content_impact", { p_deck: w.deck, p_ids: [w.id] });
          const t2 = r.data && r.data[0] ? impactText(r.data[0], "diesem Wort") : "";
          pendingPurge = { id: w.id }; $("archiveMsg").textContent = (t2 ? t2 + " " : "") + "Endgültig löschen entfernt das Wort und den Lernstand. Das geht nicht zurück."; renderArchive(); return;
        }
        pendingPurge = null;
        const { error } = await sb.from("vocab").delete().eq("id", w.id);
        if (error) { $("archiveMsg").textContent = "Konnte nicht löschen: " + contentErrorText(error); renderArchive(); return; }
        vocabArchived = vocabArchived.filter(x => x.id !== w.id); $("archiveMsg").textContent = "„" + w.en + "“ endgültig gelöscht."; renderArchiveCount(); renderArchive();
      };
      row.append(back, del);
    }
    box.append(row);
  }
  paintArchBar();
}
function paintLock(){ const d = curDeck(); if (d) ciBanner($("lockBanner"), "deck", d.id, paintLock); else $("lockBanner").hidden = true; }
function paintLog(){
  const d = curDeck(); $("logSet").textContent = d ? "(" + d.name + ")" : "";
  if (d) ciRenderLog($("logBody"), { deck: d.id }, async () => { await loadVocab(); });
}

/* ---------- import ---------- */
let importSkipped = [];
// F160: Erkennt ein unregelmäßiges Verb aus der festen Liste (ohne KI). Gibt die zu ergänzenden Felder zurück oder null.
// Nichts wird überschrieben: Hat die Zeile Formen, ist es ein Lückensatz oder hat das vorhandene Wort schon Formen, passiert nichts;
// ein Satz kommt nur dazu, wo weder Zeile noch vorhandenes Wort einen haben.
function autoVerb(w, existing, list){
  if (!list) return null;
  if (w.cloze || (w.past && w.participle) || (existing && (existing.past || existing.participle))) return null;
  if (w.past || w.participle) return null;   // halbe Angabe: nicht raten, die Prüfung meldet es
  const m = verbMatches([{ id: "x", en: w.en }], list).matches[0];
  if (!m) return null;
  const f = { past: m.past, participle: m.participle }, blank = v => v === undefined || v === null || !String(v).trim();
  if (hasExample && m.example && blank(w.example) && !(existing && (existing.example || "").trim())) { f.example = m.example; if (hasExampleDe) f.example_de = m.example_de; }
  return f;
}
// F173: Sätze, die ein vorhandenes Wort schon hat (Hauptsatz und Satz-Vorrat), klein geschrieben. importBank = Satz-Vorrat des gewählten Sets (beim Klick auf „Vorschau“ geladen).
let importBank = null;
function importKnownSentences(w){
  const out = new Set(), ex = String(w.example || "").trim().toLowerCase();
  if (ex) out.add(ex);
  for (const st of (importBank && importBank.byWord[w.id]) || []) out.add(String(st.text).trim().toLowerCase());
  return out;
}
function parseImport(){
  let raw = $("importText").value.trim();
  raw = raw.replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/, "");
  const data = JSON.parse(raw);
  let unit = $("importUnit").value.trim();
  let words;
  if (Array.isArray(data)) words = data;
  else if (data && Array.isArray(data.words)) { words = data.words; if (!unit && data.unit != null) unit = String(data.unit); }
  else throw new Error("Unbekanntes Format");
  const deck = importDeckId();
  if (!deck) throw new Error("Wähle oben ein eigenes Set, das du bearbeiten kannst.");
  const inDeck = vocab.filter(v => v.deck === deck);
  const byId = new Map(inDeck.map(v => [v.id, v]));
  // Lückensätze (F18) unterscheiden sich nur im Satz, die Lösung kann gleich sein: der Satz gehört zum Schlüssel.
  const keyOf = (u, en, cloze) => String(u) + "|" + en.toLowerCase() + (cloze ? "|" + cloze.trim().toLowerCase() : "");
  const byKey = new Map(inDeck.map(v => [keyOf(v.unit, v.en, v.cloze), v]));
  importSkipped = [];
  const byEn = new Map();
  for (const v of inDeck) { const k = v.en.toLowerCase(); if (!byEn.has(k)) byEn.set(k, v); }
  const taken = new Set(vocab.concat(vocabArchived).map(v => v.id));
  const seen = new Set();
  let sort = nextSort();
  const out = [];
  for (let w of words) {
    if (!w || !w.en || !w.de) { importSkipped.push((w && (w.cloze || w.en || w.de) ? "„" + (w.cloze || w.en || w.de) + "“" : "ein leerer Eintrag") + " (en oder de fehlt)"); continue; }
    const u = String(w.unit != null && String(w.unit).trim() ? w.unit : unit).trim();
    if (!u) throw new Error("Für „" + w.en + "“ fehlt die Unit. Trag oben eine Unit ein.");
    const en = String(w.en).trim(), de = String(w.de).trim();
    const clozeIn = typeof w.cloze === "string" ? w.cloze.trim() : "";
    const key = keyOf(u, en, clozeIn);
    // F160: unregelmäßiges Verb aus der Liste erkannt (Foto, Datei, Eingabe): Formen und fehlender Satz werden ergänzt, in der Vorschau markiert
    const auto = hasForms ? autoVerb(w, (w.id && byId.get(w.id)) || byKey.get(key), verbListFor(((decks.find(d => d.id === deck)) || {}).lang)) : null;
    if (auto) w = Object.assign({}, w, auto);
    // Hinweis optional. Fehlt das Feld, bleibt ein vorhandener Hinweis erhalten; "" löscht ihn.
    const hasHint = w.hint !== undefined && w.hint !== null;
    const newHint = hasHint ? (String(w.hint).trim() || null) : undefined;
    if (hasForms && importForms(w, null) === undefined) throw new Error("Für „" + en + "“ gehören past und participle zusammen (beide ausfüllen oder beide weglassen).");
    if (hasCloze && importCloze(w.cloze, null) === undefined) throw new Error("Für „" + en + "“: " + clozeProblem(w.cloze));
    if (seen.has(key)) { importSkipped.push("„" + (clozeIn || en) + "“ (steht doppelt in der Liste)"); continue; } // z. B. zwei Fotos überlappen
    seen.add(key);
    const existing = (w.id && byId.get(w.id)) || byKey.get(key);
    // F173: bis zu drei Sätze je Wort (`sentences`, das alte `example` zählt als einer). Der erste wird Hauptsatz (example), wenn das Wort noch keinen hat;
    // alle neuen kommen in den Satz-Vorrat, aber insgesamt höchstens drei je Wort (schon vorhandene zählen mit).
    const sl = importSentences(w);
    if (sl.length && (w.example === undefined || w.example === null) && !(existing && (existing.example || "").trim())) w = Object.assign({}, w, { example: sl[0].text, example_de: sl[0].text_de });
    // Beispielsatz (F57) genauso: fehlt das Feld, bleibt der vorhandene Satz; "" löscht ihn.
    const newExample = hasExample ? importText(w.example, undefined, EXAMPLE_MAX) : null;
    // Übersetzung (F91a): fehlt das Feld, bleibt die vorhandene nur, solange der Satz derselbe ist; "" löscht sie.
    const newExampleDe = hasExampleDe ? importText(w.example_de, undefined, EXAMPLE_MAX) : null;
    const known = new Set(existing ? importKnownSentences(existing) : []);
    const addSl = sl.filter(x => !known.has(x.text.toLowerCase())).slice(0, Math.max(0, IMPORT_SENTENCES - known.size));
    if (existing) {
      const hint = hasHint ? newHint : (existing.hint || null);
      const example = hasExample ? importText(w.example, existing.example || null, EXAMPLE_MAX) : null;
      const exampleDe = !hasExampleDe || !example ? null
        : w.example_de !== undefined && w.example_de !== null ? newExampleDe
        : (existing.example || null) === example ? (existing.example_de || null) : null;
      const same = existing.en === en && existing.de === de && String(existing.unit) === u && (existing.hint || null) === hint &&
        (!hasExample || (existing.example || null) === example) && (!hasExampleDe || (existing.example_de || null) === exampleDe) &&
        (!hasForms || formsText(existing) === formsText(importForms(w, existing) || {})) && (!hasCloze || (existing.cloze || null) === importCloze(w.cloze, existing.cloze));
      const row = { id: existing.id, deck, unit: u, en, de, hint, sort: existing.sort };
      if (hasForms) { const f = importForms(w, existing); row.past = f ? f.past : null; row.participle = f ? f.participle : null; }
      if (hasCloze) row.cloze = importCloze(w.cloze, existing.cloze);
      if (hasExample) row.example = example;
      if (hasExampleDe) row.example_de = exampleDe;
      const stat = same && !addSl.length ? "gleich" : "ändern";
      out.push({ status: stat, use: stat !== "gleich", old: stat === "gleich" ? null : existing, row, auto: !!auto && stat !== "gleich", sentences: addSl, known: known.size, knownSet: known });
      continue;
    }
    const elsewhere = clozeIn ? null : byEn.get(en.toLowerCase());
    const row = { id: w.id && !taken.has(w.id) ? (taken.add(w.id), w.id) : newId(u, en, taken, deck), deck, unit: u, en, de, hint: newHint || null, sort: sort++ };
    if (hasArchive) row.archived_at = null;   // F133: ein Import holt ein archiviertes Wort mit gleicher Id zurück
    if (hasExample) row.example = newExample;
    if (hasExampleDe) row.example_de = newExample ? newExampleDe || null : null;
    if (hasForms) { const f = importForms(w, null); row.past = f ? f.past : null; row.participle = f ? f.participle : null; }
    if (hasCloze) row.cloze = importCloze(w.cloze, null);
    out.push({ status: elsewhere ? "anderswo" : "neu", use: !elsewhere, old: elsewhere || null, row, auto: !!auto, sentences: addSl, known: 0, knownSet: known });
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
        (p.old.example ? "<br>Satz vorher: " + esc(p.old.example) + (p.old.example_de ? " – " + esc(p.old.example_de) : "") : "") + "</div>"
      : p.old ? '<div class="note">steht schon in Unit ' + esc(p.old.unit) + ": " + esc(p.old.en) + " – " + esc(p.old.de) + "</div>" : "";
    tr.innerHTML = '<td></td><td><span class="tag ' + esc(p.status) + '">' + esc(STATUS[p.status]) + "</span></td><td>" + esc(p.row.unit) + (isNewUnit(p.row) ? ' <span class="note">(neue Unit)</span>' : "") +
      "</td><td>" + esc(p.row.en) + (p.row.past ? ' <span class="note">· ' + esc(formsText(p.row)) + (p.auto ? " (Verb erkannt, ergänzt)" : "") + "</span>" : "") + (p.row.cloze ? '<div class="note">' + esc(p.row.cloze) + "</div>" : "") + was + "</td><td>" + esc(p.row.de) + "</td><td>" + esc(p.row.hint || "") + "</td><td>" + esc(p.row.example || "") + ((p.sentences || []).length ? '<div class="note">+ ' + p.sentences.length + (p.sentences.length === 1 ? " Satz" : " Sätze") + " im Satz-Vorrat</div>" : "") + (p.row.example_de ? '<div class="note">' + esc(p.row.example_de) + "</div>" : "") + "</td>";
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
// F173: Fehlen einem Wort noch Sätze bis drei, ergänzt Claude sie schon in der Vorschau (vokabeln-saetze, Modus „mehr“; Konten mit KI-Freigabe). Ohne Freigabe bleibt es bei dem, was in der Datei steht.
// importAi merkt sich die Antworten je Wort, damit ein zweiter Klick auf „Vorschau“ nicht nochmal bezahlt wird. Gibt einen Hinweistext zurück.
const importAi = new Map();   // "Set|Unit|en" -> [{text, text_de}]
const importNeed = p => Math.max(0, IMPORT_SENTENCES - p.known - (p.sentences || []).length);
async function importFill(list){
  const deck = decks.find(d => d.id === importDeckId());
  const todo = list.filter(p => p.status !== "anderswo" && !p.row.cloze && importNeed(p) > 0);
  if (!deck || !todo.length) return "";
  if (!aiAllowed()) return " " + todo.length + (todo.length === 1 ? " Wort hat" : " Wörter haben") + " weniger als drei Sätze. Claude ist für dein Konto nicht freigeschaltet, deshalb kommen nur die Sätze aus der Datei (Feld sentences).";
  const kOf = p => deck.id + "|" + p.row.unit + "|" + p.row.en.toLowerCase();
  const fresh = todo.filter(p => !importAi.has(kOf(p)));
  let problem = "";
  for (let i = 0; i < fresh.length && !problem; i += BANK_BATCH) {
    const part = fresh.slice(i, i + BANK_BATCH), byId = new Map(part.map(p => [p.row.id, p]));
    $("importMsg").textContent = "Claude ergänzt Sätze: Paket " + (Math.floor(i / BANK_BATCH) + 1) + " von " + Math.ceil(fresh.length / BANK_BATCH) + " …";
    try {
      const { data, error } = await sb.functions.invoke("vokabeln-saetze", { body: { lang_name: deck.lang_name, mode: "mehr", words: part.map(p => ({ id: p.row.id, en: p.row.en, de: p.row.de, hint: p.row.hint || "", have: [...p.knownSet].slice(0, 5) })) } });
      if (error) { let m = ""; try { m = (await error.context.json()).error; } catch (e) {} throw new Error(m || "Die Funktion vokabeln-saetze ist nicht erreichbar."); }
      for (const p of part) importAi.set(kOf(p), []);
      for (const x of data.sentences || []) for (const id of x.word_ids || []) { const p = byId.get(id); if (p) importAi.get(kOf(p)).push({ text: x.text, text_de: x.text_de }); }
    } catch (e) { problem = e.message || String(e); }
  }
  paintFeatures();   // Verbrauch im Tarif neu anzeigen
  let added = 0;
  for (const p of todo) {
    for (const x of importAi.get(kOf(p)) || []) {
      if (importNeed(p) <= 0) break;
      const k = x.text.toLowerCase();
      if (p.knownSet.has(k) || p.sentences.some(y => y.text.toLowerCase() === k)) continue;
      p.sentences.push({ text: x.text, text_de: x.text_de || "" }); added++;
      if (p.status === "gleich") { p.status = "ändern"; p.use = true; }
    }
    // F173: hat das neue Wort keinen Hauptsatz, wird der erste Satz sein Hauptsatz
    if (hasExample && p.status !== "gleich" && !(p.row.example || "").trim() && !(p.old && (p.old.example || "").trim()) && p.sentences.length) {
      p.row.example = p.sentences[0].text; if (hasExampleDe) p.row.example_de = p.sentences[0].text_de || null;
    }
  }
  return (added ? " Claude hat " + added + (added === 1 ? " Satz" : " Sätze") + " ergänzt (siehe Vorschau)." : "") + (problem ? " Achtung: " + problem : "");
}
$("previewBtn").onclick = async () => {
  const msg = $("importMsg");
  try {
    importBank = null;
    const dk = importDeckId();
    if (dk) { try { const d = await sentLoad(dk); if (d.failed) sentByDeck[dk] = null; else if (!d.missing) importBank = d; } catch (e) {} }
    pendingImport = parseImport();
    const fillNote = await importFill(pendingImport);
    renderPreview();
    const n = s => pendingImport.filter(p => p.status === s).length;
    msg.className = "feedback info"; msg.hidden = false;
    msg.textContent = n("neu") + " neu, " + n("ändern") + " geändert, " + n("gleich") + " unverändert" +
      (pendingImport.some(p => p.auto) ? ", bei " + pendingImport.filter(p => p.auto).length + (pendingImport.filter(p => p.auto).length === 1 ? " unregelmäßigen Verb" : " unregelmäßigen Verben") + " wurden Formen ergänzt" : "") + (n("anderswo") ? ", " + n("anderswo") + " stehen schon in einer anderen Unit (nicht angehakt)" : "") + "." +
      fillNote + (importSkipped.length ? " Übersprungen (" + importSkipped.length + "): " + importSkipped.slice(0, 8).join(", ") + (importSkipped.length > 8 ? " …" : "") + "." : "");
    $("previewWrap").hidden = !pendingImport.length;
    updateImportBtn();
  } catch (e) {
    pendingImport = []; $("importBtn").disabled = true; $("previewWrap").hidden = true;
    msg.className = "feedback no"; msg.hidden = false;
    msg.textContent = "Das konnte ich nicht lesen: " + String(e.message || e).replace(/[.\s]+$/, "") + ". Erwartet wird eine JSON-Liste mit en (Fremdsprache) und de, optional unit, hint, sentences (bis zu drei Sätze, je {text, text_de}; das alte example/example_de zählt als einer davon), past und participle (beide zusammen, für Verben) und cloze (Lückensatz mit ___).";
  }
};
$("importText").oninput = $("importUnit").oninput = () => { $("importBtn").disabled = true; importAi.clear(); };
$("importBtn").onclick = async () => {
  const rows = pendingImport.filter(p => p.use).map(p => p.row);
  if (!rows.length) return;
  $("importBtn").disabled = true;
  const { error } = await sb.from("vocab").upsert(rows, { onConflict: "id" });
  const msg = $("importMsg"); msg.hidden = false;
  if (error) { msg.className = "feedback no"; msg.textContent = "Import fehlgeschlagen: " + contentErrorText(error); $("importBtn").disabled = false; return; }
  msg.className = "feedback ok"; msg.textContent = rows.length + " Vokabeln gespeichert. Die Kinder sehen sie beim nächsten Öffnen der App.";
  // F173: die Sätze (bis zu drei je Wort) in den Satz-Vorrat; klappt das nicht, bleibt der Hauptsatz am Wort
  const bankRows = [];
  for (const p of pendingImport.filter(p => p.use)) for (const x of p.sentences || []) bankRows.push({ text: x.text, text_de: x.text_de || null, word_ids: [p.row.id] });
  if (bankRows.length) {
    try { await saveBankRows(rows[0].deck, bankRows); msg.textContent += " Dazu " + bankRows.length + (bankRows.length === 1 ? " Satz" : " Sätze") + " im Satz-Vorrat."; }
    catch (e) { msg.className = "feedback no"; msg.textContent += " Die Sätze konnten nicht gespeichert werden (" + contentErrorText(e) + "). Der erste Satz steht am Wort."; }
  }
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
async function readPhoto(file, langName, formen){
  const image = await shrink(file);
  const { data, error } = await sb.functions.invoke("vokabeln-foto", { body: { image, media_type: "image/jpeg", lang_name: langName, ...(formen ? { formen } : {}) } });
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
  const deck = decks.find(d => d.id === importDeckId());
  const msg = $("importMsg"); msg.hidden = false; msg.className = "feedback info";
  if (!deck) { msg.className = "feedback no"; msg.textContent = "Leg zuerst über „+ Neues Set“ ein Vokabelset an."; return; }
  $("photoBtn").classList.add("busy"); $("previewBtn").disabled = true; $("importBtn").disabled = true;
  const words = []; const problems = [];
  for (let i = 0; i < files.length; i++) {
    msg.textContent = "Lese Foto " + (i + 1) + " von " + files.length + " …";
    try {
      const r = await readPhoto(files[i], deck.lang_name, (verbInfoFor(deck.lang) || {}).ai);
      for (const w of r.words || []) {
        const o = r.unit ? { unit: r.unit, en: w.en, de: w.de } : { en: w.en, de: w.de };
        if (w.past && w.participle && verbInfoFor(deck.lang)) { o.past = w.past; o.participle = w.participle; }   // F160: Verb außerhalb der Liste, von Claude erkannt (Vorschau zeigt es)
        // F173: drei Sätze je Wort (Liste); nur die alte Antwort mit einem Satz (example) gilt weiter als einer. Leere Sätze weglassen, damit sie vorhandene nicht löschen (F57)
        if (w.sentences && w.sentences.length) o.sentences = w.sentences;
        else if (w.example) { o.example = w.example; if (w.example_de) o.example_de = w.example_de; }
        words.push(o);
      }
    } catch (e) { problems.push("Foto " + (i + 1) + ": " + (e.message || e)); }
  }
  $("photoBtn").classList.remove("busy"); $("previewBtn").disabled = false;
  paintFeatures();   // F46a: Verbrauch im Tarif neu anzeigen
  if (!words.length) { msg.className = "feedback no"; msg.textContent = problems.join(" ") || "Auf dem Foto habe ich keine Vokabeln gefunden."; return; }
  $("importText").value = JSON.stringify(words, null, 1);
  $("previewBtn").click();
  if (problems.length) msg.textContent += " Achtung: " + problems.join(" ");
  if (words.some(w => !w.unit) && !$("importUnit").value.trim()) {
    msg.className = "feedback no";
    msg.textContent = "Ich konnte auf dem Foto keine Unit erkennen. Trag oben die Unit ein und tipp auf „Vorschau“.";
  }
};

/* ---------- Beispielsätze: Aufruf der Funktion (F57, F91a), Knopf siehe F153 ---------- */
const EXAMPLE_BATCH = 40;   // so viele Wörter pro Aufruf der Funktion vokabeln-saetze
async function askExamples(langName, words, mode){
  const { data, error } = await sb.functions.invoke("vokabeln-saetze", { body: { lang_name: langName, words, ...(mode ? { mode } : {}) } });
  if (error) {
    let m = "";
    try { m = (await error.context.json()).error; } catch (e) {}
    throw new Error(m || "Die Auswertung ist nicht erreichbar. Ist die Funktion vokabeln-saetze in Supabase eingerichtet?");
  }
  return data.words || [];
}
/* ---------- F153: Sätze erzeugen (ein Knopf: Hauptsatz, Übersetzung, für den Betreiber auch der Vorrat) ---------- */
// Hauptsätze und Übersetzungen kommen in die Import-Vorschau (Reiter Import), der Vorrat in die Liste unten (Block Satz-Vorrat).
let genBank = null, genTok = 0, genNote = "";   // genNote = Ergebnis des letzten Speicherns, bleibt stehen, bis neu ergänzt oder verworfen wird
   // genBank = { deckId, byWord }: Vorratssätze je Wort (nur Betreiber)
async function genBankOf(deckId, fresh){
  if (fresh || !genBank || genBank.deckId !== deckId) genBank = { deckId, byWord: (await packExistingSentences(deckId)).byWord };
  return genBank.byWord;
}
// F160: Verben aus der festen Liste (js/shared/verben.js) laufen in „Daten ergänzen“ mit, ohne KI. Der Satz im Simple Past kommt ans Wort, wo es noch keinen Satz hat;
// beide Sätze (Simple Past, Present Perfect) kommen in den Satz-Vorrat, ohne Doppelte.
async function saveVerbRow(m, have, state){
  const w = m.w, upd = { past: m.past, participle: m.participle };
  const cur = vocab.find(x => x.id === w.id) || w;
  if (cur.past || cur.participle) throw new Error("Das Wort hat inzwischen Formen.");
  if (hasExample && !(cur.example || "").trim() && m.example) { upd.example = m.example; if (hasExampleDe) upd.example_de = m.example_de; }
  const res = await sb.from("vocab").update(upd).eq("id", w.id).select("id");
  if (res.error) throw res.error;
  if (!res.data || !res.data.length) throw new Error("Es wurde nichts gespeichert (keine Berechtigung?).");
  Object.assign(cur, upd);
  const known = new Set([cur.example, ...(have.byWord[w.id] || [])].filter(Boolean).map(t => String(t).trim().toLowerCase()));
  for (const s of [{ text: m.example, text_de: m.example_de }, { text: m.perfect, text_de: m.perfect_de }]) {
    const k = String(s.text || "").trim().toLowerCase();
    if (!k || known.has(k) || have.texts.has(k) || state.noBank || !me.is_operator) continue;
    try { await saveBankRow(state.deckId, { ...s, word_ids: [w.id] }); known.add(k); have.texts.add(k); }
    catch (e) { if (["42P01", "PGRST205"].includes(e.code)) state.noBank = true; }   // Satz-Vorrat nicht eingerichtet oder nicht erlaubt: nur Formen und Satz
  }
}
// F165: Wörterbuch (Bedeutung beim Antippen). Nur der Betreiber füllt es. genGloss = { deckId, list: [{form, ctx, n}] }: Wörter der Texte dieses Sets (Sätze, Vorrat, Geschichten) ohne Bedeutung.
let genGloss = { deckId: null, list: [] };
const GLOSS_RUN_MAX = 600;   // so viele Wörter höchstens je Lauf von „Daten ergänzen“ (die häufigsten zuerst), der Rest beim nächsten Mal
async function glossDictOf(lang){   // Map Form → Bedeutung aus word_gloss; Tabelle fehlt (Migration offen) = leer und glossOk false
  const r = await fetchAll(() => sb.from("word_gloss").select("form,de").eq("lang", lang).order("form"));
  if (r.error) return null;
  return new Map(r.data.map(x => [x.form, x.de]));
}
async function glossMissingOf(deckId, fresh){
  if (!me.is_operator) return { list: [], ok: false };
  if (!fresh && genGloss.deckId === deckId && genGloss.ok !== undefined) return genGloss;
  const deck = decks.find(d => d.id === deckId); if (!deck) return { list: [], ok: false };
  const l = glossLang(deck.lang), dict = await glossDictOf(l);
  if (!dict) { genGloss = { deckId, list: [], ok: false }; return genGloss; }
  if (typeof loadConj === "function") { try { await loadConj(deck.lang); } catch (e) {} }
  const words = vocab.filter(v => { const d = decks.find(x => x.id === v.deck); return d && glossLang(d.lang) === l; });
  const src = { lang: l, set: glossBuild(words, deck.lang), conj: glossConj(words, deck.lang), dict };
  const mine = vocab.filter(v => v.deck === deckId), by = (await genBankOf(deckId)) || {};
  const texts = [...mine.map(v => v.example), ...Object.values(by).flat(), ...storyRows.map(s => s.text)].filter(Boolean);
  genGloss = { deckId, ok: true, lang: l, known: new Set(dict.keys()), list: glossMissing([...new Set(texts)], src).slice(0, GLOSS_RUN_MAX) };
  return genGloss;
}
const aiAllowed = () => { const f = $("genFeat"); return !!f && !f.hidden && !f.disabled; };   // KI-Läufe (Betreiber oder Konto mit Freigabe), siehe paintFeatures
// F167: Konzept nur, wenn es gespeichert und vollständig ist (mit gespeichertem Serientitel); unitOrder = alle Units des Sets in Lesereihenfolge
const genConcept = () => conceptRow && !storyConceptProblem(conceptRow, seriesSaved) ? conceptRow : null;
const genUnitOrder = () => { const d = $("deckFilter").value; return unitsOrdered(vocab.filter(v => v.deck === d).map(v => String(v.unit)), unitMetaOf(d)); };
const genOpts = () => ({ conceptOk: conceptOk && !!me.is_operator, concept: genConcept(), audienceOk: storyAudienceOk(deckAudience, conceptRow && conceptRow.audience), unitOrder: genUnitOrder(), hasExample, hasExampleDe, hasForms, bank: true, ai: aiAllowed(), storyOk: !!me.is_operator, stories: storyRows, storyQ: hasStoryQ, glossOk: !!me.is_operator && genGloss.ok === true, glossMissing: genGloss.list });
const genPlanOf = (words, by) => datenPlan(words, by, genOpts(), verbListFor((curDeck() || {}).lang));
async function genRefresh(){
  const tok = ++genTok, el = $("genPlan"), { deckId, deck, words } = packDeckWords();
  if (genNote) { el.textContent = genNote; return; }
  if (!deck || !words.length) { el.textContent = ""; return; }
  if (!isEditable(deck)) { el.textContent = "Dieses Set kann nur sein Besitzer ändern."; return; }
  const by = await genBankOf(deckId);
  await glossMissingOf(deckId);
  if (tok !== genTok) return;
  el.textContent = datenPlanText(genPlanOf(words, by), genOpts());
}
// Gemeinsame Vorschau (Reiter Liste): Hauptsätze, Übersetzungen und Vorrat mit Häkchen je Satz. Die Speicherwege dahinter sind verschieden:
// Hauptsatz/Übersetzung ändert nur example/example_de des Wortes (update, nichts sonst), Vorrat legt Sätze in vocab_sentences an.
let genProp = null;   // { deckId, verbs: [{ m, use, err }], main: [{ v, example, example_de, use, err }], tr: [...], bank: [{ text, text_de, word_ids, use, err }] }
const addText = f => [f.past ? f.past + " – " + f.participle : "", f.example || "", f.example_de ? "· " + f.example_de : ""].filter(Boolean).join("  ");
// Die gemeinsame Vorschau steht auf „Liste“ (Daten ergänzen) oder, beim Einlesen einer Antwortdatei, auf „Import“ unter dem Satz-Vorrat
let genWhere = "list";
function genPlace(where){
  genWhere = where;
  const p = $("genPreview");
  if (where === "import") $("bankApplyRow").insertAdjacentElement("afterend", p);
  else $("genPlan").insertAdjacentElement("afterend", p);
}
function genPaint(){
  const box = $("genList"); box.innerHTML = "";
  const name = id => { const v = vocab.find(x => x.id === id); return v ? v.en : id; };
  const groups = genProp ? [
    ["Unregelmäßige Verben (Formen und Sätze aus der Liste, ohne KI)", genProp.verbs || [], r => "<b>" + esc(r.m.w.en) + "</b> (" + esc(r.m.w.de) + "): " + esc(r.m.past) + " – " + esc(r.m.participle) + (r.m.w.example ? "" : ' <span class="muted">· ' + esc(r.m.example) + "</span>")],
    ["Ergänzungen aus der Antwortdatei", genProp.adds || [], r => "<b>" + esc(r.v.en) + "</b> (" + esc(r.v.de) + "): " + esc(addText(r.fields))],
    ["Hauptsätze mit Übersetzung", genProp.main, r => "<b>" + esc(r.v.en) + "</b> (" + esc(r.v.de) + "): " + esc(r.example) + (r.example_de ? ' <span class="muted">· ' + esc(r.example_de) + "</span>" : "")],
    ["Übersetzungen zu vorhandenen Sätzen", genProp.tr, r => "<b>" + esc(r.v.en) + "</b>: " + esc(r.v.example) + ' <span class="muted">· ' + esc(r.example_de) + "</span>"],
    ["Kapitel der Geschichte (als Entwurf, du gibst sie auf dem Reiter Geschichten frei)", genProp.stories || [], r => "<b>" + esc(r.title) + "</b> (Unit " + esc(r.unit) + "): " + esc(r.text) + ' <span class="muted">' + esc(r.text_de) + "</span>" + (r.summary ? '<br><i class="muted">Kurzfassung: ' + esc(r.summary) + "</i>" : "") + storyQHtml(r.questions)],
    ["Fragen zu vorhandenen Geschichten", genProp.storyQ || [], r => "<b>" + esc(r.title) + "</b> (Unit " + esc(r.unit) + ")" + storyQHtml(r.questions)],
    ["Wörterbuch (Bedeutung beim Antippen, für alle Sets dieser Sprache)", genProp.gloss || [], r => "<b>" + esc(r.form) + "</b> = " + esc(r.de)],
    ["Sätze zu den Wörtern (bis zu drei je Wort)", genProp.bank, r => "<b>" + esc(r.text) + "</b> · " + esc(r.text_de) + " <i>(" + esc(r.word_ids.map(name).join(", ")) + ")</i>"],
  ] : [];
  let any = 0;
  for (const [title, rows, fmt] of groups) {
    if (!rows.length) continue;
    any += rows.length;
    const h = document.createElement("h4"); h.className = "smallH"; h.textContent = title + " (" + rows.length + ")"; box.appendChild(h);
    for (const r of rows) {
      const l = document.createElement("label"); l.className = "note"; l.style.display = "block";
      l.innerHTML = '<input type="checkbox" ' + (r.use ? "checked" : "") + "> " + fmt(r) + (r.err ? ' <span class="muted" style="color:#b3261e">· nicht gespeichert: ' + esc(r.err) + "</span>" : "");
      l.querySelector("input").onchange = e => { r.use = e.target.checked; };
      box.appendChild(l);
    }
  }
  $("genPreview").hidden = !any;
}
$("genBtn").onclick = async () => {
  const msg = $("genPlan"), { deckId, deck, words } = packDeckWords();
  genNote = "";
  if (!deck || !isEditable(deck)) { msg.textContent = "Dieses Set kann nur sein Besitzer ändern."; return; }
  const by0 = await genBankOf(deckId, true);
  await glossMissingOf(deckId, true);
  const plan = genPlanOf(words, by0);
  if (!plan.total) { msg.textContent = datenPlanText(plan, genOpts()); return; }   // nichts fehlt: kein Aufruf
  if (genProp && [genProp.verbs, genProp.adds, genProp.main, genProp.tr, genProp.bank, genProp.stories, genProp.storyQ, genProp.gloss].some(l => l && l.length) && !confirm("Die letzte Vorschau " + (genWhere === "import" ? "(liegt auf dem Reiter Import) " : "") + "ist noch nicht gespeichert. Verwerfen und neu ergänzen?")) return;
  genPlace("list");
  const btn = $("genBtn"); btn.disabled = true;
  const prop = { deckId, verbs: plan.verbs.map(m => ({ m, use: true })), adds: [], main: [], tr: [], bank: [], stories: [], storyQ: [], gloss: [] };
  let problem = "", conceptAsked = false;
  const batch = async (todo, size, label, run) => {
    const n = Math.ceil(todo.length / size);
    for (let i = 0; i < n && !problem; i++) {
      msg.textContent = label + ": Paket " + (i + 1) + " von " + n + " …";
      try { await run(todo.slice(i * size, (i + 1) * size)); } catch (e) { problem = e.message || String(e); }   // fertige Pakete bleiben erhalten
    }
  };
  const ask = (part, mode) => askExamples(deck.lang_name, part.map(v => ({ id: v.id, en: v.en, de: v.de, hint: v.hint || "", ...(mode ? { example: v.example } : {}) })), mode);
  await batch(plan.main, EXAMPLE_BATCH, "Hauptsätze", async part => {
    const by = new Map(part.map(v => [v.id, v]));
    for (const r of await ask(part)) { const v = by.get(r.id); if (v && r.example) prop.main.push({ v, example: r.example, example_de: r.example_de || "", use: true }); }
  });
  await batch(plan.tr, EXAMPLE_BATCH, "Übersetzungen", async part => {
    const by = new Map(part.map(v => [v.id, v]));
    for (const r of await ask(part, "uebersetzen")) { const v = by.get(r.id); if (v && r.example_de) prop.tr.push({ v, example: v.example, example_de: r.example_de, use: true }); }
  });
  if (plan.bank.length) {
    const seen = new Set(), needOf = new Map(plan.bank.map(v => [v.id, satzNeed(v, by0[v.id])])), knownOf = new Map(plan.bank.map(v => [v.id, satzKnownSet(v, by0[v.id])]));   // F173: höchstens so viele neue Sätze, wie bis drei fehlen
    await batch(plan.bank, BANK_BATCH, "Sätze", async part => {
      const { data, error } = await sb.functions.invoke("vokabeln-saetze", { body: { lang_name: deck.lang_name, mode: "mehr", words: part.map(v => ({ id: v.id, en: v.en, de: v.de, hint: v.hint || "", have: [...knownOf.get(v.id)].slice(0, 5) })) } });   // F173: vorhandene Sätze mitgeben, damit wirklich neue kommen
      if (error) { let m = ""; try { m = (await error.context.json()).error; } catch (e) {} throw new Error(m || "Die Funktion vokabeln-saetze ist nicht erreichbar."); }
      for (const s of satzAccept(data.sentences, needOf, knownOf, seen)) prop.bank.push({ text: s.text, text_de: s.text_de, word_ids: s.word_ids, use: true });   // F173: dieselbe Prüfung wie beim Import
    });
  }
  if (plan.needConcept) {   // F167: erst das Konzept; die Kapitel folgen im nächsten Lauf, wenn der Betreiber es geprüft und gespeichert hat
    msg.textContent = "Story-Konzept …";
    try { await askConcept(deck); conceptAsked = true; } catch (e) { problem = problem || e.message || String(e); }
  }
  if (plan.stories.length) {   // F164/F167: Kapitel nacheinander, jedes im Wissen der davor (gespeicherte und in diesem Lauf neue)
    const chapterOn = conceptOk && genConcept(), order = genUnitOrder(), all = vocab.filter(v => v.deck === deckId), made = [];
    await batch(plan.stories, 1, "Kapitel", async part => {
      const u = part[0], tg = unitTagMap(unitMetaOf(deckId))[u.unit] || {};
      let body;
      if (chapterOn) {
        const brief = storyChapterBrief({ concept: chapterOn, title: seriesSaved, order, words: all, stories: storyRows.concat(made), unit: u.unit, level: tg.level, chapterTotal: order.length, setAudience: deckAudience });
        body = { lang_name: deck.lang_name, mode: "geschichte", words: brief.words, chapter: brief };
      } else body = { lang_name: deck.lang_name, mode: "geschichte", words: u.words.map(v => ({ id: v.id, en: v.en, de: v.de, hint: v.hint || "" })) };
      const { data, error } = await sb.functions.invoke("vokabeln-saetze", { body });
      if (error) { let m = ""; try { m = (await error.context.json()).error; } catch (e) {} throw new Error(m || "Die Funktion vokabeln-saetze ist nicht erreichbar."); }
      const st = data && data.story;
      if (st && st.text) {
        const row = { unit: u.unit, title: st.title, text: st.text, text_de: st.text_de || "", summary: String(st.summary || "").slice(0, STORY_SUMMARY_MAX), questions: storyQuestionsClean(st.questions, st.text), use: true };
        prop.stories.push(row); made.push(row);
      }
    });
  }
  if (plan.storyQ.length) {   // F165: vorhandene Geschichten ohne Fragen, je Geschichte ein Aufruf (nur Betreiber)
    await batch(plan.storyQ, 1, "Fragen zu Geschichten", async part => {
      const st = part[0], { data, error } = await sb.functions.invoke("vokabeln-saetze", { body: { lang_name: deck.lang_name, mode: "fragen", story: { title: st.title, text: st.text, text_de: st.text_de || "" } } });
      if (error) { let m = ""; try { m = (await error.context.json()).error; } catch (e) {} throw new Error(m || "Die Funktion vokabeln-saetze ist nicht erreichbar."); }
      const qs = storyQuestionsClean(data && data.questions, st.text);
      if (qs.length) prop.storyQ.push({ id: st.id, unit: st.unit, title: st.title, questions: qs, use: true });
    });
  }
  if (plan.gloss.length) {   // F165: Wörterbuch, je Paket ein Aufruf (nur Betreiber)
    const known = new Set(genGloss.known || []);
    await batch(plan.gloss, GLOSS_BATCH, "Wörterbuch", async part => {
      const { data, error } = await sb.functions.invoke("vokabeln-saetze", { body: { lang_name: deck.lang_name, mode: "woerterbuch", words: part.map(g => ({ id: g.form, en: g.form, example: g.ctx })) } });
      if (error) { let m = ""; try { m = (await error.context.json()).error; } catch (e) {} throw new Error(m || "Die Funktion vokabeln-saetze ist nicht erreichbar."); }
      const c = glossClean(data && data.entries, known);
      for (const r of c.rows) { known.add(r.form); prop.gloss.push({ form: r.form, de: r.de, lang: genGloss.lang, use: true }); }
    });
  }
  btn.disabled = false; paintFeatures();
  genProp = prop; genPaint();
  const c = (n, one, many) => n + " " + (n === 1 ? one : many), bits = [];
  if (prop.verbs.length) bits.push(c(prop.verbs.length, "Verb", "Verben") + " mit Formen");
  if (prop.tr.length) bits.push(c(prop.tr.length, "Übersetzung", "Übersetzungen"));
  if (prop.bank.length) bits.push(c(prop.bank.length, "Satz", "Sätze"));
  if (prop.stories.length) bits.push(c(prop.stories.length, "Kapitel", "Kapitel"));
  if (conceptAsked) bits.push("ein Konzept-Vorschlag (steht unter „Fortsetzungsgeschichte“, prüfen, ändern und speichern; danach „Daten ergänzen“ nochmal für die Kapitel)");
  if (prop.storyQ.length) bits.push("Fragen zu " + c(prop.storyQ.length, "Geschichte", "Geschichten"));
  if (prop.gloss.length) bits.push(c(prop.gloss.length, "Wörterbuch-Eintrag", "Wörterbuch-Einträge"));
  let text = bits.length ? "Ergänzt: " + bits.join(", ") + "." + (prop.stories.length || prop.verbs.length || prop.main.length || prop.tr.length || prop.bank.length || prop.storyQ.length || prop.gloss.length ? " Prüfe die Vorschau und speichere." : "") : "Claude hat nichts geliefert.";
  if (prop.bank.length) text += " Als versorgt gilt ein Wort ab " + SATZ_VORRAT_MIN + " Sätzen (der Hauptsatz zählt mit).";
  if (plan.aiMissing) text += " Weitere Sätze (" + plan.aiMissing + ") braucht Claude, das ist für dein Konto nicht freigeschaltet.";
  if (problem) text += " Achtung: " + problem + " Starte „Daten ergänzen“ später nochmal, es wird nur ergänzt, was noch fehlt.";
  msg.textContent = text;
};
$("genDrop").onclick = () => { genNote = ""; genProp = null; genPaint(); genRefresh(); };
// F164: Geschichte als Entwurf speichern; eine Unit mit Geschichte bekommt keine zweite (erst die alte auf dem Reiter Geschichten löschen)
async function saveStoryRow(deckId, r){
  if (storyRows.some(x => String(x.unit) === String(r.unit))) throw new Error("Die Unit hat inzwischen eine Geschichte.");
  await insertStory(deckId, r);
  storyRows.push({ unit: r.unit, title: r.title, text: r.text, text_de: r.text_de, summary: r.summary || null, status: "draft", questions: r.questions && r.questions.length ? r.questions : null });
}
// F165: Geschichte anlegen, mit Fragen wenn die Spalte da ist (sonst ohne; die Fragen lassen sich nach der Migration nachtragen)
async function insertStory(deckId, r){
  const row = { deck_id: deckId, unit: r.unit, title: r.title, text: r.text, text_de: r.text_de, status: "draft" };
  if (hasStoryQ && r.questions && r.questions.length) row.questions = r.questions;
  if (hasSummary && r.summary) row.summary = r.summary;
  let ins = await sb.from("stories").insert(row);
  if (ins.error && ins.error.code === "42703" && row.summary) { hasSummary = false; delete row.summary; ins = await sb.from("stories").insert(row); }
  if (ins.error && ins.error.code === "42703" && row.questions) { hasStoryQ = false; delete row.questions; ins = await sb.from("stories").insert(row); }
  if (ins.error) throw ins.error.code === "42P01" ? new Error("Führe zuerst migration-geschichten.sql aus.") : ins.error;
}
// F165: Fragen zu einer vorhandenen Geschichte speichern (nur wenn sie noch keine hat)
async function saveStoryQRow(r){
  const cur = storyRows.find(x => x.id === r.id);
  if (!cur) throw new Error("Die Geschichte gibt es nicht mehr.");
  if (storyHasQuestions(cur)) throw new Error("Die Geschichte hat inzwischen Fragen.");
  const res = await sb.from("stories").update({ questions: r.questions }).eq("id", r.id).select("id");
  if (res.error) throw res.error.code === "42703" ? new Error("Führe zuerst migration-geschichten-fragen.sql aus.") : res.error;
  if (!res.data || !res.data.length) throw new Error("Es wurde nichts gespeichert (keine Berechtigung?).");
  cur.questions = r.questions;
}
// F160: Ergänzung aus der Antwortdatei. Nur Felder, die beim Wort noch leer sind (zwischen Einlesen und Speichern kann sich etwas geändert haben).
async function saveAddRow(r){
  const cur = vocab.find(x => x.id === r.v.id);
  if (!cur) throw new Error("Das Wort gibt es nicht mehr.");
  const f = r.fields, upd = {};
  if (f.example && !(cur.example || "").trim() && hasExample) { upd.example = f.example; if (f.example_de && hasExampleDe) upd.example_de = f.example_de; }
  else if (f.example_de && hasExampleDe && (cur.example || "").trim() && !(cur.example_de || "").trim()) upd.example_de = f.example_de;
  if (f.past && hasForms && !cur.past && !cur.participle) { upd.past = f.past; upd.participle = f.participle; }
  if (!Object.keys(upd).length) throw new Error("Das Wort hat die Angaben inzwischen.");
  const res = await sb.from("vocab").update(upd).eq("id", cur.id).select("id");
  if (res.error) throw res.error;
  if (!res.data || !res.data.length) throw new Error("Es wurde nichts gespeichert (keine Berechtigung?).");
  Object.assign(cur, upd);
}
// F173: viele Sätze auf einmal (Import). Ids werden hier vergeben, damit Sätze und Wort-Verknüpfungen je in einem Aufruf gehen.
async function saveBankRows(deckId, list){
  sentByDeck[deckId] = null;
  const mk = () => (window.crypto && crypto.randomUUID) ? crypto.randomUUID() : null;
  if (!mk()) { for (const r of list) await saveBankRow(deckId, r); return; }
  for (let i = 0; i < list.length; i += 100) {
    const part = list.slice(i, i + 100).map(r => ({ ...r, id: mk() }));
    const ins = await sb.from("vocab_sentences").insert(part.map(r => ({ id: r.id, deck_id: deckId, text: r.text, text_de: r.text_de })));
    if (ins.error) throw ins.error;
    const lk = await sb.from("sentence_words").insert(part.flatMap(r => r.word_ids.map(w => ({ sentence_id: r.id, word_id: w }))));
    if (lk.error) throw lk.error;
  }
}
// F173: Hat ein Wort noch keinen Hauptsatz, wird der erste gespeicherte Satz sein Hauptsatz (Karte, Wörterliste, Puzzle lesen ihn dort)
async function setMainFromBank(r){
  if (!hasExample) return;
  for (const id of r.word_ids) {
    const v = vocab.find(x => x.id === id);
    const upd = mainFromBank(v, r, hasExampleDe);
    if (!upd) continue;
    const res = await sb.from("vocab").update(upd).eq("id", id).select("id");
    if (!res.error && res.data && res.data.length) Object.assign(v, upd);
  }
}
async function saveBankRow(deckId, r){
  sentByDeck[deckId] = null;   // F172: Anzeige in den Details neu laden
  const ins = await sb.from("vocab_sentences").insert({ deck_id: deckId, text: r.text, text_de: r.text_de }).select("id").single();
  if (ins.error) throw ins.error;
  const lk = await sb.from("sentence_words").insert(r.word_ids.map(w => ({ sentence_id: ins.data.id, word_id: w })));
  if (lk.error) throw lk.error;
}
$("genApply").onclick = async () => {
  if (!genProp) return;
  const msg = $("genPlan"), btn = $("genApply"), prop = genProp;
  const sel = [...(prop.verbs || []).map(r => ({ r, kind: "verb" })), ...(prop.adds || []).map(r => ({ r, kind: "add" })), ...(prop.stories || []).map(r => ({ r, kind: "story" })), ...(prop.storyQ || []).map(r => ({ r, kind: "storyq" })), ...prop.main.map(r => ({ r, kind: "main" })), ...prop.tr.map(r => ({ r, kind: "tr" })), ...prop.bank.map(r => ({ r, kind: "bank" }))].filter(x => x.r.use);
  const glossSel = (prop.gloss || []).filter(r => r.use);
  if (!sel.length && !glossSel.length) { msg.textContent = "Nichts angehakt."; return; }
  btn.disabled = true; let ok = 0, fail = 0;
  for (let i = 0; i < glossSel.length; i += 200) {   // F165: Wörterbuch in Paketen; bereits Vorhandenes bleibt unberührt (ignoreDuplicates)
    const part = glossSel.slice(i, i + 200);
    const res = await sb.from("word_gloss").upsert(part.map(r => ({ lang: r.lang, form: r.form, de: r.de })), { onConflict: "lang,form", ignoreDuplicates: true });
    for (const r of part) { r.err = res.error ? (res.error.code === "42P01" ? "Führe zuerst migration-woerterbuch.sql aus." : contentErrorText(res.error)) : ""; if (res.error) fail++; else { r.saved = true; ok++; } }
  }
  const have = (prop.verbs || []).some(x => x.use) ? await packExistingSentences(prop.deckId) : null, vstate = { deckId: prop.deckId, noBank: false };
  for (const { r, kind } of sel) {
    r.err = "";
    try {
      if (kind === "bank") { await saveBankRow(prop.deckId, r); await setMainFromBank(r); }
      else if (kind === "verb") await saveVerbRow(r.m, have, vstate);
      else if (kind === "add") await saveAddRow(r);
      else if (kind === "story") await saveStoryRow(prop.deckId, r);
      else if (kind === "storyq") await saveStoryQRow(r);
      else {
        // nur die Satzfelder; ein Wort, das inzwischen einen anderen Satz hat, bleibt unberührt
        const cur = vocab.find(x => x.id === r.v.id);
        if (!cur) throw new Error("Das Wort gibt es nicht mehr.");
        if (kind === "main" && (cur.example || "").trim()) throw new Error("Das Wort hat inzwischen einen Satz.");
        if (kind === "tr" && (((cur.example || "") !== (r.example || "")) || (cur.example_de || "").trim())) throw new Error("Der Satz hat sich inzwischen geändert.");
        const upd = kind === "main" ? { example: r.example, ...(hasExampleDe ? { example_de: r.example_de || null } : {}) } : { example_de: r.example_de };
        const res = await sb.from("vocab").update(upd).eq("id", r.v.id).select("id");
        if (res.error) throw res.error;
        if (!res.data || !res.data.length) throw new Error("Es wurde nichts gespeichert (keine Berechtigung?).");
        Object.assign(cur, upd);
      }
      r.saved = true; ok++;
    } catch (e) { r.err = e.code === "42P01" ? "Führe zuerst migration-satz-vorrat.sql aus." : contentErrorText(e); fail++; }
  }
  for (const k of ["verbs", "adds", "stories", "storyQ", "main", "tr", "bank", "gloss"]) prop[k] = (prop[k] || []).filter(r => !r.saved);   // Gespeichertes verschwindet, der Rest bleibt in der Vorschau
  genBank = null; genGloss = { deckId: null, list: [] }; btn.disabled = false;
  const rest = prop.verbs.length + prop.adds.length + prop.stories.length + prop.storyQ.length + prop.main.length + prop.tr.length + prop.bank.length + prop.gloss.length;
  msg.textContent = ok + (ok === 1 ? " Eintrag gespeichert" : " Einträge gespeichert") + (fail ? ", " + fail + " nicht gespeichert (siehe Vorschau, dort bleiben sie)" : "") + (rest && !fail ? ". Nicht angehakte bleiben in der Vorschau." : ".");
  if (!rest) genProp = null;
  genNote = msg.textContent; if (genWhere === "import") $("bankMsg").textContent = msg.textContent;
  genPaint(); renderVocab(); storyLoad();
};

/* ---------- Satz-Vorrat erzeugen (F139, nur Betreiber) ---------- */
const BANK_BATCH = 20;   // Wörter je Aufruf (je drei Sätze)
let bankProp = null;     // { deckId, rows: [{ text, text_de, word_ids, use }] }
function bankPaint(){
  const list = $("bankList"); list.innerHTML = "";
  $("bankApplyRow").hidden = !bankProp || !(bankProp.rows.length || (bankProp.stories || []).length || (bankProp.storyQs || []).length || bankProp.concept);
  const ps = $("packStories"); ps.innerHTML = "";
  if (!bankProp) return;
  if (bankProp.concept) {   // F167: Story-Konzept aus der Datei
    const k = bankProp.concept, l = document.createElement("label"); l.className = "note"; l.style.display = "block";
    l.innerHTML = '<input type="checkbox" ' + (k.use ? "checked" : "") + '> Story-Konzept <b>' + esc(k.title) + "</b> (Kinder sehen es nie): " + STORY_CONCEPT_FIELDS.map(f => "<br><b>" + esc(f.label) + ":</b> " + esc(k[f.key])).join("");
    l.querySelector("input").onchange = e => { k.use = e.target.checked; };
    ps.appendChild(l);
  }
  (bankProp.stories || []).forEach(st => {
    const l = document.createElement("label"); l.className = "note"; l.style.display = "block";
    l.innerHTML = '<input type="checkbox" ' + (st.use ? "checked" : "") + '> Geschichte <b>' + esc(st.title) + "</b> (Unit " + esc(st.unit) + ", Entwurf): " + esc(st.text) + ' <span class="muted">' + esc(st.text_de) + "</span>" + (st.summary ? '<br><i class="muted">Kurzfassung: ' + esc(st.summary) + "</i>" : "") + storyQHtml(st.questions);
    l.querySelector("input").onchange = e => { st.use = e.target.checked; };
    ps.appendChild(l);
  });
  (bankProp.storyQs || []).forEach(st => {   // F165: Fragen zu Geschichten, die schon im Set stehen
    const l = document.createElement("label"); l.className = "note"; l.style.display = "block";
    l.innerHTML = '<input type="checkbox" ' + (st.use ? "checked" : "") + '> Fragen zur vorhandenen Geschichte <b>' + esc(st.title) + "</b> (Unit " + esc(st.unit) + ")" + storyQHtml(st.questions);
    l.querySelector("input").onchange = e => { st.use = e.target.checked; };
    ps.appendChild(l);
  });
  const name = id => { const v = vocab.find(x => x.id === id); return v ? v.en : id; };
  bankProp.rows.forEach((r, i) => {
    const l = document.createElement("label"); l.className = "note"; l.style.display = "block";
    l.innerHTML = '<input type="checkbox" ' + (r.use ? "checked" : "") + ' data-i="' + i + '"> <b>' + esc(r.text) + "</b> · " + esc(r.text_de) + " <i>(" + esc(r.word_ids.map(name).join(", ")) + ")</i>";
    l.querySelector("input").onchange = e => { r.use = e.target.checked; };
    list.appendChild(l);
  });
}
$("bankDrop").onclick = () => { bankProp = null; $("packStories").innerHTML = ""; $("bankMsg").textContent = ""; bankPaint(); };
$("bankApply").onclick = async () => {
  const msg = $("bankMsg"); if (!bankProp) return;
  const rows = bankProp.rows.filter(r => r.use);
  const stories = (bankProp.stories || []).filter(r => r.use), storyQs = (bankProp.storyQs || []).filter(r => r.use);
  const kon = bankProp.concept && bankProp.concept.use ? bankProp.concept : null;
  if (!rows.length && !stories.length && !storyQs.length && !kon) { msg.textContent = "Nichts angehakt."; return; }
  $("bankApply").disabled = true; let n = 0;
  try {
    for (const r of rows) {
      await saveBankRow(bankProp.deckId, r);
      await setMainFromBank(r);   // F174: wie „Daten ergänzen“: erster Satz wird Hauptsatz, vorhandene bleiben
      n++;
    }
    if (kon) await saveConceptRow(bankProp.deckId, kon);   // vor den Kapiteln, damit der Titel steht
    let ns = 0;
    for (const st of stories) {
      await insertStory(bankProp.deckId, st);
      ns++;
    }
    let nq = 0;
    for (const st of storyQs) { await saveStoryQRow(st); nq++; }
    genBank = null;
    msg.textContent = n + " Sätze gespeichert" + (kon ? ", Story-Konzept „" + kon.title + "“" : "") + (stories.length ? ", " + ns + " Geschichten als Entwurf (bitte auf dem Reiter Geschichten prüfen und freigeben)" : "") + (nq ? ", Fragen zu " + nq + " vorhandenen Geschichten (bitte auf dem Reiter Geschichten prüfen)" : "") + "."; bankProp = null; bankPaint(); storyLoad();
  } catch (e) {
    msg.textContent = (e.code === "42P01" ? "Führe zuerst migration-satz-vorrat.sql aus. " : "Fehler: " + (e.message || e) + ". ") + n + " Sätze sind schon gespeichert.";
  }
  $("bankApply").disabled = false;
};

/* ---------- F149: Sätze und Geschichten per JSON-Datei (ohne API, nur Betreiber) ---------- */
async function packExistingSentences(deckId){
  // { texts: Set(klein), byWord: { wordId: [text] } }; ohne Migration (42P01) leer
  const out = { texts: new Set(), byWord: {} };
  try {
    const r = await fetchAll(() => sb.from("vocab_sentences").select("id,text,sentence_words(word_id)").eq("deck_id", deckId).order("id"));
    if (r.error) return out;
    for (const s of r.data) {
      out.texts.add(String(s.text).trim().toLowerCase());
      for (const l of s.sentence_words || []) (out.byWord[l.word_id] = out.byWord[l.word_id] || []).push(s.text);
    }
  } catch (e) {}
  return out;
}
function packDeckWords(){
  const deckId = $("deckFilter").value, f = $("unitFilter").value;
  const deck = decks.find(d => d.id === deckId);
  return { deckId, deck, words: vocab.filter(v => v.deck === deckId && (!f || String(v.unit) === f)) };
}
$("packOut").onclick = async () => {
  const msg = $("bankMsg"), { deckId, deck, words } = packDeckWords();
  if (!deck || !words.length) { msg.textContent = "Wähle ein Set mit Wörtern."; return; }
  const ex = await packExistingSentences(deckId);
  const gm = await glossMissingOf(deckId, true);   // F165: fehlende Wörterbuch-Wörter gehen mit in die Datei (nur Betreiber)
  const data = satzpaketExport(deck, words, ex.byWord, gm.ok ? gm.list : [], storyRows, conceptOk ? { concept: genConcept(), title: seriesSaved, units: genUnitOrder(), meta: unitMetaOf(deckId) } : null);
  const blob = new Blob([JSON.stringify(data, null, 1)], { type: "application/json" });
  const a = document.createElement("a"), name = "woerter-" + String(deck.id).replace(/[^a-z0-9_-]/gi, "") + (($("unitFilter").value) ? "-unit-" + $("unitFilter").value.replace(/[^a-z0-9_-]/gi, "") : "") + ".json";
  a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  msg.textContent = words.length + " Wörter als " + name + " geladen. Gib die Datei Claude und lies die Antwortdatei hier ein.";
};
$("packIn").onchange = async e => {
  const msg = $("bankMsg"), file = e.target.files[0]; e.target.value = "";
  if (!file) return;
  const { deckId, words } = packDeckWords();
  if (!deckId) { msg.textContent = "Wähle zuerst das Set."; return; }
  if (file.size > SATZPAKET_FILE_MAX) { msg.textContent = "Die Datei ist zu groß."; return; }
  const all = vocab.filter(v => v.deck === deckId);
  const ex = await packExistingSentences(deckId);
  let old = [];
  try {
    let r = await sb.from("stories").select("id,unit,title,text,questions").eq("deck_id", deckId);
    if (r.error && r.error.code === "42703") r = await sb.from("stories").select("id,unit,title,text").eq("deck_id", deckId);   // ohne Fragen-Spalte
    if (!r.error) old = r.data || [];
  } catch (er) {}
  const r = satzpaketImport(await file.text(), { deckId, wordIds: new Set(all.map(v => v.id)), words: Object.fromEntries(all.map(v => [v.id, v])), forms: !!verbInfoFor((decks.find(d => d.id === deckId) || {}).lang), units: new Set(all.map(v => String(v.unit))), sentenceTexts: ex.texts, stories: old, concepts: conceptOk, hasConcept: !!genConcept(), series: !!seriesSaved || !!conceptRow, glossOk: !!me.is_operator, glossKnown: (await glossMissingOf(deckId)).known });
  if (r.errors.length) { msg.textContent = r.errors.join(" "); return; }
  bankProp = { deckId, rows: r.sentences.map(s => Object.assign({ use: true }, s)), concept: r.concept ? Object.assign({ use: true }, r.concept) : null, stories: r.stories.map(s => Object.assign({ use: true }, s)), storyQs: (r.storyQuestions || []).map(s => Object.assign({ use: true }, s)) };
  msg.textContent = satzpaketSummary(r) + " Prüfe sie und speichere.";
  if (r.gloss.length) {   // F165: Wörterbuch kommt in dieselbe Vorschau
    const l = glossLang((decks.find(d => d.id === deckId) || {}).lang);
    if (genProp && genProp.deckId !== deckId) genProp = null;
    genProp = genProp || { deckId, verbs: [], adds: [], main: [], tr: [], bank: [], stories: [], gloss: [] };
    genPlace("import");
    genProp.gloss = (genProp.gloss || []).filter(x => !r.gloss.some(g => g.form === x.form)).concat(r.gloss.map(g => ({ form: g.form, de: g.de, lang: l, use: true })));
    genPaint(); msg.textContent += " Das Wörterbuch steht in der Vorschau darunter.";
  }
  if (r.additions.length) {   // F160: Ergänzungen zu Wörtern kommen in die gemeinsame Vorschau („Daten ergänzen“)
    const byId = new Map(all.map(v => [v.id, v]));
    if (genProp && genProp.deckId !== deckId) genProp = null;
    genProp = genProp || { deckId, verbs: [], adds: [], main: [], tr: [], bank: [], stories: [], storyQ: [] };
    genPlace("import");
    genProp.adds = (genProp.adds || []).filter(x => !r.additions.some(a => a.id === x.v.id)).concat(r.additions.map(a => ({ v: byId.get(a.id), fields: a.fields, use: true })));
    genPaint(); msg.textContent += " Die Ergänzungen zu Wörtern stehen in der Vorschau darunter.";
  }
  bankPaint();
};

// F167: Konzept aus der Antwortdatei speichern; ein schon gespeicherter Serientitel bleibt, sonst wird der Titel des Konzepts der Serientitel
async function saveConceptRow(deckId, k){
  const c = storyConceptClean(k), title = seriesSaved || storySeriesClean(k.title);
  const u = await sb.from("decks").update({ story_series: title }).eq("id", deckId).select("id");
  if (u.error || !(u.data || []).length) throw new Error("Der Titel der Geschichte ließ sich nicht speichern.");
  const w = await sb.from("story_concepts").upsert({ deck_id: deckId, ...c, updated_at: new Date().toISOString() });
  if (w.error) throw w.error.code === "42P01" ? new Error("Führe zuerst migration-geschichten-konzept.sql aus.") : w.error;
  seriesSaved = title; conceptRow = c;
}

/* ---------- Geschichten (F97): Betreiber lässt Entwurf schreiben, Eltern/Betreiber prüfen und geben frei ---------- */
let storyRows = [], hasStoryQ = true, hasSummary = true;   // hasStoryQ: Spalte stories.questions (F165), hasSummary: stories.summary (F167) ist da
let conceptRow = null, conceptOk = false, seriesSaved = "", deckAudience = null, hasAudience = false;   // F167: gespeichertes Konzept, Tabelle story_concepts ist da, gespeicherter Serientitel
// Fragen einer Geschichte als HTML für Vorschau und Prüfliste (richtige Antwort fett)
function storyQHtml(qs){
  if (!qs || !qs.length) return "";
  return '<ol class="muted" style="margin:4px 0 4px 18px">' + qs.map(x => "<li>" + esc(x.q) + "<br>" + x.options.map((o, i) => i === x.answer ? "<b>✓ " + esc(o) + "</b>" : esc(o)).join(" · ") + (x.quote ? "<br><i>„" + esc(x.quote) + "“</i>" : "") + "</li>").join("") + "</ol>";
}
async function storyLoad(){
  const deckId = $("deckFilter").value; storyRows = [];
  try {
    let r = await sb.from("stories").select("id,unit,title,text,text_de,status,questions,summary").eq("deck_id", deckId).order("created_at");
    if (r.error && r.error.code === "42703") { hasSummary = false; r = await sb.from("stories").select("id,unit,title,text,text_de,status,questions").eq("deck_id", deckId).order("created_at"); }
    if (r.error && r.error.code === "42703") { hasStoryQ = false; r = await sb.from("stories").select("id,unit,title,text,text_de,status").eq("deck_id", deckId).order("created_at"); }
    if (!r.error) storyRows = r.data || [];
  } catch (e) {}
  // F166: Serientitel des Sets (decks.story_series); fehlt die Spalte noch, bleibt das Feld weg
  hasSeries = false; $("seriesTitle").value = ""; seriesSaved = ""; deckAudience = null;
  try {
    let r = await sb.from("decks").select("story_series,audience").eq("id", deckId).maybeSingle();
    hasAudience = !(r.error && r.error.code === "42703");
    if (!hasAudience) r = await sb.from("decks").select("story_series").eq("id", deckId).maybeSingle();
    if (!r.error && r.data) { hasSeries = true; seriesSaved = r.data.story_series || ""; $("seriesTitle").value = seriesSaved; deckAudience = r.data.audience || null; }
  } catch (e) {}
  // F167: Story-Konzept (nur Betreiber sieht und ändert es; ohne Tabelle läuft alles wie bisher)
  conceptRow = null; conceptOk = false;
  if (me && me.is_operator) {
    try {
      const r = await sb.from("story_concepts").select("audience,characters,plot,ending,threads").eq("deck_id", deckId).maybeSingle();
      if (!r.error) { conceptOk = true; conceptRow = r.data ? storyConceptClean(r.data) : null; }
    } catch (e) {}
  }
  conceptPaint(); storyPaint(); genRefresh();
}
let hasSeries = false;
// F167: Felder des Konzepts. Der Titel steht im Feld seriesTitle (= decks.story_series), nicht doppelt.
function conceptFieldsInit(){
  const f = $("conceptForm"); if (f.childElementCount) return;
  for (const x of STORY_CONCEPT_FIELDS) {
    const l = document.createElement("label"); l.className = "label"; l.textContent = x.label;
    const a = document.createElement("textarea"); a.id = "concept_" + x.key; a.rows = 3; a.maxLength = STORY_CONCEPT_MAX; a.placeholder = x.hint; a.style.width = "100%"; a.style.font = "inherit";
    l.appendChild(a); f.appendChild(l);
  }
}
function conceptPaint(){
  conceptFieldsInit();
  $("conceptBox").hidden = !hasSeries || !(storyRows.length || conceptOk);
  $("conceptFields").hidden = !conceptOk;
  $("audienceRow").hidden = !conceptOk || !hasAudience; $("deckAudience").value = deckAudience || "";
  for (const x of STORY_CONCEPT_FIELDS) $("concept_" + x.key).value = conceptRow ? conceptRow[x.key] : "";
}
const conceptRead = () => storyConceptClean(Object.fromEntries(STORY_CONCEPT_FIELDS.map(x => [x.key, $("concept_" + x.key).value])));
const conceptFill = c => { for (const x of STORY_CONCEPT_FIELDS) $("concept_" + x.key).value = c[x.key] || ""; };
// Konzept von Claude vorschlagen lassen und in die Felder schreiben (nicht speichern)
async function askConcept(deck){
  const d = $("deckFilter").value, order = genUnitOrder(), all = vocab.filter(v => v.deck === d);
  // Zielgruppe des Sets (gespeichert oder oben gewählt), sonst was im Feld „Zielgruppe und Ton“ steht; nie raten
  const sel = $("audienceRow").hidden ? deckAudience : ($("deckAudience").value || null), typed = conceptRead().audience;
  const aud = storyAudienceLabel(sel) ? storyAudienceLabel(sel) + (typed ? ". " + typed : "") : typed;
  if (!aud) throw new Error(STORY_AUDIENCE_HINT);
  const brief = storyConceptBrief(deck.name, order, all, unitMetaOf(d), aud);
  const { data, error } = await sb.functions.invoke("vokabeln-saetze", { body: { lang_name: deck.lang_name, mode: "konzept", brief } });
  if (error) { let m = ""; try { m = (await error.context.json()).error; } catch (e) {} throw new Error(m || "Die Funktion vokabeln-saetze ist nicht erreichbar."); }
  const c = data && data.concept; if (!c) throw new Error("Claude hat kein Konzept geliefert.");
  conceptFill(storyConceptClean(c)); if (!$("seriesTitle").value.trim()) $("seriesTitle").value = storySeriesClean(c.title);
  $("conceptBox").hidden = false; $("conceptBox").open = true; $("seriesMsg").textContent = "Vorschlag von Claude: bitte prüfen, ändern und speichern.";
}
$("conceptAsk").onclick = async function(){
  const deck = decks.find(x => x.id === $("deckFilter").value), msg = $("seriesMsg");
  if (!deck) return;
  if (!storyConceptEmpty(conceptRead()) && !confirm("Die Felder werden durch den Vorschlag ersetzt. Weitermachen?")) return;
  this.disabled = true; msg.textContent = "Claude schreibt einen Vorschlag …";
  try { await askConcept(deck); } catch (e) { msg.textContent = "Fehler: " + (e.message || e); }
  this.disabled = false;
};
$("seriesSave").onclick = async () => {
  const deckId = $("deckFilter").value, v = storySeriesClean($("seriesTitle").value), msg = $("seriesMsg"), c = conceptRead();
  const withConcept = conceptOk && !storyConceptEmpty(c);
  if (withConcept) { const p = storyConceptProblem(c, v); if (p) { msg.textContent = p; return; } }
  const upd = { story_series: v || null };
  if (conceptOk && hasAudience) upd.audience = $("deckAudience").value || null;
  const r = await sb.from("decks").update(upd).eq("id", deckId).select("id");
  if (r.error) { msg.textContent = "Fehler: " + r.error.message; return; }
  if (!(r.data || []).length) { msg.textContent = "Nicht gespeichert (keine Berechtigung für dieses Set)."; return; }
  seriesSaved = v; $("seriesTitle").value = v; if (upd.audience !== undefined) deckAudience = upd.audience;
  let note = "";
  if (conceptOk) {
    const w = withConcept ? await sb.from("story_concepts").upsert({ deck_id: deckId, ...c, updated_at: new Date().toISOString() }) : await sb.from("story_concepts").delete().eq("deck_id", deckId);
    if (w.error) { msg.textContent = "Titel gespeichert, Konzept nicht: " + w.error.message; return; }
    conceptRow = withConcept ? c : null;
    note = withConcept ? " Das Konzept ist gespeichert, „Daten ergänzen“ schreibt jetzt Kapitel dazu." : "";
  }
  msg.textContent = (v ? "Gespeichert. Die Geschichten sind jetzt Kapitel." : "Gespeichert. Die Geschichten sind wieder lose.") + note;
  genRefresh();
};
const storyOpen = new Set();   // aufgeklappte Kapitel bleiben nach Freigeben o. ä. offen
function storyPaint(){
  const dk = decks.find(x => x.id === $("deckFilter").value); $("storiesSet").textContent = dk ? "· " + dk.name : "";
  const list = $("storyList"); list.innerHTML = "";
  $("storyBox").hidden = !storyRows.length; $("storiesEmpty").hidden = !!storyRows.length;
  for (const st of storyRows) {
    const d = document.createElement("details"); d.className = "note"; d.open = storyOpen.has(st.id); d.addEventListener("toggle", () => { if (d.open) storyOpen.add(st.id); else storyOpen.delete(st.id); });
    d.innerHTML = "<summary><b>" + esc(st.title) + "</b> · Unit " + esc(st.unit) + " · <i>" + (st.status === "approved" ? "freigegeben" : "Entwurf") + "</i></summary>" + esc(st.text) + "<br><span class=\"muted\">" + esc(st.text_de || "") + "</span>" + (storyHasQuestions(st) ? storyQHtml(storyQuestionsClean(st.questions, st.text)) : '<br><i class="muted">Keine Fragen (Kinder lesen nur)</i><br>');
    const mk = (label, fn) => { const b = document.createElement("button"); b.type = "button"; b.className = "btn ghost small"; b.textContent = label; b.onclick = fn; d.appendChild(b); d.appendChild(document.createTextNode(" ")); };
    mk(st.status === "approved" ? "Zurück zum Entwurf" : "Freigeben", async () => {
      const r = await sb.from("stories").update({ status: st.status === "approved" ? "draft" : "approved" }).eq("id", st.id);
      if (r.error) { $("storyMsg").textContent = "Fehler: " + r.error.message; return; }
      storyLoad();
    });
    if (storyHasQuestions(st)) {
      let qArmed = false;
      mk("Fragen entfernen", async function(){
        if (!qArmed) { qArmed = true; this.textContent = "Wirklich?"; return; }
        const r = await sb.from("stories").update({ questions: null }).eq("id", st.id);
        if (r.error) { $("storyMsg").textContent = "Fehler: " + r.error.message; return; }
        storyLoad();
      });
    }
    let armed = false;
    mk("Löschen", async function(){
      if (!armed) { armed = true; this.textContent = "Wirklich?"; return; }
      await sb.from("stories").delete().eq("id", st.id); storyLoad();
    });
    list.appendChild(d);
  }
}
$("deckFilter").addEventListener("change", storyLoad);
/* ---------- boot ---------- */
parentBoot({ page: "vokabeln", onReady: async profile => {
  me = profile; showTab(TABS[location.hash.slice(1)] ? location.hash.slice(1) : "list");
  await loadDecks(); await loadVocab(); storyLoad();
  paintFeatures().then(genRefresh);   // F160: erst wenn die Freigaben da sind, weiß der Plan, ob Claude mitarbeiten darf
} });

/* ---------- F110: Niveau und Themen per KI vorschlagen (nur Betreiber, nur eigene Sets) ---------- */
let tagProp = null, tagArmed = "";   // tagProp: { deck, rows: [{ unit, title, level, topics, use }] }; tagArmed: Schlüssel der Kostenbestätigung
function tagAiPaint(deck, on){
  $("tagAiBox").hidden = !on;
  if (!on || (tagProp && tagProp.deck !== deck)) { tagProp = null; tagArmed = ""; }
  tagAiList();
}
function tagAiList(){
  const list = $("tagAiList"); list.innerHTML = "";
  $("tagAiApplyRow").hidden = !tagProp || !tagProp.rows.length;
  if (!tagProp) return;
  const tags = unitTagMap(unitMetaOf(tagProp.deck));
  tagProp.rows.forEach((r, i) => {
    const row = document.createElement("div"); row.className = "row"; row.style.alignItems = "center"; row.id = "tagProp-" + r.unit;
    const use = document.createElement("input"); use.type = "checkbox"; use.checked = r.use; use.id = "tagUse-" + r.unit; use.setAttribute("aria-label", "Vorschlag für Unit " + r.unit + " übernehmen");
    use.onchange = () => { r.use = use.checked; };
    const name = document.createElement("b"); name.textContent = r.title;
    const level = document.createElement("select"); level.id = "tagLevel-" + r.unit; level.setAttribute("aria-label", "Niveau der Unit " + r.unit);
    level.add(new Option("Niveau", "")); for (const l of WS_LEVELS) level.add(new Option(l, l)); level.value = r.level || "";
    level.onchange = () => { r.level = level.value || null; };
    const det = document.createElement("details"); det.className = "pick";
    const sum = document.createElement("summary"); sum.className = "textIn"; sum.id = "tagTopicsSum-" + r.unit;
    const paint = () => { sum.textContent = r.topics.length ? "Themen: " + r.topics.map(topicName).join(", ") : "Keine Themen"; };
    paint(); det.append(sum);
    const chips = document.createElement("div"); chips.className = "row"; chips.style.flexWrap = "wrap";
    for (const [id, tn] of Object.entries(PATH_TOPICS)) {
      const l = document.createElement("label"); l.className = "note"; l.style.whiteSpace = "nowrap";
      const c = document.createElement("input"); c.type = "checkbox"; c.id = "tagTopic-" + r.unit + "-" + id; c.checked = r.topics.includes(id);
      c.onchange = () => { r.topics = Object.keys(PATH_TOPICS).filter(x => x === id ? c.checked : r.topics.includes(x)); paint(); };
      l.append(c, " " + tn); chips.append(l);
    }
    det.append(chips);
    const old = tags[r.unit], was = document.createElement("span"); was.className = "note";
    was.textContent = old && (old.level || (old.topics || []).length) ? "bisher: " + [old.level, (old.topics || []).map(topicName).join(", ")].filter(Boolean).join(" · ") : "bisher: nichts eingetragen";
    row.append(use, name, level, det, was); list.append(row);
  });
}
async function tagAiCall(body){
  const { data, error } = await sb.functions.invoke("vokabeln-set", { body });
  if (error) {
    let m = ""; try { m = (await error.context.json()).error; } catch (e) {}
    throw new Error(m || "Die Werkstatt ist nicht erreichbar. Ist die Funktion vokabeln-set in Supabase eingerichtet?");
  }
  return data;
}
let tagBusy = false;
$("tagAiGo").onclick = async () => {
  if (tagBusy) return;
  const deck = $("deckFilter").value, d = decks.find(x => x.id === deck), msg = $("tagAiMsg");
  if (!d || !isEditable(d)) return;
  const meta = unitMetaOf(deck), tags = unitTagMap(meta);
  const all = unitsOrdered(vocab.filter(v => v.deck === deck).map(v => String(v.unit)), meta).map(u => ({
    unit: u, title: unitText(u, meta),
    words: vocab.filter(v => v.deck === deck && String(v.unit) === u).sort((a, b) => (a.sort || 0) - (b.sort || 0)).slice(0, UNIT_TAG_WORDS).map(v => ({ en: v.en, de: v.de }))
  }));
  const cand = unitTagCandidates(all, tags, $("tagAiAll").checked);
  if (!cand.length) { msg.textContent = "Alle Units haben schon Niveau und Themen."; tagArmed = ""; return; }
  const batches = unitTagBatches(cand), cents = batches.reduce((n, b) => n + unitTagCostCents(b), 0);
  const key = deck + "|" + cand.length + "|" + $("tagAiAll").checked;
  if (tagArmed !== key) {
    tagArmed = key; setTimeout(() => { if (tagArmed === key) { tagArmed = ""; msg.textContent = ""; $("tagAiGo").textContent = "Vorschlag holen"; } }, 8000);
    $("tagAiGo").textContent = "Jetzt Vorschlag holen";
    msg.textContent = cand.length + (cand.length === 1 ? " Unit" : " Units") + ", " + batches.length + (batches.length === 1 ? " Aufruf" : " Aufrufe") + ", " + (cents < 1 ? "unter 1 Cent" : "etwa " + (Math.round(cents * 10) / 10).toString().replace(".", ",") + " Cent") + ". Tippe noch einmal, um zu starten.";
    return;
  }
  tagArmed = ""; $("tagAiGo").textContent = "Vorschlag holen"; tagBusy = true; $("tagAiGo").classList.add("busy");
  const rows = [];
  try {
    for (let i = 0; i < batches.length; i++) {
      msg.textContent = "Claude ordnet ein … (Aufruf " + (i + 1) + " von " + batches.length + ")";
      const brief = unitTagBrief(d, batches[i]);
      const r = await tagAiCall({ mode: "themen", tags: brief });
      for (const x of unitTagClean(r, brief.units.map(u => u.key))) rows.push({ unit: x.key, title: unitText(x.key, meta), level: x.level, topics: x.topics, use: true });
    }
    msg.textContent = rows.length ? "Vorschlag fertig. Prüfe ihn, ändere, was nicht passt, und übernimm ihn." : "Claude hat nichts vorgeschlagen.";
  } catch (err) { msg.textContent = (rows.length ? "Ein Aufruf ging nicht, der Rest steht unten: " : "") + err.message; }
  tagBusy = false; $("tagAiGo").classList.remove("busy");
  tagProp = rows.length ? { deck, rows } : null; tagAiList();
};
$("tagAiDrop").onclick = () => { tagProp = null; $("tagAiMsg").textContent = "Vorschlag verworfen."; tagAiList(); };
$("tagAiApply").onclick = async () => {
  if (!tagProp) return;
  const pick = tagProp.rows.filter(r => r.use), msg = $("tagAiMsg");
  if (!pick.length) { msg.textContent = "Kein Vorschlag ausgewählt."; return; }
  const bad = pick.find(r => r.topics.length > UNIT_TOPICS_MAX);
  if (bad) { msg.textContent = "Unit " + bad.unit + ": höchstens " + UNIT_TOPICS_MAX + " Themen."; return; }
  const rows = pick.map(r => ({ deck_id: tagProp.deck, unit: r.unit, topics: r.topics, level: r.level || null }));
  const { error } = await upsertUnits(rows);
  if (error) { msg.textContent = "Konnte nicht speichern: " + error.message; return; }
  setUnitMeta(rows); tagProp = null; msg.textContent = rows.length + (rows.length === 1 ? " Unit" : " Units") + " eingeordnet.";
  renderFilter();
};
