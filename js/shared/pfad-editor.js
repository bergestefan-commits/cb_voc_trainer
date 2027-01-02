// Vokabelheft – Editor für Lernpfade: Eltern stellen eigene Pfade zusammen (pfade.html), der Betreiber zentrale (betreiber-pfade.html).
// Ein Pfad ist eine Reihenfolge von Units aus Sets. Die Regeln (Prüfung, Sprache, Id) stehen in rules.js (pathTemplateCheck, pathLangOf, pathOwnId).
// Braucht vorher: lib/supabase.js, js/shared/store.js ($, sb, esc, fetchAll), dates.js, rules.js. Gespeichert wird von der Seite (onSave).

// Sets, Units (mit Anzahl Wörter) und Unit-Namen laden, soweit die angemeldete Person sie sehen darf (RLS).
async function peLoadData(){
  let d = await sb.from("decks").select("id,name,lang,lang_name,visibility,owner_account").order("sort").order("name");
  if (d.error && d.error.code === "42703") d = await sb.from("decks").select("id,name,lang,lang_name,visibility").order("sort").order("name");   // vor F42 ohne Eigentümer
  if (d.error) throw d.error;
  let v = await fetchAll(() => sb.from("vocab").select("id,deck,unit,archived_at").order("id"));   // F133: archivierte Wörter zählen nicht
  if (v.error && v.error.code === "42703") v = await fetchAll(() => sb.from("vocab").select("id,deck,unit").order("id"));
  else if (!v.error) v.data = v.data.filter(x => !x.archived_at);
  if (v.error) throw v.error;
  // ohne F11 (deck_units) leer, ohne F107 (migration-unit-themen.sql) fehlen nur Themen und Niveau
  let m = await fetchAll(() => sb.from("deck_units").select("deck_id,unit,title,sort,topics,level").order("deck_id").order("unit"));
  if (m.error && m.error.code === "42703") m = await fetchAll(() => sb.from("deck_units").select("deck_id,unit,title,sort").order("deck_id").order("unit"));
  const units = {};
  for (const w of v.data) {
    const u = String(w.unit == null || w.unit === "" ? "?" : w.unit);
    if (!units[w.deck]) units[w.deck] = {};
    units[w.deck][u] = (units[w.deck][u] || 0) + 1;
  }
  return { decks: d.data, units, meta: m.error ? [] : m.data };
}
const peDeckName = (data, id) => { const d = data.decks.find(x => x.id === id); return d ? d.name : null; };
const peUnitList = (data, deck) => unitsOrdered(Object.keys(data.units[deck] || {}), data.meta.filter(r => r.deck_id === deck));
// F107: alle Units der sichtbaren Sets mit Sprache, Niveau und Themen, in Buchreihenfolge (für pathSuggest)
function peSuggestUnits(data){
  const out = []; let r = 0;
  for (const d of data.decks) {
    const lang = pathLangOf([{ deck: d.id }], data.decks), meta = data.meta.filter(x => x.deck_id === d.id), tags = unitTagMap(meta);
    for (const u of peUnitList(data, d.id)) { const t = tags[u] || { topics: [], level: null }; out.push({ deck: d.id, unit: u, lang, level: t.level, topics: t.topics, words: data.units[d.id][u] || 0, rank: r++ }); }
  }
  return out;
}
const peUnitLabel = (data, deck, unit) => unitText(unit, data.meta.filter(r => r.deck_id === deck));

