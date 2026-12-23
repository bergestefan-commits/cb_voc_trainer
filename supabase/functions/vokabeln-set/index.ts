// Supabase Edge Function "vokabeln-set" (F70, Set-Werkstatt)
// Drei Aufträge für den Betreiber (is_admin liefert is_operator), alle ohne Speichern:
//   "entwurf":  Brief -> Set mit Units und Wörtern (Fremdwort, Deutsch, Hinweis, Beispielsatz)
//   "aendern":  Brief + aktueller Entwurf + Anweisung -> neuer Entwurf (Chat in betreiber.html)
//   "pruefen":  Brief + Entwurf -> Befunde zu einzelnen Wörtern (Gegenprüfung)
// Die Wörter gehen an die Claude-API von Anthropic, der Schlüssel liegt als Secret ANTHROPIC_API_KEY in Supabase.
// Der Entwurf lebt im Browser; gespeichert wird erst von betreiber.html nach der Prüfung durch den Betreiber.

import Anthropic from "npm:@anthropic-ai/sdk";
import { createClient } from "npm:@supabase/supabase-js@2";
import { withCors } from "../_shared/cors.ts";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

// Dieselben Grenzen wie WS_* in js/shared/rules.js
const MAX_WORDS = 60, MAX_UNITS = 8, EXAMPLE_MAX = 200, TEXT_MAX = 100;
const LANGS = ["Englisch", "Spanisch", "Französisch", "Italienisch"];
const LEVELS = ["A1", "A2", "B1", "B2"];

const DRAFT_SCHEMA = {
  type: "object",
  properties: {
    name: { type: "string", description: "Name des Sets, kurz, auf Deutsch" },
    units: {
      type: "array",
      items: {
        type: "object",
        properties: {
          name: { type: "string", description: "Name der Unit (Teilthema), kurz, auf Deutsch" },
          words: {
            type: "array",
            items: {
              type: "object",
              properties: {
                en: { type: "string", description: "Wort in der Fremdsprache" },
                de: { type: "string", description: "Deutsche Bedeutung" },
                hint: { type: "string", description: "Kurzer Hinweis nur bei Mehrdeutigkeit, sonst leer" },
                example: { type: "string", description: "Beispielsatz in der Fremdsprache" },
                example_de: { type: "string", description: "Der Beispielsatz auf Deutsch" },
              },
              required: ["en", "de", "hint", "example", "example_de"],
              additionalProperties: false,
            },
          },
        },
        required: ["name", "words"],
        additionalProperties: false,
      },
    },
  },
  required: ["name", "units"],
  additionalProperties: false,
};
const CHECK_SCHEMA = {
  type: "object",
  properties: {
    findings: {
      type: "array",
      items: {
        type: "object",
        properties: {
          unit: { type: "string" }, en: { type: "string" },
          problem: { type: "string", description: "Was ist falsch oder fragwürdig, ein Satz auf Deutsch" },
          suggestion: { type: "string", description: "Verbesserungsvorschlag, sonst leer" },
        },
        required: ["unit", "en", "problem", "suggestion"],
        additionalProperties: false,
      },
    },
  },
  required: ["findings"],
  additionalProperties: false,
};

type Brief = { topic: string; lang_name: string; level: string; audience: string; words: number; units: number; notes: string };
type Draft = { name: string; units: { name: string; words: { en: string; de: string; hint: string; example: string; example_de: string }[] }[] };

const str = (v: unknown, max: number) => String(v ?? "").trim().slice(0, max);

function cleanBrief(b: any): Brief | null {
  if (!b || typeof b !== "object") return null;
  const lang_name = LANGS.includes(b.lang_name) ? b.lang_name : "";
  const topic = str(b.topic, 60);
  if (!lang_name || !topic) return null;
  return {
    topic, lang_name, level: LEVELS.includes(b.level) ? b.level : "A1", audience: b.audience === "erwachsene" ? "erwachsene" : "kinder",
    words: Math.max(10, Math.min(MAX_WORDS, parseInt(b.words, 10) || 50)), units: Math.max(1, Math.min(MAX_UNITS, parseInt(b.units, 10) || 4)),
    notes: str(b.notes, 400),
  };
}
function cleanDraft(d: any): Draft | null {
  if (!d || !Array.isArray(d.units)) return null;
  const units = d.units.slice(0, MAX_UNITS).map((u: any) => ({
    name: str(u?.name, TEXT_MAX),
    words: (Array.isArray(u?.words) ? u.words : []).map((w: any) => ({
      en: str(w?.en, TEXT_MAX), de: str(w?.de, TEXT_MAX), hint: str(w?.hint, EXAMPLE_MAX), example: str(w?.example, EXAMPLE_MAX), example_de: str(w?.example_de, EXAMPLE_MAX),
    })).filter((w: { en: string; de: string }) => w.en && w.de),
  })).filter((u: { name: string; words: unknown[] }) => u.name && u.words.length);
  const n = units.reduce((s: number, u: { words: unknown[] }) => s + u.words.length, 0);
  if (!units.length || n > MAX_WORDS) return null;
  return { name: str(d.name, 80), units };
}

