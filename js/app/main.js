// Vokabelheft – Start der App: Anmelden, Abmelden, Laden für ein Kind, Start beim Öffnen.
// Wird als letzte Datei geladen.

// Den Browser bitten, die lokalen Daten (Cache und Warteschlangen) nicht von selbst zu löschen.
try{ navigator.storage && navigator.storage.persist && navigator.storage.persist(); }catch(e){}

/* ---------- login ---------- */
// F48: Link zur Startseite nur im Browser, nie in der installierten App auf dem Startbildschirm.
try { if (window.navigator.standalone || matchMedia("(display-mode: standalone)").matches) $("newHere").hidden = true; } catch (e) {}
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
/* ---------- Abmelden (Dialog über "gespeichert" oben) ---------- */
// Ein versehentlicher Tipp meldet nie sofort ab: erst fragt der Dialog. Sind noch Ergebnisse nicht hochgeladen (kein Internet),
// steht das im Dialog und der Knopf heißt "Trotzdem abmelden". Beim Abmelden wird alles Lokale gelöscht (F24).
let logoutWarned = false;
function logoutTexts(){
  const n = pendingCount();
  $("logoutText").textContent = n
    ? "Achtung: " + (n === 1 ? "Ein Ergebnis ist" : n + " Ergebnisse sind") + " noch nicht gespeichert, weil gerade kein Internet da ist. Wenn du dich jetzt abmeldest, " + (n === 1 ? "geht es" : "gehen sie") + " verloren."
    : "Dein Lernstand ist gespeichert. Beim Abmelden werden deine Daten von diesem Gerät gelöscht, bei uns bleibt alles.";
  $("logoutGo").textContent = n ? "Trotzdem abmelden" : "Abmelden";
  logoutWarned = n > 0;
}
async function openLogout(){
  logoutTexts();
  $("logoutBox").hidden = false; document.body.classList.add("noScroll");
  $("logoutCancel").focus({ preventScroll: true });
  await flush();      // noch Wartendes versuchen hochzuladen, dann Text neu
  if (!$("logoutBox").hidden) logoutTexts();
}
function closeLogout(){ $("logoutBox").hidden = true; document.body.classList.remove("noScroll"); }
$("sync").onclick = openLogout;
$("logoutCancel").onclick = closeLogout;
$("logoutBox").addEventListener("click", e => { if (e.target === $("logoutBox")) closeLogout(); });
document.addEventListener("keydown", e => { if (e.key === "Escape" && !$("logoutBox").hidden) closeLogout(); });
$("logoutGo").onclick = async () => {
  await flush();
  // Hat sich der Stand verschlechtert, seit der Dialog offen ist: erst warnen, dann noch einmal bestätigen lassen.
  if (pendingCount() && !logoutWarned) { logoutTexts(); return; }
  closeLogout();
  try { await sb.auth.signOut({ scope: "local" }); } catch(e) {}
  LS.purgeUsers(null);   // F24: nichts von den Kindern bleibt auf dem Gerät (Queues, Cache, Einstellungen)
  user = null; vocab = []; decks = []; deckId = null; progress = {}; queue = {}; unitsOff = new Set(); unitsFor = null; unitMeta = []; sentenceBank = {}; stories = []; glossAll = {}; glossMemo = null; dueDir = "mixed"; access = {};
  days = {}; dayQueue = {}; deckDays = {}; deckDayQueue = {}; badges = {}; badgeQueue = {}; pathData = null; pathQueue = {}; answerLog = []; logOn = false; rewardsFresh = false;
  look = { ...LOOK_DEFAULT }; lookDirty = false; applyLook();
  $("hello").textContent = "Vokabelheft"; $("subline").textContent = "Vokabeln üben, Wort für Wort"; $("sync").hidden = true;
  show("login");
};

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
  access = LS.get(k + "access", {}); unitMeta = LS.get(k + "unitmeta", []); sentenceBank = LS.get(k + "sentences", {}); stories = LS.get(k + "stories", []); glossAll = LS.get(k + "gloss", {}); glossMemo = null; pathData = LS.get(k + "path", null); pathQueue = LS.get(k + "pathq", {});
  keepVisibleDecks();   // auch offline: gespeicherte Zuweisung gilt (ältere Caches enthielten bei Admins alle Sets)
  days = LS.get(k + "days", {}); dayQueue = LS.get(k + "dayqueue", {});
  deckDays = LS.get(k + "deckdays", {}); deckDayQueue = LS.get(k + "deckdayqueue", {});
  badges = LS.get(k + "badges", {}); badgeQueue = LS.get(k + "badgequeue", {});
  answerLog = LS.get(k + "anslog", []); if (!Array.isArray(answerLog)) answerLog = []; logOn = LS.get(k + "logon", false) === true;   // F146a
  { const m = LS.get(k + "minutes", null); dailyMinutes = timeBudgetOk(m) ? m : null; }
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
    $("loadingLogout").onclick = openLogout;
    show("loading"); return;
  }
  if (online) checkBadges();   // nachträglich verdiente Abzeichen (z. B. nach der Umstellung)
  afterLoad();
  flush();
}
// Aus der oberen Leiste der Verwaltung (#practice, #list, #profile) direkt in den passenden Reiter springen.
function startView(){
  const h = (location.hash || "").slice(1);
  try { if (h) history.replaceState(null, "", location.pathname + location.search); } catch (_e) {}
  return ["practice", "list", "profile"].includes(h) ? h : "practice";
}
function afterLoad(){
  applyLook();   // Farbe, Avatar und Titel (F31); setzt auch die Begrüßung
  ensureDeck();
  updateSync();
  checkMigration();
  if ($("view-practice").hidden && $("view-session").hidden && $("view-result").hidden && $("view-list").hidden && $("view-profile").hidden) show(startView());
  else if (!$("view-practice").hidden) renderHome();
  maybeShowHelp();   // F38: Erklärung der Belohnungen einmalig zeigen
}

$("emptyLogout").onclick = openLogout;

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