// Editor öffnen. o = {
//   host: Element, data: peLoadData(), tpl: vorhandener Pfad oder null (neu) oder Vorlage zum Kopieren mit o.copy = true,
//   central: true für zentrale Pfade (Betreiber, mit Id, Niveau und Ziel Pflicht), accountId: Konto für eigene Pfade,
//   templates: alle Pfade, die man sehen darf (mit next_id; fehlt die Spalte noch, gibt es das Feld „Danach weiter mit“ nicht),
//   running: ["Anna", …] Personen, bei denen der Pfad gerade läuft (Hinweis), sort: Reihenfolge für neue zentrale Pfade,
//   onSave(row, isNew) -> Promise<string|null> (Fehlertext oder null), onCancel() }
function peOpen(o){
  const host = o.host, data = o.data, central = !!o.central, isNew = !o.tpl || !!o.copy;
  let steps = o.tpl ? pathSteps(o.tpl).map(s => ({ deck: s.deck, unit: s.unit, typ: s.typ || "vokabeln", ...(s.erklaerung ? { erklaerung: s.erklaerung } : {}) })) : [];
  host.innerHTML = "";
  const box = document.createElement("div"); box.className = "sheet pathEditor";
  const h = document.createElement("h3"); h.textContent = isNew ? (o.copy ? "Kopie als eigener Pfad" : "Neuer Pfad") : "Pfad bearbeiten";
  box.append(h);
  if (o.running && o.running.length && !isNew) {
    const n = document.createElement("p"); n.className = "note";
    n.textContent = "Dieser Pfad läuft gerade bei " + o.running.join(", ") + ". Änderungen gelten sofort. Der Lernstand der Wörter bleibt, nur die Reihenfolge und die Units ändern sich.";
    box.append(n);
  }
  const field = (label, el) => { const l = document.createElement("label"); l.className = "note perDay"; l.append(label + " ", el); box.append(l); return el; };
  const title = document.createElement("input"); title.className = "textIn"; title.id = "peTitle"; title.maxLength = 60; title.value = o.tpl ? (o.copy ? o.tpl.title + " (Kopie)" : o.tpl.title) : "";
  title.placeholder = "z. B. Spanisch 7. Klasse";
  field("Name", title);
  let idIn = null;
  if (central) {
    idIn = document.createElement("input"); idIn.className = "textIn"; idIn.id = "peId"; idIn.maxLength = 40; idIn.value = o.tpl && !o.copy ? o.tpl.id : "";
    idIn.disabled = !isNew; idIn.placeholder = "z. B. es-a1-reise";
    field("Id (nur a-z, 0-9 und -)", idIn);
  }
  const level = document.createElement("select"); level.id = "peLevel";
  level.add(new Option(central ? "Niveau wählen" : "ohne Niveau", ""));
  for (const l of WS_LEVELS) level.add(new Option(l, l));
  level.value = (o.tpl && o.tpl.level) || "";
  field("Niveau", level);
  const goal = document.createElement("select"); goal.id = "peGoal";
  goal.add(new Option(central ? "Ziel wählen" : "ohne Ziel", ""));
  for (const [id, name] of Object.entries(PATH_GOALS)) goal.add(new Option(name, id));
  goal.value = (o.tpl && o.tpl.goal) || "";
  field("Ziel", goal);
  // F106: Gewichtung von Lesen, Hören und Schreiben; ein neues Ziel setzt die Voreinstellung, solange nichts von Hand verstellt wurde
  const fHead = document.createElement("h4"); fHead.className = "smallH"; fHead.textContent = "Schwerpunkte";
  const fNote = document.createElement("p"); fNote.className = "note";
  fNote.textContent = "Wie oft kommt was in jeder Unit dran? Die Wörter selbst lernt man immer. Lesen = Satz-Puzzle, Hören = Hör-Diktat (aus = entfällt, viel = zwei Runden je Unit). Schreiben = Tippen in den Wiederholrunden (aus = nur Auswählen, viel = zuerst alles Fällige zum Tippen).";
  box.append(fHead, fNote);
  const focusSel = {}, focusNow = pathFocusOf(o.tpl);
  let touched = !!(o.tpl && pathFocusCheck(o.tpl.focus));
  for (const k of PATH_FOCUS_KEYS) {
    const s = document.createElement("select"); s.id = "peFocus-" + k;
    PATH_FOCUS_LEVELS.forEach((n, v) => s.add(new Option(n, String(v))));
    s.value = String(focusNow[k]); s.onchange = () => { touched = true; };
    focusSel[k] = field(PATH_FOCUS_LABELS[k], s);
  }
  goal.addEventListener("change", () => {
    if (touched || !goal.value) return;
    const f = pathFocusDefault(goal.value); for (const k of PATH_FOCUS_KEYS) focusSel[k].value = String(f[k]);
  });

  const list = document.createElement("ol"); list.className = "pathSteps"; list.id = "peSteps";
  const lh = document.createElement("h4"); lh.className = "smallH"; lh.textContent = "Units in dieser Reihenfolge";
  box.append(lh, list);
  const info = document.createElement("p"); info.className = "note"; box.append(info);
  // Aufbauende Pfade: „Danach weiter mit“ = der Pfad, der nach dem letzten Schritt von selbst startet (nur gleiche Sprache, kein Kreis)
  // F140: Etappen eines großen Pfads bekommen ihren Folgepfad aus der Reihenfolge der Etappen (Betreiber-Seite), nicht aus diesem Feld
  const hasNext = !!(o.templates && o.templates.some(t => "next_id" in t)) && !(o.tpl && o.tpl.series_id && !o.copy);
  let nextSel = null, nextInfo = null, paintNext = () => {};
  if (hasNext) {
    nextSel = document.createElement("select"); nextSel.id = "peNext";
    field("Danach weiter mit", nextSel);
    nextInfo = document.createElement("p"); nextInfo.className = "note"; nextInfo.id = "peNextInfo"; box.append(nextInfo);
    const nextOwn = () => central ? null : o.accountId;
    const myId = () => central ? ((idIn && idIn.value) || "").trim() : (o.tpl && !o.copy ? o.tpl.id : "");
    paintNext = () => {
      const keep = nextSel.value || (o.tpl && !o.copy && !nextSel.dataset.touched ? o.tpl.next_id : "") || "";
      const lang = (steps.length && pathLangOf(steps, data.decks)) || (o.tpl && o.tpl.lang) || "";
      const opts = pathNextOptions({ id: myId(), lang, owner: nextOwn(), templates: o.templates });
      nextSel.innerHTML = ""; nextSel.add(new Option("keiner (der Pfad endet)", ""));
      for (const t of opts) nextSel.add(new Option(t.title + (t.owner_account ? " (eigener Pfad)" : ""), t.id));
      nextSel.value = opts.some(t => t.id === keep) ? keep : "";
      const chain = nextSel.value ? pathChainText(myId() || "_neu", [...o.templates.filter(t => t.id !== myId()), { id: myId() || "_neu", title: title.value.trim() || "Dieser Pfad", next_id: nextSel.value }]) : "";
      nextInfo.textContent = nextSel.value ? "Reihenfolge: " + chain + ". Ist die letzte Unit geschafft, startet der nächste Pfad von selbst; Tempo und noch gültiges Zieldatum gehen mit, die alten Wörter bleiben in der Wiederholung."
        : "Ohne Folgepfad ist nach der letzten Unit Schluss. Es kommen nur Pfade derselben Sprache in Frage.";
    };
    nextSel.onchange = () => { nextSel.dataset.touched = "1"; paintNext(); };
    title.addEventListener("input", paintNext); if (idIn) idIn.addEventListener("input", paintNext);
  }
  // F107: Vorschlag ohne KI aus Ziel, Niveau und Themen der Units; landet hier im Editor und wird erst mit "Speichern" gespeichert
  const sug = document.createElement("details"); sug.className = "pick"; sug.id = "peSuggest";
  const sugSum = document.createElement("summary"); sugSum.className = "textIn"; sugSum.textContent = "Pfad vorschlagen lassen"; sug.append(sugSum);
  const sugNote = document.createElement("p"); sugNote.className = "note";
  sugNote.textContent = "Die App stellt aus den Units mit Themen und Niveau einen Pfad zusammen. Es braucht oben Ziel und Niveau. Der Vorschlag ersetzt die Units und wird erst mit „Speichern“ gespeichert. Themen und Niveau trägst du bei den Vokabeln ein.";
  const sugRow = document.createElement("div"); sugRow.className = "row"; sugRow.style.alignItems = "center";
  const sugLang = document.createElement("select"); sugLang.id = "peSugLang"; sugLang.setAttribute("aria-label", "Sprache");
  const sugSize = document.createElement("select"); sugSize.id = "peSugSize"; sugSize.setAttribute("aria-label", "Umfang");
  for (const [n, name] of Object.entries(PATH_SIZES)) sugSize.add(new Option(name, n)); sugSize.value = "8";
  const sugBtn = document.createElement("button"); sugBtn.type = "button"; sugBtn.className = "btn ghost small"; sugBtn.id = "peSugGo"; sugBtn.textContent = "Vorschlag machen";
  const sugMsg = document.createElement("p"); sugMsg.className = "note"; sugMsg.id = "peSugMsg"; sugMsg.setAttribute("role", "status");
  sugRow.append(sugLang, sugSize, sugBtn); sug.append(sugNote, sugRow, sugMsg); box.append(sug);
  // F108 (nur Betreiber): fehlende Themen als Entwurf in der Set-Werkstatt anlegen. Das Formular dort wird nur vorbelegt, der KI-Aufruf läuft erst, wenn der Betreiber ihn dort startet.
  const gapBox = document.createElement("div"); gapBox.className = "row"; gapBox.id = "peGapBox"; gapBox.hidden = true; gapBox.style.alignItems = "center";
  const gapAud = document.createElement("select"); gapAud.id = "peGapAud"; gapAud.setAttribute("aria-label", "Zielgruppe");
  gapAud.add(new Option("Erwachsene", "erwachsene")); gapAud.add(new Option("Kinder", "kinder"));
  const gapBtn = document.createElement("button"); gapBtn.type = "button"; gapBtn.className = "btn ghost small"; gapBtn.id = "peGapGo"; gapBtn.textContent = "Fehlende Themen mit KI in der Set-Werkstatt vorbereiten";
  const gapNote = document.createElement("span"); gapNote.className = "note"; gapNote.textContent = "Öffnet die Werkstatt mit ausgefülltem Formular. Der KI-Aufruf (kostet etwas) startet erst dort.";
  gapBox.append(gapAud, gapBtn, gapNote); if (o.central) sug.append(gapBox);
  const add = document.createElement("div"); add.className = "row";
  const setSel = document.createElement("select"); setSel.id = "peSet"; setSel.setAttribute("aria-label", "Set");
  const unitSel = document.createElement("select"); unitSel.id = "peUnit"; unitSel.setAttribute("aria-label", "Unit");
  const addBtn = document.createElement("button"); addBtn.type = "button"; addBtn.className = "btn ghost small"; addBtn.id = "peAdd"; addBtn.textContent = "Unit hinzufügen";
  const allBtn = document.createElement("button"); allBtn.type = "button"; allBtn.className = "btn ghost small"; allBtn.id = "peAddAll"; allBtn.textContent = "Alle Units des Sets";
  add.append(setSel, unitSel, addBtn, allBtn); box.append(add);
  const msg = document.createElement("div"); msg.className = "note"; msg.setAttribute("role", "status"); msg.id = "peMsg";
  const save = document.createElement("button"); save.type = "button"; save.className = "btn green"; save.id = "peSave"; save.textContent = "Speichern";
  const cancel = document.createElement("button"); cancel.type = "button"; cancel.className = "btn ghost"; cancel.id = "peCancel"; cancel.textContent = "Abbrechen";
  const bar = document.createElement("div"); bar.className = "row"; bar.append(save, cancel); box.append(bar, msg);
  host.append(box);

  const has = (deck, unit) => steps.some(s => s.deck === deck && s.unit === unit);
  const free = deck => peUnitList(data, deck).filter(u => !has(deck, u));
  function paintSets(){
    // nach dem ersten Schritt nur noch Sets derselben Sprache, damit der Pfad eine Sprache hat
    const lang = steps.length ? pathLangOf(steps, data.decks) : null, keep = setSel.value;
    setSel.innerHTML = "";
    for (const d of data.decks) {
      if (lang && pathLangOf([{ deck: d.id }], data.decks) !== lang) continue;
      if (!free(d.id).length) continue;
      setSel.add(new Option(d.name + (d.lang_name ? " (" + d.lang_name + ")" : ""), d.id));
    }
    if ([...setSel.options].some(x => x.value === keep)) setSel.value = keep;
    paintUnits();
  }
  function paintUnits(){
    unitSel.innerHTML = "";
    const deck = setSel.value;
    for (const u of deck ? free(deck) : []) unitSel.add(new Option(peUnitLabel(data, deck, u) + " · " + (data.units[deck][u] || 0) + " Wörter", u));
    const none = !setSel.options.length;
    addBtn.disabled = allBtn.disabled = none || steps.length >= PATH_MAX_STEPS;
    setSel.hidden = unitSel.hidden = none;
    info.textContent = steps.length >= PATH_MAX_STEPS ? "Mehr als " + PATH_MAX_STEPS + " Units gehen nicht." :
      none ? (steps.length ? "Alle Units dieser Sprache sind schon im Pfad." : "Es gibt noch keine Sets mit Wörtern.") :
      steps.length ? "Weitere Sets haben dieselbe Sprache wie das erste Set." : "Wähle zuerst ein Set. Danach passen nur noch Sets derselben Sprache.";
  }
  function paintSteps(){
    list.innerHTML = "";
    if (!steps.length) { const li = document.createElement("li"); li.className = "muted"; li.textContent = "Noch keine Units."; list.append(li); }
    steps.forEach((s, i) => {
      const li = document.createElement("li"); li.className = "pathStep";
      const name = peDeckName(data, s.deck);
      const t = document.createElement("span");
      t.textContent = (name || "Set nicht sichtbar") + " · " + peUnitLabel(data, s.deck, s.unit);
      if (!name) t.className = "feedback no";
      li.append(t);
      const btn = (label, aria, fn, dis) => { const b = document.createElement("button"); b.type = "button"; b.className = "btn ghost small"; b.textContent = label; b.setAttribute("aria-label", aria); b.disabled = !!dis; b.onclick = fn; li.append(" ", b); };
      btn("↑", "Nach oben", () => { [steps[i - 1], steps[i]] = [steps[i], steps[i - 1]]; paintAll(); }, i === 0);
      btn("↓", "Nach unten", () => { [steps[i + 1], steps[i]] = [steps[i], steps[i + 1]]; paintAll(); }, i === steps.length - 1);
      btn("✕", "Entfernen", () => { steps.splice(i, 1); paintAll(); });
      // F102: Schritt als Grammatik kennzeichnen (Unit mit Verben oder Lückensätzen) und eine kurze Erklärung dazu schreiben
      const gl = document.createElement("label"); gl.className = "note"; gl.style.cssText = "display:block;margin-top:4px";
      const gc = document.createElement("input"); gc.type = "checkbox"; gc.id = "peGram-" + i; gc.checked = s.typ === "grammatik";
      gc.onchange = () => { s.typ = gc.checked ? "grammatik" : "vokabeln"; if (!gc.checked) delete s.erklaerung; paintSteps(); };
      gl.append(gc, " Grammatik (ohne Hör-Diktat und Satz-Puzzle, mit Erklärung)");
      li.append(gl);
      if (s.typ === "grammatik") {
        const ex = document.createElement("textarea"); ex.className = "textIn"; ex.id = "peExplain-" + i; ex.rows = 2; ex.maxLength = PATH_EXPLAIN_MAX;
        ex.placeholder = "Kurze Erklärung für die Karte, z. B. „he/she/it bekommt ein -s.“ (optional)"; ex.value = s.erklaerung || "";
        ex.setAttribute("aria-label", "Erklärung für diesen Grammatik-Schritt");
        ex.oninput = () => { if (ex.value.trim()) s.erklaerung = ex.value; else delete s.erklaerung; };
        li.append(ex);
      }
      // F186: Titel, Situation und Kann-Sätze der Unit (alles freiwillig; die Pfad-Karte zeigt sie als „Darum geht es“)
      const sd = document.createElement("details"); sd.className = "note"; sd.style.cssText = "margin-top:4px"; sd.open = !!(s.titel || s.situation || (s.kann && s.kann.length));
      const sm = document.createElement("summary"); sm.textContent = "Situation und Kann-Sätze" + (s.titel || s.situation || (s.kann && s.kann.length) ? " ✓" : ""); sd.append(sm);
      const field = (tag, id, label, ph, val, max, set, rows) => {
        const lab = document.createElement("label"); lab.className = "note"; lab.style.display = "block"; lab.append(label);
        const f = document.createElement(tag); f.id = id + "-" + i; if (tag === "input") f.type = "text"; else f.rows = rows || 2;
        f.className = tag === "input" ? "" : "textIn"; f.maxLength = max; f.placeholder = ph; f.value = val; f.oninput = () => set(f.value);
        lab.append(f); sd.append(lab);
      };
      field("input", "peTitel", "Titel der Situation", "z. B. Ein Zimmer buchen", s.titel || "", PATH_STEP_TITLE_MAX, v => { if (v.trim()) s.titel = v; else delete s.titel; });
      field("textarea", "peSit", "Situation (worum geht es?)", "z. B. Du kommst abends an und brauchst ein Bett für die Nacht.", s.situation || "", PATH_SITUATION_MAX, v => { if (v.trim()) s.situation = v; else delete s.situation; });
      field("textarea", "peKann", "Kann-Sätze (einer pro Zeile, höchstens " + PATH_KANN_MAX + ")", "Ich kann ein Zimmer buchen.\nIch kann nach dem Preis fragen.", (s.kann || []).join("\n"), PATH_KANN_MAX * (PATH_KANN_LEN + 1), v => { const k = v.split("\n").map(x => x.trim()).filter(Boolean); if (k.length) s.kann = k; else delete s.kann; }, 4);
      li.append(sd);
      list.append(li);
    });
  }
  let syncSugLang = () => {};
  function paintAll(){ paintSteps(); paintSets(); syncSugLang(); paintNext(); }
  setSel.onchange = paintUnits;
  addBtn.onclick = () => { if (setSel.value && unitSel.value && steps.length < PATH_MAX_STEPS) { steps.push({ deck: setSel.value, unit: unitSel.value, typ: "vokabeln" }); msg.textContent = ""; paintAll(); } };
  allBtn.onclick = () => {
    const deck = setSel.value; if (!deck) return;
    for (const u of free(deck)) if (steps.length < PATH_MAX_STEPS) steps.push({ deck, unit: u, typ: "vokabeln" });
    msg.textContent = ""; paintAll();
  };
  const sugUnits = peSuggestUnits(data);
  // Sprachen mit Units, die Themen und Niveau haben, stehen vorn; vorgewählt wird die Sprache des Pfads (Sets im Editor, sonst die des Pfads), sonst die erste davon
  const langs = [...new Set(sugUnits.map(u => u.lang).filter(Boolean))];
  const tagged = new Set(sugUnits.filter(unitTagged).map(u => u.lang));
  langs.sort((a, b) => (tagged.has(b) ? 1 : 0) - (tagged.has(a) ? 1 : 0));
  for (const l of langs) { const d = data.decks.find(x => pathLangOf([{ deck: x.id }], data.decks) === l); sugLang.add(new Option((d && d.lang_name ? d.lang_name : l.toUpperCase()) + (tagged.has(l) ? "" : " (noch keine Themen)"), l)); }
  // Betreiber: auch Sprachen der Set-Werkstatt ohne Inhalte, damit dort für eine neue Sprache ein Entwurf angestoßen werden kann (alle Themen des Ziels gelten dann als fehlend)
  if (o.central) for (const w of WS_LANGS) { const l = w.lang.slice(0, 2); if (!langs.includes(l)) { langs.push(l); sugLang.add(new Option(w.lang_name + " (noch keine Inhalte)", l)); } }
  const pathLang = () => (steps.length && pathLangOf(steps, data.decks)) || (o.tpl && o.tpl.lang) || "";
  syncSugLang = () => { const l = pathLang(); if (l && langs.includes(l)) sugLang.value = l; };
  sugLang.value = langs[0] || ""; syncSugLang();
  let sugArmed = false;
  sugBtn.onclick = () => {
    if (!goal.value) { sugMsg.textContent = "Wähle oben zuerst ein Ziel."; return; }
    if (!level.value) { sugMsg.textContent = "Wähle oben zuerst ein Niveau."; return; }
    const r = pathSuggest({ goal: goal.value, level: level.value, size: Number(sugSize.value), lang: sugLang.value || null, units: sugUnits });
    if (steps.length && !sugArmed) { sugArmed = true; sugBtn.textContent = "Units ersetzen?"; sugMsg.textContent = "Der Vorschlag ersetzt die " + steps.length + " Units oben. Tippe noch einmal."; setTimeout(() => { sugArmed = false; sugBtn.textContent = "Vorschlag machen"; }, 4000); return; }
    sugArmed = false; sugBtn.textContent = "Vorschlag machen";
    if (r.steps.length) { steps = r.steps; paintAll(); }
    sugMsg.textContent = pathSuggestText(r) + (r.steps.length ? " Du kannst die Units oben noch ändern." : "");
    gapMissing = r.missing; gapBox.hidden = !(o.central && r.missing.length);
  };
  let gapMissing = [];
  gapBtn.onclick = () => {
    LS.set("ws.prefill", { gap_topics: gapMissing, lang: sugLang.value, level: level.value, audience: gapAud.value });
    location.href = "betreiber-sets.html";
  };
  cancel.onclick = () => o.onCancel && o.onCancel();
  save.onclick = async () => {
    const lang = pathLangOf(steps, data.decks) || (o.tpl && o.tpl.lang) || "";
    const id = central ? (idIn.value || "").trim() : (isNew ? pathOwnId(o.accountId) : o.tpl.id);
    const nextId = nextSel ? (nextSel.value || null) : undefined;
    const nextBad = nextSel ? pathNextProblem({ id, nextId, lang, owner: central ? null : o.accountId, templates: o.templates }) : "";
    if (nextBad) { msg.textContent = nextBad; return; }
    const check = pathTemplateCheck({ id, title: title.value, lang, level: level.value || null, goal: goal.value || null, steps, focus: Object.fromEntries(PATH_FOCUS_KEYS.map(k => [k, Number(focusSel[k].value)])), next_id: nextId }, [...new Set([...data.decks.map(d => d.id), ...(o.tpl ? pathSteps(o.tpl).map(x => x.deck) : [])])], { own: !central });   // Sets, die der Pfad schon nutzt, bleiben erlaubt (z. B. noch nicht veröffentlicht)
    if (!check.ok) { msg.textContent = check.problem; return; }
    save.disabled = true; msg.textContent = "Speichert …";
    const row = { ...check.value, owner_account: central ? null : o.accountId, sort: o.tpl && !o.copy ? (o.tpl.sort || 0) : (o.sort || 0) };
    const err = await o.onSave(row, isNew);
    save.disabled = false;
    msg.textContent = err || "";
  };
  paintAll();
}

