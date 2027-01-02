// Offline-Cache für das Vokabelheft.
// Nur Dateien der App selbst werden zwischengespeichert (erst Netz, sonst Cache).
// Anfragen an Supabase laufen direkt und werden nicht angefasst.
importScripts("js/shared/version.js"); // setzt APP_VERSION
const CACHE = "vokabelheft-db-v" + APP_VERSION;
// Jede neue Datei der App muss hier stehen, sonst fehlt sie offline. Danach APP_VERSION in js/shared/version.js hochzählen.
const APP = ["./", "index.html", "admin.html", "sets.html", "vokabeln.html", "ranglisten.html", "pfade.html", "betreiber.html", "betreiber-einladungen.html", "betreiber-sets.html", "betreiber-pfade.html", "betreiber-system.html", "registrieren.html", "konto.html", "impressum.html", "datenschutz.html", "start.html", "start.css", "style.css", "config.js", "lib/supabase.js", "js/shared/version.js", "js/shared/brand.js", "js/shared/inhalt.js",
             "js/shared/store.js", "js/shared/dates.js", "js/shared/rules.js", "js/shared/verben.js", "js/shared/verben-sprachen.js", "js/shared/konj.js", "js/data/konj-es.js", "js/data/konj-fr.js", "js/data/konj-it.js", "js/shared/parent.js",
             "js/app/synonyms.js", "js/app/check.js", "js/app/model.js", "js/app/gloss.js", "js/app/rewards.js", "js/app/sync.js",
             "js/app/views.js", "js/app/session.js", "js/app/pfad.js", "js/app/duell.js", "js/app/main.js", "js/admin/common.js", "js/admin/lernende.js", "js/admin/sets.js", "js/admin/vokabeln.js", "js/admin/ranglisten.js", "js/admin/pfade.js", "js/shared/pfad-editor.js", "js/shared/pfad-import.js", "js/operator/common.js", "js/operator/konten.js", "js/operator/einladungen.js", "js/operator/sets.js", "js/operator/pfade.js", "js/operator/system.js", "js/register/main.js", "js/start/main.js", "js/konto/main.js",
             "manifest.webmanifest", "img/figur.svg", "icon-180.png", "icon-192.png", "icon-512.png"];

self.addEventListener("install", e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(APP.map(u => new Request(u, { cache: "reload" })))).then(() => self.skipWaiting()));
});
self.addEventListener("activate", e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener("fetch", e => {
  const req = e.request;
  if (req.method !== "GET" || new URL(req.url).origin !== self.location.origin) return;
  // no-cache: immer beim Server nachfragen (304, wenn unverändert), sonst käme bis zu 10 Minuten lang der Browser-Cache von GitHub Pages
  e.respondWith(fetch(req, { cache: "no-cache" }).then(res => {
    if (res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)); }
    return res;
  }).catch(() => caches.match(req, { ignoreSearch: true })
    .then(r => r || (req.mode === "navigate" ? caches.match("index.html") : undefined))));
});
