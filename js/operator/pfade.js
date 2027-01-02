// Vokabelheft – Betreiber, Seite "Lernpfade" (betreiber-pfade.html): zentrale Pfade anlegen, bearbeiten, sortieren, löschen,
// dazu die Pfad-Datei einlesen (F87a). Den Editor liefert js/shared/pfad-editor.js. Eigene Pfade der Familien sieht der Betreiber nicht.
// Braucht vorher: js/shared/parent.js, pfad-editor.js und js/operator/common.js.

let peAllDecks = [], peD = null, centralRows = [], usage = new Map(), seriesRows = [], hasSeries = false;
const pmsg = t => { $("pathMsg").textContent = t; };

function loadError(msg){ pmsg(msg); }
async function pageLoaded(){ await loadPaths(); }
// F133: Sperre und Verlauf der zentralen Pfade
async function paintPathLog(){ ciRenderLog($("pathLogBody"), { path: true }, loadPaths); }
$("pathLogBox").addEventListener("toggle", () => { if ($("pathLogBox").open) paintPathLog(); });

async function loadPaths(){
  const t = await selectTemplates(cols => sb.from("path_templates").select(cols).is("owner_account", null).order("sort").order("title"));
  if (t.error) {
    pmsg("Pfade konnten nicht geladen werden: " + t.error.message + (t.error.code === "42P01" || t.error.code === "42703" ? " Führe zuerst migration-lernpfad.sql und migration-eigene-pfade.sql aus." : ""));
    return;
  }
  centralRows = t.data;
  try {
    peD = await peLoadData();
    peAllDecks = peD.decks;   // F183: der Export braucht auch Name und Sprache privater Sets
    // zentrale Pfade nur mit Sets, die alle sehen können oder die Premium sind
    peD = { ...peD, decks: peD.decks.filter(d => d.visibility === "shared" || d.visibility === "premium") };
  } catch (e) { pmsg("Sets konnten nicht geladen werden: " + e.message); return; }
  // F140: große Pfade; ohne migration-pfad-serien.sql bleibt alles wie bisher
  const sr = await sb.from("path_series").select("id,title,lang,goal,description,sort").order("sort").order("title");
  hasSeries = !sr.error; seriesRows = sr.error ? [] : sr.data; $("newSeries").disabled = !hasSeries; $("seriesBody").hidden = !hasSeries;
  const u = await sb.rpc("path_usage");   // ohne migration-zentrale-pfade.sql fehlt die Zahl nur
  usage = new Map(u.error ? [] : u.data.map(r => [r.template_id, r]));
  $("newCentral").disabled = false;
  await ciLoadLocks();
  renderCentral();
}

