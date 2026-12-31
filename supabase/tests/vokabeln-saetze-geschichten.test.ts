// F165: Geschichten mit Verständnisfragen und Modus "fragen" in vokabeln-saetze, mit Ersatz für supabase-js und das Anthropic-SDK (kein Netz).
// Aufruf:  deno test --allow-env --allow-read --import-map=supabase/tests/vokabeln-set-importmap.json supabase/tests/vokabeln-saetze-geschichten.test.ts
import { db, rpcs } from "./fake-supabase.ts";
import { calls, reply } from "./fake-anthropic.ts";

let handler: (r: Request) => Promise<Response> | Response = () => new Response("nicht gestartet");
(Deno as unknown as { serve: unknown }).serve = (h: typeof handler) => { handler = h; return {}; };
Deno.env.set("SUPABASE_URL", "http://fake"); Deno.env.set("SUPABASE_ANON_KEY", "anon");
await import("../functions/vokabeln-saetze/index.ts");

db.profiles = [
  { id: "op", username: "op", display_name: "Op", role: "parent", account_id: "a", is_operator: true },
  { id: "eltern", username: "e", display_name: "E", role: "parent", account_id: "b" },
];
const eq = (a: unknown, b: unknown, msg: string) => { if (a !== b) throw new Error(`${msg}: erwartet ${b}, ist ${a}`); };
let isOp = false;   // der Ersatz kennt nur is_admin; is_operator beantworten wir je Aufruf
rpcs.is_operator = () => isOp;
const call = async (who: string, body: unknown) => {
  isOp = who === "op";
  const res = await handler(new Request("http://f/x", { method: "POST", headers: { Authorization: "Bearer tok-" + who }, body: JSON.stringify(body) }));
  return { status: res.status, body: await res.json() };
};
const refunds: unknown[] = [];
const setup = () => { calls.length = 0; refunds.length = 0; reply.error = null; reply.stop = "end_turn"; rpcs.use_feature = () => ({ ok: true, usage_id: 3 }); rpcs.refund_ai_usage = (a) => { refunds.push(a.p_id); return null; }; rpcs.record_ai_tokens = () => null; };
const TEXT = "Tom has a dog. The dog is big.";
const q = (o: Record<string, unknown> = {}) => ({ q: "Who has a dog?", options: ["Tom", "Anna", "Max"], answer: 0, quote: "Tom has a dog.", ...o });
const words = [{ id: "u1-dog", en: "dog", de: "Hund" }, { id: "u1-big", en: "big", de: "groß" }, { id: "u1-has", en: "has", de: "hat" }];

Deno.test("Geschichte kommt mit geprüften Fragen: kaputte fallen weg, erfundene Textstelle wird leer", async () => {
  setup();
  reply.text = JSON.stringify({ title: "Dog", text: TEXT, text_de: "Tom hat einen Hund.", questions: [q(), q({ options: ["a", "a", "b"] }), q({ q: "Is the dog big?", options: ["Yes", "No", "Maybe"], answer: 0, quote: "Anna sees a cat." })] });
  const r = await call("op", { mode: "geschichte", lang_name: "Englisch", words });
  eq(r.status, 200, "ok"); eq(r.body.story.questions.length, 2, "nur brauchbare Fragen");
  eq(r.body.story.questions[0].quote, "Tom has a dog.", "echte Textstelle bleibt"); eq(r.body.story.questions[1].quote, "", "erfundene Textstelle wird leer");
});
Deno.test("Geschichte ohne brauchbare Fragen bleibt trotzdem eine Geschichte", async () => {
  setup();
  reply.text = JSON.stringify({ title: "Dog", text: TEXT, text_de: "Tom hat einen Hund.", questions: [] });
  const r = await call("op", { mode: "geschichte", lang_name: "Englisch", words });
  eq(r.status, 200, "ok"); eq(r.body.story.questions.length, 0, "keine Fragen");
});
Deno.test("Modus fragen: Fragen zu einer vorhandenen Geschichte, ohne Wörter, nur Betreiber", async () => {
  setup();
  reply.text = JSON.stringify({ questions: [q(), q({ q: "What is big?", options: ["The dog", "The cat", "The house"], answer: 0, quote: "The dog is big." })] });
  const story = { title: "Dog", text: TEXT, text_de: "Tom hat einen Hund." };
  const r = await call("op", { mode: "fragen", lang_name: "Englisch", story });
  eq(r.status, 200, "ok"); eq(r.body.questions.length, 2, "Fragen"); eq(calls.length, 1, "ein Aufruf");
  eq(calls[0].user.includes("Tom has a dog"), true, "Geschichte geht an Claude");
  eq((await call("eltern", { mode: "fragen", lang_name: "Englisch", story })).status, 403, "Eltern nicht");
  eq(calls.length, 1, "Eltern lösen keinen Aufruf aus");
  eq((await call("op", { mode: "fragen", lang_name: "Englisch", story: { title: "x", text: "" } })).status, 400, "ohne Text");
});
Deno.test("Modus fragen: keine brauchbaren Fragen = Fehler und Erstattung", async () => {
  setup();
  reply.text = JSON.stringify({ questions: [q({ options: ["a"] })] });
  const r = await call("op", { mode: "fragen", lang_name: "Englisch", story: { title: "Dog", text: TEXT, text_de: "x" } });
  eq(r.status, 422, "Fehler"); eq(refunds[0], 3, "erstattet");
});
