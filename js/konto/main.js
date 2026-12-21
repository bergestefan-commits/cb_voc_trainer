// Vokabelheft – Konto (konto.html, F78): Passwort vergessen, Anmelde-Link (Magic-Link), neues Passwort setzen, Passwort ändern.
// Für Eltern und Einzelkonten. Kinder haben keine echte E-Mail-Adresse (PIN setzen die Eltern, F43).
// Braucht vorher: lib/supabase.js, config.js, js/shared/store.js, dates.js, rules.js.

const VIEWS_KONTO = ["loading", "request", "magic", "newpw", "expired", "kid", "account"];
const linkState = authLinkState(location.hash);   // vor allem anderen lesen: Supabase räumt den Adressteil auf
const targetUrl = () => new URL("konto.html", location.href).href;   // muss in Supabase unter "Redirect URLs" stehen
let recoveringKonto = linkState.kind === "recovery";
let signedKonto = false;

function show(...which){
  for (const v of VIEWS_KONTO) $("view-" + v).hidden = !which.includes(v);
  $("logoutBtn").hidden = !signedKonto;
}
function say(el, ok, text){ el.className = "feedback " + (ok ? "ok" : "no"); el.textContent = text; el.hidden = false; }
// Mails nicht zu schnell hintereinander: kurze Sperre am Knopf (das Limit selbst setzt Supabase)
function cooldown(btn, secs = 30){
  const label = btn.textContent; let left = secs; btn.disabled = true;
  const t = setInterval(() => { left--; if (left <= 0) { clearInterval(t); btn.disabled = false; btn.textContent = label; } else btn.textContent = label + " (" + left + ")"; }, 1000);
}
const mailError = e => /rate|seconds|too many|limit/i.test((e && e.message) || "")
  ? "Bitte warte kurz, bevor du es noch einmal versuchst."
  : "Das hat nicht geklappt. Versuch es später noch einmal.";
const SAME_ANSWER = "Wenn es zu dieser Adresse ein Konto gibt, ist eine E-Mail unterwegs. Schau auch im Spam-Ordner nach.";

/* ---------- Link anfordern ---------- */
function mailForm(formId, inputId, msgId, btnId, send){
  $(formId).onsubmit = async e => {
    e.preventDefault();
    const mail = $(inputId).value.trim().toLowerCase(), msg = $(msgId);
    if (!emailOk(mail)) return say(msg, false, "Bitte gib eine gültige E-Mail-Adresse an.");
    if (isKidAddress(mail, CFG.emailDomain)) return say(msg, false, "Kinder haben keine E-Mail-Adresse. Wer die PIN vergessen hat, fragt die Eltern.");
    $(btnId).disabled = true;
    const { error } = await send(mail);
    if (error) { $(btnId).disabled = false; return say(msg, false, mailError(error)); }
    say(msg, true, SAME_ANSWER);   // immer dieselbe Antwort, egal ob es das Konto gibt
    cooldown($(btnId));
  };
}
mailForm("resetForm", "resetMail", "resetMsg", "resetGo", mail => sb.auth.resetPasswordForEmail(mail, { redirectTo: targetUrl() }));
// shouldCreateUser:false: ein Anmelde-Link legt nie ein neues Konto an (Registrierung nur mit Einladungscode, F43)
mailForm("magicForm", "magicMail", "magicMsg", "magicGo", mail => sb.auth.signInWithOtp({ email: mail, options: { shouldCreateUser: false, emailRedirectTo: targetUrl() } }));
$("expiredBack").onclick = () => show("request", "magic");

/* ---------- Passwort setzen und ändern ---------- */
function pwForm(formId, inputId, msgId, btnId, done){
  $(formId).onsubmit = async e => {
    e.preventDefault();
    const pw = $(inputId).value, msg = $(msgId);
    if (!passwordOk(pw)) return say(msg, false, "Das Passwort braucht mindestens " + PASSWORD_MIN + " Zeichen.");
    $(btnId).disabled = true;
    const { error } = await sb.auth.updateUser({ password: pw });
    $(btnId).disabled = false;
    if (error) {
      const same = /different|same/i.test(error.message || "");
      return say(msg, false, same ? "Das ist schon dein Passwort. Wähle ein anderes."
        : "Das Passwort konnte nicht gespeichert werden. Der Link ist vielleicht abgelaufen: Fordere einen neuen an.");
    }
    $(inputId).value = ""; done();
  };
}
pwForm("newpwForm", "newPw", "newpwMsg", "newpwGo", () => { recoveringKonto = false; history.replaceState(null, "", location.pathname); showAccount("Dein neues Passwort ist gespeichert."); });
pwForm("changeForm", "changePw", "changeMsg", "changeGo", () => say($("changeMsg"), true, "Dein Passwort ist gespeichert."));

sb.auth.onAuthStateChange(ev => { if (ev === "PASSWORD_RECOVERY") { recoveringKonto = true; signedKonto = true; show("newpw"); } });

$("logoutBtn").onclick = async () => { await sb.auth.signOut({ scope: "local" }); signedKonto = false; $("who").textContent = "Vokabelheft"; history.replaceState(null, "", location.pathname); show("request", "magic"); };

async function showAccount(note){
  signedKonto = true;
  const { data } = await sb.auth.getUser();
  const u = data && data.user;
  if (u && isKidAddress(u.email, CFG.emailDomain)) { show("kid"); return; }
  const { data: p } = u ? await sb.from("profiles").select("display_name").eq("id", u.id).maybeSingle() : { data: null };
  $("who").textContent = "Angemeldet als " + ((p && p.display_name) || (u && u.email) || "");
  $("magicHint").hidden = linkState.kind !== "magiclink";
  show("account");
  if (note) say($("changeMsg"), true, note); else $("changeMsg").hidden = true;
}

/* ---------- Start ---------- */
(async () => {
  if (!CFG.supabaseUrl || CFG.supabaseUrl.includes("DEIN-PROJEKT")) { $("view-loading").innerHTML = "<h2>Noch nicht eingerichtet</h2><p class='muted'>In config.js fehlen die Supabase-Daten.</p>"; return; }
  if (linkState.kind === "error") { history.replaceState(null, "", location.pathname); show("expired"); return; }
  const { data } = await sb.auth.getSession();   // wertet auch den Link im Adressteil aus
  if (recoveringKonto) { show("newpw"); return; }
  if (linkState.kind === "magiclink") history.replaceState(null, "", location.pathname);
  if (data && data.session) await showAccount(); else show("request", "magic");
})();
