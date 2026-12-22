// Vokabelheft – Registrierung (registrieren.html): Eltern und Einzelpersonen legen mit einem Einladungscode ein Konto an.
// Die Prüfung des Codes und das Anlegen von Konto und Profil macht die Datenbank (Trigger handle_new_user),
// diese Seite zeigt nur freundliche Meldungen. Braucht vorher: lib/supabase.js, config.js, js/shared/store.js, dates.js, rules.js.

const CODE_TEXT = {
  family: "Der Code ist gültig. Du legst ein neues Familienkonto an.",
  single: "Der Code ist gültig. Du legst ein Konto für dich allein an.",
  parent: "Der Code ist gültig. Du trittst einem bestehenden Familienkonto als Elternteil bei."
};
let codeKind = null;   // Ergebnis der letzten Prüfung (null = ungültig oder noch nicht geprüft)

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

$("regForm").onsubmit = async e => {
  e.preventDefault(); formError("");
  const name = $("nameIn").value.trim(), mail = $("mailIn").value.trim().toLowerCase(), pw = $("pwIn").value;
  if (!name) return formError("Bitte gib deinen Namen an.");
  if (!emailOk(mail) || mail.endsWith(".local")) return formError("Bitte gib eine echte E-Mail-Adresse an.");
  if (!passwordOk(pw)) return formError("Das Passwort braucht mindestens " + PASSWORD_MIN + " Zeichen.");
  if (!$("consentIn").checked) return formError("Bitte bestätige den Haken zu den Datenschutzerklärung.");
  await checkCode();
  if (!codeKind) return formError("Der Einladungscode ist ungültig oder abgelaufen.");
  $("regBtn").disabled = true;
  const { data, error } = await sb.auth.signUp({
    email: mail, password: pw,
    options: { emailRedirectTo: new URL("admin.html", location.href).href,
      data: { invite_code: normalizeInviteCode($("codeIn").value), display_name: name, consent: "true", consent_version: PRIVACY_VERSION } }
  });
  $("regBtn").disabled = false;
  if (error) {
    const m = String(error.message || "");
    if (!navigator.onLine) return formError("Zum Registrieren brauchst du Internet.");
    if (/already|registered/i.test(m)) return formError("Zu dieser E-Mail-Adresse gibt es schon ein Konto. Melde dich in der Verwaltung an oder setze dein Passwort zurück.");
    if (/password/i.test(m)) return formError("Das Passwort ist zu schwach. Nimm mindestens " + PASSWORD_MIN + " Zeichen.");
    if (/rate|too many|seconds/i.test(m)) return formError("Zu viele Versuche. Warte kurz und probier es dann nochmal.");
    if (/database error|saving new user/i.test(m)) return formError("Die Registrierung hat nicht geklappt. Prüfe den Einladungscode, er gilt vielleicht nicht mehr.");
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
})();
