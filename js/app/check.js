// Vokabelheft – Antwortprüfung (Abrufen) und Bedeutungsvergleich (Multiple-Choice-Ablenker).
// Kein DOM und kein App-Zustand; die Sprache kommt als Parameter (english = Set mit Sprachcode en…).
// Braucht vorher: nichts. isEnglish() (js/app/model.js) wird nur als Standardwert beim Aufruf gebraucht.

/* ---------- answer checking ---------- */
const CONTR = [["i'm","i am"],["you're","you are"],["we're","we are"],["they're","they are"],["it's","it is"],
  ["what's","what is"],["here's","here is"],["that's","that is"],["she's","she is"],["he's","he is"],
  ["don't","do not"],["isn't","is not"],["aren't","are not"],["can't","cannot"],["let's","let us"]];
function norm(s, english){
  let t = String(s||"").toLowerCase().replace(/[’‘`´]/g,"'").replace(/[.!?;:"…]/g," ").replace(/\s*,\s*/g,", ").replace(/\s+/g," ").trim();
  if (english) {
    t = t.replace(/\bcolor/g,"colour").replace(/\bfavorite/g,"favourite").replace(/\bmom\b/g,"mum");
    for (const [a,b] of CONTR) t = t.replace(new RegExp("\\b" + a + "(?=\\s|$|,)","g"), b);
  }
  return t.replace(/,$/,"").trim();
}
function lev(a,b){const m=a.length,n=b.length;if(Math.abs(m-n)>2)return 3;const d=Array.from({length:m+1},(_,i)=>[i]);
  for(let j=1;j<=n;j++)d[0][j]=j;for(let i=1;i<=m;i++)for(let j=1;j<=n;j++)d[i][j]=Math.min(d[i-1][j]+1,d[i][j-1]+1,d[i-1][j-1]+(a[i-1]===b[j-1]?0:1));return d[m][n];}
function judge(input, en, english = isEnglish()){
  const a = norm(input, english); if (!a) return "no";
  const alts = [en, ...en.split(/\s*\/\s*/)].map(x => norm(x, english));
  if (alts.includes(a)) return "ok";
  // "Fast richtig" misst die Länge an der Alternative, die am nächsten liegt, nicht am ganzen Text.
  for (const x of alts) {
    const d = lev(a, x);
    if ((d === 1 && x.length >= 4) || (d === 2 && x.length >= 12)) return "near";
  }
  return "no";
}

/* ---------- Multiple Choice (Erkennen) ---------- */
// Deutsche Bedeutungen eines Eintrags: getrennt an , ; /, ohne Klammern, Satzzeichen und Artikel.
const ARTICLE = /^(der|die|das|den|dem|des|ein|eine|einen|einem|einer|eines) /;
function meanings(de){
  return String(de || "").toLowerCase().replace(/\([^)]*\)/g, " ").split(/[,;/]/)
    .map(s => s.replace(/[.!?"„“…:]/g, " ").replace(/\s+/g, " ").trim().replace(ARTICLE, ""))
    .filter(Boolean);
}
const foreignAlts = (en, english) => String(en || "").split(/\s*\/\s*/).map(x => norm(x, english)).filter(Boolean);
