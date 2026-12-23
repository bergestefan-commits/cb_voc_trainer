// F91: Manifest des Live-Deploys. Jede Migrationsdatei steht genau einmal (oder mit #n wiederholt) im Manifest,
// jeder Eintrag hat eine Datei, und das Workflow-Skript ist ausführbar.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const sup = path.join(__dirname, "..", "supabase");
const entries = fs.readFileSync(path.join(sup, "deploy", "manifest.txt"), "utf8")
  .split("\n").map(l => l.trim()).filter(l => l && !l.startsWith("#"));

test("Manifest: gültige Namen, keine doppelten Einträge, Dateien vorhanden", () => {
  assert.equal(new Set(entries).size, entries.length);
  for (const e of entries) {
    assert.match(e, /^migration-[a-z0-9-]+\.sql(#\d+)?$/, e);
    assert.ok(fs.existsSync(path.join(sup, e.split("#")[0])), e + " gibt es nicht");
  }
});

test("Manifest: jede Migrationsdatei ist eingetragen", () => {
  const files = fs.readdirSync(sup).filter(f => /^migration-.*\.sql$/.test(f));
  const listed = new Set(entries.map(e => e.split("#")[0]));
  for (const f of files) assert.ok(listed.has(f), f + " fehlt in supabase/deploy/manifest.txt");
});

test("migrate.sh ist ausführbar", () => {
  fs.accessSync(path.join(sup, "deploy", "migrate.sh"), fs.constants.X_OK);
});
