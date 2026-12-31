// Vokabelheft – F161b: Konjugationstabellen laden und anzeigen (Kinder-App: nach der Antwort und in der Wörterliste, Eltern: Details der Vokabelliste).
// Die Regeln und das Format stehen in rules.js (CONJ_TENSES, conjFor, conjShow), die Daten in js/data/konj-<sprache>.js (window.CONJ_DATA).
// Die Dateien werden nur geladen, wenn ein Verb dieser Sprache gezeigt wird; sw.js hält sie für offline bereit. Braucht store.js (esc) und rules.js.
const CONJ_FILES = { es: "js/data/konj-es.js", fr: "js/data/konj-fr.js", it: "js/data/konj-it.js" };
const conjPending = {};
function loadConj(lang){   // → Promise<boolean>: stehen die Daten der Sprache jetzt bereit?
  const l = conjLang(lang); if (!l) return Promise.resolve(false);
  if (conjData(lang)) return Promise.resolve(true);
  if (conjPending[l]) return conjPending[l];
  conjPending[l] = new Promise(resolve => {
    const s = document.createElement("script");
    s.src = CONJ_FILES[l] + "?v=" + (typeof APP_VERSION !== "undefined" ? APP_VERSION : "0");
    s.onload = () => resolve(!!conjData(lang));
    s.onerror = () => { delete conjPending[l]; s.remove(); resolve(false); };
    document.head.appendChild(s);
  });
  return conjPending[l];
}
// Eine Tabelle zu dem Wort, oder null (kein Verb dieser Liste). Eine Zeit pro Reiter, damit sie auch auf dem Handy passt.
function conjElement(lang, en){
  const t = conjFor(lang, en), l = conjLang(lang);
  if (!t || !t.tenses.length) return null;
  const det = document.createElement("details"); det.className = "conj";
  const sum = document.createElement("summary");
  sum.textContent = "Alle Formen von „" + t.key + "“" + (t.refl ? " (reflexiv)" : "");
  const body = document.createElement("div"); body.className = "conjBody";
  const tabs = document.createElement("div"); tabs.className = "conjTabs"; tabs.setAttribute("role", "group"); tabs.setAttribute("aria-label", "Zeit");
  const tbl = document.createElement("table"); tbl.className = "conjTable";
  const paint = idx => {
    const z = t.tenses[idx];
    [...tabs.children].forEach((b, i) => b.setAttribute("aria-pressed", i === idx ? "true" : "false"));
    tbl.innerHTML = "<caption>" + esc(z.name) + " <span class=\"muted\">· " + esc(z.sub) + "</span></caption><tbody>" +
      z.forms.map((f, i) => "<tr><th scope=\"row\">" + esc(CONJ_PERSONS[l][i]) + "</th><td>" + esc(conjShow(lang, i, f, t.refl, false)) + "</td></tr>").join("") + "</tbody>";
  };
  t.tenses.forEach((z, i) => {
    const b = document.createElement("button"); b.type = "button"; b.textContent = z.name;
    b.addEventListener("click", () => paint(i)); tabs.appendChild(b);
  });
  body.append(tabs, tbl); det.append(sum, body); paint(0);
  return det;
}
// Hängt die Tabelle an host, sobald (still: optional, gibt false zurück, wenn der Ort inzwischen nicht mehr gebraucht wird) die Daten da sind und das Verb darin steht (sonst bleibt host unverändert). Mehrfaches Aufrufen für denselben host zeigt nur eine Tabelle.
function conjAttach(host, lang, en, still){
  if (!host || !conjLang(lang)) return Promise.resolve(false);
  return loadConj(lang).then(ok => {
    if (!ok || !host.isConnected || (still && !still()) || host.querySelector(":scope > details.conj")) return false;
    const el = conjElement(lang, en); if (!el) return false;
    host.appendChild(el); return true;
  });
}
