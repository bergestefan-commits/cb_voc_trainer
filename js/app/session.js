// Vokabelheft – Übungsrunden: Rundenaufbau, Karten (Multiple Choice / Tippen), Bewertung,
// Wiederholung am Rundenende, Lernstand fortschreiben, Ergebnisseite, Aussprache.
// Braucht vorher: js/shared/*, js/app/check.js, model.js, rewards.js, sync.js, views.js.

/* ---------- session ---------- */
// Eine Runde ist eine Liste von Karten {w, dir, rep}. rep > 0 = Wiederholung am Rundenende (nur Übung).
let S = null;
const shuffle = a => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
function pickRound(kind, dir, path){
  if (kind === "due") {
    // am längsten überfällige zuerst, bei Gleichstand niedrige Stufen zuerst;
    // dasselbe Wort kommt in einer Runde nur in einer Richtung
    const cards = dueFor(dir || "mixed", null, path && path.off ? path.off : unitsOff).sort((a, b) => dueDayOf(row(a.w, a.dir)) - dueDayOf(row(b.w, b.dir)) || boxOf(a.w, a.dir) - boxOf(b.w, b.dir));
    const seen = new Set(), list = [];
    const cap = path && path.limit ? Math.min(DUE_ROUND, path.limit) : DUE_ROUND;   // F188: Aufwärmen/Wiederholen der Tageseinheit nimmt nur einen Teil
    for (const c of cards) { if (list.length >= cap) break; if (seen.has(c.w.id)) continue; seen.add(c.w.id); list.push({ ...c, dir: cardDirFor(c.w, c.dir), rep: 0 }); }   // F158: bei Verben ggf. die Formen-Karte
    return shuffle(list);
  }
  if (kind === "new") {   // in Buch-Reihenfolge, höchstens NEW_ROUND pro Runde; im Pfad aus den freigegebenen Units, höchstens path.max
    const pool = path && path.newPath ? pathNewPool(path.deck) : newPool();
    return pool.slice(0, newRoundSize(Math.min(newLeft(), path && path.max != null ? path.max : Infinity), pool.length)).map(w => ({ w, dir: "recognize", rep: 0 })); }
  // F87c: im Lernpfad kommen Diktat und Puzzle nur mit Wörtern der aktuellen Unit (path.pool)
  if (kind === "dictate") return listenPausedNow() ? [] : dictCardsOf(path ? path.pool.filter(w => !isCloze(w)) : wordPool(), v => boxOf(v, "recall"), Math.random);
  if (kind === "puzzle") return puzzleCardsOf(path ? path.pool : freePool(), v => boxOf(v, "recall"), Math.random);
  if (kind === "tempo") return tempoCardsOf(wordPool(), v => boxOf(v, "recognize"), Math.random);   // F96
  if (kind === "match") return matchBoardsOf(wordPool(), v => boxOf(v, "recall"), Math.random, w => senses(w.de));   // F52
  if (kind === "ahead") return shuffle(aheadCards().map(c => ({ ...c, rep: 0 })));
  if (kind === "duel") return shuffle((path && path.words || []).map(w => ({ w, dir: "recognize", rep: 0 })));   // F64
  if (kind === "check") return ((path && path.cards) || []).map(c => ({ w: c.w, dir: c.dir, rep: 0 }));   // F145: Unit-/Etappen-Check, Karten vorher gewählt
  if (kind === "jump" || kind === "placement") return shuffle((path && path.words || []).map(w => ({ w, dir: "recognize", rep: 0 })));   // F123: Sprungtest, F103: Einstufung, Wörter vorher gewählt
  if (kind === "conj") return conjCardsOf(conjEntries(), Math.random, curDeck().lang);   // F162: Konjugieren
  if (kind === "pattern") return patternCardsOf(patternEntries(), Math.random);   // F158: Muster-Runde
  if (kind === "hard") return shuffle(hardCardsOf(hardEntries(), unitsOff).map(c => ({ ...c, rep: 0 })));
  return [];
}
// F163: Einlagen (Diktat, Puzzle, Paare finden) in der gemischten Wiederholung; Schalter „Auflockerung“ im Profil, lokal je Person, Standard an
const extrasOn = () => !!user && LS.get("u." + user.id + ".extras", 1) !== 0;
function setExtras(on){ if (user) LS.set("u." + user.id + ".extras", on ? 1 : 0); }
$("extrasToggle").onchange = e => setExtras(e.target.checked);
function withExtras(round){ return extrasInsert(round, { rnd: Math.random }); }
// F163: Platzhalter der Einlage erst jetzt füllen, mit Wörtern, die in dieser Runde schon richtig waren (nichts, was noch kommt)
function resolveExtra(){
  const pool = S.results.filter(r => r.res === "ok").map(r => r.w), used = S.extraUsed || (S.extraUsed = new Set());
  const c = extraResolve(S.round[S.i], pool, used, { dictate: canSpeak && !listenPausedNow(), isCloze, recallBox: v => boxOf(v, "recall"), senses: w => senses(w.de), rnd: Math.random });
  if (!c) { S.round.splice(S.i, 1); return false; }
  (c.words || [c.w]).forEach(w => used.add(w.id));
  S.round[S.i] = c; return true;
}
function start(kind, dir, path){
  resultAgain = null;
  let round = pickRound(kind, dir, path); if (!round.length) return;
  if (kind === "due" && !path && (dir || "mixed") === "mixed" && extrasOn()) round = withExtras(round);
  S = { kind, dir: dir || null, path: path || null, round, i: 0, extraPts: 0, results: [], dayDone: false, milestone: 0, answered: false, sess: Math.floor(Math.random() * 2147483647), starsBefore: starsByUnit(), levelBefore: levelOf(totalPoints()), jokersBefore: jokers(), combo: 0, praiseLast: {}, repeatNoted: false };
  show("session"); renderCard();
  if (kind === "tempo") startTempoClock();
}
// F96 Tempo-Runde: Uhr läuft ab der ersten Karte, bei Ablauf endet die Runde (schon beantwortete Karten zählen).
function stopTempoClock(){ if (tempoTimer) { clearInterval(tempoTimer); tempoTimer = null; } }
let tempoTimer = null;
function startTempoClock(){
  stopTempoClock();
  const end = Date.now() + TEMPO_SECONDS * 1000, mine = S;
  S.tempoEnd = end;
  const tick = () => {
    if (S !== mine || !S || S.kind !== "tempo") return stopTempoClock();
    const left = Math.max(0, end - Date.now());
    $("bar").style.width = (left / (TEMPO_SECONDS * 1000) * 100) + "%";
    $("counter").textContent = "Tempo · noch " + Math.ceil(left / 1000) + " s · " + S.results.filter(r => r.res === "ok").length + " richtig";
    if (!left) { stopTempoClock(); finish(); }
  };
  tempoTimer = setInterval(tick, 200); tick();
}
// Die Wahl oben (Gemischt / Schreiben / Erkennen) merkt sich nur die Variante, gestartet wird mit „Los geht’s“.
for (const v of DUE_DIRS) $("due-" + v).onclick = () => {
  dueDir = v; if (user) LS.set("u." + user.id + ".duedir", v);
  renderHome();
};
$("dueGo").onclick = () => start("due", $("dueGo").dataset.dir || dueDir);
$("startNew").onclick = () => start("new");
$("startHard").onclick = () => start("hard");
$("startConj").onclick = () => start("conj");   // F162
$("startPattern").onclick = () => start("pattern");   // F158
$("startAhead").onclick = () => start("ahead");
$("startDict").onclick = () => start("dictate");
$("startPuzzle").onclick = () => start("puzzle");
$("startMatch").onclick = () => start("match");
$("startTempo").onclick = () => start("tempo");
// F113: Hörübungen für 15 Minuten aussetzen. Schon beantwortete Karten sind gespeichert, nichts wird bestraft.
$("noListen").onclick = () => {
  if (!S) return;
  if (S.kind === "due" && S.round[S.i] && S.round[S.i].extra) {   // F163: nur die Einlagen mit Hören fallen weg, die Runde geht weiter
    setListenPause(true);
    S.round.splice(S.i, 1);   // diese Einlage entfällt; spätere nehmen wegen der Hörpause kein Diktat mehr
    if (S.i >= S.round.length) return finish();
    return renderCard();
  }
  if (S.kind !== "dictate") return;
  setListenPause(true); S = null; flush(); show("practice"); renderHome();
};
$("quit").onclick = () => { stopTempoClock(); S = null; flush(); show("practice"); };

