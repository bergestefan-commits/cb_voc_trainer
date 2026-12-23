// F46a: Tarifprüfung in den Edge Functions, mit Ersatz für supabase-js und das Anthropic-SDK (kein Netz).
// Aufruf:  deno test --allow-env --allow-read --import-map=supabase/tests/vokabeln-set-importmap.json supabase/tests/tarife.test.ts
import { db, rpcs } from "./fake-supabase.ts";
import { calls, reply } from "./fake-anthropic.ts";

const handlers: ((r: Request) => Promise<Response> | Response)[] = [];
(Deno as unknown as { serve: unknown }).serve = (h: (r: Request) => Response) => { handlers.push(h); return {}; };
Deno.env.set("SUPABASE_URL", "http://fake"); Deno.env.set("SUPABASE_ANON_KEY", "anon"); Deno.env.set("SUPABASE_SERVICE_ROLE_KEY", "service");
await import("../functions/vokabeln-saetze/index.ts");
await import("../functions/vokabeln-foto/index.ts");
await import("../functions/personen/index.ts");
const [saetze, foto, personen] = handlers;

const eq = (a: unknown, b: unknown, msg: string) => { if (a !== b) throw new Error(`${msg}: erwartet ${b}, ist ${a}`); };
const call = async (h: (typeof handlers)[number], body: unknown, who = "eltern") => {
  const res = await h(new Request("http://f/x", { method: "POST", headers: { Authorization: "Bearer tok-" + who }, body: JSON.stringify(body) }));
  return { status: res.status, body: await res.json() };
};
let refunded: unknown[] = [];
const answer = (use: unknown) => { refunded = []; calls.length = 0; reply.error = null; rpcs.use_feature = () => use; rpcs.refund_ai_usage = (a) => { refunded.push(a.p_id); return null; }; };
const words = { words: [{ id: "1", en: "cat", de: "Katze" }] };

Deno.test("Tarif ohne Funktion und volles Kontingent: kein Claude-Aufruf", async () => {
  answer({ ok: false, reason: "plan" });
  let r = await call(saetze, words);
  eq(r.status, 403, "plan"); eq(r.body.code, "plan", "Code");
  answer({ ok: false, reason: "quota", limit: 3, period: "total" });
  r = await call(foto, { image: "abc" });
  eq(r.status, 429, "quota"); eq(r.body.error, "Alle 3 Versuche deines Tarifs sind aufgebraucht.", "Text");
  eq(calls.length, 0, "Claude");
});
Deno.test("F46b: Gratis-Tagesbudget voll: eigene Meldung, kein Claude-Aufruf", async () => {
  answer(null); rpcs.use_feature = () => { throw Object.assign(new Error("voll"), { code: "VH002" }); };
  const r = await call(foto, { image: "abc" });
  eq(r.status, 429, "budget"); eq(r.body.code, "budget", "Code"); eq(calls.length, 0, "Claude");
});
Deno.test("Erfolg zählt, Fehler wird erstattet", async () => {
  answer({ ok: true, usage_id: 7 });
  reply.text = '{"words":[{"id":"1","example":"The cat sleeps."}]}'; reply.stop = "end_turn";
  eq((await call(saetze, words)).status, 200, "ok"); eq(refunded.length, 0, "nicht erstattet");
  reply.error = { status: 529, message: "voll" };
  eq((await call(saetze, words)).status, 502, "Claude-Fehler"); eq(refunded[0], 7, "erstattet");
});
Deno.test("F91a: Sätze übersetzen zählt wie Beispielsätze, liefert nur example_de, Wörter ohne Satz werden verworfen", async () => {
  answer({ ok: true, usage_id: 8 });
  reply.text = '{"words":[{"id":"1","example_de":"Die Katze schläft."},{"id":"9","example_de":"fremd"}]}'; reply.stop = "end_turn";
  const r = await call(saetze, { mode: "uebersetzen", words: [{ id: "1", en: "cat", de: "Katze", example: "The cat sleeps." }, { id: "2", en: "dog", de: "Hund" }] });
  eq(r.status, 200, "ok"); eq(r.body.words.length, 1, "nur das bekannte Wort"); eq(r.body.words[0].example_de, "Die Katze schläft.", "Übersetzung"); eq(r.body.words[0].example, "", "kein neuer Satz");
  eq((await call(saetze, { mode: "uebersetzen", words: [{ id: "2", en: "dog", de: "Hund" }] })).status, 400, "ohne Satz nichts zu übersetzen");
});
Deno.test("Ungültige Anfrage zählt nicht", async () => {
  let used = 0; answer(null); rpcs.use_feature = () => { used++; return { ok: true, usage_id: 1 }; };
  eq((await call(saetze, { words: [] })).status, 400, "leer"); eq((await call(foto, {})).status, 400, "ohne Bild"); eq(used, 0, "gezählt");
});
Deno.test("Kinder-Grenze kommt aus dem Tarif", async () => {
  db.accounts = [{ id: "a", type: "family" }];
  db.profiles = [{ id: "eltern", username: "eltern", display_name: "E", role: "parent", account_id: "a" },
    { id: "kind", username: "kind", display_name: "K", role: "kid", account_id: "a" }];
  rpcs.plan_limit = () => 1;
  const r = await call(personen, { action: "kind_anlegen", display_name: "Mia", username: "mia", pin: "483915" });
  eq(r.status, 409, "Grenze"); eq(r.body.error, "In deinem Tarif ist 1 Kind enthalten.", "Text");
});

