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
