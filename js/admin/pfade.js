// Vokabelheft – Seite "Lernpfade" (pfade.html): eigene Pfade der Familie anlegen, ändern und löschen, zentrale Pfade ansehen und kopieren.
// Den Editor liefert js/shared/pfad-editor.js. Gestartet werden Pfade bei den Lernenden (lernende.js).
// Braucht vorher: js/shared/parent.js, pfad-editor.js und js/admin/common.js.

let peD = null, pfadeRows = [], pfadeRunning = new Map(), pfadeLimit = null, pfadeSeries = [];
const pfadeSay = t => { $("pfadeMsg").textContent = t; };

async function loadPfade(){
  pfadeSay("");
  const t = await selectTemplates(cols => sb.from("path_templates").select(cols).order("sort").order("title"));
  if (t.error) {
    pfadeSay(t.error.code === "42703" || t.error.code === "42P01" ? "Lernpfade sind noch nicht eingerichtet. Der Betreiber muss zuerst migration-eigene-pfade.sql ausführen." : "Pfade konnten nicht geladen werden: " + t.error.message);
    $("ownList").innerHTML = ""; $("centralList").innerHTML = ""; $("newPath").disabled = true; return;
  }
  try { peD = await peLoadData(); } catch (e) { pfadeSay("Sets konnten nicht geladen werden: " + e.message); return; }
  pfadeRows = t.data;
  // F140: große Pfade; ohne migration-pfad-serien.sql bleibt die Liste flach
  const sr = await sb.from("path_series").select("id,title,lang,goal,description,sort").order("sort").order("title");
  pfadeSeries = sr.error ? [] : sr.data;
  const [lp, pr, lim] = await Promise.all([
    sb.from("learning_paths").select("id,profile_id,template_id,status").neq("status", "ended"),
    sb.from("profiles").select("id,display_name,role"),
    sb.rpc("my_path_units")
  ]);
  const names = new Map((pr.data || []).map(p => [p.id, p]));
  pfadeRunning = new Map();
  for (const r of lp.data || []) {
    const p = names.get(r.profile_id); if (!p) continue;
    if (!pfadeRunning.has(r.template_id)) pfadeRunning.set(r.template_id, []);
    pfadeRunning.get(r.template_id).push({ id: p.id, name: p.display_name, isAdult: isParentRole(p.role) });
  }
  pfadeLimit = lim.error || !lim.data ? null : lim.data.value;
  $("limitNote").textContent = pfadeLimit == null ? "" : "Dein Tarif schaltet die ersten " + pfadeLimit + " Units jedes Pfads frei, auch bei eigenen Pfaden. Weitere Units folgen mit einem größeren Tarif.";
  $("newPath").disabled = false;
  renderPfade();
}

