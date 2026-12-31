// Vokabelheft – Betreiber, Seite "Konten" (betreiber.html, F69c, F47): Konten-Liste mit Tarif und Funktionsfreigaben, Kind in andere Familie verschieben,
// Freischaltungen von Premium-Sets pro Konto.
// Braucht vorher: js/shared/parent.js und js/operator/common.js.

function loadError(msg){ $("moveMsg").textContent = msg; }
async function pageLoaded(){ renderMove(); renderGrants(); await loadOverview(); }

/* ---------- Konten-Liste (F47) ---------- */
let overview = [], hasPlans = false;
const MIGRATION_HINT = " Führe zuerst migration-betreiber.sql aus.";
const noFunction = e => e && (e.code === "PGRST202" || e.code === "42883" || e.code === "42P01");
async function loadOverview(){
  const r = await sb.rpc("accounts_overview");
  if (r.error) { $("accMsg").textContent = "Konten konnten nicht geladen werden: " + r.error.message + (noFunction(r.error) ? MIGRATION_HINT : ""); return; }
  overview = r.data || [];
  // F46a: Ablaufdatum und gültiger Tarif; ohne migration-tarife.sql ohne diese Angaben
  const p = await sb.rpc("plans_overview");
  hasPlans = !p.error;
  for (const x of p.data || []) { const a = overview.find(o => o.id === x.account_id); if (a) Object.assign(a, x); }
  // F49a: Kosten der letzten 30 Tage je Konto; ohne migration-ki-kosten.sql bleibt die Spalte bei den Aufrufen
  const c = await sb.rpc("ai_costs_by_account", { p_days: 30 });
  for (const x of (c.error ? [] : c.data || [])) { const a = overview.find(o => o.id === x.account_id); if (a) a.cost_cents = x.cost_cents; }
  renderOverview();
}
function renderOverview(){
  const body = $("accBody"), list = sortAccounts(overview.filter(a => accountMatches(a, $("accSearch").value)), $("accSort").value);
  body.innerHTML = "";
  if (!list.length) { body.innerHTML = '<tr><td colspan="7" class="muted">Kein Konto gefunden.</td></tr>'; return; }
  for (const a of list) {
    const tr = document.createElement("tr");
    const plans = PLANS.some(p => p[0] === a.plan) ? PLANS : PLANS.concat([[a.plan, a.plan]]);
    tr.innerHTML = '<td><b>' + esc(a.name) + "</b><br><span class=\"muted\">" + (a.type === "single" ? "Einzelkonto" : "Familie") + ", seit " + esc(new Date(a.created_at).toLocaleDateString("de-DE")) + "</span></td>" +
      '<td><select class="textIn" style="min-width:110px" data-plan="' + esc(a.id) + '" aria-label="Tarif von ' + esc(a.name) + '">' + plans.map(p => '<option value="' + esc(p[0]) + '"' + (p[0] === a.plan ? " selected" : "") + ">" + esc(p[1]) + "</option>").join("") + "</select>" + (hasPlans ? '<br><label class="muted">gültig bis <input class="textIn" type="date" data-until style="max-width:160px" aria-label="Tarif gültig bis für ' + esc(a.name) + '"></label><div class="muted" data-eff></div>' : "") + "</td>" +
      "<td>" + a.parents + " Eltern, " + a.kids + " Kinder</td><td>" + a.decks + " Sets, " + a.words + " Wörter</td>" +
      "<td>" + esc(agoText(a.last_active)) + "</td><td>" + a.ai_30d + (a.ai_30d && a.cost_cents !== undefined ? '<br><span class="muted">' + esc(centsText(a.cost_cents)) + "</span>" : "") + "</td><td></td>";
    tr.querySelector("select").onchange = async e => {
      const { error } = await sb.rpc("set_account_plan", { p_account: a.id, p_plan: e.target.value });
      $("accMsg").textContent = error ? "Konnte den Tarif nicht speichern: " + error.message : "Tarif von „" + a.name + "“: " + planLabel(e.target.value) + ".";
      if (error) e.target.value = a.plan; else { a.plan = e.target.value; if (hasPlans) await loadOverview(); }
    };
    if (hasPlans) {
      const inp = tr.querySelector("[data-until]"), eff = tr.querySelector("[data-eff]");
      if (a.plan_until) inp.value = isoDay(new Date(a.plan_until));
      const paint = () => { eff.textContent = planStatusText(a); };
      paint();
      inp.onchange = async () => {
        const until = inp.value ? new Date(inp.value + "T23:59:59").toISOString() : null;
        const { error } = await sb.rpc("set_account_plan_until", { p_account: a.id, p_until: until });
        if (error) { $("accMsg").textContent = "Konnte das Datum nicht speichern: " + error.message; return; }
        $("accMsg").textContent = "Ablaufdatum von „" + a.name + "“ gespeichert."; await loadOverview();
      };
    }
    const td = tr.lastElementChild;
    for (const f of FEATURES) {
      const lab = document.createElement("label"), cb = document.createElement("input");
      lab.className = "check"; lab.title = f.hint; cb.type = "checkbox"; cb.checked = (a.features || []).includes(f.id);
      cb.onchange = async () => {
        const { error } = await sb.rpc("set_account_feature", { p_account: a.id, p_feature: f.id, p_on: cb.checked });
        if (error) { cb.checked = !cb.checked; $("accMsg").textContent = "Konnte die Freigabe nicht speichern: " + error.message; return; }
        a.features = cb.checked ? (a.features || []).concat([f.id]) : (a.features || []).filter(x => x !== f.id);
        $("accMsg").textContent = f.label + (cb.checked ? " freigegeben für „" : " entzogen für „") + a.name + "“.";
      };
      lab.append(cb, " " + f.label); td.append(lab);
    }
    body.append(tr);
  }
}
$("accSearch").oninput = renderOverview;
$("accSort").onchange = renderOverview;

