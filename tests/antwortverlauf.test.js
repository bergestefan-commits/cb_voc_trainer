// Tests für den Antwortverlauf (F146a): Zeilenbau in js/shared/rules.js, Zusammenhang mit SQL und Datenschutztext.
const test = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..");
const ctx = vm.createContext({});
for (const f of ["js/shared/dates.js", "js/shared/rules.js"]) vm.runInContext(fs.readFileSync(path.join(root, f), "utf8"), ctx, { filename: f });
const R = vm.runInContext("({ answerErr, answerLogRow, answerLogTrim, ANSWER_LOG_FROM, ANSWER_LOG_LOCAL_MAX, ANSWER_LOG_KINDS, PRIVACY_VERSION })", ctx);

const now = new Date(2026, 11, 29, 14, 30, 0);
const base = () => ({ id: "x", wordId: "u1-cat", dir: "recall", kind: "due", res: "ok", before: { box: 3, last_seen: new Date(2026, 11, 22, 9).toISOString(), checks: 0 }, afterBox: 4, rep: 0, ms: 4250, sess: 5, pos: 2, now });

test("Fehlerart: grob, ohne Text", () => {
  assert.equal(R.answerErr("ok"), 0);
  assert.equal(R.answerErr("no", { skipped: true }), 1);
  assert.equal(R.answerErr("no", { empty: true }), 1);
  assert.equal(R.answerErr("near"), 2);
  assert.equal(R.answerErr("near", { accent: true }), 4);
  assert.equal(R.answerErr("no"), 3);
});

test("Zeile: Abstand, Überfälligkeit, Zeit in Zehntelsekunden, Stufen", () => {
  const r = R.answerLogRow(base());
  assert.equal(r.gap_days, 7);        // 22. bis 29.12.
  assert.equal(r.late_days, 0);       // Stufe 3 = 7 Tage, genau pünktlich
  assert.equal(r.box_before, 3); assert.equal(r.box_after, 4);
  assert.equal(r.ms, 43);
  assert.equal(r.err, 0); assert.equal(r.rep, 0); assert.equal(r.given_id, null);
  assert.equal(r.tz, -now.getTimezoneOffset());
  assert.equal(r.answered_at, now.toISOString());
});

test("Zeile: neues Wort hat keinen Abstand; Antwortzeit wird gekappt; Wiederholung bleibt erkennbar", () => {
  const r = R.answerLogRow({ ...base(), before: null, afterBox: 1, ms: 999999, rep: 1, res: "no" });
  assert.equal(r.box_before, 0); assert.equal(r.gap_days, null); assert.equal(r.late_days, null);
  assert.equal(r.ms, 600); assert.equal(r.rep, 1); assert.equal(r.err, 3);
});

test("Zeile: verspätet und vorgezogen", () => {
  const late = R.answerLogRow({ ...base(), before: { box: 2, last_seen: new Date(2026, 11, 20).toISOString(), checks: 0 } });
  assert.equal(late.late_days, 6);    // Stufe 2 = 3 Tage, fällig am 23.12., heute der 29.
  const early = R.answerLogRow({ ...base(), kind: "ahead", before: { box: 3, last_seen: new Date(2026, 11, 28).toISOString(), checks: 0 } });
  assert.equal(early.late_days, -6);
});

test("Zeile: Verwechslung nur mit anderem Wort, Übungsarten ohne Speicherung fallen weg", () => {
  assert.equal(R.answerLogRow({ ...base(), res: "no", givenId: "u1-dog" }).given_id, "u1-dog");
  assert.equal(R.answerLogRow({ ...base(), res: "no", givenId: "u1-cat" }).given_id, null);
  for (const kind of ["duel", "jump", "placement", "match"]) assert.equal(R.answerLogRow({ ...base(), kind }), null, kind);
  assert.equal(R.answerLogRow({ ...base(), dir: "match" }), null);
  assert.equal(R.answerLogRow({ ...base(), res: "maybe" }), null);
  assert.equal(R.answerLogRow({ ...base(), wordId: "" }), null);
});

