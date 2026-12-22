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

// Navigation: auf dem Handy eine feste Leiste unten, am Rechner eine Leiste unter dem Kopf. pageId = id aus PARENT_NAV (rules.js).
function renderParentNav(profile, pageId){
  const old = document.getElementById("mainNav"); if (old) old.remove();
  const items = navItemsFor(profile);
  if (!items.length) return;
  const nav = document.createElement("nav");
  nav.id = "mainNav"; nav.className = "mainNav"; nav.setAttribute("aria-label", "Bereiche");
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
  // Betreiber-Link nur für den Betreiber (steht im Kopf der Seite)
  for (const el of document.querySelectorAll(".operator-only")) el.hidden = !profile.is_operator;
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
    '<p class="note"><a href="konto.html">Passwort vergessen?</a> · <a href="konto.html">Ohne Passwort anmelden</a> · Noch kein Konto? <a href="registrieren.html">Mit Einladungscode registrieren</a></p>' +
    '</section>' +
    '<section id="view-denied" class="sheet" hidden><h2>Kein Zugriff</h2><p class="muted">Dieses Konto ist kein Elternkonto. Die Verwaltung ist nur für Eltern.</p></section>');
}

async function parentEnter(uid){
  const { data, error } = await sb.from("profiles").select("id,username,display_name,role,account_id,is_operator").eq("id", uid).single();
  if (error || !data || !isParentRole(data.role)) { parentShow("denied"); return; }
  $("who").textContent = "Angemeldet als " + data.display_name;
  parentShow("admin");
  renderParentNav(data, parentOpts.page);
  await parentOpts.onReady(data);
}

// opts = { page: id aus PARENT_NAV, onReady: async profile => … }
async function parentBoot(opts){
  parentOpts = opts;
  parentInject();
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
    $("who").textContent = "Vokabelheft"; const nav = document.getElementById("mainNav"); if (nav) nav.remove();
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
