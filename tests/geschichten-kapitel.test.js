// Tests für F166 (Geschichten als Kapitel): storyChapters, storyLastSentence, storyChapterWindow, storyChapterNote, storySeriesClean
const test = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const fs = require("node:fs");
const path = require("node:path");

const ctx = vm.createContext({});
for (const f of ["js/shared/dates.js", "js/shared/verben.js", "js/shared/rules.js"]) vm.runInContext(fs.readFileSync(path.join(__dirname, "..", f), "utf8"), ctx, { filename: f });
const R = vm.runInContext(`({ storyChapters, storyNextChapter, storyLastSentence, storyChapterWindow, storyChapterNote, storySeriesClean })`, ctx);
const J = x => JSON.parse(JSON.stringify(x));

const st = (unit, extra) => Object.assign({ id: "s" + unit, deck_id: "d", unit: String(unit), title: "T" + unit, text: "Text " + unit + ".", status: "approved" }, extra);
const set = [st(3), st(1), st(2), st(10)];
const states = it => it.map(i => i.state).join(",");

test("Kapitel folgen der Reihenfolge der Units, nicht der Titel oder Ids", () => {
  const l = R.storyChapters(set, "d", {}, {});
  assert.deepEqual(J(l.map(i => i.story.unit)), ["1", "2", "3", "10"]);
  assert.deepEqual(J(l.map(i => i.n)), [1, 2, 3, 4]);
});
test("Unit-Namen und eigene Reihenfolge (deck_units.sort) zählen", () => {
  const meta = [{ deck_id: "d", unit: "10", sort: 0 }, { deck_id: "d", unit: "1", sort: 1 }];
  const l = R.storyChapters(set, "d", {}, {}, { meta });
  assert.equal(l[0].story.unit, "10");
});
test("nur das erste Kapitel ist offen, die anderen gesperrt", () => {
  const l = R.storyChapters(set, "d", {}, {});
  assert.equal(states(l), "open,locked,locked,locked");
  assert.deepEqual(J(l.map(i => i.why)), ["", "prev", "prev", "prev"]);
  assert.equal(R.storyNextChapter(l).story.unit, "1");
});
test("gelesenes Kapitel öffnet das nächste; richtige Antworten sind keine Bedingung", () => {
  const l = R.storyChapters(set, "d", { s1: 1 }, {});
  assert.equal(states(l), "read,open,locked,locked");
});
test("alles gelesen: kein offenes Kapitel mehr", () => {
  const l = R.storyChapters(set, "d", { s1: 1, s2: 1, s3: 1, s10: 1 }, {});
  assert.equal(states(l), "read,read,read,read");
  assert.equal(R.storyNextChapter(l), null);
});
test("Unit nicht begonnen: gesperrt wegen der Wörter, dahinter wegen des Kapitels davor", () => {
  const l = R.storyChapters(set, "d", { s1: 1 }, {}, { begun: u => u !== "2" });
  assert.equal(states(l), "read,locked,locked,locked");
  assert.deepEqual(J(l.map(i => i.why)), ["", "unit", "prev", "prev"]);
});
test("abgewählte Unit wird übersprungen und blockiert nichts", () => {
  const l = R.storyChapters(set, "d", { s1: 1 }, {}, { off: new Set(["2"]) });
  assert.equal(states(l), "read,skipped,open,locked");
  assert.equal(R.storyNextChapter(l).story.unit, "3");
});
test("übersprungenes Kapitel ganz am Anfang: das nächste ist offen", () => {
  const l = R.storyChapters(set, "d", {}, {}, { off: new Set(["1"]) });
  assert.equal(states(l), "skipped,open,locked,locked");
});
test("schon gelesenes Kapitel einer abgewählten Unit bleibt „gelesen“", () => {
  const l = R.storyChapters(set, "d", { s1: 1 }, {}, { off: new Set(["1"]) });
  assert.equal(l[0].state, "read");
});
test("Entwürfe und fremde Sets zählen nicht", () => {
  const l = R.storyChapters([st(1), st(2, { status: "draft" }), st(3, { deck_id: "x" })], "d", {}, {});
  assert.equal(l.length, 1);
});
test("neues Kapitel hinten dran: gelesene bleiben, das neue öffnet sich", () => {
  const l = R.storyChapters([...set, st(11)], "d", { s1: 1, s2: 1, s3: 1, s10: 1 }, {});
  assert.equal(states(l), "read,read,read,read,open");
});
test("Rückblick: letzter Satz, auch mit Anführungszeichen und lang", () => {
  assert.equal(R.storyLastSentence("It is a key. \"That's my name,\" says Ben. \"But it isn't my key ...\""), "\"But it isn't my key ...\"");
  assert.equal(R.storyLastSentence("One. Two!  Three?"), "Three?");
  assert.equal(R.storyLastSentence("ohne Punkt"), "ohne Punkt");
  assert.equal(R.storyLastSentence(""), "");
  assert.ok(R.storyLastSentence("x".repeat(400)).length <= 160);
});
test("38 Kapitel bleiben übersichtlich: gelesene klappen ein, von den gesperrten nur zwei", () => {
  const many = Array.from({ length: 38 }, (_, i) => st(i + 1));
  const seen = {}; for (let i = 1; i <= 12; i++) seen["s" + i] = 1;
  const l = R.storyChapters(many, "d", seen, {});
  const w = R.storyChapterWindow(l, false);
  assert.equal(w.hiddenRead, 9);
  assert.equal(w.hiddenLocked, 38 - 12 - 1 - 2);
  assert.equal(w.shown.length, 3 + 1 + 2);
  assert.equal(R.storyChapterWindow(l, true).hiddenRead, 0);
});
test("Texte unter dem Kapitel", () => {
  const l = R.storyChapters(set, "d", { s1: 1 }, {}, { begun: u => u !== "2", off: new Set(["3"]) });
  assert.match(R.storyChapterNote(l[0], "Unit 1"), /Gelesen/);
  assert.match(R.storyChapterNote(l[1], "Unit 2"), /Wörter aus Unit 2/);
  assert.match(R.storyChapterNote(l[2], "Unit 3"), /Übersprungen/);
  assert.match(R.storyChapterNote(l[3], "Unit 10"), /davor/);
  assert.match(R.storyChapterNote(R.storyChapters(set, "d", {}, {})[0], "Unit 1"), /Neu/);
});
test("Serientitel wird gesäubert und gekürzt", () => {
  assert.equal(R.storySeriesClean("  The   Secret\nKey "), "The Secret Key");
  assert.equal(R.storySeriesClean(null), "");
  assert.equal(R.storySeriesClean("x".repeat(100)).length, 60);
});
