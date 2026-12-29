// Vokabelheft – Betreiber, Seite "Einladungen" (betreiber-einladungen.html, F69c): Einladungscodes erzeugen und ansehen.
// Braucht vorher: js/shared/parent.js und js/operator/common.js.

function loadError(msg){ $("inviteMsg").textContent = msg; }
async function pageLoaded(){ await loadInvites(); }

/* ---------- Einladungscodes (F43) ---------- */
// Braucht migration-registrierung.sql. Der Betreiber sieht alle Codes (RLS), auch die Eltern-Codes der Familien.
async function loadInvites(){
  const r = await sb.from("invites").select("code,kind,account_id,max_uses,uses,expires_at,note,revoked,created_at").order("created_at", { ascending: false });
  const body = $("invitesBody"); if (!body) return;
  if (r.error) { $("inviteMsg").textContent = "Einladungscodes nicht verfügbar: " + r.error.message + (r.error.code === "42P01" ? " Führe zuerst migration-registrierung.sql aus." : ""); $("inviteGo").disabled = true; invites = []; body.innerHTML = ""; return; }
  invites = r.data; $("inviteGo").disabled = false;
  const ac = await sb.from("accounts").select("id,invite_code");   // mit welchem Code ein Konto entstand
  for (const a of ac.data || []) { const x = accounts.find(y => y.id === a.id); if (x) x.invite_code = a.invite_code; }
  renderInvites();
}
const inviteLink = code => new URL("registrieren.html?code=" + encodeURIComponent(code), location.href).href;
function renderInvites(){
  const body = $("invitesBody"); body.innerHTML = "";
  const all = $("inviteAll") && $("inviteAll").checked;   // F81
  const shown = invites.filter(i => inviteVisible(i, all));
  if (!shown.length) { body.innerHTML = '<tr><td colspan="8" class="muted">' + (invites.length ? "Keine offenen Codes. Mit dem Haken oben siehst du auch eingelöste und abgelaufene." : "Noch keine Codes.") + "</td></tr>"; return; }
  for (const i of shown) {
    const st = inviteStatus(i);
    const who = accounts.filter(a => a.invite_code === i.code).map(a => a.name);
    const art = i.account_id ? "Eltern-Code für " + accName(i.account_id) : i.kind === "single" ? "Einzelperson" : "Familie";
    const tr = document.createElement("tr");
    tr.innerHTML = "<td style=\"white-space:nowrap\"><b>" + esc(i.code) + "</b></td><td>" + esc(art) + '</td><td class="num">' + i.uses + " / " + i.max_uses + "</td><td>" +
      esc(i.expires_at ? new Date(i.expires_at).toLocaleDateString("de-DE") : "unbefristet") + "</td><td>" + esc(i.note || "") + "</td><td>" + esc(st) +
      "</td><td>" + esc(who.join(", ")) + '</td><td class="actions"></td>';
    const td = tr.querySelector(".actions");
    if (st === "offen") {
      const cp = document.createElement("button"); cp.type = "button"; cp.className = "btn ghost small"; cp.textContent = "Link kopieren";
      cp.onclick = async () => { try { await navigator.clipboard.writeText(inviteLink(i.code)); cp.textContent = "Kopiert"; } catch (e) { $("inviteMsg").textContent = inviteLink(i.code); } };
      const rv = document.createElement("button"); rv.type = "button"; rv.className = "btn ghost small"; rv.textContent = "Widerrufen";
      rv.onclick = async () => { rv.disabled = true; const x = await sb.rpc("revoke_invite", { p_code: i.code }); if (x.error) $("inviteMsg").textContent = "Konnte nicht widerrufen werden."; loadInvites(); };
      td.append(cp, " ", rv);
    }
    body.append(tr);
  }
}
if ($("inviteAll")) $("inviteAll").onchange = renderInvites;
$("inviteForm").onsubmit = async e => {
  e.preventDefault();
  const uses = Number($("inviteUses").value), days = Number($("inviteDays").value), msg = $("inviteMsg");
  if (!Number.isInteger(uses) || uses < 1 || uses > 1000) { msg.textContent = "Nutzungen: eine ganze Zahl von 1 bis 1000."; return; }
  if (!Number.isInteger(days) || days < 0 || days > 365) { msg.textContent = "Gültigkeit: 0 bis 365 Tage."; return; }
  $("inviteGo").disabled = true;
  const { data, error } = await sb.rpc("create_invite", { p_kind: $("inviteKind").value, p_max_uses: uses, p_days: days, p_note: $("inviteNote").value.trim() || null });
  $("inviteGo").disabled = false;
  if (error) { msg.textContent = "Der Code konnte nicht erzeugt werden: " + error.message; return; }
  $("inviteNote").value = "";
  msg.textContent = "Neuer Code: " + data + ". Link: " + inviteLink(data);
  loadInvites();
};


/* ---------- boot ---------- */
parentBoot({ page: "", operatorPage: "einladungen", operatorOnly: true, onReady: async profile => { me = profile; await load(); } });