// F49a: Kostenmessung. Die Tokenzahlen der Claude-Antwort gehen in ai_usage, auch bei abgelehnter Antwort; Jahrestext bei vollem Jahresvorrat.
Deno.test("F49a: Tokens werden eingetragen (mit Zwischenspeicher und benutztem Modell)", async () => {
  answer({ ok: true, usage_id: 11 });
  const got: Record<string, unknown>[] = []; rpcs.record_ai_tokens = (a) => { got.push(a); return null; };
  reply.text = '{"words":[{"id":"1","example":"The cat sleeps."}]}'; reply.stop = "end_turn";
  reply.usage = { input_tokens: 1000, output_tokens: 200, cache_read_input_tokens: 50 }; reply.model = "claude-sonnet-5-6";
  eq((await call(saetze, words)).status, 200, "ok");
  eq(got.length, 1, "eingetragen"); eq(got[0].p_id, 11, "Id"); eq(got[0].p_in, 1050, "Eingabe"); eq(got[0].p_out, 200, "Ausgabe"); eq(got[0].p_model, "claude-sonnet-5-6", "Modell");
  eq(refunded.length, 0, "nicht erstattet");
});
Deno.test("F49a: abgelehnte Antwort kostet Geld: erst eintragen, dann erstatten", async () => {
  answer({ ok: true, usage_id: 12 });
  const order: string[] = [];
  rpcs.record_ai_tokens = () => { order.push("record"); return null; };
  rpcs.refund_ai_usage = () => { order.push("refund"); return null; };
  reply.text = null; reply.stop = "refusal"; reply.usage = { input_tokens: 4000, output_tokens: 10 }; reply.model = undefined;
  eq((await call(foto, { image: "abc" })).status, 422, "abgelehnt");
  eq(order.join(","), "record,refund", "Reihenfolge");
});
Deno.test("F49a: ohne usage oder bei Fehler der Messung läuft der Aufruf trotzdem", async () => {
  answer({ ok: true, usage_id: 13 });
  rpcs.record_ai_tokens = () => { throw new Error("kaputt"); };
  reply.text = '{"words":[{"id":"1","example":"The cat sleeps."}]}'; reply.stop = "end_turn"; reply.usage = { input_tokens: 5, output_tokens: 5 };
  eq((await call(saetze, words)).status, 200, "Messung kaputt");
  reply.usage = undefined; delete rpcs.record_ai_tokens;
  eq((await call(saetze, words)).status, 200, "ohne usage");
});
Deno.test("F49a: Jahresvorrat voll: eigener Text", async () => {
  answer({ ok: false, reason: "quota", limit: 120, period: "year" });
  const r = await call(foto, { image: "abc" });
  eq(r.status, 429, "quota"); eq(r.body.error.startsWith("Du hast in den letzten 12 Monaten alle 120 Versuche genutzt."), true, "Text");
});
