// Vokabelheft – Betreiber, Seite "System" (betreiber-system.html, F69c): Claude-Modell je KI-Funktion.
// Braucht vorher: js/shared/parent.js und js/operator/common.js.

function loadError(msg){ $("modelMsg").textContent = msg; }
async function pageLoaded(){ await renderModels(); }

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
