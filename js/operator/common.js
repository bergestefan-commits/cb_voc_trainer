// Vokabelheft – gemeinsamer Teil der Betreiber-Seiten (F69c): Konten (betreiber.html), Einladungen, Sets, System.
// Nur für den Betreiber (profiles.is_operator); die eigentliche Absicherung macht RLS in der Datenbank.
// Braucht vorher: js/shared/parent.js (Anmeldung, Navigation) und die üblichen shared-Dateien. Die Seitendatei folgt danach
// und überschreibt die Haken (pageLoaded, loadError), eine später geladene Funktion gleichen Namens ersetzt die frühere.

let publisherName = "Vokabelheft", me = null, decks = [], vocab = [], requests = [], grants = [], accounts = [], kids = [], invites = [], shareAllParents = false;
const isMine = d => d.owner_account === me.account_id;
const accName = id => (accounts.find(a => a.id === id) || {}).name || "?";

/* ---------- Haken (Standard: nichts tun) ---------- */
function pageLoaded(){}
function loadError(msg){ const el = document.querySelector(".note[aria-live]"); if (el) el.textContent = msg; }

/* ---------- laden ---------- */
const DECK_COLS = "id,name,lang,lang_name,sort,owner_account,visibility,share_status,source,publisher,starter,level,topic,audience";
async function load(){
  const [d, gr, ac, st, kd] = await Promise.all([
    sb.from("decks").select(DECK_COLS).order("sort").order("name"),
    sb.from("account_decks").select("account_id,deck_id,source,valid_until"),
    sb.from("accounts").select("id,name,share_code,type").order("name"),
    sb.from("app_settings").select("share_all_parents,publisher_name").eq("id", true).maybeSingle(),
    sb.from("profiles").select("id,display_name,account_id").eq("role", "kid").order("display_name")
  ]);
  if (d.error || gr.error || ac.error) {
    const e = d.error || gr.error || ac.error;
    loadError("Konnte nicht geladen werden: " + e.message + (e.code === "42703" || e.code === "42P01" ? " Führe zuerst migration-sets-eigentuemer.sql und migration-set-werkstatt.sql aus." : ""));
    return;
  }
  decks = d.data; grants = gr.data; accounts = ac.data;
  shareAllParents = !!(st.data && st.data.share_all_parents); publisherName = (st.data && st.data.publisher_name) || "Vokabelheft";
  requests = decks.filter(x => x.share_status === "requested");
  // Wörter nur für die Sets mit Antrag (Wortzahl und Beispiele)
  vocab = [];
  if (requests.length) {
    const ids = requests.map(x => x.id);
    const r = await fetchAll(() => sb.from("vocab").select("id,deck,en,de").in("deck", ids).order("sort").order("id"));
    vocab = r.data || [];
  }
  kids = kd.data || [];
  await pageLoaded();
}
