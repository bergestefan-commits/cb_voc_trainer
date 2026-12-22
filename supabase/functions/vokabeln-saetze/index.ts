// Supabase Edge Function "vokabeln-saetze" (F57)
// Schreibt zu vorhandenen Vokabeln je einen kurzen Beispielsatz in der Fremdsprache.
// Für den Betreiber und für Konten mit Freigabe (has_feature, F47). Die Wörter gehen an die Claude-API von Anthropic, der
// API-Schlüssel liegt als Secret ANTHROPIC_API_KEY in Supabase.
// Gespeichert wird hier nichts: admin.html zeigt die Sätze in der Import-Vorschau.

import Anthropic from "npm:@anthropic-ai/sdk";
import { createClient } from "npm:@supabase/supabase-js@2";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, "Content-Type": "application/json" } });

const MAX_WORDS = 40;

const SCHEMA = {
  type: "object",
  properties: {
    words: {
      type: "array",
      items: {
        type: "object",
        properties: {
          id: { type: "string", description: "id des Worts, unverändert aus der Eingabe" },
          example: { type: "string", description: "Beispielsatz in der Fremdsprache, sonst leer" },
        },
        required: ["id", "example"],
        additionalProperties: false,
      },
    },
  },
  required: ["words"],
  additionalProperties: false,
};

const system = (lang: string) => `Du schreibst Beispielsätze für ein Vokabeltraining (Fremdsprache: ${lang}, Lernende sprechen Deutsch, meist Kinder).

Regeln:
- Pro Wort genau ein kurzer, einfacher Satz auf ${lang}: höchstens 12 Wörter, Wortschatz der Klassenstufe, kindgerecht, ohne echte Personen.
- Das Wort kommt genau so im Satz vor, wie es in "en" steht (bei Alternativen mit " / " das erste).
- "de" und "hint" legen fest, welche Bedeutung gemeint ist.
- Ist "en" selbst schon ein Satz, lass "example" leer.
- Gib zu jeder id aus der Eingabe genau einen Eintrag zurück, die id unverändert.`;

