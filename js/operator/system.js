// Vokabelheft – Betreiber, Seite "System" (betreiber-system.html, F69c, F47): Claude-Modell je KI-Funktion, Foto-Schalter, offene Registrierung (F46b), Ranglisten-Moderation.
// Braucht vorher: js/shared/parent.js und js/operator/common.js.

function loadError(msg){ $("modelMsg").textContent = msg; }
async function pageLoaded(){ await renderModels(); await renderCosts(); await renderPhoto(); await renderPay(); await renderSignup(); await renderGroups(); }

/* ---------- KI-Kosten (F49a) ---------- */
const FEATURE_NAMES = { photo_import: "Foto auslesen", example_sentences: "Beispielsätze", set_workshop: "Set-Werkstatt" };
const num1 = x => Number(x).toLocaleString("de-DE", { maximumFractionDigits: 0 });
async function renderCosts(){
  const body = $("costBody"), days = Number($("costDays").value) || 30;
  const r = await sb.rpc("ai_costs_by_feature", { p_days: days });
  if (r.error) { body.innerHTML = ""; $("costMsg").textContent = "Konnte nicht geladen werden: " + r.error.message + (r.error.code === "PGRST202" || r.error.code === "42883" ? " Führe zuerst migration-ki-kosten.sql aus." : ""); return; }
  const rows = r.data || [];
  body.innerHTML = "";
  if (!rows.length) { body.innerHTML = '<tr><td colspan="7" class="muted">Noch keine KI-Aufrufe in diesem Zeitraum.</td></tr>'; $("costMsg").textContent = ""; return; }
  let sum = 0, calls = 0, measured = 0, unpriced = 0;
  for (const x of rows) {
    sum += Number(x.cost_cents); calls += x.calls; measured += x.measured; unpriced += x.unpriced;
    const avg = avgCents(x.cost_cents, x.measured - x.unpriced), m = x.measured;
    const tr = document.createElement("tr");
    tr.innerHTML = "<td>" + esc(FEATURE_NAMES[x.feature] || x.feature) + "</td><td>" + esc(x.model) + (x.unpriced ? ' <span class="muted">(kein Preis hinterlegt)</span>' : "") + "</td><td>" + x.calls + "</td><td>" + m + "</td>" +
      "<td>" + (m ? num1(x.input_tokens / m) + " / " + num1(x.output_tokens / m) : "–") + "</td><td>" + esc(centsText(x.cost_cents)) + "</td>" +
      "<td>" + (avg === null ? "–" : esc(avg.toLocaleString("de-DE", { maximumFractionDigits: 1 }) + " ct")) + "</td>";
    body.append(tr);
  }
  $("costMsg").textContent = "Summe: " + centsText(sum) + " für " + calls + " Aufrufe (" + measured + " gemessen" + (unpriced ? ", " + unpriced + " ohne Preis" : "") + ")." +
    (measured < calls ? " Die Kosten der nicht gemessenen Aufrufe fehlen darin." : "");
}
$("costDays").onchange = renderCosts;

/* ---------- Foto-Schalter (F47) ---------- */
async function renderPhoto(){
  const r = await sb.from("app_settings").select("photo_enabled").eq("id", true).maybeSingle();
  const cb = $("photoOn");
  if (r.error) { cb.disabled = true; $("photoMsg").textContent = "Konnte nicht geladen werden: " + r.error.message + (r.error.code === "42703" ? " Führe zuerst migration-betreiber.sql aus." : ""); return; }
  cb.checked = !r.data || r.data.photo_enabled !== false;
}
$("photoOn").onchange = async e => {
  const cb = e.target, { error } = await sb.from("app_settings").update({ photo_enabled: cb.checked }).eq("id", true);
  if (error) { cb.checked = !cb.checked; $("photoMsg").textContent = "Konnte nicht speichern: " + error.message; return; }
  $("photoMsg").textContent = cb.checked ? "Foto auslesen ist wieder erlaubt." : "Foto auslesen ist abgeschaltet.";
};