/* ---------- Freischaltungen pro Konto (F42) ---------- */
function renderGrants(){
  const prem = decks.filter(d => isMine(d) && d.visibility === "premium");
  $("grantAccount").innerHTML = accounts.map(a => '<option value="' + esc(a.id) + '">' + esc(a.name) + "</option>").join("");
  $("grantDeck").innerHTML = prem.map(d => '<option value="' + esc(d.id) + '">' + esc(d.name) + "</option>").join("");
  const body = $("grantsBody"); body.innerHTML = "";
  if (!grants.length) body.innerHTML = '<tr><td colspan="5" class="muted">Noch keine Freischaltungen.</td></tr>';
  for (const g of grants) {
    const d = decks.find(x => x.id === g.deck_id);
    const tr = document.createElement("tr");
    tr.innerHTML = "<td>" + esc(accName(g.account_id)) + "</td><td>" + esc(d ? d.name : g.deck_id) + "</td><td>" + esc(g.source) + "</td><td>" +
      esc(g.valid_until ? new Date(g.valid_until).toLocaleDateString("de-DE") : "unbefristet") + "</td>";
    const td = document.createElement("td"), b = document.createElement("button");
    b.className = "btn danger small"; b.textContent = "Entfernen";
    b.onclick = async () => {
      const { error } = await sb.from("account_decks").delete().eq("account_id", g.account_id).eq("deck_id", g.deck_id);
      if (error) { $("grantMsg").textContent = "Konnte nicht entfernen: " + error.message; return; }
      $("grantMsg").textContent = "Freischaltung entfernt."; await load();
    };
    td.append(b); tr.append(td); body.append(tr);
  }
}

$("grantForm").onsubmit = async e => {
  e.preventDefault();
  const row = { account_id: $("grantAccount").value, deck_id: $("grantDeck").value, source: $("grantSource").value };
  if (!row.account_id || !row.deck_id) { $("grantMsg").textContent = "Wähle erst ein Premium-Set aus (auf der Seite „Sets“ im Betreiber-Bereich als Premium speichern)."; return; }
  const until = $("grantUntil").value;
  row.valid_until = until ? new Date(until + "T23:59:59").toISOString() : null;
  const { error } = await sb.from("account_decks").upsert(row, { onConflict: "account_id,deck_id" });
  $("grantMsg").textContent = error ? "Konnte nicht freischalten: " + error.message : "Freigeschaltet.";
  if (!error) await load();
};


/* ---------- Kind in andere Familie verschieben (F72) ---------- */
function renderMove(){
  const kidSel = $("moveKid"), curKid = kidSel.value;
  kidSel.innerHTML = kids.map(k => '<option value="' + esc(k.id) + '">' + esc(k.display_name) + " (" + esc(accName(k.account_id)) + ")</option>").join("");
  if (kids.some(k => k.id === curKid)) kidSel.value = curKid;
  fillTargets();
  kidSel.onchange = () => { fillTargets(); resetMoveBtn(); };
  $("moveTarget").onchange = resetMoveBtn;
}
function fillTargets(){
  const kid = kids.find(k => k.id === $("moveKid").value), sel = $("moveTarget"), cur = sel.value;
  const fams = accounts.filter(a => a.type === "family" && (!kid || a.id !== kid.account_id));
  sel.innerHTML = fams.map(a => '<option value="' + esc(a.id) + '">' + esc(a.name) + "</option>").join("");
  if (fams.some(a => a.id === cur)) sel.value = cur;
  $("moveBtn").disabled = !kid || !fams.length;
}
let moveArmed = false;
function resetMoveBtn(){ moveArmed = false; $("moveBtn").textContent = "Verschieben"; }
$("moveForm").onsubmit = async e => {
  e.preventDefault();
  const kid = kids.find(k => k.id === $("moveKid").value), target = accounts.find(a => a.id === $("moveTarget").value);
  if (!kid || !target) return;
  if (!moveArmed) { moveArmed = true; $("moveBtn").textContent = "Wirklich?"; $("moveMsg").textContent = kid.display_name + " wechselt von „" + accName(kid.account_id) + "“ zu „" + target.name + "“. Zum Bestätigen noch einmal drücken."; return; }
  resetMoveBtn(); $("moveBtn").disabled = true;
  const { data, error } = await sb.rpc("move_person", { p_person: kid.id, p_target: target.id });
  $("moveBtn").disabled = false;
  if (error) { $("moveMsg").textContent = "Konnte nicht verschieben: " + error.message + (error.code === "PGRST202" || error.code === "42883" ? " Führe zuerst migration-person-verschieben.sql aus." : ""); return; }
  const gone = (data && data.removed) || [];
  $("moveMsg").textContent = kid.display_name + " ist jetzt in „" + target.name + "“." + (gone.length ? " Zuweisung entfernt: " + gone.join(", ") + "." : " Alle Zuweisungen bleiben.") +
    (data && data.groups ? " Ranglisten verlassen: " + data.groups + "." : "");
  await load();
};

/* ---------- boot ---------- */
parentBoot({ page: "", operatorPage: "konten", operatorOnly: true, onReady: async profile => { me = profile; await load(); } });
