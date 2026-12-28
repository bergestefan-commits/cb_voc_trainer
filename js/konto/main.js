// Vokabelheft – Konto (konto.html, F78): Passwort vergessen, Anmelde-Link (Magic-Link), neues Passwort setzen, Passwort ändern.
// Für Eltern und Einzelkonten. Kinder haben keine echte E-Mail-Adresse (PIN setzen die Eltern, F43).
// Braucht vorher: lib/supabase.js, config.js, js/shared/store.js, dates.js, rules.js.

const VIEWS_KONTO = ["loading", "request", "magic", "newpw", "expired", "kid", "account", "delete", "deleted"];
const linkState = authLinkState(location.hash);   // vor allem anderen lesen: Supabase räumt den Adressteil auf
const targetUrl = () => new URL("konto.html", location.href).href;   // muss in Supabase unter "Redirect URLs" stehen
let recoveringKonto = linkState.kind === "recovery";
let signedKonto = false;

function show(...which){
  for (const v of VIEWS_KONTO) $("view-" + v).hidden = !which.includes(v);
  $("logoutBtn").hidden = !signedKonto;
  const nav = document.getElementById("mainNav"); if (nav) nav.hidden = !(which.includes("account") || which.includes("delete"));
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
// oldId = null: kein altes Passwort nötig (nach Mail-Link). Sonst wird es vor dem Ändern geprüft.
function pwForm(formId, oldId, inputId, input2Id, msgId, btnId, done){
  $(formId).onsubmit = async e => {
    e.preventDefault();
    const msg = $(msgId), pw = $(inputId).value, pw2 = $(input2Id).value;
    const needOld = !!oldId && !$(oldId).closest(".field").hidden, old = needOld ? $(oldId).value : "";
    const bad = passwordChangeCheck(old, pw, pw2, needOld);
    if (bad) return say(msg, false, {
      old_missing: "Bitte gib dein altes Passwort ein.",
      short: "Das Passwort braucht mindestens " + PASSWORD_MIN + " Zeichen.",
      mismatch: "Die beiden neuen Passwörter sind nicht gleich. Bitte tippe sie noch einmal.",
      same: "Das ist schon dein Passwort. Wähle ein anderes." }[bad]);
    $(btnId).disabled = true;
    if (needOld) {
      const { data } = await sb.auth.getUser();
      const mail = data && data.user && data.user.email;
      const { error: oe } = mail ? await sb.auth.signInWithPassword({ email: mail, password: old }) : { error: true };
      if (oe) { $(btnId).disabled = false; return say(msg, false, "Das alte Passwort stimmt nicht."); }
    }
    const { error } = await sb.auth.updateUser({ password: pw });
    $(btnId).disabled = false;
    if (error) {
      const same = /different|same/i.test(error.message || "");
      return say(msg, false, same ? "Das ist schon dein Passwort. Wähle ein anderes."
        : "Das Passwort konnte nicht gespeichert werden. Der Link ist vielleicht abgelaufen: Fordere einen neuen an.");
    }
    for (const id of [oldId, inputId, input2Id]) if (id) $(id).value = "";
    done();
  };
}
pwForm("newpwForm", null, "newPw", "newPw2", "newpwMsg", "newpwGo", () => { recoveringKonto = false; justRecovered = true; history.replaceState(null, "", location.pathname); showAccount("Dein neues Passwort ist gespeichert."); });
pwForm("changeForm", "oldPw", "changePw", "changePw2", "changeMsg", "changeGo", () => say($("changeMsg"), true, "Dein Passwort ist gespeichert."));

sb.auth.onAuthStateChange(ev => { if (ev === "PASSWORD_RECOVERY") { recoveringKonto = true; signedKonto = true; show("newpw"); } });

$("logoutBtn").onclick = async () => { await sb.auth.signOut({ scope: "local" }); signedKonto = false; $("who").textContent = "Vokabelheft"; history.replaceState(null, "", location.pathname); show("request", "magic"); };

let justRecovered = false;
async function showAccount(note){
  signedKonto = true;
  const { data } = await sb.auth.getUser();
  const u = data && data.user;
  const { data: p } = u ? await sb.from("profiles").select("id,display_name,role,account_id,is_operator").eq("id", u.id).maybeSingle() : { data: null };
  if (u && kidView(u.email, p, CFG.emailDomain)) { show("kid"); return; }   // nach der Rolle, nicht nach der Mail-Endung
  $("who").textContent = "Angemeldet als " + ((p && p.display_name) || (u && u.email) || "");
  $("magicHint").hidden = linkState.kind !== "magiclink";
  $("oldPwField").hidden = linkState.kind === "magiclink" || justRecovered;   // nach Mail-Link kein altes Passwort
  show("account");
  if (p) { renderParentNav(p, "konto"); loadFamily(p); }
  if (note) say($("changeMsg"), true, note); else $("changeMsg").hidden = true;
}

/* ---------- Familie (F69): Name, Konto-Code, Eltern einladen ---------- */
// Früher oben in der Verwaltung (Sets, Lernende). Ohne migration-sets-eigentuemer.sql (accounts.share_code fehlt) bleibt der Abschnitt aus.
let familyAcc = null;
async function loadFamily(p){
  if (!isParentRole(p.role)) return;
  const r = await sb.from("accounts").select("id,name,type,share_code").eq("id", p.account_id).maybeSingle();
  if (r.error || !r.data) return;
  familyAcc = r.data;
  if (!p.is_operator) loadPlan();   // der Betreiber hat keine Grenzen
  loadBilling().then(afterCheckout);
  $("familySection").hidden = false;
  $("familyName").value = familyAcc.name || ""; $("accountCode").textContent = familyAcc.share_code || "";
  $("inviteArea").hidden = familyAcc.type === "single";   // Einzelkonten haben keine weiteren Eltern (F43)
  loadInvites(p);
}
/* ---------- Mein Tarif (F46a) ---------- */
// Ohne migration-tarife.sql (my_plan fehlt) bleibt der Abschnitt aus.
async function loadPlan(){
  const r = await sb.rpc("my_plan");
  if (r.error || !r.data) return;
  const info = r.data, over = info.plan !== info.effective_plan;
  $("planName").textContent = planLabel(info.effective_plan);
  $("planUntil").textContent = !info.plan_until ? "" : over ? "(" + planLabel(info.plan) + " ist am " + new Date(info.plan_until).toLocaleDateString("de-DE") + " ausgelaufen)"
    : "(gültig bis " + new Date(info.plan_until).toLocaleDateString("de-DE") + ")";
  $("planList").innerHTML = planRows(info, familyAcc.type).map(x => "<li><span>" + esc(x.label) + "</span><b>" + esc(x.text) + "</b></li>").join("");
  $("planSection").hidden = false;
}

/* ---------- Abo (F49b) ---------- */
// Nur sichtbar, wenn my_billing().enabled (Betreiber immer, andere Konten erst nach dem Schalter auf betreiber-system.html).
// Bezahlt wird auf der Stripe-Seite; der Webhook schaltet den Tarif frei. Ohne migration-zahlung.sql bleibt der Abschnitt aus.
let billing = null, buyPlan = null;
const billingSay = (ok, text) => say($("billingMsg"), ok, text);
async function callBilling(fn, body){
  const { data, error } = await sb.functions.invoke(fn, { body: body || {} });
  if (error) {
    let msg = ""; try { msg = (await error.context.json()).error || ""; } catch (e) {}
    return { error: msg || "Das hat nicht geklappt. Versuch es später noch einmal." };
  }
  return data && data.error ? { error: data.error } : { data };
}
function paintBilling(){
  const b = billing, sub = b.subscription, active = sub && ["active", "trialing", "past_due"].includes(sub.status);
  $("billingTest").hidden = !b.test_only;
  const st = billingStatusText(sub);
  $("billingStatus").hidden = !st; $("billingStatus").textContent = st || "";
  $("buyArea").hidden = !!active; $("portalGo").hidden = !sub;
  const opts = purchaseOptions(b.prices);
  if (!buyPlan || !opts.some(o => o.plan === buyPlan)) buyPlan = opts.length ? opts[0].plan : null;   // Jahresplan vorausgewählt
  $("buyOptions").innerHTML = opts.map(o => '<li><label class="check"><input type="radio" name="buyPlan" value="' + esc(o.plan) + '"' + (o.plan === buyPlan ? " checked" : "") + '> ' + esc(o.label.replace(/^.*, /, "")) + ": <b>" + esc(o.text) + "</b>" +
    (o.saving ? ' <span class="muted">(du sparst ' + esc(centsText(o.saving).replace(",00 €", " €")) + " gegenüber monatlicher Zahlung)</span>" : "") + "</label></li>").join("");
  $("buyGo").disabled = !buyPlan;
  $("billingSection").hidden = false;
}
$("buyOptions").onchange = e => { if (e.target.name === "buyPlan") buyPlan = e.target.value; };
async function loadBilling(){
  const r = await sb.rpc("my_billing");
  if (r.error || !r.data || !r.data.enabled) { $("billingSection").hidden = true; return false; }
  billing = r.data; paintBilling(); return true;
}
$("buyGo").onclick = async () => {
  if (!buyPlan) return;
  $("buyGo").disabled = true; billingSay(true, "Einen Moment, du wirst zu Stripe weitergeleitet …");
  const r = await callBilling("bezahlen", { plan: buyPlan });
  if (r.error || !r.data.url) { $("buyGo").disabled = false; return billingSay(false, r.error || "Das hat nicht geklappt. Versuch es später noch einmal."); }
  location.href = r.data.url;
};
$("portalGo").onclick = async () => {
  $("portalGo").disabled = true;
  const r = await callBilling("portal");
  $("portalGo").disabled = false;
  if (r.error || !r.data.url) return billingSay(false, r.error || "Das hat nicht geklappt. Versuch es später noch einmal.");
  location.href = r.data.url;
};
// Zurück von Stripe: der Tarif kommt per Webhook, das kann ein paar Sekunden dauern
async function afterCheckout(){
  const k = new URLSearchParams(location.search).get("kauf");
  if (!k) return;
  history.replaceState(null, "", location.pathname);
  if (k === "abgebrochen") return billingSay(false, "Du hast nicht bezahlt. Es wurde nichts abgebucht.");
  billingSay(true, "Danke! Wir richten dein Abo gerade ein. Das dauert ein paar Sekunden.");
  for (let i = 0; i < 8; i++) {
    await new Promise(r => setTimeout(r, 3000));
    if (await loadBilling() && billing.subscription && billing.subscription.status !== "incomplete") {
      loadPlan();
      return billingSay(true, "Fertig, dein Abo ist eingerichtet.");
    }
  }
  billingSay(true, "Das dauert etwas länger. Lade die Seite in einer Minute neu.");
}

$("saveFamilyName").onclick = async () => {
  const name = $("familyName").value.trim(), msg = $("familyNameMsg");
  if (!name) { msg.textContent = "Bitte einen Namen eingeben."; return; }
  const { data, error } = await sb.rpc("rename_account", { p_name: name });
  if (error) { msg.textContent = (error.code === "42883" || error.code === "PGRST202") ? "Das geht erst nach dem Datenbank-Update (migration-familienname.sql)." : "Konnte nicht speichern: " + error.message; return; }
  $("familyName").value = data; msg.textContent = "Gespeichert: " + data;
};
$("copyCode").onclick = async () => {
  try { await navigator.clipboard.writeText($("accountCode").textContent); $("copyCode").textContent = "Kopiert"; }
  catch (e) { $("copyCode").textContent = "Markiere den Code und kopiere ihn"; }
  setTimeout(() => { $("copyCode").textContent = "Kopieren"; }, 2000);
};
const inviteMsg = t => { $("inviteMsg").textContent = t; };
async function loadInvites(p){
  const r = await sb.from("invites").select("code,uses,max_uses,expires_at,revoked,account_id,note").eq("account_id", p.account_id).order("created_at", { ascending: false });
  const list = r.error ? [] : r.data;   // ohne migration-registrierung.sql (42P01) bleibt die Liste leer
  $("inviteParent").hidden = !!r.error;
  const ul = $("inviteList"); ul.innerHTML = "";
  for (const i of list.filter(x => inviteStatus(x) === "offen")) {
    const li = document.createElement("li");
    const span = document.createElement("span");
    span.textContent = i.code + " (gilt bis " + (i.expires_at ? new Date(i.expires_at).toLocaleDateString("de-DE") : "unbefristet") + ")";
    const b = document.createElement("button"); b.type = "button"; b.className = "btn ghost small"; b.textContent = "Widerrufen";
    b.onclick = async () => { b.disabled = true; await sb.rpc("revoke_invite", { p_code: i.code }); $("inviteBox").hidden = true; loadInvites(p); };
    li.append(span, b); ul.append(li);
  }
}
const inviteUrl = code => new URL("registrieren.html?code=" + encodeURIComponent(code), location.href).href;
$("inviteParent").onclick = async () => {
  $("inviteParent").disabled = true;
  const { data, error } = await sb.rpc("create_invite", { p_kind: "parent", p_max_uses: 1, p_days: 14, p_note: null });
  $("inviteParent").disabled = false;
  if (error) { inviteMsg(/10 offene/.test(error.message || "") ? "Du hast schon 10 offene Codes. Widerrufe zuerst einen." : "Der Code konnte nicht erzeugt werden."); return; }
  inviteMsg(""); $("inviteLink").textContent = inviteUrl(data); $("inviteBox").hidden = false;
  loadInvites({ account_id: familyAcc.id });
};
$("inviteCopy").onclick = async () => {
  try { await navigator.clipboard.writeText($("inviteLink").textContent); $("inviteCopy").textContent = "Kopiert"; }
  catch (e) { const r = document.createRange(); r.selectNodeContents($("inviteLink")); const sel = getSelection(); sel.removeAllRanges(); sel.addRange(r); }
  setTimeout(() => { $("inviteCopy").textContent = "Kopieren"; }, 1500);
};

/* ---------- Konto löschen (F83) ---------- */
// Alles passiert in der Edge Function "personen": Passwort prüfen, dann Person bzw. (als letzter Elternteil) Konto, Kinder und Sets.
const callPersonen = async body => {
  const { data, error } = await sb.functions.invoke("personen", { body });
  if (error) {
    let msg = ""; try { msg = (await error.context.json()).error || ""; } catch (e) {}
    return { error: msg || "Das hat nicht geklappt. Versuch es später noch einmal." };
  }
  return data && data.error ? { error: data.error } : { data };
};
let delInfo = null;
async function loadDelete(){
  $("delBox").hidden = true; $("delMsg").hidden = true;
  const r = await callPersonen({ action: "konto_info" });
  if (r.error) { $("delInfo").textContent = r.error; return; }
  delInfo = r.data;
  if (delInfo.betreiber) { $("delInfo").textContent = "Das Betreiber-Konto kann hier nicht gelöscht werden."; return; }
  $("delInfo").textContent = deleteWarning(delInfo);
  $("delOkText").textContent = delInfo.letzter ? "Ja, ich will das Konto" + (delInfo.kinder ? " und alle Kinder" : "") + " endgültig löschen." : "Ja, ich will meine Person endgültig löschen.";
  $("delBox").hidden = false;
}
const syncDelBtn = () => { $("delGo").disabled = !($("delOk").checked && $("delPw").value); };
$("delOk").onchange = syncDelBtn; $("delPw").oninput = syncDelBtn;
$("delOpen").onclick = () => { show("delete"); loadDelete(); };
$("delBack").onclick = () => { $("delPw").value = ""; $("delOk").checked = false; syncDelBtn(); show("account"); };
$("delGo").onclick = async () => {
  $("delGo").disabled = true;
  const r = await callPersonen({ action: "konto_loeschen", password: $("delPw").value });
  if (r.error) { $("delPw").value = ""; syncDelBtn(); return say($("delMsg"), false, r.error); }
  await sb.auth.signOut({ scope: "local" }).catch(() => {});
  signedKonto = false; $("who").textContent = "Vokabelheft";
  $("deletedText").textContent = r.data.ganz ? "Das Konto und alle Daten sind gelöscht. Danke, dass du dabei warst!" : "Deine Person ist gelöscht. Das Konto mit den anderen Eltern bleibt bestehen.";
  show("deleted");
};

/* ---------- Datenexport (F44) ---------- */
// Die Function "personen" sammelt die Daten des eigenen Kontos; die Datei entsteht nur hier im Browser (nichts wird zwischengespeichert).
$("exportGo").onclick = async () => {
  $("exportGo").disabled = true; $("exportMsg").hidden = true;
  const r = await callPersonen({ action: "daten_export" });
  $("exportGo").disabled = false;
  if (r.error) return say($("exportMsg"), false, r.error);
  try {
    const blob = new Blob([JSON.stringify(r.data.export, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob); a.download = exportFileName(isoDay(new Date()));
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
    say($("exportMsg"), true, "Fertig. Die Datei liegt in deinen Downloads.");
  } catch (e) { say($("exportMsg"), false, "Die Datei konnte nicht gespeichert werden."); }
};

/* ---------- Start ---------- */
(async () => {
  if (!CFG.supabaseUrl || CFG.supabaseUrl.includes("DEIN-PROJEKT")) { $("view-loading").innerHTML = "<h2>Noch nicht eingerichtet</h2><p class='muted'>In config.js fehlen die Supabase-Daten.</p>"; return; }
  if (linkState.kind === "error") { history.replaceState(null, "", location.pathname); show("expired"); return; }
  const { data } = await sb.auth.getSession();   // wertet auch den Link im Adressteil aus
  if (recoveringKonto) { show("newpw"); return; }
  if (linkState.kind === "magiclink") history.replaceState(null, "", location.pathname);
  if (data && data.session) await showAccount(); else show("request", "magic");
})();
