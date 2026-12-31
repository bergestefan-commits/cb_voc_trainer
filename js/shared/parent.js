// Vokabelheft – gemeinsame Hülle der Eltern-Seiten (F69): Anmeldung, Zugriffsprüfung, Abmelden und die Navigation.
// Verwendet von admin.html (Lernende), sets.html, vokabeln.html, ranglisten.html; konto.html und betreiber.html
// rufen nur renderParentNav() auf. Klassisches Skript, braucht store.js, rules.js (navItemsFor) und eine <header> auf der Seite.
// Die Seite hat: #adminArea (der Inhalt, anfangs hidden), #who, #logoutBtn im Kopf. Anmeldung und "Kein Zugriff" setzt dieses Skript ein.

let parentOpts = null;

function parentShow(which){
  $("view-login").hidden = which !== "login";
  $("view-denied").hidden = which !== "denied";
  $("adminArea").hidden = which !== "admin";
  $("logoutBtn").hidden = which === "login";
}

// Obere Leiste wie in der Lern-App (Üben, Wörter, Ich, Verwaltung): führt aus Verwaltung und Betreiber zurück in die App. Die Leiste der
// Verwaltung (PARENT_NAV) bzw. der Betreiber-Seiten (OPERATOR_NAV) bleibt darunter als zweite Ebene. "Verwaltung" ist hier der aktive Punkt.
const APP_NAV_ITEMS = [
  { id: "practice", label: "Üben", href: "./#practice", svg: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="4.5"/><circle cx="12" cy="12" r=".8" fill="currentColor"/>' },
  { id: "list", label: "Wörter", href: "./#list", svg: '<path d="M8 6h12M8 12h12M8 18h12"/><circle cx="4" cy="6" r=".8" fill="currentColor"/><circle cx="4" cy="12" r=".8" fill="currentColor"/><circle cx="4" cy="18" r=".8" fill="currentColor"/>' },
  { id: "profile", label: "Ich", href: "./#profile", svg: '<circle cx="12" cy="8" r="4"/><path d="M4 20c1.2-4 4.2-6 8-6s6.8 2 8 6"/>' },
  { id: "admin", label: "Verwaltung", href: "admin.html", svg: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>' },
];
// F152: "Betreiber" steht auf dieser Ebene, nur für Konten mit Betreiber-Rolle (nicht mehr in der zweiten Leiste).
const APP_NAV_OPERATOR = { id: "betreiber", label: "Betreiber", href: "betreiber.html", svg: '<path d="M4 20V8l8-4 8 4v12"/><path d="M9 20v-5h6v5"/><path d="M9 10h.01M15 10h.01"/>' };
function renderAppNav(profile, activeId){
  const old = document.getElementById("appNav"); if (old) old.remove();
  const nav = document.createElement("nav");
  nav.id = "appNav"; nav.className = "appNav"; nav.setAttribute("aria-label", "App");
  for (const it of (profile && profile.is_operator ? APP_NAV_ITEMS.concat([APP_NAV_OPERATOR]) : APP_NAV_ITEMS)) {
    const a = document.createElement("a"); a.href = it.href; a.id = "appnav-" + it.id;
    a.innerHTML = '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + it.svg + "</svg>";
    const tx = document.createElement("span"); tx.textContent = it.label; a.append(tx);
    if (it.id === (activeId || "admin")) a.setAttribute("aria-current", "page");
    nav.append(a);
  }
  document.querySelector("header").insertAdjacentElement("afterend", nav);
}

// Navigation: auf dem Handy eine feste Leiste unten, am Rechner eine Leiste unter dem Kopf. pageId = id aus PARENT_NAV (rules.js).
function renderParentNav(profile, pageId){
  const old = document.getElementById("mainNav"); if (old) old.remove();
  const items = navItemsFor(profile);
  if (!items.length) return;
  const nav = document.createElement("nav");
  nav.id = "mainNav"; nav.className = "mainNav"; nav.style.setProperty("--cols", items.length); nav.setAttribute("aria-label", "Bereiche");
  for (const it of items) {
    const a = document.createElement("a");
    a.href = it.href; a.id = "nav-" + it.id;
    const ic = document.createElement("span"); ic.className = "navIcon"; ic.setAttribute("aria-hidden", "true"); ic.textContent = it.icon;
    const tx = document.createElement("span"); tx.textContent = it.label;
    a.append(ic, tx);
    if (it.id === pageId) a.setAttribute("aria-current", "page");
    nav.append(a);
  }
  const header = document.querySelector("header");
  header.insertAdjacentElement("afterend", nav);
  document.body.classList.add("hasNav");
  renderAppNav(profile, "admin");
  // Betreiber-Link nur für den Betreiber (steht im Kopf der Seite)
  for (const el of document.querySelectorAll(".operator-only")) el.hidden = !profile.is_operator;
  paintFeatures(profile);
}

// F47/F46a: Elemente mit data-feature="<Schlüssel>". Betreiber und freigegebene Konten sehen sie immer, sonst entscheidet der Tarif
// (featureState in rules.js): in der Beta verborgen, sonst sichtbar mit Hinweis und gesperrt, wenn nichts übrig ist.
// Ohne migration-tarife.sql gelten nur die Freigaben (my_features), ohne migration-betreiber.sql bleibt alles für Eltern verborgen.
let featureProfile = null;
async function paintFeatures(profile = featureProfile){
  featureProfile = profile;
  const els = [...document.querySelectorAll("[data-feature]")];
  if (!els.length || !profile) return;
  let info = { effective_plan: "beta", limits: {}, used: {}, granted: [] };
  if (!profile.is_operator) {
    try {
      const r = await sb.rpc("my_plan");
      if (!r.error && r.data) info = r.data;
      else { const f = await sb.rpc("my_features"); if (!f.error && Array.isArray(f.data)) info.granted = f.data; }
    } catch (_e) { /* ohne Freigaben */ }
  }
  for (const el of els) {
    const st = featureState(info, el.dataset.feature, profile.is_operator);
    el.hidden = !st.show;
    if (el.tagName === "P") continue;   // reine Erklärtexte brauchen keinen Zusatz
    for (const c of el.matches("button,input") ? [el] : el.querySelectorAll("button,input")) {
      c.disabled = !st.ok;
      const lab = c.id && document.querySelector('label.btn[for="' + c.id + '"]'); if (lab) lab.classList.toggle("off", !st.ok);
    }
    let note = el.nextElementSibling;
    if (!note || !note.classList.contains("planNote")) { note = document.createElement("span"); note.className = "note planNote"; el.after(note); }
    note.textContent = st.note; note.hidden = !st.show || !st.note;
  }
}

// Navigation der Betreiber-Seiten: Konten, Einladungen, Sets, System. Sie ersetzt auf diesen Seiten das Menü der Verwaltung
// (gleiche Leiste: unten am Handy, unter dem Kopf am Rechner). Zurück geht es über "Verwaltung" und "Zur App" im Kopf.
function renderOperatorNav(profile, pageId){
  const old = document.getElementById("mainNav"); if (old) old.remove();
  const items = operatorNavFor(profile);
  if (!items.length) return;
  const nav = document.createElement("nav");
  nav.id = "mainNav"; nav.className = "mainNav"; nav.style.setProperty("--cols", items.length); nav.setAttribute("aria-label", "Betreiber");
  for (const it of items) {
    const a = document.createElement("a"); a.href = it.href; a.id = "opnav-" + it.id;
    const ic = document.createElement("span"); ic.className = "navIcon"; ic.setAttribute("aria-hidden", "true"); ic.textContent = it.icon;
    const tx = document.createElement("span"); tx.textContent = it.label;
    a.append(ic, tx);
    if (it.id === pageId) a.setAttribute("aria-current", "page");
    nav.append(a);
  }
  document.querySelector("header").insertAdjacentElement("afterend", nav);
  document.body.classList.add("hasNav");
  renderAppNav(profile, "betreiber");
}

function parentInject(){
  if ($("view-login")) return;
  const area = $("adminArea");
  area.insertAdjacentHTML("beforebegin",
    '<section id="view-login" class="sheet" hidden>' +
    '<h2>Als Elternteil anmelden</h2>' +
    '<form id="loginForm" class="row">' +
    '<div class="field"><label class="label" for="userIn">Benutzername oder E-Mail</label><input class="textIn" id="userIn" autocomplete="username" autocapitalize="off" required></div>' +
    '<div class="field"><label class="label" for="pwIn">Passwort</label><input class="textIn" id="pwIn" type="password" autocomplete="current-password" required></div>' +
    '<button class="btn" type="submit" id="loginBtn">Anmelden</button></form>' +
    '<div class="feedback no" id="loginError" hidden></div>' +
    '<p class="note"><a href="konto.html">Passwort vergessen?</a> · <a href="konto.html">Ohne Passwort anmelden</a> · Noch kein Konto? <a href="registrieren.html">Registrieren</a></p>' +
    '</section>' +
    '<section id="view-denied" class="sheet" hidden><h2>Kein Zugriff</h2><p class="muted">Dieses Konto ist kein Elternkonto. Die Verwaltung ist nur für Eltern.</p></section>');
}

async function parentEnter(uid){
  const { data, error } = await sb.from("profiles").select("id,username,display_name,role,account_id,is_operator").eq("id", uid).single();
  if (error || !data || !isParentRole(data.role) || (parentOpts.operatorOnly && !data.is_operator)) {
    $("view-denied").querySelector("p").textContent = parentOpts.operatorOnly ? "Diese Seite ist nur für den Betreiber der App." : "Dieses Konto ist kein Elternkonto. Die Verwaltung ist nur für Eltern.";
    parentShow("denied"); return;
  }
  $("who").textContent = "Angemeldet als " + data.display_name;
  parentShow("admin");
  if (parentOpts.operatorPage) renderOperatorNav(data, parentOpts.operatorPage); else renderParentNav(data, parentOpts.page);
  await parentOpts.onReady(data);
}

// opts = { page: id aus PARENT_NAV, onReady: async profile => …, operatorPage?: id aus OPERATOR_NAV (Betreiber-Seiten), operatorOnly?: true }
async function parentBoot(opts){
  parentOpts = opts;
  parentInject();
  if (opts.operatorOnly) $("view-login").querySelector("h2").textContent = "Als Betreiber anmelden";
  $("loginForm").onsubmit = async e => {
    e.preventDefault();
    const u = $("userIn").value.trim().toLowerCase();
    $("loginBtn").disabled = true; $("loginError").hidden = true;
    const { data, error } = await sb.auth.signInWithPassword({ email: u.includes("@") ? u : u + "@" + CFG.emailDomain, password: $("pwIn").value });
    $("loginBtn").disabled = false;
    if (error) { $("loginError").textContent = "Anmeldung fehlgeschlagen. Benutzername oder Passwort prüfen."; $("loginError").hidden = false; return; }
    $("pwIn").value = ""; parentEnter(data.user.id);
  };
  $("logoutBtn").onclick = async () => {
    await sb.auth.signOut({ scope: "local" }); LS.purgeUsers(null);
    $("who").textContent = "Vokabelheft"; { const n = document.getElementById("mainNav"); if (n) n.remove(); }
    document.body.classList.remove("hasNav"); parentShow("login");
  };
  // Alte Links aus Mails (F43) zeigten hierher: Passwort-Zurücksetzen liegt seit F78 auf konto.html.
  if (/type=recovery|error_code=/.test(location.hash)) { location.replace("konto.html" + location.hash); return; }
  if (!CFG.supabaseUrl || CFG.supabaseUrl.includes("DEIN-PROJEKT")) {
    parentShow("denied"); $("view-denied").innerHTML = "<h2>Noch nicht eingerichtet</h2><p class='muted'>In config.js fehlen die Supabase-Daten.</p>"; return;
  }
  const { data } = await sb.auth.getSession();
  if (data && data.session) parentEnter(data.session.user.id); else parentShow("login");
}

/* ---------- Tabellen als Karten am Handy (F69b) ---------- */
// Tabellen mit class="rt" werden unter 720 px zu Karten (style.css). Jede Zelle trägt dafür ihre Spaltenüberschrift als data-label.
// Liegt in parent.js, damit Eltern- und Betreiber-Seiten es nutzen. Die Beschriftung läuft von selbst bei jeder Änderung des tbody, die Render-Funktionen müssen nichts davon wissen.
function labelCells(table){
  const heads = [...table.querySelectorAll("thead th")].map(th => th.textContent.trim());
  for (const tr of table.querySelectorAll("tbody tr")) {
    let col = 0;
    for (const td of tr.children) {
      const span = td.colSpan || 1;
      if (span === 1 && td.dataset.label !== (heads[col] || "")) td.dataset.label = heads[col] || "";
      col += span;
    }
  }
}
document.addEventListener("DOMContentLoaded", () => {
  for (const table of document.querySelectorAll("table.rt")) {
    const body = table.tBodies[0]; if (!body) continue;
    const run = () => labelCells(table);
    new MutationObserver(run).observe(body, { childList: true });
    new MutationObserver(run).observe(table.tHead, { childList: true, subtree: true, characterData: true });
    run();
  }
});

// Auch die Eltern- und Betreiberseiten laufen über den Service Worker: er fragt bei jedem Aufruf beim Server nach (cache: "no-cache").
// Sonst käme style.css bis zu 10 Minuten aus dem Browser-Cache von GitHub Pages, auch wenn das übrige schon neu ist.
if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});