// „Danach weiter mit“ in der Liste: die ganze Reihenfolge ab diesem Pfad
function pfadeNextLine(t){
  if (!t.next_id) return "";
  const c = pathChain(t.id, pfadeRows);
  return c.length > 1 ? "<br>Danach: " + esc(c.slice(1).map(x => x.title).join(" → ")) : "";
}
function pfadeCard(t, own){
  const card = document.createElement("div"); card.className = "sheet pathItem"; card.id = "pfad-" + t.id;
  const run = pfadeRunning.get(t.id) || [];
  const head = document.createElement("div"); head.innerHTML = "<b>" + esc(t.title) + '</b><br><span class="note">' + esc(pathSummary(t)) + (pathFocusIsNormal(pathFocusOf(t)) ? "" : "<br>" + esc(pathFocusText(pathFocusOf(t)))) +
    (run.length ? " · läuft bei " + esc(run.map(r => r.name).join(", ")) : "") + pfadeNextLine(t) + "</span>";
  card.append(head);
  const hidden = pathSteps(t).filter(s => !peDeckName(peD, s.deck)).length;
  if (hidden) card.insertAdjacentHTML("beforeend", '<div class="feedback no">' + hidden + (hidden === 1 ? " Unit liegt" : " Units liegen") + " in einem Set, das du nicht mehr siehst.</div>");
  const bar = document.createElement("div"); bar.className = "row";
  const btn = (label, id, fn, cls) => { const b = document.createElement("button"); b.type = "button"; b.className = "btn " + (cls || "ghost") + " small"; b.id = id; b.textContent = label; b.onclick = fn; bar.append(b); return b; };
  if (own) {
    btn("Bearbeiten", "pfadEdit-" + t.id, () => openPfadEditor(t, false));
    btn("Exportieren", "pfadExport-" + t.id, async () => {
      pfadeSay("Lädt …");
      try { const r = await peDownload(null, [t], peD.decks, { accountId: me.account_id, operator: !!me.is_operator }); pfadeSay("„" + t.title + "“ als " + r.name + " geladen (" + r.units + " Units, " + r.woerter + " Wörter, " + r.geschichten + " Geschichten)."); }
      catch (e) { pfadeSay("Export fehlgeschlagen: " + (e.message || e)); }
    });
    const del = btn("Löschen", "pfadDel-" + t.id, async () => {
      if (del.dataset.armed !== "1") { del.dataset.armed = "1"; del.textContent = "Wirklich löschen?"; setTimeout(() => { del.dataset.armed = ""; del.textContent = "Löschen"; }, 4000); return; }
      const { error } = await sb.from("path_templates").delete().eq("id", t.id);
      if (error) { pfadeSay("„" + t.title + "“ konnte nicht gelöscht werden: " + error.message); del.dataset.armed = ""; del.textContent = "Löschen"; return; }
      pfadeSay("„" + t.title + "“ gelöscht."); await loadPfade();
    }, "danger");
  } else {
    btn("Als eigenen Pfad kopieren", "pfadCopy-" + t.id, () => openPfadEditor(t, true));
  }
  card.append(bar);
  return card;
}
function renderPfade(){
  const own = $("ownList"), central = $("centralList"); own.innerHTML = ""; central.innerHTML = "";
  const mine = pfadeRows.filter(t => t.owner_account);
  if (!mine.length) own.innerHTML = '<p class="muted">Noch kein eigener Pfad.</p>';
  for (const t of mine) own.append(pfadeCard(t, true));
  const others = pfadeRows.filter(t => !t.owner_account);
  if (!others.length) central.innerHTML = '<p class="muted">Noch keine Pfade vom Betreiber.</p>';
  // F140: große Pfade als eine Karte mit ihren Etappen, einzelne Pfade wie bisher
  for (const c of pathChoices(others, pfadeSeries)) {
    if (!c.series) { central.append(pfadeCard(c.template, false)); continue; }
    const units = c.stages.reduce((n, t) => n + pathSteps(t).length, 0), run = c.stages.reduce((n, t) => n + (pfadeRunning.get(t.id) || []).length, 0);
    const card = document.createElement("div"); card.className = "sheet pathItem"; card.id = "pfadSeries-" + c.series.id;
    card.innerHTML = "<div><b>" + esc(c.series.title) + '</b><br><span class="note">' + esc([pathGoalName(c.series.goal), String(c.series.lang).toUpperCase(), c.stages.length + " Etappen", units + " Units"].filter(Boolean).join(" · ")) + (run ? " · läuft bei " + run + (run === 1 ? " Person" : " Personen") : "") + (c.series.description ? "<br>" + esc(c.series.description) : "") + "</span></div>";
    const det = document.createElement("details"); det.className = "pick"; det.id = "pfadStages-" + c.series.id;
    det.innerHTML = '<summary class="textIn">Etappen ansehen</summary>';
    for (const [n, t] of c.stages.entries()) {
      const r = document.createElement("div"); r.className = "row"; r.style.alignItems = "center";
      const lab = document.createElement("span"); lab.style.flex = "1"; lab.textContent = (n + 1) + " · " + (t.level || "") + " · " + pathSteps(t).length + " Units";
      const cp = document.createElement("button"); cp.type = "button"; cp.className = "btn ghost small"; cp.id = "pfadCopy-" + t.id; cp.textContent = "Als eigenen Pfad kopieren"; cp.onclick = () => openPfadEditor(t, true);
      r.append(lab, cp); det.append(r);
    }
    card.append(det); central.append(card);
  }
}

function openPfadEditor(tpl, copy){
  $("editorHost").hidden = false;
  peOpen({
    host: $("editorHost"), data: peD, tpl, copy, central: false, accountId: me.account_id, templates: pfadeRows,
    running: tpl ? (pfadeRunning.get(tpl.id) || []).map(r => r.name) : [],
    onCancel: () => { $("editorHost").innerHTML = ""; },
    onSave: async (row, isNew) => {
      if (isNew && pfadeRows.filter(t => t.owner_account).length >= PATH_OWN_MAX) return "Du kannst höchstens " + PATH_OWN_MAX + " eigene Pfade haben.";
      const { error } = isNew ? await sb.from("path_templates").insert(row)
        : await sb.from("path_templates").update({ title: row.title, lang: row.lang, level: row.level, goal: row.goal, steps: row.steps, focus: row.focus, ...(row.next_id !== undefined ? { next_id: row.next_id } : {}) }).eq("id", row.id);
      if (error) return "Konnte nicht speichern: " + error.message;
      // läuft der Pfad schon, bekommen die Personen die neuen Sets gleich zugewiesen
      let warn = "";
      if (!isNew) {
        const e2 = await assignPathDecks(pfadeRunning.get(row.id) || [], [...new Set(row.steps.map(s => s.deck))]);
        if (e2) warn = " Die neuen Sets konnten nicht zugewiesen werden: " + e2.message;
      }
      $("editorHost").innerHTML = "";
      await loadPfade();
      pfadeSay("„" + row.title + "“ gespeichert." + warn);
      return null;
    }
  });
  $("editorHost").scrollIntoView({ block: "nearest" });
}
$("newPath").onclick = () => openPfadEditor(null, false);

parentBoot({ page: "pfade", onReady: async profile => { me = profile; await loadPfade(); } });
