// Vokabelheft – Verbindung zur Datenbank.
// Es gibt zwei Supabase-Projekte (F40):
//   live = die echte Datenbank, mit der Clara und alle anderen üben,
//   test = ein eigenes Projekt für Entwicklung und lokale Tests.
// Werte aus Supabase: Project Settings → API → "Project URL" und "anon public" (publishable) Key.
// Der anon-Key darf öffentlich sein: Die Zugriffsregeln in der Datenbank schützen die Daten.
// Niemals den service_role-Key hier eintragen.
window.VOKABELHEFT_ENVS = {
  live: {
    supabaseUrl: "https://czbcuwvdajcmunfoetyc.supabase.co",
    supabaseAnonKey: "sb_publishable_9__zhzKK_L_IrH69wn91Jw_HNxKTFFa"
  },
  // Lokale Test-Datenbank auf Stefans Mac (supabase start, siehe README "Testumgebung").
  // Der Schlüssel ist der Standard-Schlüssel jeder lokalen Supabase-Installation, nicht geheim.
  // Leer = Testumgebung nicht eingerichtet (dann wird immer live benutzt).
  test: {
    supabaseUrl: "http://127.0.0.1:54321",
    supabaseAnonKey: "sb_publishable_ACJWlzQHlZjBrEguHvfOxg_3BJgxAaH"
  }
};

// Welche Umgebung gilt? Reihenfolge:
//  1. ?env=test oder ?env=live in der Adresse (wird für dieses Gerät gemerkt),
//  2. die gemerkte Wahl,
//  3. sonst: auf dem eigenen Rechner (localhost) test, im Internet live.
// test wird nur benutzt, wenn es eingetragen ist. Reine Funktion, damit sie testbar bleibt.
function vhPickEnv(envs, host, search, saved){
  const ready = name => !!(envs[name] && envs[name].supabaseUrl && envs[name].supabaseAnonKey);
  const m = /[?&]env=(test|live)\b/.exec(search || "");
  const asked = m ? m[1] : (saved === "test" || saved === "live" ? saved : null);
  const local = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(host || "");
  const wanted = asked || (local ? "test" : "live");
  const env = wanted === "test" && ready("test") ? "test" : "live";
  return { env, wanted, remember: m ? m[1] : null, local };
}

(function(){
  let saved = null;
  try { saved = localStorage.getItem("vh.env"); } catch(e) {}
  const pick = vhPickEnv(window.VOKABELHEFT_ENVS, location.hostname, location.search, saved);
  if (pick.remember) try { localStorage.setItem("vh.env", pick.remember); } catch(e) {}
  const e = window.VOKABELHEFT_ENVS[pick.env];
  window.VOKABELHEFT_CONFIG = {
    env: pick.env,
    // Test wurde gewünscht, ist aber nicht eingetragen: App läuft mit echten Daten.
    testMissing: pick.wanted === "test" && pick.env === "live",
    local: pick.local,
    supabaseUrl: e.supabaseUrl,
    supabaseAnonKey: e.supabaseAnonKey,
    // Getrennter Speicher im Browser, damit sich Anmeldung und Lernstand beider Umgebungen nicht mischen.
    storagePrefix: pick.env === "test" ? "vh.test." : "vh.",
    // Kinder werden in Supabase als <benutzername>@vokabelheft.local angelegt.
    emailDomain: "vokabelheft.local"
  };
})();