function usageText(t){
  const u = usage.get(t.id);
  return u ? "läuft bei " + u.persons + (u.persons === 1 ? " Person" : " Personen") + " (" + u.families + (u.families === 1 ? " Familie" : " Familien") + ")" : "läuft bei niemandem";
}
function renderCentral(){
  renderSeries();
  const box = $("centralBody"); box.innerHTML = "";
  const singles = centralRows.filter(t => !t.series_id || !seriesRows.some(s => s.id === t.series_id));
  if (!singles.length) box.innerHTML = '<p class="muted">Keine einzelnen zentralen Pfade.</p>';
  singles.forEach((t, i) => {
    const card = document.createElement("div"); card.className = "sheet pathItem"; card.id = "central-" + t.id;
    const hidden = pathSteps(t).filter(s => !peDeckName(peD, s.deck)).length;
    card.innerHTML = "<div><b>" + esc(t.title) + '</b><br><span class="note">' + esc(t.id) + " · " + esc(pathSummary(t)) + " · " + esc(usageText(t)) + (pathFocusIsNormal(pathFocusOf(t)) ? "" : "<br>" + esc(pathFocusText(pathFocusOf(t)))) + (t.next_id && pathChain(t.id, centralRows).length > 1 ? "<br>Danach: " + esc(pathChain(t.id, centralRows).slice(1).map(x => x.title).join(" → ")) : "") + "</span></div>" +
      (hidden ? '<div class="feedback no">' + hidden + (hidden === 1 ? " Unit liegt" : " Units liegen") + " in einem Set, das nicht für alle sichtbar ist.</div>" : "");
    const bar = document.createElement("div"); bar.className = "row";
    const btn = (label, id, fn, cls, dis) => { const b = document.createElement("button"); b.type = "button"; b.className = "btn " + (cls || "ghost") + " small"; b.id = id; b.textContent = label; b.disabled = !!dis; b.onclick = fn; bar.append(b); return b; };
    btn("↑", "centralUp-" + t.id, () => moveCentral(singles, i, -1), "ghost", i === 0);
    btn("↓", "centralDown-" + t.id, () => moveCentral(singles, i, 1), "ghost", i === singles.length - 1);
    btn("Bearbeiten", "centralEdit-" + t.id, () => openEditor(t));
    btn("Exportieren", "centralExport-" + t.id, () => exportPaths(null, [t]));
    const del = btn("Löschen", "centralDel-" + t.id, async () => {
      if (del.dataset.armed !== "1") { del.dataset.armed = "1"; del.textContent = "Wirklich löschen?"; setTimeout(() => { del.dataset.armed = ""; del.textContent = "Löschen"; }, 4000); return; }
      const { error } = await sb.from("path_templates").delete().eq("id", t.id);
      if (error) { pmsg("„" + t.title + "“ konnte nicht gelöscht werden: " + contentErrorText(error)); del.dataset.armed = ""; del.textContent = "Löschen"; return; }
      pmsg("„" + t.title + "“ gelöscht."); await loadPaths();
    }, "danger");
    const lockBox = document.createElement("div"); lockBox.id = "lock-" + t.id; lockBox.hidden = true;
    ciBanner(lockBox, "path", t.id, () => renderCentral());
    card.append(lockBox, bar); box.append(card);
  });
}
// Reihenfolge tauschen: sort wird für alle neu durchnummeriert (1, 2, 3 …)
async function moveCentral(singles, i, dir){
  const j = i + dir; if (j < 0 || j >= singles.length) return;
  const sw = singles.slice(); [sw[i], sw[j]] = [sw[j], sw[i]];
  let n = 0; const order = centralRows.map(t => singles.includes(t) ? sw[n++] : t);
  const changed = order.map((t, k) => ({ t, sort: k + 1 })).filter(x => x.t.sort !== x.sort);
  const results = await Promise.all(changed.map(x => sb.from("path_templates").update({ sort: x.sort }).eq("id", x.t.id)));
  const bad = results.find(r => r.error);
  pmsg(bad ? "Konnte die Reihenfolge nicht speichern: " + contentErrorText(bad.error) : "");
  await loadPaths();
}

// F182: Export als Datei (Pfad oder großer Pfad mit allen Etappen); die Datei lässt sich unten wieder einlesen
async function exportPaths(series, list){
  pmsg("Lädt …");
  try {
    const r = await peDownload(series, list, peAllDecks, { operator: true });
    pmsg("„" + (series ? series.title : list[0].title) + "“ als " + r.name + " geladen (" + r.pfade + (r.pfade === 1 ? " Pfad, " : " Etappen, ") + r.units + " Units, " + r.woerter + " Wörter, " + r.geschichten + " Geschichten).");
  } catch (e) { pmsg("Export fehlgeschlagen: " + (e.message || e)); }
}

