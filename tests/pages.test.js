// Tests für die Seiten (F69): Jede Seite lädt nur vorhandene Skripte, jedes Skript steht in sw.js (sonst fehlt es offline),
// und die Skripte einer Seite lassen sich zusammen laden (ein doppelter let/const-Name auf oberster Ebene wäre ein SyntaxError).
const test = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..");
const pages = fs.readdirSync(root).filter(f => f.endsWith(".html"));
const sw = fs.readFileSync(path.join(root, "sw.js"), "utf8");
const scriptsOf = html => [...html.matchAll(/<script\s+src="([^"]+)"/g)].map(m => m[1]);

test("jede Seite lädt nur vorhandene Skripte, die im Service Worker stehen", () => {
  assert.ok(pages.length >= 8);
  for (const p of pages) {
    assert.ok(sw.includes('"' + p + '"'), p + " fehlt in sw.js (APP)");
    for (const s of scriptsOf(fs.readFileSync(path.join(root, p), "utf8"))) {
      assert.ok(fs.existsSync(path.join(root, s)), p + ": " + s + " gibt es nicht");
      assert.ok(sw.includes('"' + s + '"'), p + ": " + s + " fehlt in sw.js (APP)");
    }
  }
});

test("die Skripte jeder Seite haben keine doppelten Namen auf oberster Ebene", () => {
  for (const p of pages) {
    const files = scriptsOf(fs.readFileSync(path.join(root, p), "utf8")).filter(s => !s.startsWith("lib/"));
    const all = files.map(s => fs.readFileSync(path.join(root, s), "utf8")).join("\n;\n");
    assert.doesNotThrow(() => new vm.Script(all, { filename: p }), p);
  }
});

test("Eltern-Seiten laden parent.js und eine Seitendatei, Navigationsziele gibt es", () => {
  const rules = fs.readFileSync(path.join(root, "js/shared/rules.js"), "utf8");
  const block = rules.slice(rules.indexOf("const PARENT_NAV"), rules.indexOf("];", rules.indexOf("const PARENT_NAV")));
  const hrefs = [...block.matchAll(/href: "([^"]+\.html)"/g)].map(m => m[1]);
  assert.equal(hrefs.length, 5);
  for (const h of hrefs) assert.ok(fs.existsSync(path.join(root, h)), h);
  for (const h of hrefs.filter(x => x !== "konto.html")) {
    const html = fs.readFileSync(path.join(root, h), "utf8");
    assert.ok(html.includes('src="js/shared/parent.js"'), h);
    assert.ok(html.includes('src="js/admin/common.js"'), h);
  }
});

test("Betreiber-Seiten laden parent.js und die Betreiber-Hilfsdatei, Navigationsziele gibt es", () => {
  const rules = fs.readFileSync(path.join(root, "js/shared/rules.js"), "utf8");
  const block = rules.slice(rules.indexOf("const OPERATOR_NAV"), rules.indexOf("];", rules.indexOf("const OPERATOR_NAV")));
  const hrefs = [...block.matchAll(/href: "([^"]+\.html)"/g)].map(m => m[1]);
  assert.equal(hrefs.length, 4);
  for (const h of hrefs) {
    const html = fs.readFileSync(path.join(root, h), "utf8");
    assert.ok(html.includes('src="js/shared/parent.js"'), h);
    assert.ok(html.includes('src="js/operator/common.js"'), h);
  }
});

// F12: Kinder-App und Verwaltung haben getrennte Anmeldungen (eigener Speicherschlüssel).
test("F12: nur index.html ist die Kinder-App, alle anderen Seiten teilen die Eltern-Anmeldung", () => {
  const storeSrc = fs.readFileSync(path.join(root, "js/shared/store.js"), "utf8");
  const keyFor = (bereich, prefix) => {
    let opts = null;
    const ctx = {
      window: { supabase: { createClient: (u, k, o) => { opts = o; return {}; } }, VOKABELHEFT_CONFIG: { storagePrefix: prefix } },
      document: { documentElement: { dataset: bereich ? { bereich } : {} }, getElementById: () => null, body: null },
      localStorage: {}, userKeysToPurge: () => []
    };
    vm.runInNewContext(storeSrc, ctx);
    return opts.auth.storageKey;
  };
  assert.equal(keyFor("kinder", "vh."), "vh.auth");
  assert.equal(keyFor(null, "vh."), "vh.auth.eltern");
  assert.equal(keyFor("kinder", "vh.test."), "vh.test.auth");
  assert.equal(keyFor(null, "vh.test."), "vh.test.auth.eltern");
  for (const p of pages) {
    const html = fs.readFileSync(path.join(root, p), "utf8");
    if (!scriptsOf(html).includes("js/shared/store.js")) continue;
    assert.equal(/<html[^>]*data-bereich="kinder"/.test(html), p === "index.html", p);
  }
});
