// Vokabelheft – gemeinsame Grundlagen für App (index.html) und Verwaltung (admin.html).
// Supabase-Client, localStorage-Helfer, HTML-Escaping, seitenweises Laden.
// Klassisches Skript: alles hier ist auf der obersten Ebene für die später geladenen Dateien sichtbar.
// Braucht vorher: lib/supabase.js, config.js.

const $ = id => document.getElementById(id);
const CFG = window.VOKABELHEFT_CONFIG || {};
// Testumgebung (F40): eigener Speicher-Präfix "vh.test.", live wie bisher "vh.".
const LSP = CFG.storagePrefix || "vh.";
// F12: Zwei getrennte Anmeldungen. Die Kinder-App (index.html trägt data-bereich="kinder") nutzt "auth", alle Eltern- und
// Betreiberseiten samt konto.html und registrieren.html nutzen "auth.eltern". Wer sich auf einem gemeinsamen Gerät in der
// Verwaltung anmeldet, ist so nicht auch in der Kinder-App angemeldet (und umgekehrt).
const AUTH_KEY = LSP + (document.documentElement.dataset.bereich === "kinder" ? "auth" : "auth.eltern");
const sb = window.supabase.createClient(CFG.supabaseUrl, CFG.supabaseAnonKey, {
  auth: { persistSession: true, autoRefreshToken: true, storageKey: AUTH_KEY }
});

/* ---------- local storage (cache + offline queue) ---------- */
const LS = {
  get(k, d){ try{ const v = localStorage.getItem(LSP + k); return v == null ? d : JSON.parse(v); }catch(e){ return d; } },
  set(k, v){ try{ localStorage.setItem(LSP + k, JSON.stringify(v)); }catch(e){} },
  del(k){ try{ localStorage.removeItem(LSP + k); }catch(e){} },
  // F24: alle personenbezogenen Daten (u.<uid>.*) löschen, außer die der Person keepUid.
  purgeUsers(keepUid){
    try{
      const all = []; for (let i = 0; i < localStorage.length; i++) all.push(localStorage.key(i));
      for (const k of userKeysToPurge(all, LSP, keepUid || null)) localStorage.removeItem(LSP + k);
    }catch(e){}
  }
};

// Hinweis oben auf der Seite, mit welcher Datenbank die Seite spricht (F40).
// Im Internet mit echten Daten: kein Hinweis, Kinder sehen also nichts.
(function envBadge(){
  let text = null, cls = "";
  if (CFG.env === "test") text = "Testumgebung";
  else if (CFG.testMissing) { text = "Echte Daten (Testumgebung nicht eingerichtet)"; cls = " live"; }
  else if (CFG.local) { text = "Echte Daten"; cls = " live"; }
  if (!text || !document.body) return;
  const b = document.createElement("div");
  b.className = "env-badge" + cls;
  b.textContent = text;
  document.body.appendChild(b);
})();

// Lokaler Test (F74): Die lokale Supabase verschickt keine Mails, sondern legt sie in ein Test-Postfach (Inbucket).
// Elemente mit class="localMail" zeigen den Hinweis samt Link nur, wenn die Seite mit einer lokalen Datenbank spricht.
function localMailUrl(){
  try{
    const u = new URL(CFG.supabaseUrl);
    if (!CFG.local || !/^(localhost|127\.0\.0\.1)$/.test(u.hostname)) return null;
    return u.protocol + "//" + u.hostname + ":54324";
  }catch(e){ return null; }
}
(function localMailHints(){
  const url = localMailUrl();
  if (!url) return;
  const run = () => document.querySelectorAll(".localMail").forEach(el => {
    el.innerHTML = "Nur lokal zum Testen: Es wird keine echte Mail verschickt. Du findest sie im Test-Postfach: ";
    const a = document.createElement("a");
    a.href = url; a.target = "_blank"; a.rel = "noopener"; a.textContent = url;
    el.appendChild(a);
    el.hidden = false;
  });
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", run); else run();
})();

// Text sicher in HTML einsetzen (für alles, was per innerHTML eingefügt wird).
function esc(s){ const d = document.createElement("div"); d.textContent = s == null ? "" : String(s); return d.innerHTML; }

// Supabase liefert höchstens 1000 Zeilen pro Abfrage. Deshalb seitenweise laden.
// query() muss jedes Mal eine neue, eindeutig sortierte Abfrage bauen. Ergebnis wie bei Supabase: {data, error}.
const PAGE = 1000;
// F106: Lernpfad-Vorlagen lesen; ohne migration-pfad-gewichtung.sql (Fehler 42703) noch ohne die Spalte "focus", ohne
// migration-pfad-ketten.sql ohne "next_id" (aufbauende Pfade), ohne migration-pfad-serien.sql ohne "series_id, stage_no" (große Pfade, F140). build(spalten) liefert die Abfrage, z. B. cols => sb.from("path_templates").select(cols).order("sort")
async function selectTemplates(build){
  const base = "id,title,lang,level,goal,steps,owner_account,sort";
  for (const cols of [base + ",focus,next_id,series_id,stage_no", base + ",focus,next_id", base + ",focus", base]) {
    const r = await build(cols);
    if (!(r.error && r.error.code === "42703")) return r;
  }
  return build(base);
}
async function fetchAll(query){
  const data = [];
  for (let from = 0; ; from += PAGE) {
    const { data: rows, error } = await query().range(from, from + PAGE - 1);
    if (error) return { data: null, error };
    data.push(...rows);
    if (rows.length < PAGE) return { data, error: null };
  }
}
