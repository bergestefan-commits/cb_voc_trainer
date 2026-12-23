// Vokabelheft – Name, Kernaussage und Kontakt an einer Stelle (F48). Beim Namens- und Domainwechsel (F94, F95) hier ändern.
// start.html trägt dieselben Wörter zusätzlich fest im HTML (ohne JavaScript, für Linkvorschauen); ein Test (tests/pages.test.js)
// vergleicht beides, damit ein Wechsel nicht halb bleibt. Klassisches Skript, ohne Abhängigkeiten, kein DOM.
const BRAND = {
  name: "Vokabelheft",
  slogan: "Vokabeln aus dem eigenen Schulbuch, so geübt, dass dein Kind sie am Ende schreiben kann.",
  mail: "hello@stefanberge.com",
  domain: "vokabeltrainer.stefanberge.com"   // nur für absolute Angaben (Linkvorschau, robots.txt), sobald die Seite indexiert werden darf
};
// Preise: null = Startseite zeigt keinen Preisabschnitt. Erst mit der Bezahlung (F49) füllen, z. B.
// [{ plan: "Familie", price: "…", per: "Jahr", items: ["…"] }, …]. start/main.js zeigt dann den Abschnitt #preise.
const PRICES = null;