function renderCard(){
  while (S.round[S.i] && S.round[S.i].pending && !resolveExtra()) {}   // F163: Einlage ohne passende Wörter entfällt
  if (S.i >= S.round.length) return finish();
  const c = S.round[S.i], w = c.w;
  const kind = S.kind === "due" ? "Wiederholen" : S.kind === "new" ? "Neu" : S.kind === "hard" ? "Schwierig" : S.kind === "pattern" ? "Muster" : S.kind === "conj" ? "Konjugieren" : S.kind === "ahead" ? "Vorziehen" : S.kind === "jump" ? "Sprungtest" : S.kind === "placement" ? "Einstufung" : S.kind === "check" ? "Check" : S.kind === "dictate" ? "Hör-Diktat" : S.kind === "puzzle" ? "Satz-Puzzle" : S.kind === "match" ? "Paare finden" : S.kind === "tempo" ? "Tempo" : S.kind === "duel" ? "Duell" : "Frei";
  // Langzeit-Check (F05): gelerntes Wort kommt nach langer Pause zurück
  const label = c.rep ? "Nochmal" : c.extra ? "Zwischendurch" : S.kind === "due" && checkCard(w, c.dir) ? "Langzeit-Check" : kind;
  if (S.kind !== "tempo") {   // in der Tempo-Runde zeigt die Uhr den Rest
    $("counter").textContent = label + " · " + (S.i + 1) + " von " + S.round.length;
    $("bar").style.width = (S.i / S.round.length * 100) + "%";
  }
  paintCombo();
  // A3: Wenn die Wiederholung der falschen Karten beginnt, kurz sagen, was jetzt kommt
  const rm = $("roundMsg"); rm.hidden = !(c.rep && !S.repeatNoted); if (c.rep && !S.repeatNoted) { rm.textContent = REPEAT_NOTE; S.repeatNoted = true; }
  $("feedback").hidden = true; $("next").hidden = true; $("hint").hidden = true;
  $("example").hidden = true; $("exampleSpeak").hidden = true;
  $("writeForm").hidden = true; $("mcBox").hidden = true; $("puzzleArea").hidden = true; $("matchArea").hidden = true;
  $("answer2").hidden = true; $("answer2").value = "";
  S.answered = false; S.t0 = Date.now(); S.picked = null; S.logInfo = null; S.puzzle = null; S.match = null; $("prompt").closest(".card").hidden = false;
  $("speakSlow").hidden = true; $("noListen").hidden = true;
  if (isConjDir(c.dir)) c.ctyped = conjTyped(row(w, c.dir));   // F162: Konjugieren: ab Stufe CONJ_TYPE_FROM tippen, davor auswählen
  if (c.dir === "forms") c.ftyped = formsTyped(row(w, "forms"));   // F158: Formen-Karte: tippen (ab Stufe FORMS_TYPE_FROM) oder Paar wählen
  // F112/D5: das Fremdwort auf der Erkennen-Karte ist antippbar (es steht ja schon da); bei Abrufen, Diktat und Puzzle nie
  tapPrompt(c.dir === "recognize" && !isCloze(w) ? w.en : null);
  if (c.dir === "match") {
    // Paare finden (F52): links Fremdwörter, rechts deutsche Bedeutungen, Paare antippen (Tasten 1–4 links, 5–8 rechts)
    $("prompt").closest(".card").hidden = true; $("speak").hidden = true;
    const ws = c.words;
    S.match = { words: ws, left: shuffle(ws), right: shuffle(ws), done: new Set(), errors: new Set(), mistakes: 0, sel: null, t0: Date.now() };
    $("matchArea").hidden = false; paintMatch();
  } else if (c.dir === "puzzle") {
    // Satz-Puzzle (F91b): deutschen Satz lesen, den Satz der Fremdsprache aus Wortkarten legen
    $("cardLabel").textContent = "Setz den Satz auf " + curDeck().lang_name + " zusammen.";
    const ps = c.s || (c.s = pickSentence(sentencesOfWord(w, sentenceBank).filter(s => puzzleTokens(s.text)), rowCount(w), true) || { text: w.example, text_de: w.example_de });
    $("prompt").textContent = ps.text_de;
    $("speak").hidden = true;
    const t = puzzleTokens(ps.text);
    // F114: ein bis zwei falsche Karten aus anderen Sätzen des Sets; fehlen andere Sätze, bleibt es wie bisher
    const others = words().filter(v => v.id !== w.id).flatMap(v => (puzzleTokens(v.example) || { tokens: [] }).tokens);
    const decoys = puzzleDecoys(t.tokens, others, puzzleDecoyCount(t.tokens.length), Math.random);
    S.puzzle = { tokens: t.tokens, end: t.end, cards: t.tokens.concat(decoys), extra: decoys.length, order: puzzleOrder(t.tokens, Math.random, decoys.length), placed: [] };
    $("puzzleExtra").hidden = !decoys.length;
    $("puzzleExtra").textContent = decoys.length === 1 ? "Eine Karte gehört nicht zum Satz." : decoys.length + " Karten gehören nicht zum Satz.";
    $("puzzleArea").hidden = false; paintPuzzle();
  } else if (c.dir === "dictate") {
    // Hör-Diktat (F51): Fremdwort hören und tippen, das Deutsche erscheint erst nach der Antwort
    $("cardLabel").textContent = "Hör gut zu und schreib das Wort auf " + curDeck().lang_name + ".";
    $("prompt").textContent = "🔊";
    $("speak").hidden = false; $("speak").textContent = "▶ Nochmal anhören"; $("speakSlow").hidden = false; $("noListen").hidden = false;
    $("writeForm").hidden = false;
    $("answer").placeholder = "Was hörst du? …";
    $("answer").value = ""; $("answer").disabled = false; $("check").disabled = false; $("skip").disabled = false;
    setTimeout(() => { $("answer").focus(); speak(w.en); }, 30);
  } else if (c.dir === "recall" && isCloze(w)) {
    // F18 Abrufen: Satz mit Lücke sehen, die Lösung tippen (Übersetzung als Hilfe)
    $("cardLabel").textContent = "Was gehört in die Lücke?";
    $("prompt").textContent = w.cloze;
    if (w.de) { $("hint").textContent = "Auf Deutsch: " + w.de; $("hint").hidden = false; }
    $("speak").hidden = true; $("speak").textContent = "▶ Anhören";
    $("answer").placeholder = "In die Lücke …";
    $("writeForm").hidden = false;
    $("answer").value = ""; $("answer").disabled = false; $("check").disabled = false; $("skip").disabled = false;
    setTimeout(() => $("answer").focus(), 30);
  } else if (isConjDir(c.dir)) {
    // F162 Konjugieren: Grundform, Person und Zeit sehen, die Form wählen oder tippen
    const tn = conjTenseOf(c.dir), table = conjTable(w, tn.id, curDeck().lang), fp = (CONJ_PRONOUN[conjLang(curDeck().lang)] || [])[c.p];
    $("cardLabel").textContent = "Wie heißt die Form im " + tn.name + "?";
    $("prompt").textContent = w.en + " – " + CONJ_DE[c.p] + (fp ? " (" + fp + ")" : "");
    $("hint").textContent = "Bedeutung: " + w.de; $("hint").hidden = false;
    $("speak").hidden = true; $("speak").textContent = "▶ Anhören";
    if (c.ctyped) {
      $("answer").placeholder = "Form für „" + CONJ_DE[c.p] + "“ …"; $("writeForm").hidden = false;
      $("answer").value = ""; $("answer").disabled = false; $("check").disabled = false; $("skip").disabled = false;
      setTimeout(() => $("answer").focus(), 30);
    } else {
      const cc = conjChoices(table, c.p, MC_OPTIONS, Math.random), box = $("choices"); box.innerHTML = "";
      cc.list.forEach((t, i) => {
        const b = document.createElement("button"); b.type = "button"; b.className = "choice"; b.id = "choice-" + i;
        b.dataset.right = t === cc.right ? "1" : ""; b.textContent = t;
        b.onclick = () => { if (S.answered) return; markChoices(b); grade(t === cc.right ? "ok" : "no"); };
        box.append(b);
      });
      $("mcSkip").disabled = false; $("mcBox").hidden = false;
    }
  } else if (c.dir === "forms" && c.ftyped) {
    // F06/F158 Formen tippen: Grundform und Deutsch sehen, Simple Past und Past Participle tippen
    const vl = verbLabels();   // F161: Beschriftung je Sprache des Sets
    $("cardLabel").textContent = vl.q;
    $("prompt").textContent = w.en + " (" + w.de + ")";
    $("speak").hidden = true; $("speak").textContent = "▶ Anhören";
    $("answer").placeholder = vl.ph1; $("answer2").placeholder = vl.ph2; $("answer2").hidden = false;
    $("writeForm").hidden = false;
    $("answer").value = ""; $("answer").disabled = false; $("answer2").disabled = false; $("check").disabled = false; $("skip").disabled = false;
    setTimeout(() => $("answer").focus(), 30);
  } else if (c.dir === "recall") {
    // Abrufen: Deutsch sehen, Fremdwort tippen
    $("cardLabel").textContent = "Was heißt das auf " + curDeck().lang_name + "?";
    $("answer").placeholder = "Auf " + curDeck().lang_name + " …";
    $("prompt").textContent = w.de;
    if (w.hint) { $("hint").textContent = w.hint; $("hint").hidden = false; }
    $("speak").hidden = true; $("speak").textContent = "▶ Anhören";
    $("writeForm").hidden = false;
    $("answer").value = ""; $("answer").disabled = false; $("check").disabled = false; $("skip").disabled = false;
    setTimeout(() => $("answer").focus(), 30);
  } else {
    // Erkennen: Fremdwort sehen (und hören), deutsche Bedeutung auswählen
    const cloze = isCloze(w);   // F18: Lückensatz, aus Lösungen anderer Sätze die richtige wählen
    const verb = c.dir === "forms";   // F06/F158: Formen-Karte: die richtigen Formen (Simple Past – Past Participle) auswählen
    $("cardLabel").textContent = cloze ? "Was gehört in die Lücke?" : verb ? verbLabels().qPick : "Was heißt das auf Deutsch?";
    $("prompt").textContent = cloze ? w.cloze : verb ? w.en + " (" + w.de + ")" : w.en;
    if (cloze && w.de) { $("hint").textContent = "Auf Deutsch: " + w.de; $("hint").hidden = false; }
    if (verb && boxOf(w, "forms") <= 1) { const ph = patternLine(w); if (ph) { $("hint").textContent = ph; $("hint").hidden = false; } }   // F158: neue Verben zuerst mit ihrer Familie
    $("speak").textContent = "▶ Anhören"; $("speak").hidden = cloze || !canSpeak;
    const box = $("choices"); box.innerHTML = "";
    if (cloze) {
      const cc = clozeChoices(w, words(), MC_OPTIONS, Math.random, isEnglish());
      cc.list.forEach((t, i) => {
        const b = document.createElement("button"); b.type = "button"; b.className = "choice"; b.id = "choice-" + i;
        b.dataset.right = t === cc.right ? "1" : "";
        b.textContent = t;
        b.onclick = () => { if (S.answered) return; markChoices(b); grade(t === cc.right ? "ok" : "no"); };
        box.append(b);
      });
    } else if (verb) {
      const vc = verbChoices(w, words(), MC_OPTIONS, Math.random);
      vc.list.forEach((t, i) => {
        const b = document.createElement("button"); b.type = "button"; b.className = "choice"; b.id = "choice-" + i;
        b.dataset.right = t === vc.right ? "1" : "";
        b.textContent = t;
        b.onclick = () => { if (S.answered) return; markChoices(b); grade(t === vc.right ? "ok" : "no"); };
        box.append(b);
      });
    } else choicesFor(w).forEach((v, i) => {
      const b = document.createElement("button"); b.type = "button"; b.className = "choice"; b.id = "choice-" + i;
      b.dataset.right = v.id === w.id ? "1" : "";
      b.textContent = v.de;
      b.onclick = () => { if (S.answered) return; S.picked = v.id; markChoices(b); grade(v.id === w.id ? "ok" : "no"); };
      box.append(b);
    });
    $("mcSkip").disabled = false;
    $("mcBox").hidden = false;
  }
  showExample(c, false);
}
// F112: Wörter im Satz antippen und vorlesen. Nur dort, wo der Satz sowieso sichtbar ist (exampleVisible in rules.js),
// und nur das angetippte Wort. Ohne Sprachausgabe bleibt es normaler Text.
// F165: Mit gloss = true zeigt ein Tipp zusätzlich die deutsche Bedeutung in einer Blase (nur dort, wo sie nichts verrät: nach der Antwort, in der Geschichte, in der Wörterliste).
function fillExample(el, text, gloss){
  el.textContent = ""; hideGloss();
  const parts = sentenceParts(text), src = gloss ? glossSrc() : null;
  parts.forEach((p, i) => {
    const hit = src ? glossLookup(parts, i, src) : null;
    if (!p.say || (!canSpeak && !hit)) { el.append(document.createTextNode(p.t)); return; }
    const b = document.createElement("button"); b.type = "button"; b.className = "tapword"; b.textContent = p.t;
    b.setAttribute("aria-label", p.say + (hit ? " – Bedeutung zeigen" : "") + (canSpeak ? (hit ? " und anhören" : " anhören") : ""));
    b.onclick = () => { if (canSpeak) speak(p.say, true); if (hit) showGloss(b, hit); else hideGloss(); };
    el.append(b);
  });
}
function tapPrompt(word){
  const el = $("prompt"), on = !!word && canSpeak;
  el.classList.toggle("tappable", on);
  if (on) { el.setAttribute("role", "button"); el.tabIndex = 0; el.onclick = () => speak(word); el.onkeydown = e => { if (e.key === " ") { e.preventDefault(); speak(word); } }; }
  else { el.removeAttribute("role"); el.removeAttribute("tabindex"); el.onclick = null; el.onkeydown = null; }
}
// F57: Beispielsatz zeigen, wenn exampleVisible (rules.js) es erlaubt; ohne Satz bleibt alles wie vorher
function showExample(c, answered){
  if (c.dir === "match" || isConjDir(c.dir)) { $("example").hidden = true; $("exampleSpeak").hidden = true; return; }
  if (c.dir === "puzzle") { $("example").hidden = true; $("exampleSpeak").hidden = !answered || !canSpeak; return; }   // der Satz steht im Ergebnis
  if (!c.s) { const all = sentencesOfWord(c.w, sentenceBank); c.s = pickSentence(c.dir === "forms" ? verbSentencesFor(c.w, all) : all, rowCount(c.w)); }   // F158: bei Formen ein Satz mit den Formen
  const on = !!(c.s && c.s.text) && exampleVisible(S.kind, c.dir, answered);
  $("example").hidden = !on;
  if (on) fillExample($("example"), c.s.text, !!answered);   // F165: Bedeutung erst nach der Antwort
  $("exampleSpeak").hidden = !on || !canSpeak;
}
// F52: Paare finden. M.sel = { side: "l"|"r", id } = angetippte Karte, M.done = gefundene Wort-ids, M.errors = Wörter mit einer falschen Zuordnung.
function paintMatch(flash){
  const M = S.match, side = (key, list, text) => {
    const box = $(key); box.innerHTML = "";
    list.forEach((w, i) => {
      const b = document.createElement("button"); b.type = "button"; b.className = "tile matchTile"; b.textContent = text(w);
      b.dataset.key = (key === "matchLeft" ? i + 1 : i + 1 + MATCH_PAIRS);
      b.setAttribute("aria-label", (b.dataset.key) + ". " + text(w));
      if (M.done.has(w.id)) { b.disabled = true; b.classList.add("right"); }
      else if (M.sel && M.sel.side === (key === "matchLeft" ? "l" : "r") && M.sel.id === w.id) b.classList.add("picked");
      if (flash && flash[key === "matchLeft" ? "l" : "r"] === w.id) b.classList.add("wrong");
      b.onclick = () => matchTap(key === "matchLeft" ? "l" : "r", w);
      box.append(b);
    });
  };
  side("matchLeft", M.left, w => w.en.split(" / ")[0]);
  side("matchRight", M.right, w => w.de);
}
function matchTap(sd, w){
  const M = S && S.match; if (!M || S.answered || M.done.has(w.id)) return;
  if (sd === "l" && canSpeak) speak(w.en);   // das Fremdwort gleich hören
  if (!M.sel || M.sel.side === sd) { M.sel = (M.sel && M.sel.side === sd && M.sel.id === w.id) ? null : { side: sd, id: w.id }; paintMatch(); return; }
  const other = M.sel.id; M.sel = null;
  if (other === w.id) {
    M.done.add(w.id); paintMatch();
    if (M.done.size === M.words.length) matchFinish();
    return;
  }
  M.mistakes++; M.errors.add(other); M.errors.add(w.id);
  paintMatch(sd === "r" ? { l: other, r: w.id } : { l: w.id, r: other });   // beide falsch angetippten Karten kurz rot
  setTimeout(() => { if (S && S.match === M && !S.answered) paintMatch(); }, 600);
}
function matchFinish(){
  const M = S.match, sec = Math.max(1, Math.round((Date.now() - M.t0) / 1000));
  S.answered = true;
  const fb = $("feedback"); fb.hidden = false; fb.className = "feedback " + (M.mistakes ? "near" : "ok");
  fb.textContent = (M.mistakes ? "Alle Paare gefunden! " + M.mistakes + (M.mistakes === 1 ? " Fehlversuch" : " Fehlversuche") + "." : "Alle Paare gefunden, ohne Fehler!") + " In " + sec + (sec === 1 ? " Sekunde." : " Sekunden.");
  if (!S.round[S.i].extra) S.combo = M.mistakes ? 0 : S.combo + 1;   // F163: Einlagen lassen die Serie unverändert
  paintCombo();
  $("next").hidden = false; setTimeout(() => $("next").focus(), 30);
  for (const x of matchResultOf(M.words, M.errors)) record({ w: x.w, dir: "match", rep: 0, extra: !!S.round[S.i].extra }, x.res);
}
// F91b: Wortkarten zeichnen. S.puzzle.placed = Plätze (Index in order) in der Reihenfolge, wie das Kind sie gelegt hat.
function paintPuzzle(result){
  const P = S.puzzle, line = $("puzzleLine"), pool = $("puzzlePool");
  line.innerHTML = ""; pool.innerHTML = "";
  P.placed.forEach((slot, pos) => {
    const b = document.createElement("button"); b.type = "button"; b.className = "tile"; b.textContent = P.cards[P.order[slot]];
    if (result) { b.disabled = true; b.classList.add(result.skipped ? "shown" : result.wrong.includes(pos) ? "wrong" : "right"); }
    else b.onclick = () => { if (S.answered) return; P.placed.splice(pos, 1); paintPuzzle(); };
    line.append(b);
  });
  if (P.end) { const e = document.createElement("span"); e.className = "puzzleEnd"; e.textContent = P.end; line.append(e); }
  P.order.forEach((tokenIdx, slot) => {
    if (P.placed.includes(slot)) return;
    const b = document.createElement("button"); b.type = "button"; b.className = "tile"; b.textContent = P.cards[tokenIdx];
    b.disabled = !!result || P.placed.length >= P.tokens.length;   // F114: höchstens so viele Karten legen, wie der Satz Wörter hat
    b.onclick = () => { if (S.answered || P.placed.length >= P.tokens.length) return; P.placed.push(slot); paintPuzzle(); };
    pool.append(b);
  });
  $("puzzleCheck").disabled = !!result || P.placed.length !== P.tokens.length;
  $("puzzleReset").disabled = !!result || !P.placed.length;
  $("puzzleSkip").disabled = !!result;
}
$("puzzleReset").onclick = () => { if (S.answered || !S.puzzle) return; S.puzzle.placed = []; paintPuzzle(); };
$("puzzleCheck").onclick = () => {
  if (S.answered || !S.puzzle || S.puzzle.placed.length !== S.puzzle.tokens.length) return;
  const P = S.puzzle, placedTokens = P.placed.map(slot => P.cards[P.order[slot]]);
  const j = puzzleJudge(placedTokens, P.tokens);
  grade(j.res, j);
};
$("puzzleSkip").onclick = () => {
  if (S.answered || !S.puzzle) return;
  // Weiß ich nicht: die Karten des Satzes in richtiger Reihenfolge legen (falsche Karten bleiben liegen), die Lösung zeigt der Hinweis
  const P = S.puzzle; P.placed = P.tokens.map((_, i) => P.order.indexOf(i));
  grade("no", { res: "no", wrong: P.placed.map((_, i) => i), skipped: true });
};
// F108: Rückmeldungs-Anfang wechselt, nie zweimal derselbe hintereinander; bei 5, 10 … in Folge eine Zwischenmeldung
function praise(res){
  const i = praiseIndex(res, S.praiseLast[res]); S.praiseLast[res] = i;
  return praiseText(res, i);
}
function comboAfter(fb){
  paintCombo();
  if (S.round[S.i] && S.round[S.i].extra) return;   // F163
  const n = comboNote(S.combo);
  if (n) fb.insertAdjacentHTML("beforeend", '<span class="comboNote">' + esc(n) + "</span>");
}
function paintCombo(){
  const n = S.combo, lab = comboLabel(n);
  $("combo").textContent = lab; $("combo").hidden = !lab;
  $("bar").className = "lv" + comboLevel(n);
}
function markChoices(chosen){
  for (const b of $("choices").children) {
    b.disabled = true;
    if (b.dataset.right) b.classList.add("right");
    else if (b === chosen) b.classList.add("wrong");
  }
  $("mcSkip").disabled = true;
}
$("speak").onclick = () => { const w = S.round[S.i].w; if (isConjDir(S.round[S.i].dir)) { if (S.answered) speak(conjTable(w, conjTenseOf(S.round[S.i].dir).id, curDeck().lang)[S.round[S.i].p].split("/")[0].trim(), true, .8); } else if (isCloze(w)) speak(clozeFill(w), true); else if (S.round[S.i].dir === "forms" && S.answered) speak(verbSpeech(w), true, .8); else speak(w.en); };   // F158: nach der Antwort alle drei Formen   // F18: der ganze Satz mit Lösung
$("speakSlow").onclick = () => speak(S.round[S.i].w.en, false, .6);
$("exampleSpeak").onclick = () => speak((S.round[S.i].s || S.round[S.i].w).text || S.round[S.i].w.example, true);
$("writeForm").onsubmit = e => {
  e.preventDefault(); if (S.answered || !$("answer").value.trim()) return;
  const c = S.round[S.i];
  if (c.dir === "forms" && c.ftyped) {   // F06/F158: beide Formen nötig
    if (!$("answer2").value.trim()) { $("answer2").focus(); return; }
    grade(verbJudge($("answer").value, $("answer2").value, c.w)); return;
  }
  if (isConjDir(c.dir)) { const cf = conjFor(curDeck().lang, c.w.en); grade(judge(conjStripInput(curDeck().lang, c.p, $("answer").value, cf && cf.refl), conjTable(c.w, conjTenseOf(c.dir).id, curDeck().lang)[c.p])); return; }   // F162
  grade(judge($("answer").value, c.w.en));
};
$("skip").onclick = () => { if (!S.answered) grade("no", null, true); };
$("mcSkip").onclick = () => { if (S.answered) return; markChoices(null); grade("no", null, true); };
// F96: in der Tempo-Runde gibt es keine Pause: kurze Rückmeldung an den Knöpfen, dann geht es von selbst weiter.
function tempoGrade(res){
  const c = S.round[S.i], mine = S;
  S.answered = true; S.combo = res === "ok" ? S.combo + 1 : 0;
  record(c, res);
  setTimeout(() => { if (S === mine && S.kind === "tempo" && S.answered) nextCard(); }, res === "ok" ? 250 : 1000);
}
function grade(res, puz, skipped){
  if (S.kind === "tempo") return tempoGrade(res);   // skipped (F66): „Weiß ich nicht“ bekommt eine eigene, freundliche Meldung; Wertung bleibt „falsch“
  const c = S.round[S.i], w = c.w;
  S.answered = true;
  if (!c.extra) S.combo = res === "ok" ? S.combo + 1 : 0;   // F108: richtige Antworten in Folge (auch Wiederholungen zählen als Übung); Einlagen (F163) lassen die Serie unverändert
  if (c.dir === "puzzle") {
    // Satz-Puzzle (F91b): gelegte Karten färben; bei Fehlern den Satz zeigen. Keine Aussage, ob eine andere Reihenfolge auch möglich wäre.
    const P = S.puzzle, solution = P.tokens.join(" ") + P.end;
    paintPuzzle(puz);
    const sk = skipped || (puz && puz.skipped);
    const fb = $("feedback"); fb.hidden = false; fb.className = "feedback " + (sk ? "skip" : res);
    const msg = praise(sk ? "skip" : res) + (res === "ok" ? "" : res === "near" ? " So steht der Satz hier:" : " So heißt der Satz:");
    fb.innerHTML = esc(msg) + (res === "ok" ? "" : '<span class="correct">' + esc(solution) + "</span>");
    comboAfter(fb);
    $("next").hidden = false; setTimeout(() => $("next").focus(), 30);
    showExample(c, true);
    S.logInfo = { err: answerErr(res, { skipped: !!sk }), given: null };
    record(c, res);
    return;
  }
  $("answer").disabled = true; $("answer2").disabled = true; $("check").disabled = true; $("skip").disabled = true;
  const fb = $("feedback"); fb.hidden = false; fb.className = "feedback " + (skipped ? "skip" : res);   // F66: „Weiß ich nicht“ neutral statt rot
  const verbCard = c.dir === "forms";   // F06: die Lösung sind die beiden Formen
  const clozeCard = isCloze(w) && (c.dir === "recall" || c.dir === "recognize");   // F18: Lösung = das Wort für die Lücke; danach steht der ganze Satz da
  if (clozeCard) $("prompt").textContent = clozeFill(w);
  const conjCard = isConjDir(c.dir), ctable = conjCard ? conjTable(w, conjTenseOf(c.dir).id, curDeck().lang) : null;   // F162: Lösung = Form der gefragten Person, nach einem Fehler die ganze Tabelle
  const solution = conjCard ? ctable[c.p] : verbCard ? verbPair(w) : clozeCard ? w.en : c.dir === "recall" || c.dir === "dictate" ? w.en : w.de;
  const check = !c.rep && S.kind === "due" && checkCard(w, c.dir);   // vor record() prüfen, danach ist die Stufe neu
  const msg = praise(skipped ? "skip" : res) + (res === "ok" ? (check ? " Das sitzt immer noch." : "") : res === "near" ? " Achte auf die Schreibweise:" : skipped ? " So heißt es:" : " Richtig ist:");
  const dm = res === "near" && !verbCard && !conjCard ? diffMark($("answer").value, solution) : null;   // F56: Fehler im getippten Wort markieren
  const nearTyped = res === "near" && verbCard && c.ftyped ? '<span class="typed muted">Du hast geschrieben: <b>' + esc($("answer").value.trim() + " – " + $("answer2").value.trim()) + "</b></span>" : "";
  const marks = list => list.map(p => p.gap ? '<mark class="gap" aria-label="fehlt"></mark>' : p.bad ? "<mark>" + esc(p.t) + "</mark>" : esc(p.t)).join("");
  fb.innerHTML = esc(msg) + (dm ? '<span class="typed muted">Du hast geschrieben: <b>' + marks(dm.typed) + "</b></span>" : nearTyped) +
    (res === "ok" && c.dir !== "dictate" ? "" : '<span class="correct">' + (dm ? marks(dm.solution) : esc(solution)) + "</span>") +
    (c.dir === "dictate" ? '<span class="muted">bedeutet: ' + esc(w.de) + "</span>" : "") +
    (conjCard && res !== "ok" ? conjTableHtml(ctable, c.p, curDeck().lang, conjFor(curDeck().lang, w.en).refl) : "") +
    (verbCard && patternLine(w) ? '<span class="muted">' + esc(patternLine(w)) + "</span>" : "") +
    (clozeCard && res !== "ok" && w.hint ? '<span class="muted">Hinweis: ' + esc(w.hint) + "</span>" : "");   // F18: Hinweis nach falscher Antwort
  comboAfter(fb);
  if (isVerb(w)) conjAttach(fb, curDeck().lang, w.en, () => S && S.round[S.i] === c && S.answered);   // F161b: Tabelle nach der Antwort aufklappbar
  $("speak").hidden = !canSpeak; $("next").hidden = false; setTimeout(() => $("next").focus(), 30);
  if (conjCard && canSpeak && !listenPausedNow()) speak(ctable[c.p].split("/")[0].trim(), true, .8);   // F162: die richtige Form vorlesen
  if (verbCard && canSpeak && !listenPausedNow()) speak(verbSpeech(w), true, .8);   // F158: nach der Antwort „go, went, gone“ vorlesen (nicht in der Hörpause)
  showExample(c, true);
  S.logInfo = answerInfo(c, res, skipped);
  record(c, res);
}
$("next").onclick = nextCard;
document.addEventListener("keydown", e => {
  if ($("view-session").hidden || !S) return;
  if (e.key === "Enter" && !$("next").hidden && document.activeElement !== $("next") && !(document.activeElement && document.activeElement.matches(".tapword,#prompt"))) { e.preventDefault(); nextCard(); return; }
  if (S.match && !S.answered && /^[1-8]$/.test(e.key)) {   // F52: 1–4 links, 5–8 rechts
    const k = Number(e.key), list = k <= MATCH_PAIRS ? S.match.left : S.match.right, w = list[(k - 1) % MATCH_PAIRS];
    if (w) { e.preventDefault(); matchTap(k <= MATCH_PAIRS ? "l" : "r", w); return; }
  }
  // Zifferntasten 1–4 wählen beim Erkennen eine Antwort
  if (!$("mcBox").hidden && !S.answered && /^[1-9]$/.test(e.key)) {
    const b = $("choices").children[Number(e.key) - 1];
    if (b) { e.preventDefault(); b.click(); }
  }
});
// F162: Tabelle einer Zeit zum Nachlesen nach einem Fehler; die gefragte Person ist markiert
function conjTableHtml(table, p, lang, refl){
  return '<table class="conjAsk"><tbody>' + table.map((f, i) => '<tr' + (i === p ? ' class="ask"' : "") + "><td class=\"who\">" + esc(CONJ_DE[i]) + "</td><td>" + esc(conjShow(lang, i, f, refl)) + "</td></tr>").join("") + "</tbody></table>";
}
// F158: Zeile zum Muster eines Verbs („Muster: i – a – u, wie sing – sang – sung“); Ausnahmen haben kein Muster
function patternLine(w){
  if (!isEnglish()) return "";   // F161: die Muster (sing – sang – sung) gibt es nur im Englischen
  const ph = verbPatternHint(w, words().filter(isVerb));
  if (!ph) return "";
  return ph.id === "rest" ? "Eine Ausnahme: Diese Formen lernt man einzeln." : "Muster: " + ph.name + (ph.example ? ", wie " + ph.example : "");
}
// F146a: Fehlerart und verwechseltes Wort für den Antwortverlauf. Der getippte Text wird nur verglichen, nicht gespeichert.
function answerInfo(c, res, skipped){
  const typedDir = c.dir === "recall" || c.dir === "dictate", typed = typedDir ? String($("answer").value || "").trim() : "";
  const plain = c.dir !== "forms" && !isCloze(c.w);
  const accent = res === "near" && typedDir && plain && nearIsAccent(typed, c.w.en);
  let given = null;
  if (c.dir === "recognize") given = res === "ok" ? null : S.picked || null;
  else if (res !== "ok" && typed && plain) given = confusedWith(typed, c.w, words());
  return { err: answerErr(res, { skipped, empty: typedDir && !typed, accent }), given };
}
// F146a: record() merkt sich den Stand vor der Antwort und schreibt danach eine Zeile in den Antwortverlauf (Lernstand-Logik steht unverändert in recordCore).
function record(c, res){
  const p = c.dir === "recognize" || c.dir === "recall" || c.dir === "forms" ? row(c.w, c.dir) : null;
  const before = p ? { box: p.box, last_seen: p.last_seen, checks: p.checks || 0 } : null;
  recordCore(c, res);
  try { logAnswer(c, res, before); } catch (e) {}
}
function logAnswer(c, res, before){
  if (!user || !logOn || !S || c.dir === "match") return;
  const after = c.dir === "recognize" || c.dir === "recall" || c.dir === "forms" ? row(c.w, c.dir) : null, info = S.logInfo || {};
  S.logInfo = null;
  const r = answerLogRow({ id: newLogId(), wordId: c.w.id, dir: c.dir, kind: c.extra ? c.dir : S.kind, res, err: info.err, givenId: info.given, before,
    afterBox: after ? after.box : null, rep: c.rep || 0, ms: S.t0 ? Date.now() - S.t0 : null, sess: S.sess, pos: S.i, now: new Date() });
  if (!r) return;
  answerLog.push(r); answerLog = answerLogTrim(answerLog); saveAnswerLog(); scheduleFlush();
}
function recordCore(c, res){
  const { w, dir, rep } = c;
  if (c.extra) return recordExtra(c, res);   // F163: Einlage, keine Stufen, nicht im Ergebnis der Runde
  if (dir === "match") { S.results.push({ w, dir, res }); countFree(); saveLocal(); updateSync(); scheduleFlush(); return; }   // F52: Übung, keine Stufen, keine Punkte, keine Wiederholung
  // Übungsrunden (schwierige Wörter, Diktat, Puzzle) verändern weder Stufe noch Datum
  const scored = !isPractice(S.kind);
  // Falsch oder fast richtig: kommt am Rundenende noch einmal, höchstens MAX_REPEAT-mal
  // (auch bei den schwierigen Wörtern).
  if (res !== "ok" && rep < MAX_REPEAT && S.kind !== "jump" && S.kind !== "placement" && S.kind !== "check" && S.kind !== "tempo" && S.kind !== "duel") S.round.push({ w, dir, rep: rep + 1, ...(c.p != null ? { p: c.p } : {}) });
  if (rep) return;   // Wiederholungen sind nur Übung: keine Stufe, keine Punkte, kein Tageszähler
  const r0 = { w, dir, res };
  S.results.push(r0);
  if (S.kind === "duel") return;   // F64: Duell, nichts wird gespeichert
  if (S.kind === "jump" || S.kind === "placement") return;   // F103 wie F123: Sprungtest, nichts wird gespeichert (die Wörter bleiben neu), auch nicht für die Tagesaufgabe
  if (S.kind === "check") {   // F145: Check: richtige Antworten ändern nichts, falsche werfen das Wort auf Stufe 1 (kommt morgen wieder dran); die Auffrischrunde ändert nichts
    if (res === "no" && !(S.path && S.path.refresh)) {
      const p = row(w, dir) || { box: 0, right_count: 0, wrong_count: 0, checks: 0 }, step = stepOf(dir, p, "no");
      setRow(w, dir, { box: step.box, right_count: p.right_count, wrong_count: p.wrong_count + 1, last_seen: new Date().toISOString(), checks: step.checks, first_ok: p.first_ok });
    }
    countFree(); saveLocal(); updateSync(); scheduleFlush(); return;
  }
  if (S.kind === "dictate") { r0.pts = countDictation(res); countFree(); saveLocal(); updateSync(); scheduleFlush(); return; }   // F51: Punkte, aber keine Stufen
  if (S.kind === "puzzle") { r0.pts = countPuzzle(res); countFree(); saveLocal(); updateSync(); scheduleFlush(); return; }   // F91b: wie das Diktat
  if (isConjDir(dir)) { conjAnswer(c, res); return; }   // F162: Stufe erst am Ende der Karten dieses Verbs in der Runde
  if (scored) {
    if (S.kind === "new") markIntroduced(w.id);
    const p = row(w, dir) || { box: 0, right_count: 0, wrong_count: 0, checks: 0 };
    const now = new Date().toISOString();
    // richtig: eine Stufe hoch, fast richtig: bleibt, falsch: zurück auf Stufe 1;
    // Langzeit-Check eines gelernten Worts: bleibt gelernt oder zurück auf Stufe 4 (stepOf in rules.js, F05)
    const step = stepOf(dir, p, res);
    const r = {
      box: step.box,
      right_count: p.right_count + (res === "ok" ? 1 : 0),
      wrong_count: p.wrong_count + (res === "ok" ? 0 : 1),
      last_seen: now,
      checks: step.checks,
      first_ok: firstOkOf(p, res)   // F123: war die erste gewertete Antwort richtig? (Grundlage für „zu leicht / zu schwer“)
    };
    setRow(w, dir, r);
    // Schreiben deckt Erkennen mit ab: richtig geschrieben und Erkennen heute auch fällig → Erkennen +1,
    // ohne zusätzliche Punkte und ohne die Zähler zu ändern (es wurde ja keine Erkennen-Karte beantwortet).
    if (dir === "recall" && res === "ok" && isDue(w, "recognize")) {
      const g = row(w, "recognize");
      setRow(w, "recognize", { ...g, box: Math.min(LEARNED, g.box + 1), last_seen: now });
    }
    // Erkennen hat Stufe 2 erreicht: Abrufen freischalten, erstmals fällig ab morgen.
    if (dir === "recognize" && r.box >= RECALL_FROM) {
      const rc = row(w, "recall");
      if (!rc || rc.box < 1) setRow(w, "recall", { box: 1, right_count: rc ? rc.right_count : 0, wrong_count: rc ? rc.wrong_count : 0, last_seen: now });
    }
  }
  if (scored) countAnswer(dir, res, (dir === "forms" && !!c.ftyped) || (isConjDir(dir) && !!c.ctyped));   // F158: getippte Formen zählen wie Schreiben für die Tagesaufgabe; schwierige Wörter geben keine Punkte …
  else countFree();                     // … zählen aber für Weg (c), wenn sonst nichts zu tun ist
  saveLocal(); updateSync(); scheduleFlush();
}
// F163: Einlage in einer gemischten Runde. Stufen, Wiederholung am Rundenende, Rundenergebnis und Tageszähler bleiben unberührt;
// Punkte kommen aus denselben Zählern (und mit denselben Tagesgrenzen) wie in den Einzelübungen.
function recordExtra(c, res){
  if (c.dir === "dictate") S.extraPts += countDictation(res);
  else if (c.dir === "puzzle") S.extraPts += countPuzzle(res);
  saveLocal(); updateSync(); scheduleFlush();
}
// F162: Ein Verb kommt in einer Runde mit mehreren Personen dran. Punkte und Tageszähler gibt es für jede Antwort, die Stufe ändert sich aber erst,
// wenn alle Karten des Verbs (erste Versuche) beantwortet sind, und nur um eine Stufe (conjVerbStep in rules.js).
function conjAnswer(c, res){
  const { w, dir } = c, k = w.id + "|" + dir, g = S.conj || (S.conj = {});
  if (!g[k]) g[k] = { n: S.round.filter(x => x.w.id === w.id && x.dir === dir && !x.rep).length, answers: [] };
  const e = g[k]; e.answers.push(res);
  countAnswer(dir, res, !!c.ctyped);
  if (e.answers.length >= e.n) {
    const p = row(w, dir) || { box: 0, right_count: 0, wrong_count: 0, checks: 0 }, st = conjVerbStep(dir, p, e.answers);
    setRow(w, dir, { box: st.box, right_count: p.right_count + st.right, wrong_count: p.wrong_count + st.wrong, last_seen: new Date().toISOString(), checks: st.checks, first_ok: firstOkOf(p, st.worst) });
  }
  saveLocal(); updateSync(); scheduleFlush();
}
function nextCard(){ if (!S) return; S.i++; if (S.i >= S.round.length) return finish(); renderCard(); }
function finish(){
  stopTempoClock();
  if (S.kind === "duel") return finishDuel();   // F64
  if (S.kind === "jump") return finishJump();   // F123
  if (S.kind === "placement") return placementBlockDone();   // F103
  if (S.kind === "check") return finishCheck();   // F145
  if (S.dayStep) unitStepDone(S.dayStep, S.results, S.path);   // F188: Schritt der Tageseinheit geschafft
  const ok = S.results.filter(r => r.res === "ok").length, n = S.results.length;
  $("score").textContent = ok + " / " + n;
  let tempoLine = "";
  if (S.kind === "tempo" && user) {   // F96: Bestwert pro Set merken
    const key = "u." + user.id + ".tempobest." + deckId, t = tempoBest(LS.get(key, 0), ok);
    LS.set(key, t.best);
    tempoLine = t.record ? "Neuer Rekord: " + ok + " richtig!" : t.first ? "Das ist dein erster Wert: " + ok + " richtig." : "Dein Rekord: " + t.best + " richtig.";
  }
  $("resultTitle").textContent = S.kind === "tempo" ? ok + " richtig in " + TEMPO_SECONDS + " Sekunden. " + tempoLine : ok === n ? "Alles richtig, super!" : ok >= n*.7 ? "Sehr gut gemacht!" : ok >= n*.4 ? "Gut, weiter so!" : "Dranbleiben, das wird!";
  const miss = S.results.filter(r => r.res !== "ok");
  $("resultList").innerHTML = (miss.length ? "Noch üben: " + miss.map(r => "<b>" + esc(r.w.en) + "</b> (" + esc(r.w.de) + ")").join(", ") : "Keine Fehler in dieser Runde.") +
    (S.kind === "due" ? "<br>Falsche Wörter kommen morgen wieder dran, richtige erst später." :
     S.kind === "tempo" ? "<br>Die Tempo-Runde ist nur zum Üben: Deine Stufen ändern sich nicht und es gibt keine Punkte. Es zählt aber für die Tagesaufgabe, wenn sonst nichts zu tun ist." :
     S.kind === "match" ? "<br>Paare finden ist nur zum Üben: Deine Stufen ändern sich nicht und es gibt keine Punkte. Es zählt aber für die Tagesaufgabe, wenn sonst nichts zu tun ist." :
     S.kind === "puzzle" ? "<br>Zum Üben: Fehler werfen deine Wörter beim Satz-Puzzle nicht zurück. Punkte gibt es für die ersten " + PUZZLE_POINTS_DAY + " Sätze am Tag." :
     S.kind === "dictate" ? "<br>Zum Üben: Fehler werfen deine Wörter beim Hör-Diktat nicht zurück. Punkte gibt es für die ersten " + DICT_POINTS_DAY + " Antworten am Tag." :
     S.kind === "ahead" ? "<br>Vorgezogene Wörter ändern deine Stufen und Termine nicht und geben keine Punkte. Heute hältst du so deine Flamme." :
     S.kind === "conj" ? "<br>Falsche Formen kommen morgen wieder dran, richtige erst später. Sterne und „gelernt“ bleiben bei den Wörtern." :
     S.kind === "pattern" ? "<br>Die Muster-Runde ist nur zum Üben: Deine Stufen ändern sich nicht und es gibt keine Punkte. Es zählt aber für die Tagesaufgabe, wenn sonst nichts zu tun ist." :
     S.kind === "hard" ? "<br>Schwierige Wörter üben zählt nicht für Stufen und Punkte. Bleib dran, dann werden sie leichter!" : "<br>Die neuen Wörter kommen morgen zum ersten Mal zur Wiederholung.");
  // Belohnungen dieser Runde
  // Tagesaufgabe: Weg (a), (b) oder (c) prüfen (Regeln in js/shared/rules.js).
  checkDayAfterRound(S.kind, S.results.length);
  const after = starsByUnit();
  const gained = Object.keys(after).filter(u => after[u] > (S.starsBefore[u] || 0));
  const newBadges = isPractice(S.kind) && !POINT_PRACTICE.includes(S.kind) ? [] : checkBadges();
  const lvl = levelOf(totalPoints()), lvlUp = lvl > S.levelBefore;
  // Joker für den Levelaufstieg: "+1 Joker", oder der Vorrat war schon voll.
  const jokerGain = Math.max(0, jokers() - S.jokersBefore);
  const jokerText = !lvlUp ? "" : jokerGain ? " +" + jokerGain + " Joker" : isoDay() >= JOKER_START_DATE ? " Joker-Vorrat voll" : "";
  const st = streak();
  const parts = [];
  // Wortpunkte und Tagesbonus getrennt (Regel in rules.js); "+N Punkte" entfällt bei 0, z. B. bei den schwierigen Wörtern.
  const sum = roundSummary(S.kind, S.results, S.dayDone);
  sum.words += S.extraPts || 0;   // F163: Punkte der Einlagen
  if (sum.words) parts.push('<span class="pill">+' + sum.words + " Punkte</span>");
  if (S.dayDone) parts.push('<span class="pill">Tagesaufgabe geschafft! +' + DAY_BONUS + " Bonus</span>");
  if (st) parts.push('<span class="pill flamePill">' + FLAME_SVG + st + (st === 1 ? " Tag" : " Tage") + " Serie</span>");
  if (lvlUp) parts.push('<span class="pill">Level ' + lvl + " erreicht!" + (jokerText ? " ·" + jokerText : "") + "</span>");
  // F31: was mit dem neuen Level freigeschaltet wurde
  const unlocked = lvlUp ? newUnlocks(S.levelBefore, lvl) : [];
  const unlockMsg = unlocked.length ? "Neu für dich: " + unlockText(unlocked) + ". Aussuchen unter „Ich“." : "";
  if (unlocked.length) parts.push('<span class="pill unlockPill">Neu: ' + esc(unlockText(unlocked)) + "</span>");
  for (const u of gained) parts.push('<span class="pill">' + esc(unitLabel(u)) + " " + starsHtml(after[u]) + "</span>");
  for (const b of newBadges) parts.push('<span class="pill">' + BADGE_ICON[b.def.icon] + " " + esc(badgeTitle(b)) + "</span>");
  $("resultRewards").innerHTML = parts.join("");
  // höchstens eine Animation: Serie > Level > Abzeichen > Sterne
  if (S.milestone) setTimeout(() => celebrate(FLAME_SVG, S.milestone + " Tage am Stück! Wahnsinn!"), 300);
  else if (lvlUp) setTimeout(() => celebrate('<span class="lvlBig">' + lvl + "</span>", "Level " + lvl + " erreicht!" + jokerText, unlockMsg), 300);
  else if (newBadges.length) setTimeout(() => celebrate(BADGE_ICON[newBadges[0].def.icon], "Neues Abzeichen: " + badgeTitle(newBadges[0]) + "!"), 300);
  else if (gained.length) setTimeout(() => celebrate(starsHtml(after[gained[0]]),
    gained.length === 1 ? "Neuer Stern für " + unitLabel(gained[0]) + "!" : "Neue Sterne für " + gained.length + " Units!"), 300);
  if (S.path && S.path.kind) pathPartFinished(S.path, S.results);   // F87c: der Übungsschritt der Unit ist zu Ende gespielt (F145: nur bei genug richtigen Antworten, sonst einmal wieder)
  const more = S.path ? 0 : pickRound(S.kind, S.dir).length;   // Pfad-Runden: zurück zur Pfad-Karte, dort geht es weiter
  $("again").hidden = !more;
  $("again").textContent = S.kind === "due" ? "Weiter wiederholen (" + dueFor(S.dir, null, unitsOff).length + ")" : S.kind === "new" ? "Noch mehr neue Wörter" : "Noch eine Runde";
  if (S.dayStep) { $("again").hidden = false; $("again").textContent = unitNextLabel(); resultAgain = unitContinue; }   // F188: weiter im Ablauf
  flush(); show("result");
}
let resultAgain = null;   // F145: eigene Folgerunde (Auffrischrunde nach dem Etappen-Check), wird bei jedem Start gelöscht
$("again").onclick = () => { if (resultAgain) { const f = resultAgain; resultAgain = null; return f(); } if (S) start(S.kind, S.dir); };
$("home").onclick = () => show("practice");