/* ---------- Bezahlen-Schalter (F49b) ---------- */
async function renderPay(){
  const r = await sb.from("app_settings").select("payments_enabled").eq("id", true).maybeSingle();
  const cb = $("payOn");
  if (r.error) { cb.disabled = true; $("payMsg").textContent = "Konnte nicht geladen werden: " + r.error.message + (r.error.code === "42703" ? " Führe zuerst migration-zahlung.sql aus." : ""); return; }
  cb.checked = !!(r.data && r.data.payments_enabled);
}
$("payOn").onchange = async e => {
  const cb = e.target, { error } = await sb.from("app_settings").update({ payments_enabled: cb.checked }).eq("id", true);
  if (error) { cb.checked = !cb.checked; $("payMsg").textContent = "Konnte nicht speichern: " + error.message; return; }
  $("payMsg").textContent = cb.checked ? "Alle Eltern sehen jetzt die Abo-Karte und können kaufen." : "Bezahlen ist wieder nur für dich als Betreiber sichtbar.";
};

/* ---------- Offene Registrierung (F46b) ---------- */
async function renderSignup(){
  const r = await sb.from("app_settings").select("open_signup,open_signup_daily_max,free_ai_daily_max").eq("id", true).maybeSingle();
  if (r.error || !r.data) {
    $("signupForm").querySelector("button").disabled = true;
    $("signupMsg").textContent = "Konnte nicht geladen werden: " + (r.error ? r.error.message : "keine Einstellungen") +
      (r.error && r.error.code === "42703" ? " Führe zuerst migration-offene-registrierung.sql aus." : "");
    return;
  }
  $("openSignup").checked = !!r.data.open_signup;
  $("signupMax").value = r.data.open_signup_daily_max;
  $("aiMax").value = r.data.free_ai_daily_max;
  const c = await sb.from("daily_counter").select("kind,n").eq("day", todayBerlin());
  if (c.error) return;
  const n = kind => ((c.data || []).find(x => x.kind === kind) || {}).n || 0;
  $("signupToday").textContent = "Heute: " + n("signup") + " neue offene Konten, " + n("free_ai") + " Gratis-KI-Versuche.";
}
// Die Datenbank zählt nach deutscher Zeit
const todayBerlin = () => new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Berlin" });
$("signupForm").onsubmit = async e => {
  e.preventDefault();
  const num = id => { const v = Number($(id).value); return Number.isInteger(v) && v >= 0 && v <= 10000 ? v : null; };
  const max = num("signupMax"), ai = num("aiMax");
  if (max === null || ai === null) { $("signupMsg").textContent = "Bitte ganze Zahlen von 0 bis 10000."; return; }
  const open = $("openSignup").checked;
  const { error } = await sb.from("app_settings").update({ open_signup: open, open_signup_daily_max: max, free_ai_daily_max: ai }).eq("id", true);
  $("signupMsg").textContent = error ? "Konnte nicht speichern: " + error.message : "Gespeichert. Die offene Registrierung ist " + (open ? "an." : "aus.");
};

/* ---------- Ranglisten-Moderation (F47) ---------- */
let allGroups = [];
async function renderGroups(){
  const body = $("groupsBody");
  const r = await sb.rpc("rank_groups_all");
  if (r.error) { body.innerHTML = ""; $("groupsMsg").textContent = "Konnte nicht geladen werden: " + r.error.message + (r.error.code === "PGRST202" || r.error.code === "42883" ? " Führe zuerst migration-betreiber.sql aus." : ""); return; }
  allGroups = r.data || [];
  body.innerHTML = "";
  if (!allGroups.length) { body.innerHTML = '<tr><td colspan="5" class="muted">Noch keine Ranglisten.</td></tr>'; return; }
  for (const g of allGroups) {
    const tr = document.createElement("tr");
    tr.innerHTML = "<td><b>" + esc(g.name) + "</b>" + (g.deck_id ? '<br><span class="muted">Set: ' + esc((decks.find(d => d.id === g.deck_id) || {}).name || g.deck_id) + "</span>" : "") + "</td><td>" + esc(g.owner_name) + "</td><td>" + g.members + "</td><td>" + (g.enabled ? "an" : "aus") + "</td><td></td>";
    const td = tr.lastElementChild, tog = document.createElement("button"), del = document.createElement("button");
    tog.className = "btn ghost small"; tog.textContent = g.enabled ? "Ausschalten" : "Einschalten";
    tog.onclick = async () => {
      const { error } = await sb.rpc("moderate_rank_group", { p_group: g.id, p_enabled: !g.enabled });
      $("groupsMsg").textContent = error ? "Konnte nicht ändern: " + error.message : "„" + g.name + "“ ist jetzt " + (g.enabled ? "aus" : "an") + ".";
      if (!error) await renderGroups();
    };
    del.className = "btn danger small"; del.textContent = "Löschen"; let armed = false;
    del.onclick = async () => {
      if (!armed) { armed = true; del.textContent = "Wirklich?"; return; }
      const { error } = await sb.rpc("delete_rank_group", { p_group: g.id });
      $("groupsMsg").textContent = error ? "Konnte nicht löschen: " + error.message : "„" + g.name + "“ gelöscht.";
      if (!error) await renderGroups();
    };
    td.append(tog, " ", del); body.append(tr);
  }
}

