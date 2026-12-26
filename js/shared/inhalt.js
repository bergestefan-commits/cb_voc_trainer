// Vokabelheft – Inhalte sicher ändern (F133): Sperre mit Entsperren und Verlauf mit Rückgängig.
// Gemeinsam für vokabeln.html (Wörter und Units eines Sets) und betreiber-pfade.html (zentrale Pfade).
// Braucht vorher: store.js ($, sb, esc), rules.js (lockText, contentLogGroups, contentErrorText) und eine Variable `me` (Profil) der Seite.
// Ohne migration-inhalte-schutz.sql fehlen die Funktionen (42883): dann gibt es keine Sperre und keinen Verlauf, alles andere läuft wie vorher.

let ciLocks = new Map();   // "deck:<id>" oder "path:<id>" -> { locked, until }; nur der Betreiber bekommt Einträge
let ciHasLog = true;
async function ciLoadLocks(){
  ciLocks = new Map();
  const r = await sb.rpc("content_locks");
  if (r.error) return;
  for (const x of r.data || []) ciLocks.set(x.kind + ":" + x.id, { locked: x.locked, until: x.until });
}
const ciLocked = (kind, id) => { const l = ciLocks.get(kind + ":" + id); return !!(l && l.locked); };
// Hinweiskasten: zeigt Sperre oder Entsperrt (mit Restzeit) und den passenden Knopf. Ohne Sperre für dieses Set bleibt der Kasten leer.
function ciBanner(box, kind, id, after){
  box.innerHTML = ""; box.hidden = true;
  const l = ciLocks.get(kind + ":" + id);
  if (!l) return;
  box.hidden = false; box.className = "feedback " + (l.locked ? "no" : "info");
  const t = document.createElement("span"); t.textContent = "🔒 " + lockText(l.locked, l.until, Date.now()) + " "; box.append(t);
  const b = document.createElement("button"); b.type = "button"; b.className = "btn ghost small"; b.id = "ciLockBtn";
  b.textContent = l.locked ? "Zum Ändern entsperren" : "Wieder sperren";
  b.onclick = async () => {
    b.disabled = true;
    const r = l.locked ? await sb.rpc("unlock_content", { p_kind: kind, p_key: id, p_minutes: LOCK_MINUTES }) : await sb.rpc("lock_content", { p_kind: kind, p_key: id });
    if (r.error) { t.textContent = "Das ging nicht: " + contentErrorText(r.error) + " "; b.disabled = false; return; }
    await ciLoadLocks(); ciBanner(box, kind, id, after); if (after) after();
  };
  box.append(b);
}
// Verlauf: filter = { deck } für ein Set (Wörter, Units, Set) oder { path: true } für zentrale Pfade. after() lädt die Seite neu nach einem Rückgängig.
async function ciRenderLog(box, filter, after){
  box.innerHTML = '<p class="note">Lade …</p>';
  let q = sb.from("content_log").select("id,at,tx,actor,tbl,row_key,op,old,new,note,undone_at").order("id", { ascending: false }).limit(300);
  q = filter.path ? q.eq("tbl", "path_templates").is("account_id", null) : q.eq("deck_id", filter.deck);
  const r = await q;
  if (r.error) { box.innerHTML = '<p class="note">' + esc(r.error.code === "42P01" ? "Führe zuerst supabase/migration-inhalte-schutz.sql im SQL Editor aus." : "Konnte den Verlauf nicht laden: " + r.error.message) + "</p>"; ciHasLog = false; return; }
  const groups = contentLogGroups(r.data).slice(0, 40);
  box.innerHTML = "";
  if (!groups.length) { box.innerHTML = '<p class="note">Noch nichts im Verlauf. Ab jetzt wird jede Änderung festgehalten.</p>'; return; }
  const msg = document.createElement("p"); msg.className = "note"; msg.setAttribute("aria-live", "polite"); box.append(msg);
  for (const g of groups) {
    const row = document.createElement("div"); row.className = "row"; row.style.alignItems = "center"; row.style.justifyContent = "space-between";
    const txt = document.createElement("div"); txt.style.flex = "1";
    const when = new Date(g.at).toLocaleString("de-DE", { dateStyle: "short", timeStyle: "short" });
    txt.innerHTML = '<span class="note">' + esc(when) + (g.actor && me && g.actor === me.id ? " · du" : "") + "</span><br>" + esc(g.summary) + (g.undone ? ' <span class="note">(zurückgenommen)</span>' : "");
    row.append(txt);
    if (g.undoable) {
      const b = document.createElement("button"); b.type = "button"; b.className = "btn ghost small"; b.textContent = "Rückgängig"; b.id = "undo-" + g.tx;
      b.onclick = async () => {
        b.disabled = true;
        const u = await sb.rpc("undo_content_tx", { p_tx: g.tx });
        if (u.error) { msg.textContent = contentErrorText(u.error); b.disabled = false; return; }
        if (after) await after();
        await ciRenderLog(box, filter, after);
        const m = box.querySelector("p.note[aria-live]"); if (m) m.textContent = u.data;
      };
      row.append(b);
    }
    box.append(row);
  }
}
