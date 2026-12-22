// Vokabelheft – Start der App: Anmelden, Abmelden, Laden für ein Kind, Start beim Öffnen.
// Wird als letzte Datei geladen.

// Den Browser bitten, die lokalen Daten (Cache und Warteschlangen) nicht von selbst zu löschen.
try{ navigator.storage && navigator.storage.persist && navigator.storage.persist(); }catch(e){}

/* ---------- login ---------- */
// Bei einer E-Mail-Adresse ein normales Tastaturfeld statt der Zahlentastatur für das Passwort.
$("userIn").oninput = () => { $("pinIn").inputMode = $("userIn").value.includes("@") ? "text" : "numeric"; };
$("loginForm").onsubmit = async e => {
  e.preventDefault();
  const uname = $("userIn").value.trim().toLowerCase().replace(/\s+/g,"");
  const pin = $("pinIn").value.trim();
  if (!uname || !pin) return;
  $("loginBtn").disabled = true; $("loginError").hidden = true;
  // F43: Einzelpersonen melden sich mit E-Mail-Adresse und Passwort an (steht ein @ im Feld, wird sie unverändert benutzt).
  const { data, error } = await sb.auth.signInWithPassword({ email: uname.includes("@") ? uname : uname + "@" + CFG.emailDomain, password: pin });
  $("loginBtn").disabled = false;
  if (error) {
    $("loginError").textContent = navigator.onLine
      ? "Benutzername oder PIN (bzw. E-Mail oder Passwort) stimmt nicht. Probier es nochmal."
      : "Zum Anmelden brauchst du Internet.";
    $("loginError").hidden = false; return;
  }
  $("pinIn").value = "";
  await startFor(data.user.id);
};
$("logoutBtn").onclick = async () => {
  await flush();
  if (pendingCount() && !confirmLogoutPending) {
    confirmLogoutPending = true;
    $("profileSync").textContent = "Achtung: Es sind noch Ergebnisse nicht gespeichert, weil kein Internet da ist. Nochmal auf „Abmelden“ tippen, um sie zu verwerfen.";
    return;
  }
  confirmLogoutPending = false;
  try { await sb.auth.signOut({ scope: "local" }); } catch(e) {}
  LS.purgeUsers(null);   // F24: nichts von den Kindern bleibt auf dem Gerät (Queues, Cache, Einstellungen)
  user = null; vocab = []; decks = []; deckId = null; progress = {}; queue = {}; unitsOff = new Set(); unitsFor = null; dueDir = "mixed"; access = {};
  days = {}; dayQueue = {}; deckDays = {}; deckDayQueue = {}; badges = {}; badgeQueue = {}; rewardsFresh = false;
  look = { ...LOOK_DEFAULT }; lookDirty = false; applyLook();
  $("hello").textContent = "Vokabelheft"; $("subline").textContent = "Vokabeln üben, Wort für Wort"; $("sync").hidden = true;
  show("login");
};
let confirmLogoutPending = false;

/* ---------- loading data ---------- */
async function startFor(uid){
  $("view-loading").innerHTML = '<p class="muted">Lade deine Vokabeln …</p>';
  show("loading");
  const k = "u." + uid + ".";
  user = LS.get(k + "profile", null) || { id: uid, display_name: "", username: "", role: "kid" };
  LS.purgeUsers(uid);   // F24: Reste anderer Personen (z. B. von vor dem Löschen beim Abmelden) entfernen
  LS.del("vocab");   // geräteweiter Cache aus der Zeit vor den Vokabelsets
  LS.del(k + "mode");   // Schreiben/Karteikarten gibt es nicht mehr, die Richtung bestimmt die Antwortform
  vocab = LS.get(k + "vocab", []);
  decks = LS.get(k + "decks", []);
  deckId = LS.get(k + "deck", null); unitsFor = null;
  dueDir = LS.get(k + "duedir", "mixed"); if (!DUE_DIRS.includes(dueDir)) dueDir = "mixed";
  progress = LS.get(k + "progress", {});
  queue = LS.get(k + "queue", {});
  if (upgradeMap(progress) | upgradeMap(queue)) { LS.set(k + "progress", progress); LS.set(k + "queue", queue); }
  access = LS.get(k + "access", {});
  keepVisibleDecks();   // auch offline: gespeicherte Zuweisung gilt (ältere Caches enthielten bei Admins alle Sets)
  days = LS.get(k + "days", {}); dayQueue = LS.get(k + "dayqueue", {});
  deckDays = LS.get(k + "deckdays", {}); deckDayQueue = LS.get(k + "deckdayqueue", {});
  badges = LS.get(k + "badges", {}); badgeQueue = LS.get(k + "badgequeue", {});
  look = { ...LOOK_DEFAULT, ...(LS.get(k + "look", null) || {}) }; lookDirty = !!LS.get(k + "lookdirty", false);
  upgradeRewards(k);
  if (vocab.length) afterLoad();
  const online = await refreshFromServer();
  // Eltern ohne Vokabeln (neues Konto, leeres Set) landen auf der Startseite mit dem Weg zur Verwaltung (F75).
  if (!vocab.length && !(online && isParentRole(user.role))) {
    $("view-loading").innerHTML = online
      ? '<p class="muted">Dir ist noch kein Vokabelset zugewiesen. Frag deine Eltern.</p>'
      : '<p class="muted">Die Vokabeln konnten nicht geladen werden. Beim ersten Mal braucht die App Internet.</p>';
    $("view-loading").insertAdjacentHTML("beforeend", '<button class="btn ghost" id="loadingLogout">Abmelden</button>');
    $("loadingLogout").onclick = () => $("logoutBtn").onclick();
    show("loading"); return;
  }
  if (online) checkBadges();   // nachträglich verdiente Abzeichen (z. B. nach der Umstellung)
  afterLoad();
  flush();
}
function afterLoad(){
  applyLook();   // Farbe, Avatar und Titel (F31); setzt auch die Begrüßung
  ensureDeck();
  updateSync();
  checkMigration();
  if ($("view-practice").hidden && $("view-session").hidden && $("view-result").hidden && $("view-list").hidden && $("view-profile").hidden) show("practice");
  else if (!$("view-practice").hidden) renderHome();
  maybeShowHelp();   // F38: Erklärung der Belohnungen einmalig zeigen
}

$("emptyLogout").onclick = () => $("logoutBtn").onclick();
$("refreshBtn").onclick = async () => {
  $("refreshBtn").disabled = true; $("refreshBtn").textContent = "Lade …";
  await flush();
  const ok = await refreshFromServer();
  if (ok) ensureDeck();
  $("refreshBtn").disabled = false; $("refreshBtn").textContent = "Neue Vokabeln laden";
  $("profileSync").textContent = ok ? "Aktuell: " + vocab.length + " Vokabeln in " + decks.length + (decks.length === 1 ? " Set." : " Sets.") : "Gerade kein Internet. Probier es später nochmal.";
  applyLook();
};

/* ---------- boot ---------- */
(async () => {
  if (!CFG.supabaseUrl || CFG.supabaseUrl.includes("DEIN-PROJEKT")) {
    show("loading");
    $("view-loading").innerHTML = '<p class="muted">Die App ist noch nicht eingerichtet: In <code>config.js</code> fehlen die Supabase-Daten.</p>';
    return;
  }
  const { data } = await sb.auth.getSession();
  if (data && data.session) await startFor(data.session.user.id);
  else show("login");
})();
if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});
