// Vokabelheft – Registrierung (registrieren.html): Eltern und Einzelpersonen legen ein Konto an, mit Einladungscode oder,
// wenn der Betreiber die offene Registrierung eingeschaltet hat (F46b), auch ohne.
// Die Prüfung des Codes und das Anlegen von Konto und Profil macht die Datenbank (Trigger handle_new_user),
// diese Seite zeigt nur freundliche Meldungen. Braucht vorher: lib/supabase.js, config.js, js/shared/store.js, dates.js, rules.js.

const CODE_TEXT = {
  family: "Der Code ist gültig. Du legst ein neues Familienkonto an.",
  single: "Der Code ist gültig. Du legst ein Konto für dich allein an.",
  parent: "Der Code ist gültig. Du trittst einem bestehenden Familienkonto als Elternteil bei."
};
let codeKind = null;   // Ergebnis der letzten Prüfung (null = ungültig oder noch nicht geprüft)
let signupOpen = false;   // F46b: offene Registrierung eingeschaltet
let modeReady = Promise.resolve();

const SIGNUP_TEXT = {
  closed: "Zum Registrieren brauchst du gerade einen Einladungscode.",
  full: "Heute sind leider keine neuen Anmeldungen mehr möglich, versuch es morgen wieder.",
  domain: "Mit Wegwerf-Adressen geht das leider nicht. Bitte nimm deine eigene E-Mail-Adresse."
};
const withoutCode = () => signupOpen && !$("codeIn").value.trim();
function paintMode(){
  $("introCode").hidden = signupOpen; $("introOpen").hidden = !signupOpen;
  $("codeIn").required = !signupOpen;
  $("codeLabel").textContent = signupOpen ? "Einladungscode (wenn du einen hast)" : "Einladungscode";
  $("typeField").hidden = !withoutCode();
}
async function loadMode(){
  const { data, error } = await sb.rpc("signup_mode");
  signupOpen = !error && !!(data && data.open);   // ohne Migration oder offline: wie bisher nur mit Code
  paintMode();
}

function showView(which){
  for (const id of ["form", "mail", "done"]) $("view-" + id).hidden = id !== which;
}
function formError(text){ const e = $("regError"); e.textContent = text || ""; e.hidden = !text; }

async function checkCode(){
  const raw = $("codeIn").value;
  codeKind = null;
  if (!raw.trim()) { $("codeMsg").textContent = ""; return; }
  const code = normalizeInviteCode(raw);
  if (!inviteCodeFormat(code)) { $("codeMsg").textContent = "Das sieht noch nicht wie ein Code aus. Er hat die Form VOKA-XXXX-XXXX."; return; }
  $("codeIn").value = code;
  const { data, error } = await sb.rpc("check_invite", { p_code: code });
  if (error) { $("codeMsg").textContent = navigator.onLine ? "Der Code konnte gerade nicht geprüft werden. Versuch es gleich noch einmal." : "Zum Registrieren brauchst du Internet."; return; }
  codeKind = data || null;
  $("codeMsg").textContent = codeKind ? CODE_TEXT[codeKind] : "Der Code ist ungültig oder abgelaufen. Frag bitte nach einem neuen.";
}
$("codeIn").onchange = checkCode;
$("codeIn").oninput = paintMode;

$("regForm").onsubmit = async e => {
  e.preventDefault(); formError("");
  const name = $("nameIn").value.trim(), mail = $("mailIn").value.trim().toLowerCase(), pw = $("pwIn").value;
  if (!name) return formError("Bitte gib deinen Namen an.");
  if (!emailOk(mail) || mail.endsWith(".local")) return formError("Bitte gib eine echte E-Mail-Adresse an.");
  if (!passwordOk(pw)) return formError("Das Passwort braucht mindestens " + PASSWORD_MIN + " Zeichen.");
  if (!$("consentIn").checked) return formError("Bitte bestätige den Haken zur Datenschutzerklärung.");
  await modeReady;
  // Honigtopf-Feld: Menschen sehen es nicht. Ist es ausgefüllt, war es ein Programm; es bekommt nichts angelegt.
  if ($("extraIn").value) { $("mailTo").textContent = mail; showView("mail"); return; }
  const open = withoutCode();
  if (open) {
    const chk = await sb.rpc("signup_check", { p_email: mail });
    if (!chk.error && SIGNUP_TEXT[chk.data]) return formError(SIGNUP_TEXT[chk.data]);
  } else {
    await checkCode();
    if (!codeKind) return formError("Der Einladungscode ist ungültig oder abgelaufen.");
  }
  const meta = { display_name: name, consent: "true", consent_version: PRIVACY_VERSION };
  if (open) meta.account_type = document.querySelector('input[name="accountType"]:checked').value;
  else meta.invite_code = normalizeInviteCode($("codeIn").value);
  $("regBtn").disabled = true;
  const { data, error } = await sb.auth.signUp({
    email: mail, password: pw,
    options: { emailRedirectTo: new URL("admin.html", location.href).href, data: meta }
  });
  $("regBtn").disabled = false;
  if (error) {
    const m = String(error.message || "");
    if (!navigator.onLine) return formError("Zum Registrieren brauchst du Internet.");
    if (/already|registered/i.test(m)) return formError("Zu dieser E-Mail-Adresse gibt es schon ein Konto. Melde dich in der Verwaltung an oder setze dein Passwort zurück.");
    if (/password/i.test(m)) return formError("Das Passwort ist zu schwach. Nimm mindestens " + PASSWORD_MIN + " Zeichen.");
    if (/rate|too many|seconds/i.test(m)) return formError("Zu viele Versuche. Warte kurz und probier es dann nochmal.");
    if (/database error|saving new user/i.test(m)) return formError(open ? "Die Registrierung hat nicht geklappt. Versuch es später noch einmal." : "Die Registrierung hat nicht geklappt. Prüfe den Einladungscode, er gilt vielleicht nicht mehr.");
    return formError("Die Registrierung hat nicht geklappt. Versuch es später noch einmal.");
  }
  // Mit E-Mail-Bestätigung gibt es noch keine Sitzung; ohne (nur lokal zum Testen) ist man gleich angemeldet.
  if (data && data.session) { showView("done"); return; }
  $("mailTo").textContent = mail; showView("mail");
};

// Link aus der Einladung: registrieren.html?code=VOKA-…
(() => {
  if (!CFG.supabaseUrl || CFG.supabaseUrl.includes("DEIN-PROJEKT")) { $("view-form").innerHTML = "<h2>Noch nicht eingerichtet</h2><p class='muted'>In config.js fehlen die Supabase-Daten.</p>"; return; }
  const c = new URLSearchParams(location.search).get("code");
  if (c) { $("codeIn").value = c; checkCode(); }
  modeReady = loadMode();
})();