// Bis zu drei Ablenker aus demselben Set, bevorzugt aus derselben Unit.
// Nie das Wort selbst, nie mit gleicher oder überlappender deutscher Bedeutung
// (auch nicht über Synonyme, F22). Die Auswahl selbst: pickDistractors() in check.js.
// nie mit gleichem Fremdwort (sonst wären zwei Antworten richtig).
function choicesFor(w){
  const all = words(), u = unitKey(w);
  const pick = pickDistractors(w, [shuffle(all.filter(v => unitKey(v) === u)), shuffle(all.filter(v => unitKey(v) !== u))],
    MC_OPTIONS - 1, isEnglish());
  return shuffle([w, ...pick]);
}

const canSpeak = (() => { try{ return "speechSynthesis" in window; }catch(e){ return false; } })();
function speak(text, whole, rate){
  const lang = curDeck().lang || "en-GB", short = lang.slice(0,2).toLowerCase();
  try{ const u = new SpeechSynthesisUtterance(whole ? text : text.split(" / ")[0]); u.lang = lang; u.rate = rate || .9;
    const voices = speechSynthesis.getVoices(), same = l => l.replace("_","-").toLowerCase();
    const v = voices.find(v => same(v.lang) === lang.toLowerCase()) || voices.find(v => same(v.lang).startsWith(short)); if (v) u.voice = v;
    speechSynthesis.cancel(); speechSynthesis.speak(u); }catch(e){}
}

