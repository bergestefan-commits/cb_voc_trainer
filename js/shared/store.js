// Vokabelheft – gemeinsame Grundlagen für App (index.html) und Verwaltung (admin.html).
// Supabase-Client, localStorage-Helfer, HTML-Escaping, seitenweises Laden.
// Klassisches Skript: alles hier ist auf der obersten Ebene für die später geladenen Dateien sichtbar.
// Braucht vorher: lib/supabase.js, config.js.

const $ = id => document.getElementById(id);
const CFG = window.VOKABELHEFT_CONFIG || {};
const sb = window.supabase.createClient(CFG.supabaseUrl, CFG.supabaseAnonKey, {
  auth: { persistSession: true, autoRefreshToken: true, storageKey: "vh.auth" }
});

/* ---------- local storage (cache + offline queue) ---------- */
const LS = {
  get(k, d){ try{ const v = localStorage.getItem("vh." + k); return v == null ? d : JSON.parse(v); }catch(e){ return d; } },
  set(k, v){ try{ localStorage.setItem("vh." + k, JSON.stringify(v)); }catch(e){} },
  del(k){ try{ localStorage.removeItem("vh." + k); }catch(e){} }
};

// Text sicher in HTML einsetzen (für alles, was per innerHTML eingefügt wird).
function esc(s){ const d = document.createElement("div"); d.textContent = s == null ? "" : String(s); return d.innerHTML; }

// Supabase liefert höchstens 1000 Zeilen pro Abfrage. Deshalb seitenweise laden.
// query() muss jedes Mal eine neue, eindeutig sortierte Abfrage bauen. Ergebnis wie bei Supabase: {data, error}.
const PAGE = 1000;
async function fetchAll(query){
  const data = [];
  for (let from = 0; ; from += PAGE) {
    const { data: rows, error } = await query().range(from, from + PAGE - 1);
    if (error) return { data: null, error };
    data.push(...rows);
    if (rows.length < PAGE) return { data, error: null };
  }
}
