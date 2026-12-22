// Vokabelheft – Betreiber, Seite "Konten" (betreiber.html, F69c): Kind in andere Familie verschieben, Freischaltungen von Premium-Sets pro Konto.
// Braucht vorher: js/shared/parent.js und js/operator/common.js.

function loadError(msg){ $("moveMsg").textContent = msg; }
function pageLoaded(){ renderMove(); renderGrants(); }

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
  if (!row.account_id || !row.deck_id) { $("grantMsg").textContent = "Wähle erst ein Premium-Set aus (auf der Seite „Sets“ als Premium speichern)."; return; }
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