/* ---------- Große Pfade mit Etappen (F140) ---------- */
function seriesStages(sid){ return centralRows.filter(t => t.series_id === sid).sort((a, b) => (a.stage_no || 0) - (b.stage_no || 0)); }
function seriesUsage(sid){ return seriesStages(sid).reduce((n, t) => n + ((usage.get(t.id) || {}).persons || 0), 0); }
async function seriesOrder(sid, ids, okText){
  const { error } = await sb.rpc("set_series_order", { p_series: sid, p_ids: ids });
  pmsg(error ? "Konnte die Etappen nicht speichern: " + contentErrorText(error) : okText || "");
  await loadPaths();
}
function renderSeries(){
  const box = $("seriesBody"); box.innerHTML = "";
  if (!hasSeries) return;
  if (!seriesRows.length) box.innerHTML = '<p class="muted">Noch kein großer Pfad.</p>';
  for (const s of seriesRows) {
    const stg = seriesStages(s.id), units = stg.reduce((n, t) => n + pathSteps(t).length, 0), run = seriesUsage(s.id);
    const card = document.createElement("div"); card.className = "sheet pathItem"; card.id = "series-" + s.id;
    card.innerHTML = "<div><b>" + esc(s.title) + '</b><br><span class="note">' + esc(s.id) + " · " + esc(String(s.lang).toUpperCase()) + " · " + stg.length + (stg.length === 1 ? " Etappe" : " Etappen") + " · " + units + " Units · läuft bei " + run + (run === 1 ? " Person" : " Personen") + (s.description ? "<br>" + esc(s.description) : "") + "</span></div>";
    const det = document.createElement("details"); det.className = "pick"; det.id = "seriesStages-" + s.id;
    const sum = document.createElement("summary"); sum.className = "textIn"; sum.textContent = "Etappen (" + stg.length + ")"; det.append(sum);
    const list = document.createElement("div"); list.className = "stageList"; det.append(list);
    stg.forEach((t, i) => {
      const r = document.createElement("div"); r.className = "stageRow"; r.id = "stage-" + t.id;
      const lab = document.createElement("span"); lab.className = "stageLabel";
      lab.innerHTML = "<b>" + (i + 1) + " · " + esc(t.level || t.title) + "</b><small>" + esc(t.title + " · " + pathSteps(t).length + " Units · " + usageText(t)) + "</small>";
      r.append(lab);
      const b = (label, id, fn, dis) => { const x = document.createElement("button"); x.type = "button"; x.className = "btn ghost small"; x.id = id; x.textContent = label; x.disabled = !!dis; x.onclick = fn; r.append(x); };
      const ids = stg.map(x => x.id);
      b("↑", "stageUp-" + t.id, () => { const o = ids.slice(); [o[i - 1], o[i]] = [o[i], o[i - 1]]; seriesOrder(s.id, o); }, i === 0);
      b("↓", "stageDown-" + t.id, () => { const o = ids.slice(); [o[i + 1], o[i]] = [o[i], o[i + 1]]; seriesOrder(s.id, o); }, i === stg.length - 1);
      b("Bearbeiten", "stageEdit-" + t.id, () => openEditor(t));
      b("Herausnehmen", "stageOut-" + t.id, () => seriesOrder(s.id, ids.filter(x => x !== t.id), "„" + t.title + "“ ist keine Etappe mehr."));
      list.append(r);
    });
    const free = centralRows.filter(t => !t.series_id && t.lang === s.lang);
    const addRow = document.createElement("div"); addRow.className = "stageAdd";
    const sel = document.createElement("select"); sel.id = "stageAddSel-" + s.id; sel.setAttribute("aria-label", "Pfad als Etappe hinzufügen");
    for (const t of free) sel.add(new Option(t.title + (t.level ? " (" + t.level + ")" : ""), t.id));
    const add = document.createElement("button"); add.type = "button"; add.className = "btn small"; add.id = "stageAdd-" + s.id; add.textContent = "Als letzte Etappe hinzufügen"; add.disabled = !free.length;
    add.onclick = () => seriesOrder(s.id, [...stg.map(x => x.id), sel.value], "Etappe hinzugefügt.");
    addRow.append(sel, add); if (!free.length) { sel.hidden = true; addRow.append(Object.assign(document.createElement("span"), { className: "note", textContent: "Kein freier zentraler Pfad in dieser Sprache." })); }
    det.append(addRow); card.append(det);
    const bar = document.createElement("div"); bar.className = "row";
    const xb = document.createElement("button"); xb.type = "button"; xb.className = "btn ghost small"; xb.id = "seriesExport-" + s.id; xb.textContent = "Ganzen Pfad exportieren"; xb.disabled = !stg.length; xb.onclick = () => exportPaths(s, stg);
    const eb = document.createElement("button"); eb.type = "button"; eb.className = "btn ghost small"; eb.id = "seriesEdit-" + s.id; eb.textContent = "Titel bearbeiten"; eb.onclick = () => openSeriesForm(s);
    const del = document.createElement("button"); del.type = "button"; del.className = "btn ghost small danger"; del.id = "seriesDel-" + s.id; del.textContent = "Löschen";
    del.onclick = async () => {
      if (del.dataset.armed !== "1") { del.dataset.armed = "1"; del.textContent = "Wirklich löschen? Die Etappen bleiben als einzelne Pfade."; setTimeout(() => { del.dataset.armed = ""; del.textContent = "Löschen"; }, 4000); return; }
      const { error } = await sb.from("path_series").delete().eq("id", s.id);
      pmsg(error ? "Konnte nicht löschen: " + contentErrorText(error) : "„" + s.title + "“ gelöscht. Die Etappen sind wieder einzelne Pfade.");
      await loadPaths();
    };
    bar.append(xb, eb, del); card.append(bar); box.append(card);
  }
  const form = document.createElement("div"); form.id = "seriesForm"; box.append(form);
}
function openSeriesForm(s){
  const f = $("seriesForm"); f.innerHTML = ""; f.className = "sheet";
  const mk = (label, el) => { const l = document.createElement("label"); l.className = "note perDay"; l.append(label + " ", el); f.append(l); return el; };
  const id = Object.assign(document.createElement("input"), { id: "seriesId", maxLength: 40, value: s ? s.id : "", disabled: !!s });
  const title = Object.assign(document.createElement("input"), { id: "seriesTitle", maxLength: 60, value: s ? s.title : "" });
  const lang = Object.assign(document.createElement("input"), { id: "seriesLang", maxLength: 2, size: 3, value: s ? s.lang : "", disabled: !!s });
  const desc = Object.assign(document.createElement("input"), { id: "seriesDesc", maxLength: 300, value: s && s.description ? s.description : "" });
  if (!s) { mk("Id (a–z, 0–9, -)", id); mk("Sprache (z. B. it)", lang); }
  mk("Titel", title); mk("Kurzbeschreibung (freiwillig)", desc);
  const msg = document.createElement("div"); msg.className = "note"; msg.setAttribute("role", "status");
  const bar = document.createElement("div"); bar.className = "row";
  const save = Object.assign(document.createElement("button"), { type: "button", className: "btn small", id: "seriesSave", textContent: "Speichern" });
  const cancel = Object.assign(document.createElement("button"), { type: "button", className: "btn ghost small", textContent: "Abbrechen", onclick: () => { f.innerHTML = ""; f.className = ""; } });
  save.onclick = async () => {
    const t = title.value.trim(), d = desc.value.trim() || null;
    if (!t) { msg.textContent = "Der Titel fehlt."; return; }
    const row = s ? { title: t, description: d } : { id: id.value.trim(), title: t, lang: lang.value.trim().toLowerCase(), description: d, sort: seriesRows.reduce((m, x) => Math.max(m, x.sort || 0), 0) + 1 };
    if (!s && (!/^[a-z0-9-]{1,40}$/.test(row.id) || !/^[a-z]{2}$/.test(row.lang))) { msg.textContent = "Id (a–z, 0–9, -) und zweistellige Sprache prüfen."; return; }
    const { error } = s ? await sb.from("path_series").update(row).eq("id", s.id) : await sb.from("path_series").insert(row);
    if (error) { msg.textContent = error.code === "23505" ? "Diese Id gibt es schon." : "Konnte nicht speichern: " + contentErrorText(error); return; }
    pmsg("„" + t + "“ gespeichert."); await loadPaths();
  };
  bar.append(save, cancel); f.append(msg, bar); f.scrollIntoView({ block: "nearest" });
}
$("newSeries").onclick = () => openSeriesForm(null);

