// Vokabelheft – Seite "Ranglisten" (ranglisten.html, F69; Logik aus F30): Gruppen anlegen, Mitglieder, Code, Beitreten.
// Braucht vorher: js/shared/parent.js und js/admin/common.js.

function decksLoaded(){ renderGroupDeckSelect(); }
const gmsg = t => { $("groupMsg").textContent = t; };
async function loadGroups(){
  const list = $("groupList");
  const err = await fetchGroups();
  if (err) { list.innerHTML = ""; gmsg(GROUP_ERR(err)); $("familyGroupBtn").hidden = true; return; }
  gmsg("");
  renderGroups();
}
let joinPreview = null;
function groupDeckSelect(cur, onchange){
  const sel = document.createElement("select"); sel.className = "textIn"; sel.setAttribute("aria-label", "Zählt nur dieses Set");
  const opts = [{ id: "", name: "Alle Punkte (alle Sets)" }, ...decks.map(d => ({ id: d.id, name: "Nur " + d.name }))];
  if (cur && !opts.some(o => o.id === cur)) opts.push({ id: cur, name: "Nur ein anderes Set" });
  sel.innerHTML = opts.map(o => '<option value="' + esc(o.id) + '">' + esc(o.name) + "</option>").join("");
  sel.value = cur || ""; if (onchange) sel.onchange = onchange;
  return sel;
}
function renderGroupDeckSelect(){
  const sel = $("groupDeck"); sel.replaceChildren(...groupDeckSelect("").children);
}
function renderGroups(){
  const list = $("groupList"); list.innerHTML = "";
  $("familyGroupBtn").hidden = groups.length > 0 || !ownPeople.some(x => !isParentRole(x.role));
  for (const g of groups) {
    const box = document.createElement("div"); box.className = "sheet groupBox"; box.id = "group-" + g.id;
    const mem = members.get(g.id) || [];
    const head = document.createElement("div"); head.className = "row"; head.style.alignItems = "center";
    if (g.is_owner) {
      const nameIn = document.createElement("input"); nameIn.className = "textIn"; nameIn.maxLength = GROUP_NAME_MAX; nameIn.value = g.name; nameIn.setAttribute("aria-label", "Name der Rangliste"); nameIn.style.flex = "1";
      const deckSel = groupDeckSelect(g.deck_id);
      const en = document.createElement("label"); en.className = "check"; en.innerHTML = '<input type="checkbox"> <span>an</span>'; const enCb = en.querySelector("input"); enCb.checked = g.enabled;
      const save = async () => {
        const nm = nameIn.value.trim();
        if (!nm) { nameIn.value = g.name; return; }
        const { error } = await sb.rpc("update_rank_group", { p_group: g.id, p_name: nm, p_deck: deckSel.value || null, p_enabled: enCb.checked });
        if (error) { gmsg(GROUP_ERR(error)); return loadGroups(); }
        g.name = nm; g.deck_id = deckSel.value || null; g.enabled = enCb.checked; gmsg("„" + nm + "“ gespeichert.");
      };
      nameIn.onchange = save; deckSel.onchange = save; enCb.onchange = save;
      head.append(nameIn, deckSel, en);
    } else {
      const t = document.createElement("b"); t.textContent = g.name; head.append(t);
      const n = document.createElement("span"); n.className = "note"; n.textContent = g.enabled ? "Rangliste einer anderen Familie" : "Rangliste einer anderen Familie (ausgeschaltet)"; head.append(n);
    }
    box.append(head);
    if (g.is_owner) {
      const row = document.createElement("div"); row.className = "row"; row.style.alignItems = "center";
      const lab = document.createElement("span"); lab.className = "note"; lab.textContent = "Gruppen-Code:";
      const code = document.createElement("b"); code.className = "bigCode"; code.style.fontSize = "1.2rem"; code.textContent = g.join_code; code.id = "gcode-" + g.id;
      const copy = document.createElement("button"); copy.type = "button"; copy.className = "btn ghost small"; copy.textContent = "Kopieren";
      copy.onclick = async () => { try { await navigator.clipboard.writeText(g.join_code); copy.textContent = "Kopiert"; } catch (e) { copy.textContent = "Markiere den Code und kopiere ihn"; } setTimeout(() => { copy.textContent = "Kopieren"; }, 2000); };
      const fresh = document.createElement("button"); fresh.type = "button"; fresh.className = "btn ghost small"; fresh.textContent = "Neuer Code";
      fresh.onclick = async () => { const { data, error } = await sb.rpc("regenerate_group_code", { p_group: g.id }); if (error) { gmsg(GROUP_ERR(error)); return; } g.join_code = data; code.textContent = data; gmsg("Neuer Code. Mit dem alten Code kann niemand mehr beitreten, wer schon drin ist, bleibt."); };
      row.append(lab, code, copy, fresh); box.append(row);
    }
    // Mitglieder: eigene Personen mit Haken, fremde (nur für den Eigentümer sichtbar) mit "Entfernen"
    const ul = document.createElement("div"); ul.className = "plainList";
    const mine = new Set(mem.filter(x => x.is_mine).map(x => x.profile_id));
    for (const p of ownPeople) {
      const lab = document.createElement("label"); lab.className = "check";
      const cb = document.createElement("input"); cb.type = "checkbox"; cb.checked = mine.has(p.id); cb.id = "gm-" + g.id + "-" + p.id;
      const sp = document.createElement("span"); sp.textContent = p.display_name + (isParentRole(p.role) ? " (Elternteil)" : "");
      cb.onchange = async () => {
        const { error } = await sb.rpc("set_group_member", { p_group: g.id, p_profile: p.id, p_in: cb.checked });
        if (error) { cb.checked = !cb.checked; gmsg(/voll|54000/.test((error.message || "") + error.code) ? "Die Rangliste ist voll (höchstens " + GROUP_MAX_MEMBERS + " Mitglieder)." : GROUP_ERR(error)); return; }
        await loadGroups();
      };
      lab.append(cb, sp); ul.append(lab);
    }
    for (const x of mem.filter(x => !x.is_mine)) {
      const row = document.createElement("div"); row.className = "row"; row.style.alignItems = "center";
      const sp = document.createElement("span"); sp.textContent = x.display_name + " (andere Familie)";
      const rm = document.createElement("button"); rm.type = "button"; rm.className = "btn ghost small"; rm.textContent = "Entfernen"; rm.id = "gm-rm-" + g.id + "-" + x.profile_id;
      rm.onclick = async () => { const { error } = await sb.rpc("set_group_member", { p_group: g.id, p_profile: x.profile_id, p_in: false }); if (error) { gmsg(GROUP_ERR(error)); return; } await loadGroups(); };
      row.append(sp, rm); ul.append(row);
    }
    box.append(ul);
    const foot = document.createElement("div"); foot.className = "row"; foot.style.alignItems = "center";
    const cnt = document.createElement("span"); cnt.className = "note"; cnt.textContent = g.member_count + " von " + GROUP_MAX_MEMBERS + " Mitgliedern"; foot.append(cnt);
    const del = document.createElement("button"); del.type = "button"; del.className = "btn danger small"; del.id = "group-del-" + g.id;
    if (g.is_owner) {
      del.textContent = "Rangliste löschen";
      let armed = false;
      del.onclick = async () => {
        if (!armed) { armed = true; del.textContent = "Wirklich?"; setTimeout(() => { armed = false; del.textContent = "Rangliste löschen"; }, 4000); return; }
        const { error } = await sb.rpc("delete_rank_group", { p_group: g.id }); if (error) { gmsg(GROUP_ERR(error)); return; }
        gmsg("„" + g.name + "“ gelöscht."); await loadGroups();
      };
    } else {
      del.className = "btn ghost small"; del.textContent = "Mit meinen Personen verlassen";
      del.onclick = async () => {
        for (const id of mine) { const { error } = await sb.rpc("set_group_member", { p_group: g.id, p_profile: id, p_in: false }); if (error) { gmsg(GROUP_ERR(error)); break; } }
        await loadGroups();
      };
    }
    foot.append(del); box.append(foot);
    list.append(box);
  }
}
$("reloadGroups").onclick = async () => { await loadDecks(); loadGroups(); };
$("addGroupForm").onsubmit = async e => {
  e.preventDefault();
  const { error } = await sb.rpc("create_rank_group", { p_name: $("groupName").value.trim(), p_deck: $("groupDeck").value || null, p_profiles: [] });
  if (error) { gmsg(GROUP_ERR(error)); return; }
  $("groupName").value = ""; gmsg("Rangliste angelegt. Hake unten die Personen an, die mitmachen sollen."); await loadGroups();
};
$("familyGroupBtn").onclick = async () => {
  const kids = ownPeople.filter(x => !isParentRole(x.role)).map(x => x.id);
  const name = familyGroupName(myAccount ? myAccount.name : me.display_name);
  const { error } = await sb.rpc("create_rank_group", { p_name: name, p_deck: null, p_profiles: kids });
  if (error) { gmsg(GROUP_ERR(error)); return; }
  gmsg("„" + name + "“ angelegt, alle Kinder machen mit."); await loadGroups();
};
// Beitritt in zwei Schritten: Code prüfen (zeigt den Namen), dann Personen wählen und bestätigen (= Zustimmung der Eltern).
function resetJoin(){ joinPreview = null; $("joinStep2").hidden = true; $("joinOk").checked = false; $("joinGo").disabled = true; }
$("joinGroupForm").onsubmit = async e => {
  e.preventDefault(); resetJoin();
  const code = normGroupCode($("joinCode").value);
  if (!groupCodeOk(code)) { gmsg("Der Code hat 8 Zeichen, zum Beispiel K7M2Q9XA."); return; }
  const { data, error } = await sb.rpc("rank_group_preview", { p_code: code });
  if (error) { gmsg(GROUP_ERR(error)); return; }
  if (data.status === "gesperrt") { gmsg("Zu viele falsche Codes. Bitte versuche es in einer Stunde noch einmal."); return; }
  if (data.status !== "ok") { gmsg("Diesen Code kenne ich nicht."); return; }
  joinPreview = { code, name: data.name };
  $("joinName").textContent = "„" + data.name + "“";
  $("joinInfo").textContent = (data.deck ? "zählt nur " + data.deck + " · " : "") + data.members + (data.members === 1 ? " Mitglied" : " Mitglieder");
  const box = $("joinPeople"); box.innerHTML = "";
  for (const p of ownPeople) {
    const lab = document.createElement("label"); lab.className = "check";
    const cb = document.createElement("input"); cb.type = "checkbox"; cb.value = p.id; cb.className = "joinPick";
    const sp = document.createElement("span"); sp.textContent = p.display_name + (isParentRole(p.role) ? " (Elternteil)" : "");
    lab.append(cb, sp); box.append(lab);
  }
  $("joinStep2").hidden = false; gmsg("");
};
const joinReady = () => { $("joinGo").disabled = !$("joinOk").checked || !document.querySelector(".joinPick:checked"); };
$("joinOk").onchange = joinReady;
$("joinPeople").addEventListener("change", joinReady);
$("joinCancel").onclick = () => { resetJoin(); $("joinCode").value = ""; };
$("joinGo").onclick = async () => {
  if (!joinPreview) return;
  const ids = [...document.querySelectorAll(".joinPick:checked")].map(x => x.value);
  $("joinGo").disabled = true;
  const { data, error } = await sb.rpc("join_group_by_code", { p_code: joinPreview.code, p_profiles: ids });
  if (error) { gmsg(GROUP_ERR(error)); joinReady(); return; }
  if (data === "voll") { gmsg("Die Rangliste ist voll (höchstens " + GROUP_MAX_MEMBERS + " Mitglieder)."); joinReady(); return; }
  if (data !== "ok") { gmsg(data === "gesperrt" ? "Zu viele falsche Codes. Bitte versuche es in einer Stunde noch einmal." : "Diesen Code kenne ich nicht."); joinReady(); return; }
  const nm = joinPreview.name; resetJoin(); $("joinCode").value = ""; gmsg("Beigetreten: „" + nm + "“."); await loadGroups();
};

/* ---------- Duelle der Kinder (F64) ---------- */
async function loadDuels(){
  try {
    const r = await sb.rpc("duels_of_account");
    if (r.error || !(r.data || []).length) return;   // Migration fehlt oder keine Duelle: Abschnitt bleibt weg
    $("duelSection").hidden = false;
    const list = $("duelList"); list.innerHTML = "";
    for (const d of r.data) {
      const p = document.createElement("div"); p.className = "note";
      const res = d.status === "declined" ? "abgelehnt" : d.status === "open" ? "offen" : d.kid_score + " zu " + d.other_score;
      p.textContent = new Date(d.created_at).toLocaleDateString("de-DE") + " · " + d.kid_name + (d.kid_challenged ? " forderte " : " wurde herausgefordert von ") + d.other_name + " (" + d.group_name + "): " + res;
      list.appendChild(p);
    }
  } catch (e) {}
}

/* ---------- boot ---------- */
parentBoot({ page: "ranglisten", onReady: async profile => { me = profile; await loadDecks(); await loadGroups(); loadDuels(); } });
