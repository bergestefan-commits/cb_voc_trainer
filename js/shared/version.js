// Vokabelheft – Versionsnummer (einzige Stelle). Wird von allen Seiten und vom Service Worker geladen.
// Format "Major.Minor.Bugfix": Major = große, nicht abwärtskompatible Umbrüche; Minor = neues Feature (Migration, neue Funktion);
// Bugfix = Fehlerbehebung oder kleine Korrektur. Bei jeder Änderung an App-Dateien hochzählen (dabei rechts davon auf 0 zurücksetzen):
// der Cache-Name in sw.js leitet sich daraus ab.
// Klassisches Skript, ohne Abhängigkeiten (läuft auch im Service Worker per importScripts).
var APP_VERSION = "0.156.2";

(function versionFooter(){
  if (typeof document === "undefined") return;
  function show(){
    try{
      const el = document.createElement("p");
      el.className = "app-version";
      // F44: Impressum und Datenschutzerklärung sind auf jeder Seite erreichbar (auch ohne Anmeldung)
      [["Impressum", "impressum.html"], ["Datenschutz", "datenschutz.html"]].forEach(([t, h]) => {
        const a = document.createElement("a"); a.href = h; a.textContent = t; el.appendChild(a); el.appendChild(document.createTextNode(" · "));
      });
      const ver = document.createElement("span"); ver.textContent = "Version " + APP_VERSION; el.appendChild(ver);
      document.body.appendChild(el);
      // Zeigt, welcher Stand wirklich aus dem Cache des Geräts läuft (kann nach einem Update kurz abweichen).
      if (window.caches && caches.keys) caches.keys().then(keys => {
        const num = v => v.split(".").map(Number);
        const cmp = (a, b) => { a = num(a); b = num(b); for (let i = 0; i < 3; i++) { const d = (a[i] || 0) - (b[i] || 0); if (d) return d; } return 0; };
        const mine = keys.map(k => /^vokabelheft-db-v(\d+(?:\.\d+){0,2})$/.exec(k)).filter(Boolean).map(m => m[1]);
        const newest = mine.sort(cmp).pop();
        if (newest && cmp(newest, APP_VERSION) !== 0)
          ver.textContent += " (Gerät hat Stand " + newest + " – Seite neu laden)";
      }).catch(() => {});
    }catch(e){}
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", show); else show();
})();
