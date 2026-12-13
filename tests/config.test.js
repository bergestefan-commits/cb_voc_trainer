// Tests für die Wahl der Umgebung in config.js (F40: live oder test).
// Läuft ohne Browser:  node --test "tests/*.test.js"
const test = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const fs = require("node:fs");
const path = require("node:path");

const SRC = fs.readFileSync(path.join(__dirname, "..", "config.js"), "utf8");

// config.js in einem Kontext laden, der wie der Browser aussieht.
function load(host, search, saved, testEnv){
  const store = saved == null ? {} : { "vh.env": saved };
  const window = {};
  const ctx = vm.createContext({
    window, location: { hostname: host, search: search || "" },
    localStorage: { getItem: k => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); } }
  });
  vm.runInContext(SRC, ctx, { filename: "config.js" });
  if (testEnv !== undefined) {
    // Testprojekt "eintragen" und neu wählen lassen.
    window.VOKABELHEFT_ENVS.test = testEnv || { supabaseUrl: "", supabaseAnonKey: "" };
    vm.runInContext(SRC.replace(/window\.VOKABELHEFT_ENVS = \{[\s\S]*?\n\};\n/, ""), ctx, { filename: "config.js" });
  }
  return { cfg: JSON.parse(JSON.stringify(window.VOKABELHEFT_CONFIG)), store, envs: window.VOKABELHEFT_ENVS };
}
const TEST = { supabaseUrl: "https://test.supabase.co", supabaseAnonKey: "sb_publishable_test" };

test("eingetragenes Testprojekt zeigt auf die lokale Supabase", () => {
  const { envs } = load("localhost", "");
  assert.match(envs.test.supabaseUrl, /^http:\/\/127\.0\.0\.1:54321$/);
  assert.ok(!/secret|service_role/.test(envs.test.supabaseAnonKey + envs.live.supabaseAnonKey));
});

test("im Internet gilt live, ohne Hinweis", () => {
  const { cfg, envs } = load("bergestefan-commits.github.io", "");
  assert.equal(cfg.env, "live");
  assert.equal(cfg.supabaseUrl, envs.live.supabaseUrl);
  assert.equal(cfg.storagePrefix, "vh.");
  assert.equal(cfg.testMissing, false);
  assert.equal(cfg.local, false);
  assert.equal(cfg.emailDomain, "vokabelheft.local");
});

test("lokal ohne eingetragenes Testprojekt: live, aber als fehlend markiert", () => {
  const { cfg } = load("localhost", "", null, null);
  assert.equal(cfg.env, "live");
  assert.equal(cfg.testMissing, true);
  assert.equal(cfg.storagePrefix, "vh.");
});

test("lokal mit Testprojekt: automatisch test, eigener Speicher", () => {
  for (const host of ["localhost", "127.0.0.1"]) {
    const { cfg } = load(host, "", null, TEST);
    assert.equal(cfg.env, "test");
    assert.equal(cfg.supabaseUrl, TEST.supabaseUrl);
    assert.equal(cfg.supabaseAnonKey, TEST.supabaseAnonKey);
    assert.equal(cfg.storagePrefix, "vh.test.");
    assert.equal(cfg.testMissing, false);
  }
});

test("?env=live lokal erzwingt live und wird gemerkt", () => {
  const { cfg, store } = load("localhost", "?env=live", null, TEST);
  assert.equal(cfg.env, "live");
  assert.equal(cfg.testMissing, false);
  assert.equal(store["vh.env"], "live");
});

test("gemerkte Wahl gilt ohne Parameter, Parameter schlägt gemerkte Wahl", () => {
  assert.equal(load("localhost", "", "live", TEST).cfg.env, "live");
  assert.equal(load("example.org", "", "test", TEST).cfg.env, "test");
  assert.equal(load("localhost", "?x=1&env=test", "live", TEST).cfg.env, "test");
});

test("unbekannte Werte werden ignoriert", () => {
  const { cfg, store } = load("example.org", "?env=prod", "quatsch", TEST);
  assert.equal(cfg.env, "live");
  assert.equal(store["vh.env"], "quatsch");
});

test("halb eingetragenes Testprojekt zählt als nicht eingerichtet", () => {
  const { cfg } = load("localhost", "", null, { supabaseUrl: "https://x.supabase.co", supabaseAnonKey: "" });
  assert.equal(cfg.env, "live");
  assert.equal(cfg.testMissing, true);
});
