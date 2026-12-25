// Tests für aufbauende Lernpfade („Danach weiter mit“): Kette, Prüfung, Texte. Die Datenbankseite prüft supabase/tests/pfad-ketten.sql.
const test = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const fs = require("node:fs");
const path = require("node:path");

const ctx = vm.createContext({});
for (const f of ["js/shared/dates.js", "js/shared/rules.js"])
  vm.runInContext(fs.readFileSync(path.join(__dirname, "..", f), "utf8"), ctx, { filename: f });
const plain = x => JSON.parse(JSON.stringify(x));   // Werte aus dem vm-Kontext vergleichbar machen
const R = vm.runInContext(`({ pathChain, pathChainText, pathNextProblem, pathNextOptions, pathAdvanceText, pathAdvancedText, pathTemplateCheck, PATH_ADVANCED_DAYS })`, ctx);

const T = (id, next, extra) => ({ id, title: id.toUpperCase(), lang: "it", next_id: next || null, owner_account: null, ...extra });
const all = [T("a1", "a2"), T("a2", "b1"), T("b1", "b2"), T("b2"), T("es", null, { lang: "es" }), T("eaaaa-x", "a2", { owner_account: "acc-a" }), T("ebbbb-y", null, { owner_account: "acc-b" })];

test("Kette: folgt next_id bis zum Ende", () => {
  assert.deepEqual(plain(R.pathChain("a1", all).map(t => t.id)), ["a1", "a2", "b1", "b2"]);
  assert.deepEqual(plain(R.pathChain("b2", all).map(t => t.id)), ["b2"]);
  assert.deepEqual(plain(R.pathChain("gibt-es-nicht", all)), []);
  assert.equal(R.pathChainText("a2", all), "A2 → B1 → B2");
});
test("Kette: ein Kreis in den Daten hängt nicht", () => {
  const loop = [T("x", "y"), T("y", "x")];
  assert.deepEqual(plain(R.pathChain("x", loop).map(t => t.id)), ["x", "y"]);
});
test("Folgepfad: Prüfung wie in der Datenbank", () => {
  const p = o => R.pathNextProblem({ id: "a1", lang: "it", owner: null, templates: all, ...o });
  assert.equal(p({ nextId: "" }), "");
  assert.equal(p({ nextId: "a2" }), "");
  assert.match(p({ nextId: "a1" }), /selbst/);
  assert.match(p({ nextId: "es" }), /Sprache/);
  assert.match(p({ nextId: "nope" }), /nicht/);
  assert.match(p({ id: "b2", nextId: "a1" }), /Kreis/);                 // a1 → a2 → b1 → b2 → a1
  assert.equal(p({ id: "b2", nextId: "" }), "");
  assert.match(p({ nextId: "eaaaa-x" }), /zentral/);                    // zentral nur auf zentral
  assert.equal(p({ id: "eaaaa-neu", owner: "acc-a", nextId: "eaaaa-x" }), "");
  assert.equal(p({ id: "eaaaa-neu", owner: "acc-a", nextId: "a1" }), ""); // eigener Pfad darf auf zentralen folgen
  assert.match(p({ id: "eaaaa-neu", owner: "acc-a", nextId: "ebbbb-y" }), /anderen Familie/);
});
test("Folgepfad: neuer Pfad ohne Id bildet keinen Kreis", () => {
  assert.equal(R.pathNextProblem({ id: "", lang: "it", owner: null, nextId: "a1", templates: all }), "");
});
test("Folgepfad: Auswahl enthält nur passende Pfade", () => {
  const ids = R.pathNextOptions({ id: "a2", lang: "it", owner: null, templates: all }).map(t => t.id);
  assert.deepEqual(plain(ids), ["b1", "b2"]);   // a1 würde einen Kreis bilden, a2 ist er selbst, es hat eine andere Sprache, eaaaa-x ist nicht zentral
  assert.ok(!ids.includes("a1") && !ids.includes("a2") && !ids.includes("es") && !ids.includes("eaaaa-x"));
  const own = R.pathNextOptions({ id: "eaaaa-neu", lang: "it", owner: "acc-a", templates: all }).map(t => t.id);
  assert.ok(own.includes("eaaaa-x") && own.includes("a1") && !own.includes("ebbbb-y") && !own.includes("es"));
});
test("Pfad-Datei: next_id nur, wenn mitgegeben", () => {
  const base = { id: "it-a1-reise", title: "T", lang: "it", level: "A1", goal: "reise", steps: [{ deck: "d", unit: "1" }] };
  const a = R.pathTemplateCheck(base, ["d"]); assert.equal(a.ok, true); assert.equal("next_id" in a.value, false);
  const b = R.pathTemplateCheck({ ...base, next_id: null }, ["d"]); assert.equal(b.value.next_id, null);
  const c = R.pathTemplateCheck({ ...base, next_id: " it-a2-reise " }, ["d"]); assert.equal(c.value.next_id, "it-a2-reise");
  assert.equal(R.pathTemplateCheck({ ...base, next_id: "it-a1-reise" }, ["d"]).ok, false);
  assert.equal(R.pathTemplateCheck({ ...base, next_id: "Groß Schrift" }, ["d"]).ok, false);
});
test("Texte: Kind und Eltern", () => {
  assert.match(R.pathAdvanceText("plan_limit", "kid"), /Elternteil/);
  assert.match(R.pathAdvanceText("plan_limit", "parent"), /Tarif/);
  assert.match(R.pathAdvanceText("not_visible", "kid"), /Eltern/);
  assert.match(R.pathAdvanceText("not_visible", "parent"), /sichtbar/);
  assert.equal(R.pathAdvanceText("", "kid"), "");
  assert.equal(R.pathAdvanceText(undefined, "parent"), "");
  assert.match(R.pathAdvancedText("A1", "A2"), /„A1“.*„A2“/);
  assert.ok(R.PATH_ADVANCED_DAYS >= 1);
});
test("Migration steht im Manifest und im Schema", () => {
  const sup = path.join(__dirname, "..", "supabase");
  assert.ok(fs.readFileSync(path.join(sup, "deploy", "manifest.txt"), "utf8").split("\n").includes("migration-pfad-ketten.sql"));
  const schema = fs.readFileSync(path.join(sup, "schema.sql"), "utf8");
  for (const needle of ["add column if not exists next_id", "function public.advance_path", "review_templates"]) assert.ok(schema.includes(needle), needle);
  assert.ok(fs.readFileSync(path.join(sup, "deploy", "probes.sql"), "utf8").includes("migration-pfad-ketten.sql"));
});

test("pathNextHint: Warte-Hinweis nur ohne Verbindung oder bei wartendem Lernstand", () => {
  const ctx = {}; require("vm").createContext(ctx);
  require("vm").runInContext(require("fs").readFileSync(__dirname + "/../js/shared/rules.js", "utf8"), ctx);
  assert.equal(ctx.pathNextHint(true, 0), "soon");
  assert.equal(ctx.pathNextHint(false, 0), "wait");
  assert.equal(ctx.pathNextHint(true, 2), "wait");
});
