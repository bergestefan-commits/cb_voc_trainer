// Vokabelheft – Versionsnummer (einzige Stelle). Wird von allen Seiten und vom Service Worker geladen.
// Bei jeder Änderung an App-Dateien hier hochzählen: der Cache-Name in sw.js leitet sich daraus ab.
// Klassisches Skript, ohne Abhängigkeiten (läuft auch im Service Worker per importScripts).
var APP_VERSION = 49;

(function versionFooter(){
  if (typeof document === "undefined") return;
  function show(){
    try{
      const el = document.createElement("p");
      el.className = "app-version";
      el.textContent = "Version " + APP_VERSION;
      document.body.appendChild(el);
      // Zeigt, welcher Stand wirklich aus dem Cache des Geräts läuft (kann nach einem Update kurz abweichen).
      if (window.caches && caches.keys) caches.keys().then(keys => {
        const mine = keys.map(k => /^vokabelheft-db-v(\d+)$/.exec(k)).filter(Boolean).map(m => +m[1]);
        if (mine.length && Math.max.apply(null, mine) !== APP_VERSION)
          el.textContent += " (Gerät hat Stand " + Math.max.apply(null, mine) + " – Seite neu laden)";
      }).catch(() => {});
    }catch(e){}
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", show); else show();
})();