// Modellwahl, Reihenfolge: Einstellung des Betreibers (betreiber.html, app_settings.model_saetze) > Secret CLAUDE_MODEL_SAETZE
// > Secret CLAUDE_MODEL > Standard. Der API-Schlüssel ANTHROPIC_API_KEY bleibt für alle Modelle derselbe.
// deno-lint-ignore no-explicit-any
async function modelFor(sb: any): Promise<string> {
  try {
    const { data } = await sb.from("app_settings").select("model_saetze").eq("id", true).maybeSingle();
    const v = data?.model_saetze;
    if (typeof v === "string" && /^claude-[a-z0-9.-]{1,60}$/.test(v.trim())) return v.trim();
  } catch (_e) { /* Spalte fehlt (Migration nicht gelaufen) oder nicht lesbar: Secret/Standard */ }
  return (Deno.env.get("CLAUDE_MODEL_SAETZE") ?? "").trim() || (Deno.env.get("CLAUDE_MODEL") ?? "").trim() || "claude-sonnet-5-6";
}
// Haiku kennt den Parameter "effort" nicht; für alle anderen Modelle wird er mitgeschickt.
const outputConfig = (model: string, format: unknown) => /haiku/i.test(model) ? { format } : { effort: "medium", format };
// Protokoll der KI-Aufrufe (F47, ai_usage): nur Zähler. Ein Fehler hier darf die Antwort nie verhindern.
// deno-lint-ignore no-explicit-any
async function logUsage(sb: any, feature: string, model: string) {
  try { await sb.rpc("log_ai_usage", { p_feature: feature, p_model: model }); } catch (_e) { /* ignorieren */ }
}
const anthropic = new Anthropic(); // liest ANTHROPIC_API_KEY aus der Umgebung

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ error: "Nur POST." }, 405);

  // Die (kostenpflichtige) Auswertung darf auslösen, wer die Funktion "example_sentences" hat: der Betreiber immer, Eltern nur mit
  // Freigabe ihres Kontos (account_features, F47).
  const sb = createClient(
    Deno.env.get("SUPABASE_URL")!,
    req.headers.get("apikey") ?? Deno.env.get("SUPABASE_ANON_KEY")!,
    { global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } } },
  );
  const { data: allowed, error: authError } = await sb.rpc("has_feature", { p_feature: "example_sentences" });
  if (authError || allowed !== true) return json({ error: "Diese Funktion ist für dein Konto nicht freigeschaltet." }, 403);

  let body: { lang_name?: unknown; words?: unknown };
  try { body = await req.json(); } catch { return json({ error: "Ungültige Anfrage." }, 400); }
  const lang = typeof body.lang_name === "string" && body.lang_name.trim() ? body.lang_name.trim().slice(0, 40) : "Englisch";
  const input = (Array.isArray(body.words) ? body.words : [])
    .map((w: { id?: unknown; en?: unknown; de?: unknown; hint?: unknown }) => ({
      id: String(w?.id ?? ""), en: String(w?.en ?? "").slice(0, 200), de: String(w?.de ?? "").slice(0, 200), hint: String(w?.hint ?? "").slice(0, 200),
    }))
    .filter((w: { id: string; en: string }) => w.id && w.en);
  if (!input.length) return json({ error: "Keine Wörter erhalten." }, 400);
  if (input.length > MAX_WORDS) return json({ error: "Höchstens " + MAX_WORDS + " Wörter pro Aufruf." }, 413);

  const model = await modelFor(sb);
  try {
    const msg = await anthropic.beta.messages.create({
      model,
      max_tokens: 8000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: outputConfig(model, { type: "json_schema", schema: SCHEMA }),
      system: system(lang),
      messages: [{ role: "user", content: "Wörter (JSON):\n" + JSON.stringify(input) }],
    } as any);

    if (msg.stop_reason === "refusal") return json({ error: "Claude hat die Wörter nicht ausgewertet." }, 422);
    if (msg.stop_reason === "max_tokens") return json({ error: "Zu viele Wörter auf einmal." }, 422);
    const text = msg.content.find((b: { type: string }) => b.type === "text") as { text: string } | undefined;
    if (!text) return json({ error: "Keine Antwort von Claude." }, 502);
    const out = JSON.parse(text.text);
    const ids = new Set(input.map((w: { id: string }) => w.id));
    const words = (Array.isArray(out.words) ? out.words : [])
      .map((w: { id?: unknown; example?: unknown }) => ({ id: String(w.id ?? ""), example: String(w.example ?? "").trim().slice(0, 200) }))
      .filter((w: { id: string; example: string }) => ids.has(w.id) && w.example);
    await logUsage(sb, "example_sentences", model);
    return json({ words });
  } catch (e) {
    console.error(e);
    if (e instanceof Anthropic.APIError) {
      const err = e as { status?: number; message: string };
      const status = err.status ?? 502;
      const hint = status === 401 ? "Der Claude-API-Schlüssel fehlt, ist falsch oder abgelaufen. Leg in der Anthropic Console einen neuen an und trag ihn in Supabase unter Edge Functions → Secrets als ANTHROPIC_API_KEY ein."
        : status === 402 || /credit|billing/i.test(err.message) ? "Das Guthaben bei Anthropic ist aufgebraucht. Lade in der Anthropic Console unter Billing nach."
        : status === 429 ? "Gerade zu viele Anfragen. Versuch es gleich nochmal."
        : status === 529 || status >= 500 ? "Claude ist gerade überlastet. Versuch es gleich nochmal."
        : "Claude-Fehler: " + err.message;
      return json({ error: hint }, 502);
    }
    return json({ error: "Auswertung fehlgeschlagen." }, 500);
  }
});
