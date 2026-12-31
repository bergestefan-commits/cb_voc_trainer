// F165: Wort antippen und die deutsche Bedeutung sehen (Kinder-App). Die Regeln stehen in rules.js (glossBuild, glossLookup, …).
// Hier: Wörterbuch laden und für offline ablegen, Quellen der Person zusammenstellen, die Blase zeigen.
// Quellen: Wörter aus den Sets der Person (vocab), Formen aus den Konjugationstabellen, Wörterbuch je Sprache (Tabelle word_gloss, gleich für alle, keine Personendaten).
let glossAll = {};          // { "en": { form: de } } für die Sprachen der sichtbaren Sets; leer ohne Migration
let glossMemo = null;       // { key, src }

// Wörterbuch holen; Fehler (Tabelle fehlt noch, offline) stören nichts, der gespeicherte Stand bleibt
async function refreshGloss(){
  if (!user) return;
  const langs = [...new Set((decks || []).map(d => glossLang(d.lang)).filter(Boolean))];
  const next = {};
  try {
    for (const l of langs) {
      const r = await fetchAll(() => sb.from("word_gloss").select("form,de").eq("lang", l).order("form"));
      if (r.error) return;
      const o = {}; for (const x of r.data) o[x.form] = x.de;
      next[l] = o;
    }
  } catch (e) { return; }
  glossAll = next; glossMemo = null;
  LS.set("u." + user.id + ".gloss", glossAll);
}
// Die Quellen für die Sprache des aktuellen Sets (mit Merkzettel, damit nicht bei jedem Antippen neu gebaut wird)
function glossSrc(){
  const d = typeof curDeck === "function" ? curDeck() : null; if (!d) return null;
  const l = glossLang(d.lang), conjOn = typeof conjData === "function" && !!conjData(d.lang);
  const key = [deckId, l, vocab.length, conjOn ? 1 : 0, Object.keys(glossAll[l] || {}).length].join("|");
  if (glossMemo && glossMemo.key === key) return glossMemo.src;
  const words = vocab.filter(w => { const k = decks.find(x => x.id === w.deck); return k && glossLang(k.lang) === l; });
  const src = { lang: l, set: glossBuild(words, d.lang), conj: glossConj(words, d.lang), dict: glossAll[l] || null };
  glossMemo = { key, src };
  return src;
}

/* ---------- Blase ---------- */
let glossEl = null;
function glossBubble(){
  if (glossEl) return glossEl;
  const el = document.createElement("div");
  el.id = "glossBubble"; el.className = "glossBubble"; el.hidden = true; el.setAttribute("role", "status"); el.setAttribute("aria-live", "polite");
  document.body.appendChild(el);
  glossEl = el;
  // Zu: Tipp woanders, Esc, Scrollen oder Drehen des Geräts
  document.addEventListener("click", e => { if (!glossEl.hidden && !(e.target.closest && e.target.closest(".tapword"))) hideGloss(); }, true);
  document.addEventListener("keydown", e => { if (e.key === "Escape") hideGloss(); });
  window.addEventListener("scroll", () => hideGloss(), true);
  window.addEventListener("resize", () => hideGloss());
  return el;
}
function hideGloss(){ if (glossEl && !glossEl.hidden) { glossEl.hidden = true; glossEl.textContent = ""; } }
function showGloss(btn, hit){
  const el = glossBubble();
  el.textContent = "";
  const b = document.createElement("b"); b.textContent = hit.label; el.append(b, document.createTextNode(" = " + hit.de));
  if (hit.note) { const n = document.createElement("small"); n.textContent = hit.note; el.append(n); }
  el.hidden = false;
  // Über das Wort setzen, am Rand des Bildschirms nicht abschneiden; ist oben kein Platz, darunter
  const r = btn.getBoundingClientRect(), w = el.offsetWidth, h = el.offsetHeight, vw = document.documentElement.clientWidth, m = 8;
  let top = r.top - h - 6; if (top < m) top = r.bottom + 6;
  let left = r.left + r.width / 2 - w / 2; left = Math.max(m, Math.min(left, vw - w - m));
  el.style.top = Math.max(m, top) + "px"; el.style.left = left + "px";
}