/* ---------- Geschichte lesen (F97), mit Verständnisfragen (F165) ---------- */
// Freigegebene Geschichte lesen: Wörter antippen und hören, vorlesen lassen. Hat sie Fragen, beantwortet das Kind sie bei sichtbarem Text,
// danach kommt die deutsche Übersetzung. Keine Stufen; Punkte nur für Fragen (siehe startStoryQuiz). Lesen zählt wie freies Üben (Weg c).
let curStory = null, storyQ = null, storyStage = "read", storyGuided = false;   // F189: Stufe des Textes (rules.js TEXT_STAGES), guided = Schritt der Tageseinheit   // storyQ = { qs: [gemischte Fragen], i, right, pay, locked }
// F166: Kapitel einer Fortsetzungsgeschichte (nur mit Serientitel am Set), sonst null
function unitBegun(u){ const ws = words().filter(w => unitKey(w) === u); return !ws.length || ws.some(w => boxOf(w, "recognize") >= 1); }
const storySeries = () => storySeriesClean(curDeck().story_series);
function storyChaptersNow(){
  if (!storySeries()) return null;
  return storyChapters(stories, deckId, LS.get("u." + user.id + ".storyseen", {}), storyQuizDone(), { meta: unitMetaOf(deckId), off: unitsOff, begun: unitBegun });
}
let chaptersOpen = false;   // früher gelesene Kapitel aufgeklappt
function showChapters(items){
  const title = storySeries();
  $("storyListTitle").textContent = title;
  const reads = items.filter(i => i.read).length;
  $("storyListNote").textContent = reads + " von " + items.length + " Kapiteln gelesen. Das nächste Kapitel öffnet sich, wenn du das davor gelesen hast.";
  const box = $("storyListBox"); box.innerHTML = "";
  const win = storyChapterWindow(items, chaptersOpen);
  const addRow = (label, small, onclick, locked) => {
    const d = document.createElement("div"); d.className = "moreItem";
    const b = document.createElement("button"); b.type = "button"; b.className = "moreRow"; b.disabled = !!locked;
    const sp = document.createElement("span"), t = document.createElement("b"), sm = document.createElement("small"), ch = document.createElement("i");
    t.textContent = label; sm.textContent = small; ch.textContent = locked ? "🔒" : "›"; ch.setAttribute("aria-hidden", "true");
    sp.append(t, sm); b.append(sp, ch); if (onclick) b.onclick = onclick; d.appendChild(b); box.appendChild(d);
  };
  if (win.hiddenRead) addRow("Frühere Kapitel anzeigen (" + win.hiddenRead + ")", "", () => { chaptersOpen = true; showChapters(items); });
  for (const it of win.shown) {
    const locked = it.state === "locked";
    addRow((it.state === "read" ? "✓ " : "") + "Kapitel " + it.n + (locked ? "" : " · " + it.story.title), storyChapterNote(it, unitLabel(String(it.story.unit))), locked ? null : () => openStory(it.story), locked);
  }
  const end = $("storyListEnd"); end.hidden = false;
  end.textContent = (win.hiddenLocked ? "… und " + win.hiddenLocked + (win.hiddenLocked === 1 ? " weiteres Kapitel. " : " weitere Kapitel. ") : "") + "Fortsetzung folgt …";
  show("storylist");
}
$("startStory").onclick = () => {
  const ch = storyChaptersNow();
  if (ch && ch.length) { chaptersOpen = false; showChapters(ch); return; }
  $("storyListTitle").textContent = "Geschichte lesen"; $("storyListNote").textContent = "Such dir eine Geschichte aus. Bei Geschichten mit Fragen gibt es beim ersten Mal Punkte.";
  $("storyListEnd").hidden = true;
  const items = storyList(stories, deckId, LS.get("u." + user.id + ".storyseen", {}), storyQuizDone());
  if (!items.length) return;
  if (items.length === 1) { openStory(items[0].story); return; }
  const box = $("storyListBox"); box.innerHTML = "";
  for (const it of items) {
    const d = document.createElement("div"); d.className = "moreItem";
    const b = document.createElement("button"); b.type = "button"; b.className = "moreRow";
    const sp = document.createElement("span"), t = document.createElement("b"), sm = document.createElement("small"), ch = document.createElement("i");
    t.textContent = (it.read || it.quizDone ? "✓ " : "") + it.story.title; sm.textContent = storyListNote(it); ch.textContent = "›"; ch.setAttribute("aria-hidden", "true");
    sp.append(t, sm); b.append(sp, ch); b.onclick = () => openStory(it.story); d.appendChild(b); box.appendChild(d);
  }
  show("storylist");
};
$("storyListBack").onclick = () => show("practice");
function openStory(st){
  curStory = st; storyQ = null;
  // F166: Rückblick (letzter Satz des Kapitels davor) und Hinweis „Fortsetzung folgt“ beim letzten Kapitel
  const chs = storyChaptersNow(), me = chs && chs.find(i => i.story.id === st.id), rc = $("storyRecap");
  rc.hidden = true; rc.textContent = "";
  if (me) {
    const prev = chs[me.n - 2];
    if (prev) { rc.textContent = "Zuletzt: „" + storyLastSentence(prev.story.text) + "“"; rc.hidden = false; }
  }
  $("storyTitle").textContent = me ? "Kapitel " + me.n + " · " + st.title : st.title;
  storyGuided = unitStoryId === st.id;   // F189: nur in der Tageseinheit erst raten und hören, dann lesen
  storyStage = textStageStart(storyGuided, canSpeak);
  openStoryBody(st); paintStoryStage();
  show("story");
}
// F189: zeigt die aktuelle Stufe: raten (nur Titel), hören (ohne Text), lesen (Tippen = nur hören), danach mit Bedeutung.
function paintStoryStage(){
  const st = curStory, hasQ = storyHasQuestions(st), st8 = storyStage;
  const seen = textStageShowsText(storyGuided, st8);
  fillExample($("storyText"), st.text, textStageGloss(storyGuided, st8));
  $("storyText").hidden = !seen;
  $("storyRead").hidden = seen;
  $("storyLookup").hidden = !(storyGuided && st8 === "read");   // F189: wer den Text nicht versteht, schlägt Wörter nach, bevor die Fragen kommen
  $("storyListen").hidden = !canSpeak;
  if (!seen) {
    $("storyAsk").hidden = true; $("storyShowDe").hidden = true; $("storyDone").hidden = true;
    $("storyDe").hidden = true; $("storyQuiz").hidden = true; $("storyResult").hidden = true;
    $("storyListen").textContent = st8 === "guess" ? "▶ Text anhören" : "▶ Noch einmal anhören";
    $("storyRead").textContent = st8 === "guess" ? "Gleich lesen" : "Jetzt lesen";
    $("storyHint").textContent = st8 === "guess"
      ? "Worum könnte es gehen? Der Titel verrät schon etwas. Überlege kurz, dann hörst du den Text. Du musst nicht alles verstehen."
      : "Hör gut zu. Du kannst den Text so oft anhören, wie du willst. Wenn du bereit bist, liest du ihn.";
    return;
  }
  $("storyListen").textContent = "▶ Vorlesen";
  if (storyGuided && st8 === "read" && !storyQ) {
    $("storyHint").textContent = "Lies den Text. Tipp auf ein Wort, dann hörst du es. Was es auf Deutsch heißt, siehst du " + (hasQ ? "nach den Fragen – oder gleich mit „Wörter nachschlagen“." : "danach – oder gleich mit „Wörter nachschlagen“.");
  }
}
function openStoryBody(st){
  const hasQ = storyHasQuestions(st);
  $("storyDe").textContent = st.text_de || ""; $("storyDe").hidden = true;
  $("storyQuiz").hidden = true; $("storyResult").hidden = true;
  $("storyAsk").hidden = !hasQ;
  $("storyShowDe").hidden = hasQ || !st.text_de; $("storyDone").hidden = hasQ || !!st.text_de;
  $("storyHint").textContent = hasQ ? "Lies die Geschichte. Tipp auf ein Wort, dann hörst du es. Danach kommen " + storyQuestionsClean(st.questions, st.text).length + " Fragen dazu." : "Lies die Geschichte. Tipp auf ein Wort, dann hörst du es.";
}
$("storyListen").onclick = () => {
  speak(curStory.text, true);
  if (storyGuided && (storyStage === "guess" || storyStage === "hear")) { storyStage = textStageNext(storyStage, "hear"); paintStoryStage(); }
};
$("storyRead").onclick = () => {   // F189: überspringen geht immer, wer nichts versteht, liest einfach
  if (!curStory) return;
  try{ speechSynthesis.cancel(); }catch(e){}
  storyStage = textStageNext(storyStage, "read");
  openStoryBody(curStory); paintStoryStage();
};
$("storyAsk").onclick = () => {
  if (!curStory) return;
  const qs = storyQuestionsClean(curStory.questions, curStory.text).map(q => storyDeal(q, Math.random));
  if (!qs.length) return;
  storyQ = { qs, i: 0, right: 0, pay: startStoryQuiz(curStory.id), locked: false };
  $("storyAsk").hidden = true; $("storyHint").textContent = "Der Text bleibt zum Nachlesen da.";
  $("storyQuiz").hidden = false;
  paintStoryQ();
};
function paintStoryQ(){
  const Q = storyQ, q = Q.qs[Q.i];
  Q.locked = false;
  $("storyQProg").textContent = "Frage " + (Q.i + 1) + " von " + Q.qs.length;
  $("storyQ").textContent = q.q;
  const box = $("storyOpts"); box.innerHTML = "";
  q.options.forEach((o, i) => {
    const b = document.createElement("button"); b.type = "button"; b.className = "choice"; b.textContent = o;
    b.onclick = () => answerStoryQ(i);
    box.appendChild(b);
  });
  $("storyQFb").hidden = true; $("storyQNext").hidden = true;
}
function answerStoryQ(i){
  const Q = storyQ; if (!Q || Q.locked) return;
  Q.locked = true;
  const q = Q.qs[Q.i], ok = i === q.answer;
  if (ok) Q.right++;
  const pts = countStoryAnswer(ok, Q.pay); Q.pts = (Q.pts || 0) + pts;
  [...$("storyOpts").children].forEach((b, k) => { b.disabled = true; if (k === q.answer) b.classList.add("right"); else if (k === i) b.classList.add("wrong"); });
  const fb = $("storyQFb"); fb.textContent = (ok ? "Richtig!" : "Nicht ganz. Richtig ist: „" + q.options[q.answer] + "“.") + (pts ? " +" + pts + " Punkte" : "") + (q.quote ? " Im Text: „" + q.quote + "“" : "");
  fb.hidden = false;
  $("storyQNext").textContent = Q.i + 1 < Q.qs.length ? "Weiter" : "Fertig mit den Fragen"; $("storyQNext").hidden = false;
  saveLocal(); updateSync(); scheduleFlush();
}
// F189: nach den Fragen (oder nach „auf Deutsch zeigen“) dürfen Wörter ihre Bedeutung zeigen
function storyReveal(){
  if (!storyGuided || !curStory) return;
  storyStage = textStageNext(storyStage, "done");
  fillExample($("storyText"), curStory.text, textStageGloss(storyGuided, storyStage));
  $("storyLookup").hidden = true;
}
$("storyLookup").onclick = () => {
  if (!curStory || storyStage !== "read") return;
  storyReveal();
  if (!storyQ) $("storyHint").textContent = "Tipp auf ein Wort: Du hörst es und siehst, was es auf Deutsch heißt. Wenn du bereit bist, kommen die Fragen.";
};
$("storyQNext").onclick = () => {
  const Q = storyQ; if (!Q) return;
  if (Q.i + 1 < Q.qs.length) { Q.i++; paintStoryQ(); return; }
  if (unitStoryId === curStory.id) unitStoryRes = { n: Q.qs.length, ok: Q.right, miss: [] };   // F188
  const done = storyQuizDone(); done[curStory.id] = Math.max(done[curStory.id] || 0, Q.right); LS.set("u." + user.id + ".storyquiz", done);
  $("storyQuiz").hidden = true;
  const r = $("storyResult"); r.textContent = storyResultText(Q.right, Q.qs.length, Q.pts || 0) + (!Q.pay && !Q.pts ? " Für diese Geschichte gibt es keine Punkte mehr (nur beim ersten Mal, höchstens " + STORY_POINTS_DAY + " am Tag)." : ""); r.hidden = false;
  $("storyDe").hidden = !curStory.text_de; $("storyDone").hidden = false; storyQ = null; storyReveal();
  saveLocal(); updateSync(); scheduleFlush();
};
$("storyShowDe").onclick = () => { storyReveal(); $("storyDe").hidden = false; $("storyShowDe").hidden = true; $("storyDone").hidden = false; };
$("storyDone").onclick = () => {
  const k = "u." + user.id + ".storyseen", seen = LS.get(k, {});
  if (curStory) { seen[curStory.id] = Date.now(); LS.set(k, seen); queueStoryRead(curStory.id); countFree(); }
  if (curStory && unitStoryId === curStory.id) {   // F188: Geschichte als Schritt der Tageseinheit, weiter mit dem nächsten
    const res = unitStoryRes || { n: 0, ok: 0, miss: [], read: true };
    unitStoryId = null; unitStoryRes = null; curStory = null; storyQ = null;
    return unitStoryDone(res);
  }
  const wasChapter = curStory && storyChaptersNow();
  curStory = null; storyQ = null;
  if (wasChapter && wasChapter.length) { chaptersOpen = false; showChapters(storyChaptersNow()); } else show("practice");   // F166: Kapitel → zurück zur Übersicht, dort steht das nächste
};