const system = (b: Brief) => `Du erstellst Vokabelsets für ein Vokabeltraining. Lernende sprechen Deutsch und lernen ${b.lang_name}.
Zielgruppe: ${b.audience === "kinder" ? "Kinder (Wortschatz und Beispielsätze kindgerecht, ohne echte Personen, ohne Gewalt, Alkohol oder anderes Unpassendes)" : "Erwachsene (Alltag, Reisen, Beruf; sachlich)"}.
Niveau: ${b.level} nach dem Europäischen Referenzrahmen. Nur Wörter, die zu diesem Niveau und zum Thema passen.

Regeln:
- "en" ist immer das Wort in ${b.lang_name} (so heißt das Feld historisch), "de" die deutsche Bedeutung.
- Nomen in Sprachen mit Artikel mit bestimmtem Artikel (zum Beispiel "el gato", "la casa", "le chat", "l'eau", "il cane"), Englisch ohne Artikel. Verben im Infinitiv.
- Echte Alternativen in "en" und "de" trennst du mit " / " (zum Beispiel "hello / hi"). Nur, wenn beides gleich gut passt.
- "hint" bleibt leer, außer das deutsche Wort ist mehrdeutig (zum Beispiel "(Tier)" oder "(Gebäude)").
- "example": ein kurzer, einfacher Satz in ${b.lang_name}, höchstens 12 Wörter, der das Wort enthält (bei Nomen mit Artikel reicht das Nomen). Ist "en" selbst schon ein ganzer Satz, bleibt "example" leer.
- "example_de": die natürliche deutsche Übersetzung des Satzes aus "example" (kein Wort-für-Wort, höchstens 200 Zeichen). Ist "example" leer, bleibt "example_de" leer.
- Jedes Wort kommt im Set nur einmal vor. Keine Wörter aus Schulbuch-Wortlisten abschreiben, formuliere frei.
- Units sind Teilthemen mit je 5 bis 20 Wörtern, der Name ist kurz und deutsch.
- Der Name des Sets ist kurz und deutsch und enthält nicht die Sprache.`;

const briefText = (b: Brief) => `Thema: ${b.topic}
Gewünscht: etwa ${b.words} Wörter in ${b.units} Units.${b.notes ? "\nHinweise des Betreibers: " + b.notes : ""}`;

// Modellwahl, Reihenfolge: Einstellung des Betreibers (betreiber.html, app_settings.model_set) > Secret CLAUDE_MODEL_SET
// > Secret CLAUDE_MODEL > Standard. Der API-Schlüssel ANTHROPIC_API_KEY bleibt für alle Modelle derselbe.
// deno-lint-ignore no-explicit-any
async function modelFor(sb: any): Promise<string> {
  try {
    const { data } = await sb.from("app_settings").select("model_set").eq("id", true).maybeSingle();
    const v = data?.model_set;
    if (typeof v === "string" && /^claude-[a-z0-9.-]{1,60}$/.test(v.trim())) return v.trim();
  } catch (_e) { /* Spalte fehlt (Migration nicht gelaufen) oder nicht lesbar: Secret/Standard */ }
  return (Deno.env.get("CLAUDE_MODEL_SET") ?? "").trim() || (Deno.env.get("CLAUDE_MODEL") ?? "").trim() || "claude-sonnet-5-6";
}
// Haiku kennt den Parameter "effort" nicht; für alle anderen Modelle wird er mitgeschickt.
const outputConfig = (model: string, format: unknown) => /haiku/i.test(model) ? { format } : { effort: "medium", format };
const anthropic = new Anthropic(); // liest ANTHROPIC_API_KEY aus der Umgebung

