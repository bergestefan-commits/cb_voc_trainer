// Tests für die Formen unregelmäßiger Verben in js/shared/rules.js (F06): Eingabe in der Verwaltung und Import.
const test = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const fs = require("node:fs");
const path = require("node:path");

const ctx = vm.createContext({});
for (const f of ["js/shared/dates.js", "js/shared/rules.js"])
  vm.runInContext(fs.readFileSync(path.join(__dirname, "..", f), "utf8"), ctx, { filename: f });
const R = vm.runInContext(`({ parseForms, formsText, importForms, FORMS_MAX })`, ctx);
const same = (a, b) => assert.equal(JSON.stringify(a), JSON.stringify(b));

test("parseForms liest verschiedene Trennzeichen", () => {
  same(R.parseForms("went – gone"), { past: "went", participle: "gone" });
  same(R.parseForms("went - gone"), { past: "went", participle: "gone" });
  same(R.parseForms("went | gone"), { past: "went", participle: "gone" });
  same(R.parseForms("got – got / gotten"), { past: "got", participle: "got / gotten" });
});
test("parseForms: leer löscht, Unsinn wird abgelehnt", () => {
  assert.equal(R.parseForms("  "), null);
  assert.equal(R.parseForms("went"), undefined);
  assert.equal(R.parseForms("a – b – c"), undefined);
  assert.equal(R.parseForms("x – " + "y".repeat(R.FORMS_MAX + 1)), undefined);
});
test("formsText ist die Umkehrung", () => {
  assert.equal(R.formsText({ past: "went", participle: "gone" }), "went – gone");
  assert.equal(R.formsText({ past: null, participle: null }), "");
  same(R.parseForms(R.formsText({ past: "got", participle: "got / gotten" })), { past: "got", participle: "got / gotten" });
});
test("importForms: fehlt alles, bleibt der alte Wert; beide leer löscht; nur eine Form ist ein Fehler", () => {
  const old = { past: "went", participle: "gone" };
  same(R.importForms({ en: "go" }, old), old);
  assert.equal(R.importForms({ en: "go" }, null), null);
  assert.equal(R.importForms({ en: "go", past: "", participle: "" }, old), null);
  assert.equal(R.importForms({ en: "go", past: "went" }, old), undefined);
  same(R.importForms({ en: "go", past: " went ", participle: "gone" }, null), { past: "went", participle: "gone" });
});
