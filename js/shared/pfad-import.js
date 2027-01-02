// Vokabelheft – Lernpaket einlesen mit Vorschau (F184). Gegenstück zum Export (F182/F183 in pfad-editor.js).
// Ablauf: piLoadCurrent() holt den Stand der betroffenen Sets, packageDiff() (rules.js) vergleicht, piRender() zeigt getrennt neu / ändert sich / gleich,
// piApply() schreibt erst nach Bestätigung. Es wird nichts gelöscht; Sperren (F133) und fremde Sets gelten auch hier (Sperre zusätzlich in der Datenbank).
// Braucht vorher: store.js ($, sb, esc, fetchAll), rules.js, pfad-editor.js (peLoadData ist nicht nötig) und inhalt.js (ciLocked) der Seite.

const PI_SOFT = ["42703", "42P01", "PGRST204", "PGRST205"];
async function piSoft(cols, fn){
  for (const c of cols) { const r = await fn(c); if (!r.error) return r.data || []; if (!PI_SOFT.includes(r.error.code)) throw new Error(r.error.message); }
  return [];
}
// Stand der Sets, die in der Datei Inhalt haben. opts = { operator, accountId, decks (alle sichtbaren Sets mit owner_account), locked: id => bool }
async function piLoadCurrent(file, opts){
  const o = opts || {}, out = { decks: {}, templates: [], series: [] };
  for (const s of file.sets || []) {
    if (!s || !s.id || s.ohne_inhalt || out.decks[s.id]) continue;
    const id = String(s.id), d = (o.decks || []).find(x => x.id === id);
    if (!d) continue;   // Set unbekannt oder nicht sichtbar: packageDiff meldet „fehlt“
    const mine = o.operator || d.owner_account == null || d.owner_account === o.accountId;
    const locked = !!(o.locked && o.locked(id));
    const c = { editable: mine && !locked, why: !mine ? "Das Set gehört nicht zu deinem Konto. Es wird nichts geändert." : locked ? "Das Set ist gesperrt (Starter-, Premium- oder freigegebenes Set). Entsperre es zuerst, dann lies die Datei noch einmal ein." : "" };
    out.decks[id] = c;
    if (!c.editable) continue;
    c.words = await piSoft(["id,unit,en,de,hint,example,example_de,past,participle,cloze,sort,archived_at", "id,unit,en,de,hint,example,example_de,past,participle,cloze,sort", "id,unit,en,de,hint,example,example_de,sort", "id,unit,en,de,hint,sort"], x => fetchAll(() => sb.from("vocab").select(x).eq("deck", id).order("sort").order("id")));
    const sent = await piSoft(["id,text,text_de,sentence_words(word_id)"], x => fetchAll(() => sb.from("vocab_sentences").select(x).eq("deck_id", id).order("id")));
    c.sentences = sent.map(x => ({ id: x.id, text: x.text, text_de: x.text_de, word_ids: (x.sentence_words || []).map(l => l.word_id) }));
    c.stories = await piSoft(["id,unit,title,text,text_de,status,questions,summary", "id,unit,title,text,text_de,status,questions", "id,unit,title,text,text_de,status"], x => fetchAll(() => sb.from("stories").select(x).eq("deck_id", id).order("created_at")));
    c.unitMeta = await piSoft(["unit,title"], x => fetchAll(() => sb.from("deck_units").select(x).eq("deck_id", id).order("unit")));
    // Ids der Datei, die schon in einem anderen Set vorkommen (dürfen nicht überschrieben werden)
    const ids = (s.woerter || []).map(w => w && w.id).filter(Boolean), own = new Set(c.words.map(w => w.id)), foreign = [];
    for (let i = 0; i < ids.length; i += 150) {
      const r = await sb.from("vocab").select("id,deck").in("id", ids.slice(i, i + 150));
      if (!r.error) for (const x of r.data) if (x.deck !== id && !own.has(x.id)) foreign.push(x.id);
    }
    c.foreignWords = foreign;
    const sids = (s.geschichten || []).map(g => g && g.id).filter(Boolean), sown = new Set(c.stories.map(g => g.id)), sf = [];
    if (sids.length) { const r = await sb.from("stories").select("id,deck_id").in("id", sids); if (!r.error) for (const x of r.data) if (x.deck_id !== id && !sown.has(x.id)) sf.push(x.id); }
    c.foreignStories = sf;
  }
  return out;
}
const PI_FIELD = { unit: "Unit", en: "Wort", de: "Deutsch", hint: "Hinweis", example: "Satz", example_de: "Satz (deutsch)", past: "Vergangenheit", participle: "Partizip", cloze: "Lückensatz", title: "Titel", text: "Text", text_de: "Text (deutsch)", status: "Status", summary: "Zusammenfassung", questions: "Fragen" };
const piShort = v => { const t = v == null ? "" : typeof v === "object" ? JSON.stringify(v) : String(v); return t.length > 50 ? t.slice(0, 50) + "…" : t; };
// Vorschau zeichnen. state = { keepRemoved: true }; der Aufrufer liest state.removedOk (Häkchen „Etappen herausnehmen“) beim Speichern.
function piRender(host, d, state){
  host.innerHTML = ""; host.hidden = false;
  const add = (tag, html, cls) => { const e = document.createElement(tag); if (cls) e.className = cls; e.innerHTML = html; host.append(e); return e; };
  const list = (title, cls, rows) => { if (!rows.length) return; const det = document.createElement("details"); det.open = rows.length <= 8;
    det.innerHTML = '<summary><span class="tag ' + cls + '">' + esc(title) + " " + rows.length + "</span></summary>"; const ul = document.createElement("ul"); ul.className = "note";
    for (const r of rows.slice(0, 200)) { const li = document.createElement("li"); li.innerHTML = r; ul.append(li); }
    if (rows.length > 200) { const li = document.createElement("li"); li.textContent = "… und " + (rows.length - 200) + " weitere"; ul.append(li); }
    det.append(ul); host.append(det); };
  add("p", "<b>Vorschau:</b> Es wird nichts gelöscht. Was in der Datei fehlt, bleibt so, wie es ist. Die Wort-Ids und damit der Lernstand bleiben erhalten.");
  for (const s of d.sets) {
    const head = add("h4", esc(s.name) + ' <span class="note">(' + esc(s.id) + ")</span>");
    if (s.state !== "ok") { add("p", esc(s.why), "note"); continue; }
    add("p", s.words.gleich + " Wörter unverändert" + (s.words.bleiben ? ", " + s.words.bleiben + " Wörter stehen nicht in der Datei und bleiben" : "") + (s.sentences.gleich ? ", " + s.sentences.gleich + " Sätze unverändert" : "") + (s.stories.gleich ? ", " + s.stories.gleich + " Geschichten unverändert" : "") + ".", "note");
    list("neue Wörter", "neu", s.words.neu.map(x => esc(x.row.unit) + " · " + esc(x.row.en) + " – " + esc(x.row.de) + (x.newUnit ? " (neue Unit)" : "")));
    list("Wörter ändern sich", "ändern", s.words.aendern.map(x => esc(x.old.unit) + " · " + esc(x.old.en) + ": " + (x.back ? "kommt aus dem Archiv zurück" + (x.changes.length ? ", " : "") : "") + x.changes.map(f => esc(PI_FIELD[f] || f) + " „" + esc(piShort(x.old[f])) + "“ → „" + esc(piShort(x.row[f])) + "“").join(", ")));
    list("Wörter übersprungen", "anderswo", s.words.blockiert.map(x => esc((x.w && (x.w.en || x.w.id)) || "?") + ": " + esc(x.why)));
    list("neue Unit-Namen", "neu", s.units.neu.map(x => "Unit " + esc(x.unit) + ": " + esc(x.name)));
    list("Unit-Namen ändern sich", "ändern", s.units.aendern.map(x => "Unit " + esc(x.unit) + ": „" + esc(x.old) + "“ → „" + esc(x.name) + "“"));
    list("neue Sätze", "neu", s.sentences.neu.map(x => esc(x.text)));
    list("Sätze ändern sich", "ändern", s.sentences.aendern.map(x => esc(x.text) + (x.text_de !== undefined ? " · Übersetzung neu: " + esc(x.text_de) : "") + (x.addLinks.length ? " · " + x.addLinks.length + " Wort-Verknüpfung(en) dazu" : "")));
    if (s.sentences.blockiert) add("p", s.sentences.blockiert + " Sätze in der Datei sind unbrauchbar und werden übersprungen.", "note");
    list("neue Geschichten", "neu", s.stories.neu.map(x => esc(x.row.unit) + " · " + esc(x.row.title) + " (" + (x.row.status === "approved" ? "freigegeben" : "Entwurf") + ")"));
    list("Geschichten ändern sich", "ändern", s.stories.aendern.map(x => esc(x.old.title) + ": " + x.changes.map(f => esc(PI_FIELD[f] || f) + (f === "status" ? " „" + esc(x.old.status) + "“ → „" + esc(x.row.status) + "“" : "")).join(", ")));
  }
  const p = d.paths;
  if (p.neu.length || p.aendern.length || p.gleich || d.series) {
    add("h4", "Pfade");
    if (d.series) add("p", "Großer Pfad „" + esc(d.series.serie.title) + "“: " + (d.series.status === "neu" ? "neu" : d.series.status === "gleich" ? "unverändert" : "ändert sich (" + d.series.changes.join(", ") + ")"), "note");
    if (p.gleich) add("p", p.gleich + " Pfade unverändert.", "note");
    list("neue Pfade", "neu", p.neu.map(x => esc(x.title) + " · " + x.steps.length + " Units"));
    list("Pfade ändern sich", "ändern", p.aendern.map(x => esc(x.path.title) + ": " + esc(x.changes.join(", "))));
    if (d.lockedPaths && d.lockedPaths.length) add("p", "Gesperrt, werden nicht geändert: " + esc(d.lockedPaths.join(", ")), "note");
    if (d.removed.length) {
      const box = add("div", "", "feedback no");
      box.innerHTML = "<b>Achtung:</b> Diese Etappen stehen nicht mehr in der Datei: " + esc(d.removed.map(t => t.title).join(", ")) + ". Die Pfade selbst bleiben bestehen; es geht nur darum, ob sie noch Etappe des großen Pfads sind. ";
      const lab = document.createElement("label"); lab.className = "note";
      const cb = document.createElement("input"); cb.type = "checkbox"; cb.id = "pkgRemoved"; cb.checked = false; cb.onchange = () => { state.removedOk = cb.checked; };
      lab.append(cb, " Ja, aus dem großen Pfad herausnehmen (sonst bleiben sie am Ende als Etappen)"); box.append(lab);
    }
  }
  if (!packageHasChanges(d)) add("p", "<b>Nichts zu tun:</b> Die Datei enthält nichts Neues und nichts Geändertes.");
  return host;
}
// Inhalte schreiben (Wörter, Unit-Namen, Sätze, Geschichten) in dieser Reihenfolge; bricht beim ersten Fehler ab. Ein zweiter Lauf holt den Rest nach (die Vorschau vergleicht neu).
// Rückgabe { ok, text }.
async function piApplyContent(d, say){
  const n = { w: 0, wc: 0, s: 0, g: 0, u: 0 };
  try {
    for (const s of d.sets) {
      if (s.state !== "ok") continue;
      say("Speichert " + s.name + " …");
      for (let i = 0; i < s.words.neu.length; i += 200) { const r = await sb.from("vocab").insert(s.words.neu.slice(i, i + 200).map(x => x.row)); if (r.error) throw r.error; n.w += Math.min(200, s.words.neu.length - i); }
      for (const x of s.words.aendern) { const row = { ...x.row }; delete row.id; const r = await sb.from("vocab").update(row).eq("id", x.id).select("id"); if (r.error) throw r.error; if (!r.data || !r.data.length) throw new Error("„" + x.old.en + "“ wurde nicht gespeichert (keine Berechtigung oder gesperrt)."); n.wc++; }
      const um = [...s.units.neu, ...s.units.aendern].map(x => ({ deck_id: s.id, unit: x.unit, title: x.name }));
      if (um.length) { const r = await sb.from("deck_units").upsert(um, { onConflict: "deck_id,unit" }); if (r.error) throw r.error; n.u += um.length; }
      const mk = () => crypto.randomUUID();
      for (let i = 0; i < s.sentences.neu.length; i += 100) {
        const part = s.sentences.neu.slice(i, i + 100).map(x => ({ ...x, id: mk() }));
        let r = await sb.from("vocab_sentences").insert(part.map(x => ({ id: x.id, deck_id: s.id, text: x.text, text_de: x.text_de }))); if (r.error) throw r.error;
        r = await sb.from("sentence_words").insert(part.flatMap(x => x.word_ids.map(w => ({ sentence_id: x.id, word_id: w })))); if (r.error) throw r.error;
        n.s += part.length;
      }
      for (const x of s.sentences.aendern) {
        if (x.text_de !== undefined) { const r = await sb.from("vocab_sentences").update({ text_de: x.text_de }).eq("id", x.id); if (r.error) throw r.error; }
        if (x.addLinks.length) { const r = await sb.from("sentence_words").upsert(x.addLinks.map(w => ({ sentence_id: x.id, word_id: w })), { onConflict: "sentence_id,word_id", ignoreDuplicates: true }); if (r.error) throw r.error; }
        n.s++;
      }
      for (const x of s.stories.neu) { let r = await sb.from("stories").insert(x.row); if (r.error && r.error.code === "42703") { const row = { ...x.row }; delete row.summary; delete row.questions; r = await sb.from("stories").insert(row); } if (r.error) throw r.error; n.g++; }
      for (const x of s.stories.aendern) { const r = await sb.from("stories").update(x.row).eq("id", x.id).select("id"); if (r.error) throw r.error; if (!r.data || !r.data.length) throw new Error("Geschichte „" + x.old.title + "“ wurde nicht gespeichert."); n.g++; }
    }
  } catch (e) { return { ok: false, text: "Gespeichert bis zum Fehler: " + n.w + " neue und " + n.wc + " geänderte Wörter, " + n.s + " Sätze, " + n.g + " Geschichten. Fehler: " + (e.message || e) + " Lies die Datei noch einmal ein, dann wird der Rest nachgeholt." }; }
  return { ok: true, text: n.w + " neue und " + n.wc + " geänderte Wörter, " + n.u + " Unit-Namen, " + n.s + " Sätze, " + n.g + " Geschichten gespeichert.", n };
}
