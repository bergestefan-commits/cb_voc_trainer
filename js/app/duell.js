// F64: Freunde-Duelle. Freunde = Mitglieder derselben Ranglisten-Gruppe (F30). Ein Duell hat 10 Wörter aus dem Set der Gruppe,
// die herausfordernde Person spielt zuerst, die andere später dieselben 10 Wörter. Danach nur feste Emojis, kein Chat.
// Alles geht über Funktionen in Supabase (migration-duelle.sql); ohne Migration bleibt der Eintrag unauffällig leer.
// Duelle ändern weder Stufen noch Punkte noch Tagesaufgabe.
let duelList = [], duelGroups = [], duelBusy = false;

async function duelLoad(){
  duelList = []; duelGroups = [];
  const box = $("duelBody"); box.textContent = "Lade …";
  try {
    const [d, g] = await Promise.all([sb.rpc("my_duels"), sb.rpc("my_rank_groups")]);
    if (d.error) { box.textContent = "Duelle gibt es hier noch nicht."; return; }
    duelList = d.data || []; duelGroups = (g.data || []).filter(x => x.deck_name);
  } catch (e) { box.textContent = "Du bist gerade offline. Duelle brauchen Internet."; return; }
  duelPaint();
}
function duelEmojiHtml(id){ const e = DUEL_EMOJIS.find(x => x.id === id); return e ? e.glyph : ""; }
function duelPaint(msg){
  const box = $("duelBody"); box.innerHTML = "";
  const add = (tag, html, cls) => { const e = document.createElement(tag); if (cls) e.className = cls; e.innerHTML = html; box.appendChild(e); return e; };
  if (msg) add("p", esc(msg), "feedback ok");
  const todo = duelList.filter(d => d.status === "open" && !d.i_challenged);
  if (todo.length) add("h3", "Das wartet auf dich");
  for (const d of todo) {
    const row = add("div", "<b>" + esc(d.other_name) + "</b> fordert dich heraus. 10 Wörter aus „" + esc(d.group_name) + "“. ", "duelRow");
    const go = document.createElement("button"); go.className = "btn green small"; go.textContent = "Spielen"; go.onclick = () => duelPlay(d);
    const no = document.createElement("button"); no.className = "btn ghost small"; no.textContent = "Nein danke";
    no.onclick = async () => { await sb.rpc("decline_duel", { p_id: d.id }); duelLoad(); };
    row.append(go, " ", no);
  }
  add("h3", "Neues Duell");
  if (!duelGroups.length) add("p", "Duelle gibt es in Ranglisten-Gruppen, die ein Set haben. Frag deine Eltern, ob du in eine Gruppe mit Freunden kommst.", "note");
  else {
    const gs = document.createElement("select"); gs.className = "chip"; gs.id = "duelGroup";
    for (const g of duelGroups) { const o = document.createElement("option"); o.value = g.id; o.textContent = g.name + " (" + g.deck_name + ")"; gs.appendChild(o); }
    const fs = document.createElement("select"); fs.className = "chip"; fs.id = "duelFriend";
    const go = document.createElement("button"); go.className = "btn green small"; go.textContent = "Herausfordern"; go.disabled = true;
    const fill = async () => {
      fs.innerHTML = ""; go.disabled = true;
      const r = await sb.rpc("duel_friends", { p_group: gs.value });
      const list = r.error ? [] : r.data || [];
      for (const f of list) { const o = document.createElement("option"); o.value = f.profile_id; o.textContent = f.display_name; fs.appendChild(o); }
      if (!list.length) { const o = document.createElement("option"); o.textContent = "Keine Freunde mit diesem Set"; fs.appendChild(o); }
      go.disabled = !list.length;
    };
    gs.onchange = fill; go.onclick = () => duelStart(gs.value, fs.value);
    const row = add("div", "", "row"); row.append(gs, " ", fs, " ", go); fill();
  }
  const mine = duelList.filter(d => !(d.status === "open" && !d.i_challenged));
  if (mine.length) add("h3", "Deine Duelle");
  for (const d of mine) {
    const row = add("div", "", "duelRow");
    const head = document.createElement("span");
    const res = duelResultText(d);
    head.innerHTML = "<b>" + esc(d.other_name) + "</b>: " + esc(res) + " " + duelEmojiHtml(d.emoji_other);
    row.appendChild(head);
    if (d.status === "done" && !d.emoji_mine) {
      row.appendChild(document.createTextNode(" "));
      for (const e of DUEL_EMOJIS) {
        const b = document.createElement("button"); b.type = "button"; b.className = "btn ghost small"; b.textContent = e.glyph; b.setAttribute("aria-label", e.label);
        b.onclick = async () => { await sb.rpc("duel_emoji", { p_id: d.id, p_emoji: e.id }); duelLoad(); };
        row.appendChild(b);
      }
    }
  }
}
// 10 Wörter des Sets der Gruppe, danach spielt die Person selbst die erste Runde
async function duelStart(groupId, friendId){
  if (duelBusy || !friendId) return; duelBusy = true;
  try {
    const g = duelGroups.find(x => x.id === groupId);
    const deck = decks.find(d => d.name === g.deck_name) || decks.find(d => d.id === deckId);
    const pool = deck ? vocab.filter(w => w.deck === deck.id && !isCloze(w) && !isVerb(w)) : [];
    const words = duelWordsOf(pool, Math.random);
    if (!words) { duelPaint("In diesem Set sind noch nicht genug Wörter für ein Duell."); return; }
    start("duel", null, { words, create: { group: groupId, friend: friendId } });
  } finally { duelBusy = false; }
}
function duelPlay(d){
  const words = d.word_ids.map(id => vocab.find(w => w.id === id)).filter(Boolean);
  if (words.length !== DUEL_CARDS) { duelPaint("Dieses Duell kann ich gerade nicht öffnen. Öffne die App einmal neu."); return; }
  start("duel", null, { words, report: d.id });
}
// Rundenende: Ergebnis an den Server melden, dann zurück zu den Duellen
async function finishDuel(){
  const ok = S.results.filter(r => r.res === "ok").length, job = S.path;
  S = null; show("duel");
  $("duelBody").textContent = "Speichere …";
  try {
    const r = job.create
      ? await sb.rpc("create_duel", { p_group: job.create.group, p_opponent: job.create.friend, p_words: job.words.map(w => w.id), p_score: ok })
      : await sb.rpc("report_duel", { p_id: job.report, p_score: ok });
    if (r.error) throw r.error;
  } catch (e) {
    $("duelBody").textContent = "Das hat nicht geklappt (" + (e.message || e) + "). Versuch es später nochmal.";
    return;
  }
  await duelLoad();
  duelPaint(job.create ? "Du hast " + ok + " von " + DUEL_CARDS + " richtig. Dein Freund spielt jetzt dieselben Wörter." : "Du hast " + ok + " von " + DUEL_CARDS + " richtig.");
}
$("startDuel").onclick = () => { show("duel"); duelLoad(); };
$("duelBack").onclick = () => show("practice");