test("Diktat und Puzzle: keine Stufen, aber Antwort und Zeit", () => {
  const r = R.answerLogRow({ ...base(), dir: "dictate", kind: "dictate", before: null });
  assert.equal(r.box_before, null); assert.equal(r.gap_days, null); assert.equal(r.ms, 43);
});

test("Warteschlange im Gerät ist begrenzt, die ältesten fallen weg", () => {
  const list = Array.from({ length: R.ANSWER_LOG_LOCAL_MAX + 5 }, (_, i) => i);
  const t = R.answerLogTrim(list);
  assert.equal(t.length, R.ANSWER_LOG_LOCAL_MAX); assert.equal(t[0], 5);
  assert.equal(R.answerLogTrim([1, 2]).length, 2);
});

test("Die Zeile enthält keinen getippten Text und nur erlaubte Spalten", () => {
  const keys = Object.keys(R.answerLogRow({ ...base(), typed: "geheim", text: "geheim" })).sort();
  assert.deepEqual(keys, ["answered_at", "box_after", "box_before", "dir", "err", "gap_days", "given_id", "id", "kind", "late_days", "ms", "pos", "rep", "res", "sess", "tz", "word_id"]);
  const sql = fs.readFileSync(path.join(root, "supabase", "migration-antwortverlauf.sql"), "utf8");
  for (const k of keys) assert.match(sql, new RegExp("\\b" + k + "\\b"), "Spalte " + k + " fehlt in der Migration");
});

test("Konstanten stimmen mit SQL, schema.sql und Datenschutztext überein", () => {
  const sql = fs.readFileSync(path.join(root, "supabase", "migration-antwortverlauf.sql"), "utf8");
  assert.ok(sql.includes("'" + R.ANSWER_LOG_FROM + "'"), "ANSWER_LOG_FROM steht nicht in answer_log_allowed()");
  assert.ok(R.PRIVACY_VERSION >= R.ANSWER_LOG_FROM, "Datenschutz-Version ist älter als der Start des Verlaufs");
  const schema = fs.readFileSync(path.join(root, "supabase", "schema.sql"), "utf8");
  assert.ok(schema.includes("create table if not exists public.answer_log"), "schema.sql enthält answer_log nicht");
  const ds = fs.readFileSync(path.join(root, "datenschutz.html"), "utf8");
  assert.match(ds, /Antwortverlauf/); assert.match(ds, /12 Monate/);
});

/* ---------- Hilfen aus check.js: Akzent-Fehler und Verwechslung, ohne den Text zu speichern ---------- */
const cctx = vm.createContext({});
for (const f of ["js/app/synonyms.js", "js/app/check.js"]) vm.runInContext(fs.readFileSync(path.join(root, f), "utf8"), cctx, { filename: f });
const C = vm.runInContext("({ nearIsAccent, confusedWith })", cctx);
const W = (id, en) => ({ id, en, de: "x" });

test("nearIsAccent: nur Akzent oder Schreibweise", () => {
  assert.equal(C.nearIsAccent("si", "sì", false), true);
  assert.equal(C.nearIsAccent("cafe", "café", false), true);
  assert.equal(C.nearIsAccent("kat", "cat", false), false);
  assert.equal(C.nearIsAccent("", "cat", false), false);
});
test("confusedWith: nur bei genau einem anderen Wort", () => {
  const list = [W("a", "cat"), W("b", "dog"), W("c", "dog / hound"), W("d", "bird")];
  assert.equal(C.confusedWith("bird", list[0], list, false), "d");
  assert.equal(C.confusedWith("Bird.", list[0], list, false), "d");
  assert.equal(C.confusedWith("dog", list[0], list, false), null);   // zwei Wörter passen: nicht eindeutig
  assert.equal(C.confusedWith("cat", list[0], list, false), null);   // das Wort selbst
  assert.equal(C.confusedWith("xyz", list[0], list, false), null);
  assert.equal(C.confusedWith("", list[0], list, false), null);
});