async function ask(model: string, sys: string, user: string, schema: unknown) {
  const msg = await anthropic.beta.messages.create({
    model,
    max_tokens: 16000,
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    output_config: outputConfig(model, { type: "json_schema", schema }),
    system: sys,
    messages: [{ role: "user", content: user }],
  } as any);
  if (msg.stop_reason === "refusal") throw new Fail("Claude hat diesen Auftrag nicht ausgeführt.", 422);
  if (msg.stop_reason === "max_tokens") throw new Fail("Die Antwort wurde zu lang. Bitte weniger Wörter anfordern.", 422);
  const text = msg.content.find((b: { type: string }) => b.type === "text") as { text: string } | undefined;
  if (!text) throw new Fail("Keine Antwort von Claude.", 502);
  try { return JSON.parse(text.text); } catch { throw new Fail("Die Antwort von Claude war nicht lesbar.", 502); }
}
class Fail extends Error { constructor(m: string, public status: number) { super(m); } }

Deno.serve(withCors(async (req) => {
  if (req.method !== "POST") return json({ error: "Nur POST." }, 405);

  // Nur der Betreiber darf die (kostenpflichtige) Auswertung auslösen.
  const sb = createClient(
    Deno.env.get("SUPABASE_URL")!,
    req.headers.get("apikey") ?? Deno.env.get("SUPABASE_ANON_KEY")!,
    { global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } } },
  );
  const { data: isAdmin, error: authError } = await sb.rpc("is_admin");
  if (authError || isAdmin !== true) return json({ error: "Nur für den Betreiber." }, 403);

  let body: any;
  try { body = await req.json(); } catch { return json({ error: "Ungültige Anfrage." }, 400); }
  const brief = cleanBrief(body?.brief);
  if (!brief) return json({ error: "Thema und Sprache fehlen." }, 400);
  const mode = body?.mode;
  const model = await modelFor(sb);

  try {
    if (mode === "entwurf") {
      const out = cleanDraft(await ask(model, system(brief), briefText(brief), DRAFT_SCHEMA));
      if (!out) throw new Fail("Der Entwurf war leer oder zu groß. Versuch es nochmal.", 502);
      return json({ draft: out });
    }
    if (mode === "aendern") {
      const cur = cleanDraft(body?.draft), instruction = str(body?.instruction, 1000);
      if (!cur || !instruction) return json({ error: "Entwurf oder Anweisung fehlt." }, 400);
      const out = cleanDraft(await ask(model, system(brief),
        briefText(brief) + "\n\nAktueller Entwurf (JSON):\n" + JSON.stringify(cur) +
        "\n\nAnweisung des Betreibers: " + instruction +
        "\n\nGib den vollständigen neuen Entwurf zurück. Was die Anweisung nicht betrifft, bleibt unverändert.", DRAFT_SCHEMA));
      if (!out) throw new Fail("Der neue Entwurf war leer oder zu groß. Versuch es nochmal.", 502);
      return json({ draft: out });
    }
    if (mode === "pruefen") {
      const cur = cleanDraft(body?.draft);
      if (!cur) return json({ error: "Kein Entwurf." }, 400);
      const sys = `Du prüfst ein Vokabelset (${brief.lang_name}, Niveau ${brief.level}, Zielgruppe ${brief.audience === "kinder" ? "Kinder" : "Erwachsene"}, Muttersprache der Lernenden: Deutsch) kritisch, bevor es veröffentlicht wird.
Melde nur echte Probleme, jeweils zu einem Wort ("en" so wie im Entwurf, "unit" wie im Entwurf):
- falsche oder ungenaue Übersetzung
- Rechtschreib- oder Grammatikfehler (auch im Beispielsatz, falscher Artikel)
- mehrdeutiges deutsches Wort ohne Hinweis
- Wort über oder unter dem Niveau
- für Kinder unpassender Inhalt (nur bei Zielgruppe Kinder)
- Beispielsatz unnatürlich oder passt nicht zum Wort
Ist alles in Ordnung, gib eine leere Liste zurück. Keine Stilfragen, keine Lob-Einträge.`;
      const out = await ask(model, sys, "Entwurf (JSON):\n" + JSON.stringify(cur), CHECK_SCHEMA);
      const findings = (Array.isArray(out.findings) ? out.findings : []).slice(0, 100).map((f: any) => ({
        unit: str(f?.unit, TEXT_MAX), en: str(f?.en, TEXT_MAX), problem: str(f?.problem, 300), suggestion: str(f?.suggestion, 300),
      })).filter((f: { problem: string }) => f.problem);
      return json({ findings });
    }
    return json({ error: "Unbekannter Auftrag." }, 400);
  } catch (e) {
    if (e instanceof Fail) return json({ error: e.message }, e.status);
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
}));
