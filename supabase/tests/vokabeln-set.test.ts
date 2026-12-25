// Test der Edge Function "vokabeln-set" (F70) mit Ersatz für supabase-js und die Claude-API, ohne Netz.
// Aufruf:  deno test --allow-env --allow-read --import-map=supabase/tests/vokabeln-set-importmap.json supabase/tests/vokabeln-set.test.ts
import { db, rpcs } from "./fake-supabase.ts";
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
  calls.length = 0; reply.text = "{}"; reply.stop = "end_turn"; reply.error = null; reply.usage = { input_tokens: 900, output_tokens: 2700 }; reply.model = "claude-sonnet-5-6";
  // F108: jeder Aufruf wird über use_feature protokolliert (migration-tarife.sql); hier der Ersatz
  used.length = 0; refunds.length = 0; tokens.length = 0;
  rpcs.use_feature = (a) => { used.push(String(a.p_feature)); return { ok: true, usage_id: 5 }; };
  rpcs.refund_ai_usage = (a) => { refunds.push(a.p_id); return null; };
  rpcs.record_ai_tokens = (a) => { tokens.push(a); return null; };
};
const used: string[] = [], refunds: unknown[] = [], tokens: Record<string, unknown>[] = [];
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

// F108: Lücken im Lernpfad füllen, Protokoll der Aufrufe
Deno.env.set("SUPABASE_SERVICE_ROLE_KEY", "service");
Deno.test("F108: Aufrufe werden unter set_workshop protokolliert, mit Tokens, ohne Erstattung bei Erfolg", async () => {
  reset();
  reply.text = JSON.stringify({ name: "Obst", units: [{ name: "Früchte", topics: [], words: [w("la manzana")] }] });
  eq((await call("op", { mode: "entwurf", brief })).status, 200, "Status");
  eq(used.join(","), "set_workshop", "Name im Protokoll"); eq(refunds.length, 0, "keine Erstattung");
  eq(tokens.length, 1, "Tokens gemessen");
});
Deno.test("F108: mit Themen im Brief läuft der Aufruf als path_gaps, Prompt nennt die Themen, Unit-Themen werden bereinigt", async () => {
  reset();
  reply.text = JSON.stringify({ name: "Reise", units: [{ name: "Hotel", topics: ["hotel", "hotel", "unsinn", "essen", "zeit", "wetter", "natur"], words: [w("la habitación")] }] });
  const r = await call("op", { mode: "entwurf", brief: { ...brief, gap_topics: ["hotel", "notfall", "unsinn"] } });
  eq(r.status, 200, "Status"); eq(used.join(","), "path_gaps", "eigener Name");
  if (!calls[0].system.includes("Hotel und Unterkunft") || !calls[0].system.includes("Notfall und Gesundheit")) throw new Error("fehlende Themen stehen nicht im Prompt");
  if (calls[0].system.includes("unsinn = ")) throw new Error("unbekanntes Thema im Prompt");
  eq(r.body.draft.units[0].topics.join(","), "hotel,essen,zeit,wetter", "doppelte und unbekannte Themen raus, höchstens 4");
});
Deno.test("F109: weitere Teile eines Sets: schon vorhandene Wörter und Units stehen im Prompt, Eingaben werden begrenzt", async () => {
  reset();
  reply.text = JSON.stringify({ name: "Reise", units: [{ name: "Notfall", topics: ["notfall"], words: [w("la ayuda")] }] });
  const many = Array.from({ length: 300 }, (_, i) => "palabra" + i);
  const r = await call("op", { mode: "entwurf", brief: { ...brief, gap_topics: ["notfall"], avoid_words: ["la habitación", "la cama", "la cama", 5, "", ...many], avoid_units: ["Hotel", "Essen", 7] } });
  eq(r.status, 200, "Status");
  const sys = calls[0].system as string;
  if (!sys.includes("la habitación; la cama; palabra0")) throw new Error("vorhandene Wörter fehlen im Prompt");
  if (sys.includes("palabra199") || !sys.includes("palabra197")) throw new Error("Liste ist nicht auf 200 begrenzt");
  if (!sys.includes("Hotel; Essen")) throw new Error("vergebene Units fehlen");
  reset();
  await call("op", { mode: "entwurf", brief: { ...brief, gap_topics: ["notfall"] } });
  if ((calls[0].system as string).includes("weiterer Teil")) throw new Error("ohne Liste kein Hinweis auf einen weiteren Teil");
});
Deno.test("F110: Units einordnen: nur Betreiber, Protokoll unit_tags, Antwort wird bereinigt", async () => {
  reset();
  const tags = { lang_name: "Spanisch", deck_name: "Reise", deck_level: "A1", units: [
    { key: "1", name: "Unit 1", words: [{ en: "hola", de: "hallo" }, { en: "", de: "x" }] }, { key: "2", name: "Hotel", words: [{ en: "la cama", de: "das Bett" }] }, { key: "3", name: "leer", words: [] }] };
  eq((await call("eltern", { mode: "themen", tags })).status, 403, "Eltern nicht"); eq(calls.length, 0, "kein Claude-Aufruf");
  reply.text = JSON.stringify({ units: [
    { key: "1", level: "A1", topics: ["begruessung", "begruessung", "unsinn", "zahlen", "zeit", "essen", "hotel"] },
    { key: "2", level: "C2", topics: ["hotel"] }, { key: "9", level: "A1", topics: [] }, { key: "1", level: "B1", topics: [] }] });
  const r = await call("op", { mode: "themen", tags });
  eq(r.status, 200, "Status"); eq(used.join(","), "unit_tags", "Name im Protokoll"); eq(tokens.length, 1, "Tokens gemessen"); eq(refunds.length, 0, "keine Erstattung");
  eq(r.body.units.length, 2, "unbekannter und doppelter Schlüssel raus");
  eq(r.body.units[0].topics.join(","), "begruessung,zahlen,zeit,essen", "doppelte und unbekannte Themen raus, höchstens 4");
  eq(r.body.units[1].level, "", "unbekanntes Niveau leer");
  const sys = calls[0].system as string, user = calls[0].user as string;
  if (!sys.includes("Spanisch") || !sys.includes("Reise") || !sys.includes("hotel = Hotel und Unterkunft")) throw new Error("Prompt unvollständig");
  if (!user.includes("hola") || user.includes('"key":"3"')) throw new Error("Unit ohne Wörter darf nicht mitgehen");
});
Deno.test("F110: Units einordnen: falsche Eingaben kosten nichts, Fehler werden erstattet", async () => {
  reset();
  eq((await call("op", { mode: "themen", tags: { units: [] } })).status, 400, "ohne Units"); eq((await call("op", { mode: "themen" })).status, 400, "ohne tags");
  eq(used.length, 0, "nichts protokolliert");
  reply.text = "kein json";
  const r = await call("op", { mode: "themen", tags: { lang_name: "Spanisch", units: [{ key: "1", name: "a", words: [{ en: "hola", de: "hallo" }] }] } });
  eq(r.status, 502, "unlesbare Antwort"); eq(refunds.length, 1, "Erstattung");
  // Grenzen: höchstens 12 Units und 15 Wörter je Unit im Prompt
  reset(); reply.text = JSON.stringify({ units: [] });
  const units = Array.from({ length: 20 }, (_, i) => ({ key: "u" + i, name: "n", words: Array.from({ length: 30 }, (_, j) => ({ en: "w" + i + "_" + j, de: "d" })) }));
  await call("op", { mode: "themen", tags: { lang_name: "x", units } });
  const user = calls[0].user as string;
  if (user.includes('"key":"u12"') || !user.includes('"key":"u11"') || user.includes("w0_15") || !user.includes("w0_14")) throw new Error("Grenzen nicht eingehalten");
});
Deno.test("F108: Schema verlangt Themen je Unit aus der festen Liste", async () => {
  reset(); reply.text = JSON.stringify(draft);
  await call("op", { mode: "entwurf", brief });
  const sch = JSON.stringify(calls[0].output_config);
  if (!sch.includes('"topics"') || !sch.includes('"hotel"') || !sch.includes('"enum"')) throw new Error("Themen fehlen im Schema");
});
Deno.test("F108: falsche Eingaben kosten nichts, Fehler von Claude werden erstattet, Ablehnung auch", async () => {
  reset();
  await call("op", { mode: "aendern", brief, draft, instruction: "" }); await call("op", { mode: "pruefen", brief }); await call("op", { mode: "boese", brief });
  await call("eltern", { mode: "entwurf", brief });
  eq(used.length, 0, "nichts protokolliert");
  reply.error = { status: 529, message: "voll" };
  eq((await call("op", { mode: "entwurf", brief })).status, 502, "Claude-Fehler"); eq(refunds.length, 1, "erstattet");
  reply.error = null; reply.stop = "refusal";
  eq((await call("op", { mode: "entwurf", brief })).status, 422, "Ablehnung"); eq(refunds.length, 2, "auch erstattet");
  eq(tokens.length, 1, "Tokens der abgelehnten Antwort trotzdem gemessen");
});
Deno.test("F108: Änderung und Prüfung werden ebenfalls protokolliert", async () => {
  reset(); reply.text = JSON.stringify(draft);
  await call("op", { mode: "aendern", brief, draft, instruction: "mehr Verben" });
  reply.text = JSON.stringify({ findings: [] });
  await call("op", { mode: "pruefen", brief: { ...brief, gap_topics: ["hotel"] }, draft });
  eq(used.join(","), "set_workshop,path_gaps", "beide gezählt");
});
Deno.test("F108: ohne Freigabe (use_feature sagt nein) gibt es keinen Claude-Aufruf", async () => {
  reset(); rpcs.use_feature = () => ({ ok: false, reason: "plan" });
  const r = await call("op", { mode: "entwurf", brief });
  eq(r.status, 403, "Status"); eq(calls.length, 0, "kein Aufruf");
});
