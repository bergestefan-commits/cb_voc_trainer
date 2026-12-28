// Vokabelheft – Startseite (start.html, F48). Setzt Marke und Texte aus brand.js und fragt, ob die offene Registrierung an ist
// (signup_mode, wie registrieren.html). Ohne Antwort, ohne Internet oder ohne Migration gilt "nur mit Einladung".
// Braucht vorher: lib/supabase.js, config.js, js/shared/store.js, rules.js, brand.js.

function paintBrand(){
  document.querySelectorAll("[data-brand]").forEach(el => { const v = BRAND[el.dataset.brand]; if (v) el.textContent = v; });
  document.title = BRAND.name + " – Vokabeln aus dem eigenen Schulbuch";
  const a = $("mailLink"); a.href = "mailto:" + BRAND.mail;
}
function paintMode(open){
  const s = startState(open);
  for (const id of ["cta", "cta2"]) { $(id).textContent = s.cta; $(id).href = s.ctaHref; }
  $("ctaHint").textContent = s.hint;
  $("ctaMail").hidden = !s.mail;
}
function paintPrices(){
  if (!PRICES || !PRICES.length) return;
  $("priceList").innerHTML = PRICES.map(p => "<div><h3>" + esc(p.plan) + "</h3><p><b>" + esc(p.price) + "</b>" + (p.per ? " pro " + esc(p.per) : "") + "</p><ul>"
    + (p.items || []).map(i => "<li>" + esc(i) + "</li>").join("") + "</ul></div>").join("");
  $("preise").hidden = false;
}
paintBrand(); paintMode(false); paintPrices();
(async () => {
  try {
    const { data, error } = await sb.rpc("signup_mode");
    paintMode(!error && !!(data && data.open));
  } catch (e) { /* bleibt bei "nur mit Einladung" */ }
})();