function openEditor(tpl){
  peOpen({
    host: $("editorHost"), data: peD, tpl, central: true, templates: centralRows,
    sort: centralRows.reduce((m, t) => Math.max(m, t.sort || 0), 0) + 1,
    running: [],
    onCancel: () => { $("editorHost").innerHTML = ""; },
    onSave: async (row, isNew) => {
      const { error } = isNew ? await sb.from("path_templates").insert(row)
        : await sb.from("path_templates").update({ title: row.title, lang: row.lang, level: row.level, goal: row.goal, steps: row.steps, focus: row.focus, ...(row.next_id !== undefined ? { next_id: row.next_id } : {}) }).eq("id", row.id);
      if (error) return error.code === "23505" ? "Diese Id gibt es schon." : "Konnte nicht speichern: " + contentErrorText(error);
      $("editorHost").innerHTML = ""; await loadPaths();
      pmsg("„" + row.title + "“ gespeichert (" + row.steps.length + " Units).");
      return null;
    }
  });
  $("editorHost").scrollIntoView({ block: "nearest" });
}
$("newCentral").onclick = () => openEditor(null);

/* ---------- Pfad-Datei einlesen (F87a, F182: auch die Export-Datei, mit großem Pfad und allen Etappen) ---------- */
// F184: erst prüfen und Vorschau zeigen, gespeichert wird erst nach „Übernehmen“
let pkgPlan = null, pkgState = { removedOk: false };
$("pathSave").onclick = async () => {
  const msg = $("pathFileMsg");
  pkgPlan = null; $("pkgPreview").hidden = true; $("pkgApply").hidden = true;
  let raw = $("pathJson").value.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  let obj; try { obj = JSON.parse(raw); } catch (e) { msg.textContent = "Das ist kein gültiges JSON."; return; }
  // Statt der Set-Id darf der genaue Name des Sets stehen (ohne Groß-/Kleinschreibung), wenn er eindeutig ist.
  const one = o => { if (o && Array.isArray(o.steps)) for (const st of o.steps) {
    if (!st || typeof st.deck !== "string" || decks.some(d => d.id === st.deck)) continue;
    const hit = decks.filter(d => d.name.trim().toLowerCase() === st.deck.trim().toLowerCase());
    if (hit.length === 1) st.deck = hit[0].id;
  } };
  if (obj && Array.isArray(obj.pfade)) obj.pfade.forEach(one); else one(obj);
  const r = pathExportParse(obj, decks.map(d => d.id), decks);
  if (!r.ok) { msg.textContent = r.problem; return; }
  if (r.serie && !hasSeries) { msg.textContent = "Große Pfade gibt es noch nicht. Führe zuerst migration-pfad-serien.sql aus."; return; }
  msg.textContent = "Vergleicht …"; $("pathSave").disabled = true;
  try {
    const file = { serie: r.serie, pfade: r.pfade, sets: Array.isArray(obj.sets) ? obj.sets : [] };
    // F184: alle Sets des Betreibers (auch private), nicht nur die für Pfade anbietbaren
    const cur = await piLoadCurrent(file, { operator: true, decks: peAllDecks, locked: id => ciLocked("deck", id) });
    cur.templates = centralRows; cur.series = seriesRows;
    const d = packageDiff(file, cur);
    d.lockedPaths = [...d.paths.aendern.filter(x => ciLocked("path", x.old.id)).map(x => x.path.title)];
    d.paths.aendern = d.paths.aendern.filter(x => !ciLocked("path", x.old.id));
    pkgPlan = { file, diff: d }; pkgState = { removedOk: false };
    piRender($("pkgPreview"), d, pkgState);
    $("pkgApply").hidden = !packageHasChanges(d);
    msg.textContent = packageHasChanges(d) ? "Prüfe die Vorschau und tippe dann auf „Übernehmen“." : "";
  } catch (e) { msg.textContent = "Konnte die Datei nicht vergleichen: " + (e.message || e); }
  $("pathSave").disabled = false;
};
$("pkgApply").onclick = async () => {
  if (!pkgPlan) return;
  const msg = $("pathFileMsg"), { file, diff: d } = pkgPlan, r = { serie: file.serie, pfade: file.pfade };
  const fail = text => { $("pkgApply").disabled = false; $("pathSave").disabled = false; msg.textContent = text; };
  $("pkgApply").disabled = true; $("pathSave").disabled = true;
  const c = await piApplyContent(d, t => { msg.textContent = t; });
  if (!c.ok) return fail(c.text);
  const shared = new Set(decks.filter(x => x.visibility !== "private" || x.starter).map(x => x.id));
  const hidden = [...new Set(r.pfade.flatMap(t => t.steps.map(s => s.deck)))].filter(id => !shared.has(id));
  // Pfade: gesperrte und unveränderte lässt die Vorschau weg
  const skip = new Set(d.lockedPaths.length ? r.pfade.filter(t => ciLocked("path", t.id)).map(t => t.id) : []);
  const todo = r.pfade.filter(t => !skip.has(t.id) && (d.paths.neu.some(x => x.id === t.id) || d.paths.aendern.some(x => x.path.id === t.id)));
  let nextSort = centralRows.reduce((m, x) => Math.max(m, x.sort || 0), 0);
  const rows = todo.map(t => { const old = centralRows.find(x => x.id === t.id); return { ...t, steps: old ? pathMergeSteps(old.steps, t.steps) : t.steps, owner_account: null, sort: old ? old.sort : ++nextSort }; });
  if (r.serie && d.series && d.series.status !== "gleich") {
    const sOld = seriesRows.find(x => x.id === r.serie.id);
    const sr = await sb.from("path_series").upsert({ ...r.serie, sort: sOld ? sOld.sort : seriesRows.reduce((m, x) => Math.max(m, x.sort || 0), 0) + 1 }, { onConflict: "id" });
    if (sr.error) return fail("Die Inhalte sind gespeichert, aber der große Pfad nicht: " + contentErrorText(sr.error));
  }
  if (rows.length) {
    const { error } = await sb.from("path_templates").upsert(rows, { onConflict: "id" });
    if (error) return fail("Die Inhalte sind gespeichert, aber die Pfade nicht: " + contentErrorText(error) + (error.code === "42P01" ? " Führe zuerst migration-lernpfad.sql aus." : ""));
  }
  if (r.serie) {   // Reihenfolge aus der Datei; Etappen, die fehlen, bleiben am Ende, solange nicht bestätigt
    const ids = r.pfade.map(t => t.id).concat(pkgState.removedOk ? [] : d.removed.map(t => t.id));
    const o = await sb.rpc("set_series_order", { p_series: r.serie.id, p_ids: ids });
    if (o.error) return fail("Die Pfade sind gespeichert, aber die Reihenfolge der Etappen nicht: " + contentErrorText(o.error));
  }
  $("pkgApply").disabled = false; $("pathSave").disabled = false; $("pkgApply").hidden = true; $("pkgPreview").hidden = true; pkgPlan = null;
  msg.textContent = c.text + (rows.length ? " " + rows.length + (rows.length === 1 ? " Pfad" : " Pfade") + " gespeichert." : "") + (r.serie && pkgState.removedOk && d.removed.length ? " " + d.removed.length + " Etappen herausgenommen." : "") + (hidden.length ? " Achtung: " + hidden.join(", ") + (hidden.length === 1 ? " ist" : " sind") + " nicht für alle sichtbar. Gib das Set zuerst frei oder mach es zum Starter-Set." : "");
  await loadPaths();
};

parentBoot({ page: "", operatorPage: "pfade", operatorOnly: true, onReady: async profile => { me = profile; await load(); } });
