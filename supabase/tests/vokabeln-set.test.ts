// Test der Edge Function "vokabeln-set" (F70) mit Ersatz für supabase-js und die Claude-API, ohne Netz.
// Aufruf:  deno test --allow-env --allow-read --import-map=supabase/tests/vokabeln-set-importmap.json supabase/tests/vokabeln-set.test.ts
import { db } from "./fake-supabase.ts";
import { calls, reply } from "./fake-anthropic.ts";

let handler: (r: Request) => Promise<Response> | Response = () => new Response("nicht gestartet");
(Deno as unknown as { serve: unknown }).serve = (h: typeof handler) => { handler = h; return {}; };
Deno.env.set("SUPABASE_URL", "http://fake"); Deno.env.set("SUPABASE_ANON_KEY", "anon");
await import("../functions/vokabeln-set/index.ts");

const reset = () => {
  db.profiles = [
    { id: "op", username: "op", display_name: "Op", role: "parent", account_id: "a", is_operator: true },
    { id: "eltern", username: "e", display_name: "E", role: "parent", account_id: "b" },
  ];
  calls.length = 0; reply.text = "{}"; reply.stop = "end_turn"; reply.error = null;
};
const call = async (who: string | null, body: unknown) => {
  const res = await handler(new Request("http://f/vokabeln-set", { method: "POST", headers: who ? { Authorization: "Bearer tok-" + who } : {}, body: JSON.stringify(body) }));
  return { status: res.status, body: await res.json() };
};
const eq = (a: unknown, b: unknown, msg: string) => { if (a !== b) throw new Error(`${msg}: erwartet ${b}, ist ${a}`); };
const brief = { topic: "Obst", lang_name: "Spanisch", level: "A1", audience: "kinder", words: 10, units: 1, notes: "" };
const w = (en: string) => ({ en, de: en + "-de", hint: "", example: "Veo " + en + "." });
const draft = { name: "Obst", units: [{ name: "Früchte", words: [w("la manzana"), w("la pera")] }] };

Deno.test("nur der Betreiber, sonst kein Claude-Aufruf", async () => {
  reset();
  eq((await call(null, { mode: "entwurf", brief })).status, 403, "ohne Login");
  eq((await call("eltern", { mode: "entwurf", brief })).status, 403, "Eltern");
  eq(calls.length, 0, "kein Aufruf");
});
Deno.test("falsche Eingaben werden abgewiesen", async () => {
  reset();
  eq((await call("op", { mode: "entwurf", brief: { ...brief, lang_name: "Klingonisch" } })).status, 400, "Sprache");
  eq((await call("op", { mode: "entwurf", brief: { ...brief, topic: " " } })).status, 400, "Thema");
  eq((await call("op", { mode: "aendern", brief, draft, instruction: "" })).status, 400, "ohne Anweisung");
  eq((await call("op", { mode: "aendern", brief, draft: { units: [] }, instruction: "x" })).status, 400, "leerer Entwurf");
  eq((await call("op", { mode: "pruefen", brief })).status, 400, "ohne Entwurf");
  eq((await call("op", { mode: "boese", brief })).status, 400, "unbekannter Auftrag");
  eq(calls.length, 0, "kein Aufruf");
});
Deno.test("Entwurf: Antwort wird bereinigt, Brief landet im Prompt", async () => {
  reset();
  reply.text = JSON.stringify({ name: " Obst ", units: [{ name: "Früchte", words: [w("la manzana"), { en: "", de: "x", hint: "", example: "" }, { ...w("la pera"), example: "x".repeat(300) }] }, { name: "Leer", words: [] }] });
  const r = await call("op", { mode: "entwurf", brief: { ...brief, words: 999 } });
  eq(r.status, 200, "Status"); eq(r.body.draft.name, "Obst", "Name getrimmt");
  eq(r.body.draft.units.length, 1, "leere Unit entfällt"); eq(r.body.draft.units[0].words.length, 2, "leeres Wort entfällt");
  eq(r.body.draft.units[0].words[1].example.length, 200, "Beispielsatz gekürzt");
  if (!calls[0].system.includes("Spanisch") || !calls[0].user.includes("Obst") || !calls[0].user.includes("60 Wörter")) throw new Error("Brief fehlt im Prompt");
});
Deno.test("Änderung schickt Entwurf und Anweisung mit", async () => {
  reset();
  reply.text = JSON.stringify(draft);
  const r = await call("op", { mode: "aendern", brief, draft, instruction: "mehr Verben" });
  eq(r.status, 200, "Status");
  if (!calls[0].user.includes("la manzana") || !calls[0].user.includes("mehr Verben")) throw new Error("Entwurf oder Anweisung fehlt");
});
Deno.test("zu großer Entwurf von Claude wird nicht durchgereicht", async () => {
  reset();
  reply.text = JSON.stringify({ name: "X", units: [{ name: "A", words: Array.from({ length: 61 }, (_, i) => w("p" + i)) }] });
  eq((await call("op", { mode: "entwurf", brief })).status, 502, "zu groß");
});
Deno.test("Prüfung liefert nur Befunde mit Text", async () => {
  reset();
  reply.text = JSON.stringify({ findings: [{ unit: "Früchte", en: "la pera", problem: "Beispielsatz unnatürlich", suggestion: "Veo una pera." }, { unit: "", en: "", problem: "", suggestion: "" }] });
  const r = await call("op", { mode: "pruefen", brief, draft });
  eq(r.status, 200, "Status"); eq(r.body.findings.length, 1, "leerer Befund entfällt");
});
Deno.test("Fehler von Claude werden verständlich gemeldet", async () => {
  reset();
  reply.error = { status: 401, message: "bad key" };
  const a = await call("op", { mode: "entwurf", brief }); eq(a.status, 502, "401"); if (!/ANTHROPIC_API_KEY/.test(a.body.error)) throw new Error("Hinweis fehlt");
  reply.error = null; reply.stop = "refusal";
  eq((await call("op", { mode: "entwurf", brief })).status, 422, "Ablehnung");
  reply.stop = "max_tokens"; eq((await call("op", { mode: "entwurf", brief })).status, 422, "zu lang");
});

Deno.test("Standardmodell ohne Secret, effort gesetzt", async () => {
  reset();
  await call("op", { mode: "entwurf", brief });
  eq(calls[0].model, "claude-sonnet-5-6", "Standard");
  eq((calls[0].output_config as { effort?: string }).effort, "medium", "effort");
});

Deno.test("Einstellung des Betreibers (app_settings.model_set) schlägt das Standardmodell", async () => {
  reset();
  db.settings = { id: true, model_set: "claude-opus-5-6" };
  await call("op", { mode: "entwurf", brief });
  eq(calls[0].model, "claude-opus-5-6", "Einstellung");
  db.settings = { id: true, model_set: "gemini; drop" };
  await call("op", { mode: "entwurf", brief });
  eq(calls[1].model, "claude-sonnet-5-6", "ungültiger Name wird ignoriert");
  db.settings = {};
});