/* Claude-Modell je Edge Function (app_settings.model_*) */
const MODEL_FUNCS = [["model_foto", "Foto auslesen (vokabeln-foto)"], ["model_saetze", "Beispielsätze (vokabeln-saetze)"], ["model_set", "Set-Werkstatt (vokabeln-set)"]];
const MODEL_PRESETS = [["", "Standard"], ["claude-sonnet-5-6", "Sonnet 5.6 (empfohlen)"], ["claude-haiku-5-5", "Haiku 5.5 (günstig)"], ["claude-opus-5-6", "Opus 5.6 (stark, teuer)"]];
const MODEL_RE = /^claude-[a-z0-9.-]{1,60}$/;
async function renderModels(){
  const body = $("modelBody"); if (!body) return;
  const r = await sb.from("app_settings").select(MODEL_FUNCS.map(f => f[0]).join(",")).eq("id", true).maybeSingle();
  if (r.error) { body.innerHTML = '<tr><td colspan="3">Konnte nicht geladen werden: ' + esc(r.error.message) + (r.error.code === "42703" ? " Führe zuerst migration-modell-einstellung.sql aus." : "") + "</td></tr>"; $("modelForm").querySelector("button").disabled = true; return; }
  body.innerHTML = "";
  for (const [col, label] of MODEL_FUNCS) {
    const cur = (r.data && r.data[col]) || "";
    const preset = MODEL_PRESETS.some(p => p[0] === cur);
    const tr = document.createElement("tr");
    tr.innerHTML = "<td>" + esc(label) + '</td><td><select class="textIn" data-col="' + col + '">' +
      MODEL_PRESETS.map(p => '<option value="' + esc(p[0]) + '"' + (preset && p[0] === cur ? " selected" : "") + ">" + esc(p[1]) + "</option>").join("") +
      '<option value="__own"' + (!preset ? " selected" : "") + '>Eigener Name …</option></select></td>' +
      '<td><input class="textIn" data-own="' + col + '" maxlength="64" placeholder="claude-…" value="' + esc(preset ? "" : cur) + '"' + (preset ? " disabled" : "") + "></td>";
    tr.querySelector("select").onchange = e => { const inp = tr.querySelector("input"); inp.disabled = e.target.value !== "__own"; if (!inp.disabled) inp.focus(); };
    body.append(tr);
  }
}
$("modelForm").onsubmit = async e => {
  e.preventDefault();
  const patch = {};
  for (const [col] of MODEL_FUNCS) {
    const sel = document.querySelector('select[data-col="' + col + '"]');
    let v = sel.value === "__own" ? document.querySelector('input[data-own="' + col + '"]').value.trim() : sel.value;
    if (v && !MODEL_RE.test(v)) { $("modelMsg").textContent = "Modellname ungültig (z. B. claude-sonnet-5-6)."; return; }
    patch[col] = v || null;
  }
  const { error } = await sb.from("app_settings").update(patch).eq("id", true);
  $("modelMsg").textContent = error ? "Konnte nicht speichern: " + error.message + (error.code === "42703" ? " Führe zuerst migration-modell-einstellung.sql aus." : "") : "Gespeichert.";
};

/* ---------- boot ---------- */
parentBoot({ page: "", operatorPage: "system", operatorOnly: true, onReady: async profile => { me = profile; await load(); } });