// F183: Wörter, Sätze, Geschichten und Unit-Namen der Sets, die die Pfade benutzen. Fehlt eine Spalte oder Tabelle (Migration nicht gelaufen), wird sie weggelassen.
// F183: Eltern bekommen nur Inhalte ihrer eigenen Sets (Premium-, Starter- und geteilte Sets anderer bleiben beim Verweis, auch unfreigegebene Geschichten);
// der Betreiber darf alles. opts = { operator, accountId }; deck.owner_account fehlt = Stand vor F42, dann gehört alles dem Konto.
function peContentDecks(templates, decks, opts){
  const ids = [...new Set((templates || []).flatMap(t => pathSteps(t).map(x => x.deck)))], o = opts || {};
  if (o.operator) return ids;   // der Betreiber darf alles, auch Sets, die der Editor nicht anbietet
  return ids.filter(id => { const d = (decks || []).find(x => x.id === id); return !!d && (!!o.operator || d.owner_account == null || d.owner_account === o.accountId); });
}
async function peLoadContent(templates, deckIds){
  deckIds = deckIds || [...new Set((templates || []).flatMap(t => pathSteps(t).map(x => x.deck)))]; const out = {};
  const soft = async (cols, fn) => { for (const c of cols) { const r = await fn(c); if (!r.error) return r.data || []; if (!["42703", "42P01", "PGRST204", "PGRST205"].includes(r.error.code)) throw new Error(r.error.message); } return []; };
  for (const id of deckIds) {
    const words = await soft(["id,unit,en,de,hint,example,example_de,past,participle,cloze,sort", "id,unit,en,de,hint,example,example_de,past,participle,sort", "id,unit,en,de,hint,sort"], c => fetchAll(() => sb.from("vocab").select(c).eq("deck", id).order("sort").order("id")));
    const sent = await soft(["id,text,text_de,sort,sentence_words(word_id)"], c => fetchAll(() => sb.from("vocab_sentences").select(c).eq("deck_id", id).order("sort").order("id")));
    const stories = await soft(["id,unit,title,text,text_de,status,questions,summary,created_at", "id,unit,title,text,text_de,status,questions,created_at", "id,unit,title,text,text_de,status,created_at"], c => fetchAll(() => sb.from("stories").select(c).eq("deck_id", id).order("created_at")));
    const meta = await soft(["unit,title"], c => fetchAll(() => sb.from("deck_units").select(c).eq("deck_id", id).order("unit")));
    out[id] = { words, sentences: sent.map(x => ({ text: x.text, text_de: x.text_de, word_ids: (x.sentence_words || []).map(l => l.word_id) })), stories, unitMeta: meta };
  }
  return out;
}
// F182/F183: Lernpaket (Pfad oder großer Pfad mit allen Etappen, dazu Wörter, Sätze und Geschichten der benutzten Units) als Datei laden.
// series = Zeile aus path_series oder null, templates = die Pfade (bei Serie alle Etappen). Rückgabe { name, pfade, units, woerter, geschichten }
async function peDownload(series, templates, decks, opts){
  const content = await peLoadContent(templates, peContentDecks(templates, decks, opts));
  const data = pathExportBuild(series, templates, decks, isoDay(), content);
  const blob = new Blob([JSON.stringify(data, null, 1)], { type: "application/json" });
  const a = document.createElement("a"), name = pathExportName(series, templates);
  a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  const sum = k => data.sets.reduce((n, x) => n + (x[k] || []).length, 0);
  return { name, pfade: data.pfade.length, units: data.pfade.reduce((n, p) => n + p.steps.length, 0), woerter: sum("woerter"), geschichten: sum("geschichten") };
}
